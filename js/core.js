// ---------------------------------------------------------------------------
// Shared plumbing every other module builds on: the pausable game clock, an
// event bus, and small registries (menu tabs, screens, HUD widgets, world
// layers, updaters, stat sources) so a feature can live entirely in its own
// file instead of threading through main.js.
// ---------------------------------------------------------------------------

// Gameplay time in ms. Unlike performance.now() it stops while a menu is open
// and is written to the save, so every "...Until"/"...At" timestamp on the
// player or a monster still means the same thing after a pause or a reload.
let gameClockMs = 0;

function gameNow() {
  return gameClockMs;
}

function advanceGameClock(ms) {
  gameClockMs += ms;
}

function setGameClock(ms) {
  gameClockMs = ms;
}

// --- events ----------------------------------------------------------------
// monsterKilled {monster, enemy}   animalKilled {animal}
// itemGained {item, qty}           itemCrafted {item, qty}
// goldGained {amount}              levelUp {level}
// npcTalked {npc}                  locationEntered {id, from}
// fishCaught {item}                resourceGathered {kind, x, y}
// playerHit {dmg, source}          playerDied {source}
// monsterHit {monster, dmg, crit}  bossDefeated {monster, enemy}
// newGame {}                       gameLoaded {}
// slept {}                         clockStep {step} for each turnCount step
// cropHarvested {crop, qty}

const GameEvents = {
  handlers: {},

  on(name, fn) {
    (this.handlers[name] = this.handlers[name] || []).push(fn);
  },

  emit(name, state, payload = {}) {
    for (const fn of this.handlers[name] || []) fn(state, payload);
  },
};

// --- registries ------------------------------------------------------------

// { id, label, order, hint, hotkey? (a key code or several), hidden?(), update(state), render(ctx, state, x, y, w, h) }
const MENU_TAB_DEFS = [];

function registerMenuTab(def) {
  MENU_TAB_DEFS.push(def);
  MENU_TAB_DEFS.sort((a, b) => a.order - b.order);
}

function menuTabs() {
  return MENU_TAB_DEFS.filter((t) => !t.hidden || !t.hidden());
}

function tabKeyPressed(tab) {
  return [].concat(tab.hotkey || []).some((code) => Input.wasPressed(code));
}

function findMenuTab(id) {
  return menuTabs().find((t) => t.id === id) || MENU_TAB_DEFS[0];
}

function openMenuTab(state, id) {
  state.mode = "MENU";
  state.menuTab = id;
  state.menuCursor = 0;
}

// Screens drawn over the (paused) world, keyed by state.mode.
// { update(state, dt), render(ctx, state, canvasW, canvasH) }
const MODE_DEFS = {};

function registerMode(name, def) {
  MODE_DEFS[name] = def;
}

// placedObject type -> fn(state, obj), run when the player interacts with one.
const OBJECT_INTERACTIONS = {};

// itemId -> { verb, doing(state): what the bar at the bottom says,
// refusal(state, x, y): why not, or null, use(state, x, y) }, for things used on a tile picked with the mouse, again and again until the
// player stops (a hoe, seeds). Started with startPlacing, like placing objects.
const AIMED_ITEMS = {};

// placedObject type -> fn(state, obj): whether it has anything to do right now.
// Clicks and Enter pass over one that hasn't. Types left out always do.
const OBJECT_READY = {};

// placedObject type -> fn(state, obj): the right-click menu's options, for
// objects that offer more than being packed up.
const OBJECT_MENUS = {};

// placedObject type -> fn(ctx, state, obj), for objects that are more than one
// sprite. Everything else is drawn from OBJECT_SPRITES.
const OBJECT_DRAWERS = {};

// fn(ctx, state), drawn in screen space after the built-in HUD.
const HUD_WIDGETS = [];

function registerHudWidget(fn) {
  HUD_WIDGETS.push(fn);
}

// fn(ctx, state), drawn in world space. "ground" sits above the tiles but
// below every entity, "above" sits over them.
const WORLD_LAYERS = { ground: [], above: [] };

function registerWorldLayer(layer, fn) {
  WORLD_LAYERS[layer].push(fn);
}

function drawWorldLayer(ctx, state, layer) {
  for (const fn of WORLD_LAYERS[layer]) fn(ctx, state);
}

// fn(state, dt), run each OVERWORLD frame while no dialogue is open. dt is in
// seconds and is slowed by hit-stop.
const WORLD_UPDATERS = [];

function registerUpdater(fn) {
  WORLD_UPDATERS.push(fn);
}

// Persists anything that doesn't already live on state.player or state.flags.
// save(state) returns plain JSON; load(state, data) restores it, and is also
// called with undefined when the save predates the section.
const SAVE_SECTIONS = {};

function registerSaveSection(key, def) {
  SAVE_SECTIONS[key] = def;
}

// --- derived stats ---------------------------------------------------------
// Gear, talents and buffs each register a source; everything that reads a stat
// goes through playerBonus. Additive keys: atk, def, maxHp, maxMp, hpRegen,
// mpRegen. Fractions (0.1 = +10%): magic, critChance, critDamage, dodge,
// lifesteal, moveSpeed, attackSpeed, cooldownReduction, goldFind, expGain.

const STAT_SOURCES = [];

function registerStatSource(fn) {
  STAT_SOURCES.push(fn);
}

function playerBonus(player, key) {
  let total = 0;
  for (const fn of STAT_SOURCES) {
    const stats = fn(player);
    if (stats && stats[key]) total += stats[key];
  }
  return total;
}

// maxHp/maxMp are derived from baseMaxHp/baseMaxMp plus every bonus, so
// anything that permanently raises them must raise the base value.
function syncDerivedStats(player) {
  player.maxHp = Math.max(1, Math.round(player.baseMaxHp + playerBonus(player, "maxHp")));
  player.maxMp = Math.max(0, Math.round(player.baseMaxMp + playerBonus(player, "maxMp")));
  player.hp = Math.min(player.hp, player.maxHp);
  player.mp = Math.min(player.mp, player.maxMp);
}

// Diminishing-returns armour: 40 DEF halves a hit, and a hit always lands for
// at least 1.
function mitigateDamage(rawAtk, def) {
  return Math.max(1, Math.round((rawAtk * 40) / (40 + Math.max(0, def))));
}

// --- messages --------------------------------------------------------------

function flashWorld(state, text, ms = 1400) {
  state.worldFlashMessage = text;
  state.worldFlashUntil = gameNow() + ms;
}

function flashMenu(state, text, ms = 1400) {
  state.menuFlashMessage = text;
  state.menuFlashUntil = performance.now() + ms;
}

// --- sound -----------------------------------------------------------------
// Audio registers a player here; until it does, sounds are silently dropped.

let soundPlayer = null;

function setSoundPlayer(fn) {
  soundPlayer = fn;
}

function playSound(id) {
  if (soundPlayer) soundPlayer(id);
}
