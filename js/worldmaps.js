// ---------------------------------------------------------------------------
// The five outdoor regions, south to north: the town of Kelowna, the fields of
// North Kelowna, and the Outer, Dense and Chaos Forests. Coordinates are tiles.
// See REGIONS in zones.js for what a def holds.
// ---------------------------------------------------------------------------

// Fills in the location machinery around a region's own data.
function registerRegion(id, def) {
  REGIONS[id] = def;
  def.pickups = def.pickups || [];
  def.lairs = def.lairs || [];
  def.fixtures = def.fixtures || [];
  def.npcs = Object.entries(def.folk || {}).map(([npcId, [x, y]]) => Object.assign(NPCS.find((n) => n.id === npcId), { x, y, home: id }));
  registerLocation(id, {
    name: ZONES[id].name,
    buildMap: () => pristineMap(id).map((row) => row.slice()),
    populate: (state) => ({
      npcs: def.npcs,
      itemPickups: def.pickups.map((p) => ({ qty: 1, ...p, collected: (state.flags.oldPickups || []).includes(p.id) })),
      placedObjects: regionFixtures(id),
    }),
    spawn: (view) => {
      for (const lair of def.lairs) if (BOSSES[lair.boss] && !view.flags[`defeated_${lair.boss}`]) spawnBossMonster(view, lair.x, lair.y, lair.boss);
      populateRegion(view);
      spawnInitialAnimals(view);
    },
    portals: def.gates.flatMap((g) => Array.from({ length: g.w }, (_, i) => ({
      x: g.x + i, y: g.y, to: g.to, toX: g.toX + i, toY: g.toY, toDir: g.dir, label: i === g.w >> 1 ? g.label : undefined,
    }))),
  });
}

function regionFixtures(id) {
  return REGIONS[id].fixtures.map((f) => ({ ...f, fixed: true }));
}

// What the wild scatter puts on a tile, by the kind of land.
const WILD_SCATTER = {
  meadow(x, y, rng) {
    const roll = rng();
    if (smoothNoise(x / 4, y / 4, 35) > 0.83) return roll < 0.5 ? TILE.TREE : TILE.GRASS;
    if (roll < 0.012) return TILE.TREE;
    if (roll < 0.018) return TILE.ROCK;
    if (roll < 0.032) return TILE.BUSH;
    if (roll < 0.044) return TILE.HERB;
    if (roll < 0.13) return TILE.FLOWER;
    return smoothNoise(x / 5, y / 5, 36) > 0.62 ? TILE.TALLGRASS : TILE.GRASS;
  },
  glade(x, y, rng) {
    const roll = rng(), wood = smoothNoise(x / 4.6, y / 4.6, 31);
    if (wood > 0.7) return roll < 0.7 ? TILE.TREE : roll < 0.76 ? TILE.BUSH : TILE.GRASS;
    if (wood > 0.62 && roll < 0.3) return TILE.TREE;
    if (roll < 0.035) return TILE.TREE;
    if (roll < 0.047) return TILE.ROCK;
    if (roll < 0.064) return TILE.BUSH;
    if (roll < 0.078) return TILE.HERB;
    if (roll < 0.115) return TILE.FLOWER;
    if (roll < 0.121) return TILE.STUMP;
    return smoothNoise(x / 4.5, y / 4.5, 32) > 0.6 ? TILE.TALLGRASS : TILE.GRASS;
  },
  mire(x, y, rng) {
    const wet = smoothNoise(x / 4.2, y / 4.2, 41);
    const roll = rng();
    if (wet > 0.66) return TILE.WATER;
    if (wet > 0.52) return roll < 0.35 ? TILE.REEDS : TILE.MUD;
    if (roll < 0.075) return TILE.DEAD_TREE;
    if (roll < 0.09) return TILE.TREE;
    if (roll < 0.1) return TILE.ROCK;
    if (roll < 0.125) return TILE.HERB;
    if (roll < 0.145) return TILE.GLOWCAP;
    if (roll < 0.155) return TILE.BUSH;
    return smoothNoise(x / 4, y / 4, 42) > 0.6 ? TILE.REEDS : TILE.GRASS;
  },
  thornwild(x, y, rng, wall) {
    const roll = rng();
    if (wall) return smoothNoise(x / 5, y / 5, 51) > 0.5 ? TILE.THICKET : TILE.TREE;
    if (roll < 0.03) return TILE.TREE;
    if (roll < 0.04) return TILE.ROCK;
    if (roll < 0.056) return TILE.BUSH;
    if (roll < 0.068) return TILE.HERB;
    if (roll < 0.088) return TILE.GLOWCAP;
    if (roll < 0.096) return TILE.GIANT_SHROOM;
    return smoothNoise(x / 4, y / 4, 52) > 0.52 ? TILE.TALLGRASS : TILE.GRASS;
  },
  jungle(x, y, rng, wall) {
    const roll = rng();
    if (wall) return smoothNoise(x / 4, y / 4, 55) > 0.62 ? TILE.THICKET : TILE.TREE;
    if (roll < 0.035) return TILE.TREE;
    if (roll < 0.045) return TILE.ROCK;
    if (roll < 0.06) return TILE.BUSH;
    if (roll < 0.074) return TILE.HERB;
    if (roll < 0.09) return TILE.GIANT_FLOWER;
    if (roll < 0.115) return TILE.FLOWER;
    if (roll < 0.121) return TILE.BONES;
    return smoothNoise(x / 4, y / 4, 56) > 0.46 ? TILE.TALLGRASS : TILE.GRASS;
  },
  shrine_reach(x, y, rng) {
    const roll = rng();
    if (roll < 0.03) return TILE.TREE;
    if (roll < 0.055) return TILE.ROCK;
    if (roll < 0.07) return TILE.RUIN;
    if (roll < 0.095) return TILE.MOONLEAF;
    if (roll < 0.105) return TILE.BUSH;
    if (smoothNoise(x / 4, y / 4, 61) > 0.56) return TILE.PALE_STONE;
    return smoothNoise(x / 3.5, y / 3.5, 62) > 0.58 ? TILE.TALLGRASS : TILE.GRASS;
  },
};

// Covers the whole map in the scatter of whatever land each tile is.
function scatterWild(b, def, walled = {}) {
  const walls = Object.fromEntries(Object.entries(walled).map(([theme, fill]) => [theme, thicketWalls(b, (x, y) => def.theme(x, y) === theme, fill)]));
  b.each((x, y) => {
    const theme = def.theme(x, y);
    b.put(x, y, WILD_SCATTER[theme](x, y, b.rng, walls[theme] && walls[theme][y][x]));
  });
}

const TRODDEN = new Set([TILE.PATH, TILE.COBBLE, TILE.PIER, TILE.PALE_STONE, TILE.WATER, TILE.SAND]);

// Up to `count` spots with nothing built or trodden within `gap` tiles.
function wildSpots(b, count, gap, ok = () => true) {
  const out = [];
  for (let i = 0; i < count * 40 && out.length < count; i++) {
    const x = 3 + Math.floor(b.rng() * (b.cols - 6)), y = 5 + Math.floor(b.rng() * (b.rows - 8));
    let clear = ok(x, y) && !out.some((s) => Math.hypot(s[0] - x, s[1] - y) < gap * 3);
    for (let dy = -gap; dy <= gap && clear; dy++) {
      for (let dx = -gap; dx <= gap && clear; dx++) {
        const t = b.at(x + dx, y + dy);
        if (TRODDEN.has(t) || UNCARVABLE.has(t) || t === TILE.MUD) clear = false;
      }
    }
    if (clear) out.push([x, y]);
  }
  return out;
}

// --- Kelowna ---------------------------------------------------------------

registerRegion("kelowna", {
  cols: 64,
  rows: 48,
  seed: 1905,
  theme: () => "town",
  filler: { town: TILE.BUSH },
  depth: () => 0,
  start: { x: 32, y: 4 },
  gates: [{ x: 31, y: 1, w: 3, to: "north_kelowna", toX: 35, toY: 43, dir: "up", label: "North Gate" }],
  folk: {
    elder: [20, 18], merchant: [44, 13], smith: [53, 13], alchemist: [44, 20], hunter: [53, 20],
    guard: [29, 4], storyteller: [28, 26], child: [30, 27], fisher: [5, 26],
  },
  fixtures: [{ type: "quest_board", x: 25, y: 18 }],
  landmarks: [
    { id: "guild", x: 22, y: 14, go: { x: 22, y: 18 }, label: "Guild Hall", kind: "guild" },
    { id: "goods", x: 44, y: 14, go: { x: 44, y: 15 }, label: "General Goods", kind: "goods", npc: "merchant" },
    { id: "smithy", x: 53, y: 14, go: { x: 53, y: 15 }, label: "Blacksmith", kind: "smith", npc: "smith" },
    { id: "apothecary", x: 44, y: 21, go: { x: 44, y: 22 }, label: "Alchemist", kind: "alchemist", npc: "alchemist" },
    { id: "hides", x: 53, y: 21, go: { x: 53, y: 22 }, label: "Hunter's Stall", kind: "hunter", npc: "hunter" },
    { id: "market", x: 49, y: 27, go: { x: 49, y: 25 }, label: "Merchant District", kind: "district" },
    { id: "plaza", x: 32, y: 22, go: { x: 32, y: 25 }, label: "Fountain Square", kind: "fountain" },
    { id: "inn", x: 31, y: 34, go: { x: 31, y: 37 }, label: "The Drowsy Otter", kind: "inn" },
    { id: "orchard", x: 50, y: 37, go: { x: 50, y: 32 }, label: "Orchard", kind: "orchard" },
    { id: "pier", x: 5, y: 27, go: { x: 7, y: 27 }, label: "Lake Pier", kind: "pier" },
    { id: "well", x: 24, y: 27, go: { x: 24, y: 28 }, label: "Well", kind: "well" },
  ],
  pickups: [
    { id: "pickup_gold1", x: 18, y: 41, item: "gold", qty: 25 },
    { id: "pickup_flint3", x: 57, y: 29, item: "flint" },
  ],
  spawns: {},
  animals: {},
  build(b) {
    const { rng } = b;
    b.each((x, y) => {
      const roll = rng();
      b.put(x, y, roll < 0.028 ? TILE.TREE : roll < 0.09 ? TILE.FLOWER : roll < 0.1 ? TILE.BUSH : TILE.GRASS);
    });

    // Okanagan's shore along the west, sand running down into it.
    b.each((x, y) => {
      if (y < 3) return;
      const shore = 7.5 + (smoothNoise(3, y / 5, 21) - 0.5) * 5;
      if (x < shore) b.put(x, y, TILE.WATER);
      else if (x < shore + 2.4) b.put(x, y, rng() < 0.12 ? TILE.REEDS : TILE.SAND);
    });

    // The wall, with woods beyond it.
    b.each((x, y) => {
      if (y < 2 || x > 61 || (y > 45 && x > 10)) b.put(x, y, TILE.TREE);
    });
    b.fill(10, 2, 61, 2, TILE.RAMPART);
    b.fill(61, 2, 61, 45, TILE.RAMPART);
    b.fill(11, 45, 61, 45, TILE.RAMPART);
    b.props([[10, 2], [20, 2], [42, 2], [52, 2], [61, 2], [61, 16], [61, 30], [61, 45], [48, 45], [35, 45], [22, 45], [11, 45]], TILE.WATCHTOWER);

    // Streets.
    const cobble = (x0, y0, x1, y1) => b.fill(x0, y0, x1, y1, TILE.COBBLE);
    for (let y = 0; y <= 20; y++) for (let x = 31; x <= 33; x++) b.put(x, y, TILE.COBBLE);
    b.disc(32, 22, 6.6, (x, y) => b.set(x, y, TILE.COBBLE));
    cobble(11, 21, 40, 23);
    cobble(18, 17, 27, 21);
    cobble(40, 11, 59, 27);
    cobble(37, 23, 39, 38);
    cobble(11, 37, 58, 38);
    cobble(18, 23, 19, 37);
    cobble(9, 26, 18, 27);
    b.fill(3, 26, 10, 27, TILE.PIER);
    b.props([[4, 24], [6, 30]], TILE.ROWBOAT);

    // The gate.
    b.set(30, 2, TILE.GATEHOUSE);
    b.set(34, 2, TILE.BLOCKED);

    // The guild hall and the board outside it.
    b.house(17, 11, 10, 6, 5);
    b.props([[17, 17], [27, 17], [19, 20], [26, 20]], TILE.PLANTER);

    // Houses, each with its front to a street.
    b.house(11, 15, 5, 4, 2);
    b.house(36, 5, 5, 4, 1);
    b.house(46, 5, 5, 4, 3);
    b.house(54, 5, 5, 4, 2);
    b.house(22, 5, 5, 4, 2);
    b.house(13, 5, 4, 4, 1);
    b.house(27, 32, 9, 5, 4); // the inn
    b.house(12, 32, 5, 5, 2);
    b.house(20, 32, 5, 5, 1);
    b.house(13, 40, 5, 4, 3);
    b.house(24, 40, 5, 4, 2);
    b.fill(12, 44, 30, 44, TILE.PATH);
    b.fill(19, 39, 20, 44, TILE.PATH);
    for (const x of [37, 49, 56]) b.fill(x, 9, x, 11, TILE.PATH);
    b.fill(14, 9, 30, 9, TILE.PATH);
    b.fill(24, 9, 24, 10, TILE.PATH);

    b.big(32, 23, TILE.FOUNTAIN, { left: 1, up: 1 });
    b.set(24, 27, TILE.WELL);

    // The merchants' stalls: the keeper stands behind a counter three wide.
    for (const [x, y, tile] of [[44, 13, TILE.STALL_GOODS], [53, 13, TILE.STALL_SMITH], [44, 20, TILE.STALL_ALCHEMIST], [53, 20, TILE.STALL_HUNTER]]) {
      b.fill(x - 1, y, x + 1, y + 1, TILE.BLOCKED);
      b.set(x, y, TILE.COBBLE);
      b.set(x, y + 1, tile);
    }
    b.big(57, 13, TILE.FORGE, { left: 0, right: 1 });
    b.props([[41, 12], [47, 13], [41, 20], [56, 21]], TILE.CRATES);
    b.props([[41, 13], [47, 14], [50, 13], [47, 21], [57, 21]], TILE.BARRELS);
    b.big(49, 19, TILE.CART, { left: 0, right: 1 });
    b.props([[40, 11], [59, 11], [40, 19], [59, 18], [40, 27], [59, 27], [49, 12]], TILE.LAMP_POST);
    b.props([[43, 26], [45, 26], [53, 26], [55, 26], [49, 22]], TILE.PLANTER);
    b.props([[30, 6], [34, 6], [30, 14], [34, 14], [25, 24], [39, 20], [13, 24], [36, 29], [17, 30], [26, 38], [44, 39], [56, 39], [12, 25]], TILE.LAMP_POST);
    b.props([[29, 18], [35, 18], [28, 24], [36, 25], [28, 20], [36, 20]], TILE.PLANTER);

    // The orchard.
    b.fill(41, 30, 58, 36, TILE.GRASS);
    b.fence(41, 30, 58, 36, [[50, 30], [49, 30], [50, 36], [49, 36]]);
    for (let y = 31; y <= 35; y += 2) for (let x = 43; x <= 57; x += 2) if (x !== 49 && x !== 51) b.set(x, y, TILE.FRUIT_TREE);
    b.fill(49, 28, 50, 37, TILE.PATH);

    // Kitchen gardens south of the street.
    b.fence(32, 40, 44, 43, [[38, 40]]);
    b.fill(33, 41, 43, 42, TILE.WHEAT);
    b.fence(47, 40, 58, 43, [[52, 40]]);
    b.fill(48, 41, 57, 42, TILE.GRASS);
    b.props([[48, 41], [50, 41], [54, 41], [56, 41], [49, 42], [55, 42]], TILE.HERB);
    b.props([[52, 42], [57, 42]], TILE.HAY);
  },
});

// --- North Kelowna ---------------------------------------------------------

registerRegion("north_kelowna", {
  cols: 72,
  rows: 48,
  seed: 4711,
  theme: () => "meadow",
  filler: { meadow: TILE.BUSH },
  depth: (x, y) => (44 - y) / 44,
  start: { x: 36, y: 42 },
  gates: [
    { x: 35, y: 46, w: 3, to: "kelowna", toX: 31, toY: 4, dir: "down", label: "Kelowna" },
    { x: 44, y: 0, w: 3, to: "outer_forest", toX: 44, toY: 61, dir: "up", label: "Outer Forest" },
  ],
  landmarks: [
    { id: "windmill", x: 58, y: 16, go: { x: 58, y: 18 }, label: "Old Windmill", kind: "windmill" },
    { id: "farm", x: 19, y: 25, go: { x: 19, y: 27 }, label: "Hill Farm", kind: "farm" },
    { id: "wheat", x: 12, y: 36, go: { x: 21, y: 36 }, label: "Wheat Fields", kind: "wheat" },
    { id: "orchard", x: 12, y: 9, go: { x: 19, y: 9 }, label: "Apple Rows", kind: "orchard" },
    { id: "bridge", x: 34, y: 23, label: "Mill Creek Bridge", kind: "bridge" },
    { id: "meadow", x: 52, y: 8, label: "Rabbit Meadow", kind: "meadow" },
  ],
  pickups: [
    { id: "pickup_stick2", x: 28, y: 18, item: "stick" },
    { id: "pickup_flint1", x: 48, y: 30, item: "flint" },
    { id: "pickup_potion3", x: 62, y: 20, item: "potion" },
  ],
  spawns: { meadow: { cap: 9, day: [{ id: "slime", weight: 5, size: [1, 2] }], night: [{ id: "wolf", weight: 2, size: [1, 1], minDepth: 0.55 }], nightOnly: ["wolf"] } },
  animals: { rabbit: 9, deer: 4 },
  build(b, def) {
    scatterWild(b, def);
    b.river([[-1, 15], [12, 17], [23, 20], [29, 23], [34, 23], [46, 24], [58, 30], [72, 31]], 1.5);
    b.rim(TILE.TREE, def.gates, 2);
    b.road([[36, 45], [36, 36], [32, 29], [34, 22], [39, 15], [45, 8], [45, 0]], { r: 1.3 });
    b.fill(33, 22, 34, 24, TILE.PIER);
    b.props([[35, 22], [32, 24]], TILE.WATER);
    b.road([[33, 28], [26, 27], [19, 28]], { wear: 0.12 });
    b.road([[38, 16], [48, 18], [58, 19]], { wear: 0.12 });
    b.road([[36, 38], [28, 38], [21, 36]], { wear: 0.12 });
    b.road([[36, 40], [46, 41], [50, 39]], { wear: 0.2 });

    // The town wall from outside.
    b.fill(1, 46, 70, 46, TILE.TREE);
    b.fill(1, 44, 70, 44, TILE.GRASS);
    b.fill(6, 45, 66, 45, TILE.RAMPART);
    b.props([[6, 45], [18, 45], [28, 45], [44, 45], [55, 45], [66, 45]], TILE.WATCHTOWER);
    b.set(34, 45, TILE.GATEHOUSE);
    b.set(38, 45, TILE.BLOCKED);
    for (let y = 43; y <= 47; y++) for (let x = 35; x <= 37; x++) b.put(x, y, TILE.COBBLE);
    b.props([[33, 43], [39, 43]], TILE.LAMP_POST);

    const field = (x0, y0, x1, y1, gaps) => {
      b.fence(x0, y0, x1, y1, gaps);
      b.fill(x0 + 1, y0 + 1, x1 - 1, y1 - 1, TILE.WHEAT);
    };
    field(5, 31, 20, 40, [[20, 35], [20, 36], [20, 37]]);
    b.fill(6, 36, 19, 36, TILE.PATH);
    b.props([[12, 34]], TILE.SCARECROW);
    field(50, 34, 66, 42, [[50, 38], [50, 39]]);
    b.fill(51, 38, 65, 38, TILE.PATH);
    b.props([[59, 36]], TILE.SCARECROW);
    b.props([[22, 33], [23, 33], [22, 34], [48, 36], [48, 37]], TILE.HAY);

    // Hill Farm.
    b.glade(20, 26, 5, TILE.GRASS, (t) => t === TILE.WATER || t === TILE.PIER);
    b.house(17, 22, 5, 4, 2);
    b.house(11, 24, 4, 3, 1);
    b.big(22, 28, TILE.CART, { left: 0, right: 1 });
    b.props([[16, 27], [15, 27]], TILE.HAY);
    b.props([[23, 26]], TILE.BARRELS);

    // The apple rows.
    b.fill(6, 4, 18, 13, TILE.GRASS);
    b.fence(5, 3, 19, 14, [[19, 8], [19, 9], [19, 10]]);
    for (let y = 5; y <= 13; y += 2) for (let x = 7; x <= 17; x += 2) b.set(x, y, TILE.FRUIT_TREE);
    b.road([[20, 9], [30, 12], [40, 14]], { wear: 0.25 });

    // The mill on its rise.
    b.glade(59, 16, 5.5, TILE.GRASS);
    b.big(58, 16, TILE.WINDMILL, { left: 1, up: 2 });
    b.house(62, 14, 4, 4, 1);
    b.props([[55, 18], [55, 17]], TILE.HAY);
    b.props([[61, 18]], TILE.CRATES);
    b.fill(57, 17, 61, 19, TILE.PATH);

    b.props([[42, 13], [40, 4]], TILE.SIGNPOST);
  },
});

// --- the Outer Forest ------------------------------------------------------

const PLAYER_START = { x: 14, y: 38 };
const HOME_EXTERIOR = { x0: 16, y0: 32, x1: 20, y1: 35, doorX: 18, doorY: 35 };

registerRegion("outer_forest", {
  cols: 88,
  rows: 64,
  seed: 20240613,
  theme: () => "glade",
  filler: { glade: TILE.TREE },
  // Gentle where travellers wake and along the way to town; wilder north and east.
  depth: (x, y) => Math.max(0, Math.min(1, (44 - y) / 48 + Math.max(0, x - 40) / 110)),
  start: PLAYER_START,
  gates: [
    { x: 44, y: 63, w: 3, to: "north_kelowna", toX: 44, toY: 2, dir: "down", label: "North Kelowna" },
    { x: 50, y: 0, w: 3, to: "dense_forest", toX: 46, toY: 65, dir: "up", label: "Dense Forest" },
  ],
  folk: { fox_spirit: [15, 38] },
  landmarks: [
    { id: "cabin", x: 18, y: 34, go: { x: 18, y: 36 }, label: "Your Cabin", kind: "home", calm: 9 },
    { id: "pond", x: 9, y: 45, go: { x: 12, y: 44 }, label: "Quiet Pond", kind: "lake" },
    { id: "lake", x: 70, y: 48, go: { x: 63, y: 46 }, label: "Heron Lake", kind: "lake" },
    { id: "camp", x: 72, y: 16, go: { x: 70, y: 19 }, label: "Goblin Camp", kind: "camp" },
    { id: "circle", x: 22, y: 14, go: { x: 22, y: 17 }, label: "Stone Circle", kind: "ruin" },
    { id: "oldoak", x: 46, y: 34, go: { x: 46, y: 36 }, label: "The Old Oak", kind: "tree" },
    { id: "logging", x: 26, y: 55, go: { x: 28, y: 55 }, label: "Logger's Rest", kind: "camp" },
  ],
  pickups: [
    { id: "pickup_potion1", x: 12, y: 34, item: "potion" },
    { id: "pickup_potion2", x: 23, y: 41, item: "hi_potion" },
    { id: "pickup_stick1", x: 22, y: 34, item: "stick" },
    { id: "pickup_stick3", x: 36, y: 44, item: "stick" },
    { id: "pickup_stick4", x: 52, y: 26, item: "stick" },
    { id: "pickup_flint2", x: 48, y: 50, item: "flint" },
    { id: "pickup_gold2", x: 73, y: 14, item: "gold", qty: 40 },
    { id: "pickup_ether1", x: 22, y: 14, item: "ether" },
  ],
  spawns: {
    glade: {
      cap: 20,
      day: [
        { id: "slime", weight: 6, size: [1, 3] },
        { id: "goblin", weight: 4, size: [1, 2], minDepth: 0.12 },
        { id: "goblin", weight: 2, size: [2, 2], with: "goblin_archer", minDepth: 0.5 },
        { id: "boar", weight: 2, size: [1, 1], minDepth: 0.3 },
        { id: "wolf", weight: 2, size: [1, 2], minDepth: 0.6 },
      ],
      night: [{ id: "wolf", weight: 4, size: [1, 2], minDepth: 0.3 }],
      nightOnly: [],
    },
  },
  animals: { rabbit: 7, deer: 5 },
  build(b, def) {
    scatterWild(b, def);
    b.lake(9, 45, 2.6, 2);
    b.lake(70, 48, 7, 5);
    b.lake(66, 53, 4, 3);
    b.rim(TILE.TREE, def.gates, 2);

    b.road([[45, 63], [45, 54], [42, 45], [46, 37], [54, 29], [55, 18], [50, 9], [51, 0]], { r: 1.3 });
    b.road([[18, 37], [25, 40], [34, 41], [43, 45]], { r: 0.9 });
    b.road([[53, 28], [62, 24], [70, 19]], { wear: 0.15 });
    b.road([[46, 36], [36, 28], [27, 20], [22, 17]], { wear: 0.25 });
    b.road([[44, 50], [54, 48], [62, 46]], { wear: 0.2 });
    b.road([[44, 54], [36, 55], [28, 55]], { wear: 0.2 });
    b.road([[14, 39], [12, 43]], { wear: 0.3 });

    // The clearing you woke in, and the cabin at its edge.
    b.glade(16, 37, 6.4, TILE.GRASS, (t) => t === TILE.PATH || t === TILE.WATER);
    b.house(HOME_EXTERIOR.x0, HOME_EXTERIOR.y0, 5, 4, 2);
    b.set(HOME_EXTERIOR.doorX, HOME_EXTERIOR.doorY, TILE.DOOR);
    b.fill(18, 36, 18, 38, TILE.PATH);
    b.props([[15, 34], [21, 36], [12, 36], [13, 40], [20, 40], [11, 38]], TILE.FLOWER);
    b.props([[22, 38]], TILE.SIGNPOST);

    // A ring of standing stones round a moonleaf bed.
    b.glade(22, 14, 5.2, TILE.GRASS);
    for (let i = 0; i < 10; i++) {
      if (i === 2 || i === 7) continue;
      b.set(Math.round(22 + Math.cos((i / 10) * Math.PI * 2) * 4), Math.round(14 + Math.sin((i / 10) * Math.PI * 2) * 3.6), TILE.RUIN);
    }
    b.disc(22, 14, 2.4, (x, y) => b.set(x, y, TILE.PALE_STONE));
    b.props([[21, 13], [23, 13], [22, 12]], TILE.MOONLEAF);

    // Goblins have dug in on the eastern rise.
    b.glade(72, 16, 6.2, (x, y, d) => (d < 3.3 ? TILE.PATH : TILE.GRASS));
    b.big(69, 13, TILE.TENT, { left: 1 });
    b.big(75, 13, TILE.TENT, { left: 1 });
    b.big(77, 18, TILE.TENT, { left: 1 });
    b.props([[72, 16]], TILE.BRAZIER);
    b.props([[71, 12], [67, 17]], TILE.CRATES);
    b.props([[78, 15]], TILE.BARRELS);
    b.props([[69, 20], [74, 21]], TILE.BONES);

    // One tree older than the rest, where the ways part.
    b.glade(46, 34, 3.4, TILE.GRASS, (t) => t === TILE.PATH);
    b.big(46, 34, TILE.GREAT_TREE, { left: 1, up: 1 });
    b.props([[43, 47], [54, 12]], TILE.SIGNPOST);

    // A loggers' camp, long since packed up.
    b.glade(26, 55, 4.4, TILE.GRASS, (t) => t === TILE.PATH);
    b.props([[23, 53], [25, 57], [29, 53], [22, 56], [28, 58]], TILE.STUMP);
    b.big(25, 53, TILE.CART, { left: 0, right: 1 });
  },
});

// --- the Dense Forest ------------------------------------------------------

const KING_SLIME_ARENA = { x: 14, y: 36, r: 6 };
const KELISH_GROVE = { x: 58, y: 17, r: 9 };

registerRegion("dense_forest", {
  cols: 92,
  rows: 68,
  seed: 77120,
  theme: (x, y) => {
    const wx = x + (smoothNoise(x / 6, y / 6, 11) - 0.5) * 8, wy = y + (smoothNoise(x / 6, y / 6, 12) - 0.5) * 8;
    return wx < 30 && wy > 22 && wy < 53 ? "mire" : "thornwild";
  },
  filler: { thornwild: TILE.THICKET, mire: TILE.DEAD_TREE },
  depth: (x, y) => (x < 32 && y > 20 && y < 54 ? 0.3 : (67 - y) / 60),
  start: { x: 47, y: 64 },
  gates: [
    { x: 46, y: 67, w: 3, to: "outer_forest", toX: 50, toY: 2, dir: "down", label: "Outer Forest" },
    { x: 58, y: 0, w: 3, to: "chaos_forest", toX: 48, toY: 73, dir: "up", label: "Chaos Forest" },
  ],
  landmarks: [
    { id: "grove", x: 58, y: 17, go: { x: 57, y: 27 }, label: "Kelish's Grove", kind: "kelish" },
    { id: "wallow", x: 14, y: 36, go: { x: 23, y: 37 }, label: "Slime Wallow", kind: "slime" },
    { id: "mire", x: 21, y: 47, go: { x: 25, y: 44 }, label: "Murkmire", kind: "swamp" },
    { id: "warcamp", x: 78, y: 26, go: { x: 74, y: 29 }, label: "Thornback War Camp", kind: "camp" },
    { id: "webs", x: 80, y: 48, go: { x: 74, y: 48 }, label: "Silken Hollow", kind: "web" },
    { id: "tarn", x: 70, y: 60, go: { x: 63, y: 60 }, label: "Black Tarn", kind: "lake" },
    { id: "cottage", x: 30, y: 12, go: { x: 32, y: 15 }, label: "Fallen Cottage", kind: "ruin" },
  ],
  pickups: [
    { id: "pickup_stick5", x: 40, y: 58, item: "stick" },
    { id: "pickup_hi_potion2", x: 30, y: 12, item: "hi_potion" },
    { id: "pickup_ether2", x: 80, y: 25, item: "ether", qty: 2 },
  ],
  lairs: [{ boss: "king_slime", ...KING_SLIME_ARENA }, { boss: "kelish", ...KELISH_GROVE }],
  spawns: {
    thornwild: {
      cap: 26,
      day: [
        { id: "wolf", weight: 4, size: [2, 3] },
        { id: "boar", weight: 3, size: [1, 1] },
        { id: "goblin", weight: 3, size: [1, 2], with: "goblin_archer" },
        { id: "spider", weight: 3, size: [1, 2] },
        { id: "treant", weight: 2, size: [1, 1], minDepth: 0.2 },
      ],
      night: [{ id: "wisp", weight: 3, size: [1, 2] }, { id: "wolf", weight: 2, size: [2, 3] }],
      nightOnly: ["wisp"],
    },
    mire: {
      cap: 11,
      day: [
        { id: "slime", weight: 4, size: [2, 3] },
        { id: "spider", weight: 4, size: [1, 2] },
        { id: "goblin", weight: 2, size: [2, 2] },
      ],
      night: [{ id: "wisp", weight: 6, size: [1, 2] }],
      nightOnly: ["wisp"],
    },
  },
  animals: { deer: 4, rabbit: 2 },
  build(b, def) {
    const { rng } = b;
    scatterWild(b, def, { thornwild: 0.475 });
    b.lake(70, 60, 5.4, 3.6);
    b.rim(TILE.TREE, def.gates, 2);

    b.road([[47, 67], [46, 58], [52, 49], [46, 40], [50, 32], [57, 27], [58, 18], [59, 8], [59, 0]], { r: 1.2 });
    b.road([[46, 41], [36, 40], [28, 38], [21, 37]], { wear: 0.2 });
    b.road([[51, 32], [62, 32], [72, 28]], { wear: 0.2 });
    b.road([[52, 48], [62, 50], [74, 48]], { wear: 0.3 });
    b.road([[48, 34], [40, 24], [34, 17]], { wear: 0.3 });
    b.road([[47, 60], [56, 61], [63, 60]], { wear: 0.3 });
    b.road([[60, 10], [72, 10], [79, 18], [78, 24]], { wear: 0.4 });

    // The King Slime's wallow: open mud inside a broken ring of water.
    const wallow = KING_SLIME_ARENA;
    b.disc(wallow.x, wallow.y, wallow.r + 1.6, (x, y, d) => {
      // Mostly firm underfoot: nobody outruns that jump through mud.
      const muddy = d > 5.2 || smoothNoise(x / 2, y / 2, 91) > 0.62;
      if (d <= wallow.r) b.set(x, y, d > 4.6 && rng() < 0.25 ? TILE.REEDS : muddy ? TILE.MUD : TILE.GRASS);
      else if (!(x > wallow.x && y >= 35 && y <= 38)) b.set(x, y, rng() < 0.75 ? TILE.WATER : TILE.DEAD_TREE);
    });

    // Kelish's Grove: bare ground ringed by trees that have stopped growing.
    const grove = KELISH_GROVE;
    b.disc(grove.x, grove.y, grove.r + 2.4, (x, y, d) => {
      if (d <= grove.r) b.set(x, y, d > grove.r - 1.4 && rng() < 0.4 ? TILE.GLOWCAP : d < 4.5 && rng() < 0.1 ? TILE.BONES : TILE.GRASS);
      else if (b.at(x, y) !== TILE.PATH && Math.abs(x - 58) > 2) b.set(x, y, rng() < 0.6 ? TILE.THICKET : TILE.GLOWCAP);
    });
    for (let i = 0; i < 10; i++) {
      const a = ((i + 0.5) / 10) * Math.PI * 2;
      const x = Math.round(grove.x + Math.cos(a) * (grove.r + 1.5)), y = Math.round(grove.y + Math.sin(a) * (grove.r + 1.2));
      if (Math.abs(x - 58) > 3 && y > 3) b.big(x, y, TILE.GREAT_TREE, { left: 1, up: 1 });
    }
    b.props([[52, 12], [64, 12], [52, 22], [64, 22], [54, 25], [62, 25]], TILE.IDOL);

    // The goblins' war camp.
    b.glade(78, 26, 6, (x, y, d) => (d < 2.6 ? TILE.PATH : TILE.GRASS));
    for (const [x, y] of [[75, 22], [81, 22], [84, 26], [80, 30]]) b.big(x, y, TILE.TENT, { left: 1 });
    b.props([[78, 26]], TILE.BRAZIER);
    b.props([[78, 21], [84, 28]], TILE.CRATES);
    b.props([[73, 25]], TILE.BARRELS);
    b.props([[76, 29], [82, 25]], TILE.BONES);

    // Everything here hangs with silk.
    b.glade(80, 48, 5.4, (x, y, d) => (rng() < 0.42 - d * 0.03 ? TILE.WEB : TILE.GRASS));
    b.props([[78, 46], [83, 50], [81, 45]], TILE.DEAD_TREE);
    b.props([[79, 50], [82, 47]], TILE.BONES);

    b.glade(30, 13, 4, TILE.GRASS);
    b.ruin(27, 9, 7, 6, { gone: 0.38 });
    b.props([[25, 14], [35, 12]], TILE.STUMP);
    b.set(35, 15, TILE.WELL);

    for (const [x, y] of wildSpots(b, 16, 2, (sx, sy) => def.theme(sx, sy) === "thornwild")) b.big(x, y, TILE.GREAT_TREE, { left: 1, up: 1 });
    b.props([[45, 62], [48, 43], [54, 30]], TILE.SIGNPOST);
  },
});

// --- the Chaos Forest ------------------------------------------------------

const SHRINE_ARENA = { x0: 42, y0: 1, x1: 59, y1: 12 };
const SHRINE_SPOT = { x: 50, y: 2 };
const GUARDIAN_POST = { x: 50, y: 7 }; // the middle of the court, not the narrow strip behind the arch
const CRYPT_ENTRANCE = { x: 76, y: 55 };

registerRegion("chaos_forest", {
  cols: 100,
  rows: 76,
  seed: 90210,
  theme: (x, y) => {
    const wx = x + (smoothNoise(x / 6, y / 6, 13) - 0.5) * 8, wy = y + (smoothNoise(x / 6, y / 6, 14) - 0.5) * 6;
    return wy < 15 && wx > 34 && wx < 68 ? "shrine_reach" : "jungle";
  },
  filler: { jungle: TILE.TREE, shrine_reach: TILE.ROCK },
  depth: (x, y) => (75 - y) / 72,
  start: { x: 49, y: 72 },
  gates: [{ x: 48, y: 75, w: 3, to: "dense_forest", toX: 58, toY: 2, dir: "down", label: "Dense Forest" }],
  landmarks: [
    { id: "shrine", x: 50, y: 4, go: { x: 50, y: 14 }, label: "Ancient Shrine", kind: "shrine" },
    { id: "crypt", x: 76, y: 54, go: { x: 76, y: 57 }, label: "The Hollow Crypt", kind: "crypt" },
    { id: "temple", x: 22, y: 24, go: { x: 23, y: 31 }, label: "Sunken Temple", kind: "temple" },
    { id: "den", x: 82, y: 17, go: { x: 77, y: 19 }, label: "Bear Den", kind: "bear" },
    { id: "goring", x: 66, y: 32, label: "Goring Grounds", kind: "horns" },
    { id: "brood", x: 20, y: 60, go: { x: 27, y: 60 }, label: "Broodmother's Hollow", kind: "web" },
    { id: "falls", x: 88, y: 66, go: { x: 83, y: 64 }, label: "Lost Lagoon", kind: "lake" },
    { id: "river", x: 30, y: 47, go: { x: 41, y: 45 }, label: "Serpent River", kind: "river" },
  ],
  pickups: [
    { id: "pickup_sword", x: 24, y: 22, item: "class_weapon_upgrade" },
    { id: "pickup_locket", x: 48, y: 3, item: "old_locket" },
    { id: "pickup_gold3", x: 90, y: 60, item: "gold", qty: 90 },
    { id: "pickup_hi_potion3", x: 84, y: 14, item: "hi_potion", qty: 2 },
  ],
  spawns: {
    jungle: {
      cap: 32,
      day: [
        { id: "bear", weight: 4, size: [1, 1] },
        { id: "horned_beast", weight: 4, size: [1, 2] },
        { id: "giant_spider", weight: 3, size: [1, 1], with: "spider" },
        { id: "panther", weight: 3, size: [1, 2] },
        { id: "great_ape", weight: 2, size: [1, 1] },
        { id: "spider", weight: 2, size: [2, 3] },
        { id: "boar", weight: 1, size: [2, 3] },
        { id: "treant", weight: 1, size: [1, 1] },
      ],
      night: [{ id: "wisp", weight: 2, size: [1, 2] }, { id: "panther", weight: 3, size: [2, 2] }, { id: "skeleton", weight: 2, size: [1, 2], with: "skeleton_mage" }],
      nightOnly: ["wisp", "skeleton", "skeleton_mage"],
    },
    shrine_reach: {
      cap: 6,
      day: [
        { id: "treant", weight: 3, size: [1, 1] },
        { id: "horned_beast", weight: 2, size: [1, 1] },
        { id: "wolf", weight: 2, size: [2, 3] },
      ],
      night: [{ id: "skeleton", weight: 5, size: [1, 2], with: "skeleton_mage" }, { id: "wisp", weight: 3, size: [1, 2] }],
      nightOnly: ["skeleton", "skeleton_mage", "wisp"],
    },
  },
  animals: { deer: 3 },
  build(b, def) {
    const { rng } = b;
    scatterWild(b, def, { jungle: 0.465 });
    b.river([[-1, 50], [14, 45], [28, 47], [42, 45], [56, 47], [70, 41], [84, 43], [100, 38]], 1.7);
    b.lake(88, 66, 6.5, 4.5);
    b.rim(TILE.TREE, def.gates, 2);

    b.road([[49, 75], [49, 66], [42, 57], [44, 46], [54, 37], [47, 28], [51, 20], [50, 12]], { r: 1.2 });
    // The rope bridge, straightened where the road slants over the river.
    for (let y = 43; y <= 47; y++) b.fill(42, y, 48, y, y < 44 || y > 46 ? TILE.PATH : TILE.WATER);
    b.fill(44, 44, 45, 46, TILE.PIER);
    b.road([[43, 56], [56, 60], [68, 59], [76, 58]], { wear: 0.2 });
    b.road([[48, 29], [38, 31], [23, 32]], { wear: 0.25 });
    b.road([[54, 36], [66, 32], [74, 24], [80, 19]], { wear: 0.25 });
    b.road([[42, 58], [34, 61], [25, 60]], { wear: 0.35 });
    b.road([[74, 59], [80, 63], [81, 64]], { wear: 0.35 });
    b.fill(82, 64, 86, 64, TILE.PIER);
    b.set(85, 66, TILE.ROWBOAT);

    // Shrine court: open ground with a pillar at each station.
    const court = SHRINE_ARENA;
    for (let y = court.y0; y <= court.y1; y++) {
      for (let x = court.x0; x <= court.x1; x++) b.set(x, y, smoothNoise(x / 3, y / 3, 63) > 0.4 ? TILE.PALE_STONE : TILE.GRASS);
    }
    b.props([[43, 5], [43, 9], [47, 11], [54, 11], [58, 9], [58, 5]], TILE.RUIN);
    b.fill(48, 1, 52, 4, TILE.GRASS);
    b.fill(50, 3, 50, 12, TILE.PATH);
    b.set(SHRINE_SPOT.x, SHRINE_SPOT.y, TILE.SHRINE);

    // The crypt's graveyard and its mausoleum.
    const { x: ex, y: ey } = CRYPT_ENTRANCE;
    b.disc(ex, ey + 1, 6.2, (x, y) => { if (b.at(x, y) !== TILE.PATH) b.set(x, y, rng() < 0.2 ? TILE.PALE_STONE : TILE.GRASS); });
    b.props([[-4, 1], [-3, 3], [-4, 5], [3, 1], [4, 3], [3, 5], [-2, 5], [2, 6], [5, 1], [-5, 3]].map(([dx, dy]) => [ex + dx, ey + dy]), TILE.GRAVE);
    b.fill(ex - 2, ey - 3, ex + 2, ey, TILE.CRYPT_WALL);
    b.set(ex, ey, TILE.CRYPT_STAIRS);
    b.props([[ex - 2, ey + 1], [ex + 2, ey + 1]], TILE.BRAZIER);

    // A temple the jungle has been pulling down for an age.
    b.glade(22, 24, 9, TILE.GRASS, (t) => t === TILE.PATH);
    b.ruin(15, 17, 16, 12, { gone: 0.4 });
    b.ruin(20, 19, 7, 6, { gone: 0.25 });
    b.props([[21, 29], [25, 29], [17, 20], [28, 20], [17, 26], [28, 26]], TILE.IDOL);
    b.props([[19, 27], [26, 27], [16, 23]], TILE.GIANT_FLOWER);

    // Bears: scratched rock and what is left of dinner.
    b.glade(82, 17, 6, (x, y, d) => (d < 3 && rng() < 0.16 ? TILE.BONES : TILE.GRASS));
    b.props([[79, 12], [80, 11], [82, 11], [84, 11], [85, 12], [87, 14], [87, 17], [86, 20], [78, 13]], TILE.ROCK);
    b.big(82, 13, TILE.GREAT_TREE, { left: 1, up: 1 });

    // Open ground, trampled flat by horns and hooves.
    b.glade(66, 31, 6.5, (x, y) => (smoothNoise(x / 3, y / 3, 57) > 0.5 ? TILE.TALLGRASS : rng() < 0.08 ? TILE.BONES : TILE.GRASS), (t) => t === TILE.PATH);

    b.glade(20, 60, 6.4, (x, y, d) => (rng() < 0.5 - d * 0.04 ? TILE.WEB : TILE.GRASS));
    b.props([[17, 57], [23, 63], [22, 56], [16, 62]], TILE.DEAD_TREE);
    b.props([[19, 63], [21, 58], [24, 60]], TILE.BONES);

    for (const [x, y] of wildSpots(b, 18, 2, (sx, sy) => def.theme(sx, sy) === "jungle")) b.big(x, y, TILE.GREAT_TREE, { left: 1, up: 1 });
    b.props([[47, 69], [47, 42], [52, 34]], TILE.SIGNPOST);
  },
});

// --- the cabin -------------------------------------------------------------

registerLocation("home", {
  name: "Your Cabin",
  buildMap: buildHomeMap,
  populate: () => ({ placedObjects: HOME_FURNITURE.map((f) => ({ ...f, fixed: true })) }),
  portals: [
    { x: HOME_DOOR.x, y: HOME_DOOR.y, to: "outer_forest", toX: HOME_EXTERIOR.doorX, toY: HOME_EXTERIOR.doorY + 1, toDir: "down", label: "Exit" },
  ],
  lit: true,
});

LOCATIONS.outer_forest.portals.push({
  x: HOME_EXTERIOR.doorX, y: HOME_EXTERIOR.doorY, to: "home", toX: HOME_SPAWN_INTERIOR.x, toY: HOME_SPAWN_INTERIOR.y, toDir: HOME_SPAWN_INTERIOR.dir, label: "Your Cabin",
});
