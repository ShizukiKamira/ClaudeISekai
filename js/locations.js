// ---------------------------------------------------------------------------
// Locations: the overworld, the cabin, and any dungeon are each a bundle of
// map + entities. Walking onto a portal tile stashes the current bundle and
// swaps in (building on first visit) the destination's.
// ---------------------------------------------------------------------------

// Everything that belongs to a place rather than to the player.
const LOCATION_ENTITY_KEYS = [
  "map", "npcs", "monsters", "animals", "corpses", "projectiles", "particles",
  "forageEffects", "itemPickups", "placedObjects", "resourceHits",
];

// id -> {
//   name,
//   buildMap(): tile grid,
//   populate?(state, map): partial bundle (npcs, itemPickups, placedObjects),
//   spawn?(view): pushes the initial monsters/animals into view.monsters etc.,
//   portals: [{ x, y, to, toX, toY, toDir, label? }],
//   dark?: true for a torch-lit interior, lit?: true to ignore night,
//   persist?: false to rebuild from scratch on every visit,
//   respawn?: { x, y } inside this location, used if the player dies here
// }
const LOCATIONS = {};

function registerLocation(id, def) {
  LOCATIONS[id] = def;
}

function currentLocation(state) {
  return LOCATIONS[state.location];
}

function emptyLocationBundle() {
  return {
    map: null, npcs: [], monsters: [], animals: [], corpses: [], projectiles: [], particles: [],
    forageEffects: [], itemPickups: [], placedObjects: [], resourceHits: {},
  };
}

function buildLocationBase(state, id) {
  const def = LOCATIONS[id];
  const bundle = emptyLocationBundle();
  bundle.map = def.buildMap();
  if (def.populate) Object.assign(bundle, def.populate(state, bundle.map));
  return bundle;
}

// Runs the location's spawner against the bundle as though it were already the
// active one - the spread shares its arrays, so pushes land in the bundle.
function spawnLocationEntities(state, id, bundle) {
  const def = LOCATIONS[id];
  if (def.spawn) def.spawn({ ...state, ...bundle, location: id });
}

function buildLocationBundle(state, id) {
  const bundle = buildLocationBase(state, id);
  spawnLocationEntities(state, id, bundle);
  return bundle;
}

function captureLocationBundle(state) {
  const bundle = {};
  for (const key of LOCATION_ENTITY_KEYS) bundle[key] = state[key];
  return bundle;
}

function applyLocationBundle(state, bundle) {
  for (const key of LOCATION_ENTITY_KEYS) state[key] = bundle[key];
}

// Cancels anything tied to the spot the player is leaving.
function clearLocationTransients(state) {
  state.fishing = { active: false };
  state.placingItem = null;
  state.placeHoverTile = null;
  state.storePrompt = null;
  state.contextMenu = null;
  state.furnaceHold = { active: false, longFired: false };
}

function travelTo(state, id, x, y, dir) {
  const from = state.location;
  if (id !== from) {
    if (LOCATIONS[from].persist !== false) {
      const leaving = captureLocationBundle(state);
      leaving.projectiles = [];
      leaving.particles = [];
      leaving.forageEffects = [];
      state.locationStore[from] = leaving;
    } else {
      delete state.locationStore[from];
    }
    applyLocationBundle(state, state.locationStore[id] || buildLocationBundle(state, id));
    delete state.locationStore[id];
    state.location = id;
  }
  clearLocationTransients(state);
  placePlayerAt(state, x, y, dir);
  if (id !== from) GameEvents.emit("locationEntered", state, { id, from });
}

function findPortalAt(state, x, y) {
  return (currentLocation(state).portals || []).find((p) => p.x === x && p.y === y) || null;
}

function placePlayerAt(state, x, y, dir) {
  const p = state.player;
  p.tileX = x;
  p.tileY = y;
  p._lastTileX = x;
  p._lastTileY = y;
  p.pixelX = x * TILE_SIZE;
  p.pixelY = y * TILE_SIZE;
  p.moving = false;
  p.dir = dir;
  p.facingAngle = Math.atan2(dir8Vec(dir)[1], dir8Vec(dir)[0]);
  p.dash = null;
  p.velX = 0;
  p.velY = 0;
  p.knockback = null;
  // A hard teleport (door transition, respawn) can jump the player across
  // the whole map - re-arm the "first frame" flag so updateCamera snaps
  // straight to the new position instead of gliding there from the old one.
  cameraInitialized = false;
}

// Breadth-first outward search for a tile a character can stand on.
function findOpenTileNear(state, x, y, maxRadius = 8) {
  for (let r = 0; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = x + dx, ty = y + dy;
        if (isPassable(state, tx, ty) && !isBlockedByEntity(state, tx, ty) && !findPortalAt(state, tx, ty)) return { x: tx, y: ty };
      }
    }
  }
  return null;
}

registerLocation("overworld", {
  name: "The Whispering Wood",
  buildMap: () => buildMap(),
  populate: () => ({
    npcs: NPCS,
    itemPickups: JSON.parse(JSON.stringify(ITEM_PICKUPS)),
  }),
  spawn: (view) => {
    if (!view.flags.defeated_king_slime) spawnBossMonster(view, KING_SLIME_ARENA.x, KING_SLIME_ARENA.y, "king_slime");
    populateOverworld(view);
    spawnInitialAnimals(view);
  },
  portals: [
    { x: HOME_EXTERIOR.doorX, y: HOME_EXTERIOR.doorY, to: "home", toX: HOME_SPAWN_INTERIOR.x, toY: HOME_SPAWN_INTERIOR.y, toDir: HOME_SPAWN_INTERIOR.dir, label: "Your Cabin" },
  ],
});

registerLocation("home", {
  name: "Your Cabin",
  buildMap: buildHomeMap,
  populate: () => ({ placedObjects: HOME_FURNITURE.map((f) => ({ ...f, fixed: true })) }),
  portals: [
    { x: HOME_DOOR.x, y: HOME_DOOR.y, to: "overworld", toX: HOME_EXTERIOR.doorX, toY: HOME_EXTERIOR.doorY + 1, toDir: "down", label: "Exit" },
  ],
  lit: true,
});
