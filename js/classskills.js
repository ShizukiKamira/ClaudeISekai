// ---------------------------------------------------------------------------
// The skill table: what every class skill costs, does and says it does.
// Casting rules, the hotbar and the Skills tab are in skills.js.
//
// { id, name, type: "active"|"passive", level,
//   mp, cooldown: number (ms) or fn(player), before cooldownReduction,
//   params(player): the numbers the skill runs on, talents included,
//   describe(player, v): text built from those same numbers,
//   cast(state, player, v): returns false if there was nothing to hit, which
//     costs nothing and shows `noTarget`,
//   spell: plays the casting animation,
//   offGcd: usable during the global cooldown and doesn't start one }
// ---------------------------------------------------------------------------

const EAGLE_EYE_CRIT = 0.08;
const EAGLE_EYE_RANGE = 0.25;
const FOCUS_MP_PER_HIT = 2;
const SPELL_WEAVER_MS = 4000;
const BURN_MS = 4000;
const BLEED_MS = 4000;
const POISON_ARROW_MS = 6000;
const SNARE_LIFETIME_MS = 25000;
const VOLLEY_REPEAT_MULT = 0.4; // extra Multi-Shot arrows into the same target

// --- numbers and wording ---------------------------------------------------

function pctText(v) {
  return `${Math.round(v * 100)}%`;
}

function secsText(ms) {
  return `${Math.round(ms / 100) / 10}s`;
}

// The damage a hit of `mult` does before armour, crits and variance.
function expectedDamage(player, mult, magic = false) {
  return Math.round(playerAtk(player) * mult * (magic ? magicPower(player) : 1) * (1 + playerBonus(player, "damage")));
}

// Damage per second of a status that deals `share` of the player's attack.
function dotPower(player, share, magic = false) {
  return Math.max(1, expectedDamage(player, share, magic));
}

function parryChance(player) {
  return 0.1 + talentRank(player, "deflection") * 0.03 + playerBonus(player, "parry");
}

function siphonMp(player) {
  return 3 + talentRank(player, "deep_siphon");
}

function rhythmMp(player) {
  return 2 + talentRank(player, "adrenaline");
}

// --- targeting -------------------------------------------------------------

function monstersInRadius(state, x, y, r) {
  return state.monsters.filter((m) => {
    const [mx, my] = entityCenter(m);
    return Math.hypot(mx - x, my - y) <= r + monsterRadius(m);
  });
}

// Where the cursor points in the world, pulled in to `range` of the player.
function aimPoint(state, range) {
  const [cx, cy] = entityCenter(state.player);
  const dx = Input.mousePos.x + Camera.x - cx, dy = Input.mousePos.y + Camera.y - cy;
  const d = Math.hypot(dx, dy);
  const f = d > range ? range / d : 1;
  return { x: cx + dx * f, y: cy + dy * f };
}

function nearestMonster(state, x, y, range, except = []) {
  let best = null, bestDist = range;
  for (const m of state.monsters) {
    if (except.includes(m)) continue;
    const [mx, my] = entityCenter(m);
    const d = Math.hypot(mx - x, my - y) - monsterRadius(m);
    if (d <= bestDist && hasLineOfSight(state, x, y, mx, my)) {
      best = m;
      bestDist = d;
    }
  }
  return best;
}

// Runs fn once, `ms` from now, drawing fx.draw(ctx, t, now) until then.
function after(ms, fn, fx = {}) {
  const start = gameNow();
  addEffect({
    ...fx,
    ms: Infinity, // ends itself, so a long frame can't expire it before fn runs
    draw: fx.draw && ((ctx, _, now) => fx.draw(ctx, Math.min(1, (now - start) / ms), now)),
    update(_, now) {
      if (now - start < ms) return false;
      fn();
      return true;
    },
  });
}

// A skill held over time: ticks every `every` ms, can't be combined with other
// attacks, and is broken by a stun.
function channel(state, statusId, { ms, every, speedMult, tick, draw }) {
  const p = state.player;
  const start = gameNow();
  p.channelUntil = start + ms;
  applyStatus(state, p, statusId, { ms, speedMult });
  let ticks = 0;
  addEffect({
    ms: ms + 50,
    draw,
    update(_, now) {
      if (isStunned(p) || p.hp <= 0) {
        p.channelUntil = 0;
        consumeStatus(p, statusId);
        return true;
      }
      // One tick a frame: time lost to a hitch is not made up in a burst.
      if (now >= start + ticks * every && now < start + ms) {
        ticks = Math.max(ticks + 1, Math.floor((now - start) / every) + 1);
        tick(ticks);
      }
      return false;
    },
  });
}

// The channel itself is gone after any of these, so what it held must be too.
for (const event of ["gameLoaded", "locationEntered", "playerDied"]) {
  GameEvents.on(event, (state) => {
    state.player.channelUntil = 0;
    for (const id of ["whirlwind", "rapid_fire"]) consumeStatus(state.player, id);
  });
}

// --- mage ------------------------------------------------------------------

function castFireball(state, p, v) {
  playSound("cast_fire");
  const [x, y] = entityCenter(p);
  spawnProjectile(state, {
    kind: "fireball", x, y, angle: p.facingAngle, speed: 330, maxLifeMs: 1250, hitsAnimals: true,
    onHitMonster: (m) => {
      strikeMonster(state, m, { mult: v.mult, magic: true });
      if (v.burn) applyStatus(state, m, "burn", { ms: BURN_MS, power: dotPower(p, v.burn, true) });
      if (v.meteorRefundMs) reduceCooldown(p, "meteor", v.meteorRefundMs);
    },
    onHitAnimal: (a) => strikeAnimal(state, a, { mult: v.mult, magic: true }),
    onExpire: (proj) => {
      playSound("explosion");
      fxExplosion(state, proj.x, proj.y, v.radius, FIRE_COLORS, { shake: 3 });
      for (const m of monstersInRadius(state, proj.x, proj.y, v.radius)) {
        if (proj.alreadyHit.includes(m)) continue;
        strikeMonster(state, m, { mult: v.mult * v.splash, magic: true, from: proj, light: true });
        if (v.burn) applyStatus(state, m, "burn", { ms: BURN_MS, power: dotPower(p, v.burn, true) });
      }
    },
  });
}

function castFrostBolt(state, p, v) {
  playSound("cast_ice");
  const [x, y] = entityCenter(p);
  spawnProjectile(state, {
    kind: "slow", x, y, angle: p.facingAngle, speed: 420, maxLifeMs: 950,
    onHitMonster: (m) => {
      strikeMonster(state, m, { mult: v.mult, magic: true, knockback: 0.4 });
      applyCrowdControl(state, m, "slow", v.slowMs);
    },
    onExpire: (proj) => {
      burst(state, proj.x, proj.y, { count: 12, colors: ICE_COLORS, speed: 130, size: 3 });
      fxRing(proj.x, proj.y, 4, 24, "#8ec9e8", { layer: "above", size: 4, ms: 240 });
    },
  });
}

// The furthest open spot along `angle`. It passes over monsters and anything
// placed on the ground, but never through a solid tile.
function blinkDestination(state, angle, distance) {
  const p = state.player;
  const [cx, cy] = entityCenter(p);
  let spot = null;
  for (let d = PX_UNIT; d <= distance; d += PX_UNIT) {
    const x = cx + Math.cos(angle) * d, y = cy + Math.sin(angle) * d;
    if (circleHitsSolidTile(state, x, y, PLAYER_RADIUS)) break;
    if (!circleBlocked(state, x, y, PLAYER_RADIUS, null)) spot = { x, y, d };
  }
  return spot && spot.d >= TILE_SIZE / 2 ? spot : null;
}

function castBlink(state, p, v) {
  const [cx, cy] = entityCenter(p);
  const aim = aimPoint(state, v.range);
  const spot = blinkDestination(state, p.facingAngle, Math.max(TILE_SIZE * 1.5, Math.hypot(aim.x - cx, aim.y - cy)));
  if (!spot) return false;
  playSound("cast_arcane");
  p.pixelX = spot.x - TILE_SIZE / 2;
  p.pixelY = spot.y - TILE_SIZE / 2;
  p.dash = null;
  p.knockback = null;
  p.velX = 0;
  p.velY = 0;
  updateDerivedTile(p);
  p.invulnerableUntil = Math.max(p.invulnerableUntil, gameNow() + 150);
  if (v.haste) applyStatus(state, p, "haste", { ms: v.hasteMs, speedMult: 1 + v.haste });
  addEffect({
    ms: 420,
    draw(ctx, t) {
      ctx.globalAlpha = 1 - t;
      for (const [x, y, dir] of [[cx, cy, 1], [spot.x, spot.y, -1]]) {
        const r = dir > 0 ? 22 * (1 - t) : 8 + 26 * easeOutCubic(t);
        pixelArc(ctx, x, y, r, 6, "#8e6fce");
        for (let i = 0; i < 6; i++) fillBlock(ctx, x + (i - 2.5) * 6, y + 16 - t * (26 + (i % 3) * 12), 4, i % 2 ? "#c9b8f0" : "#ffffff");
      }
      for (let d = 0; d < spot.d; d += 12) {
        if (d / spot.d < t) continue;
        fillBlock(ctx, cx + Math.cos(p.facingAngle) * d, cy + Math.sin(p.facingAngle) * d, 6, "#c9b8f0");
      }
    },
  });
  return true;
}

function castFrostNova(state, p, v) {
  playSound("cast_ice");
  const [x, y] = entityCenter(p);
  for (const m of monstersInRadius(state, x, y, v.radius)) {
    strikeMonster(state, m, { mult: v.mult, magic: true, knockback: 0.2 });
    applyCrowdControl(state, m, "freeze", v.freezeMs);
  }
  if (v.barrier) applyStatus(state, p, "barrier", { ms: 6000, power: Math.round(p.maxHp * v.barrier) });
  addEffect({
    layer: "ground",
    ms: 900,
    draw(ctx, t) {
      const r = v.radius * easeOutCubic(Math.min(1, t * 2.4));
      ctx.globalAlpha = 0.45 * (1 - t);
      pixelDisc(ctx, x, y, r, "#8ec9e8");
      ctx.globalAlpha = 1 - t;
      pixelArc(ctx, x, y, r, 8, "#d8f1ff");
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const len = 10 + pixelHash(i, 2) * 14;
        for (let k = 0; k < len; k += 4) fillBlock(ctx, x + Math.cos(a) * (r - k), y + Math.sin(a) * (r - k) - k * 0.4, k < 6 ? 6 : 4, k < 6 ? "#ffffff" : "#8ec9e8");
      }
    },
  });
  burst(state, x, y, { count: 24, colors: ICE_COLORS, speed: v.radius * 2.2, size: 3, life: 0.5, gravity: 60 });
  triggerShake(state, 160, 3);
}

function castChainLightning(state, p, v) {
  const [x, y] = entityCenter(p);
  const aim = aimPoint(state, v.range);
  const inReach = state.monsters.filter((m) => {
    const [mx, my] = entityCenter(m);
    return Math.hypot(mx - x, my - y) <= v.range && hasLineOfSight(state, x, y, mx, my);
  });
  if (!inReach.length) return false;
  const fromAim = (m) => { const [mx, my] = entityCenter(m); return Math.hypot(mx - aim.x, my - aim.y); };
  let target = inReach.reduce((a, b) => (fromAim(b) < fromAim(a) ? b : a));
  playSound("cast_arcane");
  const struck = [], points = [{ x, y: y - 10 }];
  while (target && struck.length <= v.jumps) {
    const [tx, ty] = entityCenter(target);
    points.push({ x: tx, y: ty });
    burst(state, tx, ty, { count: 7, colors: ["#fff3b8", "#8ec9e8", "#ffffff"], speed: 150, size: 2.5, life: 0.3 });
    strikeMonster(state, target, { mult: v.mult * v.falloff ** struck.length, magic: true, light: struck.length > 0, knockback: 0.4 });
    struck.push(target);
    target = nearestMonster(state, tx, ty, v.jumpRange, struck);
  }
  fxLightning(points);
  return true;
}

function castMeteor(state, p, v) {
  playSound("cast_fire");
  const spot = aimPoint(state, v.range);
  dropMeteor(state, p, v, spot.x, spot.y, v.radius, v.mult, v.delay);
  for (let i = 0; i < v.aftershocks; i++) {
    const a = Math.random() * Math.PI * 2;
    dropMeteor(state, p, v, spot.x + Math.cos(a) * 62, spot.y + Math.sin(a) * 62, v.radius * 0.65, v.mult * 0.35, v.delay + 320 * (i + 1));
  }
}

// A pitted rock with a molten leading edge and a flickering tail behind it.
function drawMeteorRock(ctx, x, y, r, now) {
  const flicker = Math.floor(now / 50);
  const tail = [["#c9642f", 1.15, 0.5], ["#e8935a", 0.85, 0.7], ["#f6d97a", 0.5, 0.85]];
  for (const [color, width, alpha] of tail) {
    ctx.globalAlpha = alpha;
    for (let i = 9; i >= 1; i--) {
      const wob = (pixelHash(i, flicker) - 0.5) * r * 0.5;
      pixelDisc(ctx, x + i * r * 0.21 + wob, y - i * r * 0.56, r * width * (1 - i / 11), color);
    }
  }
  ctx.globalAlpha = 1;
  pixelDisc(ctx, x, y, r, "#e8935a");
  pixelDisc(ctx, x + r * 0.1, y - r * 0.16, r * 0.86, "#4a2f22");
  pixelDisc(ctx, x + r * 0.18, y - r * 0.3, r * 0.56, "#6b4630");
  for (let i = 0; i < 5; i++) {
    const a = pixelHash(i, 5) * Math.PI * 2, d = r * 0.6 * pixelHash(i, 6);
    fillBlock(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, 3, i % 2 ? "#2f1c14" : "#f6d97a");
  }
}

function dropMeteor(state, p, v, x, y, r, mult, delay) {
  after(delay, () => {
    playSound("explosion");
    fxExplosion(state, x, y, r, FIRE_COLORS, { ms: 620, shake: r / 11 });
    fxRing(x, y, r * 0.4, r * 1.35, "#f6d97a", { ms: 460, size: 8 });
    for (const m of monstersInRadius(state, x, y, r)) {
      strikeMonster(state, m, { mult, magic: true, from: { x, y }, knockback: 1.6 });
      applyStatus(state, m, "burn", { ms: BURN_MS, power: dotPower(p, v.burn, true) });
    }
    addEffect({
      layer: "ground",
      ms: 2600,
      draw(ctx, t, now) {
        ctx.globalAlpha = 0.4 * (1 - t);
        pixelDisc(ctx, x, y, r * 0.8, "#2a1a14");
        pixelDisc(ctx, x, y, r * 0.5, "#170d0a");
        ctx.globalAlpha = 1 - t;
        for (let i = 0; i < 14; i++) {
          const a = pixelHash(i, 31) * Math.PI * 2, d = pixelHash(i, 37) * r * 0.75;
          if (pixelHash(i, Math.floor(now / 120)) > t) fillBlock(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, i % 3 ? 3 : 5, FIRE_COLORS[i % 3]);
        }
      },
    });
  }, { layer: "ground", draw: (ctx, t, now) => drawTelegraph(ctx, x, y, r, t, now, "#e8935a", "#c94f4f") });
  addEffect({
    ms: delay,
    draw(ctx, t, now) {
      const k = (1 - t) ** 1.4;
      drawMeteorRock(ctx, x + k * 150, y - k * 420, Math.max(9, r * 0.24), now);
    },
  });
}

// --- swordsman -------------------------------------------------------------

function castCleave(state, p, v) {
  playSound("swing");
  p.meleeAnimKind = "blade";
  p.lastAttackAt = gameNow();
  sweepFx(state, {
    angle: p.facingAngle, half: v.halfAngle, ms: 300,
    blocks: [{ r: v.range, size: 8, color: "#c9a03a" }, { r: v.range - 10, size: 10, color: "#f2f2ec" }, { r: v.range - 22, size: 6, color: "#c7cdd4" }],
  });
  const reach = { range: v.range, halfAngle: v.halfAngle };
  const hits = meleeHitTargets(p, state.monsters, entityCenter, reach);
  for (const m of hits) strikeMonster(state, m, { mult: v.mult, knockback: 1.2 });
  for (const a of meleeHitTargets(p, state.animals.filter((o) => o.kind === "rabbit"), entityCenter, reach)) strikeAnimal(state, a, { mult: v.mult });
  reduceCooldown(p, "cleave", v.refundMs * hits.length);
}

function castCharge(state, p, v) {
  playSound("dash");
  startDash(state, p.facingAngle, v.range, v.dashMs);
  const dash = p.dash;
  addEffect({
    ms: v.dashMs + 200,
    draw(ctx, t) {
      const [cx, cy] = entityCenter(p);
      ctx.globalAlpha = 0.8 * (1 - t);
      const ux = Math.cos(p.facingAngle), uy = Math.sin(p.facingAngle);
      for (let i = 0; i < 9; i++) {
        const back = 10 + i * 9, side = ((i % 3) - 1) * 10;
        fillBlock(ctx, cx - ux * back - uy * side, cy - uy * back + ux * side, 6, i % 2 ? "#f2f2ec" : "#c9a03a");
      }
    },
    update() {
      const [cx, cy] = entityCenter(p);
      const met = monstersInRadius(state, cx, cy, PLAYER_RADIUS + 10);
      if (p.dash === dash && !met.length) return false;
      if (p.dash === dash) p.dash = null;
      const hits = met.length ? monstersInRadius(state, cx, cy, v.radius) : [];
      if (hits.length) {
        fxExplosion(state, cx + Math.cos(p.facingAngle) * 24, cy + Math.sin(p.facingAngle) * 24, 38, ["#8a5a32", "#c79a5a", "#f2f2ec", "#ffffff"], { ms: 300, shake: 6 });
        playSound("stun");
      }
      for (const m of hits) {
        strikeMonster(state, m, { mult: v.mult, knockback: 0.8 });
        applyCrowdControl(state, m, "stun", v.stunMs);
      }
      return true;
    },
  });
}

function castBattleShout(state, p, v) {
  playSound("buff");
  applyStatus(state, p, "battle_shout", { ms: v.ms, stats: { damage: v.damage, attackSpeed: v.attackSpeed } });
  const [x, y] = entityCenter(p);
  fxRing(x, y, 10, 90, "#e8a04a", { ms: 520, size: 8 });
  fxRing(x, y, 4, 60, "#f6d97a", { ms: 420, size: 6 });
  burst(state, x, y, { count: 16, colors: ["#e8a04a", "#c94f4f", "#f6d97a"], speed: 180, size: 3, gravity: -40 });
  triggerShake(state, 200, 3);
}

function castWhirlwind(state, p, v) {
  channel(state, "whirlwind", {
    ms: v.ms,
    every: v.every,
    tick: () => {
      playSound("swing");
      const [x, y] = entityCenter(p);
      let dealt = 0;
      for (const m of monstersInRadius(state, x, y, v.radius)) dealt += strikeMonster(state, m, { mult: v.mult, light: true, knockback: 0.1 }).dmg;
      if (v.heal && dealt) healPlayer(state, dealt * v.heal);
    },
    draw(ctx, t, now) {
      if (now >= p.channelUntil) return;
      const [x, y] = entityCenter(p);
      const spin = now / 62;
      for (let arm = 0; arm < 2; arm++) {
        const a = spin + arm * Math.PI;
        ctx.globalAlpha = 0.35;
        pixelArc(ctx, x, y, v.radius - 6, 8, "#c7cdd4", a - 1.9, a);
        ctx.globalAlpha = 0.9;
        pixelArc(ctx, x, y, v.radius - 4, 8, "#f2f2ec", a - 0.9, a);
        pixelArc(ctx, x, y, v.radius - 18, 6, "#c9a03a", a - 0.7, a);
        for (let d = 16; d < v.radius; d += 6) fillBlock(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, 6, d < 24 ? "#8a5a32" : "#f2f2ec");
      }
    },
  });
}

function castShieldWall(state, p, v) {
  playSound("buff");
  applyStatus(state, p, "shield_wall", { ms: v.ms, stats: { damageReduction: v.reduction } });
  const [x, y] = entityCenter(p);
  fxRing(x, y, 46, 22, "#c7cdd4", { ms: 360, size: 8, layer: "above" });
}

function castExecute(state, p, v) {
  const reach = meleeHitTargets(p, state.monsters, entityCenter, { range: v.range, halfAngle: Math.PI * 0.42 });
  if (!reach.length) return false;
  const health = (m) => m.currentHp / m.enemy.hp;
  const target = reach.reduce((a, b) => (health(b) < health(a) ? b : a));
  const finishing = health(target) <= v.threshold;
  const [x, y] = entityCenter(target);
  p.meleeAnimKind = "blade";
  p.lastAttackAt = gameNow();
  playSound("swing");
  addEffect({
    ms: 380,
    draw(ctx, t) {
      const cut = Math.min(1, t * 3.2);
      ctx.globalAlpha = 1 - t;
      for (let k = 0; k < cut; k += 0.04) {
        const width = Math.sin(k * Math.PI) * 14 + 4;
        fillBlock(ctx, x + 34 - k * 68, y - 58 + k * 92, width + 4, finishing ? "#8a2f2f" : "#4a5563");
        fillBlock(ctx, x + 34 - k * 68, y - 58 + k * 92, width, finishing ? "#ff7a6a" : "#f2f2ec");
      }
    },
  });
  burst(state, x, y, { count: finishing ? 22 : 10, colors: ["#c94f4f", "#8a2f2f", "#f2f2ec"], speed: 190, size: 3.5 });
  triggerShake(state, 240, finishing ? 7 : 4);
  strikeMonster(state, target, { mult: v.mult * (finishing ? v.finishMult : 1), knockback: 1.4 });
  if (target.currentHp <= 0) {
    resetCooldown(p, "execute");
    if (v.frenzyMs) applyStatus(state, p, "frenzy", { ms: v.frenzyMs, stats: { attackSpeed: v.frenzy } });
  }
  return true;
}

// --- ranger ----------------------------------------------------------------

function castMultiShot(state, p, v) {
  playSound("arrow");
  const hitCounts = new Map();
  const mult = (m) => {
    const already = hitCounts.get(m) || 0;
    hitCounts.set(m, already + 1);
    return v.mult * (already ? VOLLEY_REPEAT_MULT : 1);
  };
  for (let i = 0; i < v.arrows; i++) {
    const angle = p.facingAngle + (i / (v.arrows - 1) - 0.5) * v.spread;
    spawnArrow(state, { angle, mult, light: i % 2 === 1 });
  }
}

function applyPlayerPoison(state, p, monster, share) {
  applyStatus(state, monster, "poison", { ms: POISON_ARROW_MS, power: dotPower(p, share) });
  alertMonster(monster);
}

function fxPoisonCloud(state, x, y, r) {
  const colors = ["#3f8a3f", "#7cd65a", "#b8f08a", "#e4ffc8"];
  addEffect({
    ms: 700,
    draw(ctx, t) {
      ctx.globalAlpha = 0.4 * (1 - t);
      for (let i = 0; i < 9; i++) {
        const a = pixelHash(i, 41) * Math.PI * 2, d = pixelHash(i, 43) * r * easeOutCubic(t);
        pixelDisc(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d - t * 14, 8 + pixelHash(i, 47) * 12, colors[i % 3]);
      }
    },
  });
  burst(state, x, y, { count: 12, colors, speed: r * 1.8, size: 3, gravity: -30 });
}

function castPoisonArrow(state, p, v) {
  playSound("arrow");
  spawnArrow(state, {
    angle: p.facingAngle,
    mult: v.mult,
    kind: "poison_arrow",
    onHit: (m) => {
      const [x, y] = entityCenter(m);
      fxPoisonCloud(state, x, y, Math.max(26, v.radius));
      applyPlayerPoison(state, p, m, v.poison);
      if (v.radius) for (const other of monstersInRadius(state, x, y, v.radius)) applyPlayerPoison(state, p, other, v.poison);
    },
  });
}

function castEvasiveRoll(state, p, v) {
  playSound("dodge");
  const held = Input.moveVector();
  const angle = held ? Math.atan2(held.y, held.x) : p.facingAngle + Math.PI;
  startDash(state, angle, v.distance, v.rollMs);
  p.moving = true;
  applyStatus(state, p, "haste", { ms: v.hasteMs });
  if (v.sureShots) {
    consumeStatus(p, "sure_shot");
    applyStatus(state, p, "sure_shot", { ms: 6000, power: v.sureShots });
  }
  if (v.frenzy) applyStatus(state, p, "frenzy", { ms: v.frenzyMs, stats: { attackSpeed: v.frenzy } });
  const [x, y] = entityCenter(p);
  burst(state, x, y + 12, { count: 12, colors: ["#c8bfa0", "#8a7a5a"], speed: 80, size: 4, life: 0.45, gravity: -20 });
  addEffect({
    ms: v.rollMs,
    draw(ctx, t, now) {
      const [cx, cy] = entityCenter(p);
      ctx.globalAlpha = 0.8;
      const a = now / 40;
      pixelArc(ctx, cx, cy, 20, 4, "#8ff0c0", a, a + 2);
      pixelArc(ctx, cx, cy, 20, 4, "#8ff0c0", a + Math.PI, a + Math.PI + 2);
    },
  });
}

function castSnareTrap(state, p, v) {
  playSound("craft");
  const [x, y] = [p.pixelX + TILE_SIZE / 2, p.pixelY + TILE_SIZE / 2 + 8];
  const set = worldEffects.filter((fx) => fx.snare);
  if (set.length >= v.max) worldEffects = worldEffects.filter((fx) => fx !== set[0]);
  const armedAt = gameNow() + 350;
  addEffect({
    snare: true,
    layer: "ground",
    ms: SNARE_LIFETIME_MS,
    draw(ctx, t, now) {
      ctx.globalAlpha = now < armedAt ? 0.5 : t > 0.9 ? 0.6 : 1;
      drawSnare(ctx, x, y, 1);
    },
    update(_, now) {
      if (now < armedAt || !monstersInRadius(state, x, y, 12).length) return false;
      playSound("stun");
      fxRing(x, y, 10, v.radius, "#c79a5a", { ms: 340 });
      addEffect({ ms: 300, draw: (ctx, t) => { ctx.globalAlpha = 1 - t; drawSnare(ctx, x, y, 1 - easeOutCubic(Math.min(1, t * 3))); } });
      triggerShake(state, 160, 4);
      for (const m of monstersInRadius(state, x, y, v.radius)) {
        strikeMonster(state, m, { mult: v.mult, knockback: 0 });
        applyCrowdControl(state, m, "root", v.rootMs);
        if (v.bleed) applyStatus(state, m, "bleed", { ms: BLEED_MS, power: dotPower(p, v.bleed) });
      }
      return true;
    },
  });
}

// `open` 1 is set and waiting, 0 is snapped shut.
function drawSnare(ctx, x, y, open) {
  const half = 4 + open * 10;
  for (let i = -3; i <= 3; i++) {
    fillBlock(ctx, x + i * 6, y - half, 6, "#4a5563");
    fillBlock(ctx, x + i * 6, y + half, 6, "#4a5563");
    if (i % 2 === 0) continue;
    fillBlock(ctx, x + i * 6, y - half + 5, 4, "#c7cdd4");
    fillBlock(ctx, x + i * 6, y + half - 5, 4, "#c7cdd4");
  }
  fillBlock(ctx, x - 20, y, 6, "#4a5563");
  fillBlock(ctx, x + 20, y, 6, "#4a5563");
  fillBlock(ctx, x, y, 8, "#8a5a32");
  fillBlock(ctx, x, y, 4, "#c94f4f");
}

function castRapidFire(state, p, v) {
  channel(state, "rapid_fire", {
    ms: v.shots * v.every,
    every: v.every,
    speedMult: v.speedMult,
    tick: () => {
      aimTowardMouse(state);
      lockAim(p, v.every + 40);
      playSound("arrow");
      spawnArrow(state, { angle: p.facingAngle + (Math.random() - 0.5) * 0.12, mult: v.mult, light: true });
    },
  });
}

function castArrowStorm(state, p, v) {
  playSound("arrow");
  const { x, y } = aimPoint(state, v.range);
  const start = gameNow();
  let waves = 0;
  const ms = v.lead + v.waves * v.every;
  addEffect({
    layer: "ground",
    ms: ms + 500,
    draw(ctx, t, now) {
      const age = now - start;
      if (age < ms) drawTelegraph(ctx, x, y, v.radius, Math.min(1, age / v.lead), now, "#7cd65a", "#3f8a3f");
      // Spent arrows stay stuck in the ground until the storm fades.
      ctx.globalAlpha = Math.max(0, Math.min(1, (ms + 500 - age) / 500));
      for (let i = 0; i < waves * 5; i++) {
        const [ax, ay] = stormArrowSpot(x, y, v.radius, i);
        fillBlock(ctx, ax, ay - 6, 2, "#c79a5a");
        fillBlock(ctx, ax, ay - 2, 2, "#c79a5a");
        fillBlock(ctx, ax, ay - 10, 4, "#7cd65a");
      }
    },
    update(_, now) {
      if (waves >= v.waves || now < start + v.lead + waves * v.every) return false;
      waves += 1;
      playSound("arrow");
      for (const m of monstersInRadius(state, x, y, v.radius)) strikeMonster(state, m, { mult: v.mult, arrow: true, light: true, knockback: 0 });
      return false;
    },
  });
  addEffect({
    ms,
    draw(ctx, t, now) {
      for (let i = 0; i < v.waves * 5; i++) {
        const lands = start + v.lead + Math.floor(i / 5) * v.every + pixelHash(i, 61) * 80;
        const fall = (lands - now) / 260;
        if (fall < 0 || fall > 1) continue;
        const [ax, ay] = stormArrowSpot(x, y, v.radius, i);
        for (let k = 0; k < 4; k++) fillBlock(ctx, ax + fall * 40 + k * 1.5, ay - fall * 240 - k * 7, k === 0 ? 5 : 3, k === 0 ? "#f2f2ec" : k === 3 ? "#7cd65a" : "#c79a5a");
      }
    },
  });
}

function stormArrowSpot(x, y, r, i) {
  const a = pixelHash(i, 53) * Math.PI * 2, d = Math.sqrt(pixelHash(i, 59)) * r * 0.92;
  return [x + Math.cos(a) * d, y + Math.sin(a) * d];
}

// --- the table -------------------------------------------------------------

const CLASS_SKILLS = {
  mage: [
    {
      id: "fireball", name: "Fireball", type: "active", level: 1, spell: true,
      mp: (p) => 8 - talentRank(p, "quick_kindling"),
      cooldown: (p) => 1500 * (1 - 0.1 * talentRank(p, "quick_kindling")),
      params: (p) => ({
        mult: 1.5 * fireMult(p),
        radius: 46 * (1 + 0.35 * talentRank(p, "blast_wave")),
        splash: 0.5 + 0.15 * talentRank(p, "blast_wave"),
        burn: 0.1 * talentRank(p, "ignite"),
        meteorRefundMs: talentRank(p, "cataclysm") * 750,
      }),
      describe: (p, v) => `Hurls a bolt of flame for ${expectedDamage(p, v.mult, true)} damage that bursts on impact, catching everything close by for ${pctText(v.splash)} of that.`
        + (v.burn ? ` Burns for ${dotPower(p, v.burn, true)} a second over ${secsText(BURN_MS)}.` : ""),
      cast: castFireball,
    },
    {
      id: "mana_siphon", name: "Mana Siphon", type: "passive", level: 1,
      describe: (p) => `Every staff swing that lands a hit draws back ${siphonMp(p)} MP.`,
    },
    {
      id: "slow", name: "Frost Bolt", type: "active", level: 2, spell: true, mp: 10, cooldown: 6000,
      params: (p) => ({ mult: 1.2, slowMs: 4000 + 1000 * talentRank(p, "deep_chill") }),
      describe: (p, v) => `A fast shard of ice: ${expectedDamage(p, v.mult, true)} damage, and the target moves at half speed for ${secsText(v.slowMs)}. Bosses are slowed less.`,
      cast: castFrostBolt,
    },
    {
      id: "blink", name: "Blink", type: "active", level: 3, spell: true, offGcd: true, mp: 8,
      cooldown: (p) => 10000 - 1500 * talentRank(p, "phase_shift"),
      noTarget: "No room to blink there.",
      params: (p) => ({ range: 180, haste: [0, 0.2, 0.35][talentRank(p, "phase_shift")], hasteMs: 3000 }),
      describe: (p, v) => `Step through space toward the cursor, up to ${v.range / TILE_SIZE} tiles, past any enemy in the way but not through walls or trees.`
        + (v.haste ? ` You move ${pctText(v.haste)} faster for ${secsText(v.hasteMs)} afterwards.` : ""),
      cast: castBlink,
    },
    {
      id: "spell_weaver", name: "Spell Weaver", type: "passive", level: 4,
      describe: () => `After casting a spell, your next staff swing within ${secsText(SPELL_WEAVER_MS)} deals ${pctText(SPELL_WEAVER_MULT)} damage as magic.`,
    },
    {
      id: "frost_nova", name: "Frost Nova", type: "active", level: 5, spell: true, mp: 16, cooldown: 14000,
      params: (p) => ({
        mult: 0.9,
        radius: 100 * (1 + 0.15 * talentRank(p, "permafrost")),
        freezeMs: 1800 + 500 * talentRank(p, "permafrost"),
        barrier: talentRank(p, "ice_barrier") ? 0.25 : 0,
      }),
      describe: (p, v) => `Ice erupts around you for ${expectedDamage(p, v.mult, true)} damage and freezes every enemy within ${Math.round((v.radius / TILE_SIZE) * 10) / 10} tiles solid for ${secsText(v.freezeMs)}. Bosses are only slowed.`
        + (v.barrier ? ` Wraps you in a barrier that absorbs ${Math.round(p.maxHp * v.barrier)} damage.` : ""),
      cast: castFrostNova,
    },
    {
      id: "chain_lightning", name: "Chain Lightning", type: "active", level: 7, spell: true, mp: 18, cooldown: 8000,
      noTarget: "No enemy in range.",
      params: (p) => ({ mult: 1.5, jumps: 3 + talentRank(p, "forked_lightning"), falloff: 0.8, range: 320, jumpRange: 150 }),
      describe: (p, v) => `Strikes the enemy nearest the cursor instantly for ${expectedDamage(p, v.mult, true)} damage, then leaps to ${v.jumps} more, losing ${pctText(1 - v.falloff)} with each jump. Never misses.`,
      cast: castChainLightning,
    },
    {
      id: "meteor", name: "Meteor", type: "active", level: 10, spell: true, mp: 34, cooldown: 24000,
      params: (p) => ({ mult: 3.2 * fireMult(p), radius: 92, delay: 900, burn: 0.2, range: 280, aftershocks: talentRank(p, "cataclysm") * 2 }),
      describe: (p, v) => `Calls a burning rock down on the cursor. After ${secsText(v.delay)} it lands for ${expectedDamage(p, v.mult, true)} damage to everything in the circle and leaves it burning for ${dotPower(p, v.burn, true)} a second.`
        + (v.aftershocks ? ` ${v.aftershocks} smaller rocks follow.` : ""),
      cast: castMeteor,
    },
  ],

  swordsman: [
    {
      id: "cleave", name: "Cleave", type: "active", level: 1, mp: 6, cooldown: 4000,
      params: (p) => ({ mult: 1.5 * (1 + 0.15 * talentRank(p, "deep_cleave")), range: 86, halfAngle: 1.75, refundMs: 400 * talentRank(p, "deep_cleave") }),
      describe: (p, v) => `A wide sweep that hits everything in front of and beside you for ${expectedDamage(p, v.mult)} damage.`
        + (v.refundMs ? ` Each enemy hit takes ${secsText(v.refundMs)} off the cooldown.` : ""),
      cast: castCleave,
    },
    {
      id: "parry", name: "Parry", type: "passive", level: 1,
      describe: (p) => `${pctText(parryChance(p))} chance to turn aside any blow. A blow that would kill you is parried half the time, a reflex that needs ${FATAL_PARRY_COOLDOWN_MS / 1000}s to recover.`,
    },
    {
      id: "battle_rhythm", name: "Battle Rhythm", type: "passive", level: 1,
      describe: (p) => `Each swing that lands restores ${rhythmMp(p)} MP, and the finisher of a three-hit combo restores ${rhythmMp(p) * 2}. The finisher deals ${pctText(finisherMult(p))} damage.`,
    },
    {
      id: "charge", name: "Charge", type: "active", level: 2, mp: 8, cooldown: 10000,
      params: () => ({ mult: 1.2, range: 210, dashMs: 230, radius: 40, stunMs: 1200 }),
      describe: (p, v) => `Rush up to ${Math.round((v.range / TILE_SIZE) * 10) / 10} tiles toward the cursor, untouchable on the way, and slam into the first enemy for ${expectedDamage(p, v.mult)} damage, stunning it for ${secsText(v.stunMs)}. Bosses can't be stunned.`,
      cast: castCharge,
    },
    {
      id: "battle_shout", name: "Battle Shout", type: "active", level: 3, mp: 10, cooldown: 24000,
      params: (p) => ({ ms: 10000 + 2500 * talentRank(p, "rallying_cry"), damage: 0.2, attackSpeed: 0.1 * talentRank(p, "rallying_cry") }),
      describe: (p, v) => `A roar that raises all damage you deal by ${pctText(v.damage)}${v.attackSpeed ? ` and your attack speed by ${pctText(v.attackSpeed)}` : ""} for ${secsText(v.ms)}.`,
      cast: castBattleShout,
    },
    {
      id: "whirlwind", name: "Whirlwind", type: "active", level: 5, mp: 16, cooldown: 13000,
      params: (p) => ({ mult: 0.7, ms: 2100, every: 300, radius: 78, heal: 0.1 * talentRank(p, "bloody_whirl") }),
      describe: (p, v) => `Spin for ${secsText(v.ms)}, hitting everything around you ${Math.round(v.ms / v.every)} times for ${expectedDamage(p, v.mult)} damage. You can walk while spinning.`
        + (v.heal ? ` Heals you for ${pctText(v.heal)} of the damage.` : ""),
      cast: castWhirlwind,
    },
    {
      id: "shield_wall", name: "Shield Wall", type: "active", level: 7, offGcd: true, mp: 12,
      cooldown: (p) => 28000 - 4000 * talentRank(p, "bulwark"),
      params: (p) => ({ ms: 5000 + 1000 * talentRank(p, "bulwark"), reduction: 0.5 }),
      describe: (p, v) => `Brace for ${secsText(v.ms)}: you take ${pctText(v.reduction)} less damage and can't be knocked back.`,
      cast: castShieldWall,
    },
    {
      id: "execute", name: "Execute", type: "active", level: 10, mp: 14, cooldown: 9000,
      noTarget: "No enemy in reach.",
      params: (p) => ({
        mult: 1.8, finishMult: 2.4, range: 84,
        threshold: talentRank(p, "executioner") ? 0.45 : 0.3,
        frenzy: 0.3, frenzyMs: talentRank(p, "executioner") * 5000,
      }),
      describe: (p, v) => `One heavy blow for ${expectedDamage(p, v.mult)} damage, or ${expectedDamage(p, v.mult * v.finishMult)} against an enemy below ${pctText(v.threshold)} health. A kill makes it ready again at once${v.frenzyMs ? ` and speeds up your attacks by ${pctText(v.frenzy)} for ${secsText(v.frenzyMs)}` : ""}.`,
      cast: castExecute,
    },
  ],

  ranger: [
    {
      id: "multi_shot", name: "Multi-Shot", type: "active", level: 1, mp: 8, cooldown: 5000,
      params: (p) => ({ arrows: 5 + 2 * talentRank(p, "split_volley"), mult: 0.8, spread: 0.85 }),
      describe: (p, v) => `Looses ${v.arrows} arrows in a fan for ${expectedDamage(p, v.mult)} damage each. Extra arrows into the same enemy do ${pctText(VOLLEY_REPEAT_MULT)} of that.`,
      cast: castMultiShot,
    },
    {
      id: "hunters_focus", name: "Hunter's Focus", type: "passive", level: 1,
      describe: () => `Every basic arrow that hits restores ${FOCUS_MP_PER_HIT} MP.`,
    },
    {
      id: "poison_arrow", name: "Poison Arrow", type: "active", level: 2, mp: 9, cooldown: 7000,
      params: (p) => ({ mult: 0.8, poison: 0.3 * (1 + 0.15 * talentRank(p, "potent_toxins")), radius: [0, 55, 85][talentRank(p, "spreading_venom")] }),
      describe: (p, v) => `An arrow for ${expectedDamage(p, v.mult)} damage that poisons for ${dotPower(p, v.poison)} a second over ${secsText(POISON_ARROW_MS)}.`
        + (v.radius ? " The venom bursts onto everyone near the target." : ""),
      cast: castPoisonArrow,
    },
    {
      id: "evasive_roll", name: "Evasive Roll", type: "active", level: 3, offGcd: true, mp: 5,
      cooldown: (p) => 8000 - 1000 * talentRank(p, "tumble"),
      params: (p) => ({
        distance: 130, rollMs: 240, hasteMs: 2500,
        sureShots: talentRank(p, "tumble"),
        frenzy: 0.4 * talentRank(p, "adrenaline_rush"), frenzyMs: 4000,
      }),
      describe: (p, v) => `Roll the way you're moving, or away from the cursor, untouchable for ${secsText(v.rollMs)}, then move 25% faster for ${secsText(v.hasteMs)}.`
        + (v.sureShots ? ` Your next ${v.sureShots === 1 ? "arrow is a sure critical hit" : `${v.sureShots} arrows are sure critical hits`}.` : "")
        + (v.frenzy ? ` Attack speed rises by ${pctText(v.frenzy)} for ${secsText(v.frenzyMs)}.` : ""),
      cast: castEvasiveRoll,
    },
    {
      id: "eagle_eye", name: "Eagle Eye", type: "passive", level: 4,
      describe: () => `Your arrows fly ${pctText(EAGLE_EYE_RANGE)} further and everything you do has ${pctText(EAGLE_EYE_CRIT)} more chance to be a critical hit.`,
    },
    {
      id: "snare_trap", name: "Snare Trap", type: "active", level: 5, mp: 10, cooldown: 11000,
      params: (p) => ({ mult: 1.3, radius: 56, rootMs: 2500, max: 1 + talentRank(p, "barbed_snares"), bleed: 0.25 * talentRank(p, "barbed_snares") }),
      describe: (p, v) => `Sets iron jaws at your feet. The first enemy to step on them springs the trap: ${expectedDamage(p, v.mult)} damage and ${secsText(v.rootMs)} rooted for everything close by. Bosses are only slowed. Up to ${v.max} at once.`
        + (v.bleed ? ` Victims bleed for ${dotPower(p, v.bleed)} a second.` : ""),
      cast: castSnareTrap,
    },
    {
      id: "rapid_fire", name: "Rapid Fire", type: "active", level: 7, mp: 16, cooldown: 15000,
      params: (p) => ({ shots: talentRank(p, "barrage") ? 15 : 10, every: 180, mult: 0.5, speedMult: talentRank(p, "barrage") ? 1 : STATUS_DEFS.rapid_fire.speedMult }),
      describe: (p, v) => `Empties the quiver at the cursor: ${v.shots} arrows in ${secsText(v.shots * v.every)} for ${expectedDamage(p, v.mult)} damage each. ${v.speedMult < 1 ? "You move slowly while firing." : "You move at full speed while firing."}`,
      cast: castRapidFire,
    },
    {
      id: "arrow_storm", name: "Arrow Storm", type: "active", level: 10, mp: 30, cooldown: 24000,
      params: () => ({ mult: 0.6, waves: 8, every: 350, lead: 500, radius: 95, range: 320 }),
      describe: (p, v) => `Arrows rain on the cursor for ${secsText(v.waves * v.every)}, hitting everything in the circle ${v.waves} times for ${expectedDamage(p, v.mult)} damage.`,
      cast: castArrowStorm,
    },
  ],
};

function fireMult(player) {
  return 1 + 0.04 * talentRank(player, "searing_heat");
}

registerStatSource((player) => (hasPassive(player, "eagle_eye") ? { critChance: EAGLE_EYE_CRIT } : null));
