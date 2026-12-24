// ---------------------------------------------------------------------------
// Monsters: spawning by zone, and behaviour by role. Every attack is wound up
// first (monster.windupUntil, a telegraph on the ground) and only lands if the
// player is still there when it finishes. Bosses are in bosses.js.
// ---------------------------------------------------------------------------

const MONSTER_REACTION_MS = 280; // from noticing the player to the first wind-up
const MELEE_REACH_EXTRA = 12; // px past touching distance a bite or slash covers
const PACK_PULL_RADIUS = TILE_SIZE * 5;
const LEASH_RADIUS = TILE_SIZE * 13; // px from its spawn a monster will follow
const LOSE_SIGHT_RADIUS = TILE_SIZE * 13; // px from the player at which it starts to lose interest
const LOSE_SIGHT_MS = 2500;
const RETURN_SPEED_MULT = 1.8;
const ATTACK_STAGGER_MS = 420; // normal monsters never start two attacks closer together than this
const WINDUP_POISE = 0.7; // share of a knockback shrugged off while winding up
const ACTIVE_RADIUS = TILE_SIZE * 24; // idle monsters further out than this stand still

let fieldMonsterSeq = 0;

function centerOf(entity) {
  return [entity.pixelX + TILE_SIZE / 2, entity.pixelY + TILE_SIZE / 2];
}

function distToPlayer(state, entity) {
  return Math.hypot(entity.pixelX - state.player.pixelX, entity.pixelY - state.player.pixelY);
}

function monsterRadius(monster) {
  return monster.radius || MONSTER_RADIUS;
}

// The part of it that bumps into terrain. A boss's bulk overhangs its feet, or
// it would wedge in gaps the player can still slip through.
function footRadius(monster) {
  return Math.min(monsterRadius(monster), MONSTER_RADIUS * 1.35);
}

// Centre-to-centre distance at which a monster and the player touch.
function contactDist(monster) {
  return monsterRadius(monster) + PLAYER_RADIUS + COMBAT_CONTACT_GAP;
}

function createMonster(x, y, enemy) {
  fieldMonsterSeq += 1;
  return {
    id: `fm${fieldMonsterSeq}`,
    tileX: x,
    tileY: y,
    pixelX: x * TILE_SIZE,
    pixelY: y * TILE_SIZE,
    homeX: x * TILE_SIZE,
    homeY: y * TILE_SIZE,
    moving: false,
    dir: "down",
    moveSpeed: enemy.speed,
    radius: enemy.radius || MONSTER_RADIUS,
    role: enemy.role,
    flying: !!enemy.flying,
    alert: false,
    returning: false, // walking home after losing the player
    visionRadius: enemy.vision || 0,
    currentHp: enemy.hp,
    nextAttackAt: 0,
    windupStartedAt: 0,
    windupUntil: 0, // gameNow() time the current telegraphed attack lands
    attack: null, // { kind, angle, hitAt, trackUntil } while winding up
    burst: null, // { kind, angle, speed, until } while lunging or charging
    recoverUntil: 0, // stands still, open to punishment, until then
    knockbackResist: 0, // 0..1
    cadence: 1, // multiplies the pause between attacks
    side: Math.random() < 0.5 ? -1 : 1, // which way it circles or sidesteps
    statuses: [],
    enemy,
  };
}

// opts: { level, rank, affixes, name, summoned }. Level defaults to the zone's.
function spawnFieldMonster(state, x, y, speciesId, opts = {}) {
  const enemy = instantiateEnemy(speciesId, opts.level || zoneLevelAt(state, x, y), opts.rank);
  const monster = createMonster(x, y, enemy);
  monster.summoned = !!opts.summoned;
  if (enemy.rank === "elite") makeElite(monster, opts);
  state.monsters.push(monster);
  return monster;
}

// --- elites ----------------------------------------------------------------

const ELITE_AFFIXES = {
  swift: {
    label: "Swift", color: "#8ec9e8",
    apply: (m) => { m.moveSpeed *= 1.3; m.cadence = 0.7; },
  },
  armoured: {
    label: "Armoured", color: "#c4c8d4",
    apply: (m) => { m.enemy.def = Math.round(m.enemy.def * 1.8) + 6; m.knockbackResist = 0.9; },
  },
  vampiric: { label: "Vampiric", color: "#d8485a", healOnHit: 0.08 },
  explosive: { label: "Explosive", color: "#f0903c" },
  summoner: { label: "Summoner", color: "#a883e0", callsAt: [0.7, 0.35] },
};

const ELITE_NAMES = {
  slime: ["Old Gurgle", "Muckmaw", "Quagmother"],
  goblin: ["Snaggletooth", "Ripper Nix", "Gorse"],
  wolf: ["Grimfang", "Ashpelt", "Nightmane"],
  boar: ["Ironhide", "Tuskarn", "Old Bristle"],
  spider: ["Silkmother", "Venomkiss", "Skitter"],
  goblin_archer: ["Hawk-Eye Prig", "Quillan", "Barbtongue"],
  wisp: ["Palelight", "The Lost Lantern", "Coldspark"],
  treant: ["Hollowbark", "Rootgrave", "Elder Snag"],
  skeleton: ["Sir Aldous", "Captain Marrow", "The Oathless"],
  skeleton_mage: ["Vessa the Dim", "Canon Umber", "Gravewhisper"],
};

function makeElite(monster, { affixes, name } = {}) {
  const pool = Object.keys(ELITE_AFFIXES);
  let chosen = affixes;
  if (!chosen) {
    chosen = [];
    const count = Math.random() < 0.3 ? 2 : 1;
    while (chosen.length < count) {
      const id = pool[Math.floor(Math.random() * pool.length)];
      if (!chosen.includes(id)) chosen.push(id);
    }
  }
  const names = ELITE_NAMES[monster.enemy.id] || [monster.enemy.name];
  monster.enemy.name = name || names[Math.floor(Math.random() * names.length)];
  monster.enemy.affixes = chosen;
  monster.radius = Math.max(monster.radius, MONSTER_RADIUS * 1.25);
  monster.knockbackResist = 0.5;
  for (const id of chosen) if (ELITE_AFFIXES[id].apply) ELITE_AFFIXES[id].apply(monster);
}

function hasAffix(monster, id) {
  return !!monster.enemy.affixes && monster.enemy.affixes.includes(id);
}

// Calls its kin each time it is worn down past a mark: two, or one if they
// shoot, since a crossfire is far harder to step out of.
function updateSummonerAffix(state, monster) {
  if (!hasAffix(monster, "summoner")) return;
  const called = monster.callsMade || 0;
  const mark = ELITE_AFFIXES.summoner.callsAt[called];
  if (mark === undefined || monster.currentHp > monster.enemy.hp * mark) return;
  monster.callsMade = called + 1;
  flashWorld(state, `${monster.enemy.name} calls for aid!`, 1500);
  playSound("boss_roar");
  const count = ["archer", "caster"].includes(monster.role) ? 1 : 2;
  summonAround(state, monster, monster.enemy.id, count, Math.max(1, monster.enemy.level - 2));
}

function summonAround(state, monster, speciesId, count, level) {
  const spawned = [];
  for (let r = 1; r <= 4 && spawned.length < count; r++) {
    for (let i = 0; i < 8 && spawned.length < count; i++) {
      const a = (i / 8) * Math.PI * 2 + r;
      const x = monster.tileX + Math.round(Math.cos(a) * (r + 0.4)), y = monster.tileY + Math.round(Math.sin(a) * (r + 0.4));
      if (!isTileFreeForMonster(state, x, y)) continue;
      const minion = spawnFieldMonster(state, x, y, speciesId, { level, summoned: true });
      spawnDeathParticles(state, x * TILE_SIZE + TILE_SIZE / 2, y * TILE_SIZE + TILE_SIZE / 2, minion.enemy.color);
      alertMonster(minion, { pack: false });
      minion.nextAttackAt = gameNow() + 900;
      spawned.push(minion);
    }
  }
  return spawned;
}

GameEvents.on("monsterKilled", (state, { monster }) => {
  if (!hasAffix(monster, "explosive")) return;
  const [x, y] = centerOf(monster);
  playSound("telegraph");
  spawnHazard(state, {
    shape: "circle", x, y, r: 84, delay: 900, source: monster, outlives: true, mult: 1.6, fx: "slam",
    text: `${monster.enemy.name}'s remains explode!`, color: ELITE_AFFIXES.explosive.color,
    onFire: (s) => {
      playSound("explosion");
      triggerShake(s, 260, 6);
    },
  });
});

// --- spawning --------------------------------------------------------------

// Chosen by weight; `size` is how many come together, `with` joins the group.
const ZONE_SPAWNS = {
  glade: {
    cap: 9,
    day: [
      { id: "slime", weight: 6, size: [1, 2] },
      { id: "goblin", weight: 3, size: [1, 1] },
      { id: "boar", weight: 1, size: [1, 1], minDepth: 0.55 },
    ],
    night: [{ id: "wolf", weight: 3, size: [1, 1], minDepth: 0.35 }],
  },
  mire: {
    cap: 10,
    day: [
      { id: "slime", weight: 4, size: [2, 3] },
      { id: "spider", weight: 4, size: [1, 2] },
      { id: "goblin", weight: 2, size: [2, 2] },
    ],
    night: [{ id: "wisp", weight: 6, size: [1, 2] }],
  },
  thornwild: {
    cap: 24,
    day: [
      { id: "wolf", weight: 4, size: [2, 3] },
      { id: "boar", weight: 3, size: [1, 1] },
      { id: "goblin", weight: 3, size: [1, 2], with: "goblin_archer" },
      { id: "spider", weight: 2, size: [1, 2] },
      { id: "treant", weight: 2, size: [1, 1], minDepth: 0.2 },
    ],
    night: [{ id: "wisp", weight: 3, size: [1, 2] }, { id: "wolf", weight: 2, size: [2, 3] }],
  },
  shrine_reach: {
    cap: 11,
    day: [
      { id: "treant", weight: 3, size: [1, 1] },
      { id: "wolf", weight: 3, size: [2, 3] },
      { id: "goblin_archer", weight: 2, size: [2, 2] },
      { id: "boar", weight: 2, size: [1, 2] },
    ],
    night: [{ id: "skeleton", weight: 5, size: [1, 2], with: "skeleton_mage" }, { id: "wisp", weight: 3, size: [1, 2] }],
  },
};

const NIGHT_CAP_MULT = 1.35;
const FIELD_SPAWN_CHANCE = 0.12; // per game tick, while a zone is short of monsters
const SPAWN_MIN_DIST = 8; // tiles from the player, always
const SPAWN_OFFSCREEN = { x: VIEWPORT_COLS / 2 + 2, y: VIEWPORT_ROWS / 2 + 2 }; // tiles from the player that are surely out of view
const ELITE_CHANCE_DAY = 0.05;
const ELITE_CHANCE_NIGHT = 0.13;
const MAX_FIELD_ELITES = 3;
const NIGHT_ONLY_SPECIES = { mire: ["wisp"], thornwild: ["wisp"], shrine_reach: ["skeleton", "skeleton_mage", "wisp"], glade: ["wolf"] };
const COVER_TILES = new Set([TILE.TALLGRASS, TILE.REEDS]);

function zoneMonsterCap(state, zoneId) {
  return Math.round(ZONE_SPAWNS[zoneId].cap * (isNightTime(state.turnCount) ? NIGHT_CAP_MULT : 1));
}

function isTileFreeForMonster(state, x, y) {
  if (!isPassable(state, x, y)) return false;
  if (state.map[y][x] === TILE.SHRINE || findPortalAt(state, x, y)) return false;
  if (findNpcAt(state, x, y)) return false;
  if (state.player.tileX === x && state.player.tileY === y) return false;
  if (state.placedObjects.some((o) => o.x === x && o.y === y && o.type !== "bridge")) return false;
  return !state.monsters.some((m) => m.tileX === x && m.tileY === y);
}

// Cover (tall grass, reeds) by zone, worked out once from the pristine map.
// Whether a spot is still cover is checked when it is picked.
let coverSpotCache = null;

function coverSpots(zoneId) {
  if (!coverSpotCache) {
    coverSpotCache = {};
    const map = pristineOverworld();
    const zones = overworldZoneGrid();
    const reachable = floodFrom(map, PLAYER_START.x, PLAYER_START.y).seen;
    for (const id of Object.keys(ZONE_SPAWNS)) coverSpotCache[id] = [];
    for (let y = 0; y < MAP_ROWS; y++) {
      for (let x = 0; x < MAP_COLS; x++) {
        if (!COVER_TILES.has(map[y][x]) || !reachable[y][x] || isInHamlet(x, y, 3)) continue;
        if (Math.hypot(x - KING_SLIME_ARENA.x, y - KING_SLIME_ARENA.y) < KING_SLIME_ARENA.r + 2) continue;
        coverSpotCache[zones[y][x]].push({ x, y });
      }
    }
  }
  return coverSpotCache[zoneId];
}

function isSpawnSpotOpen(state, x, y) {
  const p = state.player;
  if (Math.max(Math.abs(x - p.tileX), Math.abs(y - p.tileY)) < SPAWN_MIN_DIST) return false;
  return !isInHamlet(x, y, 2) && isTileFreeForMonster(state, x, y);
}

// Tries a handful of random spots for one out of view, keeping the first that
// is merely far enough away in case none is.
function pickSpawnSpot(state, zoneId) {
  const spots = coverSpots(zoneId);
  const p = state.player;
  let fallback = null;
  for (let i = 0; i < 24 && spots.length; i++) {
    const s = spots[Math.floor(Math.random() * spots.length)];
    if (!COVER_TILES.has(state.map[s.y][s.x]) || !isSpawnSpotOpen(state, s.x, s.y)) continue;
    if (Math.abs(s.x - p.tileX) >= SPAWN_OFFSCREEN.x || Math.abs(s.y - p.tileY) >= SPAWN_OFFSCREEN.y) return s;
    fallback = fallback || s;
  }
  return fallback;
}

function pickWeighted(entries) {
  let roll = Math.random() * entries.reduce((sum, e) => sum + e.weight, 0);
  for (const e of entries) {
    roll -= e.weight;
    if (roll < 0) return e;
  }
  return entries[entries.length - 1];
}

function spawnZoneGroup(state, zoneId) {
  const spot = pickSpawnSpot(state, zoneId);
  if (!spot) return 0;
  const night = isNightTime(state.turnCount);
  const table = ZONE_SPAWNS[zoneId];
  const depth = ZONE_DEPTH[zoneId](spot.x, spot.y);
  const entry = pickWeighted((night ? table.day.concat(table.night) : table.day).filter((e) => depth >= (e.minDepth || 0)));
  const count = entry.size[0] + Math.floor(Math.random() * (entry.size[1] - entry.size[0] + 1));
  const members = new Array(count).fill(entry.id);
  if (entry.with) members.push(entry.with);
  const level = zoneLevelAt(state, spot.x, spot.y);
  const elites = state.monsters.filter((m) => m.enemy.rank === "elite").length;
  const eliteLed = elites < MAX_FIELD_ELITES && Math.random() < (night ? ELITE_CHANCE_NIGHT : ELITE_CHANCE_DAY) && depth > 0.3;
  let placed = 0;
  for (let i = 0; i < 25 && placed < members.length; i++) { // spiral out from the spot
    const x = spot.x + [0, 1, -1, 0, 0, 1, -1, 1, -1, 2, -2, 0, 0, 2, -2, 2, -2, 1, -1, 1, -1, 2, 2, -2, -2][i];
    const y = spot.y + [0, 0, 0, 1, -1, 1, 1, -1, -1, 0, 0, 2, -2, 1, 1, -1, -1, 2, 2, -2, -2, 2, -2, 2, -2][i];
    if (!isSpawnSpotOpen(state, x, y)) continue;
    spawnFieldMonster(state, x, y, members[placed], { level, rank: placed === 0 && eliteLed ? "elite" : "normal" });
    placed += 1;
  }
  return placed;
}

function countZoneMonsters(state, zoneId) {
  const grid = overworldZoneGrid();
  // Counted by where they live, not where they have chased to.
  return state.monsters.filter((m) => !m.isBoss && !m.summoned && grid[Math.floor(m.homeY / TILE_SIZE)][Math.floor(m.homeX / TILE_SIZE)] === zoneId).length;
}

function populateOverworld(state) {
  for (const zoneId of Object.keys(ZONE_SPAWNS)) {
    const cap = zoneMonsterCap(state, zoneId);
    for (let i = 0; i < 40 && countZoneMonsters(state, zoneId) < cap; i++) spawnZoneGroup(state, zoneId);
  }
}

function tryMonsterSpawn(state) {
  if (state.location !== "overworld") return;
  if (!isNightTime(state.turnCount)) retireNightMonsters(state);
  if (Math.random() >= FIELD_SPAWN_CHANCE) return;
  const short = Object.keys(ZONE_SPAWNS).filter((id) => countZoneMonsters(state, id) < zoneMonsterCap(state, id));
  if (short.length) spawnZoneGroup(state, short[Math.floor(Math.random() * short.length)]);
}

// By day the creatures of the dark, and any surplus over the day's cap, slip
// away one at a time wherever the player isn't looking.
function retireNightMonsters(state) {
  const grid = overworldZoneGrid();
  const p = state.player;
  const zoneOf = (m) => grid[Math.floor(m.homeY / TILE_SIZE)][Math.floor(m.homeX / TILE_SIZE)];
  const leaving = state.monsters.find((m) => {
    if (m.alert || m.isBoss || m.summoned || m.enemy.rank === "elite") return false;
    if (Math.abs(m.tileX - p.tileX) < SPAWN_OFFSCREEN.x && Math.abs(m.tileY - p.tileY) < SPAWN_OFFSCREEN.y) return false;
    const zoneId = zoneOf(m);
    return NIGHT_ONLY_SPECIES[zoneId].includes(m.enemy.id) || countZoneMonsters(state, zoneId) > zoneMonsterCap(state, zoneId) + 1;
  });
  if (leaving) state.monsters = state.monsters.filter((m) => m !== leaving);
}

// --- awareness -------------------------------------------------------------

function chebyshevDist(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

// Wakes a monster, and its kin nearby with it.
function alertMonster(monster, { pack = true } = {}) {
  if (monster.alert || monster.returning) return;
  monster.alert = true;
  monster.lostSightAt = 0;
  monster.nextAttackAt = Math.max(monster.nextAttackAt || 0, gameNow() + MONSTER_REACTION_MS);
  if (!pack || monster.isBoss) return;
  for (const other of state.monsters) {
    if (other === monster || other.alert || other.isBoss || other.enemy.id !== monster.enemy.id) continue;
    if (Math.hypot(other.pixelX - monster.pixelX, other.pixelY - monster.pixelY) <= PACK_PULL_RADIUS) alertMonster(other, { pack: false });
  }
}

function sendHome(monster) {
  cancelAttack(monster);
  monster.alert = false;
  monster.burst = null;
  monster.returning = true;
  monster.returnStuckMs = 0;
}

function arriveHome(monster) {
  monster.returning = false;
  monster.currentHp = monster.enemy.hp;
  monster.callsMade = 0;
  clearStatuses(monster);
}

// Puts everyone back at their post at once, for when nobody is watching.
function resetMonsters(state) {
  for (const m of state.monsters) {
    if (m.isBoss) continue;
    sendHome(m);
    m.pixelX = m.homeX;
    m.pixelY = m.homeY;
    updateDerivedTile(m);
    arriveHome(m);
  }
  state.monsters = state.monsters.filter((m) => !m.summoned);
}

GameEvents.on("locationEntered", resetMonsters);
GameEvents.on("playerDied", (state) => {
  resetMonsters(state);
  state.projectiles = [];
});

// Nothing solid between two points for a shot (or a look) to hit.
function hasLineOfSight(state, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.ceil(d / 14);
  for (let i = 1; i < steps; i++) {
    if (projectileBlockedAt(state, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps)) return false;
  }
  return true;
}

// The same for a body of radius r walking the line.
function hasClearWalk(state, x0, y0, x1, y1, r) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.ceil(d / 12);
  for (let i = 1; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps, y = y0 + ((y1 - y0) * i) / steps;
    if (circleHitsSolidTile(state, x, y, r) || navField(state).blockedByObject(x, y, r)) return false;
  }
  return true;
}

// --- pathfinding -----------------------------------------------------------
// One flood of walking distances out from the player's tile, shared by every
// chaser that has something in its way and rebuilt as the player moves.

const NAV_RADIUS = 15; // tiles
const NAV_MAX_AGE_MS = 600;
let navCache = null;

function navField(state) {
  const p = state.player;
  const now = gameNow();
  const age = navCache ? now - navCache.builtAt : Infinity;
  if (navCache && navCache.map === state.map && navCache.px === p.tileX && navCache.py === p.tileY && age >= 0 && age < NAV_MAX_AGE_MS) return navCache;

  const size = NAV_RADIUS * 2 + 1;
  const ox = p.tileX - NAV_RADIUS, oy = p.tileY - NAV_RADIUS;
  const obstacles = state.npcs.concat(state.placedObjects.filter((o) => o.type !== "bridge" && !o.passable));
  const taken = new Set(obstacles.map((o) => `${o.x},${o.y}`));
  const dist = new Int16Array(size * size).fill(-1);
  const at = (x, y) => (x < ox || y < oy || x >= ox + size || y >= oy + size ? -1 : dist[(y - oy) * size + (x - ox)]);
  const queue = [p.tileX, p.tileY];
  dist[NAV_RADIUS * size + NAV_RADIUS] = 0;
  for (let i = 0; i < queue.length; i += 2) {
    const x = queue[i], y = queue[i + 1], d = at(x, y);
    for (let k = 0; k < 4; k++) {
      const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nx < ox || ny < oy || nx >= ox + size || ny >= oy + size || at(nx, ny) !== -1) continue;
      if (!isPassable(state, nx, ny) || taken.has(`${nx},${ny}`)) continue;
      dist[(ny - oy) * size + (nx - ox)] = d + 1;
      queue.push(nx, ny);
    }
  }
  navCache = {
    map: state.map, px: p.tileX, py: p.tileY, builtAt: now, at,
    blockedByObject: (x, y, r) => obstacles.some((o) => dist2D(x, y, (o.x + 0.5) * TILE_SIZE, (o.y + 0.5) * TILE_SIZE) < r + TILE_SIZE * 0.4),
  };
  return navCache;
}

// The next tile centre to head for on the way to the player, or null when the
// player can't be walked to from here.
function nextNavPoint(state, monster) {
  const nav = navField(state);
  const { tileX: x, tileY: y } = monster;
  let best = nav.at(x, y) === -1 ? Infinity : nav.at(x, y);
  let target = null;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const d = nav.at(x + dx, y + dy);
      if (d === -1 || (!dx && !dy)) continue;
      if (dx && dy && (nav.at(x + dx, y) === -1 || nav.at(x, y + dy) === -1)) continue; // no cutting corners
      if (d + (dx && dy ? 0.4 : 0) < best) {
        best = d + (dx && dy ? 0.4 : 0);
        target = [(x + dx + 0.5) * TILE_SIZE, (y + dy + 0.5) * TILE_SIZE];
      }
    }
  }
  return target;
}

// --- movement --------------------------------------------------------------

const FLYABLE_TILES = new Set([TILE.WATER, TILE.BUSH, TILE.FENCE, TILE.GRAVE, TILE.ROCK]);

// Something afloat crosses water and low obstacles, but not trees or walls.
function moveFlying(state, monster, vx, vy, dt) {
  const open = (x, y) => {
    const tx = Math.floor((x + TILE_SIZE / 2) / TILE_SIZE), ty = Math.floor((y + TILE_SIZE / 2) / TILE_SIZE);
    const tile = state.map[ty] && state.map[ty][tx];
    return tile !== undefined && (!SOLID_TILES.has(tile) || FLYABLE_TILES.has(tile));
  };
  const nx = monster.pixelX + vx * dt, ny = monster.pixelY + vy * dt;
  let moved = false;
  if (open(nx, monster.pixelY)) { monster.pixelX = nx; moved = true; }
  if (open(monster.pixelX, ny)) { monster.pixelY = ny; moved = true; }
  return moved;
}

// Moves along `angle` and returns how far it actually got, in px.
function driveMonster(state, monster, angle, speed, dt) {
  const fromX = monster.pixelX, fromY = monster.pixelY;
  const vx = Math.cos(angle) * speed, vy = Math.sin(angle) * speed;
  if (monster.flying) moveFlying(state, monster, vx, vy, dt);
  else moveWithCollision(state, monster, vx, vy, dt, footRadius(monster));
  return Math.hypot(monster.pixelX - fromX, monster.pixelY - fromY);
}

const SIDESTEP_MS = 320;

// Walks toward a point, slipping round whatever body or corner stops it.
function walkToward(state, monster, x, y, dt, speedMult = 1) {
  const now = gameNow();
  const [cx, cy] = centerOf(monster);
  const speed = effectiveMoveSpeed(monster) * speedMult;
  let angle = Math.atan2(y - cy, x - cx);
  if (now < (monster.sidestepUntil || 0)) angle += monster.side * 1.25;
  const step = Math.min(speed * dt, Math.hypot(x - cx, y - cy));
  const moved = driveMonster(state, monster, angle, speed, dt);
  monster.dir = angleToDir8(angle);
  monster.moving = moved > 0.05;
  if (moved < step * 0.4 && speed > 0) {
    if (now < (monster.sidestepUntil || 0)) monster.side = -monster.side;
    monster.sidestepUntil = now + SIDESTEP_MS;
  }
}

// Closes on the player: straight there when the way is clear, otherwise along
// the shared path field.
function chasePlayer(state, monster, dt, stopDist) {
  const [cx, cy] = centerOf(monster);
  const [px, py] = centerOf(state.player);
  if (Math.hypot(px - cx, py - cy) <= stopDist) {
    monster.moving = false;
    monster.dir = angleToDir8(Math.atan2(py - cy, px - cx));
    return;
  }
  const now = gameNow();
  if (!(now - monster.pathCheckedAt < 160)) {
    monster.pathCheckedAt = now;
    monster.pathClear = monster.flying || hasClearWalk(state, cx, cy, px, py, footRadius(monster));
  }
  const point = monster.pathClear ? null : nextNavPoint(state, monster);
  walkToward(state, monster, point ? point[0] : px, point ? point[1] : py, dt);
}

// Backs away from, or circles, the player to hold a comfortable range.
function keepRange(state, monster, dt, near, far) {
  const [cx, cy] = centerOf(monster);
  const [px, py] = centerOf(state.player);
  const d = Math.hypot(px - cx, py - cy);
  if (d > far) {
    chasePlayer(state, monster, dt, far - 10);
    return;
  }
  const away = Math.atan2(cy - py, cx - px);
  const angle = d < near ? away + monster.side * 0.5 : away + monster.side * 1.7;
  // Backing off is slower than the player's approach, or it could never be caught.
  const speed = effectiveMoveSpeed(monster) * (d < near ? 0.7 : 0.45);
  const moved = driveMonster(state, monster, angle, speed, dt);
  if (moved < speed * dt * 0.4) monster.side = -monster.side;
  monster.moving = moved > 0.05;
  monster.dir = angleToDir8(Math.atan2(py - cy, px - cx));
}

// Eases overlapping bodies apart.
function separateMonsters(state, dt) {
  const active = state.monsters.filter((m) => m.alert || m.returning);
  for (const a of active) {
    for (const b of state.monsters) {
      if (a === b || a.burst || b.burst) continue;
      const dx = a.pixelX - b.pixelX, dy = a.pixelY - b.pixelY;
      const gap = (monsterRadius(a) + monsterRadius(b)) * 1.1;
      if (Math.abs(dx) >= gap || Math.abs(dy) >= gap) continue;
      const d = Math.hypot(dx, dy);
      if (d >= gap) continue;
      const angle = d < 0.5 ? Math.random() * Math.PI * 2 : Math.atan2(dy, dx);
      if (!a.isBoss) driveMonster(state, a, angle, 70, dt);
      if (!b.isBoss) driveMonster(state, b, angle + Math.PI, 70, dt);
    }
  }
}

function resistKnockback(monster) {
  const kb = monster.knockback;
  if (!kb || kb.resisted) return;
  const resist = Math.min(1, monster.knockbackResist + (gameNow() < monster.windupUntil ? WINDUP_POISE : 0));
  if (resist >= 1) monster.knockback = null;
  else monster.knockback = { ...kb, force: kb.force * (1 - resist), resisted: true };
}

function stepIdle(state, monster, dt) {
  const p = state.player;
  const d = distToPlayer(state, monster);
  if (d > ACTIVE_RADIUS) {
    monster.moving = false;
    return;
  }
  const sight = Math.max(1.4, p.crouching ? monster.visionRadius - 2 : monster.visionRadius) * TILE_SIZE;
  if (d <= sight && p.hp > 0 && (d < TILE_SIZE * 1.5 || hasLineOfSight(state, ...centerOf(monster), ...centerOf(p)))) {
    alertMonster(monster);
    return;
  }
  // Wander, but not off out of the neighbourhood.
  if (Math.hypot(monster.pixelX - monster.homeX, monster.pixelY - monster.homeY) > TILE_SIZE * 3) {
    walkToward(state, monster, monster.homeX + TILE_SIZE / 2, monster.homeY + TILE_SIZE / 2, dt, 0.55);
  } else {
    wanderEntity(state, monster, dt, monsterRadius(monster));
  }
}

function stepReturn(state, monster, dt) {
  const d = Math.hypot(monster.homeX - monster.pixelX, monster.homeY - monster.pixelY);
  if (d < 12) {
    arriveHome(monster);
    return;
  }
  monster.currentHp = Math.min(monster.enemy.hp, monster.currentHp + monster.enemy.hp * 0.35 * dt);
  const fromX = monster.pixelX, fromY = monster.pixelY;
  const speed = monster.moveSpeed * RETURN_SPEED_MULT;
  if (monster.returnStuckMs < 900) {
    walkToward(state, monster, monster.homeX + TILE_SIZE / 2, monster.homeY + TILE_SIZE / 2, dt, RETURN_SPEED_MULT);
  } else { // properly wedged: go through whatever it is
    const angle = Math.atan2(monster.homeY - monster.pixelY, monster.homeX - monster.pixelX);
    monster.pixelX += Math.cos(angle) * speed * dt;
    monster.pixelY += Math.sin(angle) * speed * dt;
  }
  const closed = d - Math.hypot(monster.homeX - monster.pixelX, monster.homeY - monster.pixelY);
  if (closed < speed * dt * 0.3) monster.returnStuckMs += dt * 1000;
  monster.moving = fromX !== monster.pixelX || fromY !== monster.pixelY;
}

// True once a chase has gone too far, or into the hamlet's lamplight.
function shouldGiveUp(state, monster) {
  const fromHome = Math.hypot(monster.pixelX - monster.homeX, monster.pixelY - monster.homeY);
  if (monster.summoned) return false;
  if (fromHome > LEASH_RADIUS) return true;
  const homeX = Math.floor(monster.homeX / TILE_SIZE), homeY = Math.floor(monster.homeY / TILE_SIZE);
  if (state.location === "overworld" && isInHamlet(monster.tileX, monster.tileY) && !isInHamlet(homeX, homeY, 1)) return true;
  if (distToPlayer(state, monster) < LOSE_SIGHT_RADIUS) {
    monster.lostSightAt = 0;
    return false;
  }
  if (!monster.lostSightAt) monster.lostSightAt = gameNow();
  return gameNow() - monster.lostSightAt > LOSE_SIGHT_MS;
}

function stepMonsterMovement(state, monster, dt) {
  if (monster.isBoss) {
    updateBoss(state, monster, dt);
    updateDerivedTile(monster);
    return;
  }
  resistKnockback(monster);
  if (updateKnockback(state, monster, dt, monsterRadius(monster))) {
    monster.moving = true;
  } else if (isStunned(monster)) {
    monster.moving = false;
    monster.burst = null;
    cancelAttack(monster);
  } else if (monster.returning) {
    stepReturn(state, monster, dt);
  } else if (!monster.alert) {
    stepIdle(state, monster, dt);
  } else if (monster.burst) {
    stepBurst(state, monster, dt);
  } else if (monster.attack) {
    stepWindup(state, monster, dt);
  } else if (gameNow() < monster.recoverUntil) {
    monster.moving = false;
  } else if (shouldGiveUp(state, monster)) {
    sendHome(monster);
  } else {
    updateSummonerAffix(state, monster);
    (MONSTER_ROLES[monster.role] || MONSTER_ROLES.melee)(state, monster, dt);
  }
  updateDerivedTile(monster);
}

function updateMonstersMovement(state, dt) {
  holdTimersThroughPause(state);
  for (const monster of [...state.monsters]) stepMonsterMovement(state, monster, dt);
  separateMonsters(state, dt);
}

// The clock keeps running while a textbox is open but nothing here does, so
// everything pending is pushed back by however long that took.
function holdTimersThroughPause(state) {
  const now = gameNow();
  const gap = now - (state.lastMonsterUpdateAt ?? now);
  state.lastMonsterUpdateAt = now;
  if (gap < 200) return;
  for (const m of state.monsters) {
    for (const key of ["windupStartedAt", "windupUntil", "recoverUntil", "nextAttackAt"]) if (m[key] > now - gap) m[key] += gap;
    if (m.attack) { m.attack.hitAt += gap; m.attack.trackUntil += gap; }
    if (m.burst) m.burst.until += gap;
    if (m.isBoss) holdBossTimers(m, gap);
  }
  for (const hz of hazardList(state)) {
    hz.startAt += gap;
    hz.fireAt += gap;
    if (hz.fired) hz.firedAt += gap;
  }
}

// Bumping into a monster wakes it even if it hadn't seen the player.
function checkMonsterCollision(state) {
  const p = state.player;
  const hit = state.monsters.find((m) => !m.isBoss && m.tileX === p.tileX && m.tileY === p.tileY);
  if (hit) alertMonster(hit);
}

// --- attacks ---------------------------------------------------------------

// Lands a hit from `monster`, with whatever its affixes and the attack add.
// Returns the HP the player lost.
function monsterHitsPlayer(state, monster, mult, { text, knockback = true, onHit = null, canParry = true } = {}) {
  const dealt = damagePlayer(state, monster.enemy.atk * mult + rollVariance(), {
    source: monster, text: text || `${monster.enemy.name} ${monster.enemy.verb || "attacks!"}`, knockback, canParry,
  });
  if (dealt <= 0) return 0;
  if (onHit) onHit(state);
  if (hasAffix(monster, "vampiric") && monster.currentHp > 0) {
    const healed = Math.min(monster.enemy.hp - monster.currentHp, Math.round(monster.enemy.hp * ELITE_AFFIXES.vampiric.healOnHit));
    monster.currentHp += healed;
    if (healed > 0) monster.floatText = { text: `+${healed}`, until: gameNow() + 700 };
  }
  return dealt;
}

function canStartAttack(state, monster) {
  const now = gameNow();
  if (now < (monster.nextAttackAt || 0)) return false;
  return monster.enemy.rank !== "normal" || now >= (state.mobAttackGateAt || 0);
}

// Commits to an attack `ms` from now. It keeps turning with the player until
// `track` of that time has passed, then the aim is fixed.
function startWindup(state, monster, kind, ms, { track = 0.5, data = {} } = {}) {
  const now = gameNow();
  const [cx, cy] = centerOf(monster);
  const [px, py] = centerOf(state.player);
  monster.attack = { kind, angle: Math.atan2(py - cy, px - cx), hitAt: now + ms, trackUntil: now + ms * track, ...data };
  monster.windupStartedAt = now;
  monster.windupUntil = now + ms;
  monster.nextAttackAt = now + ms + MONSTER_ATTACK_INTERVAL_MS * monster.cadence * (0.85 + Math.random() * 0.3);
  if (monster.enemy.rank === "normal") state.mobAttackGateAt = now + ATTACK_STAGGER_MS;
  return monster.attack;
}

// A blow spoils a bowman's or caster's aim, so closing in on one pays off.
const FLINCH_MS = 260;
const MAX_FLINCHES = 2; // per attack
GameEvents.on("monsterHit", (state, { monster }) => {
  const attack = monster.attack;
  if (!attack || !["archer", "caster"].includes(monster.role) || (attack.flinches || 0) >= MAX_FLINCHES) return;
  attack.flinches = (attack.flinches || 0) + 1;
  attack.hitAt += FLINCH_MS;
  monster.windupUntil += FLINCH_MS;
  if (attack.hazard) attack.hazard.fireAt += FLINCH_MS;
});

function cancelAttack(monster) {
  if (!monster.attack) return;
  if (monster.attack.hazard) monster.attack.hazard.cancelled = true;
  monster.attack = null;
  monster.windupUntil = 0;
}

function stepWindup(state, monster, dt) {
  const attack = monster.attack;
  const [cx, cy] = centerOf(monster);
  const [px, py] = centerOf(state.player);
  if (gameNow() < attack.trackUntil) {
    const lead = attack.leadMs ? leadPoint(state, attack.leadMs) : [px, py];
    attack.angle = Math.atan2(lead[1] - cy, lead[0] - cx);
  }
  monster.dir = angleToDir8(attack.angle);
  monster.moving = false;
  // It still closes in until its aim is set, or merely shuffling would dodge it.
  if (attack.creep && gameNow() < attack.trackUntil && Math.hypot(px - cx, py - cy) > contactDist(monster)) {
    monster.moving = driveMonster(state, monster, Math.atan2(py - cy, px - cx), effectiveMoveSpeed(monster) * attack.creep, dt) > 0.05;
  }
}

function updateMonsterCombat(state, dt) {
  const now = gameNow();
  for (const m of [...state.monsters]) {
    if (!m.attack || now < m.attack.hitAt || isStunned(m)) continue;
    const attack = m.attack;
    m.attack = null;
    if (ATTACK_RELEASES[attack.kind]) ATTACK_RELEASES[attack.kind](state, m, attack);
    if (state.mode === "GAMEOVER") return;
  }
  steerHomingProjectiles(state, dt);
  updateHazards(state, dt);
}

// A bite, slash or slap: a short cone that stays on the monster.
function startStrike(state, monster, { mult = 1, onHit = null, text = "" } = {}) {
  const ms = monster.enemy.windup;
  const attack = startWindup(state, monster, "strike", ms, { data: { creep: 0.4 } });
  attack.hazard = spawnHazard(state, {
    shape: "cone", anchor: monster, r: strikeRange(monster) - HAZARD_SLACK, half: 1.05, angle: attack.angle,
    delay: ms, source: monster, mult, onHit, text, lingerMs: 140,
  });
}

function strikeRange(monster) {
  return contactDist(monster) + MELEE_REACH_EXTRA;
}

// Where the player will be in `ms` if they keep going.
function leadPoint(state, ms) {
  const p = state.player;
  const [px, py] = centerOf(p);
  return [px + ((p.velX || 0) * ms) / 1000, py + ((p.velY || 0) * ms) / 1000];
}

function stepBurst(state, monster, dt) {
  const b = monster.burst;
  const now = gameNow();
  const moved = driveMonster(state, monster, b.angle, b.speed * statusSpeedMult(monster), dt);
  monster.moving = true;
  monster.dir = angleToDir8(b.angle);
  const d = distToPlayer(state, monster);
  if (d <= contactDist(monster) + 8) {
    monster.burst = null;
    monster.recoverUntil = now + b.recoverMs;
    monsterHitsPlayer(state, monster, b.mult, { text: b.text, onHit: b.onHit });
    return;
  }
  const hitSomething = moved < b.speed * dt * 0.35;
  if (now < b.until && !hitSomething) return;
  monster.burst = null;
  monster.recoverUntil = now + b.recoverMs;
  if (!hitSomething || !b.stunOnWall) return;
  const [cx, cy] = centerOf(monster);
  if (!circleHitsSolidTile(state, cx + Math.cos(b.angle) * 8, cy + Math.sin(b.angle) * 8, monsterRadius(monster))) return; // only ran into another body
  applyStatus(state, monster, "stun", { ms: b.stunOnWall });
  monster.floatText = { text: "Dazed!", until: now + 900 };
  spawnHitParticles(state, cx, cy, "#c9b48a");
  triggerShake(state, 140, 3);
  playSound("stun");
}

const ATTACK_RELEASES = {
  lunge(state, m, attack) {
    m.burst = { kind: "lunge", angle: attack.angle, speed: 430, until: gameNow() + 340, recoverMs: 520, mult: 1.15, text: `${m.enemy.name} pounces!` };
  },
  charge(state, m, attack) {
    m.burst = {
      kind: "charge", angle: attack.angle, speed: 390, until: gameNow() + 820, recoverMs: 650, mult: 1.6, stunOnWall: 1700,
      text: `${m.enemy.name} charges into you!`,
    };
  },
  arrow(state, m, attack) {
    playSound("arrow");
    fireMonsterBolt(state, m, attack.angle, { kind: "thorn_arrow", speed: 330, life: 1500, radius: 5 });
  },
  bolt(state, m, attack) {
    playSound("cast_arcane");
    // An elite's volley leaves gaps wide enough to step into, and point-blank
    // it still only counts as one hit.
    const volley = m.enemy.rank === "elite" ? { safeUntil: 0 } : null;
    for (const off of volley ? [-0.5, 0, 0.5] : [0]) {
      const shared = { radius: 8, volley, mult: volley ? 0.85 : 1 };
      if (m.enemy.bolt === "wisp_orb") fireMonsterBolt(state, m, attack.angle + off, { kind: "wisp_orb", speed: 135, life: 2800, homing: off ? 0 : 1.2, ...shared });
      else fireMonsterBolt(state, m, attack.angle + off, { kind: "shadow_bolt", speed: 220, life: 2200, ...shared });
    }
  },
  web(state, m, attack) {
    fireMonsterBolt(state, m, attack.angle, {
      kind: "web", speed: 260, life: 1200, radius: 9, mult: 0.5, text: `${m.enemy.name} snares you in silk!`,
      onHit: (s) => applyStatus(s, s.player, "slow", { ms: 2200 }),
    });
  },
};

// Shots given the same `volley` object cannot all land in one instant.
const VOLLEY_GRACE_MS = 700;

function fireMonsterBolt(state, monster, angle, { kind, speed, life, radius, mult = 1, text = "", homing = 0, onHit = null, volley = null }) {
  const [cx, cy] = centerOf(monster);
  const lead = monsterRadius(monster) * 0.6;
  return spawnProjectile(state, {
    kind, owner: "monster", source: monster, homing,
    x: cx + Math.cos(angle) * lead, y: cy + Math.sin(angle) * lead,
    angle, speed, maxLifeMs: life, radius,
    onHitPlayer: () => {
      if (volley && gameNow() < volley.safeUntil) return;
      if (volley) volley.safeUntil = gameNow() + VOLLEY_GRACE_MS;
      monsterHitsPlayer(state, monster, mult, { text, onHit });
    },
  });
}

function steerHomingProjectiles(state, dt) {
  const [px, py] = centerOf(state.player);
  for (const proj of state.projectiles) {
    if (!proj.homing || proj.owner !== "monster") continue;
    const off = Math.atan2(py - proj.y, px - proj.x) - proj.angle;
    const turn = Math.atan2(Math.sin(off), Math.cos(off)); // the short way round
    proj.angle += Math.max(-proj.homing * dt, Math.min(proj.homing * dt, turn));
    proj.vx = Math.cos(proj.angle) * proj.speed;
    proj.vy = Math.sin(proj.angle) * proj.speed;
  }
}

// --- roles -----------------------------------------------------------------
// fn(state, monster, dt), run each frame while it is alert and free to act.

function seesPlayer(state, monster) {
  return hasLineOfSight(state, ...centerOf(monster), ...centerOf(state.player));
}

const MONSTER_ROLES = {
  melee(state, m, dt) {
    if (distToPlayer(state, m) <= strikeRange(m) && canStartAttack(state, m)) startStrike(state, m);
    else chasePlayer(state, m, dt, contactDist(m));
  },

  // Bites up close, springs from a few paces off.
  lunge(state, m, dt) {
    const d = distToPlayer(state, m);
    if (canStartAttack(state, m)) {
      if (d <= strikeRange(m)) return startStrike(state, m);
      if (d > 80 && d < 175 && m.pathClear) {
        const attack = startWindup(state, m, "lunge", 480, { track: 0.65 });
        attack.hazard = spawnHazard(state, { shape: "line", anchor: m, len: 165, w: 26, angle: attack.angle, delay: 480, source: m });
        return undefined;
      }
    }
    return chasePlayer(state, m, dt, contactDist(m));
  },

  // Gores up close; from a distance paws the ground, then runs straight -
  // into a tree, if the player is clever.
  charge(state, m, dt) {
    const d = distToPlayer(state, m);
    if (canStartAttack(state, m)) {
      if (d <= strikeRange(m)) return startStrike(state, m);
      if (d > 95 && d < 300 && seesPlayer(state, m)) {
        playSound("telegraph");
        const attack = startWindup(state, m, "charge", 700, { track: 0.7 });
        attack.hazard = spawnHazard(state, { shape: "line", anchor: m, len: 320, w: 32, angle: attack.angle, delay: 700, source: m });
        return undefined;
      }
    }
    return chasePlayer(state, m, dt, contactDist(m));
  },

  venom(state, m, dt) {
    const d = distToPlayer(state, m);
    if (canStartAttack(state, m)) {
      if (d <= strikeRange(m)) {
        const power = Math.max(1, Math.round(referencePlayer(m.enemy.level).hp * 0.02));
        return startStrike(state, m, { onHit: (s) => applyStatus(s, s.player, "poison", { ms: 4200, power }) });
      }
      if (d > 110 && d < 240 && seesPlayer(state, m) && !hasStatus(state.player, "slow")) {
        const attack = startWindup(state, m, "web", 520, { track: 0.8, data: { leadMs: 420 } });
        attack.hazard = spawnHazard(state, { shape: "line", anchor: m, len: 200, w: 8, angle: attack.angle, delay: 520, source: m, color: "#d8d8e8" });
        return undefined;
      }
    }
    return chasePlayer(state, m, dt, contactDist(m));
  },

  archer(state, m, dt) {
    const d = distToPlayer(state, m);
    if (canStartAttack(state, m) && d < 330 && seesPlayer(state, m)) {
      const ms = m.enemy.windup;
      const attack = startWindup(state, m, "arrow", ms, { track: 0.85, data: { leadMs: (d / 330) * 1000 * 0.85 } });
      attack.hazard = spawnHazard(state, { shape: "line", anchor: m, len: Math.min(330, d + 50), w: 6, angle: attack.angle, delay: ms, source: m });
      return undefined;
    }
    return seesPlayer(state, m) ? keepRange(state, m, dt, 135, 235) : chasePlayer(state, m, dt, contactDist(m));
  },

  caster(state, m, dt) {
    const d = distToPlayer(state, m);
    if (canStartAttack(state, m) && d < 290 && seesPlayer(state, m)) {
      playSound("telegraph");
      startWindup(state, m, "bolt", m.enemy.windup, { track: 0.9 });
      return undefined;
    }
    if (m.flying) m.pixelY += Math.sin(gameNow() / 420 + m.homeX) * 14 * dt;
    return seesPlayer(state, m) ? keepRange(state, m, dt, 120, 215) : chasePlayer(state, m, dt, contactDist(m));
  },

  // Up close, a crushing blow on the ground ahead; at range, roots underfoot.
  slam(state, m, dt) {
    const d = distToPlayer(state, m);
    if (canStartAttack(state, m)) {
      const [cx, cy] = centerOf(m);
      const [px, py] = centerOf(state.player);
      if (d <= 86) {
        const ms = m.enemy.windup;
        const attack = startWindup(state, m, "slam", ms, { track: 0 });
        const ahead = Math.min(d, 46);
        playSound("telegraph");
        attack.hazard = spawnHazard(state, {
          shape: "circle", x: cx + Math.cos(attack.angle) * ahead, y: cy + Math.sin(attack.angle) * ahead, r: 62, delay: ms, source: m, mult: 1, fx: "slam", lingerMs: 420,
          onFire: (s) => { m.recoverUntil = gameNow() + 900; triggerShake(s, 220, 5); playSound("break"); },
        });
        return undefined;
      }
      if (d > 120 && d < 280) {
        const attack = startWindup(state, m, "slam", 800, { track: 0 });
        attack.hazard = spawnHazard(state, {
          shape: "circle", x: px, y: py, r: 36, delay: 800, source: m, mult: 0.5, fx: "slam", lingerMs: 420, knockback: false,
          color: "#8a6a3c", text: "Roots burst from the ground!", onHit: (s) => applyStatus(s, s.player, "slow", { ms: 2000 }),
        });
        return undefined;
      }
    }
    return chasePlayer(state, m, dt, contactDist(m));
  },
};
