// ---------------------------------------------------------------------------
// Live combat: the player swings a sword or casts a fireball directly on the
// map with an attack key, monsters strike back automatically while
// adjacent - there is no separate battle screen or menu.
// ---------------------------------------------------------------------------

function triggerShrineEvent(state) {
  Dialogue.show(SHRINE_INTRO_TEXT, {
    onComplete: () => {
      const spot = facingTile(state.player);
      const x = isTileFreeForMonster(state, spot.x, spot.y) ? spot.x : state.player.tileX;
      const y = isTileFreeForMonster(state, spot.x, spot.y) ? spot.y : state.player.tileY;
      spawnBossMonster(state, x, y);
    },
  });
}

function rollVariance() {
  return Math.floor(Math.random() * 5) - 2;
}

function applyItemEffect(state, itemId) {
  const p = state.player;
  const entry = p.inventory.find((i) => i.item === itemId);
  if (!entry || entry.qty <= 0) return null;
  const data = ITEMS[itemId];
  let message = null;
  if (data.heal) {
    p.hp = Math.min(p.maxHp, p.hp + data.heal);
    message = `You use a ${data.name} and recover ${data.heal} HP.`;
  } else if (data.restoreMp) {
    p.mp = Math.min(p.maxMp, p.mp + data.restoreMp);
    message = `You use a ${data.name} and recover ${data.restoreMp} MP.`;
  } else if (data.restoreHunger && !data.restoreThirst) {
    p.hunger = Math.min(HUNGER_MAX, p.hunger + data.restoreHunger);
    message = `You eat the ${data.name} and recover ${data.restoreHunger} Hunger.`;
  } else if (data.restoreThirst) {
    p.thirst = Math.min(THIRST_MAX, p.thirst + data.restoreThirst);
    if (data.restoreHunger) p.hunger = Math.min(HUNGER_MAX, p.hunger + data.restoreHunger);
    message = data.restoreHunger
      ? `You eat the ${data.name} and recover ${data.restoreHunger} Hunger and ${data.restoreThirst} Thirst.`
      : `You drink the ${data.name} and recover ${data.restoreThirst} Thirst.`;
    if (data.poisonChance && Math.random() < data.poisonChance) {
      applyPoison(state);
      message += " It tasted foul - you feel sick!";
    }
  }
  if (!message) return null;
  removeItem(state, itemId, 1);
  if (data.leavesFlask) addItem(state, "empty_flask", 1);
  playSound(data.restoreHunger ? "eat" : "drink");
  return message;
}

function applyPoison(state) {
  applyStatus(state, state.player, "poison", { ms: POISON_DURATION_MS, power: POISON_DAMAGE_PER_TICK });
}

// Every entity (a monster's tile, or an explicit pixel target) within
// MELEE_RANGE of the player and inside a MELEE_HALF_ANGLE cone around their
// continuous facing angle - the free-aim replacement for the old fixed
// 3-tile-wide line, letting a swing land in any of 8 directions including
// the diagonals.
function meleeHitTargets(player, entities, getCenter) {
  const cx = player.pixelX + TILE_SIZE / 2, cy = player.pixelY + TILE_SIZE / 2;
  return entities.filter((e) => {
    const [ex, ey] = getCenter(e);
    const dx = ex - cx, dy = ey - cy;
    const d = Math.hypot(dx, dy);
    if (d > MELEE_RANGE) return false;
    if (d < 1) return true; // degenerate case: standing exactly on the player
    let diff = Math.abs(Math.atan2(dy, dx) - player.facingAngle);
    diff = Math.min(diff, Math.PI * 2 - diff);
    return diff <= MELEE_HALF_ANGLE;
  });
}

// Points the player's continuous facing angle straight at wherever the
// mouse cursor currently sits, in world space - called right before an
// attack resolves so melee and fireball both aim anywhere around the
// player (including diagonals), not only 4 cardinal directions.
function aimTowardMouse(state) {
  const p = state.player;
  const worldX = Input.mousePos.x + Camera.x;
  const worldY = Input.mousePos.y + Camera.y;
  const cx = p.pixelX + TILE_SIZE / 2, cy = p.pixelY + TILE_SIZE / 2;
  const dx = worldX - cx, dy = worldY - cy;
  if (Math.hypot(dx, dy) < 2) {
    // Mouse is essentially on the player - keep the current facing, but
    // resync facingAngle from dir in case something (e.g. a direct
    // `player.dir = "right"` assignment) set dir alone without it.
    const [fx, fy] = dir8Vec(p.dir);
    p.facingAngle = Math.atan2(fy, fx);
    return;
  }
  p.facingAngle = Math.atan2(dy, dx);
  p.dir = angleToDir8(p.facingAngle);
}

const BASE_CRIT_CHANCE = 0.05;
const BASE_CRIT_MULT = 1.5;

function attackCooldownMs(player) {
  return ATTACK_COOLDOWN_MS / (1 + playerBonus(player, "attackSpeed"));
}

// The one place outgoing player damage is worked out: `mult` scales ATK for
// skills, magic also applies magicPower. Armour is mitigated here, so the
// result goes straight to damageMonster.
function rollPlayerHit(player, monster, { mult = 1, magic = false } = {}) {
  const crit = Math.random() < BASE_CRIT_CHANCE + playerBonus(player, "critChance");
  let raw = playerAtk(player) * mult * (magic ? magicPower(player) : 1) + rollVariance();
  if (crit) raw *= BASE_CRIT_MULT + playerBonus(player, "critDamage");
  return { dmg: mitigateDamage(Math.max(1, raw), monster.enemy.def), crit };
}

// F always swings a melee attack, regardless of class - a mage's active
// skill (e.g. Fireball) is cast from the hotbar instead, via a number key.
function tryPlayerAttack(state) {
  const p = state.player;
  if (!p.class) return;
  const now = gameNow();
  if (now < p.attackCooldownUntil) return;

  aimTowardMouse(state);
  const weaponKind = getWeaponKind(p);
  p.meleeAnimKind = weaponKind === "staff" ? "staff" : weaponKind ? "blade" : "fists";
  p.attackCooldownUntil = now + attackCooldownMs(p);
  p.lastAttackAt = now;

  // Resolve the swing against monsters' current positions - the cone check
  // uses each monster's live pixel center, so free-roaming movement can't
  // dodge a swing already landing on it.
  const monsterCenter = (m) => [m.pixelX + TILE_SIZE / 2, m.pixelY + TILE_SIZE / 2];
  playSound("swing");
  const hits = meleeHitTargets(p, state.monsters, monsterCenter);
  for (const m of hits) {
    const { dmg, crit } = rollPlayerHit(p, m);
    damageMonster(state, m, dmg, { crit });
  }

  // Rabbits are unarmored and never fight back, but otherwise take damage
  // just like a field monster - the direct alternative to a loaded trap.
  const rabbitHits = meleeHitTargets(p, state.animals.filter((a) => a.kind === "rabbit"), monsterCenter);
  for (const a of rabbitHits) {
    const dmg = Math.max(2, playerAtk(p) + rollVariance());
    damageAnimal(state, a, dmg);
  }
}

// Dispatches a hotbar slot press/click to whichever it holds: the class's
// assigned active skill, or a dragged-on consumable (with its own per-slot
// cooldown, independent of the global attack cooldown).
function activateHotbarSlot(state, slotIndex) {
  const p = state.player;
  const val = p.hotbar[slotIndex];
  if (!val) return;
  const skill = findClassSkillById(p.class, val);
  if (skill && skill.type === "active") {
    castHotbarSkill(state, slotIndex);
  } else if (ITEMS[val] && ITEMS[val].type === "consumable") {
    useHotbarItem(state, slotIndex);
  }
}

function useHotbarItem(state, slotIndex) {
  const p = state.player;
  const itemId = p.hotbar[slotIndex];
  const data = ITEMS[itemId];
  if (!data || data.type !== "consumable") return;
  const now = gameNow();
  if (now < (p.hotbarCooldownUntil[slotIndex] || 0)) return;
  if (!hasItem(state, itemId)) {
    state.worldFlashMessage = `Out of ${data.name}.`;
    state.worldFlashUntil = now + 1000;
    return;
  }
  const message = applyItemEffect(state, itemId);
  p.hotbarCooldownUntil[slotIndex] = now + HOTBAR_ITEM_COOLDOWN_MS;
  if (message) {
    state.worldFlashMessage = message;
    state.worldFlashUntil = now + 1400;
  }
}

// Casts the active skill assigned to a hotbar slot (1-9). Passive skills
// (e.g. Parry) are always active and never occupy a slot.
function castHotbarSkill(state, slotIndex) {
  const p = state.player;
  const skillId = p.hotbar[slotIndex];
  if (!skillId) return;
  const skill = findClassSkillById(p.class, skillId);
  if (!skill || skill.type !== "active") return;

  const now = gameNow();
  if (now < p.attackCooldownUntil) return;

  if (skillId === "fireball") {
    if (p.mp < FIREBALL_MP_COST) {
      state.worldFlashMessage = "Not enough MP!";
      state.worldFlashUntil = now + 1000;
      return;
    }
    aimTowardMouse(state);
    // A blade can't channel magic - casting always uses the barehanded gesture
    // unless a staff is actually equipped, even for a mage holding a sword.
    p.castAnimKind = getWeaponKind(p) === "staff" ? "staff" : "hands";
    p.lastCastAt = now;
    p.mp -= FIREBALL_MP_COST;
    p.attackCooldownUntil = now + ATTACK_COOLDOWN_MS;
    spawnFireball(state, p);
  } else if (skillId === "slow") {
    if (now < p.slowCooldownUntil) {
      state.worldFlashMessage = "Slow is still cooling down!";
      state.worldFlashUntil = now + 1000;
      return;
    }
    if (p.mp < SLOW_MP_COST) {
      state.worldFlashMessage = "Not enough MP!";
      state.worldFlashUntil = now + 1000;
      return;
    }
    aimTowardMouse(state);
    p.castAnimKind = getWeaponKind(p) === "staff" ? "staff" : "hands";
    p.lastCastAt = now;
    p.mp -= SLOW_MP_COST;
    p.attackCooldownUntil = now + ATTACK_COOLDOWN_MS;
    p.slowCooldownUntil = now + SLOW_COOLDOWN_MS;
    spawnSlowBolt(state, p);
  }
}

function spawnFireball(state, player) {
  spawnProjectile(state, {
    kind: "fireball",
    x: player.pixelX + TILE_SIZE / 2,
    y: player.pixelY + TILE_SIZE / 2,
    angle: player.facingAngle,
    speed: FIREBALL_SPEED,
    maxLifeMs: FIREBALL_MAX_LIFE_MS,
    hitsAnimals: true,
    onHitMonster: (monster) => {
      const { dmg, crit } = rollPlayerHit(player, monster, { mult: 1.6, magic: true });
      damageMonster(state, monster, dmg, { crit });
    },
    onHitAnimal: (animal) => damageAnimal(state, animal, Math.round(playerAtk(player) * 1.6 * magicPower(player))),
  });
}

function spawnSlowBolt(state, player) {
  spawnProjectile(state, {
    kind: "slow",
    x: player.pixelX + TILE_SIZE / 2,
    y: player.pixelY + TILE_SIZE / 2,
    angle: player.facingAngle,
    speed: SLOW_SPEED,
    maxLifeMs: SLOW_MAX_LIFE_MS,
    onHitMonster: (monster) => applySlow(state, monster),
  });
}

// ---------------------------------------------------------------------------
// Projectiles, fired by either side. `owner: "monster"` ones hit the player.
// { kind, owner, x, y, angle, speed, maxLifeMs, radius, pierce,
//   onHitMonster(monster), onHitAnimal(animal), onHitPlayer(), onExpire(proj) }
// `kind` picks the sprite from PROJECTILE_DRAWERS (world.js).
// ---------------------------------------------------------------------------

const PROJECTILE_RADIUS = 7;
const PROJECTILE_BLOCKERS = new Set([TILE.TREE, TILE.ROCK, TILE.WALL, TILE.ROOF, TILE.BUSH]);

function spawnProjectile(state, spec) {
  const proj = {
    owner: "player",
    radius: PROJECTILE_RADIUS,
    pierce: false,
    ...spec,
    vx: Math.cos(spec.angle) * spec.speed,
    vy: Math.sin(spec.angle) * spec.speed,
    spawnedAt: gameNow(),
    alreadyHit: [],
  };
  state.projectiles.push(proj);
  return proj;
}

function projectileBlockedAt(state, x, y) {
  const row = state.map[Math.floor(y / TILE_SIZE)];
  const tile = row && row[Math.floor(x / TILE_SIZE)];
  return tile === undefined || PROJECTILE_BLOCKERS.has(tile);
}

// Returns true if the projectile is spent.
function resolveProjectileHits(state, proj) {
  const touches = (e, r) =>
    !proj.alreadyHit.includes(e) &&
    Math.hypot(proj.x - (e.pixelX + TILE_SIZE / 2), proj.y - (e.pixelY + TILE_SIZE / 2)) <= proj.radius + r;
  const strike = (target, fn) => {
    proj.alreadyHit.push(target);
    fn(target);
    return !proj.pierce;
  };
  if (proj.owner === "monster") {
    return touches(state.player, PLAYER_RADIUS) && strike(state.player, () => proj.onHitPlayer());
  }
  for (const m of [...state.monsters]) {
    if (touches(m, monsterRadius(m)) && strike(m, proj.onHitMonster)) return true;
  }
  if (!proj.hitsAnimals) return false;
  for (const a of [...state.animals]) {
    if (touches(a, MONSTER_RADIUS) && strike(a, proj.onHitAnimal)) return true;
  }
  return false;
}

function updateProjectiles(state, dt) {
  const now = gameNow();
  const live = state.projectiles;
  state.projectiles = []; // onHit handlers may spawn new ones mid-loop
  const kept = live.filter((proj) => {
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    const spent = now - proj.spawnedAt > proj.maxLifeMs || projectileBlockedAt(state, proj.x, proj.y) || resolveProjectileHits(state, proj);
    if (spent && proj.onExpire) proj.onExpire(proj);
    return !spent;
  });
  state.projectiles = kept.concat(state.projectiles);
}

// Halves the hit monster's move speed for SLOW_DURATION_MS - re-applying
// while already slowed just refreshes the duration rather than stacking.
function applySlow(state, monster) {
  resetOutOfCombat(state);
  applyStatus(state, monster, "slow", { ms: SLOW_DURATION_MS });
  monster.floatText = { text: "Slowed!", until: gameNow() + 700 };
  logEvent(state, `Slowed ${monster.enemy.name}.`, "damage");
  // Getting hit (even by a non-damaging spell) wakes the monster up, same
  // as a fireball landing from range.
  alertMonster(monster);
}

function attemptParry(player, incomingDmg) {
  if (player.class !== "swordsman") return { parried: false };
  const now = gameNow();
  const wouldBeFatal = incomingDmg >= player.hp;
  if (wouldBeFatal && now - player.fatalParryUsedAt > FATAL_PARRY_COOLDOWN_MS) {
    if (Math.random() < 0.5) {
      player.fatalParryUsedAt = now;
      return { parried: true, fatal: true };
    }
  }
  if (Math.random() < 0.1) return { parried: true, fatal: false };
  return { parried: false };
}

// Every hit on the player goes through here. `rawAtk` is before armour.
// Returns the HP actually lost (0 if dodged or parried).
function damagePlayer(state, rawAtk, { source = null, text = "", knockback = true, canParry = true } = {}) {
  const p = state.player;
  if (state.mode === "GAMEOVER" || p.hp <= 0) return 0;
  resetOutOfCombat(state);

  if (Math.random() < playerBonus(p, "dodge")) {
    p.hpFloatText = { text: "Dodge", until: gameNow() + 700 };
    playSound("dodge");
    return 0;
  }
  const dmg = mitigateDamage(rawAtk, playerDef(p));
  const parry = canParry ? attemptParry(p, dmg) : { parried: false };
  if (parry.parried) {
    flashWorld(state, parry.fatal ? "You parry the killing blow!" : "You parry the attack!", 1000);
    logEvent(state, state.worldFlashMessage, "heal");
    playSound("parry");
    return 0;
  }

  p.hp = Math.max(0, p.hp - dmg);
  flashWorld(state, `${text ? text + " " : ""}-${dmg} HP`, 1000);
  logEvent(state, state.worldFlashMessage, "damage");
  if (source && knockback) {
    applyKnockback(p, source.pixelX + TILE_SIZE / 2, source.pixelY + TILE_SIZE / 2, KNOCKBACK_FORCE_PLAYER);
  }
  spawnHitParticles(state, p.pixelX + TILE_SIZE / 2, p.pixelY + TILE_SIZE / 2, "#e84f4f");
  triggerShake(state, SHAKE_MS_PLAYER_HIT, SHAKE_MAG_PLAYER_HIT);
  playSound("hurt");
  if (state.fishing.active) cancelFishing(state, "The attack makes you drop your line!");
  GameEvents.emit("playerHit", state, { dmg, source });
  if (p.hp <= 0) killPlayer(state, source);
  return dmg;
}

function killPlayer(state, source) {
  state.player.hp = 0;
  state.mode = "GAMEOVER";
  Dialogue.reset();
  clearLocationTransients(state);
  playSound("death");
  GameEvents.emit("playerDied", state, { source });
}

// `dmg` is final (see rollPlayerHit). `periodic` marks a status tick, which
// skips the knockback, hit-stop and shake of a real blow.
function damageMonster(state, monster, dmg, { crit = false, periodic = false } = {}) {
  if (monster.currentHp <= 0) return; // already dead this tick - never double-process a kill
  resetOutOfCombat(state);
  monster.currentHp = Math.max(0, monster.currentHp - dmg);
  monster.hitFlashUntil = gameNow() + 150;
  monster.floatText = { text: crit ? `${dmg}!` : `-${dmg}`, crit, until: gameNow() + 700 };
  const p = state.player;
  alertMonster(monster);
  GameEvents.emit("monsterHit", state, { monster, dmg, crit, periodic });
  if (periodic) {
    if (monster.currentHp <= 0) defeatMonster(state, monster);
    return;
  }
  logEvent(state, `${crit ? "Critical hit on" : "Hit"} ${monster.enemy.name} for ${dmg} damage.`, "damage");
  const leech = Math.floor(dmg * playerBonus(p, "lifesteal"));
  if (leech > 0) p.hp = Math.min(p.maxHp, p.hp + leech);
  playSound(crit ? "crit" : "hit");
  applyKnockback(monster, p.pixelX + TILE_SIZE / 2, p.pixelY + TILE_SIZE / 2, KNOCKBACK_FORCE_MONSTER);
  spawnHitParticles(state, monster.pixelX + TILE_SIZE / 2, monster.pixelY + TILE_SIZE / 2, monster.enemy.color);
  triggerHitStop(state, HITSTOP_MS_HIT);
  triggerShake(state, SHAKE_MS_HIT, SHAKE_MAG_HIT);
  if (monster.currentHp <= 0) {
    defeatMonster(state, monster);
  }
}

// Taking a hit or landing one pushes the regen cooldown back out (a swing at
// thin air doesn't), so HP/MP only start mending once the player has gone
// REGEN_COOLDOWN_MS without either.
function resetOutOfCombat(state) {
  state.player.regenCooldownUntil = gameNow() + REGEN_COOLDOWN_MS;
}

function tickOutOfCombatRegen(state) {
  const p = state.player;
  if (gameNow() < p.regenCooldownUntil) return;
  // A starving or dehydrated body doesn't mend itself passively.
  if (p.hunger <= 0 || p.thirst <= 0) return;

  const now = gameNow();
  if (p.hp < p.maxHp) {
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + HP_REGEN_PER_TILE + playerBonus(p, "hpRegen"));
    const healed = p.hp - before;
    if (healed > 0) p.hpFloatText = { text: `+${healed}`, until: now + 700 };
  }
  if (p.mp < p.maxMp) {
    const before = p.mp;
    p.mp = Math.min(p.maxMp, p.mp + MP_REGEN_PER_TILE + playerBonus(p, "mpRegen"));
    const healed = p.mp - before;
    if (healed > 0) p.mpFloatText = { text: `+${healed}`, until: now + 700 };
  }
}

function defeatMonster(state, monster) {
  const enemy = monster.enemy;
  const gold = Math.round(enemy.gold * (1 + playerBonus(state.player, "goldFind")));
  state.monsters = state.monsters.filter((m) => m !== monster);
  const mcx = monster.pixelX + TILE_SIZE / 2, mcy = monster.pixelY + TILE_SIZE / 2;
  spawnDeathParticles(state, mcx, mcy, enemy.color);
  triggerHitStop(state, HITSTOP_MS_KILL);
  triggerShake(state, SHAKE_MS_KILL, SHAKE_MAG_KILL);
  playSound("kill");

  addItem(state, "gold", gold);
  logEvent(state, `Defeated ${enemy.name}! +${enemy.exp} EXP, +${gold} gold.`, "kill");
  const levelMsgs = grantExp(state, enemy.exp);
  const drops = rollMonsterLoot(state, monster);
  if (drops.length) spawnCorpse(state, mcx, mcy, drops, `${enemy.name} Corpse`);
  GameEvents.emit("monsterKilled", state, { monster, enemy });

  let msg = `Defeated ${enemy.name}! +${enemy.exp} EXP, +${gold} gold.`;
  if (drops.length) msg += " It dropped something.";
  if (levelMsgs.length) msg = levelMsgs[levelMsgs.length - 1];
  flashWorld(state, msg, 1800);

  if (monster.isBoss) GameEvents.emit("bossDefeated", state, { monster, enemy });
  if (enemy.finalBoss) {
    state.flags.bossDefeated = true;
    addItem(state, "traveler_charm", 1);
    Dialogue.show(VICTORY_TEXT.slice(0, 2), { onComplete: () => { state.mode = "VICTORY"; } });
  }
}

function drawBar(ctx, x, y, w, h, ratio, color) {
  ratio = Math.max(0, Math.min(1, ratio || 0));
  ctx.save(); // callers draw text around bars and rely on their own fillStyle surviving
  ctx.fillStyle = "#222";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * ratio, h);
  ctx.strokeStyle = "#000";
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}
