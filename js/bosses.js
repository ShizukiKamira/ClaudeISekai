// ---------------------------------------------------------------------------
// Bosses. Each keeps to its own ground, wakes when the player walks in, and
// starts over if they die or leave. A fight is a loop of telegraphed attacks,
// each followed by a pause in which the boss stands open to punishment.
// ---------------------------------------------------------------------------

const BOSS_AWAY_MS = 1800; // out of its reach this long and it gives up
const BOSS_STUN_MAX_MS = 600;
const BOSS_STUN_IMMUNE_MS = 7000;

function spawnBossMonster(state, x, y, bossId = "guardian") {
  // The arch calls the Guardian to the middle of its court, not into the
  // narrow strip behind the shrine.
  const inCourt = state.location === "overworld" && x >= SHRINE_ARENA.x0 && x <= SHRINE_ARENA.x1 && y <= SHRINE_ARENA.y1;
  if (bossId === "guardian" && inCourt) {
    x = 60;
    y = 7;
  }
  const enemy = instantiateEnemy(bossId, BOSSES[bossId].level, "boss");
  enemy.isBoss = true;
  const boss = createMonster(x, y, enemy);
  Object.assign(boss, {
    id: `boss_${boss.id}`,
    isBoss: true,
    knockbackResist: 1,
    engaged: false,
    phase: 0,
    busyUntil: 0, // mid-attack or recovering until then
    queue: [], // { at, fn } steps of the attack in progress
    leap: null,
    awayMs: 0,
    stunEndsAt: 0,
    stunImmuneUntil: 0,
  });
  state.monsters.push(boss);
  if (bossId === "guardian") engageBoss(state, boss);
  return boss;
}

function engageBoss(state, boss) {
  boss.engaged = true;
  boss.alert = true;
  boss.returning = false;
  boss.nextAttackAt = Math.max(boss.nextAttackAt || 0, gameNow() + 1300);
  playSound("boss_roar");
  triggerShake(state, 500, 5);
  flashWorld(state, BOSS_LOGIC[boss.enemy.id].wakeText, 2600);
  logEvent(state, `${boss.enemy.name} awakens.`, "damage");
  GameEvents.emit("bossEngaged", state, { monster: boss });
}

// Back to the start of the fight, at full strength and with nothing in flight.
function resetBoss(state, boss) {
  clearBossField(state, boss);
  if (BOSS_LOGIC[boss.enemy.id].vanishes) {
    state.monsters = state.monsters.filter((m) => m !== boss);
    return;
  }
  Object.assign(boss, {
    alert: false, engaged: false, phase: 0, busyUntil: 0, queue: [], leap: null, airborne: false, awayMs: 0, windupUntil: 0,
    nextAttackAt: 0, currentHp: boss.enemy.hp, pixelX: boss.homeX, pixelY: boss.homeY, moving: false, nextRainAt: 0,
  });
  clearStatuses(boss);
  updateDerivedTile(boss);
}

function clearBossField(state, boss) {
  state.hazards = hazardList(state).filter((hz) => hz.source !== boss);
  state.projectiles = state.projectiles.filter((proj) => proj.source !== boss);
  state.monsters = state.monsters.filter((m) => m.calledBy !== boss.id);
}

function resetAllBosses(state) {
  for (const m of state.monsters.filter((b) => b.isBoss)) resetBoss(state, m);
}

GameEvents.on("playerDied", resetAllBosses);
GameEvents.on("locationEntered", resetAllBosses);

GameEvents.on("bossDefeated", (state, { monster, enemy }) => {
  state.flags[`defeated_${enemy.id}`] = true;
  clearBossField(state, monster);
});

GameEvents.on("gameLoaded", (state) => {
  if (state.flags.bossDefeated) state.flags.defeated_guardian = true;
});

function holdBossTimers(boss, gap) {
  boss.busyUntil += gap;
  boss.stunEndsAt += gap;
  boss.stunImmuneUntil += gap;
  if (boss.nextRainAt) boss.nextRainAt += gap;
  for (const step of boss.queue) step.at += gap;
  if (boss.leap) {
    boss.leap.startAt += gap;
    boss.leap.landAt += gap;
  }
}

// --- the loop --------------------------------------------------------------

function updateBoss(state, boss, dt) {
  const logic = BOSS_LOGIC[boss.enemy.id];
  const now = gameNow();
  const p = state.player;
  boss.knockback = null;
  boss.returning = false;
  shrugOffStun(boss, now);

  const fromHome = Math.hypot(p.pixelX - boss.homeX, p.pixelY - boss.homeY);
  if (!boss.engaged) {
    boss.moving = false;
    if (p.hp > 0 && (boss.alert || fromHome <= boss.enemy.wake)) engageBoss(state, boss);
    return;
  }
  boss.awayMs = fromHome > boss.enemy.leash ? boss.awayMs + dt * 1000 : 0;
  if (boss.awayMs > BOSS_AWAY_MS) {
    flashWorld(state, `${boss.enemy.name} loses interest in you.`, 1800);
    resetBoss(state, boss);
    return;
  }
  if (boss.leap) {
    stepLeap(state, boss, now);
    return;
  }
  runBossQueue(state, boss, now);
  if (isStunned(boss) || now < boss.busyUntil || boss.leap) {
    boss.moving = false;
    return;
  }
  const phase = logic.phases.filter((mark) => boss.currentHp <= boss.enemy.hp * mark).length;
  if (phase > boss.phase) {
    boss.phase += 1;
    logic.onPhase(state, boss, boss.phase);
    return;
  }
  if (logic.always) logic.always(state, boss, now);
  if (now >= boss.nextAttackAt && now >= boss.busyUntil + logic.gapMs(boss)) {
    const d = distToPlayer(state, boss);
    const options = logic.attacks.filter((a) => (!a.when || a.when(state, boss, d)) && a.id !== boss.lastAttack);
    const attack = pickWeighted(options.length ? options : logic.attacks);
    boss.lastAttack = attack.id;
    attack.start(state, boss, d);
    return;
  }
  chasePlayer(state, boss, dt, contactDist(boss) + 4);
}

// One short stun, then a long immunity. The end is fixed when it lands, so
// stunning it again in the meantime can't draw it out.
function shrugOffStun(boss, now) {
  if (!findStatus(boss, "stun")) return;
  if (now >= boss.stunImmuneUntil) {
    boss.stunEndsAt = now + BOSS_STUN_MAX_MS;
    boss.stunImmuneUntil = now + BOSS_STUN_IMMUNE_MS;
  }
  if (now >= boss.stunEndsAt) boss.statuses = boss.statuses.filter((s) => s.id !== "stun");
}

function runBossQueue(state, boss, now) {
  const due = boss.queue.filter((step) => now >= step.at);
  if (!due.length) return;
  boss.queue = boss.queue.filter((step) => now < step.at);
  for (const step of due) step.fn();
}

function bossAfter(boss, ms, fn) {
  boss.queue.push({ at: gameNow() + ms, fn });
}

// Marks the wind-up and how long the whole attack, recovery included, takes.
function bossCommit(boss, windupMs, totalMs) {
  const now = gameNow();
  boss.windupStartedAt = now;
  boss.windupUntil = now + windupMs;
  boss.busyUntil = now + totalMs;
  playSound("telegraph");
}

function angleToPlayer(state, entity) {
  const [cx, cy] = centerOf(entity);
  const [px, py] = centerOf(state.player);
  return Math.atan2(py - cy, px - cx);
}

function bossHazard(state, boss, spec) {
  const [x, y] = centerOf(boss);
  return spawnHazard(state, { x, y, source: boss, mult: 1, ...spec });
}

function bossCall(state, boss, speciesId, count, level) {
  for (const m of summonAround(state, boss, speciesId, count, level)) m.calledBy = boss.id;
}

function countCalled(state, boss) {
  return state.monsters.filter((m) => m.calledBy === boss.id).length;
}

// The closest open footing to a point, looking back toward the boss's ground.
function openGroundNear(state, boss, x, y) {
  const hx = boss.homeX + TILE_SIZE / 2, hy = boss.homeY + TILE_SIZE / 2;
  for (let t = 0; t <= 1; t += 0.05) {
    const tx = x + (hx - x) * t, ty = y + (hy - y) * t;
    if (!circleHitsSolidTile(state, tx, ty, footRadius(boss))) return [tx, ty];
  }
  return [hx, hy];
}

// Carries the boss to a point through the air (height > 0) or in a rush.
function startLeap(boss, x, y, ms, height, onLand) {
  const now = gameNow();
  boss.airborne = height > 0; // the player may run beneath it
  boss.leap = {
    fromX: boss.pixelX, fromY: boss.pixelY, toX: x - TILE_SIZE / 2, toY: y - TILE_SIZE / 2, startAt: now, landAt: now + ms, height, onLand,
  };
}

function stepLeap(state, boss, now) {
  const l = boss.leap;
  const t = Math.min(1, (now - l.startAt) / (l.landAt - l.startAt));
  boss.moving = true;
  boss.pixelX = l.fromX + (l.toX - l.fromX) * t;
  boss.pixelY = l.fromY + (l.toY - l.fromY) * t - Math.sin(t * Math.PI) * l.height;
  if (t < 1) return;
  boss.leap = null;
  boss.airborne = false;
  pushPlayerOut(state, boss);
  if (l.onLand) l.onLand();
}

// Nobody is left standing inside a boss that has just arrived on top of them.
function pushPlayerOut(state, boss) {
  const p = state.player;
  if (distToPlayer(state, boss) < contactDist(boss) && !p.dash) applyKnockback(p, ...centerOf(boss), KNOCKBACK_FORCE_PLAYER * 1.6);
}

registerWorldLayer("ground", (ctx, state) => {
  for (const m of state.monsters) {
    if (!m.leap || !m.leap.height) continue;
    const l = m.leap;
    const t = Math.min(1, Math.max(0, (gameNow() - l.startAt) / (l.landAt - l.startAt)));
    const x = l.fromX + (l.toX - l.fromX) * t + TILE_SIZE / 2, y = l.fromY + (l.toY - l.fromY) * t + TILE_SIZE * 0.9;
    const w = monsterRadius(m) * (1.3 - 0.5 * Math.sin(t * Math.PI));
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(x - w, y - 8, w * 2, 16);
    ctx.fillRect(x - w + 8, y - 12, w * 2 - 16, 24);
  }
});

// --- who does what ---------------------------------------------------------

// It never comes down right at the water's edge, so whoever is backed up
// against it still has somewhere to run.
const SLIME_LANDING_RADIUS = 150;

function kingSlimeLeap(state, boss, windup, air, recover, onDone) {
  let [lx, ly] = leadPoint(state, 120);
  const hx = boss.homeX + TILE_SIZE / 2, hy = boss.homeY + TILE_SIZE / 2;
  const out = Math.hypot(lx - hx, ly - hy);
  if (out > SLIME_LANDING_RADIUS) {
    lx = hx + ((lx - hx) / out) * SLIME_LANDING_RADIUS;
    ly = hy + ((ly - hy) / out) * SLIME_LANDING_RADIUS;
  }
  const [x, y] = openGroundNear(state, boss, lx, ly);
  bossCommit(boss, windup + air, windup + air + recover);
  bossHazard(state, boss, {
    shape: "circle", x, y, r: 72, delay: windup + air, mult: 1.35, fx: "slam", lingerMs: 500, text: "King Slime crashes down on you!",
    onFire: (s) => {
      playSound("explosion");
      triggerShake(s, 380, 8);
      if (onDone) onDone();
    },
  });
  // Its reach is such that running from the first shadow clears it; a dash
  // through the wave is for whoever wants to stay close.
  bossHazard(state, boss, {
    shape: "ring", x, y, r: 60, maxR: 165, speed: 185, w: 18, delay: windup + air, mult: 0.75, color: "#5fd18a",
    text: "The shockwave knocks you back!",
  });
  bossAfter(boss, windup, () => startLeap(boss, x, y, air, 110, null));
}

const BOSS_LOGIC = {
  king_slime: {
    wakeText: "The mire bulges upward. The King Slime has noticed you!",
    phases: [0.75, 0.5, 0.25],
    gapMs: (b) => (b.phase >= 2 ? 650 : 1150),
    onPhase(state, boss, phase) {
      if (phase === 2) {
        boss.moveSpeed = boss.enemy.speed * 1.45;
        flashWorld(state, "The King Slime quivers with fury!", 1800);
        playSound("boss_roar");
      }
      bossCommit(boss, 500, 900);
      bossAfter(boss, 450, () => {
        if (countCalled(state, boss) < 5) bossCall(state, boss, "slime", phase === 3 ? 3 : 2, boss.enemy.level - 2);
        playSound("break");
        triggerShake(state, 260, 5);
      });
    },
    attacks: [
      {
        id: "slap", weight: 4, when: (s, b, d) => d < 105,
        start(state, boss) {
          bossCommit(boss, 640, 1350);
          bossHazard(state, boss, { shape: "circle", r: 88, delay: 640, fx: "slam", lingerMs: 360, text: "King Slime flattens you!", onFire: (s) => { playSound("break"); triggerShake(s, 200, 5); } });
        },
      },
      {
        id: "leap", weight: 5,
        start(state, boss) {
          if (boss.phase < 2) return kingSlimeLeap(state, boss, 480, 640, 1500);
          return kingSlimeLeap(state, boss, 460, 580, 2800, () => {
            bossAfter(boss, 260, () => kingSlimeLeap(state, boss, 420, 560, 1500));
          });
        },
      },
      {
        id: "spit", weight: 3, when: (s, b, d) => d > 130,
        start(state, boss) {
          bossCommit(boss, 560, 1150);
          bossAfter(boss, 560, () => {
            const aim = angleToPlayer(state, boss);
            const shots = boss.phase >= 2 ? [-0.5, -0.25, 0, 0.25, 0.5] : [-0.3, 0, 0.3];
            playSound("cast_ice");
            const volley = { safeUntil: 0 };
            for (const off of shots) {
              fireMonsterBolt(state, boss, aim + off, {
                kind: "slime_glob", speed: 215, life: 2000, radius: 10, mult: 0.7, volley, text: "A glob of slime hits you!",
                onHit: (s) => applyStatus(s, s.player, "slow", { ms: 1300 }),
              });
            }
          });
        },
      },
    ],
  },

  hollow_king: {
    wakeText: "\"Who treads upon my rest?\" The Hollow King rises!",
    phases: [0.75, 0.5, 0.25],
    gapMs: (b) => (b.phase >= 2 ? 700 : 1100),
    onPhase(state, boss, phase) {
      if (phase === 2) {
        boss.moveSpeed = boss.enemy.speed * 1.25;
        flashWorld(state, "\"Then share it.\" Soulfire gutters across the floor!", 2400);
        playSound("boss_roar");
        triggerShake(state, 600, 6);
        bossCommit(boss, 700, 1700);
        bossHazard(state, boss, { shape: "ring", r: 30, maxR: 330, speed: 230, w: 20, delay: 700, mult: 0.8, color: "#a883e0", text: "A wave of cold passes through you!" });
        boss.nextRainAt = gameNow() + 2600;
        return;
      }
      bossCommit(boss, 900, 1500);
      playSound("cast_arcane");
      const late = phase === 3;
      const spots = [];
      for (let i = 0; i < 12 && spots.length < (late ? 3 : 2); i++) {
        const a = Math.random() * Math.PI * 2;
        const [bx, by] = centerOf(boss);
        const x = bx + Math.cos(a) * 110, y = by + Math.sin(a) * 110;
        if (!circleHitsSolidTile(state, x, y, MONSTER_RADIUS) && spots.every(([sx, sy]) => Math.hypot(sx - x, sy - y) > 60)) spots.push([x, y]);
      }
      spots.forEach(([x, y], i) => bossHazard(state, boss, {
        shape: "circle", x, y, r: 26, delay: 900, mult: 0, color: "#a883e0", fx: "slam",
        onFire: (s) => {
          const tx = Math.floor(x / TILE_SIZE), ty = Math.floor(y / TILE_SIZE);
          if (!isTileFreeForMonster(s, tx, ty)) return;
          const m = spawnFieldMonster(s, tx, ty, late && i === 0 ? "skeleton_mage" : "skeleton", { level: boss.enemy.level - 3, summoned: true });
          m.calledBy = boss.id;
          alertMonster(m, { pack: false });
        },
      }));
    },
    always(state, boss, now) {
      if (boss.phase < 2 || !boss.nextRainAt || now < boss.nextRainAt) return;
      boss.nextRainAt = now + 5200;
      for (let i = 0; i < 3; i++) {
        bossAfter(boss, i * 380, () => {
          const [x, y] = leadPoint(state, i * 160);
          spawnHazard(state, { shape: "circle", x, y, r: 42, delay: 900, source: boss, mult: 0.7, fx: "rift", color: "#a883e0", text: "Soulfire sears you!" });
        });
      }
    },
    attacks: [
      {
        id: "cleave", weight: 5, when: (s, b, d) => d < 125,
        start(state, boss) {
          const sweep = (delay) => bossHazard(state, boss, {
            shape: "cone", r: 112, half: 1.05, angle: angleToPlayer(state, boss), delay, mult: 1.2, text: "The Hollow King cleaves you!",
            onFire: (s) => { playSound("swing"); triggerShake(s, 160, 4); },
          });
          bossCommit(boss, 680, boss.phase >= 2 ? 2350 : 1600);
          sweep(680);
          if (boss.phase >= 2) bossAfter(boss, 820, () => { boss.windupUntil = gameNow() + 620; sweep(620); });
        },
      },
      {
        id: "spikes", weight: 4,
        start(state, boss) {
          const rows = (angle, offsets, delay) => {
            for (const off of offsets) {
              bossHazard(state, boss, { shape: "line", len: 400, w: 36, angle: angle + off, delay, mult: 1.1, fx: "spikes", lingerMs: 480, color: "#d8c890", text: "Bone spikes tear up through the floor!" });
            }
            bossAfter(boss, delay, () => { playSound("break"); triggerShake(state, 200, 4); });
          };
          const aim = angleToPlayer(state, boss);
          const hard = boss.phase >= 2;
          bossCommit(boss, 880, hard ? 2700 : 1900);
          rows(aim, hard ? [-0.7, -0.35, 0, 0.35, 0.7] : [-0.4, 0, 0.4], 880);
          if (hard) bossAfter(boss, 780, () => rows(aim, [-0.525, -0.175, 0.175, 0.525], 760)); // then the gaps
        },
      },
      {
        id: "gravestep", weight: 5, when: (s, b, d) => d > 170,
        start(state, boss, d) {
          const angle = angleToPlayer(state, boss);
          const [cx, cy] = centerOf(boss);
          const reach = Math.min(380, d + 30);
          const [x, y] = openGroundNear(state, boss, cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach);
          const len = Math.hypot(x - cx, y - cy);
          bossCommit(boss, 640, 1750);
          bossHazard(state, boss, { shape: "line", len, w: 46, angle: Math.atan2(y - cy, x - cx), delay: 640, mult: 1.2, fx: "rift", text: "The Hollow King runs you through!" });
          bossAfter(boss, 640, () => { playSound("dash"); startLeap(boss, x, y, 170, 0, null); });
        },
      },
    ],
  },

  guardian: {
    vanishes: true, // it returns to the arch, and must be called again
    wakeText: "The Guardian of the Between bars the way!",
    phases: [0.65, 0.3],
    gapMs: (b) => [1050, 800, 480][b.phase],
    onPhase(state, boss, phase) {
      playSound("boss_roar");
      triggerShake(state, 600, 6);
      bossCommit(boss, 700, 1500);
      bossHazard(state, boss, { shape: "ring", r: 30, maxR: 340, speed: 240, w: 20, delay: 700, mult: 0.8, color: "#b48cff", text: "The rift's breath throws you back!" });
      if (phase === 1) {
        flashWorld(state, "The Guardian steps between moments...", 2000);
        return;
      }
      boss.moveSpeed = boss.enemy.speed * 1.3;
      boss.nextRainAt = gameNow() + 2200;
      flashWorld(state, "The Guardian is enraged! The air itself is tearing!", 2600);
    },
    always(state, boss, now) {
      if (boss.phase < 2 || now < boss.nextRainAt) return;
      boss.nextRainAt = now + 3800;
      const [x, y] = centerOf(state.player);
      spawnHazard(state, { shape: "circle", x, y, r: 54, delay: 850, source: boss, mult: 0.8, fx: "rift", color: "#b48cff", text: "A rift opens beneath you!" });
    },
    attacks: [
      {
        id: "rift_slash", weight: 5,
        start(state, boss) {
          const cuts = boss.phase === 0 ? 2 : 3;
          const spin = Math.random() * Math.PI;
          const speed = boss.phase === 2 ? 0.85 : 1;
          for (let i = 0; i < cuts; i++) {
            bossAfter(boss, i * 240 * speed, () => {
              const [px, py] = centerOf(state.player);
              const a = spin + (i * Math.PI) / cuts + (Math.random() - 0.5) * 0.3;
              spawnHazard(state, {
                shape: "line", x: px - Math.cos(a) * 270, y: py - Math.sin(a) * 270, len: 540, w: 42, angle: a, delay: 780 * speed, source: boss, mult: 1.1, fx: "rift", lingerMs: 300,
                color: "#b48cff", text: "A rift slash cuts through you!", onFire: () => playSound("cast_arcane"),
              });
            });
          }
          bossCommit(boss, (780 + (cuts - 1) * 240) * speed, (780 + (cuts - 1) * 240) * speed + 900);
        },
      },
      {
        id: "blink", weight: 5, when: (s, b, d) => b.phase >= 1 || d > 230,
        start(state, boss) {
          const [px, py] = centerOf(state.player);
          const a = Math.random() * Math.PI * 2;
          const [x, y] = openGroundNear(state, boss, px + Math.cos(a) * 72, py + Math.sin(a) * 72);
          const wait = boss.phase === 2 ? 420 : 560;
          bossCommit(boss, wait + 540, wait + 540 + 1100);
          spawnHazard(state, { shape: "circle", x, y, r: 26, delay: wait, source: boss, mult: 0, fx: "rift", color: "#e8dcff", onFire: () => {} });
          bossAfter(boss, wait, () => {
            spawnDeathParticles(state, ...centerOf(boss), "#b48cff");
            boss.pixelX = x - TILE_SIZE / 2;
            boss.pixelY = y - TILE_SIZE / 2;
            updateDerivedTile(boss);
            pushPlayerOut(state, boss);
            spawnDeathParticles(state, x, y, "#e8dcff");
            playSound("dash");
            bossHazard(state, boss, { shape: "cone", r: 118, half: 1.25, angle: angleToPlayer(state, boss), delay: 540, mult: 1.25, text: "The Guardian strikes from nowhere!", onFire: () => playSound("swing") });
          });
        },
      },
      {
        id: "volley", weight: 4,
        start(state, boss) {
          const volley = { safeUntil: 0 };
          const orb = (angle, speed) => fireMonsterBolt(state, boss, angle, { kind: "rift_orb", speed, life: 3400, radius: 8, mult: 0.75, volley, text: "A rift orb bursts against you!" });
          const spiral = boss.phase >= 1 && Math.random() < 0.5;
          if (spiral) {
            const turns = boss.phase === 2 ? 34 : 26;
            bossCommit(boss, 650, 650 + turns * 55 + 1000);
            const from = angleToPlayer(state, boss) + 0.6;
            for (let i = 0; i < turns; i++) bossAfter(boss, 650 + i * 55, () => { orb(from + i * 0.42, 165); if (i % 6 === 0) playSound("cast_arcane"); });
            return;
          }
          const waves = boss.phase === 2 ? 3 : 2;
          bossCommit(boss, 650, 650 + waves * 420 + 900);
          const from = Math.random() * Math.PI;
          for (let w = 0; w < waves; w++) {
            bossAfter(boss, 650 + w * 420, () => {
              playSound("cast_arcane");
              for (let i = 0; i < 10; i++) orb(from + ((i + (w % 2) * 0.5) * Math.PI) / 5, 150);
            });
          }
        },
      },
      {
        id: "sweep", weight: 4, when: (s, b, d) => d < 110,
        start(state, boss) {
          bossCommit(boss, 680, 1550);
          bossHazard(state, boss, { shape: "cone", r: 108, half: 1.05, angle: angleToPlayer(state, boss), delay: 680, mult: 1.15, text: "The Guardian sweeps you aside!", onFire: () => playSound("swing") });
        },
      },
    ],
  },
};

// --- shots -----------------------------------------------------------------

function drawOrbShot(outer, inner, core) {
  return (ctx, proj) => {
    const x = Math.round(proj.x), y = Math.round(proj.y), r = proj.radius;
    const pulse = Math.floor(gameNow() / 110) % 2;
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = outer;
    ctx.fillRect(x - r - 2 - pulse, y - r + 2, (r + 2 + pulse) * 2, r * 2 - 4);
    ctx.fillRect(x - r + 2, y - r - 2 - pulse, r * 2 - 4, (r + 2 + pulse) * 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = inner;
    ctx.fillRect(x - r + 2, y - r + 2, r * 2 - 4, r * 2 - 4);
    ctx.fillStyle = core;
    ctx.fillRect(x - 3, y - 3, 6, 6);
    ctx.restore();
  };
}

Object.assign(PROJECTILE_DRAWERS, {
  wisp_orb: drawOrbShot("#8ee0d8", "#5fbfc0", "#eafffb"),
  shadow_bolt: drawOrbShot("#6a4a9a", "#8f6ac8", "#e2d2ff"),
  rift_orb: drawOrbShot("#b48cff", "#8e6fce", "#ffffff"),
  slime_glob: drawOrbShot("#3fae6a", "#59c46b", "#c8f5c0"),
  thorn_arrow(ctx, proj) {
    ctx.save();
    ctx.translate(proj.x, proj.y);
    ctx.rotate(proj.angle);
    ctx.fillStyle = "#6b4a2f";
    ctx.fillRect(-12, -1.5, 20, 3);
    ctx.fillStyle = "#d8dcc8";
    ctx.fillRect(6, -3, 6, 6);
    ctx.fillStyle = "#a8c05a";
    ctx.fillRect(-14, -4, 5, 8);
    ctx.restore();
  },
  web(ctx, proj) {
    const x = Math.round(proj.x), y = Math.round(proj.y);
    ctx.fillStyle = "rgba(235,235,245,0.85)";
    for (const [dx, dy, w, h] of [[-2, -10, 4, 20], [-10, -2, 20, 4], [-7, -7, 4, 4], [4, -7, 4, 4], [-7, 4, 4, 4], [4, 4, 4, 4]]) ctx.fillRect(x + dx, y + dy, w, h);
  },
});

// --- elite marks -----------------------------------------------------------

registerWorldLayer("ground", (ctx, state) => {
  for (const m of state.monsters) {
    if (m.enemy.rank !== "elite") continue;
    const [cx, cy] = centerOf(m);
    const r = monsterRadius(m) + 8;
    const spin = gameNow() / 900;
    m.enemy.affixes.forEach((id, k) => {
      ctx.fillStyle = ELITE_AFFIXES[id].color;
      for (let i = 0; i < 6; i++) {
        const a = spin * (k ? -1 : 1) + (i / 6) * Math.PI * 2 + k * 0.5;
        ctx.fillRect(Math.round((cx + Math.cos(a) * r) / 2) * 2 - 2, Math.round((cy + 10 + Math.sin(a) * r * 0.5) / 2) * 2 - 2, 4, 4);
      }
    });
  }
});

registerWorldLayer("above", (ctx, state) => {
  for (const m of state.monsters) {
    if (m.enemy.rank !== "elite") continue;
    const cx = Math.round(m.pixelX + TILE_SIZE / 2);
    const top = Math.round(m.pixelY) - 32;
    ctx.fillStyle = "#3a2a0a";
    ctx.fillRect(cx - 9, top - 7, 18, 10);
    ctx.fillStyle = "#f6d24a"; // a little crown
    ctx.fillRect(cx - 7, top - 1, 14, 3);
    for (const dx of [-7, -1.5, 4]) ctx.fillRect(cx + dx, top - 5, 3, 4);
    if (distToPlayer(state, m) > TILE_SIZE * 8) continue;
    ctx.font = "bold 9px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    const label = m.enemy.affixes.map((id) => ELITE_AFFIXES[id].label).join(" / ");
    const w = ctx.measureText(label).width + 8;
    const ly = m.pixelY + TILE_SIZE + 4;
    ctx.fillStyle = "rgba(10,14,12,0.75)";
    ctx.fillRect(cx - w / 2, ly, w, 12);
    ctx.fillStyle = ELITE_AFFIXES[m.enemy.affixes[0]].color;
    ctx.fillText(label, cx, ly + 9);
    ctx.textAlign = "left";
  }
});
