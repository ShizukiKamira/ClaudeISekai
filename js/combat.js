// ---------------------------------------------------------------------------
// Live combat: the player attacks directly on the map with an attack key and
// monsters strike back - there is no separate battle screen or menu. Skills
// are in skills.js; everything that lands a hit goes through this file.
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

// Every entity within `range` of the player and inside a `halfAngle` cone
// around their continuous facing angle, so a swing can land in any direction
// including the diagonals.
function meleeHitTargets(player, entities, getCenter, { range = MELEE_RANGE, halfAngle = MELEE_HALF_ANGLE } = {}) {
  const cx = player.pixelX + TILE_SIZE / 2, cy = player.pixelY + TILE_SIZE / 2;
  return entities.filter((e) => {
    const [ex, ey] = getCenter(e);
    const dx = ex - cx, dy = ey - cy;
    const d = Math.hypot(dx, dy);
    // A big body is reached at its edge, not only once its middle is in range.
    const extraReach = e.enemy ? monsterRadius(e) - MONSTER_RADIUS : 0;
    if (d > range + extraReach) return false;
    if (d < 1) return true; // degenerate case: standing exactly on the player
    let diff = Math.abs(Math.atan2(dy, dx) - player.facingAngle);
    diff = Math.min(diff, Math.PI * 2 - diff);
    return diff <= halfAngle;
  });
}

function entityCenter(e) {
  return [e.pixelX + TILE_SIZE / 2, e.pixelY + TILE_SIZE / 2];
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
const BOW_COOLDOWN_MULT = 1.15; // drawing a bow takes a little longer than a swing
const MAX_DODGE = 0.5;
const MAX_DAMAGE_REDUCTION = 0.75;

function attackCooldownMs(player) {
  const weaponMult = getWeaponKind(player) === "bow" ? BOW_COOLDOWN_MULT : 1;
  return (ATTACK_COOLDOWN_MS * weaponMult) / (1 + playerBonus(player, "attackSpeed"));
}

function critChance(player) {
  return Math.min(1, BASE_CRIT_CHANCE + playerBonus(player, "critChance"));
}

function critMultiplier(player) {
  return BASE_CRIT_MULT + playerBonus(player, "critDamage");
}

// The one place outgoing player damage is worked out: `mult` scales ATK for
// skills, magic also applies magicPower, arrow marks a bow shot. Armour is
// mitigated here, so the result goes straight to damageMonster. Besides the
// playerBonus keys listed in core.js, `damage` scales every hit.
function rollPlayerHit(player, monster, { mult = 1, magic = false, arrow = false } = {}) {
  const talents = talentHitBonus(player, monster, { magic, arrow });
  const crit = (arrow && spendSureShot(player)) || Math.random() < critChance(player) + talents.crit;
  let raw = playerAtk(player) * mult * (magic ? magicPower(player) : 1) + rollVariance();
  raw *= (1 + playerBonus(player, "damage")) * (1 + talents.damage);
  if (crit) raw *= critMultiplier(player);
  return { dmg: mitigateDamage(Math.max(1, raw), monster.enemy.def), crit };
}

// Rolls and deals one hit. `opts` are those of rollPlayerHit and damageMonster.
function strikeMonster(state, monster, opts = {}) {
  const { dmg, crit } = rollPlayerHit(state.player, monster, opts);
  damageMonster(state, monster, dmg, { ...opts, crit });
  return { dmg, crit };
}

// Rabbits are unarmored and never fight back, but otherwise take damage just
// like a field monster - the direct alternative to a loaded trap.
function strikeAnimal(state, animal, { mult = 1, magic = false } = {}) {
  damageAnimal(state, animal, Math.max(2, Math.round(playerAtk(state.player) * mult * (magic ? magicPower(state.player) : 1)) + rollVariance()));
}

// Keeps the player facing where they just aimed while the animation plays.
function lockAim(player, ms) {
  player.aimLockUntil = Math.max(player.aimLockUntil, gameNow() + ms);
}

// ---------------------------------------------------------------------------
// Basic attacks. What F does follows the weapon in hand, whatever the class:
// blades chain a three-hit combo, a staff or bare fists strike once, and a
// bow looses an arrow.
// ---------------------------------------------------------------------------

const COMBO_WINDOW_MS = 1000; // a pause longer than this starts the combo over
const COMBO_LENGTH = 3;
const FINISHER_MULT = 1.5;
const FINISHER_RANGE_MULT = 1.2;
const FINISHER_HALF_ANGLE = Math.PI * 0.45;
const SPELL_WEAVER_MULT = 1.5;
const BOW_SHOT_MULT = 0.9;
const BOW_RANGE = 340; // px
const ARROW_SPEED = 580;

function tryPlayerAttack(state) {
  const p = state.player;
  if (!p.class || isStunned(p)) return;
  const now = gameNow();
  if (now < p.attackCooldownUntil || now < p.globalCooldownUntil || now < p.channelUntil) return;

  aimTowardMouse(state);
  lockAim(p, SWING_ANIM_MS);
  p.attackCooldownUntil = now + attackCooldownMs(p);
  const weaponKind = getWeaponKind(p);
  if (weaponKind === "bow") {
    shootBow(state);
    return;
  }

  p.meleeAnimKind = weaponKind === "staff" ? "staff" : weaponKind ? "blade" : "fists";
  p.lastAttackAt = now;
  playSound("swing");

  let mult = 1, finisher = false, magic = false, reach;
  if (p.meleeAnimKind === "blade") {
    p.comboStep = now < p.comboUntil ? (p.comboStep + 1) % COMBO_LENGTH : 0;
    p.comboUntil = now + COMBO_WINDOW_MS;
    finisher = p.comboStep === COMBO_LENGTH - 1;
    if (finisher) {
      mult = finisherMult(p);
      reach = { range: MELEE_RANGE * FINISHER_RANGE_MULT, halfAngle: FINISHER_HALF_ANGLE };
      fxFinisherSwing(state);
    }
  } else if (p.meleeAnimKind === "staff" && consumeStatus(p, "spell_weaver")) {
    mult = SPELL_WEAVER_MULT;
    magic = true;
    fxWovenStrike(state);
  }

  // The cone check uses each target's live pixel center, so free-roaming
  // movement can't dodge a swing already landing on it.
  const hits = meleeHitTargets(p, state.monsters, entityCenter, reach);
  for (const m of hits) strikeMonster(state, m, { mult, magic, knockback: finisher ? 1.7 : 1 });
  for (const a of meleeHitTargets(p, state.animals.filter((o) => o.kind === "rabbit"), entityCenter, reach)) {
    strikeAnimal(state, a, { mult, magic });
  }
  if (hits.length) onBasicAttackLanded(state, weaponKind, finisher);
}

function finisherMult(player) {
  return FINISHER_MULT + talentRank(player, "heavy_hands") * 0.2;
}

function bowRange(player) {
  return BOW_RANGE * (hasPassive(player, "eagle_eye") ? 1 + EAGLE_EYE_RANGE : 1);
}

function shootBow(state) {
  playSound("arrow");
  spawnArrow(state, {
    angle: state.player.facingAngle,
    mult: BOW_SHOT_MULT,
    pierce: talentRank(state.player, "piercing_arrows"),
    onHit: () => onBasicAttackLanded(state, "bow", false),
  });
}

// One arrow from the player. `kind` picks the sprite, mult is a number or
// fn(target), and onHit(monster) runs after the damage.
function spawnArrow(state, { angle, mult, kind = "player_arrow", pierce = 0, range = bowRange(state.player), light = false, onHit = null }) {
  const p = state.player;
  return spawnProjectile(state, {
    kind,
    x: p.pixelX + TILE_SIZE / 2 + Math.cos(angle) * 14,
    y: p.pixelY + TILE_SIZE / 2 + Math.sin(angle) * 14,
    angle,
    speed: ARROW_SPEED,
    maxLifeMs: (range / ARROW_SPEED) * 1000,
    radius: 6,
    pierce,
    hitsAnimals: true,
    onHitMonster: (monster) => {
      strikeMonster(state, monster, { mult: typeof mult === "function" ? mult(monster) : mult, arrow: true, light, knockback: light ? 0.3 : 0.6 });
      if (onHit) onHit(monster);
    },
    onHitAnimal: (animal) => strikeAnimal(state, animal, { mult: typeof mult === "function" ? mult(animal) : mult }),
    onExpire: (proj) => fxArrowExpire(state, proj),
  });
}

// Basic attacks are how every class draws MP back mid-fight, once per swing
// or arrow no matter how many targets it caught.
function onBasicAttackLanded(state, weaponKind, finisher) {
  const p = state.player;
  if (weaponKind === "staff" && hasPassive(p, "mana_siphon")) {
    restoreMp(p, siphonMp(p));
  } else if (weaponKind === "bow" && hasPassive(p, "hunters_focus")) {
    restoreMp(p, FOCUS_MP_PER_HIT);
  } else if (weaponKind !== "bow" && hasPassive(p, "battle_rhythm")) {
    restoreMp(p, rhythmMp(p) * (finisher ? 2 : 1));
  }
}

function restoreMp(player, amount) {
  const gained = Math.min(player.maxMp - player.mp, Math.round(amount));
  if (gained <= 0) return;
  player.mp += gained;
  player.mpFloatText = { text: `+${gained}`, until: gameNow() + 700 };
}

function healPlayer(state, amount) {
  const p = state.player;
  const gained = Math.min(p.maxHp - p.hp, Math.round(amount));
  if (gained <= 0 || p.hp <= 0) return 0;
  p.hp += gained;
  p.hpFloatText = { text: `+${gained}`, until: gameNow() + 700 };
  return gained;
}

// Holding F or the left button keeps attacking. A press that began on a
// clickable HUD element never turns into an attack; a module that adds one to
// the overworld HUD lists its state.uiHitboxes key here.
const ATTACK_HOLD_BLOCKERS = [
  "hotbar", "forageButtons", "lootButtons", "corpseHitboxes", "eventLogPanel", "eventLogToggle",
  "eventLogHeaderDrag", "eventLogResizeHandle", "hudButtons", "minimapButton", "questTracker",
];
const MOUSE_HOLD_MS = 220; // shorter presses stay ordinary clicks

let mouseHold = null; // { x, y, since, allowed, attacking } while the button is down in the world

function mousePressStartsAttack(state, pos) {
  const overUi = ATTACK_HOLD_BLOCKERS.some((key) => (state.uiHitboxes[key] || []).some((b) => pointInRect(pos.x, pos.y, b)));
  if (overUi || state.eventLogDrag || state.eventLogResize || state.contextMenu || state.storePrompt) return false;
  const tile = screenToTile(pos);
  if (findInteractableAt(state, tile.x, tile.y)) return false;
  // Working the tree, boulder or water straight ahead is a click, not a swing.
  const ahead = facingTile(state.player);
  const gatherable = [TILE.TREE, TILE.ROCK, TILE.WATER].includes((state.map[tile.y] || [])[tile.x]);
  return !(gatherable && tile.x === ahead.x && tile.y === ahead.y);
}

registerUpdater(function holdToAttack(state) {
  const busy = state.placingItem || state.fishing.active;
  if (Input.isDown("KeyF") && !Input.wasPressed("KeyF") && !busy) {
    const spot = facingTile(state.player);
    const facingWater = state.map[spot.y] && state.map[spot.y][spot.x] === TILE.WATER;
    const [cx, cy] = entityCenter(state.player);
    // With a rod in the bag F means fishing, unless something is close enough to hit.
    const canFish = facingWater && hasItem(state, "fishing_rod") && !monstersInRadius(state, cx, cy, MELEE_RANGE).length;
    if (!canFish) tryPlayerAttack(state);
  }

  if (!Input.mouseIsDown) {
    // The release of a held attack isn't also a click on whatever is there.
    if (mouseHold && mouseHold.attacking) Input.clickPos = null;
    mouseHold = null;
    return;
  }
  if (!mouseHold) {
    const pos = { ...Input.mousePos };
    mouseHold = { ...pos, since: performance.now(), allowed: !busy && mousePressStartsAttack(state, pos), attacking: false };
  }
  if (busy) mouseHold.allowed = false;
  if (!mouseHold.allowed || performance.now() - mouseHold.since < MOUSE_HOLD_MS) return;
  mouseHold.attacking = true;
  tryPlayerAttack(state);
});

// ---------------------------------------------------------------------------
// Projectiles, fired by either side. `owner: "monster"` ones hit the player.
// { kind, owner, x, y, angle, speed, maxLifeMs, radius, pierce,
//   onHitMonster(monster), onHitAnimal(animal), onHitPlayer(), onExpire(proj) }
// `pierce` is true to pass through everything, or how many extra targets.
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
    if (proj.pierce === true) return false;
    proj.pierce -= 1;
    return !(proj.pierce >= 0);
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

function attemptParry(player, incomingDmg) {
  if (!hasPassive(player, "parry")) return { parried: false };
  const now = gameNow();
  const wouldBeFatal = incomingDmg >= player.hp;
  if (wouldBeFatal && now - player.fatalParryUsedAt > FATAL_PARRY_COOLDOWN_MS) {
    if (Math.random() < 0.5) {
      player.fatalParryUsedAt = now;
      return { parried: true, fatal: true };
    }
  }
  if (Math.random() < parryChance(player)) return { parried: true, fatal: false };
  return { parried: false };
}

// Every hit on the player goes through here. `rawAtk` is before armour.
// Returns the HP actually lost (0 if dodged, parried or absorbed). A
// `damageReduction` bonus cuts the hit before armour does.
function damagePlayer(state, rawAtk, { source = null, text = "", knockback = true, canParry = true } = {}) {
  const p = state.player;
  if (state.mode === "GAMEOVER" || p.hp <= 0) return 0;
  const [px, py] = entityCenter(p);

  if (gameNow() < p.invulnerableUntil) {
    combatText(px, py - 24, "Evade", { color: "#c7cdd4" });
    return 0;
  }
  if (Math.random() < Math.min(MAX_DODGE, playerBonus(p, "dodge"))) {
    combatText(px, py - 24, "Dodge", { color: "#8ff0c0" });
    playSound("dodge");
    return 0;
  }
  const reduction = Math.min(MAX_DAMAGE_REDUCTION, playerBonus(p, "damageReduction"));
  let dmg = mitigateDamage(rawAtk * (1 - reduction), playerDef(p));
  const parry = canParry ? attemptParry(p, dmg) : { parried: false };
  if (parry.parried) {
    combatText(px, py - 24, "Parry!", { color: "#f6d97a", size: 15 });
    logEvent(state, parry.fatal ? "You parry the killing blow!" : "You parry the attack!", "heal");
    playSound("parry");
    fxParry(state);
    if (source) riposte(state, source);
    return 0;
  }

  dmg -= absorbWithBarrier(p, dmg);
  if (dmg <= 0) {
    combatText(px, py - 24, "Absorbed", { color: "#8ec9e8" });
    return 0;
  }
  dmg = surviveKillingBlow(state, dmg);

  resetOutOfCombat(state);
  p.hp = Math.max(0, p.hp - dmg);
  combatText(px, py - 24, `-${dmg}`, { color: "#ff7a6a", size: 15 });
  flashWorld(state, `${text ? text + " " : ""}-${dmg} HP`, 1000);
  logEvent(state, state.worldFlashMessage, "damage");
  if (source && knockback && !hasStatus(p, "shield_wall")) {
    applyKnockback(p, source.pixelX + TILE_SIZE / 2, source.pixelY + TILE_SIZE / 2, KNOCKBACK_FORCE_PLAYER);
  }
  spawnHitParticles(state, px, py, "#e84f4f");
  triggerShake(state, SHAKE_MS_PLAYER_HIT, SHAKE_MAG_PLAYER_HIT);
  playSound("hurt");
  if (state.fishing.active) cancelFishing(state, "The attack makes you drop your line!");
  GameEvents.emit("playerHit", state, { dmg, source });
  if (p.hp <= 0) killPlayer(state, source);
  return dmg;
}

// Spends as much of an active barrier as the hit needs.
function absorbWithBarrier(player, dmg) {
  const barrier = findStatus(player, "barrier");
  if (!barrier) return 0;
  const absorbed = Math.min(barrier.power, dmg);
  barrier.power -= absorbed;
  if (barrier.power <= 0) consumeStatus(player, "barrier");
  return absorbed;
}

function killPlayer(state, source) {
  state.player.hp = 0;
  state.mode = "GAMEOVER";
  Dialogue.reset();
  clearLocationTransients(state);
  playSound("death");
  GameEvents.emit("playerDied", state, { source });
}

const CRIT_HITSTOP_BONUS_MS = 35;
// Knockback interrupts a monster's movement, so on a boss any at all would let
// a fast attacker pin it in place.
const KNOCKBACK_BY_RANK = { normal: 1, elite: 0.5, boss: 0 };

function combatRank(monster) {
  return monster.isBoss ? "boss" : monster.enemy.rank || "normal";
}

// `dmg` is final (see rollPlayerHit). `periodic` marks a status tick, which
// skips the knockback, hit-stop and shake of a real blow; `statusId` colours
// it. `light` is for rapid multi-hit skills, which would otherwise freeze the
// game on every tick. `knockback` scales the push, away from `from` (the
// player by default).
function damageMonster(state, monster, dmg, { crit = false, periodic = false, statusId = null, light = false, knockback = 1, from = null } = {}) {
  if (monster.currentHp <= 0) return; // already dead this tick - never double-process a kill
  monster.currentHp = Math.max(0, monster.currentHp - dmg);
  monster.hitFlashUntil = gameNow() + 150;
  const [mx, my] = entityCenter(monster);
  const textColor = statusId ? STATUS_DEFS[statusId].color : crit ? "#ffb04a" : "#ffe9a8";
  combatText(mx, my - 26, crit ? `${dmg}!` : String(dmg), { color: textColor, size: crit ? 19 : periodic ? 11 : light ? 12 : 14 });
  const p = state.player;
  alertMonster(monster);
  GameEvents.emit("monsterHit", state, { monster, dmg, crit, periodic });
  if (periodic) {
    if (monster.currentHp <= 0) defeatMonster(state, monster);
    return;
  }
  resetOutOfCombat(state);
  if (!light) logEvent(state, `${crit ? "Critical hit on" : "Hit"} ${monster.enemy.name} for ${dmg} damage.`, "damage");
  const leech = Math.floor(dmg * playerBonus(p, "lifesteal"));
  if (leech > 0) p.hp = Math.min(p.maxHp, p.hp + leech);
  playSound(crit ? "crit" : "hit");
  const push = KNOCKBACK_FORCE_MONSTER * knockback * KNOCKBACK_BY_RANK[combatRank(monster)];
  const [px, py] = from ? [from.x, from.y] : entityCenter(p);
  if (push > 0) applyKnockback(monster, px, py, push);
  spawnHitParticles(state, mx, my, monster.enemy.color);
  if (crit) fxCrit(state, mx, my);
  if (!light) {
    triggerHitStop(state, HITSTOP_MS_HIT + (crit ? CRIT_HITSTOP_BONUS_MS : 0));
    triggerShake(state, SHAKE_MS_HIT, SHAKE_MAG_HIT * (crit ? 1.5 : 1));
  }
  if (monster.currentHp <= 0) {
    defeatMonster(state, monster);
  }
}

// Losing HP or landing a hit pushes the regen cooldown back out, so HP/MP only
// start mending once the player has gone REGEN_COOLDOWN_MS without either. A
// swing at thin air, a cast, a dash, a dodged blow or a poison still ticking
// on a monster does not.
function resetOutOfCombat(state) {
  state.player.regenCooldownUntil = gameNow() + REGEN_COOLDOWN_MS;
}

function hpRegenPerTick(player) {
  return Math.round(HP_REGEN_PER_TILE + playerBonus(player, "hpRegen"));
}

function mpRegenPerTick(player) {
  return Math.round(MP_REGEN_PER_TILE + playerBonus(player, "mpRegen"));
}

function tickOutOfCombatRegen(state) {
  const p = state.player;
  if (gameNow() < p.regenCooldownUntil) return;
  // A starving or dehydrated body doesn't mend itself passively.
  if (p.hunger <= 0 || p.thirst <= 0) return;

  const now = gameNow();
  if (p.hp < p.maxHp) {
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + hpRegenPerTick(p));
    const healed = p.hp - before;
    if (healed > 0) p.hpFloatText = { text: `+${healed}`, until: now + 700 };
  }
  if (p.mp < p.maxMp) {
    const before = p.mp;
    p.mp = Math.min(p.maxMp, p.mp + mpRegenPerTick(p));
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
