// ---------------------------------------------------------------------------
// Zones: every outdoor region is a map of its own, reached through gates at its
// edges. What each looks like is in worldmaps.js; this holds the shared rules
// (names, levels, safety, themes) and the tools the maps are drawn with.
// ---------------------------------------------------------------------------

const ZONES = {
  kelowna: { id: "kelowna", name: "Kelowna", note: "The lakeside town", color: "#f0cf7a", safe: true },
  north_kelowna: { id: "north_kelowna", name: "North Kelowna", note: "Fields beyond the gate", minLevel: 1, maxLevel: 2, color: "#d8d27a" },
  outer_forest: { id: "outer_forest", name: "Outer Forest (Kelowna)", note: "Where the woods begin", minLevel: 1, maxLevel: 4, color: "#8fcf74" },
  dense_forest: { id: "dense_forest", name: "Kelowna's Dense Forest", note: "Kelish's Forest, the townsfolk say", minLevel: 4, maxLevel: 8, color: "#5fae8a" },
  chaos_forest: { id: "chaos_forest", name: "Chaos Forest", note: "Nothing here is tame", minLevel: 8, maxLevel: 13, color: "#e0885a" },
  crypt: { id: "crypt", name: "The Hollow Crypt", note: "Something is still awake down here", minLevel: 7, maxLevel: 10, color: "#a893d8" },
};

// id -> the def passed to registerRegion:
// {
//   cols, rows, seed,
//   build(b, def): draws the map with a MapBuilder,
//   theme(x, y): id in ZONE_THEMES,
//   filler: { theme: tile } what overgrows pockets too small to matter,
//   depth(x, y): 0..1, how far up the zone's level range a spot is,
//   start: { x, y } somewhere that must be reachable from everywhere,
//   gates: [{ x, y, w, to, toX, toY, dir, label }] openings `w` tiles wide,
//   landmarks: [{ id, x, y, label, kind, r? }] named places, shown on the map,
//   npcs, pickups,
//   spawns: { theme: { cap, day, night, nightOnly } }, animals: { species: limit },
//   lairs: [{ boss, x, y, r }]
// }
const REGIONS = {};
const REGION_ORDER = ["kelowna", "north_kelowna", "outer_forest", "dense_forest", "chaos_forest"];

function isOutdoors(state) {
  return !!REGIONS[state.location];
}

function isBorderTile(map, x, y) {
  return x === 0 || y === 0 || x === map[0].length - 1 || y === map.length - 1;
}

// Smooth 0..1 value noise over the tile grid.
function smoothNoise(x, y, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = pixelHash(x0, y0, seed), b = pixelHash(x0 + 1, y0, seed);
  const c = pixelHash(x0, y0 + 1, seed), d = pixelHash(x0 + 1, y0 + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function zoneAt(state) {
  return ZONES[state.location] || null;
}

const INDOOR_THEMES = { crypt: "crypt" };
const themeGrids = {};

function themeGrid(id) {
  if (!themeGrids[id]) {
    const { rows, cols, theme } = REGIONS[id];
    themeGrids[id] = Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (__, x) => theme(x, y)));
  }
  return themeGrids[id];
}

// The kind of land underfoot: decides the greenery, the light and the birdsong.
function themeAt(location, x, y) {
  if (!REGIONS[location]) return INDOOR_THEMES[location] || "glade";
  const grid = themeGrid(location);
  const row = grid[Math.max(0, Math.min(grid.length - 1, y))];
  return row[Math.max(0, Math.min(row.length - 1, x))];
}

function playerTheme(state) {
  return themeAt(state.location, state.player.tileX, state.player.tileY);
}

function zoneLevelAt(state, x, y) {
  const zone = zoneAt(state);
  if (!zone || !zone.minLevel) return 1;
  const region = REGIONS[state.location];
  const depth = region ? region.depth(x, y) : 0.4;
  const raw = zone.minLevel + (zone.maxLevel - zone.minLevel) * depth + (Math.random() - 0.5) * 1.2;
  return Math.max(zone.minLevel, Math.min(zone.maxLevel, Math.round(raw)));
}

// Ground monsters keep off: the gates, the first clearing, anywhere folk stand about.
const GATE_CALM = 7; // tiles

function isCalmGround(location, x, y, margin = 0) {
  const region = REGIONS[location];
  if (!region) return false;
  if (ZONES[location].safe) return true;
  return region.gates.some((g) => Math.hypot(x - g.x - (g.w - 1) / 2, y - g.y) < GATE_CALM + margin)
    || region.landmarks.some((l) => l.calm && Math.hypot(x - l.x, y - l.y) < l.calm + margin);
}

// --- arriving --------------------------------------------------------------

function noteZone(state) {
  const zone = zoneAt(state);
  if (!zone || zone.id === state.zoneId) return;
  state.zoneId = zone.id;
  const seen = (state.flags.visitedZones = state.flags.visitedZones || {});
  const first = !seen[zone.id];
  seen[zone.id] = true;
  logEvent(state, `Entered ${zone.name}${zone.minLevel ? ` (Lv. ${zone.minLevel}-${zone.maxLevel})` : ""}.`, "info");
  GameEvents.emit("zoneEntered", state, { zone, first });
}

registerUpdater(noteZone);

// --- drawing maps ----------------------------------------------------------

// Points along a smooth curve through `points`, about a quarter tile apart.
function curveThrough(points) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i], p1 = points[i], p2 = points[i + 1], p3 = points[i + 2] || p2;
    const steps = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 4);
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t)));
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

class MapBuilder {
  constructor(cols, rows, seed) {
    this.cols = cols;
    this.rows = rows;
    this.rng = mulberry32(seed);
    this.grid = Array.from({ length: rows }, () => new Array(cols).fill(TILE.GRASS));
  }

  at(x, y) {
    return this.grid[y] && this.grid[y][x];
  }

  // Anywhere but the outermost ring, which only gates may break.
  set(x, y, tile) {
    if (x > 0 && y > 0 && x < this.cols - 1 && y < this.rows - 1) this.grid[y][x] = tile;
  }

  put(x, y, tile) {
    if (this.grid[y] && this.grid[y][x] !== undefined) this.grid[y][x] = tile;
  }

  each(fn) {
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) fn(x, y);
  }

  fill(x0, y0, x1, y1, tile) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, tile);
  }

  // props([[x, y], ...], tile) or props([[x, y, tile], ...])
  props(list, tile) {
    for (const [x, y, own] of list) this.set(x, y, own === undefined ? tile : own);
  }

  disc(cx, cy, r, fn) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r) fn(x, y, d);
      }
    }
  }

  // A clearing whose edge wanders.
  glade(cx, cy, r, tile, keep = () => false) {
    this.disc(cx, cy, r + 1.5, (x, y, d) => {
      if (d <= r + (smoothNoise(x / 2, y / 2, 77) - 0.5) * 2.4 && !keep(this.at(x, y))) this.set(x, y, typeof tile === "function" ? tile(x, y, d) : tile);
    });
  }

  lake(cx, cy, rx, ry = rx) {
    for (let y = Math.floor(cy - ry - 3); y <= cy + ry + 3; y++) {
      for (let x = Math.floor(cx - rx - 3); x <= cx + rx + 3; x++) {
        const d = Math.hypot((x - cx) / rx, (y - cy) / ry) * Math.min(rx, ry);
        const edge = Math.min(rx, ry) + (smoothNoise(x / 2, y / 2, 71) - 0.5) * 2;
        if (d <= edge) this.set(x, y, TILE.WATER);
        else if (d <= edge + 1.3) this.set(x, y, this.rng() < 0.45 ? TILE.SAND : TILE.GRASS);
      }
    }
  }

  brush(points, r, fn) {
    const seen = new Set();
    for (const [px, py] of curveThrough(points)) {
      for (let y = Math.floor(py - r); y <= Math.ceil(py + r); y++) {
        for (let x = Math.floor(px - r); x <= Math.ceil(px + r); x++) {
          const key = y * 4096 + x;
          if (seen.has(key) || Math.hypot(x - px, y - py) > r) continue;
          seen.add(key);
          fn(x, y);
        }
      }
    }
  }

  river(points, r) {
    this.brush(points, r + 1.2, (x, y) => {
      if (this.at(x, y) !== TILE.WATER) this.put(x, y, this.rng() < 0.3 ? TILE.SAND : this.rng() < 0.3 ? TILE.REEDS : TILE.GRASS);
    });
    this.brush(points, r, (x, y) => this.put(x, y, TILE.WATER));
  }

  // Clears a way first, then lays the surface; water is bridged with planks.
  road(points, { r = 0.8, tile = TILE.PATH, wear = 0, clear = 1.6, ground = TILE.GRASS } = {}) {
    this.brush(points, r + clear, (x, y) => {
      const t = this.at(x, y);
      if (SOLID_TILES.has(t) && t !== TILE.WATER && !UNCARVABLE.has(t) && this.rng() < 0.85) this.set(x, y, ground);
    });
    this.brush(points, r, (x, y) => {
      const t = this.at(x, y);
      if (t === undefined || UNCARVABLE.has(t)) return;
      if (t === TILE.WATER || t === TILE.PIER) this.put(x, y, TILE.PIER);
      else if (this.rng() >= wear || SOLID_TILES.has(t)) this.put(x, y, this.rng() < wear ? ground : tile);
    });
  }

  // Roof on top, front door in the bottom row.
  house(x0, y0, w, h, door) {
    this.fill(x0, y0, x0 + w - 1, y0 + 1, TILE.ROOF);
    this.fill(x0, y0 + 2, x0 + w - 1, y0 + h - 1, TILE.WALL);
    this.set(x0 + door, y0 + h - 1, TILE.HOUSE_DOOR);
  }

  // A hall fallen open: pale floor, most of an outline.
  ruin(x0, y0, w, h, { gone = 0.32, floor = TILE.PALE_STONE } = {}) {
    this.fill(x0, y0, x0 + w - 1, y0 + h - 1, floor);
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const edge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
        const door = x === x0 + (w >> 1) && y === y0 + h - 1;
        if (edge && !door && this.rng() >= gone) this.set(x, y, TILE.RUIN);
      }
    }
  }

  // One tile that draws something bigger, and solid ground under the rest of it.
  // `left`/`right`/`up`: tiles covered on each side of the drawing tile.
  big(x, y, tile, { left = 1, right = left, up = 0 } = {}) {
    this.fill(x - left, y - up, x + right, y, TILE.BLOCKED);
    this.set(x, y, tile);
  }

  fence(x0, y0, x1, y1, gaps = []) {
    const open = new Set(gaps.map(([x, y]) => `${x},${y}`));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if ((x === x0 || x === x1 || y === y0 || y === y1) && !open.has(`${x},${y}`)) this.set(x, y, TILE.FENCE);
      }
    }
  }

  // Trees all round, thinning inward, broken only by the gates.
  rim(tile, gates, depth = 1) {
    this.each((x, y) => {
      const edge = Math.min(x, y, this.cols - 1 - x, this.rows - 1 - y);
      if (edge === 0 || (edge <= depth && this.rng() < 0.8 - edge * 0.15)) this.put(x, y, tile);
    });
    for (const g of gates) {
      for (let i = 0; i < g.w; i++) {
        for (let k = 0; k <= depth + 1; k++) this.put(g.x + i, g.y + (g.dir === "up" ? k : -k), TILE.PATH);
      }
    }
  }
}

// Clumps of wall and open ground, as a cellular automaton settles them.
function thicketWalls(b, inside, fill = 0.485) {
  let solid = Array.from({ length: b.rows }, (_, y) => Array.from({ length: b.cols }, (__, x) => inside(x, y) && b.rng() < fill));
  for (let pass = 0; pass < 4; pass++) {
    solid = solid.map((row, y) => row.map((_, x) => {
      if (!inside(x, y)) return false;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) if (solid[y + dy] && solid[y + dy][x + dx]) n += 1;
      }
      return n >= 5;
    }));
  }
  return solid;
}

const pristineMaps = {};

// Saving compares the live map against a fresh one, so each generated map is
// kept and copied rather than rebuilt.
function pristineMap(id) {
  if (!pristineMaps[id]) pristineMaps[id] = generateRegion(id);
  return pristineMaps[id];
}

function generateRegion(id) {
  const def = REGIONS[id];
  const b = new MapBuilder(def.cols, def.rows, def.seed);
  def.build(b, def);
  // Whatever the scatter did, these must be bare ground.
  const spots = def.pickups.concat(def.npcs, [def.start]);
  for (const { x, y } of spots) if (SOLID_TILES.has(b.at(x, y)) || b.at(x, y) === TILE.TALLGRASS) b.set(x, y, TILE.GRASS);
  joinRegions(b.grid, themeGrid(id), def);
  return b.grid;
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

const UNCARVABLE = new Set([
  TILE.WALL, TILE.ROOF, TILE.CRYPT_WALL, TILE.HOUSE_DOOR, TILE.WELL, TILE.DOOR, TILE.BLOCKED, TILE.RAMPART, TILE.GATEHOUSE, TILE.WATCHTOWER, TILE.FOUNTAIN,
  TILE.WINDMILL, TILE.TENT, TILE.STALL_GOODS, TILE.STALL_SMITH, TILE.STALL_ALCHEMIST, TILE.STALL_HUNTER, TILE.GREAT_TREE, TILE.CART, TILE.SHRINE,
]);
const MIN_POCKET = 9; // tiles; anything smaller is simply overgrown

// Opens a passage from every sealed-off pocket worth visiting to the rest of
// the map, and grows over the ones too small to matter.
function joinRegions(grid, themes, def) {
  const { start, filler } = def;
  let main = floodFrom(grid, start.x, start.y).seen;
  const mustReach = new Set(def.pickups.concat(def.npcs).map((p) => `${p.x},${p.y}`));
  for (let y = 1; y < grid.length - 1; y++) {
    for (let x = 1; x < grid[0].length - 1; x++) {
      if (main[y][x] || !isWalkable(grid, x, y)) continue;
      const pocket = floodFrom(grid, x, y).tiles;
      if (pocket.length < MIN_POCKET && !pocket.some(([px, py]) => mustReach.has(`${px},${py}`))) {
        for (const [px, py] of pocket) grid[py][px] = filler[themes[py][px]];
        continue;
      }
      if (carveToMain(grid, pocket, main)) main = floodFrom(grid, start.x, start.y).seen;
      else for (const [px, py] of pocket) main[py][px] = 1; // walled in on purpose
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
        const tile = grid[at[1]][at[0]];
        if (tile === TILE.WATER) grid[at[1]][at[0]] = TILE.PIER;
        else if (SOLID_TILES.has(tile)) grid[at[1]][at[0]] = TILE.GRASS;
      }
      return true;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 1 || ny < 1 || nx > grid[0].length - 2 || ny > grid.length - 2) continue;
      if (cameFrom.has(`${nx},${ny}`) || UNCARVABLE.has(grid[ny][nx])) continue;
      cameFrom.set(`${nx},${ny}`, [x, y]);
      queue.push([nx, ny]);
    }
  }
  return false;
}
