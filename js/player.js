// ---------------------------------------------------------------------------
// Player entity: stats, inventory, leveling, free (non-tile) movement
// ---------------------------------------------------------------------------

// Every field below that holds a gameNow() time, plus the two that only older
// saves carry (hotbarCooldownUntil, slowCooldownUntil - see skills.js).
const PLAYER_TIMESTAMP_KEYS = [
  "attackCooldownUntil", "lastAttackAt", "lastCastAt", "fatalParryUsedAt", "lastToolSwingAt",
  "regenCooldownUntil", "hotbarCooldownUntil", "dashChargeRegenAt", "slowCooldownUntil",
  "hpFloatText", "mpFloatText", "statuses",
  "skillCooldowns", "itemCooldowns", "globalCooldownUntil", "channelUntil", "invulnerableUntil",
  "aimLockUntil", "comboUntil", "lastStandAt",
];
const LONG_AGO = -1e9; // a "never happened" time that survives JSON, unlike -Infinity

function createPlayer() {
  return {
    tileX: PLAYER_START.x,
    tileY: PLAYER_START.y,
    pixelX: PLAYER_START.x * TILE_SIZE,
    pixelY: PLAYER_START.y * TILE_SIZE,
    moving: false,
    dir: "down",
    facingAngle: Math.PI / 2, // continuous facing, in radians - drives aiming/animation; dir is derived from it
    moveSpeed: PLAYER_MOVE_SPEED,
    _lastTileX: PLAYER_START.x,
    _lastTileY: PLAYER_START.y,
    level: 1,
    exp: 0,
    expToNext: 30,
    baseMaxHp: 60, // before gear/talent/buff bonuses - see syncDerivedStats
    baseMaxMp: 20,
    maxHp: 60,
    hp: 60,
    maxMp: 20,
    mp: 20,
    baseAtk: 8,
    baseDef: 3,
    gold: 15,
    class: null,
    weapon: null,
    accessory: null,
    helmet: null,
    armor: null,
    boots: null,
    ring: null,
    inventory: [],
    lockedItems: [], // item ids that can't be sold, salvaged or discarded
    secondBreathReadyAt: 0,
    crouching: false,
    attackCooldownUntil: 0,
    lastAttackAt: LONG_AGO,
    meleeAnimKind: "fists", // "blade" | "staff" | "fists" - set at swing time, drives the melee animation
    lastCastAt: LONG_AGO,
    castAnimKind: "hands", // "staff" | "hands" - set at cast time, drives the fireball cast animation
    fatalParryUsedAt: LONG_AGO,
    lastToolSwingAt: LONG_AGO,
    toolSwingType: null, // "axe" | "pickaxe", set alongside lastToolSwingAt
    hunger: HUNGER_MAX,
    thirst: THIRST_MAX,
    regenCooldownUntil: 0,
    hotbar: new Array(HOTBAR_SIZE).fill(null),
    itemCooldowns: {}, // consumable id -> gameNow() time it can be used from the hotbar again
    statuses: [], // see status.js
    hpFloatText: null,
    mpFloatText: null,
    dashCharges: DASH_MAX_CHARGES,
    dashChargeRegenAt: 0,
    dash: null, // { path, startedAt, durationMs } while a dash is animating
    velX: 0, // current eased velocity (px/s) - ramps toward the input-driven target instead of snapping
    velY: 0,
    knockback: null, // { dx, dy, force, startedAt } while reeling from a hit
    footstepAccumMs: 0,
    statPoints: 0, // unspent points from leveling, spent on the Profile tab
    allocStr: 0, // see ATTRIBUTES in classes.js
    allocMnd: 0,
    allocAgi: 0,
    allocVit: 0,
    allocDef: 0,
    talents: {}, // talent id -> rank, see talents.js
    talentPoints: 0, // unspent, one per level from level 2
    skillCooldowns: {}, // skill id -> gameNow() time it is ready again
    globalCooldownUntil: 0,
    channelUntil: 0, // mid-Whirlwind / mid-Rapid Fire until this time
    invulnerableUntil: 0,
    aimLockUntil: 0,
    comboStep: 0, // how many swings into the blade combo the player is
    comboUntil: 0,
    lastStandAt: LONG_AGO,
    skillsSeen: [], // skills already announced and offered a hotbar slot
    earlySkills: [], // skills an older save had before their current unlock level
  };
}

function playerAtk(player) {
  return Math.round(player.baseAtk + player.allocStr * STR_ATK_PER_POINT + playerBonus(player, "atk"));
}

// Multiplies magic-skill damage - each point of Mind adds
// MIND_MAGIC_DMG_PER_POINT (2%) on top of the base 1x.
function magicPower(player) {
  return 1 + player.allocMnd * MIND_MAGIC_DMG_PER_POINT + playerBonus(player, "magic");
}

// Spends one of the player's unspent stat points - called from the Profile
// tab. A bigger HP or MP pool arrives already filled (like a level-up), so
// the ceiling never just moves away from the current value.
function spendStatPoint(state, stat) {
  const p = state.player;
  const attribute = ATTRIBUTES.find((a) => a.id === stat);
  if (p.statPoints <= 0 || !attribute) return;
  p.statPoints -= 1;
  p[attribute.key] = (p[attribute.key] || 0) + 1;
  if (stat === "mnd") p.baseMaxMp += MIND_MP_PER_POINT;
  const { maxHp, maxMp } = p;
  syncDerivedStats(p);
  p.hp += Math.max(0, p.maxHp - maxHp);
  p.mp += Math.max(0, p.maxMp - maxMp);
}

// "sword" | "dagger" | "staff" | null (barehanded) - drives which melee/cast
// animation and in-hand sprite to use, independent of class: a mage who has
// equipped a sword swings it like a sword, not a staff, and vice versa.
function getWeaponKind(player) {
  return player.weapon ? ITEMS[player.weapon].weaponKind || null : null;
}

function playerDef(player) {
  return Math.round(player.baseDef + player.allocDef * DEF_PER_POINT + playerBonus(player, "def"));
}

function expNeededFor(level) {
  return 25 + level * 20;
}

function grantExp(state, amount) {
  const p = state.player;
  p.exp += Math.round(amount * (1 + playerBonus(p, "expGain")));
  const messages = [];
  while (p.exp >= p.expToNext) {
    p.exp -= p.expToNext;
    p.level += 1;
    p.expToNext = expNeededFor(p.level);
    const growth = classGrowth(p);
    p.baseMaxHp += growth.hp;
    p.baseMaxMp += growth.mp;
    p.baseAtk += growth.atk;
    p.baseDef += growth.def;
    p.statPoints += STAT_POINTS_PER_LEVEL;
    syncDerivedStats(p);
    p.hp = p.maxHp;
    p.mp = p.maxMp;
    playSound("levelup");
    GameEvents.emit("levelUp", state, { level: p.level });
    messages.push(announceLevelUp(state));
  }
  return messages;
}

function effectivePlayerSpeed(player) {
  const base = player.moveSpeed * (1 + playerBonus(player, "moveSpeed")) * statusSpeedMult(player);
  return player.crouching ? base * CROUCH_SPEED_MULT : base;
}

// ---------------------------------------------------------------------------
// Direction helpers: 8-way facing derived from a continuous angle (radians,
// 0 = right, increasing clockwise since canvas y grows downward). Movement,
// aiming (toward the mouse), melee/cast animations, and dashing all read the
// same facingAngle, so every one of them can point in any of 8 directions -
// including the 4 diagonals - not just up/down/left/right.
// ---------------------------------------------------------------------------

const DIR8_LIST = ["right", "down-right", "down", "down-left", "left", "up-left", "up", "up-right"];

function angleToDir8(angle) {
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a < 0) a += twoPi;
  const idx = Math.round(a / (Math.PI / 4)) % 8;
  return DIR8_LIST[idx];
}

const DIR8_VECS = {
  right: [1, 0],
  "down-right": [Math.SQRT1_2, Math.SQRT1_2],
  down: [0, 1],
  "down-left": [-Math.SQRT1_2, Math.SQRT1_2],
  left: [-1, 0],
  "up-left": [-Math.SQRT1_2, -Math.SQRT1_2],
  up: [0, -1],
  "up-right": [Math.SQRT1_2, -Math.SQRT1_2],
};

function dir8Vec(dir) {
  return DIR8_VECS[dir] || [0, 1];
}

// Collapses an 8-way dir down to the 4 sprite look drawCharacter knows how to
// draw (the pixel-art body only has up/down/left/right variants) - a
// diagonal keeps its vertical component, since the "up" sprite (hair only,
// no eyes) vs. "down" reads as the more important distinction at this scale.
function dir8To4(dir) {
  if (dir === "up-left" || dir === "up-right") return "up";
  if (dir === "down-left" || dir === "down-right") return "down";
  return dir;
}

// ---------------------------------------------------------------------------
// Continuous collision: entities are circles that slide along solid tiles,
// NPCs, other entities, and placed objects rather than snapping between
// tile centers. `self` is the entity attempting to move (or null), used only
// to exclude it from the entity-vs-entity checks below.
// ---------------------------------------------------------------------------

function dist2D(x1, y1, x2, y2) {
  return Math.hypot(x1 - x2, y1 - y2);
}

function circleHitsSolidTile(state, cx, cy, r) {
  const map = state.map;
  const minTX = Math.floor((cx - r) / TILE_SIZE);
  const maxTX = Math.floor((cx + r) / TILE_SIZE);
  const minTY = Math.floor((cy - r) / TILE_SIZE);
  const maxTY = Math.floor((cy + r) / TILE_SIZE);
  for (let ty = minTY; ty <= maxTY; ty++) {
    for (let tx = minTX; tx <= maxTX; tx++) {
      if (isPassable(state, tx, ty)) continue;
      const closestX = Math.max(tx * TILE_SIZE, Math.min(cx, tx * TILE_SIZE + TILE_SIZE));
      const closestY = Math.max(ty * TILE_SIZE, Math.min(cy, ty * TILE_SIZE + TILE_SIZE));
      const dx = cx - closestX, dy = cy - closestY;
      if (dx * dx + dy * dy < r * r) return true;
    }
  }
  return false;
}

function circleBlocked(state, cx, cy, r, self) {
  if (circleHitsSolidTile(state, cx, cy, r)) return true;
  // A body that already overlaps another (something spawned or was knocked on
  // top of it) may still move apart - only moving closer is blocked, so an
  // overlap can never pin anyone in place.
  const fromX = self ? self.pixelX + TILE_SIZE / 2 : cx, fromY = self ? self.pixelY + TILE_SIZE / 2 : cy;
  const hits = (ox, oy, minDist) => {
    const d = dist2D(cx, cy, ox, oy);
    return d < minDist && d <= dist2D(fromX, fromY, ox, oy);
  };
  for (const npc of state.npcs) {
    if (hits(npc.x * TILE_SIZE + TILE_SIZE / 2, npc.y * TILE_SIZE + TILE_SIZE / 2, r + TILE_SIZE * 0.35)) return true;
  }
  for (const o of state.placedObjects) {
    if (o.type === "bridge" || o.passable) continue;
    if (hits(o.x * TILE_SIZE + TILE_SIZE / 2, o.y * TILE_SIZE + TILE_SIZE / 2, r + TILE_SIZE * 0.4)) return true;
  }
  for (const m of state.monsters) {
    if (m === self || m.airborne) continue;
    if (hits(m.pixelX + TILE_SIZE / 2, m.pixelY + TILE_SIZE / 2, r + monsterRadius(m))) return true;
  }
  if (self !== state.player) {
    const p = state.player;
    if (hits(p.pixelX + TILE_SIZE / 2, p.pixelY + TILE_SIZE / 2, r + PLAYER_RADIUS + COMBAT_CONTACT_GAP)) return true;
  }
  return false;
}

// Moves `entity` by (vx,vy)*dt with axis-separated collision resolution (so
// it slides along a wall instead of stopping dead on diagonal contact).
// Returns whether it actually moved at all.
function moveWithCollision(state, entity, vx, vy, dt, radius) {
  let cx = entity.pixelX + TILE_SIZE / 2;
  let cy = entity.pixelY + TILE_SIZE / 2;
  const dx = vx * dt, dy = vy * dt;
  let moved = false;
  if (dx !== 0) {
    const nx = cx + dx;
    if (!circleBlocked(state, nx, cy, radius, entity)) {
      cx = nx;
      moved = true;
    }
  }
  if (dy !== 0) {
    const ny = cy + dy;
    if (!circleBlocked(state, cx, ny, radius, entity)) {
      cy = ny;
      moved = true;
    }
  }
  entity.pixelX = cx - TILE_SIZE / 2;
  entity.pixelY = cy - TILE_SIZE / 2;
  return moved;
}

// A brief, decaying push away from an attacker - shared by the player
// (hit by a monster) and monsters/rabbits (hit by the player), applied
// through the same wall-respecting moveWithCollision normal movement uses,
// so a knocked-back entity slides to a stop against obstacles instead of
// clipping through them.
function applyKnockback(entity, fromX, fromY, force) {
  const cx = entity.pixelX + TILE_SIZE / 2, cy = entity.pixelY + TILE_SIZE / 2;
  let dx = cx - fromX, dy = cy - fromY;
  const d = Math.hypot(dx, dy);
  if (d < 1) {
    dx = 1;
    dy = 0;
  } else {
    dx /= d;
    dy /= d;
  }
  entity.knockback = { dx, dy, force, startedAt: gameNow() };
}

// Advances an entity's active knockback, if any, and returns whether it's
// still in effect - callers skip their own movement/AI for the frame when
// it is, so knockback always reads as a clean stagger rather than fighting
// against chase AI or held input.
function updateKnockback(state, entity, dt, radius) {
  const kb = entity.knockback;
  if (!kb) return false;
  const elapsed = gameNow() - kb.startedAt;
  if (elapsed >= KNOCKBACK_DURATION_MS) {
    entity.knockback = null;
    return false;
  }
  const t = 1 - elapsed / KNOCKBACK_DURATION_MS; // 1 -> 0, linear falloff
  moveWithCollision(state, entity, kb.dx * kb.force * t, kb.dy * kb.force * t, dt, radius);
  return true;
}

// Statuses scale speed here rather than editing entity.moveSpeed, so they can
// wear off on their own.
function effectiveMoveSpeed(entity) {
  return entity.moveSpeed * statusSpeedMult(entity);
}

// Idle wandering: picks a random heading (or a pause) every so often and
// commits to it briefly, rather than tile-hopping on a fixed grid.
function wanderEntity(state, entity, dt, radius) {
  const now = gameNow();
  if (!entity._wanderUntil || now > entity._wanderUntil) {
    entity._wanderVec = Math.random() < 0.55 ? null : (() => {
      const angle = Math.random() * Math.PI * 2;
      return [Math.cos(angle), Math.sin(angle)];
    })();
    entity._wanderUntil = now + 500 + Math.random() * 900;
  }
  if (!entity._wanderVec) {
    entity.moving = false;
    return;
  }
  entity.dir = angleToDir8(Math.atan2(entity._wanderVec[1], entity._wanderVec[0]));
  const speed = effectiveMoveSpeed(entity) * 0.55;
  const moved = moveWithCollision(state, entity, entity._wanderVec[0] * speed, entity._wanderVec[1] * speed, dt, radius);
  entity.moving = moved;
  if (!moved) entity._wanderUntil = 0; // blocked - pick a new heading next frame instead of stalling
}

function updateDerivedTile(entity) {
  entity.tileX = Math.floor((entity.pixelX + TILE_SIZE / 2) / TILE_SIZE);
  entity.tileY = Math.floor((entity.pixelY + TILE_SIZE / 2) / TILE_SIZE);
}

// ---------------------------------------------------------------------------
// Player movement: free-roaming in any of 8 directions (WASD/arrows combine
// for diagonals), replacing the old tile-to-tile step. Hunger/thirst decay,
// the day/night clock, and spawn rolls no longer fire on "arriving at a
// tile" - instead they fire once per TILE_SIZE px actually walked, so the
// same pacing holds under continuous movement.
// ---------------------------------------------------------------------------

const MOVE_ACCEL_TAU = 0.09; // seconds to ramp up to full speed once a direction is held
const MOVE_DECEL_TAU = 0.12; // seconds to coast to a stop once input releases
const MOVE_STOP_EPS = 3; // px/s - below this (with no input), velocity snaps to exactly 0

// Nothing should put the player inside a wall, but if anything does (a gate
// closing, an old save) no step out would be allowed, so they are set beside it.
function freeFromWall(state, p) {
  const cx = p.pixelX + TILE_SIZE / 2, cy = p.pixelY + TILE_SIZE / 2;
  if (!circleHitsSolidTile(state, cx, cy, PLAYER_RADIUS)) return;
  for (let r = 1; r <= TILE_SIZE * 3; r++) {
    for (let i = 0; i < 24; i++) {
      const x = cx + Math.cos((i * Math.PI) / 12) * r, y = cy + Math.sin((i * Math.PI) / 12) * r;
      if (circleHitsSolidTile(state, x, y, PLAYER_RADIUS)) continue;
      p.pixelX = x - TILE_SIZE / 2;
      p.pixelY = y - TILE_SIZE / 2;
      return;
    }
  }
}

function tryMovePlayer(state, dt) {
  const player = state.player;
  if (player.dash) {
    updateDash(state, dt);
    updateDerivedTile(player);
    return;
  }

  if (updateKnockback(state, player, dt, PLAYER_RADIUS)) {
    player.moving = true;
    updateDerivedTile(player);
    return;
  }

  freeFromWall(state, player);
  const move = Input.moveVector();
  const speed = effectivePlayerSpeed(player);
  const targetVX = move ? move.x * speed : 0;
  const targetVY = move ? move.y * speed : 0;

  // Ease the actual velocity toward the input-driven target instead of
  // snapping to it instantly - a touch of accel/decel momentum reads as far
  // less twitchy without feeling sluggish or unresponsive.
  const tau = move ? MOVE_ACCEL_TAU : MOVE_DECEL_TAU;
  const rate = Math.min(1, dt / tau);
  player.velX += (targetVX - player.velX) * rate;
  player.velY += (targetVY - player.velY) * rate;
  if (!move && Math.hypot(player.velX, player.velY) < MOVE_STOP_EPS) {
    player.velX = 0;
    player.velY = 0;
  }

  // Mid-swing or mid-cast the player keeps facing where they aimed, so the
  // attack animation doesn't veer off toward the walking direction.
  if (move && gameNow() >= player.aimLockUntil) {
    const angle = Math.atan2(move.y, move.x);
    player.facingAngle = angle;
    player.dir = angleToDir8(angle);
  }

  const fromX = player.pixelX, fromY = player.pixelY;
  moveWithCollision(state, player, player.velX, player.velY, dt, PLAYER_RADIUS);
  // Judged by ground actually covered, so leaning on a wall stands still
  // instead of jogging on the spot - and the blocked axis doesn't bank speed.
  if (player.pixelX === fromX) player.velX = 0;
  if (player.pixelY === fromY) player.velY = 0;
  player.moving = Math.hypot(player.velX, player.velY) > MOVE_STOP_EPS;
  updateDerivedTile(player);

  if (player.moving) updateFootstepDust(state, player, dt);
}

// Fires once every TICK_INTERVAL_MS of real elapsed time, regardless of
// whether the player is walking, standing still, fighting, or reading a
// textbox - called unconditionally every frame from updateOverworld so the
// clock, hunger/thirst, regen, and spawn rolls are all driven by real time
// rather than distance walked. This means a player who just stands still can
// still wait out HP/MP regen, and the day/night cycle keeps advancing either
// way.
function accumulateGameTicks(state, dtMs) {
  state.tickAccumMs += dtMs;
  while (state.tickAccumMs >= TICK_INTERVAL_MS) {
    state.tickAccumMs -= TICK_INTERVAL_MS;
    fireGameTick(state);
    if (state.mode === "GAMEOVER") return;
  }
}

function fireGameTick(state) {
  state.ticks = (state.ticks || 0) + 1;
  if (state.ticks % TICKS_PER_CLOCK_STEP === 0) state.turnCount += 1;
  tickOutOfCombatRegen(state);
  tickHungerThirst(state);
  if (state.mode === "GAMEOVER") return;
  tryMonsterSpawn(state);
  tryRabbitSpawn(state);
  updateTraps(state);
}

function shrineAwaits(state) {
  const p = state.player, tile = (state.map[p.tileY] || [])[p.tileX];
  return tile === TILE.SHRINE && !state.flags.bossDefeated && !state.monsters.some((m) => m.enemy.finalBoss);
}

// Continuous-movement replacement for onPlayerArrivedTile's per-tile
// checks - item pickup and monster-collision-aggro run every frame (both are
// idempotent), while door/shrine triggers fire only on an actual tile
// transition so standing on one doesn't re-fire it every frame.
function updatePlayerTileEffects(state) {
  const p = state.player;
  checkMonsterCollision(state);
  checkItemPickup(state);

  if (p.tileX === p._lastTileX && p.tileY === p._lastTileY) return;
  p._lastTileX = p.tileX;
  p._lastTileY = p.tileY;

  if (shrineAwaits(state)) {
    triggerShrineEvent(state);
    return;
  }
  const portal = findPortalAt(state, p.tileX, p.tileY);
  if (portal && (!portal.canEnter || portal.canEnter(state))) {
    playSound("door");
    travelTo(state, portal.to, portal.toX, portal.toY, portal.toDir);
  }
}

function isBlockedByEntity(state, x, y) {
  if (findNpcAt(state, x, y)) return true;
  if (state.monsters.some((m) => m.tileX === x && m.tileY === y)) return true;
  return state.placedObjects.some((o) => o.x === x && o.y === y && o.type !== "bridge" && !o.passable);
}

// A bridge placed over water makes that one tile crossable, on top of the
// normal tile-type walkability check.
function isPassable(state, x, y) {
  const map = state.map;
  if (x < 0 || y < 0 || y >= map.length || x >= map[0].length) return false;
  if (isWalkable(map, x, y)) return true;
  return map[y][x] === TILE.WATER && state.placedObjects.some((o) => o.type === "bridge" && o.x === x && o.y === y);
}

function canPlaceAt(state, x, y) {
  if (!isWalkable(state.map, x, y)) return false;
  if (isBlockedByEntity(state, x, y) || findPortalAt(state, x, y)) return false;
  if (state.placedObjects.some((o) => o.x === x && o.y === y)) return false; // a rug or a plot has the tile to itself
  if (state.animals.some((a) => a.tileX === x && a.tileY === y)) return false;
  // Not just the player's own tile: an object also collides with someone
  // standing part-way onto its tile.
  const p = state.player;
  return dist2D(p.pixelX, p.pixelY, x * TILE_SIZE, y * TILE_SIZE) >= PLAYER_RADIUS + TILE_SIZE * 0.4;
}

function canPlaceBridgeAt(state, x, y) {
  const map = state.map;
  if (x < 0 || y < 0 || y >= map.length || x >= map[0].length) return false;
  if (map[y][x] !== TILE.WATER) return false;
  return !state.placedObjects.some((o) => o.x === x && o.y === y);
}

function canPlaceItemAt(state, itemId, x, y) {
  return itemId === "bridge" ? canPlaceBridgeAt(state, x, y) : canPlaceAt(state, x, y);
}

function isWalkable(map, x, y) {
  if (x < 0 || y < 0 || y >= map.length || x >= map[0].length) return false;
  return !SOLID_TILES.has(map[y][x]);
}

// The tile the player is facing, derived from their continuous 8-way dir -
// still a single discrete adjacent tile (including the 4 diagonals now),
// used by the facing+Enter interact/gather chain and by placement.
function facingTile(player) {
  const [vx, vy] = dir8Vec(player.dir);
  return { x: player.tileX + Math.round(vx), y: player.tileY + Math.round(vy) };
}

function checkItemPickup(state) {
  const p = state.player;
  for (const pickup of state.itemPickups) {
    if (!pickup.collected && pickup.x === p.tileX && pickup.y === p.tileY) {
      pickup.collected = true;
      const itemId = pickup.item === "class_weapon_upgrade" ? CLASSES[p.class].weaponUpgrade : pickup.item;
      addItem(state, itemId, pickup.qty);
      const itemName = itemId === "gold" ? `${pickup.qty} Gold` : ITEMS[itemId].name;
      Dialogue.show([`You found ${itemName}!`]);
      logEvent(state, `Found ${itemName}!`, "loot");
    }
  }
}

// ---------------------------------------------------------------------------
// Dash: Q (optionally held alongside WASD/arrows to aim it) instantly
// commits to a direction and a collision-clamped endpoint up to
// DASH_DISTANCE away, then animates the player there over DASH_DURATION_MS -
// fast, but not an instant teleport, and untouchable while it lasts. Up to
// DASH_MAX_CHARGES uses are banked, each recharging independently over
// DASH_RECHARGE_MS. Charge and Evasive Roll reuse it through startDash.
// ---------------------------------------------------------------------------

const DASH_GRACE_MS = 70; // invulnerability lingers this long past the dash itself

function updateDashCharges(state) {
  const p = state.player;
  if (p.dashCharges >= DASH_MAX_CHARGES) return;
  if (gameNow() < p.dashChargeRegenAt) return;
  p.dashCharges += 1;
  if (p.dashCharges < DASH_MAX_CHARGES) p.dashChargeRegenAt = gameNow() + DASH_RECHARGE_MS;
}

// Walks a small step at a time from the player's position up to maxDist along
// dirVec, sliding along walls exactly like moveWithCollision, and returns every
// spot it passed. The dash replays these: a straight line to the last one could
// cut a corner, and a dash cut short there would leave the player in the wall.
function computeDashPath(state, p, dirVec, maxDist) {
  const stepPx = 2;
  let cx = p.pixelX + TILE_SIZE / 2, cy = p.pixelY + TILE_SIZE / 2;
  const path = [{ x: p.pixelX, y: p.pixelY }];
  for (let traveled = 0; traveled < maxDist; traveled += stepPx) {
    const len = Math.min(stepPx, maxDist - traveled);
    const fromX = cx, fromY = cy;
    if (!circleBlocked(state, cx + dirVec[0] * len, cy, PLAYER_RADIUS, p)) cx += dirVec[0] * len;
    if (!circleBlocked(state, cx, cy + dirVec[1] * len, PLAYER_RADIUS, p)) cy += dirVec[1] * len;
    if (cx === fromX && cy === fromY) break;
    path.push({ x: cx - TILE_SIZE / 2, y: cy - TILE_SIZE / 2 });
  }
  return path;
}

function tryStartDash(state) {
  const p = state.player;
  if (p.dash || isStunned(p) || hasStatus(p, "root")) return;
  if (p.dashCharges <= 0) {
    state.worldFlashMessage = "Dash is on cooldown.";
    state.worldFlashUntil = gameNow() + 900;
    return;
  }

  const held = Input.moveVector();
  if (p.dashCharges === DASH_MAX_CHARGES) p.dashChargeRegenAt = gameNow() + DASH_RECHARGE_MS;
  p.dashCharges -= 1;
  playSound("dash");
  startDash(state, held ? Math.atan2(held.y, held.x) : p.facingAngle, DASH_DISTANCE, DASH_DURATION_MS);
}

function startDash(state, angle, distance, durationMs) {
  const p = state.player;
  const now = gameNow();
  p.facingAngle = angle;
  p.dir = angleToDir8(angle);
  p.knockback = null;
  p.dash = { path: computeDashPath(state, p, [Math.cos(angle), Math.sin(angle)], distance), startedAt: now, durationMs };
  p.invulnerableUntil = Math.max(p.invulnerableUntil, now + durationMs + DASH_GRACE_MS);
}

function dashSpot(dash, t) {
  return dash.path[Math.round((dash.path.length - 1) * easeOutCubic(t))];
}

function updateDash(state, dt) {
  const p = state.player;
  const d = p.dash;
  const t = Math.min(1, (gameNow() - d.startedAt) / (d.durationMs || DASH_DURATION_MS));
  const spot = dashSpot(d, t);
  p.pixelX = spot.x;
  p.pixelY = spot.y;
  p.moving = true;
  if (t >= 1) p.dash = null;
}
