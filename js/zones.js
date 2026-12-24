// ---------------------------------------------------------------------------
// Zones and the overworld map. Danger rises along the path from the landing
// spot to the shrine; species and levels come from the zone a monster spawns
// in, never from the player's level.
// ---------------------------------------------------------------------------

const ZONES = {
  glade: { id: "glade", name: "Mossy Glade", minLevel: 1, maxLevel: 3, color: "#7fbf6a" },
  mire: { id: "mire", name: "Murkmire", minLevel: 3, maxLevel: 6, color: "#a3a35a" },
  thornwild: { id: "thornwild", name: "The Thornwild", minLevel: 5, maxLevel: 9, color: "#4f9a78" },
  shrine_reach: { id: "shrine_reach", name: "Shrine Reach", minLevel: 8, maxLevel: 12, color: "#b9c6ea" },
  crypt: { id: "crypt", name: "The Hollow Crypt", minLevel: 6, maxLevel: 10, color: "#9a86c8" },
};

const KING_SLIME_ARENA = { x: 9, y: 8, r: 6 }; // tiles
const SHRINE_ARENA = { x0: 52, y0: 1, x1: 69, y1: 12 };
const CRYPT_ENTRANCE = { x: 58, y: 38 };

// Side trails off PATH_WAYPOINTS, as polylines of tiles.
const TRAILS = [
  [[14, 20], [14, 13], [10, 13], [10, 9]], // to the King Slime's wallow
  [[30, 20], [46, 20], [46, 41], [58, 41], [58, 39]], // through the Thornwild to the crypt
  [[25, 34], [36, 34], [36, 41], [46, 41]], // hamlet to the Thornwild
  [[2, 45], [27, 45], [27, 34]], // the lane behind the hamlet
  [[20, 45], [20, 54], [27, 54]], // down to the lake
  [[61, 12], [61, 14], [74, 14], [74, 27], [60, 27], [46, 27]], // Shrine Reach ruins, back round to the Thornwild
  [[58, 41], [70, 41], [70, 47], [80, 47]], // the far south-east
];

// Village houses: roof on top, front door in the bottom row.
const HAMLET_HOUSES = [
  { x0: 19, y0: 27, x1: 22, y1: 30, doorX: 20 }, // Elder
  { x0: 24, y0: 27, x1: 27, y1: 30, doorX: 25 }, // Smith
  { x0: 29, y0: 30, x1: 32, y1: 33, doorX: 30 },
  { x0: 15, y0: 40, x1: 18, y1: 43, doorX: 16 }, // Hunter
  { x0: 22, y0: 40, x1: 25, y1: 43, doorX: 23 }, // Alchemist
];

// --- zone lookup -----------------------------------------------------------

// Smooth 0..1 value noise over the tile grid.
function smoothNoise(x, y, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = pixelHash(x0, y0, seed), b = pixelHash(x0 + 1, y0, seed);
  const c = pixelHash(x0, y0 + 1, seed), d = pixelHash(x0 + 1, y0 + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function computeZoneId(x, y) {
  if (x >= 13 && x <= 33 && y >= 26 && y <= 46) return "glade"; // the hamlet never falls into a neighbour's wobble
  const wx = x + (smoothNoise(x / 6, y / 6, 11) - 0.5) * 7;
  const wy = y + (smoothNoise(x / 6, y / 6, 12) - 0.5) * 7;
  if ((wy < 13.5 && wx > 47) || (wx > 66 && wy < 31)) return "shrine_reach";
  if (wx < 29 && wy < 27) return "mire";
  if (wx < 36 && wy >= 27) return "glade";
  return "thornwild";
}

let zoneGridCache = null;

function overworldZoneGrid() {
  if (!zoneGridCache) {
    zoneGridCache = [];
    for (let y = 0; y < MAP_ROWS; y++) {
      const row = [];
      for (let x = 0; x < MAP_COLS; x++) row.push(computeZoneId(x, y));
      zoneGridCache.push(row);
    }
  }
  return zoneGridCache;
}

function zoneAt(state, x, y) {
  if (state.location === "crypt") return ZONES.crypt;
  if (state.location !== "overworld") return ZONES.glade;
  const grid = overworldZoneGrid();
  const row = grid[Math.max(0, Math.min(MAP_ROWS - 1, y))];
  return ZONES[row[Math.max(0, Math.min(MAP_COLS - 1, x))]];
}

// How far into its zone a tile lies, 0 at the edge the path enters by.
const ZONE_DEPTH = {
  glade: (x, y) => Math.hypot(x - PLAYER_START.x, y - PLAYER_START.y) / 34,
  mire: (x, y) => (27 - y) / 21,
  thornwild: (x, y) => Math.hypot(x - 30, y - 20) / 40,
  shrine_reach: (x, y) => Math.hypot(x - 48, y - 8) / 34,
};

function zoneLevelAt(state, x, y) {
  const zone = zoneAt(state, x, y);
  const depth = ZONE_DEPTH[zone.id] ? ZONE_DEPTH[zone.id](x, y) : 0.4;
  const raw = zone.minLevel + (zone.maxLevel - zone.minLevel) * depth + (Math.random() - 0.5) * 1.2;
  return Math.max(zone.minLevel, Math.min(zone.maxLevel, Math.round(raw)));
}

function isInHamlet(x, y, margin = 0) {
  return x >= HAMLET.x0 - margin && x <= HAMLET.x1 + margin && y >= HAMLET.y0 - margin && y <= HAMLET.y1 + margin;
}

const ZONE_SETTLE_MS = 700; // a border must be crossed for this long before it counts

registerUpdater((state) => {
  if (state.location === "home") return;
  const zone = zoneAt(state, state.player.tileX, state.player.tileY);
  if (zone.id === state.zoneId) {
    state.zonePending = null;
    return;
  }
  const now = gameNow();
  if (!state.zonePending || state.zonePending.id !== zone.id) state.zonePending = { id: zone.id, since: now };
  if (state.zoneId && now - state.zonePending.since < ZONE_SETTLE_MS) return;
  state.zoneId = zone.id;
  state.zonePending = null;
  const seen = (state.flags.visitedZones = state.flags.visitedZones || {});
  const first = !seen[zone.id];
  seen[zone.id] = true;
  logEvent(state, `Entered ${zone.name} (Lv. ${zone.minLevel}-${zone.maxLevel}).`, "info");
  GameEvents.emit("zoneEntered", state, { zone, first });
});

// --- overworld generation --------------------------------------------------

let overworldCache = null;

// Saving compares the live map against a fresh one, so the generated map is
// kept and copied rather than rebuilt.
function pristineOverworld() {
  if (!overworldCache) overworldCache = generateOverworld();
  return overworldCache;
}

function buildMap() {
  return pristineOverworld().map((row) => row.slice());
}

function thornwildWalls(rng, zones) {
  let solid = zones.map((row) => row.map((z) => z === "thornwild" && rng() < 0.485));
  for (let pass = 0; pass < 4; pass++) {
    solid = solid.map((row, y) => row.map((_, x) => {
      if (zones[y][x] !== "thornwild") return false;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) if (solid[y + dy] && solid[y + dy][x + dx]) n += 1;
      }
      return n >= 5;
    }));
  }
  return solid;
}

const ZONE_TERRAIN = {
  glade(x, y, rng) {
    const roll = rng();
    if (smoothNoise(x / 4, y / 4, 31) > 0.8) return roll < 0.55 ? TILE.TREE : TILE.GRASS;
    if (roll < 0.035) return TILE.TREE;
    if (roll < 0.045) return TILE.ROCK;
    if (roll < 0.06) return TILE.BUSH;
    if (roll < 0.075) return TILE.HERB;
    if (roll < 0.12) return TILE.FLOWER;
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
  thornwild(x, y, rng, walls) {
    const roll = rng();
    if (walls[y][x]) return smoothNoise(x / 5, y / 5, 51) > 0.48 ? TILE.THICKET : TILE.TREE;
    if (roll < 0.03) return TILE.TREE;
    if (roll < 0.042) return TILE.ROCK;
    if (roll < 0.06) return TILE.BUSH;
    if (roll < 0.072) return TILE.HERB;
    if (roll < 0.09) return TILE.GLOWCAP;
    return smoothNoise(x / 4, y / 4, 52) > 0.52 ? TILE.TALLGRASS : TILE.GRASS;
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

const FILLER_TILE = { glade: TILE.TREE, mire: TILE.DEAD_TREE, thornwild: TILE.THICKET, shrine_reach: TILE.ROCK };

function generateOverworld() {
  const rng = mulberry32(MAP_SEED);
  const zones = overworldZoneGrid();
  const walls = thornwildWalls(rng, zones);
  const grid = zones.map((row, y) => row.map((z, x) => (isBorderTile(x, y) ? TILE.TREE : ZONE_TERRAIN[z](x, y, rng, walls))));

  const set = (x, y, tile) => { if (grid[y] && grid[y][x] !== undefined && !isBorderTile(x, y)) grid[y][x] = tile; };
  const fill = (x0, y0, x1, y1, tile) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, tile); };
  const disc = (cx, cy, r, fn) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r) fn(x, y, d);
      }
    }
  };
  // Waters worth walking to: a drinking pond by the landing spot, a lake south
  // of the hamlet, and one deep in the Thornwild.
  const lake = (cx, cy, r) => disc(cx, cy, r + 1.6, (x, y, d) => {
    const edge = r + (smoothNoise(x / 2, y / 2, 71) - 0.5) * 2;
    if (d <= edge) set(x, y, TILE.WATER);
    else if (d <= edge + 1.3) set(x, y, rng() < 0.45 ? TILE.SAND : TILE.GRASS);
  });
  lake(6, 38, 1.8);
  lake(14, 53, 3.8);
  lake(66, 52, 4);

  // Ruined halls in the Reach: broken outlines around pale floors.
  for (const [x0, y0, w, h] of [[72, 4, 9, 7], [78, 17, 8, 7], [68, 18, 5, 7], [64, 21, 3, 4]]) {
    fill(x0, y0, x0 + w - 1, y0 + h - 1, TILE.PALE_STONE);
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const edge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
        const door = x === x0 + (w >> 1) && y === y0 + h - 1;
        if (edge && !door && rng() < 0.68) set(x, y, TILE.RUIN);
      }
    }
  }

  // Trails first, so the main road draws over them where they meet.
  const carve = (points, tile, wear) => {
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, ay] = points[i], [bx, by] = points[i + 1];
      const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
      for (let s = 0; s <= steps; s++) {
        const x = ax + Math.round(((bx - ax) * s) / steps), y = ay + Math.round(((by - ay) * s) / steps);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const t = grid[y + dy] && grid[y + dy][x + dx];
            if (SOLID_TILES.has(t) && (t !== TILE.WATER || dx === 0 || dy === 0) && rng() < 0.85) set(x + dx, y + dy, TILE.GRASS);
          }
        }
        set(x, y, rng() < wear ? TILE.GRASS : tile);
      }
    }
  };
  for (const trail of TRAILS) carve(trail, TILE.PATH, 0.18);
  carve(PATH_WAYPOINTS, TILE.PATH, 0);

  // The King Slime's wallow: open mud inside a broken ring of water.
  disc(KING_SLIME_ARENA.x, KING_SLIME_ARENA.y, KING_SLIME_ARENA.r + 1.4, (x, y, d) => {
    // Mostly firm underfoot: nobody outruns that jump through mud.
    const muddy = d > 5.2 || smoothNoise(x / 2, y / 2, 91) > 0.62;
    if (d <= KING_SLIME_ARENA.r) set(x, y, d > 4.6 && rng() < 0.25 ? TILE.REEDS : muddy ? TILE.MUD : TILE.GRASS);
    else if (!(x >= 9 && x <= 11 && y > KING_SLIME_ARENA.y)) set(x, y, rng() < 0.75 ? TILE.WATER : TILE.DEAD_TREE);
  });
  for (let y = 9; y <= 13; y++) set(10, y, TILE.PATH);
  fill(11, 13, 14, 13, TILE.PATH);

  // Shrine court: open ground with a pillar at each station.
  const court = SHRINE_ARENA;
  for (let y = court.y0; y <= court.y1; y++) {
    for (let x = court.x0; x <= court.x1; x++) {
      if (grid[y][x] !== TILE.PATH) set(x, y, smoothNoise(x / 3, y / 3, 63) > 0.4 ? TILE.PALE_STONE : TILE.GRASS);
    }
  }
  for (const [x, y] of [[53, 5], [53, 9], [57, 11], [64, 11], [68, 9], [68, 5]]) set(x, y, TILE.RUIN);
  fill(58, 1, 62, 4, TILE.GRASS);
  for (let x = 48; x <= 60; x++) grid[3][x] = TILE.PATH;
  grid[2][60] = TILE.SHRINE;

  // The crypt's graveyard and its mausoleum.
  const { x: ex, y: ey } = CRYPT_ENTRANCE;
  disc(ex, ey + 2, 5.4, (x, y) => { if (grid[y][x] !== TILE.PATH) set(x, y, rng() < 0.2 ? TILE.PALE_STONE : TILE.GRASS); });
  for (const [dx, dy] of [[-4, 1], [-3, 3], [-4, 5], [3, 1], [4, 3], [3, 5], [-2, 5], [2, 6]]) set(ex + dx, ey + dy, TILE.GRAVE);
  fill(ex - 2, ey - 3, ex + 2, ey, TILE.CRYPT_WALL);
  grid[ey][ex] = TILE.CRYPT_STAIRS;
  set(ex - 2, ey + 1, TILE.BRAZIER);
  set(ex + 2, ey + 1, TILE.BRAZIER);

  // The hamlet green and the houses round it.
  fill(13, 27, 33, 44, TILE.GRASS);
  fill(HAMLET.x0, HAMLET.y0, HAMLET.x1, HAMLET.y1, TILE.GRASS);
  fill(14, 34, 33, 34, TILE.PATH);
  fill(14, 27, 14, 34, TILE.PATH);
  fill(20, 33, 20, 35, TILE.PATH);
  fill(27, 34, 27, 45, TILE.PATH);
  for (const [x, y] of [[13, 29], [17, 28], [17, 30], [23, 28], [33, 28], [13, 38], [19, 39], [29, 37], [33, 36]]) set(x, y, TILE.FLOWER);
  for (const [x, y] of [[16, 28], [33, 43], [13, 42], [28, 28]]) set(x, y, TILE.TREE);
  for (let x = 28; x <= 33; x++) { set(x, 38, TILE.FENCE); set(x, 42, TILE.FENCE); }
  for (let y = 38; y <= 42; y++) { set(33, y, TILE.FENCE); if (y !== 40) set(28, y, TILE.FENCE); }
  for (const [x, y, t] of [[30, 39, TILE.HERB], [32, 39, TILE.HERB], [30, 41, TILE.HERB], [32, 41, TILE.BUSH], [31, 40, TILE.FLOWER]]) set(x, y, t);
  set(16, 32, TILE.WELL);
  for (const h of HAMLET_HOUSES) {
    fill(h.x0, h.y0, h.x1, h.y0 + 1, TILE.ROOF);
    fill(h.x0, h.y0 + 2, h.x1, h.y1, TILE.WALL);
    set(h.doorX, h.y1, TILE.HOUSE_DOOR);
  }

  // The player's cabin and the clearing it stands in.
  fill(1, 40, 11, 46, TILE.GRASS);
  fill(2, 45, 13, 45, TILE.PATH);
  for (let y = 34; y <= 44; y++) grid[y][2] = TILE.PATH;
  for (const [x, y] of [[4, 41], [11, 42], [5, 46], [10, 46]]) set(x, y, TILE.FLOWER);
  for (let x = HOME_EXTERIOR.x0; x <= HOME_EXTERIOR.x1; x++) {
    grid[HOME_EXTERIOR.y0][x] = TILE.ROOF;
    for (let y = HOME_EXTERIOR.y0 + 1; y <= HOME_EXTERIOR.y1; y++) grid[y][x] = TILE.WALL;
  }
  grid[HOME_EXTERIOR.doorY][HOME_EXTERIOR.doorX] = TILE.DOOR;

  // Whatever the scatter did, these must be bare ground.
  const keepClear = [[PLAYER_START.x, PLAYER_START.y], [3, 44], [HOME_EXTERIOR.doorX, HOME_EXTERIOR.doorY + 1]]
    .concat(ITEM_PICKUPS.map((p) => [p.x, p.y]), Object.values(HAMLET_SPOTS).map((s) => [s.x, s.y]));
  for (const [x, y] of keepClear) if (grid[y][x] !== TILE.PATH) grid[y][x] = TILE.GRASS;

  joinRegions(grid, zones);
  return grid;
}

// Labels every tile that can be walked to from (x, y).
function floodFrom(map, x, y) {
  const seen = map.map((row) => new Uint8Array(row.length));
  const queue = [[x, y]];
  seen[y][x] = 1;
  for (let i = 0; i < queue.length; i++) {
    const [cx, cy] = queue[i];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (!isWalkable(map, nx, ny) || seen[ny][nx]) continue;
      seen[ny][nx] = 1;
      queue.push([nx, ny]);
    }
  }
  return { seen, tiles: queue };
}

const UNCARVABLE = new Set([TILE.WALL, TILE.ROOF, TILE.CRYPT_WALL, TILE.HOUSE_DOOR, TILE.WELL]);
const MIN_POCKET = 9; // tiles; anything smaller is simply overgrown

// Opens a passage from every sealed-off pocket worth visiting to the rest of
// the world, and grows over the ones too small to matter.
function joinRegions(grid, zones) {
  let main = floodFrom(grid, PLAYER_START.x, PLAYER_START.y).seen;
  const mustReach = new Set(ITEM_PICKUPS.map((p) => `${p.x},${p.y}`));
  for (let y = 1; y < MAP_ROWS - 1; y++) {
    for (let x = 1; x < MAP_COLS - 1; x++) {
      if (main[y][x] || !isWalkable(grid, x, y)) continue;
      const pocket = floodFrom(grid, x, y).tiles;
      if (pocket.length < MIN_POCKET && !pocket.some(([px, py]) => mustReach.has(`${px},${py}`))) {
        for (const [px, py] of pocket) grid[py][px] = FILLER_TILE[zones[py][px]];
        continue;
      }
      carveToMain(grid, pocket, main);
      main = floodFrom(grid, PLAYER_START.x, PLAYER_START.y).seen;
    }
  }
}

function carveToMain(grid, pocket, main) {
  const cameFrom = new Map(pocket.map(([x, y]) => [`${x},${y}`, null]));
  const queue = pocket.slice();
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    if (main[y][x]) {
      for (let at = [x, y]; at; at = cameFrom.get(`${at[0]},${at[1]}`)) {
        if (SOLID_TILES.has(grid[at[1]][at[0]])) grid[at[1]][at[0]] = TILE.GRASS;
      }
      return;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 1 || ny < 1 || nx > MAP_COLS - 2 || ny > MAP_ROWS - 2) continue;
      if (cameFrom.has(`${nx},${ny}`) || UNCARVABLE.has(grid[ny][nx])) continue;
      cameFrom.set(`${nx},${ny}`, [x, y]);
      queue.push([nx, ny]);
    }
  }
}
