// ---------------------------------------------------------------------------
// Save / load. A manual save and an autosave live under separate keys, so
// starting a new character and autosaving never overwrites a manual save.
// ---------------------------------------------------------------------------

const SAVE_KEY = "isekai_whispering_wood_save";
const AUTOSAVE_KEY = "isekai_whispering_wood_autosave";
const PREVIOUS_AUTOSAVE_KEY = "isekai_whispering_wood_autosave_previous";
const SAVE_VERSION = 5;
const AUTOSAVE_INTERVAL_MS = 60000;

function readSave(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function writeSave(key, payload) {
  try {
    localStorage.setItem(key, JSON.stringify(payload));
    return true;
  } catch (e) {
    return false;
  }
}

// Newest first. Version 1 saves carry no timestamp and sort last.
function listSaves() {
  return [[SAVE_KEY, "Manual save"], [AUTOSAVE_KEY, "Autosave"], [PREVIOUS_AUTOSAVE_KEY, "Earlier autosave"]]
    .map(([key, label]) => ({ key, label, payload: readSave(key) }))
    .filter((s) => s.payload && s.payload.player)
    .sort((a, b) => (b.payload.savedAt || 0) - (a.payload.savedAt || 0));
}

function describeSave(save) {
  const p = save.payload.player;
  const cls = CLASSES[p.class] ? CLASSES[p.class].name : "Traveler";
  return `${save.label}: Lv.${p.level} ${cls}`;
}

// Only the tiles that differ from a freshly built map (felled trees, mined
// boulders, picked herbs), so the save survives map regeneration.
function diffMap(id, map) {
  const fresh = LOCATIONS[id].buildMap();
  const edits = [];
  for (let y = 0; y < map.length; y++) {
    for (let x = 0; x < map[y].length; x++) {
      if (!fresh[y] || fresh[y][x] !== map[y][x]) edits.push([x, y, map[y][x]]);
    }
  }
  return edits;
}

function serializeLocation(id, bundle) {
  return {
    mapEdits: diffMap(id, bundle.map),
    itemPickups: bundle.itemPickups,
    placedObjects: bundle.placedObjects,
    corpses: bundle.corpses,
    resourceHits: bundle.resourceHits,
  };
}

function restoreLocationBundle(state, id, data) {
  if (!data) return buildLocationBundle(state, id);
  const bundle = buildLocationBase(state, id);
  for (const [x, y, t] of data.mapEdits || []) {
    if (bundle.map[y] && bundle.map[y][x] !== undefined) bundle.map[y][x] = t;
  }
  // Where things lie is up to this version; the save only knows what was taken.
  const taken = new Set((data.itemPickups || []).filter((p) => p.collected).map((p) => p.id));
  for (const p of bundle.itemPickups) p.collected = p.collected || taken.has(p.id);
  // So are the fixtures, on which nothing of the player's may be standing.
  const own = data.placedObjects || bundle.placedObjects;
  bundle.placedObjects = REGIONS[id] ? regionFixtures(id) : [];
  for (const obj of own) if (!REGIONS[id] || !obj.fixed) settleObject(state, id, bundle, obj);
  for (const o of bundle.placedObjects) {
    if (o.contents) o.contents = o.contents.filter((e) => ITEMS[e.item]);
  }
  bundle.corpses = (data.corpses || []).map((c) => ({ ...c, items: c.items.filter((e) => ITEMS[e.item]) }));
  bundle.resourceHits = data.resourceHits || {};
  spawnLocationEntities(state, id, bundle);
  return bundle;
}

const SETTLE_RADIUS = 14; // tiles

// Puts a saved object back, moving it to the nearest gap if the ground it stood
// on has since become a wall, or somebody's doorstep.
function settleObject(state, id, bundle, obj) {
  bundle.placedObjects.push(obj);
  if (!REGIONS[id] || obj.type === "bridge") return;
  const view = { ...state, ...bundle, location: id };
  const fits = (x, y) => isWalkable(bundle.map, x, y) && !findNpcAt(view, x, y) && !findPortalAt(view, x, y)
    && !bundle.placedObjects.some((o) => o !== obj && o.x === x && o.y === y);
  if (fits(obj.x, obj.y)) return;
  for (let r = 1; r <= SETTLE_RADIUS; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !fits(obj.x + dx, obj.y + dy)) continue;
        obj.x += dx;
        obj.y += dy;
        if (obj.type === "farm_plot") bundle.map[obj.y][obj.x] = TILE.GRASS;
        return;
      }
    }
  }
}

function buildSavePayload(s) {
  const locations = {};
  for (const [id, bundle] of Object.entries({ ...s.locationStore, [s.location]: captureLocationBundle(s) })) {
    if (LOCATIONS[id].persist !== false) locations[id] = serializeLocation(id, bundle);
  }
  const sections = {};
  for (const [key, def] of Object.entries(SAVE_SECTIONS)) sections[key] = def.save(s);
  return {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    clockMs: gameNow(),
    turnCount: s.turnCount,
    player: { ...s.player, dash: null, knockback: null },
    flags: s.flags,
    location: s.location,
    locations,
    sections,
  };
}

function saveGame(s) {
  return writeSave(SAVE_KEY, buildSavePayload(s));
}

// After a new game, or an older save being loaded, the autosave on disk is some
// other run that got further: it moves to a second slot, never overwritten.
function setAsideOtherRun(s) {
  if (s.ownsAutosave) return;
  const other = readSave(AUTOSAVE_KEY);
  if (other && other.player) writeSave(PREVIOUS_AUTOSAVE_KEY, other);
  s.ownsAutosave = true;
}

function autosave(s) {
  if (s.mode === "GAMEOVER" || s.player.hp <= 0) return false;
  setAsideOtherRun(s);
  s.lastAutosaveAt = gameNow();
  return writeSave(AUTOSAVE_KEY, buildSavePayload(s));
}

// Version 1 stored raw performance.now() timestamps (meaningless after a
// reload), only the outdoor map's objects, and the cabin-interior position as
// if it were an outdoor one.
function migrateFromV1(payload) {
  const fresh = createPlayer();
  const player = { ...payload.player };
  for (const key of PLAYER_TIMESTAMP_KEYS) player[key] = fresh[key];
  player.baseMaxHp = player.maxHp;
  player.baseMaxMp = player.maxMp;
  player.dashCharges = DASH_MAX_CHARGES;
  return {
    version: 3,
    clockMs: 0,
    turnCount: 0,
    player,
    flags: payload.flags || {},
    location: "overworld",
    locations: { overworld: { itemPickups: payload.itemPickups, placedObjects: payload.placedObjects } },
    sections: {},
  };
}

const OLD_ZONES = { glade: "outer_forest", mire: "dense_forest", thornwild: "dense_forest", shrine_reach: "chaos_forest" };
const OLD_START = { x: 2, y: 44 }; // where the old cabin's path began on that map
const OLD_YARD = 7; // things from further afield than this are gathered in to the clearing

// Up to version 3 the whole Wood was one map. Whatever the player had built on
// it is waiting round the clearing they first woke in, and what they had found stays found.
function migrateToRegions(payload) {
  const { overworld, ...locations } = payload.locations || {};
  const flags = { ...payload.flags }, player = structuredClone(payload.player);
  if (overworld) {
    flags.oldPickups = (overworld.itemPickups || []).filter((p) => p.collected).map((p) => p.id);
    const near = (v) => Math.max(-OLD_YARD, Math.min(OLD_YARD, v));
    const placed = (overworld.placedObjects || []).filter((o) => !o.fixed && o.type !== "quest_board");
    const bridges = placed.filter((o) => o.type === "bridge").length;
    if (bridges) {
      const held = player.inventory.find((e) => e && e.item === "bridge");
      if (held) held.qty += bridges;
      else player.inventory.push({ item: "bridge", qty: bridges });
    }
    locations.outer_forest = {
      placedObjects: placed.filter((o) => o.type !== "bridge")
        .map((o) => ({ ...o, x: PLAYER_START.x + near(o.x - OLD_START.x), y: PLAYER_START.y + near(o.y - OLD_START.y) })),
    };
  }
  if (flags.visitedZones) {
    flags.visitedZones = Object.fromEntries(Object.entries(flags.visitedZones).map(([id, v]) => [OLD_ZONES[id] || id, v]));
  }
  const quests = player.quests;
  if (quests && quests.tally) {
    for (const [id, now] of Object.entries(OLD_ZONES)) {
      const seen = quests.tally[`zone:${id}`];
      if (seen) quests.tally[`zone:${now}`] = (quests.tally[`zone:${now}`] || 0) + seen;
    }
    // Kelish's part of the story comes before one this player is already past.
    const past = (id) => (quests.done || {})[id] !== undefined || (quests.active || {})[id];
    if (past("main_crypt")) quests.done.main_kelish = 0;
  }
  const outside = payload.location === "overworld";
  return { ...payload, version: 4, flags, player, locations, location: outside ? "outer_forest" : payload.location, atCabin: outside };
}

function migrateSave(payload) {
  if (payload.version >= SAVE_VERSION) return payload;
  if (payload.version === 4) return migrateToInn(payload);
  return migrateToInn(migrateToRegions(payload.version >= 2 ? payload : migrateFromV1(payload)));
}

const MOVING_GIFT_NIGHTS = 7;

// Up to version 4 the player had a cabin of their own in the Outer Forest. What
// was in it is now in a room at the Adventurer's Inn, paid for the first week.
function migrateToInn(payload) {
  const locations = { ...payload.locations }, { home } = locations;
  if (home) locations.home = { ...home, mapEdits: [], placedObjects: buildLocationBase(null, "home").placedObjects.concat((home.placedObjects || []).filter((o) => !o.fixed)) };
  const day = Math.floor((payload.turnCount || 0) / CYCLE_LENGTH);
  return { ...payload, version: 5, locations, sections: { ...payload.sections, inn: { paidUntil: day + MOVING_GIFT_NIGHTS, held: null } }, movedToInn: true };
}

// An id with no ITEMS entry (from an older version, or cabin furniture an old
// bug let the player pocket) would crash every screen that draws it.
function dropUnknownItems(player) {
  player.inventory = player.inventory.filter((e) => ITEMS[e.item]);
  if (!ITEMS[player.weapon]) player.weapon = null;
  if (!ITEMS[player.accessory]) player.accessory = null;
}

// Returns a complete state for the save, or null if it can't be read.
function loadGame(save) {
  try {
    const payload = migrateSave(save.payload);
    const s = createInitialState();
    setGameClock(payload.clockMs || 0);
    s.lastAutosaveAt = gameNow();
    const autosaved = readSave(AUTOSAVE_KEY);
    s.ownsAutosave = save.key === AUTOSAVE_KEY || !autosaved || (payload.savedAt || 0) >= (autosaved.savedAt || 0);
    s.turnCount = payload.turnCount || 0;
    s.player = Object.assign(createPlayer(), payload.player);
    s.flags = Object.assign(s.flags, payload.flags);
    for (const [key, def] of Object.entries(SAVE_SECTIONS)) def.load(s, (payload.sections || {})[key]);
    if (!CLASSES[s.player.class]) s.player.class = "swordsman";
    dropUnknownItems(s.player);

    const loc = LOCATIONS[payload.location] && LOCATIONS[payload.location].persist !== false ? payload.location : "outer_forest";
    const movedOut = payload.atCabin || loc !== payload.location;
    applyLocationBundle(s, restoreLocationBundle(s, loc, (payload.locations || {})[loc]));
    s.location = loc;
    s.locationStore = {};
    for (const [id, data] of Object.entries(payload.locations || {})) {
      if (id !== loc && LOCATIONS[id]) s.locationStore[id] = restoreLocationBundle(s, id, data);
    }

    const p = s.player;
    const spot = movedOut || !isPassable(s, p.tileX, p.tileY) ? PLAYER_START : { x: p.tileX, y: p.tileY };
    const open = findOpenTileNear(s, spot.x, spot.y) || PLAYER_START;
    placePlayerAt(s, open.x, open.y, p.dir || "down");
    syncDerivedStats(p);
    GameEvents.emit("gameLoaded", s);
    if (payload.movedToInn) {
      logEvent(s, `Your cabin's things are now in a room at the Adventurer's Inn in Kelowna, paid for ${MOVING_GIFT_NIGHTS} nights.`, "info");
    }
    return s;
  } catch (e) {
    console.error("Could not load save", e);
    return null;
  }
}

registerUpdater((state) => {
  if (gameNow() - (state.lastAutosaveAt || 0) < AUTOSAVE_INTERVAL_MS) return;
  if (state.monsters.some((m) => m.alert)) return;
  autosave(state);
});
GameEvents.on("locationEntered", (state) => autosave(state));
GameEvents.on("slept", (state) => autosave(state));
