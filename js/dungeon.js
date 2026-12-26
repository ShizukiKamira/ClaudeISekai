// ---------------------------------------------------------------------------
// The Hollow Crypt: under a graveyard the Chaos Forest has swallowed. The way to the king's
// hall is barred until his gaoler, the Gravewarden, gives up the key.
// ---------------------------------------------------------------------------

const CRYPT_COLS = 48;
const CRYPT_ROWS = 44;

// Carved out of solid rock, as [x0, y0, x1, y1] in tiles.
const CRYPT_ROOMS = {
  entry: [19, 36, 28, 41],
  hall: [15, 21, 32, 30],
  barracks: [3, 20, 11, 31],
  ossuary: [36, 20, 44, 31],
  warden: [3, 4, 13, 14],
  vault: [34, 5, 44, 14],
  throne: [16, 2, 31, 15],
};
const CRYPT_CORRIDORS = [
  [23, 31, 24, 35], // entry - hall
  [12, 25, 14, 26], // hall - barracks
  [33, 25, 35, 26], // hall - ossuary
  [6, 15, 7, 19], // barracks - warden
  [40, 15, 41, 19], // ossuary - vault
  [23, 16, 24, 20], // hall - throne, behind the gate
];
const CRYPT_GATE_TILES = [[23, 18], [24, 18]];
const CRYPT_PILLARS = [
  [18, 23], [18, 28], [29, 23], [29, 28], [22, 23], [25, 23], [22, 28], [25, 28],
  [18, 4], [29, 4], [18, 9], [29, 9], [18, 13], [29, 13],
  [6, 7], [10, 7], [6, 11], [10, 11], [37, 8], [41, 8], [37, 11], [41, 11],
];
const CRYPT_BRAZIERS = [[19, 36], [28, 36], [22, 21], [25, 21], [3, 25], [44, 25], [8, 4], [39, 5], [21, 2], [26, 2], [16, 15], [31, 15]];
const CRYPT_START = { x: 23, y: 39 };
const CRYPT_EXIT = { x: 23, y: 41 };
const CRYPT_THRONE = { x: 23, y: 6 };

// `rarity` is the least a chest can hold.
const CRYPT_CHESTS = [
  { id: "crypt_barracks", x: 4, y: 30, rarity: "uncommon", level: 8, gold: 60 },
  { id: "crypt_vault", x: 43, y: 6, rarity: "rare", level: 9, gold: 110 },
  { id: "crypt_throne", x: 24, y: 3, rarity: "epic", level: 10, gold: 220, guardedBy: "hollow_king" },
];

const CRYPT_GARRISON = [
  { id: "skeleton", x: 18, y: 25, level: 7 }, { id: "skeleton", x: 29, y: 26, level: 7 }, { id: "skeleton_mage", x: 23, y: 22, level: 7 },
  { id: "skeleton", x: 5, y: 22, level: 8 }, { id: "skeleton", x: 9, y: 23, level: 8 }, { id: "skeleton", x: 6, y: 29, level: 8 },
  { id: "skeleton_mage", x: 38, y: 22, level: 8 }, { id: "skeleton", x: 42, y: 24, level: 8 }, { id: "skeleton_mage", x: 41, y: 30, level: 8 },
  { id: "skeleton", x: 36, y: 13, level: 9 }, { id: "skeleton", x: 43, y: 12, level: 9 }, { id: "skeleton_mage", x: 39, y: 7, level: 9 },
];

function buildCryptMap() {
  const grid = [];
  for (let y = 0; y < CRYPT_ROWS; y++) grid.push(new Array(CRYPT_COLS).fill(TILE.CRYPT_WALL));
  for (const [x0, y0, x1, y1] of Object.values(CRYPT_ROOMS).concat(CRYPT_CORRIDORS)) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y][x] = TILE.CRYPT_FLOOR;
  }
  for (const [x, y] of CRYPT_PILLARS) grid[y][x] = TILE.CRYPT_WALL;
  for (const [x, y] of CRYPT_BRAZIERS) grid[y][x] = TILE.BRAZIER;
  for (const [x, y] of CRYPT_GATE_TILES) grid[y][x] = TILE.CRYPT_GATE;
  grid[CRYPT_EXIT.y][CRYPT_EXIT.x] = TILE.CRYPT_STAIRS;
  return grid;
}

// Ordinary dead stand again on every visit; the king and his gaoler do not.
function garrisonCrypt(state) {
  for (const s of CRYPT_GARRISON) {
    if (isTileFreeForMonster(state, s.x, s.y)) spawnFieldMonster(state, s.x, s.y, s.id, { level: s.level });
  }
  if (!state.flags.crypt_key) {
    const warden = spawnFieldMonster(state, 8, 9, "skeleton", { level: 9, rank: "elite", name: "The Gravewarden", affixes: ["armoured", "summoner"] });
    warden.carriesCryptKey = true;
    spawnFieldMonster(state, 5, 12, "skeleton", { level: 8 });
    spawnFieldMonster(state, 11, 12, "skeleton", { level: 8 });
  }
  if (!state.flags.defeated_hollow_king) spawnBossMonster(state, CRYPT_THRONE.x, CRYPT_THRONE.y, "hollow_king");
}

registerLocation("crypt", {
  name: "The Hollow Crypt",
  dark: true,
  buildMap: buildCryptMap,
  populate: () => ({ placedObjects: CRYPT_CHESTS.map((c) => ({ type: "treasure_chest", x: c.x, y: c.y, chestId: c.id, fixed: true })) }),
  spawn: garrisonCrypt,
  portals: [{ x: CRYPT_EXIT.x, y: CRYPT_EXIT.y, to: "chaos_forest", toX: CRYPT_ENTRANCE.x, toY: CRYPT_ENTRANCE.y + 1, toDir: "down", label: "Way out" }],
  respawn: { x: CRYPT_START.x, y: CRYPT_START.y },
});

LOCATIONS.chaos_forest.portals.push({
  x: CRYPT_ENTRANCE.x, y: CRYPT_ENTRANCE.y, to: "crypt", toX: CRYPT_START.x, toY: CRYPT_START.y, toDir: "up", label: "The Hollow Crypt",
});

GameEvents.on("locationEntered", (state, { id }) => {
  if (id !== "crypt") return;
  state.monsters = [];
  garrisonCrypt(state);
});

// --- key and gate ----------------------------------------------------------

ITEMS.crypt_key = {
  name: "Hollow Key",
  desc: "Black iron, cold enough to ache. It opens the gate to the Hollow King's hall.",
  type: "misc", category: "misc", value: 0,
};

GameEvents.on("monsterKilled", (state, { monster }) => {
  if (!monster.carriesCryptKey) return;
  state.flags.crypt_key = true;
  addItem(state, "crypt_key", 1);
  playSound("loot_rare");
  logEvent(state, "The Gravewarden's key is yours.", "loot");
  Dialogue.show(["The Gravewarden's armour folds in on itself. A black iron key rings on the flagstones.", "It is yours now. Somewhere behind you, a gate is waiting for it."]);
});

// The flag, not the item, is what opens the gate: a sold or lost key can never
// shut the player out.
function tryCryptGate(state) {
  if (!state.flags.crypt_key) {
    playSound("error");
    Dialogue.show(["A gate of black iron, locked. Something behind it breathes without lungs.", "Whoever kept this place must have carried a key."]);
    return;
  }
  for (const [x, y] of CRYPT_GATE_TILES) state.map[y][x] = TILE.CRYPT_FLOOR;
  removeItem(state, "crypt_key", 1);
  playSound("open");
  triggerShake(state, 300, 4);
  flashWorld(state, "The gate grinds open.", 2000);
  logEvent(state, "Unlocked the gate to the Hollow King's hall.", "info");
}

// --- treasure --------------------------------------------------------------

function openTreasureChest(state, obj) {
  const chest = CRYPT_CHESTS.find((c) => c.id === obj.chestId) || { rarity: "uncommon", level: 6, gold: 50 };
  if (chest.guardedBy && !state.flags[`defeated_${chest.guardedBy}`]) {
    playSound("error");
    Dialogue.show(["The lid will not lift while its master still sits his throne."]);
    return;
  }
  obj.type = "treasure_chest_open";
  const found = [`${chest.gold} gold`];
  addItem(state, "gold", chest.gold);
  if (typeof createGearItem === "function") {
    const itemId = createGearItem({ level: chest.level, rarity: rollWeighted(gearOdds("elite", chest.rarity).rarity), classId: state.player.class });
    addItem(state, itemId, 1);
    found.unshift(ITEMS[itemId].name);
  } else {
    addItem(state, "hi_potion", 1);
    found.unshift(ITEMS.hi_potion.name);
  }
  playSound("open");
  playSound("loot_rare");
  spawnDeathParticles(state, (obj.x + 0.5) * TILE_SIZE, (obj.y + 0.4) * TILE_SIZE, "#f6d97a");
  Dialogue.show([`The chest creaks open. You find ${found.join(" and ")}!`]);
  logEvent(state, `Opened a treasure chest: ${found.join(", ")}.`, "loot");
}

OBJECT_INTERACTIONS.treasure_chest = openTreasureChest;
OBJECT_INTERACTIONS.treasure_chest_open = () => Dialogue.show(["The chest is empty."]);

function drawTreasureChest(open) {
  return (ctx, cx, cy, size) => {
    const u = size / 10;
    const box = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(Math.round(cx + (x - 5) * u), Math.round(cy + (y - 5) * u), Math.round(w * u), Math.round(h * u)); };
    box("rgba(0,0,0,0.35)", 0, 9, 10, 1);
    box("#6b3f22", 0, 5, 10, 4);
    box("#8a5630", 0, 5, 10, 1);
    if (open) {
      box("#2a170c", 0.5, 3, 9, 2);
      box("#6b3f22", 0, 0, 10, 2.5);
      box("#c9a03a", 0, 0, 10, 0.6);
    } else {
      box("#7d4a28", 0, 1.5, 10, 3.5);
      box("#a56a3c", 1, 1.5, 8, 1);
    }
    box("#c9a03a", 0, 5, 10, 0.7);
    box("#c9a03a", 0, 2, 1, 7);
    box("#c9a03a", 9, 2, 1, 7);
    box("#f6d97a", 4, 4.4, 2, 2);
  };
}

ITEM_ICONS.treasure_chest = drawTreasureChest(false);
ITEM_ICONS.treasure_chest_open = drawTreasureChest(true);
ITEM_ICONS.crypt_key = (ctx, cx, cy, size) => {
  const u = size / 10;
  ctx.fillStyle = "#3a3648";
  for (const [x, y, w, h] of [[1, 3, 4, 4], [5, 4.4, 4, 1.4], [7, 5.6, 1, 1.6], [8.4, 5.6, 0.8, 1.2]]) ctx.fillRect(cx + (x - 5) * u, cy + (y - 5) * u, w * u, h * u);
  ctx.fillStyle = "#a89cc8";
  ctx.fillRect(cx - 4 * u, cy - 2 * u, 4 * u, 0.8 * u);
  ctx.fillStyle = "#14121a";
  ctx.fillRect(cx - 2.8 * u, cy - 0.8 * u, 1.6 * u, 1.6 * u);
};

// --- crypt input and prompts -----------------------------------------------

registerUpdater((state) => {
  if (state.location !== "crypt") return;
  // Fixtures of the crypt can't be pocketed through the "store it?" prompt.
  if (Input.rightClickPos) {
    const t = screenToTile(Input.rightClickPos);
    if (state.placedObjects.some((o) => o.x === t.x && o.y === t.y && o.type.startsWith("treasure_chest"))) Input.rightClickPos = null;
  }
  const p = state.player;
  const isGate = (t) => state.map[t.y] && state.map[t.y][t.x] === TILE.CRYPT_GATE;
  const clicked = Input.clickPos && screenToTile(Input.clickPos);
  const byClick = clicked && isGate(clicked) && chebyshevDist(clicked.x, clicked.y, p.tileX, p.tileY) <= 2;
  if (byClick || (Input.confirmPressed() && !Input.moveVector() && !p.dash && isGate(facingTile(p)))) {
    Input.clickPos = null;
    tryCryptGate(state);
  }
});

registerWorldLayer("above", (ctx, state) => {
  if (state.location !== "crypt") return;
  for (const o of state.placedObjects) {
    if (o.type === "treasure_chest" && isNearPlayer(state, o.x, o.y)) drawInteractPrompt(ctx, o.x, o.y, "Enter: open chest");
  }
  const [gx, gy] = CRYPT_GATE_TILES[0];
  if (state.map[gy][gx] === TILE.CRYPT_GATE && CRYPT_GATE_TILES.some(([x, y]) => isNearPlayer(state, x, y))) {
    drawInteractPrompt(ctx, gx + 0.5, gy, state.flags.crypt_key ? "Enter: unlock the gate" : "Enter: examine the gate");
  }
});
