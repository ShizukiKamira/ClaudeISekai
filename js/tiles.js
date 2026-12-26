// ---------------------------------------------------------------------------
// Terrain. The ground is baked into chunk canvases with soft, noise-warped
// borders between materials; anything with height (trees, rocks, buildings)
// is a separate sprite that world.js sorts against the entities by its feet.
//
// Adding a tile: registerTile(TILE.X, { ground, flat?, prop? }), or just put a
// plain fn(ctx, px, py, tx, ty) in TILE_DRAWERS and it is baked as is. A
// registered tile wins over a plain drawer; a tile with neither shows whatever
// ground surrounds it.
// ---------------------------------------------------------------------------

// tile id -> fn(ctx, px, py, tx, ty): a hand-drawn 40x40 tile, baked into the
// ground. Give the function `animated = true` to have it redrawn every frame.
const TILE_DRAWERS = {};

// tile id -> {
//   ground: material under the tile (a GROUNDS key, or "auto" to take on
//           whatever surrounds it),
//   flat?(g, x, y, tx, ty, env): paints decoration into the baked ground, with
//           the tile's top-left at art pixel (x, y) of PixelGrid g,
//   prop?(tx, ty, env): returns a prop sprite standing on the tile (see
//           makeProp), or null,
// }
const TILE_DEFS = {};

function registerTile(id, def) {
  TILE_DEFS[id] = def;
}

// --- zone themes -----------------------------------------------------------
// Each theme recolours grass and picks which trees grow there.

const ZONE_THEMES = {
  glade: {
    grass: ramp("#2c6238", "#3b7a3e", "#4c9043", "#61a64b", "#86c25a"),
    leaves: [
      ramp("#1d4430", "#2a6138", "#3b7f40", "#57a048", "#86c456"),
      ramp("#1f4a2c", "#326f34", "#4c8f3c", "#72ad45", "#a6cf5c"),
      ramp("#22503a", "#2f7046", "#3f9050", "#5fb05c", "#93d274"),
    ],
    trees: ["oak", "oak", "round", "birch", "pine"],
    flowers: ["#f4f0dc", "#f5d95c", "#e98fb4", "#9fb7f0"],
  },
  mire: {
    grass: ramp("#26413a", "#32533f", "#416544", "#53784a", "#76935a"),
    leaves: [
      ramp("#1b3532", "#294b3c", "#3b6245", "#577c4d", "#80995c"),
      ramp("#24352f", "#36493a", "#4c5f43", "#69784d", "#8f9560"),
    ],
    trees: ["willow", "willow", "dead", "round"],
    flowers: ["#c8b7e0", "#d8d28a", "#9fc7a8"],
  },
  thornwild: {
    grass: ramp("#22463a", "#2c5a3e", "#3a6d41", "#4e8146", "#74984e"),
    leaves: [
      ramp("#142f2e", "#1d4537", "#2b5f3f", "#437b46", "#6b9c4e"),
      ramp("#3a2430", "#5c3036", "#84433a", "#ad6540", "#d49a52"),
      ramp("#173530", "#234e39", "#356a40", "#538747", "#80a653"),
    ],
    trees: ["pine", "pine", "oak", "thorn"],
    flowers: ["#d9584f", "#e58a4a", "#d8c25a"],
  },
  shrine_reach: {
    grass: ramp("#28495c", "#335f69", "#427871", "#5a927c", "#8cb795"),
    leaves: [
      ramp("#2b2a55", "#433a78", "#6350a0", "#8b74c4", "#c1a8e6"),
      ramp("#1f3f58", "#2c5c70", "#3e7c86", "#5f9f9a", "#97c8b4"),
      ramp("#3d2a57", "#5f3b78", "#8a5298", "#b778b2", "#e3aacb"),
    ],
    trees: ["round", "birch", "oak", "pine"],
    flowers: ["#e6d9ff", "#a9c9ff", "#ffc9ea"],
  },
  // Kept lawns, and blossom along the streets.
  town: {
    grass: ramp("#2f6b3d", "#41863f", "#559c46", "#6cb150", "#97cd66"),
    leaves: [
      ramp("#1f4f36", "#2f7044", "#45904a", "#64b054", "#9ad567"),
      ramp("#6e2f52", "#a34a6c", "#d3748d", "#eda3b0", "#fbd5d6"),
      ramp("#23523a", "#357a47", "#4f9c4e", "#78bb58", "#b1dc70"),
      ramp("#5c3a24", "#93602c", "#c98d38", "#e8b94e", "#f7e08a"),
    ],
    trees: ["round", "round", "oak", "birch"],
    flowers: ["#f7f3e4", "#f58ea6", "#f5d95c", "#a58ff0", "#ee6a5f"],
  },
  // Open country, bleached by the sun.
  meadow: {
    grass: ramp("#486c2e", "#5f8a36", "#7aa340", "#97b84c", "#c6d56c"),
    leaves: [
      ramp("#2a5230", "#3d7238", "#569141", "#7aae4b", "#aecf62"),
      ramp("#355a2c", "#4f7d34", "#6f9d3e", "#96b94a", "#c6d668"),
    ],
    trees: ["round", "oak", "poplar", "birch"],
    flowers: ["#f4f0dc", "#f5d95c", "#e8574a", "#7f9ff0"],
  },
  // Everything grows over everything else.
  jungle: {
    grass: ramp("#12452f", "#1c5e35", "#2b773a", "#439042", "#7cb84e"),
    leaves: [
      ramp("#0f3526", "#175235", "#25713e", "#439344", "#8cc552"),
      ramp("#123b34", "#1b5a4a", "#2a7a5a", "#48a068", "#93d182"),
      ramp("#24421c", "#386322", "#55852c", "#7ca938", "#b8d255"),
    ],
    trees: ["kapok", "palm", "banana", "kapok", "vined"],
    flowers: ["#ff6a4d", "#ff4f8b", "#ffd23f", "#b86bff"],
    undergrowth: "fern",
  },
};
const DEFAULT_THEME = "glade";

function themeIdAt(env, tx, ty) {
  const id = themeAt(env.state.location, tx, ty);
  return ZONE_THEMES[id] ? id : DEFAULT_THEME;
}

// --- ground materials ------------------------------------------------------

const PATH_RAMP = ramp("#6b4e36", "#8a6844", "#a9834f", "#c09a60", "#d9b87c");
const SAND_RAMP = ramp("#a98a56", "#c6a76a", "#dcc286", "#ecd9a2", "#f7ebc4");
const MUD_RAMP = ramp("#2c2723", "#3b332b", "#4c4134", "#5f5340", "#7b6d52");
const STONE_RAMP = ramp("#34343f", "#494a57", "#61626e", "#7d7e88", "#a3a3a8");
const PALE_RAMP = ramp("#5d6470", "#7d8590", "#989fa8", "#b1b8be", "#ccd2d4");
const COBBLE_RAMP = ramp("#6b6263", "#857b77", "#9a908a", "#ada398", "#c6bbab");
const CRYPT_RAMP = ramp("#1e1c2b", "#2a2838", "#383648", "#4a4859", "#67657a");
const WOOD_RAMP = ramp("#4a2f22", "#63402a", "#7d5434", "#966a42", "#b28657");
const BANK_RAMP = ramp("#2a2430", "#43342f", "#5e4836");
const WATER_RAMP = ramp("#173f6b", "#1f5686", "#2a709f", "#3f92b8", "#74bfcf");
const BOG_RAMP = ramp("#1c3436", "#25463f", "#325a48", "#4a7354", "#82976a");
const FOAM = col("#d8f2ee");

// Clear water shading into bog water in steps, for ponds on a zone border.
const BOG_STEPS = 6;
const POND_RAMPS = Array.from({ length: BOG_STEPS + 1 }, (_, i) => WATER_RAMP.map((c, k) => mixColor(c, BOG_RAMP[k], i / BOG_STEPS)));

// tier: a higher material sits on top of a lower one and casts a small lip of
// shadow onto it. hard: tile-exact, never blended.
const GROUNDS = {
  water: { tier: 0, bias: 0.05 },
  mud: { tier: 1, bias: 0 },
  path: { tier: 1, bias: 0.02 },
  sand: { tier: 1, bias: 0.04 },
  pale: { tier: 1, bias: 0.04 },
  cobble: { tier: 1, bias: 0.06 },
  grass: { tier: 2, bias: 0 },
  crypt: { hard: true },
  wood: { hard: true },
  planks: { hard: true },
};
const GROUND_NAMES = Object.keys(GROUNDS);
const GROUND_INDEX = Object.fromEntries(GROUND_NAMES.map((n, i) => [n, i]));

function grassColorAt(x, y, r) {
  const low = noise2(x / 96 + 7, y / 96 + 3) * 0.62 + noise2(x / 34 + 61, y / 34) * 0.38;
  const v = low + (noise2(x / 8 + 40, y / 6 + 11) - 0.5) * 0.34 + (pixelHash(x, y, 5) - 0.5) * 0.05;
  return v < 0.4 ? r[1] : v < 0.63 ? r[2] : r[3];
}

function pathColorAt(x, y, margin) {
  const v = noise2(x / 11 + 9, y / 8 + 70) * 0.7 + noise2(x / 3 + 5, y / 3) * 0.3 + (margin - 0.5) * 0.12;
  return v < 0.34 ? PATH_RAMP[1] : v < 0.66 ? PATH_RAMP[2] : PATH_RAMP[3];
}

function sandColorAt(x, y) {
  const wave = Math.sin(y * 0.9 + noise2(x / 9, y / 9) * 9) * 0.5 + 0.5;
  const v = noise2(x / 13 + 31, y / 10) * 0.75 + wave * 0.2;
  return v < 0.3 ? SAND_RAMP[1] : v < 0.7 ? SAND_RAMP[2] : SAND_RAMP[3];
}

// Rounded setts, laid in wavering courses.
function cobbleColorAt(x, y) {
  const wy = y + Math.round((noise2(x / 14 + 5, y / 40) - 0.5) * 3), row = Math.floor(wy / 6);
  const shift = (row & 1) * 4 + Math.floor(pixelHash(row, 2, 78) * 3), cx = Math.floor((x + shift) / 8);
  const lx = x + shift - cx * 8, ly = wy - row * 6;
  if (ly === 5 || lx === 7) return COBBLE_RAMP[0];
  const tone = pixelHash(cx, row, 32), corner = (lx === 0 || lx === 6) && (ly === 0 || ly === 4);
  let i = corner ? 1 : tone < 0.24 ? 1 : tone > 0.86 ? 3 : 2;
  if (!corner && ly === 0) i += 1;
  const c = COBBLE_RAMP[Math.min(4, i)];
  return noise2(x / 9 + 60, y / 9) > 0.74 ? mixColor(c, col("#6f8a5a"), 0.3) : c;
}

function mudColorAt(x, y) {
  const v = noise2(x / 12 + 3, y / 9 + 17) * 0.75 + noise2(x / 4, y / 3 + 50) * 0.25;
  if (v > 0.7) return MUD_RAMP[0];
  return v < 0.36 ? MUD_RAMP[3] : v < 0.56 ? MUD_RAMP[2] : MUD_RAMP[1];
}

function waterColorAt(x, y, margin, r) {
  const d = margin + (noise2(x / 10 + 21, y / 7 + 4) - 0.5) * 0.35;
  return d < 0.2 ? r[3] : d < 0.62 ? r[2] : d < 1.02 ? r[1] : r[0];
}

// --- per-map cache ---------------------------------------------------------

const CHUNK_TILES = 8;
const CHUNK_PX = CHUNK_TILES * TILE_SIZE;
const CHUNK_KEEP = 140; // the whole of the biggest map, so seen ground is never repainted
const WATER_FRAMES = 6;
const WATER_FRAME_MS = 210;
// The camera scrolls past the bottom of the map so the HUD never covers its
// last rows; this many extra rows of the border continue into that strip.
const ROWS_BELOW_MAP = 3;

const FOREST_GROUNDS = new Set(["auto", "grass", "path", "sand", "mud"]);

const TERRAIN_CACHES = new WeakMap(); // map array -> TerrainCache

function terrainEnv(state) {
  let c = TERRAIN_CACHES.get(state.map);
  if (!c) {
    c = new TerrainCache(state);
    TERRAIN_CACHES.set(state.map, c);
  }
  c.state = state;
  return c;
}

// Lets go of a map's painted ground once the player has left it.
function releaseTerrain(map) {
  TERRAIN_CACHES.delete(map);
}

class TerrainCache {
  constructor(state) {
    this.state = state;
    this.map = state.map;
    this.rows = state.map.length;
    this.cols = state.map[0].length;
    this.drawRows = this.rows + (mapScrollsY(state.map) ? ROWS_BELOW_MAP : 0);
    this.snapshot = new Int16Array(this.rows * this.cols);
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) this.snapshot[y * this.cols + x] = state.map[y][x];
    this.grounds = new Int8Array(this.rows * this.cols).fill(-1);
    this.themes = new Array(this.rows * this.cols);
    this.props = new Array(this.drawRows * this.cols);
    this.fades = new Map(); // tile index -> canopy opacity while someone is behind it
    this.chunks = new Map();
    this.buildings = null;
    this.tick = 0;
  }

  // Off the map, the nearest border tile repeats.
  index(x, y) {
    return Math.max(0, Math.min(this.rows - 1, y)) * this.cols + Math.max(0, Math.min(this.cols - 1, x));
  }

  // Below the last row the land runs on as forest, and a road out as road.
  tile(x, y) {
    const t = this.snapshot[this.index(x, y)];
    return y >= this.rows && t !== TILE.PATH && FOREST_GROUNDS.has(tileGround(t)) && !isWallTile(t) ? TILE.TREE : t;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
  }

  theme(x, y) {
    const i = this.index(x, y);
    return this.themes[i] || (this.themes[i] = themeIdAt(this, i % this.cols, Math.floor(i / this.cols)));
  }

  // Index into GROUND_NAMES of the material under a tile.
  ground(x, y) {
    const i = this.index(x, y);
    if (this.grounds[i] >= 0) return this.grounds[i];
    let name = tileGround(this.snapshot[i]);
    if (name === "auto") name = this.surroundingGround(i % this.cols, Math.floor(i / this.cols));
    return (this.grounds[i] = GROUND_INDEX[name] ?? GROUND_INDEX.grass);
  }

  // A tree in a mud flat stands in mud, not on a square of lawn.
  surroundingGround(x, y) {
    const votes = {};
    let best = "grass", bestN = 2;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!this.inside(x + dx, y + dy)) continue;
        const g = tileGround(this.tile(x + dx, y + dy));
        if (g === "auto" || g === "water" || g === "path") continue;
        votes[g] = (votes[g] || 0) + 1;
        if (votes[g] > bestN) {
          best = g;
          bestN = votes[g];
        }
      }
    }
    return best;
  }

  // state.map is edited in place all over the codebase, so the visible part is
  // compared with the last drawn copy each frame and only what moved is redone.
  sync(x0, y0, x1, y1) {
    this.tick++;
    const { map, cols, snapshot } = this;
    for (let y = Math.max(0, y0); y <= Math.min(this.rows - 1, y1); y++) {
      const row = map[y];
      for (let x = Math.max(0, x0); x <= Math.min(cols - 1, x1); x++) {
        if (snapshot[y * cols + x] !== row[x]) this.tileChanged(x, y, row[x]);
      }
    }
  }

  tileChanged(x, y, tile) {
    const i = y * this.cols + x;
    if (isBuildingTile(tile) || isBuildingTile(this.snapshot[i])) {
      this.buildings = null;
      this.props.fill(undefined);
    }
    this.snapshot[i] = tile;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!this.inside(x + dx, y + dy)) continue;
        const j = (y + dy) * this.cols + x + dx;
        this.grounds[j] = -1;
        this.props[j] = undefined;
      }
    }
    for (let cy = Math.floor((y - 2) / CHUNK_TILES); cy <= Math.floor((y + 2) / CHUNK_TILES); cy++) {
      for (let cx = Math.floor((x - 2) / CHUNK_TILES); cx <= Math.floor((x + 2) / CHUNK_TILES); cx++) {
        const chunk = this.chunks.get(cy * 4096 + cx);
        if (chunk) paintChunk(this, chunk, x - 2, y - 2, x + 2, y + 2);
      }
    }
  }

  chunk(cx, cy) {
    const key = cy * 4096 + cx;
    let c = this.chunks.get(key);
    if (!c) {
      if (this.chunks.size >= CHUNK_KEEP) this.dropOldChunks();
      const cv = makeCanvas(CHUNK_PX, CHUNK_PX);
      c = { cx, cy, cv, ctx: cv.getContext("2d", { alpha: false }), water: null };
      c.ctx.imageSmoothingEnabled = false;
      this.chunks.set(key, c);
      paintChunk(this, c, cx * CHUNK_TILES, cy * CHUNK_TILES, (cx + 1) * CHUNK_TILES - 1, (cy + 1) * CHUNK_TILES - 1);
    }
    c.usedAt = this.tick;
    return c;
  }

  dropOldChunks() {
    const sorted = [...this.chunks.entries()].sort((a, b) => a[1].usedAt - b[1].usedAt);
    for (const [key] of sorted.slice(0, sorted.length >> 1)) this.chunks.delete(key);
  }

  // The sprite standing on a tile, or null.
  prop(x, y) {
    const i = y * this.cols + x;
    let p = this.props[i];
    if (p === undefined) {
      const tile = this.tile(x, y), def = tileArt(tile);
      p = (def && def.prop && def.prop(x, y, this)) || null;
      if (isBuildingTile(tile)) p = buildingPropAt(this, x, y) || p;
      this.props[i] = p;
    }
    return p;
  }
}

function tileArt(tile) {
  if (TILE_DEFS[tile]) return TILE_DEFS[tile];
  if (TILE_DRAWERS[tile]) return null;
  return (TILE_DEFS[tile] = { ground: "auto" });
}

function plainDrawer(tile) {
  return TILE_DEFS[tile] ? null : TILE_DRAWERS[tile];
}

function tileGround(tile) {
  const def = tileArt(tile);
  return def ? def.ground : "auto";
}

// --- chunk painting --------------------------------------------------------

const EDGE_PAD = 6;

// Which material each art pixel of the region shows, and how far inside that
// material it is (0 at a border, 1 well within). Region coordinates carry an
// EDGE_PAD border so shading can look at what lies just outside.
function classifyGround(env, tx0, ty0, tw, th) {
  const w = tw * TILE_ART + EDGE_PAD * 2, h = th * TILE_ART + EDGE_PAD * 2;
  const type = new Uint8Array(w * h), margin = new Float32Array(w * h).fill(1), other = new Uint8Array(w * h).fill(255);
  const ax0 = tx0 * TILE_ART - EDGE_PAD, ay0 = ty0 * TILE_ART - EDGE_PAD;
  const ids = [0, 0, 0, 0], ws = [0, 0, 0, 0];

  for (let ty = ty0 - 1; ty <= ty0 + th; ty++) {
    for (let tx = tx0 - 1; tx <= tx0 + tw; tx++) {
      const own = env.ground(tx, ty);
      const xa = Math.max(0, tx * TILE_ART - ax0), xb = Math.min(w, (tx + 1) * TILE_ART - ax0);
      const ya = Math.max(0, ty * TILE_ART - ay0), yb = Math.min(h, (ty + 1) * TILE_ART - ay0);
      const near = [];
      let uniform = true;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const g = env.ground(tx + dx, ty + dy);
          near.push(GROUNDS[GROUND_NAMES[g]].hard ? own : g);
          if (near[near.length - 1] !== own) uniform = false;
        }
      }
      if (uniform || GROUNDS[GROUND_NAMES[own]].hard) {
        for (let y = ya; y < yb; y++) type.fill(own, y * w + xa, y * w + xb);
        continue;
      }
      for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
          const wx = x + ax0, wy = y + ay0;
          const fx = (wx + 0.5) / TILE_ART - 0.5 - tx, fy = (wy + 0.5) / TILE_ART - 0.5 - ty;
          // Bilinear weights of the four tile centres around this pixel.
          const ix = fx < 0 ? 0 : 1, iy = fy < 0 ? 0 : 1;
          const u = fx < 0 ? fx + 1 : fx, v = fy < 0 ? fy + 1 : fy;
          let n = 0;
          for (let k = 0; k < 4; k++) {
            const gx = k & 1, gy = k >> 1;
            const g = near[(iy + gy) * 3 + ix + gx];
            const weight = (gx ? u : 1 - u) * (gy ? v : 1 - v);
            let s = 0;
            while (s < n && ids[s] !== g) s++;
            if (s === n) {
              ids[n] = g;
              ws[n++] = 0;
            }
            ws[s] += weight;
          }
          let best = 0, second = -1;
          for (let s = 0; s < n; s++) {
            const g = ids[s];
            ws[s] += GROUNDS[GROUND_NAMES[g]].bias + (noise2(wx / 5 + g * 17.3, wy / 5 + g * 31.7) - 0.5) * 0.3;
          }
          for (let s = 1; s < n; s++) {
            if (ws[s] > ws[best]) {
              second = best;
              best = s;
            } else if (second < 0 || ws[s] > ws[second]) second = s;
          }
          const i = y * w + x;
          type[i] = ids[best];
          if (second >= 0) {
            margin[i] = Math.min(1, ws[best] - ws[second]);
            other[i] = ids[second];
          }
        }
      }
    }
  }
  return { w, h, type, margin, other, ax0, ay0 };
}

// Paints tiles tx0..tx1, ty0..ty1 (clipped to the chunk) into its canvas.
function paintChunk(env, chunk, tx0, ty0, tx1, ty1) {
  const bx = chunk.cx * CHUNK_TILES, by = chunk.cy * CHUNK_TILES;
  tx0 = Math.max(tx0, bx, 0);
  ty0 = Math.max(ty0, by, 0);
  tx1 = Math.min(tx1, bx + CHUNK_TILES - 1, env.cols - 1);
  ty1 = Math.min(ty1, by + CHUNK_TILES - 1, env.drawRows - 1);
  if (tx1 < tx0 || ty1 < ty0) return;
  const tw = tx1 - tx0 + 1, th = ty1 - ty0 + 1;
  const g = new PixelGrid(tw * TILE_ART, th * TILE_ART);
  shadeGround(env, g, tx0, ty0, tw, th);

  // Decoration may hang a few pixels over a tile's edge, so the ring of tiles
  // around the region is painted too and clipped.
  for (let ty = Math.max(0, ty0 - 1); ty <= Math.min(env.drawRows - 1, ty1 + 1); ty++) {
    for (let tx = Math.max(0, tx0 - 1); tx <= Math.min(env.cols - 1, tx1 + 1); tx++) {
      const def = tileArt(env.tile(tx, ty));
      if (def && def.flat) def.flat(g, (tx - tx0) * TILE_ART, (ty - ty0) * TILE_ART, tx, ty, env);
    }
  }

  for (let ty = Math.max(0, ty0 - 1); ty <= Math.min(env.drawRows - 1, ty1 + 1); ty++) {
    for (let tx = Math.max(0, tx0 - 1); tx <= Math.min(env.cols - 1, tx1 + 1); tx++) {
      const prop = env.prop(tx, ty);
      if (prop && prop.shadow) bakeShadow(g, prop.x / ART - tx0 * TILE_ART, prop.y / ART - ty0 * TILE_ART, prop.shadow);
    }
  }

  const ox = (tx0 - bx) * TILE_SIZE, oy = (ty0 - by) * TILE_SIZE;
  chunk.ctx.drawImage(g.toCanvas(), ox, oy, tw * TILE_SIZE, th * TILE_SIZE);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const drawer = plainDrawer(env.tile(tx, ty));
      if (!drawer || drawer.animated) continue;
      chunk.ctx.save();
      chunk.ctx.translate(-bx * TILE_SIZE, -by * TILE_SIZE);
      drawer(chunk.ctx, tx * TILE_SIZE, ty * TILE_SIZE, tx, ty);
      chunk.ctx.restore();
    }
  }
  chunk.water = chunk.waterMask = chunk.puddleMask = null;
  for (let ty = by; ty < Math.min(env.drawRows, by + CHUNK_TILES) && !chunk.water; ty++) {
    for (let tx = bx; tx < Math.min(env.cols, bx + CHUNK_TILES); tx++) {
      if (env.ground(tx, ty) === GROUND_INDEX.water) {
        chunk.water = { frames: [] };
        break;
      }
    }
  }
}

// Shadows of things that never move are part of the ground.
function bakeShadow(g, cx, cy, rx) {
  const ry = Math.max(2, rx * 0.45);
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const d = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2;
      const c = d <= 1 && g.get(x, y);
      if (c) g.px(x, y, mixColor(c, INK, d < 0.6 ? 0.36 : 0.22));
    }
  }
}

function shadeGround(env, g, tx0, ty0, tw, th) {
  const { w, type, margin, other, ax0, ay0 } = classifyGround(env, tx0, ty0, tw, th);
  const WATER = GROUND_INDEX.water, GRASS = GROUND_INDEX.grass, PATH = GROUND_INDEX.path;
  const SAND = GROUND_INDEX.sand, MUD = GROUND_INDEX.mud, PALE = GROUND_INDEX.pale, COBBLE = GROUND_INDEX.cobble;
  const tierOf = GROUND_NAMES.map((n) => GROUNDS[n].tier ?? 9);

  for (let ty = 0; ty < th; ty++) {
    for (let tx = 0; tx < tw; tx++) {
      const wtx = tx0 + tx, wty = ty0 + ty;
      const themeId = env.theme(wtx, wty);
      let mixedTheme = false;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (env.theme(wtx + dx, wty + dy) !== themeId) mixedTheme = true;
      const bog = [0, 1, 2, 3].map((k) => bogginess(env, wtx + (k & 1), wty + (k >> 1)));
      const ownGrass = ZONE_THEMES[themeId].grass;
      for (let y = ty * TILE_ART; y < (ty + 1) * TILE_ART; y++) {
        for (let x = tx * TILE_ART; x < (tx + 1) * TILE_ART; x++) {
          const i = (y + EDGE_PAD) * w + x + EDGE_PAD;
          const wx = x + EDGE_PAD + ax0, wy = y + EDGE_PAD + ay0;
          const t = type[i], m = margin[i];
          const grass = mixedTheme ? ZONE_THEMES[themeAround(env, wx, wy)].grass : ownGrass;
          let c;
          if (t === GRASS) {
            c = grassColorAt(wx, wy, grass);
            if (tierOf[type[i + w]] < 2) c = grass[0];
            else if (tierOf[type[i + w * 2]] < 2) c = grass[1];
            else if (tierOf[type[i - w]] < 2) c = grass[4];
            else if (tierOf[type[i - 1]] < 2 || tierOf[type[i + 1]] < 2) c = grass[1];
          } else if (t === WATER) {
            const fx = x / TILE_ART - tx, fy = y / TILE_ART - ty;
            const boggy = bog[0] * (1 - fx) * (1 - fy) + bog[1] * fx * (1 - fy) + bog[2] * (1 - fx) * fy + bog[3] * fx * fy;
            const r = POND_RAMPS[Math.max(0, Math.min(BOG_STEPS, Math.round(boggy * BOG_STEPS + noise2(wx / 5, wy / 4) - 0.5)))];
            // The far bank shows its face; every other shore just shelves in.
            let bank = 0;
            for (let k = 1; k <= 5; k++) {
              if (type[i - w * k] !== WATER) {
                bank = k;
                break;
              }
            }
            const sandy = bank && type[i - w * bank] === SAND;
            if (bank && bank <= 3 && !sandy) c = BANK_RAMP[3 - bank];
            else if (bank === 4 || (sandy && bank <= 2)) c = r[0];
            else c = waterColorAt(wx, wy, m, r);
          } else if (t === PATH || t === SAND || t === MUD || t === PALE || t === COBBLE) {
            const r = t === PATH ? PATH_RAMP : t === SAND ? SAND_RAMP : t === MUD ? MUD_RAMP : t === COBBLE ? COBBLE_RAMP : PALE_RAMP;
            c = t === PATH ? pathColorAt(wx, wy, m) : t === SAND ? sandColorAt(wx, wy) : t === MUD ? mudColorAt(wx, wy) : t === COBBLE ? cobbleColorAt(wx, wy) : flagstoneAt(wx, wy, r);
            if (other[i] === WATER && m < 0.24) c = r[1];
            if (type[i + w] === WATER) c = r[0];
            if (tierOf[type[i - w]] === 2) c = r[0];
            else if (tierOf[type[i - w * 2]] === 2) c = r[1];
          } else {
            c = hardGroundColor(GROUND_NAMES[t], wx, wy);
          }
          g.data[y * g.w + x] = c;
        }
      }
    }
  }
}

// Theme at an art pixel. Zone borders wander instead of following the tiles.
function themeAround(env, wx, wy) {
  const dx = (noise2(wx / 26, wy / 26 + 90) - 0.5) * 62 + (noise2(wx / 5, wy / 5 + 40) - 0.5) * 20;
  const dy = (noise2(wx / 26 + 50, wy / 26) - 0.5) * 62 + (noise2(wx / 5 + 70, wy / 5) - 0.5) * 20;
  return env.theme(Math.floor((wx + dx) / TILE_ART), Math.floor((wy + dy) / TILE_ART));
}

// What grows on a tile takes the colours of the ground it is drawn on.
function floraTheme(env, tx, ty) {
  return themeAround(env, (tx + 0.5) * TILE_ART, (ty + 0.7) * TILE_ART);
}

// Share of marsh around a tile corner, 0..1.
function bogginess(env, cx, cy) {
  let n = 0;
  for (let dy = -3; dy < 3; dy++) for (let dx = -3; dx < 3; dx++) if (env.theme(cx + dx, cy + dy) === "mire") n++;
  return n / 36;
}

function hardGroundColor(name, x, y) {
  if (name === "planks") return WOOD_RAMP[1];
  return name === "wood" ? woodFloorAt(x, y) : flagstoneAt(x, y, CRYPT_RAMP);
}

function woodFloorAt(x, y) {
  const row = Math.floor(y / 5), inRow = y - row * 5;
  const offset = Math.floor(pixelHash(row, 3, 8) * 30);
  const plank = Math.floor((x + offset) / 26), along = x + offset - plank * 26;
  if (inRow === 4 || along === 0) return WOOD_RAMP[0];
  const tone = pixelHash(plank, row, 12);
  const base = tone < 0.45 ? WOOD_RAMP[2] : tone < 0.85 ? WOOD_RAMP[3] : mixColor(WOOD_RAMP[2], WOOD_RAMP[1], 0.4);
  if (inRow === 0) return mixColor(base, WOOD_RAMP[4], 0.35);
  if ((along === 2 || along === 24) && inRow === 2) return WOOD_RAMP[1];
  return noise2(x / 7 + plank * 9, y * 0.9 + row * 5) > 0.72 ? mixColor(base, WOOD_RAMP[1], 0.45) : base;
}

function flagstoneAt(x, y, r) {
  const row = Math.floor(y / 10), shift = (row & 1) * 7 + Math.floor(pixelHash(row, 1, 77) * 4);
  const cx = Math.floor((x + shift) / 14);
  const lx = x + shift - cx * 14, ly = y - row * 10;
  if (ly === 9 || lx === 13) return r[0];
  const tone = pixelHash(cx, row, 31);
  let i = tone < 0.25 ? 1 : 2;
  if (ly === 0 || lx === 0) i += 1;
  if (noise2(x / 5 + cx * 3, y / 5 + row * 7) > 0.78) i = Math.max(0, i - 1);
  return tone > 0.9 && ly > 2 && lx > 2 ? mixColor(r[i], col("#4c6a4a"), 0.35) : r[i];
}

// --- animated water --------------------------------------------------------

function classifyWater(env, chunk) {
  const tx0 = chunk.cx * CHUNK_TILES, ty0 = chunk.cy * CHUNK_TILES;
  const tw = Math.min(CHUNK_TILES, env.cols - tx0), th = Math.min(CHUNK_TILES, env.drawRows - ty0);
  const ground = classifyGround(env, tx0, ty0, tw, th);
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = EDGE_PAD; y < ground.h - EDGE_PAD; y++) {
    for (let x = EDGE_PAD; x < ground.w - EDGE_PAD; x++) {
      if (ground.type[y * ground.w + x] !== GROUND_INDEX.water) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  chunk.water.ground = ground;
  chunk.water.box = { x0, y0, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) };
}

// One loop frame of foam and glints for a whole chunk, painted on demand.
function waterFrame(env, chunk, n) {
  const water = chunk.water;
  if (water.frames[n]) return water.frames[n];
  if (!water.ground) classifyWater(env, chunk);
  const { w, type, margin, ax0, ay0 } = water.ground;
  const box = water.box;
  const g = new PixelGrid(box.w, box.h);
  const phase = n / WATER_FRAMES, WATER = GROUND_INDEX.water;
  const wave = (p) => Math.sin((phase + p) * Math.PI * 2);
  for (let y = 0; y < box.h; y++) {
    for (let x = 0; x < box.w; x++) {
      const i = (y + box.y0) * w + x + box.x0;
      if (type[i] !== WATER) continue;
      let bank = 9;
      for (let k = 1; k <= 5; k++) {
        if (type[i - w * k] !== WATER) {
          bank = k;
          break;
        }
      }
      if (bank <= 3) continue;
      const wx = x + box.x0 + ax0, wy = y + box.y0 + ay0, m = margin[i];
      const wobble = noise2(wx / 6 + 13, wy / 6 + 57);
      if (bank === 9 && m < 0.07 + 0.05 * wave(wobble)) {
        g.data[y * box.w + x] = FOAM;
        continue;
      }
      if (bank === 5 && wobble > 0.42 + 0.12 * wave(wobble * 2)) {
        g.data[y * box.w + x] = mixColor(FOAM, WATER_RAMP[3], 0.45);
        continue;
      }
      // Short horizontal glints, one candidate per 14x6 cell.
      const gx = Math.floor(wx / 14), gy = Math.floor(wy / 6), seed = pixelHash(gx, gy, 19);
      const life = wave(seed);
      if (seed < 0.45 || life < 0.35 || m < 0.3) continue;
      const start = Math.floor(pixelHash(gx, gy, 20) * 7) + Math.floor(phase * 3), len = 2 + Math.round(life * 3);
      const lx = wx - gx * 14, ly = wy - gy * 6;
      if (ly === 1 + Math.floor(seed * 4) && lx >= start && lx < start + len) g.data[y * box.w + x] = WATER_RAMP[life > 0.8 ? 4 : 3];
    }
  }
  return (water.frames[n] = upscaleCanvas(g.toCanvas(), ART));
}

function drawGround(ctx, env, x0, y0, x1, y1) {
  const cx0 = Math.floor(x0 / CHUNK_TILES), cx1 = Math.floor(x1 / CHUNK_TILES);
  const cy0 = Math.floor(y0 / CHUNK_TILES), cy1 = Math.floor(y1 / CHUNK_TILES);
  const frame = Math.floor(gameNow() / WATER_FRAME_MS) % WATER_FRAMES;
  const mapW = env.cols * TILE_SIZE, mapH = env.drawRows * TILE_SIZE;
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const chunk = env.chunk(cx, cy);
      const wx = cx * CHUNK_PX, wy = cy * CHUNK_PX;
      const w = Math.min(CHUNK_PX, mapW - wx), h = Math.min(CHUNK_PX, mapH - wy);
      ctx.drawImage(chunk.cv, 0, 0, w, h, wx, wy, w, h);
      if (chunk.water) {
        const cv = waterFrame(env, chunk, frame), box = chunk.water.box;
        ctx.drawImage(cv, wx + (box.x0 - EDGE_PAD) * ART, wy + (box.y0 - EDGE_PAD) * ART, cv.width, cv.height);
      }
    }
  }
  for (const id in TILE_DRAWERS) {
    if (!TILE_DRAWERS[id].animated || TILE_DEFS[id]) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (env.tile(x, y) === +id) TILE_DRAWERS[id](ctx, x * TILE_SIZE, y * TILE_SIZE, x, y);
  }
}

// Bakes one not-yet-visible chunk around the view per call, so walking into
// new ground never has to paint a whole edge in a single frame.
function prebakeGround(env, x0, y0, x1, y1) {
  const cx0 = Math.max(0, Math.floor((x0 - 4) / CHUNK_TILES)), cx1 = Math.min(Math.floor((env.cols - 1) / CHUNK_TILES), Math.floor((x1 + 4) / CHUNK_TILES));
  const cy0 = Math.max(0, Math.floor((y0 - 4) / CHUNK_TILES)), cy1 = Math.min(Math.floor((env.drawRows - 1) / CHUNK_TILES), Math.floor((y1 + 4) / CHUNK_TILES));
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      if (env.chunks.has(cy * 4096 + cx)) continue;
      env.chunk(cx, cy);
      return;
    }
  }
}

// The rest of the map, nearest first, one piece per frame while the player is
// reading or in a menu: painting costs a few frames nobody can see there.
function bakeGroundWhileIdle(env, x, y) {
  if (env.chunks.size >= CHUNK_KEEP) return;
  let best = null, bestDist = Infinity;
  for (let cy = 0; cy * CHUNK_TILES < env.drawRows; cy++) {
    for (let cx = 0; cx * CHUNK_TILES < env.cols; cx++) {
      const chunk = env.chunks.get(cy * 4096 + cx);
      const wet = chunk && chunk.water && [...Array(WATER_FRAMES).keys()].find((n) => !chunk.water.frames[n]);
      if (chunk && (!chunk.water || wet === undefined)) continue;
      const dist = Math.hypot((cx + 0.5) * CHUNK_TILES - x, (cy + 0.5) * CHUNK_TILES - y);
      if (dist < bestDist) { best = { cx, cy, chunk, wet }; bestDist = dist; }
    }
  }
  if (!best) return;
  if (best.chunk) waterFrame(env, best.chunk, best.wet);
  else env.chunk(best.cx, best.cy);
}

// --- flat decoration -------------------------------------------------------

const TUFTS = [
  ["h.h", "mhm"],
  [".h..h", "hm.hm", ".mhm."],
  ["h..", "mh.", ".mh"],
  [".h.", "hmh"],
  ["h...h", ".mhm."],
];

function flatGrass(g, x, y, tx, ty, env) {
  const theme = ZONE_THEMES[floraTheme(env, tx, ty)];
  const r = theme.grass;
  const lush = noise2(tx / 4.5 + 12, ty / 4.5);
  const n = Math.floor(pixelHash(tx, ty, 1) * 2.4 + lush * 1.6);
  for (let i = 0; i < n; i++) {
    const px = x + Math.floor(pixelHash(tx, ty, 10 + i) * 17), py = y + Math.floor(pixelHash(tx, ty, 20 + i) * 17);
    const light = pixelHash(tx, ty, 30 + i) < 0.75;
    g.stamp(px, py, TUFTS[Math.floor(pixelHash(tx, ty, 40 + i) * TUFTS.length)], light ? { h: r[4], m: r[3] } : { h: r[1], m: r[0] });
  }
  // Wildflowers gather in drifts rather than being sprinkled evenly.
  if (noise2(tx / 3.3 + 80, ty / 3.3 + 5) > 0.66) {
    const petal = col(theme.flowers[Math.floor(noise2(tx / 6 + 3, ty / 6) * theme.flowers.length * 0.999)]);
    const count = 1 + Math.floor(pixelHash(tx, ty, 50) * 3);
    for (let i = 0; i < count; i++) {
      const px = x + 2 + Math.floor(pixelHash(tx, ty, 51 + i) * 15), py = y + 2 + Math.floor(pixelHash(tx, ty, 61 + i) * 14);
      g.stamp(px - 1, py - 1, [".p.", "pcp", ".p.", ".s."], { p: petal, c: col("#f0b93c"), s: r[0] });
    }
  }
  if (pixelHash(tx, ty, 70) < 0.05) {
    const px = x + 3 + Math.floor(pixelHash(tx, ty, 71) * 12), py = y + 4 + Math.floor(pixelHash(tx, ty, 72) * 11);
    g.stamp(px, py, [".aa.", "abbc", "dccd"], { a: STONE_RAMP[4], b: STONE_RAMP[3], c: STONE_RAMP[2], d: r[0] });
  } else if (pixelHash(tx, ty, 73) < 0.02) {
    const px = x + 3 + Math.floor(pixelHash(tx, ty, 74) * 12), py = y + 4 + Math.floor(pixelHash(tx, ty, 75) * 11);
    g.stamp(px, py, [".rr.", "rwrr", ".ss.", ".ss."], { r: col("#c65a48"), w: col("#f4e6d0"), s: col("#e6d6b8") });
  }
}

function flatPath(g, x, y, tx, ty) {
  for (let i = 0; i < 3; i++) {
    if (pixelHash(tx, ty, 100 + i) > 0.4) continue;
    const px = x + 2 + Math.floor(pixelHash(tx, ty, 110 + i) * 14), py = y + 2 + Math.floor(pixelHash(tx, ty, 120 + i) * 14);
    const big = pixelHash(tx, ty, 130 + i) < 0.4;
    g.stamp(px, py, big ? [".ll.", "lmmd", "dddd"] : ["lm", "dd"], { l: col("#cbb698"), m: col("#a8957c"), d: PATH_RAMP[0] });
  }
  if (pixelHash(tx, ty, 140) < 0.35) {
    const px = x + 2 + Math.floor(pixelHash(tx, ty, 141) * 10), py = y + 3 + Math.floor(pixelHash(tx, ty, 142) * 13);
    for (let i = 0; i < 6; i++) g.px(px + i, py + (i > 3 ? 1 : 0), PATH_RAMP[1]);
  }
}

function flatSand(g, x, y, tx, ty) {
  const a = SAND_RAMP[4], b = SAND_RAMP[1];
  for (let i = 0; i < 3; i++) {
    const px = x + 3 + Math.floor(pixelHash(tx, ty, 150 + i) * 11), py = y + 4 + Math.floor(pixelHash(tx, ty, 160 + i) * 11);
    g.stamp(px, py, [".aa.", "b..b"], { a, b });
  }
  if (pixelHash(tx, ty, 170) < 0.55) {
    const px = x + 5 + Math.floor(pixelHash(tx, ty, 171) * 8), py = y + 6 + Math.floor(pixelHash(tx, ty, 172) * 7);
    g.stamp(px, py, [".pp.", "pwpw", "wpwp", ".dd."], { p: col("#e9a98f"), w: col("#fbe6d3"), d: SAND_RAMP[0] });
  }
}

function flatMud(g, x, y, tx, ty) {
  if (pixelHash(tx, ty, 180) < 0.35) {
    const cx = x + 6 + pixelHash(tx, ty, 181) * 8, cy = y + 7 + pixelHash(tx, ty, 182) * 6;
    g.ellipse(cx, cy, 5, 2.6, MUD_RAMP[0]);
    g.ellipse(cx, cy + 0.6, 4, 1.8, BOG_RAMP[1]);
    g.rect(Math.floor(cx) - 2, Math.floor(cy), 3, 1, BOG_RAMP[4]);
  }
  for (let i = 0; i < 2; i++) {
    if (pixelHash(tx, ty, 190 + i) > 0.5) continue;
    g.stamp(x + Math.floor(pixelHash(tx, ty, 191 + i) * 16), y + Math.floor(pixelHash(tx, ty, 194 + i) * 17), [".l.", "ldl"], { l: MUD_RAMP[4], d: MUD_RAMP[0] });
  }
}

// Darker, thicker growth on the ground beneath tall grass.
function flatTallgrass(g, x, y, tx, ty, env) {
  const r = ZONE_THEMES[floraTheme(env, tx, ty)].grass;
  for (let i = 0; i < 9; i++) {
    const px = x + Math.floor(pixelHash(tx, ty, 200 + i) * 18), py = y + Math.floor(pixelHash(tx, ty, 210 + i) * 17);
    g.stamp(px, py, TUFTS[i % TUFTS.length], { h: r[1], m: r[0] });
  }
}

function flatRug(g, x, y, tx, ty, env) {
  const rug = env.tile(tx, ty);
  const same = (dx, dy) => env.inside(tx + dx, ty + dy) && env.tile(tx + dx, ty + dy) === rug;
  const L = !same(-1, 0), R = !same(1, 0), T = !same(0, -1), B = !same(0, 1);
  const base = col("#8c3440"), dark = col("#6d2537"), gold = col("#d9a84e"), light = col("#a84a4c");
  const inset = 2;
  for (let j = T ? inset : 0; j < TILE_ART - (B ? inset + 1 : 0); j++) {
    for (let i = L ? inset : 0; i < TILE_ART - (R ? inset : 0); i++) {
      const el = L ? i - inset : 99, er = R ? TILE_ART - inset - 1 - i : 99;
      const et = T ? j - inset : 99, eb = B ? TILE_ART - inset - 2 - j : 99;
      const e = Math.min(el, er, et, eb);
      const wx = tx * TILE_ART + i, wy = ty * TILE_ART + j;
      let c = base;
      if (e === 0) c = dark;
      else if (e === 2 || (e === 3 && ((wx + wy) & 3) === 0)) c = gold;
      else {
        const d = Math.abs((wx % 20) - 9.5) + Math.abs((wy % 20) - 9.5);
        if (d < 2.2) c = gold;
        else if (d > 5.5 && d < 7.5) c = light;
        else if (((wx + wy) & 7) === 0 && ((wx - wy) & 7) === 0) c = dark;
      }
      g.px(x + i, y + j, c);
    }
  }
  if (B) for (let i = L ? inset : 0; i < TILE_ART - (R ? inset : 0); i += 2) g.px(x + i, y + TILE_ART - inset - 1, gold);
}

// Interior and ruin walls: a lit front face where the floor lies below, a dark
// cap everywhere else.
const WALL_STYLES = {
  wood: { cap: ramp("#241a1c", "#33262a", "#4a3632"), face: ramp("#4d3324", "#6d4a30", "#87603d", "#a3794c") },
  stone: { cap: ramp("#25242f", "#343340", "#4b4a58"), face: ramp("#3b3b47", "#565764", "#74757f", "#95959b") },
  crypt: { cap: ramp("#0f0d18", "#1a1826", "#2b2839"), face: ramp("#25233a", "#37344c", "#4c4962", "#66637e") },
};

function paintWall(g, x, y, tx, ty, env, styleId, isWall) {
  const style = WALL_STYLES[styleId];
  const [c0, c1, c2] = style.cap;
  g.rect(x, y, TILE_ART, TILE_ART, c1);
  for (let i = 0; i < 6; i++) g.px(x + Math.floor(pixelHash(tx, ty, 300 + i) * 20), y + Math.floor(pixelHash(tx, ty, 310 + i) * 20), c0);
  const open = (dx, dy) => env.inside(tx + dx, ty + dy) && !isWall(env.tile(tx + dx, ty + dy));
  if (open(0, -1)) g.rect(x, y, TILE_ART, 1, c2);
  if (open(-1, 0)) g.rect(x, y, 1, TILE_ART, c2);
  if (open(1, 0)) g.rect(x + TILE_ART - 1, y, 1, TILE_ART, c2);
  if (!open(0, 1)) return;

  const top = 5, f = style.face;
  g.rect(x, y + top - 1, TILE_ART, 1, c2);
  for (let j = top; j < TILE_ART; j++) {
    for (let i = 0; i < TILE_ART; i++) {
      const wx = tx * TILE_ART + i;
      let c;
      if (styleId === "wood") {
        const row = Math.floor((j - top) / 4), k = (j - top) % 4;
        c = k === 0 ? f[3] : k === 3 ? f[0] : noise2(wx / 6 + row * 7, row * 3 + ty) > 0.62 ? f[1] : f[2];
      } else {
        const row = Math.floor((j - top) / 5), k = (j - top) % 5, off = (row & 1) * 5;
        const bx = Math.floor((wx + off) / 10), lx = wx + off - bx * 10;
        const tone = pixelHash(bx, row + ty * 7, 41);
        c = k === 4 || lx === 9 ? f[0] : k === 0 || lx === 0 ? f[3] : tone < 0.35 ? f[1] : f[2];
      }
      if (j < top + 2) c = scaleColor(c, 0.72);
      g.px(x + i, y + j, c);
    }
  }
  if (styleId === "wood") {
    g.rect(x, y + TILE_ART - 2, TILE_ART, 1, f[0]);
    g.rect(x, y + TILE_ART - 1, TILE_ART, 1, style.cap[0]);
    if (tx % 4 === 0) {
      g.rect(x + 8, y + top, 3, TILE_ART - top, f[1]);
      g.rect(x + 8, y + top, 1, TILE_ART - top, f[3]);
    } else if (pixelHash(tx, ty, 200) < 0.34) paintWindow(g, x + 5, y + 8, 10, 8, false);
  } else if (pixelHash(tx, ty, 320) < 0.22) {
    for (let i = 0; i < 9; i++) g.px(x + 4 + Math.floor(pixelHash(tx, i, 330) * 12), y + top + 3 + i, i % 3 ? col("#46624a") : col("#5d7d55"));
  }
}

function paintWindow(g, x, y, w, h, lit) {
  g.rect(x - 1, y - 1, w + 2, h + 2, col("#3a2620"));
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const shine = (i + j * 0.8) % 7 < 2;
      g.px(x + i, y + j, lit ? (shine ? col("#fff0b0") : col("#f6c667")) : shine ? col("#a9d3dc") : col("#5b8fa8"));
    }
  }
  g.rect(x + (w >> 1), y, 1, h, col("#3a2620"));
  g.rect(x, y + (h >> 1), w, 1, col("#3a2620"));
  g.rect(x - 2, y + h + 1, w + 4, 1, col("#a3794c"));
}

// Shadow a wall throws onto the floor in front of it.
function floorShade(g, x, y, tx, ty, env, isWall) {
  const wallAbove = env.inside(tx, ty - 1) && isWall(env.tile(tx, ty - 1));
  const wallLeft = env.inside(tx - 1, ty) && isWall(env.tile(tx - 1, ty));
  for (let j = 0; j < TILE_ART; j++) {
    for (let i = 0; i < TILE_ART; i++) {
      let f = 1;
      if (wallAbove && j < 5) f *= 0.62 + j * 0.075;
      if (wallLeft && i < 3) f *= 0.78 + i * 0.07;
      if (f < 1) g.px(x + i, y + j, scaleColor(g.get(x + i, y + j) || INK, f));
    }
  }
}

// --- props -----------------------------------------------------------------

// A sprite standing on the map. `base` is the y it sorts by; `frames` holds
// sway variants (a single entry for anything rigid).
function makeProp(kind, frames, x, y, extra = {}) {
  return { kind, frames, x, y, base: y, phase: x * 0.021 + y * 0.013, ...extra };
}

function tileProp(kind, frames, tx, ty, { dx = 0, dy = 0, ...extra } = {}) {
  return makeProp(kind, frames, tx * TILE_SIZE + TILE_SIZE / 2 + dx, ty * TILE_SIZE + 36 + dy, extra);
}

function pickVariant(tx, ty, seed, n) {
  return Math.floor(pixelHash(tx, ty, seed) * n * 0.9999);
}

// Leans the part of a sprite above its base, for wind.
function swayed(grid, baseY, amount) {
  if (!amount) return grid;
  const g = new PixelGrid(grid.w, grid.h);
  for (let y = 0; y < grid.h; y++) {
    const lift = Math.max(0, (baseY - y) / baseY);
    const shift = Math.round(amount * Math.pow(lift, 1.4));
    for (let x = 0; x < grid.w; x++) {
      const c = grid.data[y * grid.w + x];
      if (c) g.px(x + shift, y, c);
    }
  }
  return g;
}

function swayFrames(key, paint, ax, ay, amounts) {
  let base = null;
  return amounts.map((amount, i) =>
    cachedFrame(`${key}:${i}`, () => {
      base = base || paint();
      return bakeFrame(swayed(base, ay, amount), ax, ay);
    })
  );
}

// A clump of foliage lit from the top left, with leaf-sized mottling.
function leafBall(g, cx, cy, rx, ry, r, seed) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      const d = dx * dx + dy * dy + (noise2(x / 1.8 + seed, y / 1.8 + seed * 3) - 0.5) * 0.36;
      if (d > 1) continue;
      let l = dx * LIGHT_X + dy * LIGHT_Y * 1.15 + Math.sqrt(Math.max(0, 1 - d)) * 0.5;
      l += (noise2(x / 1.6 + seed * 7, y / 1.4 + seed) - 0.5) * 0.75;
      g.px(x, y, r[l < -0.3 ? 0 : l < 0.08 ? 1 : l < 0.42 ? 2 : l < 0.78 ? 3 : 4]);
    }
  }
}

const BARK = ramp("#2f2026", "#4a3129", "#6a4733", "#8d6643", "#b48a5c");
const PALE_BARK = ramp("#5e5a60", "#8d8988", "#c3beb4", "#e4dfd0", "#f7f3e4");
const DEAD_BARK = ramp("#2c2830", "#443d42", "#625852", "#877a69", "#aea087");

function paintTrunk(g, cx, base, top, width, r, seed) {
  for (let y = top; y <= base; y++) {
    const flare = y > base - 3 ? y - base + 3 : 0;
    const x0 = Math.round(cx - width / 2 - flare), x1 = Math.round(cx + width / 2 + flare);
    for (let x = x0; x < x1; x++) {
      const t = (x - x0) / Math.max(1, x1 - x0);
      let i = t < 0.25 ? 3 : t < 0.65 ? 2 : 1;
      if (noise2(x * 0.9 + seed, y / 3) > 0.7) i = Math.max(0, i - 1);
      if (y < top + 4) i = Math.max(0, i - 1);
      g.px(x, y, r[i]);
    }
  }
}

const TREE_W = 44, TREE_H = 58, TREE_AX = 22, TREE_AY = 54;

const TREE_PAINTERS = {
  oak(g, r, seed) {
    paintTrunk(g, 22, 54, 34, 6, BARK, seed);
    const rng = mulberry32(seed * 977 + 5);
    leafBall(g, 22, 25, 15, 13, [r[0], r[0], r[1], r[1], r[2]], seed);
    const blobs = [[13, 28, 9, 8], [31, 28, 9, 8], [22, 33, 9, 7], [16, 17, 9, 8], [28, 18, 9, 8], [22, 24, 10, 9], [22, 12, 8, 7]];
    for (const b of blobs) b[4] = b[1] + rng() * 3;
    blobs.sort((a, b) => a[4] - b[4]);
    for (const [x, y, rx, ry] of blobs) leafBall(g, x + rng() * 4 - 2, y + rng() * 3 - 1.5, rx + rng() * 2 - 1, ry + rng() * 1.5 - 0.5, r, seed + x);
  },

  round(g, r, seed) {
    paintTrunk(g, 22, 54, 36, 5, BARK, seed);
    const rng = mulberry32(seed * 733 + 9);
    leafBall(g, 22, 26, 13, 15, [r[0], r[0], r[1], r[1], r[2]], seed);
    const blobs = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rng();
      blobs.push([22 + Math.cos(a) * 7, 26 + Math.sin(a) * 9, 7 + rng() * 2, 6.5 + rng() * 2]);
    }
    blobs.push([21, 23, 8, 8]);
    blobs.sort((a, b) => a[1] - b[1]);
    blobs.forEach(([x, y, rx, ry], i) => leafBall(g, x, y, rx, ry, r, seed + i * 3));
  },

  birch(g, r, seed) {
    const rng = mulberry32(seed * 389 + 3);
    paintTrunk(g, 22, 54, 26, 4, PALE_BARK, seed);
    for (let y = 30; y < 53; y += 4) g.rect(20 + ((y >> 2) & 1) * 2, y + Math.floor(rng() * 2), 2, 1, col("#3c3440"));
    const pale = [r[1], r[2], r[3], r[4], mixColor(r[4], WHITE, 0.25)];
    const blobs = [[22, 32, 8, 6], [15, 27, 7, 6], [29, 27, 7, 6], [17, 19, 7, 6], [27, 18, 7, 6], [22, 23, 8, 7], [22, 11, 6, 6]];
    leafBall(g, 22, 22, 10, 13, [r[0], r[1], r[1], r[2], r[2]], seed);
    blobs.forEach(([x, y, rx, ry], i) => leafBall(g, x + rng() * 3 - 1.5, y + rng() * 3 - 1.5, rx, ry, pale, seed + i * 5));
  },

  pine(g, r, seed) {
    const rng = mulberry32(seed * 541 + 7);
    paintTrunk(g, 22, 54, 40, 5, BARK, seed);
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const t = (tiers - 1 - i) / (tiers - 1); // widest tier first, the tip last
      const bottom = 16 + t * 30, height = 13 + t * 2, half = 6 + t * 10 + rng() * 1.5;
      for (let y = Math.floor(bottom - height); y <= bottom; y++) {
        const k = (y - (bottom - height)) / height;
        const reach = half * k + (k > 0.7 ? Math.sin(y * 2.1 + i) * 1.2 : 0);
        for (let x = Math.floor(22 - reach); x <= 22 + reach; x++) {
          if (y >= bottom - 1 && pixelHash(x, i, seed) < 0.45) continue;
          const side = (x - 22) / Math.max(1, reach);
          let l = 0.5 - side * 0.45 - k * 0.55 + (noise2(x / 1.7 + seed, y / 1.5 + i * 9) - 0.5) * 0.8;
          if (k > 0.85) l -= 0.3;
          g.px(x, y, r[l < -0.25 ? 0 : l < 0.12 ? 1 : l < 0.45 ? 2 : l < 0.75 ? 3 : 4]);
        }
      }
    }
  },

  willow(g, r, seed) {
    const rng = mulberry32(seed * 311 + 1);
    paintTrunk(g, 22, 54, 30, 7, BARK, seed);
    leafBall(g, 22, 19, 17, 12, r, seed);
    for (let i = 0; i < 19; i++) {
      const x = 5 + i * 1.9, len = 12 + rng() * 15, top = 16 + Math.abs(x - 22) * 0.25;
      const shade = rng();
      for (let j = 0; j < len; j++) {
        const sx = Math.round(x + Math.sin(j / 6 + i) * 0.8);
        g.px(sx, top + j, r[shade < 0.35 ? 1 : shade < 0.75 ? 2 : 3]);
        if (j % 3 === i % 3) g.px(sx + 1, top + j, r[shade < 0.5 ? 0 : 3]);
      }
    }
    leafBall(g, 19, 13, 11, 7, r, seed + 4);
  },

  dead(g, r, seed) {
    const rng = mulberry32(seed * 197 + 13);
    paintTrunk(g, 22, 54, 28, 6, DEAD_BARK, seed);
    const branch = (x, y, angle, len, thick) => {
      const ex = x + Math.cos(angle) * len, ey = y + Math.sin(angle) * len;
      g.line(x, y, ex, ey, DEAD_BARK[thick > 1 ? 2 : 1], thick);
      if (thick > 1) g.line(x - 1, y, ex - 1, ey, DEAD_BARK[3]);
      if (len < 5) return;
      branch(ex, ey, angle - 0.35 - rng() * 0.5, len * 0.68, Math.max(1, thick - 1));
      branch(ex, ey, angle + 0.3 + rng() * 0.5, len * 0.62, Math.max(1, thick - 1));
    };
    branch(21, 31, -Math.PI / 2 - 0.5, 12, 3);
    branch(23, 30, -Math.PI / 2 + 0.45, 13, 3);
    branch(20, 38, -Math.PI + 0.5, 8, 2);
  },

  thorn(g, r, seed) {
    const rng = mulberry32(seed * 811 + 2);
    TREE_PAINTERS.dead(g, r, seed + 40);
    const blobs = [[14, 20, 8, 6], [30, 19, 8, 6], [22, 12, 9, 6], [23, 24, 8, 5]];
    blobs.forEach(([x, y, rx, ry], i) => leafBall(g, x + rng() * 3 - 1.5, y + rng() * 2, rx, ry, r, seed + i));
    for (let i = 0; i < 9; i++) g.rect(10 + Math.floor(rng() * 24), 10 + Math.floor(rng() * 18), 1, 2, col("#d8c7a0"));
  },
};

const TREE_VARIANTS = 6;
const STAND_TILES = new Set([TILE.TREE, TILE.DEAD_TREE, TILE.THICKET]);
// Painters in need of more room than TREE_W x TREE_H: [w, h, ax, ay].
const TREE_SIZES = {};

function treeFrames(kind, leafRamp, rampKey, variant) {
  const [w, h, ax, ay] = TREE_SIZES[kind] || [TREE_W, TREE_H, TREE_AX, TREE_AY];
  return swayFrames(`tree:${kind}:${rampKey}:${variant}`, () => {
    const g = new PixelGrid(w, h);
    TREE_PAINTERS[kind](g, leafRamp, variant * 7 + 11);
    return (variant & 1 ? g.flipped() : g).outline();
  }, ax, ay, [-1.4, 0, 1.4]);
}

// Deep in a stand, a tree's shadow only ever falls on other trees.
function hemmedIn(env, tx, ty) {
  let near = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (STAND_TILES.has(env.tile(tx + dx, ty + dy))) near += 1;
  return near >= 8;
}

function treeProp(tx, ty, env, forcedKind) {
  const themeId = env.theme(tx, ty), theme = ZONE_THEMES[themeId];
  // Species drift in groves instead of alternating tile by tile.
  const grove = noise2(tx / 4.2 + 19, ty / 4.2 + 44) * 0.75 + pixelHash(tx, ty, 400) * 0.25;
  const kind = forcedKind || theme.trees[Math.floor(grove * theme.trees.length * 0.999)];
  const li = Math.floor((noise2(tx / 5 + 3, ty / 5 + 9) * 0.6 + pixelHash(tx, ty, 401) * 0.4) * theme.leaves.length * 0.999);
  const variant = pickVariant(tx, ty, 402, TREE_VARIANTS);
  const bare = kind === "dead", size = TREE_SIZES[kind];
  return tileProp("tree", treeFrames(kind, theme.leaves[li], bare ? "bare" : `${themeId}${li}`, variant), tx, ty, {
    dx: Math.round((pixelHash(tx, ty, 403) - 0.5) * 6) * 2,
    dy: Math.round((pixelHash(tx, ty, 404) - 0.7) * 5) * 2,
    shadow: bare ? 9 : 14,
    canopy: bare ? { x: -26, y: -88, w: 52, h: 80 } : size ? { x: -size[2] * ART + 10, y: -size[3] * ART + 8, w: size[0] * ART - 20, h: size[3] * ART - 40 } : { x: -30, y: -96, w: 60, h: 68 },
    leaf: bare ? null : theme.leaves[li],
    tile: ty * env.cols + tx,
    noShadow: hemmedIn(env, tx, ty),
  });
}

function paintRock(variant, mossy) {
  const g = new PixelGrid(26, 22), r = STONE_RAMP;
  const rng = mulberry32(variant * 91 + 4);
  g.ball(9 + rng() * 2, 14, 7, 6, r, 0.25, variant);
  g.ball(16, 12 - rng() * 2, 7.5, 8, r, 0.25, variant + 9);
  if (variant % 2) g.ball(20, 16, 4.5, 4, r, 0.2, variant + 3);
  g.line(14, 8, 16, 13, r[1]);
  g.line(16, 13, 14, 16, r[1]);
  g.rect(3, 20, 20, 2, 0);
  if (mossy) {
    for (let i = 0; i < 22; i++) {
      const x = 4 + Math.floor(rng() * 18), y = 4 + Math.floor(rng() * 9);
      if (g.get(x, y) && !g.get(x, y - 3)) g.rect(x, y, 2, 1, rng() < 0.5 ? col("#5f8a4a") : col("#7fa656"));
    }
  }
  return g.outline();
}

function paintBush(r, variant) {
  const g = new PixelGrid(28, 22);
  const rng = mulberry32(variant * 57 + 6);
  leafBall(g, 8, 14, 6.5, 6, r, variant);
  leafBall(g, 20, 14, 6.5, 6, r, variant + 2);
  leafBall(g, 14, 10, 8, 7, r, variant + 5);
  leafBall(g, 14, 16, 8, 5, r, variant + 8);
  g.rect(2, 20, 24, 2, 0);
  for (let i = 0; i < 8; i++) {
    const x = 5 + Math.floor(rng() * 18), y = 7 + Math.floor(rng() * 11);
    if (!g.get(x, y) || !g.get(x + 1, y + 1)) continue;
    g.rect(x, y, 2, 2, col("#b8375e"));
    g.px(x, y, col("#f08aa0"));
  }
  return g.outline();
}

// One row of blades; `bend` pushes the tips sideways.
function paintTallgrass(r, variant, bend) {
  const g = new PixelGrid(28, 21);
  const rng = mulberry32(variant * 131 + 17);
  for (let i = 0; i < 17; i++) {
    const foot = 20 - Math.floor(rng() * 5), x = 3 + rng() * 21, h = 7 + rng() * 8, lean = (rng() - 0.5) * 3 + bend * (0.7 + rng() * 0.5);
    const tone = rng();
    for (let j = 0; j < h; j++) {
      const t = j / h;
      const c = t < 0.3 ? r[0] : t < 0.65 ? r[tone < 0.5 ? 1 : 2] : r[tone < 0.4 ? 2 : tone < 0.85 ? 3 : 4];
      g.px(x + lean * t * t, foot - j, c);
      if (t < 0.45) g.px(x + 1 + lean * t * t, foot - j, r[t < 0.25 ? 0 : 1]);
    }
    if (tone > 0.9) g.px(x + lean, foot - h, col("#d9c98a"));
  }
  return g;
}

// A crown of arching fronds.
function paintFern(r, variant, bend) {
  const g = new PixelGrid(36, 22), rng = mulberry32(variant * 149 + 23), count = 7 + (variant % 3);
  const fronds = Array.from({ length: count }, (_, i) => ({ a: -Math.PI * (0.06 + (0.88 * i) / (count - 1)) + (rng() - 0.5) * 0.2, len: 13 + rng() * 4, tone: rng() }));
  fronds.sort((p, q) => Math.abs(Math.cos(p.a)) - Math.abs(Math.cos(q.a)));
  for (const { a, len, tone } of fronds) {
    const side = Math.cos(a);
    for (let k = 1; k <= len; k += 0.5) {
      const t = k / len, x = 18 + side * k * 1.05 + bend * 0.7 * t * t, y = 19 + Math.sin(a) * k * 0.95 + t * t * 7;
      const leaf = Math.round(3 * Math.sin(Math.min(1, t * 1.1 + 0.18) * Math.PI));
      for (let s = 1; s <= leaf; s++) {
        g.px(x - side * s * 0.6, y + s, r[Math.floor(k) % 2 ? 1 : 2]);
        g.px(x - side * s * 0.6, y - s, r[Math.floor(k) % 2 ? 2 : tone < 0.5 ? 3 : 4]);
      }
      g.px(x, y, r[t < 0.3 ? 1 : 3]);
    }
  }
  return g;
}

const GRASS_BENDS = [-7, -4, -1.6, 0, 1.6, 4, 7];

function tallgrassProp(tx, ty, env) {
  const themeId = floraTheme(env, tx, ty), r = ZONE_THEMES[themeId].grass;
  const fern = ZONE_THEMES[themeId].undergrowth === "fern";
  const rows = [0, 1].map((row) => {
    const v = pickVariant(tx, ty, 420 + row, 5), ferny = fern && pixelHash(tx, ty, 422 + row) < 0.5;
    const frames = GRASS_BENDS.map((bend, i) => cachedFrame(`tg:${themeId}:${v}:${i}:${ferny}`, () => (ferny ? bakeFrame(paintFern(r, v, bend), 18, 20) : bakeFrame(paintTallgrass(r, v, bend), 14, 18))));
    return makeProp("grass", frames, tx * TILE_SIZE + 20 + (ferny ? Math.round((pixelHash(tx, ty, 424 + row) - 0.5) * 9) * ART : 0), ty * TILE_SIZE + (row ? 40 : 22), { phase: tx * 0.7 + ty * 0.45 + row * 0.5 });
  });
  rows[0].next = rows[1];
  return rows[0];
}

function paintFlowerClump(petal, variant, r) {
  const g = new PixelGrid(20, 18);
  const rng = mulberry32(variant * 43 + 2);
  const p = rampFrom(petal, 5);
  for (const [x, y] of [[4, 9], [10, 5], [15, 8], [8, 11]]) {
    const sx = x + Math.floor(rng() * 2), sy = y + Math.floor(rng() * 2);
    g.line(sx, sy + 2, sx + (sx < 10 ? 1 : -1), 16, r[0]);
    g.px(sx + 1, sy + 5, r[3]);
    g.px(sx - 1, sy + 6, r[3]);
    g.stamp(sx - 2, sy - 1, [".ll..", "llmm.", "lmcmm", ".mmmd", "..dd."], { l: p[4], m: p[3], d: p[1], c: col("#f2c14a") });
  }
  g.rect(5, 15, 10, 1, r[1]);
  g.rect(4, 16, 12, 1, r[0]);
  return g.outline();
}

function paintHerb(variant, r) {
  const g = new PixelGrid(20, 18);
  const leaf = ramp("#1f5c3a", "#2f8048", "#55a857", "#8fd36a");
  [[3, 7], [6, 3], [10, 2], [14, 4], [17, 8]].forEach(([x1, y1], i) => {
    g.line(10, 16, x1, y1, leaf[1]);
    g.ball(x1 * 0.75 + 2.5, y1 * 0.75 + 4, 2.6, 3.2, leaf, 0.2, i + variant);
  });
  for (const [x, y] of [[4, 5], [10, 1], [15, 3]]) {
    g.rect(x, y, 2, 2, col("#e0474f"));
    g.px(x, y, col("#ffb0a0"));
  }
  g.rect(6, 16, 8, 1, r[0]);
  return g.outline();
}

function paintMoonleaf(glow) {
  const g = new PixelGrid(20, 20);
  const leaf = glow ? ramp("#4a8fa6", "#7cc4c9", "#bff0e6", "#f2fffb") : ramp("#3d7a94", "#66aeb9", "#a5e0dc", "#e2fbf6");
  const stem = col("#3f6f66");
  g.line(10, 18, 10, 6, stem);
  g.line(10, 13, 5, 10, stem);
  g.line(10, 11, 15, 8, stem);
  // Crescent leaves.
  for (const [x, y, s] of [[5, 8, 1], [15, 6, -1], [10, 4, 1]]) {
    for (let j = -4; j <= 4; j++) {
      for (let i = -4; i <= 4; i++) {
        const inner = (i - 2 * s) * (i - 2 * s) + j * j;
        if (i * i + j * j <= 14 && inner > 9) g.px(x + i, y + j, leaf[Math.max(0, Math.min(3, 2 - Math.round((i * -s + j) / 3)))]);
      }
    }
  }
  return g.outline(glow ? col("#1f4a5e") : "auto");
}

// The waystone arch, standing at the back of its tile so whoever steps onto
// the shrine is framed by it. The veil inside it turns through six frames.
function paintShrineArch(n) {
  const g = new PixelGrid(48, 58), r = ramp("#3a3550", "#544d6e", "#746c8e", "#9a92ae", "#c6bfd0");
  const phase = (n / 6) * Math.PI * 2;
  for (let y = 14; y < 54; y++) {
    for (let x = 14; x < 34; x++) {
      const dx = (x - 23.5) / 10, dy = (y - 30) / 22;
      const v = Math.sin(Math.atan2(dy, dx) * 3 + Math.hypot(dx, dy) * 7 - phase) * 0.5 + 0.5;
      g.px(x, y, v > 0.82 ? col("#fff2c8") : v > 0.55 ? col("#e6b8f0") : v > 0.28 ? col("#9a6fd8") : col("#5a3f9e"));
    }
  }
  const block = (x, y, w, h, s) => {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const edge = i === 0 || j === 0 ? 3 : i === w - 1 || j === h - 1 ? 0 : noise2((x + i) / 3 + s, (y + j) / 3) > 0.6 ? 1 : 2;
        g.px(x + i, y + j, r[edge]);
      }
    }
  };
  for (let i = 0; i < 4; i++) {
    block(6, 18 + i * 9, 8, 9, i);
    block(34, 18 + i * 9, 8, 9, i + 7);
  }
  block(4, 52, 12, 5, 3);
  block(32, 52, 12, 5, 4);
  block(3, 9, 42, 9, 11);
  block(10, 3, 28, 6, 12);
  for (const [x, y] of [[9, 23], [9, 41], [37, 32], [37, 50]]) g.stamp(x, y, ["r.r", ".r.", "r.r"], { r: n % 3 ? col("#ffd987") : col("#fff0bf") });
  g.stamp(21, 5, ["..rr..", ".r..r.", "r.rr.r", ".r..r.", "..rr.."], { r: col("#ffe08a") });
  for (let i = 0; i < 40; i++) {
    const x = 3 + Math.floor(pixelHash(i, 1, 9) * 42), y = 3 + Math.floor(pixelHash(i, 2, 9) * 50);
    if (r.includes(g.get(x, y))) g.rect(x, y, 2, 1, col(i % 2 ? "#5c8a63" : "#79a873"));
  }
  return g.outline();
}

function flatShrine(g, x, y, tx, ty, env) {
  flatGrass(g, x, y, tx, ty, env);
  const cx = x + 10, cy = y + 11, r = STONE_RAMP;
  for (let j = -16; j <= 16; j++) {
    for (let i = -24; i <= 24; i++) {
      const d = Math.hypot(i / 24, j / 15);
      if (d > 1) continue;
      const ring = Math.floor(d * 4), seg = Math.floor(((Math.atan2(j / 15, i / 24) + Math.PI) / (Math.PI * 2)) * (6 + ring * 3) + ring * 0.4);
      const edge = d * 4 - ring < 0.16 || d > 0.92;
      let c = edge ? r[1] : pixelHash(ring, seg, 88) < 0.4 ? r[2] : r[3];
      if (pixelHash(tx * TILE_ART + i, ty * TILE_ART + j, 89) < 0.06) c = col("#5c8a63");
      if (ring === 2 && !edge && pixelHash(seg, 5, 90) < 0.45 && Math.abs(d * 4 - 2.5) < 0.18) c = col("#e8c97a");
      g.px(cx + i, cy + j, c);
    }
  }
}

// --- buildings -------------------------------------------------------------
// A solid block of ROOF/WALL/DOOR tiles out in the open is drawn as one house
// across the whole footprint rather than tile by tile, and a block of crypt
// wall with stairs in it as a mausoleum.

const DOOR_TILES = new Set([TILE.DOOR, TILE.HOUSE_DOOR, TILE.CRYPT_STAIRS]);
const BUILDING_TILES = new Set([TILE.ROOF, TILE.WALL, TILE.DOOR, TILE.HOUSE_DOOR, TILE.CRYPT_WALL, TILE.CRYPT_STAIRS].filter((t) => t !== undefined));

function isBuildingTile(tile) {
  return BUILDING_TILES.has(tile);
}

function findBuildings(env) {
  if (env.buildings) return env.buildings;
  env.buildings = [];
  const seen = new Uint8Array(env.rows * env.cols);
  for (let y = 0; y < env.rows; y++) {
    for (let x = 0; x < env.cols; x++) {
      if (seen[y * env.cols + x] || !isBuildingTile(env.tile(x, y))) continue;
      const stack = [[x, y]], b = { x0: x, y0: y, x1: x, y1: y, n: 0, roof: false, doors: [] };
      seen[y * env.cols + x] = 1;
      while (stack.length) {
        const [cx, cy] = stack.pop(), t = env.tile(cx, cy);
        b.n++;
        b.x0 = Math.min(b.x0, cx);
        b.x1 = Math.max(b.x1, cx);
        b.y0 = Math.min(b.y0, cy);
        b.y1 = Math.max(b.y1, cy);
        if (t === TILE.ROOF) b.roof = true;
        if (t === TILE.CRYPT_STAIRS) b.tomb = true;
        if (DOOR_TILES.has(t)) b.doors.push(cx);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (!env.inside(nx, ny) || seen[ny * env.cols + nx] || !isBuildingTile(env.tile(nx, ny))) continue;
          seen[ny * env.cols + nx] = 1;
          stack.push([nx, ny]);
        }
      }
      b.w = b.x1 - b.x0 + 1;
      b.h = b.y1 - b.y0 + 1;
      b.door = b.doors.length ? b.doors[0] - b.x0 : -1;
      if ((b.roof || b.tomb) && b.n === b.w * b.h && b.w >= 2 && b.h >= 2) env.buildings.push(b);
    }
  }
  return env.buildings;
}

function buildingAt(env, x, y) {
  return findBuildings(env).find((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) || null;
}

// Columns of a house front that carry a window.
function windowColumns(b) {
  const out = [];
  for (let c = 0; c < b.w; c++) {
    if (c === b.door) continue;
    if (b.door >= 0 && b.w > 3 && Math.abs(c - b.door) === 1) continue;
    out.push(c);
  }
  return out;
}

const ROOF_RAMPS = [
  ramp("#4a1f2a", "#6e2c30", "#943e36", "#b8573f", "#d98154"),
  ramp("#26304a", "#354562", "#475d7c", "#617b97", "#8aa3b4"),
  ramp("#4a3520", "#6e4f28", "#957035", "#bb9446", "#dcbd6a"),
  ramp("#25443a", "#335c48", "#457858", "#5f966a", "#8bb884"),
];

const ROOF_RISE = 16; // art px the roof stands above its top tile
const HOUSE_PAD = 5;
const DORMER_UP = 34; // art px from the eave up to a dormer's peak
const PLASTER_RAMP = ramp("#8f7c62", "#b8a282", "#d3bf9c", "#e4d5b4", "#f3e9cf");
const HOUSE_WALLS = ["logs", "plaster", "stone"];

// What each building is made of comes from where it stands, so no two on a
// street need match and each stays the same from visit to visit.
function housePlan(b, home) {
  const spare = [];
  const panes = windowColumns(b);
  for (let c = 0; c < b.w; c++) if (c !== b.door && !panes.includes(c)) spare.push(c);
  return {
    wall: home ? "logs" : HOUSE_WALLS[(b.x0 * 7 + b.y0 * 3) % HOUSE_WALLS.length],
    dormer: b.w >= 4 && b.h >= 3 ? 1 + pickVariant(b.x0, b.y0, 64, b.w - 3) : -1,
    ivy: home ? -1 : pickVariant(b.x0, b.y0, 65, 3) - 1, // left corner, none, right corner
    clutter: spare.map((c) => [c, ["barrel", "logs", "pot"][pickVariant(b.x0 + c, b.y0, 66, 3)]]),
    seed: b.x0 * 31 + b.y0,
  };
}

function houseWallColor(kind, x, y, up, style, W) {
  const row = Math.floor(up / 5), k = up - row * 5;
  if (kind === "logs") {
    const logs = WALL_STYLES.wood.face;
    return k === 4 ? logs[3] : k === 0 ? logs[0] : noise2(x / 7 + row * 5, row * 2.3 + style) > 0.6 ? logs[1] : logs[2];
  }
  if (kind === "stone") {
    const r = STONE_RAMP, sx = Math.floor((x + (row & 1) * 4) / 8), lx = x + (row & 1) * 4 - sx * 8;
    if (k === 0 || lx === 0) return r[1];
    const tone = pixelHash(sx, row, 67 + style);
    return k === 4 ? r[4] : mixColor(r[tone < 0.3 ? 2 : 3], PLASTER_RAMP[2], 0.18);
  }
  // Plaster between dark timbers, with a brace in every other bay.
  const beam = ramp("#33211a", "#4a3022", "#63432e"), lx = x % TILE_ART, rise = up % 14;
  if (lx < 2) return beam[lx === 0 ? 2 : 1];
  if (rise < 2 || up > 20) return beam[rise === 1 ? 2 : 1];
  if (Math.floor(x / TILE_ART) % 2 === 0 && x > TILE_ART && x < W - TILE_ART && Math.abs(lx - rise * 1.3) < 1.3) return beam[1];
  const v = noise2(x / 6 + style * 9, up / 5);
  return PLASTER_RAMP[v < 0.3 ? 2 : v > 0.72 ? 4 : 3];
}

function paintDormer(g, x, y, style, lit) {
  const r = ROOF_RAMPS[style];
  for (let i = 0; i < 9; i++) g.rect(x + 9 - i - 1, y + i, i * 2 + 2, 1, r[i % 3 === 2 ? 0 : 3]);
  for (let i = 0; i < 10; i++) for (const [sx, c] of [[x + 8 - i, r[4]], [x + 9 + i, r[1]]]) g.px(sx, y + i, c);
  g.rect(x + 2, y + 9, 14, 12, WALL_STYLES.wood.face[1]);
  g.rect(x + 2, y + 9, 1, 12, WALL_STYLES.wood.face[3]);
  paintWindow(g, x + 5, y + 10, 8, 7, lit);
  g.rect(x + 1, y + 21, 17, 1, r[0]);
  g.rect(x + 18, y + 11, 3, 10, scaleColor(r[1], 0.8));
}

function paintClutter(g, kind, x, bottom) {
  const wood = WALL_STYLES.wood.face;
  if (kind === "barrel") {
    for (let j = 0; j < 13; j++) {
      const half = 5 + (j > 2 && j < 10 ? 1 : 0);
      for (let i = -half; i < half; i++) g.px(x + i, bottom - 13 + j, j === 2 || j === 9 ? STONE_RAMP[1] : i < -2 ? wood[3] : i < 2 ? wood[2] : wood[1]);
    }
    g.rect(x - 5, bottom - 13, 10, 1, wood[0]);
    g.rect(x - 4, bottom - 12, 8, 1, WATER_RAMP[3]);
  } else if (kind === "logs") {
    for (const [i, j] of [[-6, 0], [-1, 0], [4, 0], [-3, 1], [2, 1], [0, 2]]) {
      g.ellipse(x + i, bottom - 3 - j * 4, 2.6, 2.4, wood[0]);
      g.ellipse(x + i, bottom - 3 - j * 4, 1.8, 1.6, col("#c99a63"));
      g.px(x + i, bottom - 3 - j * 4, wood[1]);
    }
  } else {
    g.rect(x - 4, bottom - 6, 8, 6, col("#a8553a"));
    g.rect(x - 5, bottom - 7, 10, 2, col("#c97350"));
    for (let i = 0; i < 9; i++) g.px(x - 4 + (i * 5) % 9, bottom - 8 - ((i * 7) % 5), col(["#4f8f45", "#6bb055", "#e9707c", "#f3d35e"][i % 4]));
  }
}

// Leaves climbing a corner and spilling over the eave.
function paintIvy(g, side, W, bottom, top, seed) {
  const x0 = side < 0 ? HOUSE_PAD : HOUSE_PAD + W - 1, greens = [col("#2f5c30"), col("#3f7a3f"), col("#5a9a4d"), col("#7fb95c")];
  for (let y = bottom - 1; y > top; y--) {
    const reach = (4 + 9 * noise2(y / 7, seed)) * (1 - ((bottom - y) / (bottom - top)) * 0.55);
    for (let i = 0; i < reach; i++) {
      const x = x0 - side * i, h = pixelHash(x, y, seed);
      if (h < 0.16 + (i / reach) * 0.4) continue;
      g.px(x, y, greens[h > 0.9 ? 3 : h > 0.66 ? 2 : i < reach * 0.4 ? 1 : 0]);
    }
  }
}

function paintHouse(b, style, lit, plan) {
  const W = b.w * TILE_ART, H = b.h * TILE_ART, pad = HOUSE_PAD;
  const g = new PixelGrid(W + pad * 2, H + ROOF_RISE + 10);
  const oy = ROOF_RISE + 8; // art y of the footprint's top edge
  const wallTop = oy + H - 28, bottom = oy + H;
  const logs = WALL_STYLES.wood.face;
  // The wall, on a stone footing.
  for (let y = wallTop; y < bottom; y++) {
    for (let x = pad; x < pad + W; x++) {
      let c = houseWallColor(plan.wall, x - pad, y, bottom - 5 - y, style, W);
      if (y >= bottom - 4) c = (x + (y >= bottom - 2 ? 3 : 0)) % 7 === 0 ? STONE_RAMP[0] : y === bottom - 4 ? STONE_RAMP[4] : STONE_RAMP[2];
      if (y < wallTop + 5) c = scaleColor(c, 0.62);
      g.px(x, y, c);
    }
  }
  const post = plan.wall === "stone" ? STONE_RAMP : logs;
  for (const x of [pad, pad + W - 4]) {
    for (let y = wallTop; y < bottom - 4; y++) for (let i = 0; i < 4; i++) g.px(x + i, y, i === 0 ? post[3] : i === 3 ? post[0] : post[2]);
  }
  for (const [c, kind] of plan.clutter) paintClutter(g, kind, pad + c * TILE_ART + (c < b.door ? 7 : 14), bottom);

  for (const c of windowColumns(b)) {
    const x = pad + c * TILE_ART + 5;
    paintWindow(g, x, wallTop + 9, 10, 9, lit);
    // Shutters and a flower box.
    for (const sx of [x - 4, x + 11]) {
      g.rect(sx, wallTop + 8, 3, 11, ROOF_RAMPS[style][2]);
      g.rect(sx, wallTop + 8, 3, 1, ROOF_RAMPS[style][4]);
      g.rect(sx, wallTop + 13, 3, 1, ROOF_RAMPS[style][1]);
    }
    g.rect(x - 1, wallTop + 20, 12, 3, logs[1]);
    g.rect(x - 1, wallTop + 20, 12, 1, logs[3]);
    for (let i = 0; i < 6; i++) g.px(x + i * 2, wallTop + 19, col("#4f8f45"));
    for (let i = 0; i < 6; i++) g.px(x + i * 2 - 1 + (i & 1), wallTop + 19 - (i & 1), col(["#e9707c", "#f3d35e", "#f2f0e2"][i % 3]));
  }
  if (b.door >= 0) {
    const x = pad + b.door * TILE_ART + 3, y = bottom - 21;
    g.rect(x - 2, y - 2, 18, 23, logs[0]);
    g.rect(x - 1, y - 1, 16, 1, logs[3]);
    for (let j = 0; j < 20; j++) {
      for (let i = 0; i < 14; i++) {
        if (j < 3 && (i < 3 - j || i > 10 + j)) continue;
        g.px(x + i, y + j, i % 5 === 4 ? col("#4b2f22") : i % 5 === 0 ? col("#a87245") : col("#8a5a38"));
      }
    }
    g.rect(x, y + 5, 14, 1, col("#3a3540"));
    g.rect(x, y + 14, 14, 1, col("#3a3540"));
    g.rect(x + 11, y + 10, 2, 2, col("#f2cf6a"));
    g.rect(x - 3, bottom - 2, 20, 1, STONE_RAMP[3]);
    g.rect(x - 3, bottom - 1, 20, 1, STONE_RAMP[1]);
    // Lantern beside the frame.
    g.rect(x + 17, y + 3, 3, 4, lit ? col("#ffe08a") : col("#c9a552"));
    g.rect(x + 17, y + 2, 3, 1, INK);
  }

  // Shingled roof with a ridge cap, overhanging the wall on all sides.
  const r = ROOF_RAMPS[style], roofTop = oy - ROOF_RISE, eave = wallTop + 4;
  for (let y = roofTop; y < eave; y++) {
    const t = (y - roofTop) / (eave - roofTop);
    const inset = Math.round((1 - t) * 7) - pad;
    for (let x = pad + inset; x < pad + W - inset; x++) {
      const row = Math.floor((y - roofTop) / 5), k = (y - roofTop) % 5;
      const off = (row & 1) * 4, sx = Math.floor((x + off) / 8), lx = x + off - sx * 8;
      const tone = pixelHash(sx, row, 50 + style);
      let i = tone < 0.22 ? 1 : tone > 0.88 ? 3 : 2;
      if (k === 4) i = 0;
      else if (k === 0) i = Math.min(4, i + 1);
      if (lx === 0 && k > 0) i = Math.max(0, i - 1);
      let c = r[i];
      if (t > 0.9) c = scaleColor(c, 0.85);
      if (tone > 0.95 && k < 3) c = mixColor(c, col("#5f8a4a"), 0.5);
      g.px(x, y, c);
    }
  }
  g.rect(pad + 6, roofTop - 2, W - 12, 3, r[3]);
  g.rect(pad + 6, roofTop - 2, W - 12, 1, r[4]);
  g.rect(pad + 6, roofTop + 1, W - 12, 1, r[0]);
  g.rect(0, eave - 1, W + pad * 2, 1, r[0]);
  if (plan.dormer >= 0) paintDormer(g, pad + plan.dormer * TILE_ART, eave - DORMER_UP, style, lit);
  if (plan.ivy) paintIvy(g, plan.ivy, W, bottom, eave - 14, plan.seed);

  // Chimney.
  const chx = pad + W - 22;
  for (let y = roofTop - 6; y < roofTop + 10; y++) {
    for (let i = 0; i < 9; i++) {
      const row = Math.floor((y - roofTop + 6) / 3), k = (y - roofTop + 6) % 3;
      g.px(chx + i, y, k === 2 || (i + (row & 1) * 2) % 4 === 0 ? STONE_RAMP[0] : i < 3 ? STONE_RAMP[4] : i < 6 ? STONE_RAMP[3] : STONE_RAMP[2]);
    }
  }
  g.rect(chx - 1, roofTop - 8, 11, 2, STONE_RAMP[4]);
  g.rect(chx - 1, roofTop - 6, 11, 1, STONE_RAMP[1]);
  g.rect(chx + 2, roofTop - 8, 5, 1, INK);
  return g.outline();
}

// Gabled stone tomb with a stair going down between two columns.
function paintMausoleum(b) {
  const W = b.w * TILE_ART, H = b.h * TILE_ART, pad = HOUSE_PAD, r = STONE_RAMP;
  const g = new PixelGrid(W + pad * 2, H + ROOF_RISE + 10);
  const bottom = ROOF_RISE + 8 + H, wallTop = bottom - 40, mid = pad + W / 2;
  const block = (x, y, x0, y0, bw, bh) => {
    const row = Math.floor((y - y0) / bh), off = (row & 1) * (bw >> 1), k = (y - y0) - row * bh;
    const cx = Math.floor((x - x0 + off) / bw), lx = x - x0 + off - cx * bw;
    if (k === bh - 1 || lx === bw - 1) return r[0];
    if (k === 0 || lx === 0) return r[3];
    return pixelHash(cx, row, 61) < 0.35 ? r[1] : r[2];
  };
  // Slab roof, seen from above, then the front with its gable.
  for (let y = 6; y < wallTop + 2; y++) {
    for (let x = pad; x < pad + W; x++) {
      const c = block(x, y, pad, 6, 16, 8);
      g.px(x, y, Math.abs(x - mid) < 3 ? r[4] : x < mid ? c : scaleColor(c, 0.82));
    }
  }
  for (let y = wallTop; y < bottom; y++) for (let x = pad; x < pad + W; x++) g.px(x, y, block(x, y, pad, wallTop, 12, 7));
  for (let i = 0; i < 16; i++) {
    const half = (W / 2 + 4) * (1 - i / 16);
    g.rect(Math.round(mid - half), wallTop + 2 - i, Math.round(half * 2), 1, i === 0 || i === 15 ? r[0] : r[3]);
    g.rect(Math.round(mid - half), wallTop + 2 - i, 3, 1, r[4]);
    g.rect(Math.round(mid + half) - 3, wallTop + 2 - i, 3, 1, r[1]);
  }
  g.rect(pad - 3, wallTop + 3, W + 6, 3, r[4]);
  g.rect(pad - 3, wallTop + 6, W + 6, 2, r[1]);
  g.stamp(mid - 5, wallTop - 8, ["..wwwwww..", ".wwwwwwww.", ".wddwwddw.", ".wddwwddw.", ".wwwddwww.", "..wwwwww..", "...w.ww..."], { w: PALE_RAMP[4], d: INK });
  // Doorway and the steps sinking into it.
  const dx = pad + b.door * TILE_ART;
  g.rect(dx - 1, bottom - 30, 22, 30, r[0]);
  for (let y = 0; y < 28; y++) for (let x = 0; x < 18; x++) if (y > 5 || Math.hypot(x - 8.5, y - 9) < 9.5) g.px(dx + 1 + x, bottom - 28 + y, col("#0a0812"));
  for (let i = 0; i < 5; i++) {
    g.rect(dx + 1, bottom - 4 - i * 4, 18, 3, CRYPT_RAMP[Math.max(0, 4 - i)]);
    g.rect(dx + 1, bottom - 1 - i * 4, 18, 1, col("#0a0812"));
  }
  for (const x of [dx - 9, dx + 21]) {
    for (let y = bottom - 31; y < bottom; y++) for (let i = 0; i < 8; i++) g.px(x + i, y, r[i < 2 ? 4 : i < 5 ? 3 : i < 7 ? 2 : 1]);
    g.rect(x - 1, bottom - 32, 10, 3, r[4]);
    g.rect(x - 1, bottom - 3, 10, 3, r[2]);
  }
  for (let i = 0; i < 70; i++) {
    const x = pad + Math.floor(pixelHash(i, 1, 63) * W), y = 8 + Math.floor(pixelHash(i, 2, 63) * (H + 8));
    if (g.get(x, y) && g.get(x, y) !== col("#0a0812")) g.rect(x, y, 2, 1, col(i % 2 ? "#4f7455" : "#6b9366"));
  }
  return g.outline();
}

// landmark kind -> { roof, plan(b), front(g, b, lit) }: public houses, dressed
// to be told apart from the homes around them (scenery.js).
const HOUSE_TRADES = {};

function houseTrade(location, b) {
  const mark = REGIONS[location] && REGIONS[location].landmarks.find((l) => HOUSE_TRADES[l.kind] && l.x >= b.x0 && l.x <= b.x1 && l.y >= b.y0 && l.y <= b.y1);
  return mark ? HOUSE_TRADES[mark.kind] : null;
}

// The whole house hangs off its bottom-left tile; the rest report "nothing".
function buildingPropAt(env, x, y) {
  const b = buildingAt(env, x, y);
  if (!b || x !== b.x0 || y !== b.y1) return null;
  const left = b.x0 * TILE_SIZE, bottom = (b.y1 + 1) * TILE_SIZE;
  if (b.tomb) {
    const frame = cachedFrame(`tomb:${b.w}:${b.h}:${b.door}`, () => bakeFrame(paintMausoleum(b), HOUSE_PAD, ROOF_RISE + 8 + b.h * TILE_ART));
    return makeProp("house", [frame], left, bottom, { base: b.y1 * TILE_SIZE + 4, width: b.w * TILE_SIZE, windows: [] });
  }
  const { location } = env.state;
  const isHome = location === "outer_forest" && b.x0 === HOME_EXTERIOR.x0 && b.y0 === HOME_EXTERIOR.y0;
  const trade = houseTrade(location, b);
  const style = isHome ? 0 : trade ? trade.roof : 1 + pickVariant(b.x0, b.y0, 60, ROOF_RAMPS.length - 1);
  const plan = { ...housePlan(b, isHome), ...(trade && trade.plan(b)) };
  const frames = [false, true].map((lit) => cachedFrame(`house:${location}:${b.w}:${b.h}:${b.door}:${style}:${plan.seed}:${lit}`, () => {
    const g = paintHouse(b, style, lit, plan);
    if (trade) trade.front(g, b, lit);
    return bakeFrame(g, HOUSE_PAD, ROOF_RISE + 8 + b.h * TILE_ART);
  }));
  const panes = windowColumns(b).map((c) => ({ x: left + c * TILE_SIZE + 20, y: bottom - 29, w: 20, h: 18, ground: bottom }));
  // The eave is 24 art px above the ground line.
  if (plan.dormer >= 0) panes.push({ x: left + (plan.dormer * TILE_ART + 9) * ART, y: bottom - (24 + DORMER_UP - 13.5) * ART, w: 16, h: 14 });
  return makeProp("house", frames, left, bottom, {
    // Sorted by the top of the front row: a door tile can be stood in.
    base: b.y1 * TILE_SIZE + 4,
    width: b.w * TILE_SIZE,
    chimney: { x: left + b.w * TILE_SIZE - 35, y: b.y0 * TILE_SIZE - ROOF_RISE * ART - 18 },
    windows: panes,
    lantern: b.door >= 0 ? { x: left + b.door * TILE_SIZE + 43, y: bottom - 33 } : null,
  });
}

// --- the built-in tiles ----------------------------------------------------

// Tiles whose light reaches the view before they do.
const GLOWING_TILES = new Set([TILE.SHRINE, TILE.MOONLEAF, TILE.GLOWCAP, TILE.BRAZIER].filter((t) => t !== undefined));
// Tiles whose art spreads further than a tree's.
const SPREADING_TILES = new Set();

const isWallTile = (t) => t === TILE.WALL || t === TILE.ROOF || t === TILE.DOOR || t === TILE.CRYPT_WALL || t === TILE.CRYPT_GATE;

registerTile(TILE.GRASS, { ground: "grass", flat: flatGrass });
registerTile(TILE.PATH, { ground: "path", flat: flatPath });
registerTile(TILE.SAND, { ground: "sand", flat: flatSand });
registerTile(TILE.WATER, { ground: "water" });
registerTile(TILE.TALLGRASS, { ground: "auto", flat: flatTallgrass, prop: tallgrassProp });
registerTile(TILE.TREE, { ground: "auto", prop: (tx, ty, env) => treeProp(tx, ty, env) });
registerTile(TILE.ROCK, {
  ground: "auto",
  prop: (tx, ty, env) => {
    const v = pickVariant(tx, ty, 430, 4), mossy = pixelHash(tx, ty, 431) < 0.5;
    const frame = cachedFrame(`rock:${v}:${mossy}`, () => bakeFrame(paintRock(v, mossy), 13, 20));
    return tileProp("rock", [frame], tx, ty, { shadow: 11, tile: ty * env.cols + tx });
  },
});
registerTile(TILE.BUSH, {
  ground: "auto",
  prop: (tx, ty, env) => {
    const themeId = floraTheme(env, tx, ty), v = pickVariant(tx, ty, 432, 4);
    return tileProp("bush", swayFrames(`bush:${themeId}:${v}`, () => paintBush(ZONE_THEMES[themeId].leaves[0], v), 14, 20, [-1, 0, 1]), tx, ty, { shadow: 11 });
  },
});
registerTile(TILE.FLOWER, {
  ground: "auto",
  flat: flatGrass,
  prop: (tx, ty, env) => {
    const themeId = floraTheme(env, tx, ty), theme = ZONE_THEMES[themeId], c = pickVariant(tx, ty, 433, theme.flowers.length), v = pickVariant(tx, ty, 434, 3);
    return tileProp("flower", swayFrames(`flower:${themeId}:${c}:${v}`, () => paintFlowerClump(theme.flowers[c], v, theme.grass), 10, 17, [-1.4, 0, 1.4]), tx, ty, { dy: -4 });
  },
});
registerTile(TILE.HERB, {
  ground: "auto",
  prop: (tx, ty, env) => {
    const themeId = floraTheme(env, tx, ty), v = pickVariant(tx, ty, 435, 2);
    return tileProp("herb", swayFrames(`herb:${themeId}:${v}`, () => paintHerb(v, ZONE_THEMES[themeId].grass), 10, 17, [-1.2, 0, 1.2]), tx, ty, { dy: -4 });
  },
});
registerTile(TILE.MOONLEAF, {
  ground: "auto",
  prop: (tx, ty) => tileProp("moonleaf", [false, true].map((glow) => cachedFrame(`moonleaf:${glow}`, () => bakeFrame(paintMoonleaf(glow), 10, 19))), tx, ty, {
    dy: -4,
    light: { radius: 86, color: "#9fe8e0", power: 0.75, dy: -20 },
  }),
});
registerTile(TILE.SHRINE, {
  ground: "grass",
  flat: flatShrine,
  prop: (tx, ty) => makeProp("shrine", [0, 1, 2, 3, 4, 5].map((n) => cachedFrame(`shrine:${n}`, () => bakeFrame(paintShrineArch(n), 24, 57))), tx * TILE_SIZE + 20, ty * TILE_SIZE + 12, {
    light: { radius: 190, color: "#c9a2ff", power: 0.95, dy: -50 },
  }),
});
registerTile(TILE.FLOOR, {
  ground: "wood",
  flat: (g, x, y, tx, ty, env) => floorShade(g, x, y, tx, ty, env, isWallTile),
});
registerTile(TILE.RUG, {
  ground: "wood",
  flat: (g, x, y, tx, ty, env) => {
    flatRug(g, x, y, tx, ty, env);
    floorShade(g, x, y, tx, ty, env, isWallTile);
  },
});
registerTile(TILE.WALL, {
  ground: "auto",
  flat: (g, x, y, tx, ty, env) => {
    if (!buildingAt(env, tx, ty)) paintWall(g, x, y, tx, ty, env, wallStyleFor(env), isWallTile);
  },
});
registerTile(TILE.ROOF, {
  ground: "auto",
  flat: (g, x, y, tx, ty, env) => {
    if (buildingAt(env, tx, ty)) return;
    const r = ROOF_RAMPS[0];
    for (let j = 0; j < TILE_ART; j++) g.rect(x, y + j, TILE_ART, 1, r[j % 5 === 4 ? 0 : j % 5 === 0 ? 3 : 2]);
  },
});
registerTile(TILE.DOOR, {
  ground: "auto",
  flat: (g, x, y, tx, ty, env) => {
    if (!buildingAt(env, tx, ty)) paintDoorway(g, x, y, tx, ty, env);
  },
});

function wallStyleFor(env) {
  if (env.state.location === "home") return "wood";
  return currentLocation(env.state).dark ? "crypt" : "stone";
}

// An opening in an interior wall: a mat and daylight where it leads down out
// of the room, a plank door where it leads up.
function paintDoorway(g, x, y, tx, ty, env) {
  const style = WALL_STYLES[wallStyleFor(env)];
  const exitsDown = !env.inside(tx, ty + 1) || isWallTile(env.tile(tx, ty + 1)) || !isWallTile(env.tile(tx, ty - 1));
  g.rect(x, y, TILE_ART, TILE_ART, style.cap[1]);
  if (exitsDown) {
    for (let j = 0; j < TILE_ART; j++) {
      for (let i = 3; i < 17; i++) g.px(x + i, y + j, mixColor(woodFloorAt(tx * TILE_ART + i, ty * TILE_ART + j), col("#f4e6b0"), (j / TILE_ART) * 0.55));
    }
    g.rect(x + 5, y + 4, 10, 9, col("#5a6b46"));
    g.rect(x + 6, y + 5, 8, 7, col("#73875a"));
    g.rect(x + 7, y + 6, 6, 1, col("#a4b37c"));
    g.rect(x + 7, y + 10, 6, 1, col("#a4b37c"));
    g.rect(x + 1, y, 2, TILE_ART, style.face[2]);
    g.rect(x + 17, y, 2, TILE_ART, style.face[1]);
    g.rect(x + 1, y, 1, TILE_ART, style.face[3]);
    return;
  }
  g.rect(x + 2, y + 2, 16, 18, style.face[0]);
  for (let j = 0; j < 16; j++) for (let i = 0; i < 12; i++) g.px(x + 4 + i, y + 4 + j, i % 4 === 3 ? col("#4b2f22") : i % 4 === 0 ? col("#a87245") : col("#8a5a38"));
  g.rect(x + 13, y + 12, 2, 2, col("#f2cf6a"));
}

// One tile of plain ground or wall through a canvas context, for hand-drawn
// tiles that want something under them, and for map swatches.
function drawSampleTile(ctx, px, py, tx, ty, key, paint) {
  const frame = cachedFrame(`sample:${key}:${tx & 7}:${ty & 7}`, () => {
    const g = new PixelGrid(TILE_ART, TILE_ART);
    paint(g, (tx & 7) * TILE_ART, (ty & 7) * TILE_ART);
    return bakeFrame(g, 0, 0);
  });
  drawFrame(ctx, frame, px, py);
}

function drawGrassTile(ctx, px, py, tx, ty) {
  drawSampleTile(ctx, px, py, tx, ty, "grass", (g, wx, wy) => {
    for (let y = 0; y < TILE_ART; y++) for (let x = 0; x < TILE_ART; x++) g.px(x, y, grassColorAt(wx + x, wy + y, ZONE_THEMES[DEFAULT_THEME].grass));
  });
}

function drawWallTile(ctx, px, py, tx, ty) {
  drawSampleTile(ctx, px, py, tx, ty, "wall", (g, wx) => {
    const f = WALL_STYLES.wood.face;
    for (let y = 0; y < TILE_ART; y++) for (let x = 0; x < TILE_ART; x++) g.px(x, y, f[y % 4 === 0 ? 3 : y % 4 === 3 ? 0 : noise2((wx + x) / 6, y >> 2) > 0.62 ? 1 : 2]);
  });
}

// --- zone and crypt tiles --------------------------------------------------
// Looked up by name, so this file also runs against a tile list without them.

function paintTombstone(variant) {
  const g = new PixelGrid(20, 24), r = STONE_RAMP;
  for (let y = 3; y < 21; y++) {
    const half = y < 9 ? Math.sqrt(Math.max(0, 36 - (9 - y) ** 2)) : 6;
    for (let x = Math.round(10 - half); x < Math.round(10 + half); x++) g.px(x, y, r[x < 6 ? 4 : x > 13 ? 1 : noise2(x / 2 + variant * 5, y / 2) > 0.62 ? 2 : 3]);
  }
  if (variant % 2) g.stamp(8, 7, [".cc.", ".cc.", "cccc", ".cc.", ".cc.", ".cc."], { c: r[1] });
  else for (let i = 0; i < 3; i++) g.rect(7, 9 + i * 3, 6 - i, 1, r[1]);
  if (variant > 1) g.line(12, 3, 9, 12, r[0]);
  g.rect(3, 20, 14, 2, col("#5a4632"));
  g.rect(4, 19, 3, 1, col("#6b9366"));
  g.rect(12, 19, 4, 1, col("#4f7455"));
  return g.outline();
}

function paintGlowcaps(variant, glow) {
  const g = new PixelGrid(22, 20);
  const cap = glow ? ramp("#23867e", "#3cb8a6", "#74e6cc", "#d8fff0") : ramp("#1f6f70", "#319a92", "#5ccab8", "#bdf5e2");
  const spots = [[[6, 12, 4], [14, 8, 5.4], [17, 15, 3]], [[7, 8, 5], [15, 11, 4.4], [4, 15, 2.8]]][variant % 2];
  for (const [x, y, s] of spots) {
    g.rect(x - 1, y, 2, 19 - y, col("#cfe3d2"));
    g.px(x, 18, col("#8fb3a4"));
    g.ball(x, y, s, s * 0.7, cap);
    g.rect(Math.round(x - s + 1), Math.round(y + s * 0.5), Math.round(s * 2 - 2), 1, cap[0]);
    g.px(x - 1, y - 1, WHITE);
    g.px(x + 2, y, cap[3]);
  }
  return g.outline(glow ? col("#164a52") : "auto");
}

function paintReeds(variant, bend) {
  const g = new PixelGrid(28, 30);
  const rng = mulberry32(variant * 71 + 8);
  const stems = Array.from({ length: 15 }, () => ({ foot: 29 - rng() * 11, x: 3 + rng() * 22, h: 11 + rng() * 11, lean: (rng() - 0.5) * 4, tone: rng(), head: rng() < 0.34 }));
  for (const { foot, x, h, lean, tone, head } of stems.sort((p, q) => p.foot - q.foot)) {
    const sway = lean + bend, top = Math.floor(foot - h), base = tone < 0.5 ? 1 : 2;
    for (let j = 0; j < h; j++) {
      const t = j / h, c = j < 2 ? MUD_RAMP[1] : t < 0.35 ? BOG_RAMP[base] : BOG_RAMP[t < 0.8 ? base + 1 : base + 2];
      g.px(x + sway * t * t, foot - j, c);
      if (t < 0.5 && tone > 0.3) g.px(x + 1 + sway * t * t, foot - j, BOG_RAMP[base - 1]);
    }
    if (!head) continue;
    const hx = Math.round(x + sway);
    g.rect(hx - 1, top, 2, 5, col("#6e4129"));
    g.rect(hx - 1, top, 1, 4, col("#a06b42"));
    g.px(hx - 1, top - 1, BOG_RAMP[4]);
  }
  return g;
}

// A wall of thorny growth: dark leaf clumps laced with pale briars.
function paintThicket(variant) {
  const g = new PixelGrid(34, 36), r = ramp("#12241f", "#1b372a", "#275034", "#3a6a3d", "#5e8c4a");
  const rng = mulberry32(variant * 119 + 31);
  leafBall(g, 9, 24, 8, 9, r, variant);
  leafBall(g, 25, 24, 8, 9, r, variant + 3);
  leafBall(g, 17, 14 + rng() * 2, 10, 10, r, variant + 6);
  leafBall(g, 17, 27, 11, 7, r, variant + 9);
  for (let i = 0; i < 4; i++) {
    let x = 4 + rng() * 10, y = 30 - rng() * 6;
    const span = 14 + rng() * 9, h = 6 + rng() * 12, sx = x, sy = y;
    for (let k = 1; k <= 12; k++) {
      const nx = sx + (span * k) / 12, ny = sy - Math.sin((k / 12) * Math.PI) * h;
      g.line(x, y, nx, ny, col(i % 2 ? "#6d4a48" : "#523641"));
      if (k % 3 === 1) g.px(nx, ny - 1, col("#d9c9a4"));
      x = nx;
      y = ny;
    }
  }
  return g.outline();
}

function paintRuinWall(variant, left, right) {
  const g = new PixelGrid(24, 34), r = PALE_RAMP;
  const height = (x) => 10 + noise2(x / 5 + variant * 13, variant * 3.1) * 15 + (pixelHash(x >> 2, variant, 12) - 0.5) * 4;
  const x0 = left ? 0 : 3, x1 = right ? 24 : 21;
  for (let x = x0; x < x1; x++) {
    const top = Math.round(32 - height(x));
    for (let y = top; y < 32; y++) {
      const row = Math.floor(y / 6), k = y % 6, off = (row & 1) * 5, bx = Math.floor((x + off) / 10), lx = (x + off) % 10;
      const i = k === 5 || lx === 9 ? 0 : k === 0 || lx === 0 ? 4 : pixelHash(bx, row + variant * 5, 14) < 0.35 ? 2 : 3;
      g.px(x, y, y < top + 2 ? r[4] : r[i]);
    }
  }
  for (let i = 0; i < 12; i++) {
    const x = x0 + Math.floor(pixelHash(i, variant, 15) * (x1 - x0 - 2)), y = 12 + Math.floor(pixelHash(i, variant, 16) * 18);
    if (g.get(x, y)) g.rect(x, y, 2, 1, col(i % 2 ? "#5d8a72" : "#7dab84"));
  }
  g.stamp(x0 + 1, 30, [".aa.", "abbc"], { a: r[4], b: r[3], c: r[1] });
  return g.outline();
}

function paintPillar(variant) {
  const g = new PixelGrid(22, 44), r = PALE_RAMP, broken = variant > 0;
  const top = broken ? 10 + variant * 8 : 8;
  for (let y = top; y < 40; y++) {
    for (let x = 5; x < 17; x++) {
      if (broken && y < top + 5 && pixelHash(x >> 1, variant, 9) * 6 > y - top + 1) continue;
      const flute = (x - 5) % 3 === 2;
      const t = (x - 5) / 12;
      g.px(x, y, r[y % 11 === 0 ? 0 : Math.max(0, (t < 0.25 ? 4 : t < 0.6 ? 3 : 2) - (flute ? 1 : 0))]);
    }
  }
  g.rect(2, 38, 18, 5, r[2]);
  g.rect(2, 38, 18, 1, r[4]);
  g.rect(2, 42, 18, 1, r[0]);
  if (!broken) {
    g.rect(3, 2, 16, 6, r[3]);
    g.rect(3, 2, 16, 1, r[4]);
    g.rect(3, 7, 16, 1, r[1]);
  }
  for (let i = 0; i < 9; i++) g.rect(5 + Math.floor(pixelHash(i, 1, 3) * 10), 22 + Math.floor(pixelHash(i, 2, 3) * 16), 2, 1, col("#5d8a72"));
  return g.outline();
}

function paintFence(mask) {
  const g = new PixelGrid(28, 28), r = WOOD_RAMP;
  const [L, R, U, D] = [mask & 1, mask & 2, mask & 4, mask & 8];
  const rail = (x0, x1) => {
    for (const y of [13, 19]) {
      g.rect(x0, y, x1 - x0, 1, r[4]);
      g.rect(x0, y + 1, x1 - x0, 1, r[3]);
      g.rect(x0, y + 2, x1 - x0, 1, r[1]);
    }
  };
  if (U) for (const x of [12, 14]) g.rect(x, 2, 1, 12, r[x === 12 ? 3 : 1]);
  if (L || !(R || U || D)) rail(4, 14);
  if (R || !(L || U || D)) rail(14, 24);
  g.rect(12, 8, 5, 18, r[2]);
  g.rect(12, 8, 1, 18, r[4]);
  g.rect(16, 8, 1, 18, r[0]);
  g.rect(12, 7, 5, 1, r[4]);
  if (D) for (const x of [13, 15]) g.rect(x, 24, 1, 4, r[x === 13 ? 3 : 1]);
  return g.outline();
}

function paintWell() {
  const g = new PixelGrid(36, 44), r = STONE_RAMP, w = WOOD_RAMP, roof = ROOF_RAMPS[0];
  g.ellipse(18, 31, 15, 9, r[1]);
  for (let y = 27; y < 41; y++) {
    const half = 15 * Math.sqrt(Math.max(0, 1 - Math.max(0, (y - 32) / 9) ** 2));
    for (let x = Math.round(18 - half); x < 18 + half; x++) {
      const row = Math.floor(y / 4), lx = (x + (row & 1) * 3) % 7;
      g.px(x, y, y % 4 === 3 || lx === 6 ? r[0] : x < 10 ? r[4] : x < 24 ? r[3] : r[2]);
    }
  }
  g.ellipse(18, 27, 15, 5.5, r[4]);
  g.ellipse(18, 27.5, 12, 3.8, col("#122a3e"));
  g.rect(12, 28, 7, 1, WATER_RAMP[3]);
  for (const x of [4, 29]) {
    g.rect(x, 8, 3, 20, w[2]);
    g.rect(x, 8, 1, 20, w[4]);
  }
  g.rect(6, 13, 24, 2, w[1]);
  g.rect(6, 13, 24, 1, w[3]);
  g.rect(17, 15, 1, 8, col("#d8c79a"));
  g.rect(15, 22, 6, 5, w[3]);
  g.rect(15, 23, 6, 1, r[1]);
  for (let y = 0; y < 11; y++) {
    const half = 7 + y;
    for (let x = 18 - half; x < 18 + half; x++) g.px(x, y + 1, roof[y % 4 === 3 ? 0 : (x + (y >> 2) * 3) % 6 === 0 ? 1 : y % 4 === 0 ? 3 : 2]);
  }
  return g.outline();
}

function paintBrazier(n) {
  const g = new PixelGrid(24, 36), m = ramp("#24212e", "#3b3748", "#5a5568", "#837c90");
  g.line(8, 34, 11, 24, m[1], 2);
  g.line(16, 34, 13, 24, m[0], 2);
  g.rect(11, 24, 2, 9, m[2]);
  g.poly([[3, 18], [21, 18], [17, 26], [7, 26]], m[1]);
  g.rect(3, 17, 18, 2, m[3]);
  g.rect(3, 19, 18, 1, m[2]);
  paintFlame(g, 12, 18, 6, 14, n);
  return g.outline();
}

// Four-frame flame standing on (cx, base).
function paintFlame(g, cx, base, half, height, n) {
  const phase = (n / 4) * Math.PI * 2;
  for (const [scale, color] of [[1, "#c8432a"], [0.78, "#ee7d2c"], [0.52, "#ffc14d"], [0.28, "#fff3c0"]]) {
    const h = height * scale * (0.9 + 0.12 * Math.sin(phase + scale * 5));
    for (let y = 0; y < h; y++) {
      const t = y / h;
      const w = half * scale * Math.sin(Math.min(1, (1 - t) * 1.25) * Math.PI * 0.5) * (t < 0.15 ? 0.8 : 1);
      const sway = Math.sin(phase + t * 4) * t * 2.2;
      for (let x = Math.ceil(cx - w + sway); x < cx + w + sway; x++) g.px(x, base - y, col(color));
    }
  }
}

function flatMudEdge(g, x, y, tx, ty, env) {
  flatMud(g, x, y, tx, ty);
  if (pixelHash(tx, ty, 199) < 0.25) g.stamp(x + 6, y + 8, ["h.h.", ".hmh"], { h: ZONE_THEMES.mire.grass[3], m: ZONE_THEMES.mire.grass[1] });
}

function flatCryptFloor(g, x, y, tx, ty, env) {
  if (pixelHash(tx, ty, 450) < 0.1) {
    g.stamp(x + 4, y + 9, ["bb.....b", ".bbbbbb.", "bb.....b"], { b: col("#a59d88") });
  } else if (pixelHash(tx, ty, 451) < 0.08) {
    g.stamp(x + 6, y + 6, [".www.", "wwwww", "wdwdw", ".www.", ".w.w."], { w: col("#c9c1aa"), d: INK });
  }
  floorShade(g, x, y, tx, ty, env, isWallTile);
}

function flatGate(g, x, y, tx, ty, env) {
  g.rect(x, y, TILE_ART, TILE_ART, col("#0a0812"));
  const m = ramp("#2a2735", "#565068", "#8b849c", "#c0b9cc");
  for (let i = 1; i < TILE_ART; i += 5) {
    g.rect(x + i, y, 3, TILE_ART, m[1]);
    g.rect(x + i, y, 1, TILE_ART, m[3]);
    g.px(x + i + 1, y + TILE_ART - 1, m[0]);
  }
  for (const j of [3, 14]) {
    g.rect(x, y + j, TILE_ART, 3, m[1]);
    g.rect(x, y + j, TILE_ART, 1, m[2]);
  }
  g.stamp(x + 7, y + 6, [".gggg.", "gghhgg", "gkkkkg", "ggkkgg", ".gkkg."], { g: col("#c99a3e"), h: col("#ffe08a"), k: INK });
}

function flatStairs(g, x, y, tx, ty, env) {
  if (buildingAt(env, tx, ty)) return;
  g.rect(x, y, TILE_ART, TILE_ART, CRYPT_RAMP[0]);
  for (let i = 0; i < 5; i++) {
    g.rect(x + 2, y + i * 4, 16, 3, CRYPT_RAMP[Math.min(4, i + 1)]);
    g.rect(x + 2, y + i * 4, 16, 1, i > 2 ? PALE_RAMP[2] : CRYPT_RAMP[4]);
  }
  g.rect(x, y, 2, TILE_ART, CRYPT_RAMP[3]);
  g.rect(x + 18, y, 2, TILE_ART, CRYPT_RAMP[2]);
}

const variantProp = (key, count, paint, ax, ay, extra) => (tx, ty, env) => {
  const v = pickVariant(tx, ty, 440, count);
  return tileProp(key, [cachedFrame(`${key}:${v}`, () => bakeFrame(paint(v), ax, ay))], tx, ty, extra);
};

const NAMED_TILE_ART = {
  MUD: { ground: "mud", flat: flatMudEdge },
  DEAD_TREE: { ground: "auto", prop: (tx, ty, env) => treeProp(tx, ty, env, "dead") },
  REEDS: {
    ground: "mud",
    flat: flatMud,
    prop: (tx, ty) => {
      const v = pickVariant(tx, ty, 441, 4);
      const frames = GRASS_BENDS.map((bend, i) => cachedFrame(`reeds:${v}:${i}`, () => bakeFrame(paintReeds(v, bend), 14, 29)));
      return makeProp("grass", frames, tx * TILE_SIZE + 20, ty * TILE_SIZE + 38, { phase: tx * 0.7 + ty * 0.45 });
    },
  },
  THICKET: { ground: "auto", prop: variantProp("thicket", 5, paintThicket, 17, 33, { shadow: 15 }) },
  GLOWCAP: {
    ground: "auto",
    flat: flatGrass,
    prop: (tx, ty) => {
      const v = pickVariant(tx, ty, 442, 2);
      return tileProp("moonleaf", [false, true].map((glow) => cachedFrame(`glowcap:${v}:${glow}`, () => bakeFrame(paintGlowcaps(v, glow), 11, 19))), tx, ty, {
        dy: -4,
        light: { radius: 96, color: "#6fe6cf", power: 0.8, dy: -14 },
      });
    },
  },
  PALE_STONE: { ground: "pale" },
  RUIN: {
    ground: "pale",
    prop: (tx, ty, env) => {
      const ruin = (dx, dy) => env.inside(tx + dx, ty + dy) && env.tile(tx + dx, ty + dy) === TILE.RUIN;
      const L = ruin(-1, 0), R = ruin(1, 0), v = pickVariant(tx, ty, 443, 5);
      if (!L && !R && !ruin(0, -1) && !ruin(0, 1)) return tileProp("pillar", [cachedFrame(`pillar:${v % 3}`, () => bakeFrame(paintPillar(v % 3), 11, 42))], tx, ty, { shadow: 11 });
      return makeProp("ruin", [cachedFrame(`ruin:${v}:${L}:${R}`, () => bakeFrame(paintRuinWall(v, L, R), 12, 32))], tx * TILE_SIZE + 20, ty * TILE_SIZE + 38, { shadow: 12 });
    },
  },
  GRAVE: { ground: "auto", flat: flatGrass, prop: variantProp("grave", 4, paintTombstone, 10, 21, { shadow: 8 }) },
  FENCE: {
    ground: "auto",
    flat: flatGrass,
    prop: (tx, ty, env) => {
      const on = (dx, dy, bit) => (env.inside(tx + dx, ty + dy) && env.tile(tx + dx, ty + dy) === TILE.FENCE ? bit : 0);
      const mask = on(-1, 0, 1) | on(1, 0, 2) | on(0, -1, 4) | on(0, 1, 8);
      return makeProp("fence", [cachedFrame(`fence:${mask}`, () => bakeFrame(paintFence(mask), 14, 26))], tx * TILE_SIZE + 20, ty * TILE_SIZE + 30);
    },
  },
  WELL: { ground: "auto", prop: variantProp("well", 1, paintWell, 18, 40, { shadow: 16 }) },
  HOUSE_DOOR: TILE_DEFS[TILE.DOOR],
  CRYPT_FLOOR: { ground: "crypt", flat: flatCryptFloor },
  CRYPT_WALL: {
    ground: "auto",
    flat: (g, x, y, tx, ty, env) => {
      if (!buildingAt(env, tx, ty)) paintWall(g, x, y, tx, ty, env, "crypt", isWallTile);
    },
  },
  CRYPT_GATE: { ground: "crypt", flat: flatGate },
  CRYPT_STAIRS: { ground: "auto", flat: flatStairs },
  BRAZIER: {
    ground: "auto",
    prop: (tx, ty) => tileProp("flame", [0, 1, 2, 3].map((n) => cachedFrame(`brazier:${n}`, () => bakeFrame(paintBrazier(n), 12, 34))), tx, ty, {
      shadow: 9,
      light: { radius: 190, color: "#ffb066", power: 1, dy: -40, flicker: true },
    }),
  },
};
for (const name in NAMED_TILE_ART) if (TILE[name] !== undefined) registerTile(TILE[name], NAMED_TILE_ART[name]);
