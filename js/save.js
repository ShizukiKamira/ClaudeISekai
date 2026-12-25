// ---------------------------------------------------------------------------
// Save / load. A manual save and an autosave live under separate keys, so
// starting a new character and autosaving never overwrites a manual save.
// ---------------------------------------------------------------------------

const SAVE_KEY = "isekai_whispering_wood_save";
const AUTOSAVE_KEY = "isekai_whispering_wood_autosave";
const PREVIOUS_AUTOSAVE_KEY = "isekai_whispering_wood_autosave_previous";
const SAVE_VERSION = 3;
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
  // Pickups added to the game after the save was made still appear.
  const saved = new Map((data.itemPickups || []).map((p) => [p.id, p]));
  bundle.itemPickups = bundle.itemPickups.map((p) => saved.get(p.id) || p);
  if (data.placedObjects) bundle.placedObjects = data.placedObjects;
  for (const o of bundle.placedObjects) {
    if (o.contents) o.contents = o.contents.filter((e) => ITEMS[e.item]);
  }
  bundle.corpses = (data.corpses || []).map((c) => ({ ...c, items: c.items.filter((e) => ITEMS[e.item]) }));
  bundle.resourceHits = data.resourceHits || {};
  spawnLocationEntities(state, id, bundle);
  return bundle;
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
// reload), only the overworld's objects, and the cabin-interior position as
// if it were an overworld one. Version 2 may come from before the overworld was
// redrawn, where its felled trees and mined rocks are now somebody's wall.
function migrateSave(payload) {
  if (payload.version >= SAVE_VERSION) return payload;
  if (payload.version === 2) {
    const locations = { ...payload.locations };
    if (locations.overworld) locations.overworld = { ...locations.overworld, mapEdits: [], resourceHits: {} };
    return { ...payload, version: SAVE_VERSION, locations };
  }
  const fresh = createPlayer();
  const player = { ...payload.player };
  for (const key of PLAYER_TIMESTAMP_KEYS) player[key] = fresh[key];
  player.baseMaxHp = player.maxHp;
  player.baseMaxMp = player.maxMp;
  player.dashCharges = DASH_MAX_CHARGES;
  return {
    version: SAVE_VERSION,
    clockMs: 0,
    turnCount: 0,
    player,
    flags: payload.flags || {},
    location: "overworld",
    locations: { overworld: { itemPickups: payload.itemPickups, placedObjects: payload.placedObjects } },
    sections: {},
  };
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

    const loc = LOCATIONS[payload.location] && LOCATIONS[payload.location].persist !== false ? payload.location : "overworld";
    const movedOut = loc !== payload.location;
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
