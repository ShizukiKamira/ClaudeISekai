// ---------------------------------------------------------------------------
// Scenery: the town and its market, the farms, and what stands in the deep
// woods. Same tools as tiles.js. Anything wider than a tile is drawn from one
// tile, with BLOCKED under the rest of it.
// ---------------------------------------------------------------------------

const BRICK_RAMP = ramp("#4a2f30", "#6e4440", "#925a4c", "#b3775d", "#d29a78");
const HIDE_RAMP = ramp("#4a3326", "#6e4e36", "#94704a", "#b89462", "#d8bc88");
const LEAF_GREENS = ramp("#25502f", "#36713a", "#4f9147", "#74b355", "#a9d66e");
const WHEAT_RAMP = ramp("#8a6428", "#b3873a", "#d8ad4c", "#f0cd68", "#fbe8a0");
const BONE_RAMP = ramp("#6e6656", "#a39a82", "#cfc6aa", "#ece5cd", "#fbf7e8");

const nightly = (key, paint, ax, ay) => [false, true].map((lit) => cachedFrame(`${key}:${lit}`, () => bakeFrame(paint(lit), ax, ay)));
const still = (key, paint, ax, ay) => [cachedFrame(key, () => bakeFrame(paint(), ax, ay))];

// A prop on a tile's bottom edge rather than its middle, for things that fill it.
function groundedProp(kind, frames, tx, ty, extra = {}) {
  return tileProp(kind, frames, tx, ty, { ...extra, dy: 4 + (extra.dy || 0) });
}

function paintLantern(g, x, y, lit) {
  g.rect(x + 1, y, 1, 2, INK);
  g.rect(x, y + 2, 3, 1, col("#3a3540"));
  g.rect(x, y + 3, 3, 3, lit ? col("#ffe89a") : col("#b9954c"));
  if (lit) g.px(x + 1, y + 4, WHITE);
  g.rect(x, y + 6, 3, 1, col("#3a3540"));
}

// --- trees -----------------------------------------------------------------

Object.assign(TREE_SIZES, { kapok: [58, 78, 29, 74], palm: [56, 68, 28, 64], banana: [46, 48, 23, 44], vined: [52, 70, 26, 66] });

function paintRoots(g, cx, base, spread, height, r, seed) {
  for (const [dir, k] of [[-1, 1], [1, 0.95], [-1, 0.5], [1, 0.45]]) {
    for (let i = 0; i < spread * k; i++) {
      const t = i / (spread * k), top = Math.round(base - height * (1 - t) ** 2.2);
      for (let y = top; y <= base; y++) g.px(cx + dir * i, y, r[y === top ? 4 : dir < 0 ? (y - top < 3 ? 3 : 2) : noise2(i + seed, y / 2) > 0.5 ? 1 : 2]);
    }
  }
}

function paintVine(g, x, y, len, seed, r = LEAF_GREENS) {
  for (let j = 0; j < len; j++) {
    const sx = Math.round(x + Math.sin(j / 5 + seed) * 1.2);
    g.px(sx, y + j, r[1]);
    if (j % 3 === seed % 3) {
      g.px(sx + (j % 2 ? 1 : -1), y + j, r[3]);
      g.px(sx + (j % 2 ? 1 : -1), y + j + 1, r[2]);
    }
  }
}

Object.assign(TREE_PAINTERS, {
  poplar(g, r, seed) {
    const rng = mulberry32(seed * 263 + 11);
    paintTrunk(g, 22, 54, 42, 4, BARK, seed);
    for (let i = 0; i < 8; i++) {
      const y = 44 - i * 5.2, w = i === 0 ? 7 : i < 5 ? 9 - i * 0.3 : 9 - (i - 3) * 1.6;
      leafBall(g, 22 + (rng() - 0.5) * 3, y, Math.max(3, w), 6, r, seed + i * 4);
    }
  },

  kapok(g, r, seed) {
    const rng = mulberry32(seed * 419 + 17), bark = ramp("#33302e", "#544c42", "#7a6d58", "#a08f70", "#c9b68e");
    paintTrunk(g, 29, 74, 26, 6, bark, seed);
    paintRoots(g, 29, 74, 13, 20, bark, seed);
    g.line(28, 36, 15, 25, bark[2], 2);
    g.line(30, 34, 44, 22, bark[1], 2);
    const crowns = [[13, 26, 12, 6], [45, 23, 12, 6], [29, 30, 11, 5], [20, 16, 14, 7], [39, 14, 14, 7], [29, 8, 14, 7]];
    for (const [x, y, rx, ry] of crowns) {
      const ox = x + rng() * 3 - 1.5;
      g.ellipse(ox, y + 3, rx - 1, ry - 1, r[0]);
      leafBall(g, ox, y, rx, ry, r, seed + x);
    }
    for (let i = 0; i < 4; i++) paintVine(g, 9 + i * 13 + rng() * 4, 28 + rng() * 5, 8 + rng() * 18, Math.floor(rng() * 9), r);
  },

  palm(g, r, seed) {
    const rng = mulberry32(seed * 557 + 3), lean = (rng() - 0.5) * 12;
    let tx = 28, ty = 20;
    for (let k = 0; k <= 44; k++) {
      const t = k / 44, x = 28 + lean * t * t, y = 64 - k;
      const half = 3.2 - t * 1.2 + (k < 4 ? (4 - k) * 0.6 : 0);
      for (let i = -half; i < half; i++) g.px(x + i, y, BARK[k % 4 === 0 ? 1 : i < -half * 0.3 ? 4 : i < half * 0.4 ? 3 : 2]);
      tx = x;
      ty = y;
    }
    const fronds = [-3.0, -2.55, -2.1, -1.57, -1.05, -0.6, -0.12, 0.35, 2.8];
    fronds.forEach((a, i) => {
      const len = 20 + rng() * 5, c = i % 2 ? [r[1], r[2], r[3]] : [r[1], r[3], r[4]];
      for (let k = 0; k < len; k++) {
        const t = k / len, x = tx + Math.cos(a) * k * 1.05, y = ty + Math.sin(a) * k * 0.7 + t * t * 13;
        const leaf = Math.round(4.5 * Math.sin(Math.min(1, t * 1.6 + 0.25) * Math.PI * 0.62) * (1 - t * 0.5));
        for (let s = 0; s <= leaf; s++) {
          g.px(x - s * 0.2, y + s, c[s === 0 ? 1 : s > leaf - 1 ? 0 : k % 2 ? 1 : 0]);
          if (s < 2) g.px(x, y - s, c[2]);
        }
      }
    });
    for (const [x, y] of [[-3, 2], [2, 3], [0, 5]]) g.ball(tx + x, ty + y, 2.4, 2.4, ramp("#4a2f1e", "#74482a", "#a06c3c", "#cf9c5c"));
  },

  banana(g, r, seed) {
    const rng = mulberry32(seed * 91 + 29);
    paintTrunk(g, 23, 44, 24, 5, ramp("#33442a", "#4d6236", "#6f8545", "#93a657", "#c0cd7a"), seed);
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI * (0.02 + (i / 7) * 0.96) + (rng() - 0.5) * 0.2, len = 18 + rng() * 5;
      for (let k = 0; k < len; k++) {
        const t = k / len, x = 23 + Math.cos(a) * k, y = 25 + Math.sin(a) * k * 0.95 + t * t * 12;
        const w = 4 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI);
        for (let s = -w; s <= w; s++) {
          if (Math.abs(s) > w - 1 && k % 5 === 0) continue;
          g.px(x - Math.sin(a) * s, y + Math.cos(a) * s * 0.8, Math.abs(s) < 0.6 ? r[4] : r[s < 0 ? 3 : k % 4 === 0 ? 1 : 2]);
        }
      }
    }
    if (seed % 3 === 0) for (let j = 0; j < 4; j++) for (let i = 0; i < 5 - (j >> 1); i++) g.rect(17 + i * 2, 27 + j * 2, 1, 2, col(i % 2 ? "#e8c93c" : "#c9a52c"));
  },

  // A fig that has swallowed whatever it grew on.
  vined(g, r, seed) {
    const rng = mulberry32(seed * 673 + 5);
    for (const [x, w] of [[19, 4], [32, 4], [26, 6]]) paintTrunk(g, x, 66, 26, w, BARK, seed + x);
    paintRoots(g, 26, 66, 15, 12, BARK, seed);
    leafBall(g, 26, 22, 21, 14, [r[0], r[0], r[1], r[1], r[2]], seed);
    const blobs = [[12, 27, 10, 8], [40, 27, 10, 8], [26, 30, 11, 8], [16, 14, 11, 8], [36, 14, 11, 8], [26, 19, 12, 9], [26, 9, 10, 7]];
    blobs.forEach(([x, y, rx, ry], i) => leafBall(g, x + rng() * 3 - 1.5, y + rng() * 3 - 1.5, rx, ry, r, seed + i * 5));
    for (let i = 0; i < 7; i++) paintVine(g, 6 + i * 6.5 + rng() * 3, 31 + rng() * 5, 10 + rng() * 20, i, r);
    if (seed % 2) for (let i = 0; i < 5; i++) g.rect(8 + Math.floor(rng() * 36), 10 + Math.floor(rng() * 24), 2, 2, col("#ff7a5c"));
  },

  fruit(g, r, seed, fruit = "#d8433c") {
    const rng = mulberry32(seed * 157 + 19);
    paintTrunk(g, 22, 54, 40, 5, BARK, seed);
    g.line(22, 44, 14, 36, BARK[2], 2);
    g.line(22, 44, 31, 35, BARK[1], 2);
    leafBall(g, 22, 30, 13, 11, [r[0], r[0], r[1], r[1], r[2]], seed);
    [[13, 32, 8, 7], [31, 32, 8, 7], [22, 36, 9, 6], [16, 24, 8, 7], [28, 24, 8, 7], [22, 27, 9, 8], [22, 19, 7, 6]].forEach(([x, y, rx, ry], i) => leafBall(g, x, y, rx, ry, r, seed + i));
    const c = col(fruit);
    for (let i = 0; i < 13; i++) {
      const x = 9 + Math.floor(rng() * 26), y = 17 + Math.floor(rng() * 22);
      if (!g.get(x, y) || !g.get(x + 2, y + 2)) continue;
      g.rect(x, y, 3, 2, c);
      g.rect(x + 1, y + 2, 1, 1, scaleColor(c, 0.7));
      g.px(x, y, mixColor(c, WHITE, 0.6));
    }
  },
});

// Trees older than the wood around them, one to each kind of land.
const GREAT_W = 116, GREAT_H = 112;
const GREAT_TREES = {
  glade: { bark: BARK, leaves: () => ZONE_THEMES.glade.leaves, moss: true },
  thornwild: { bark: DEAD_BARK, leaves: () => ZONE_THEMES.thornwild.leaves, caps: true },
  jungle: { bark: ramp("#2f2a26", "#4c4336", "#70624a", "#978562", "#c2ad80"), leaves: () => ZONE_THEMES.jungle.leaves, vines: true },
};

function paintGreatTree(style, variant) {
  const { bark, leaves, moss, caps, vines } = style;
  const g = new PixelGrid(GREAT_W, GREAT_H), r = leaves()[variant % leaves().length], rng = mulberry32(variant * 331 + 71), cx = 58, base = 108;
  for (let y = 48; y <= base; y++) {
    const t = (y - 48) / (base - 48), half = 9 + t * 3 + Math.max(0, t - 0.7) * 26;
    for (let x = Math.round(cx - half); x < cx + half; x++) {
      const u = (x - cx + half) / (half * 2), groove = noise2(x / 2.2 + variant * 9, y / 11);
      let i = u < 0.2 ? 4 : u < 0.42 ? 3 : u < 0.74 ? 2 : 1;
      if (groove > 0.62) i -= 1;
      if (groove > 0.8) i -= 1;
      if (y < 58) i -= 1;
      g.px(x, y, bark[Math.max(0, i)]);
    }
  }
  paintRoots(g, cx, base, 34, 17, bark, variant);
  for (const [x1, y1, w] of [[26, 40, 5], [90, 38, 5], [42, 28, 4], [76, 30, 4]]) {
    g.line(cx, 62, x1, y1, bark[2], w);
    g.line(cx - 1, 60, x1 - 1, y1 - 2, bark[3], 1);
  }
  // A hollow, with something of a face about it.
  g.ellipse(cx + 1, 80, 5, 8, bark[0]);
  g.ellipse(cx + 1.5, 81, 3.6, 6.6, col("#140e18"));
  g.line(cx - 6, 70, cx - 1, 72, bark[0], 2);
  g.line(cx + 8, 70, cx + 4, 72, bark[0], 2);
  const crowns = [[22, 44, 20, 13], [94, 43, 20, 13], [58, 48, 22, 11], [34, 28, 22, 15], [82, 27, 22, 15], [58, 32, 24, 15], [58, 14, 24, 13]];
  leafBall(g, 58, 32, 44, 24, [r[0], r[0], r[0], r[1], r[1]], variant);
  crowns.forEach(([x, y, rx, ry], i) => leafBall(g, x + rng() * 6 - 3, y + rng() * 4 - 2, rx, ry, r, variant * 11 + i * 7));
  if (moss) for (let i = 0; i < 46; i++) {
    const x = 26 + Math.floor(rng() * 64), y = 72 + Math.floor(rng() * 36);
    if (g.get(x, y)) g.rect(x, y, 3, 1, col(i % 2 ? "#5f8a4a" : "#86ac58"));
  }
  if (caps) for (const [x, y] of [[47, 92], [50, 86], [69, 95], [66, 78]]) {
    g.ellipse(x, y, 4, 2, col("#3cb8a6"));
    g.rect(x - 3, y - 1, 5, 1, col("#a8f5e0"));
  }
  if (vines) for (let i = 0; i < 13; i++) paintVine(g, 8 + i * 8 + rng() * 4, 46 + rng() * 10, 12 + rng() * 34, i, r);
  return g.outline();
}

SPREADING_TILES.add(TILE.GREAT_TREE);
registerTile(TILE.GREAT_TREE, {
  ground: "auto",
  prop: (tx, ty, env) => {
    const id = env.theme(tx, ty), key = GREAT_TREES[id] ? id : "glade", v = pickVariant(tx, ty, 460, 3);
    return groundedProp("tree", swayFrames(`great:${key}:${v}`, () => paintGreatTree(GREAT_TREES[key], v), 58, 108, [-1, 0, 1]), tx, ty, {
      shadow: 38, canopy: { x: -100, y: -212, w: 200, h: 158 }, leaf: GREAT_TREES[key].leaves()[v], tile: ty * env.cols + tx,
    });
  },
});

const FRUITS = ["#d8433c", "#d8433c", "#f0b63c", "#b8304f"];
registerTile(TILE.FRUIT_TREE, {
  ground: "auto",
  flat: flatGrass,
  prop: (tx, ty, env) => {
    const v = pickVariant(tx, ty, 461, 3), kind = Math.floor(tx / 8) % FRUITS.length;
    return tileProp("tree", swayFrames(`fruit:${kind}:${v}`, () => {
      const g = new PixelGrid(TREE_W, TREE_H);
      TREE_PAINTERS.fruit(g, ZONE_THEMES.town.leaves[2], v * 5 + 2, FRUITS[kind]);
      return g.outline();
    }, TREE_AX, TREE_AY, [-1, 0, 1]), tx, ty, { shadow: 13, canopy: { x: -28, y: -84, w: 56, h: 56 }, tile: ty * env.cols + tx });
  },
});

// --- streets and walls -----------------------------------------------------

registerTile(TILE.COBBLE, {
  ground: "cobble",
  flat: (g, x, y, tx, ty) => {
    if (pixelHash(tx, ty, 462) < 0.12) g.stamp(x + 3 + Math.floor(pixelHash(tx, ty, 463) * 11), y + 4 + Math.floor(pixelHash(tx, ty, 464) * 11), ["h.h", "mhm"], { h: LEAF_GREENS[3], m: LEAF_GREENS[1] });
  },
});

// Which way the whole walkway leads, from the tiles joined up with this one.
function pierRunsEastWest(env, tx, ty) {
  const seen = new Set([`${tx},${ty}`]), queue = [[tx, ty]], xs = [tx], ys = [ty];
  while (queue.length && seen.size < 80) {
    const [x, y] = queue.pop();
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const key = `${nx},${ny}`;
      if (seen.has(key) || !env.inside(nx, ny) || env.tile(nx, ny) !== TILE.PIER) continue;
      seen.add(key);
      queue.push([nx, ny]);
      xs.push(nx);
      ys.push(ny);
    }
  }
  return Math.max(...xs) - Math.min(...xs) > Math.max(...ys) - Math.min(...ys);
}

// Boards run across whichever way the walkway goes.
registerTile(TILE.PIER, {
  ground: "planks",
  flat: (g, x, y, tx, ty, env) => {
    const r = WOOD_RAMP;
    const wet = (dx, dy) => env.ground(tx + dx, ty + dy) === GROUND_INDEX.water;
    const eastWest = pierRunsEastWest(env, tx, ty);
    for (let j = 0; j < TILE_ART; j++) {
      for (let i = 0; i < TILE_ART; i++) {
        const along = eastWest ? tx * TILE_ART + i : ty * TILE_ART + j, across = eastWest ? j : i;
        const board = Math.floor(along / 5), k = along - board * 5, tone = pixelHash(board, eastWest ? ty : tx, 465);
        let c = k === 4 ? r[0] : k === 0 ? r[4] : tone < 0.3 ? r[2] : tone > 0.88 ? mixColor(r[3], STONE_RAMP[3], 0.35) : r[3];
        if (k === 2 && (across === 3 || across === 16)) c = r[0];
        g.px(x + i, y + j, c);
      }
    }
    if (wet(0, 1)) {
      g.rect(x, y + TILE_ART, TILE_ART, 1, r[0]);
      g.rect(x, y + TILE_ART + 1, TILE_ART, 2, r[1]);
      g.rect(x, y + TILE_ART + 3, TILE_ART, 2, col("#143a5c"));
      g.rect(x + 2, y + TILE_ART - 2, 3, 6, r[1]);
      g.rect(x + 2, y + TILE_ART - 2, 1, 6, r[4]);
    }
    if (wet(-1, 0)) g.rect(x, y, 1, TILE_ART, r[4]);
    if (wet(1, 0)) g.rect(x + TILE_ART - 1, y, 1, TILE_ART, r[0]);
  },
});

const WALL_RISE = 24, WALL_DEEP = 9; // art px: how high the town wall stands, and how thick its top looks
const WALL_RAMP = ramp("#4b4650", "#6c6668", "#8f8783", "#b0a79c", "#d3cab8");

function wallStone(x, y, seed) {
  const row = Math.floor(y / 5), off = (row & 1) * 5, bx = Math.floor((x + off) / 10), lx = x + off - bx * 10, k = y - row * 5;
  if (k === 4 || lx === 9) return WALL_RAMP[0];
  const tone = pixelHash(bx, row, seed);
  return WALL_RAMP[k === 0 || lx === 0 ? 3 : tone < 0.28 ? 1 : 2];
}

// Side-on it shows its face; running away from you, only its walk.
function paintRampart(mask, variant) {
  const [L, R, U, D] = [mask & 1, mask & 2, mask & 4, mask & 8];
  const h = WALL_RISE + 20 + 8, g = new PixelGrid(22, h), bottom = h - 1, across = L || R || !(U || D);
  const x0 = across && L ? 1 : across ? 1 : 4, x1 = across ? 21 : 18;
  const topNear = bottom - WALL_RISE, topFar = across && !U ? topNear - WALL_DEEP : topNear - 20;
  if (!D) for (let y = topNear; y < bottom; y++) for (let x = x0; x < x1; x++) g.px(x, y, y < topNear + 2 ? WALL_RAMP[0] : y > bottom - 3 ? WALL_RAMP[0] : wallStone(x - 1 + variant * 20, y, 471));
  const near = D ? bottom - WALL_RISE + 1 : topNear;
  for (let y = topFar; y < near; y++) {
    for (let x = x0; x < x1; x++) {
      const lip = !across && Math.min(x - x0, x1 - 1 - x), joint = (x + y * 3 + variant) % 9 === 0;
      g.px(x, y, across ? WALL_RAMP[joint ? 2 : 3] : WALL_RAMP[lip === 0 ? 0 : lip < 4 ? 3 : lip === 4 ? 0 : joint ? 1 : 2]);
    }
  }
  const merlon = (x, y, w) => {
    g.rect(x, y - 4, w, 2, WALL_RAMP[4]);
    g.rect(x, y - 2, w, 4, WALL_RAMP[2]);
    g.rect(x, y + 2, w, 1, WALL_RAMP[0]);
  };
  if (across) {
    if (!U) for (const x of [1, 11]) merlon(x + 1, topFar, 6);
    if (!D) for (const x of [1, 11]) merlon(x + 1, topNear - 1, 6);
  } else for (const y of [topFar + 5, topFar + 15]) for (const x of [x0 + 1, x1 - 4]) merlon(x, y, 3);
  if (!D && variant === 1) for (let i = 0; i < 26; i++) g.rect(3 + Math.floor(pixelHash(i, 1, 472) * 12), bottom - 2 - Math.floor(pixelHash(i, 2, 472) ** 2 * 18), 2, 1, LEAF_GREENS[1 + (i % 3)]);
  if (!D && variant === 2) for (let j = 0; j < 7; j++) g.rect(10, topNear + 7 + j, 2, 1, INK);
  if (!L) g.rect(x0 - 1, topFar, 1, 1, 0);
  return g;
}

const WALL_LINE = new Set([TILE.RAMPART, TILE.WATCHTOWER, TILE.GATEHOUSE]);
registerTile(TILE.RAMPART, {
  ground: "auto",
  prop: (tx, ty, env) => {
    const on = (dx, dy, bit) => (env.inside(tx + dx, ty + dy) && WALL_LINE.has(env.tile(tx + dx, ty + dy)) ? bit : 0);
    const mask = on(-1, 0, 1) | on(1, 0, 2) | on(0, -1, 4) | on(0, 1, 8), v = pickVariant(tx, ty, 470, 5);
    return groundedProp("wall", still(`rampart:${mask}:${v}`, () => paintRampart(mask, v), 11, WALL_RISE + 27), tx, ty);
  },
});

function paintConeRoof(g, cx, top, height, half, r) {
  for (let y = 0; y < height; y++) {
    const w = (half * (y + 1)) / height;
    for (let x = Math.round(cx - w); x < cx + w; x++) {
      const t = (x - cx + w) / (w * 2), k = y % 4;
      g.px(x, top + y, r[k === 3 ? 0 : Math.max(0, (t < 0.3 ? 4 : t < 0.6 ? 3 : t < 0.85 ? 2 : 1) - ((x + (y >> 2) * 3) % 5 === 0 ? 1 : 0))]);
    }
  }
  g.rect(Math.round(cx - half), top + height, half * 2, 1, r[0]);
}

function paintPennant(g, x, y, c, n = 0) {
  g.rect(x, y, 1, 10, col("#c9b68e"));
  const cloth = rampFrom(c, 5);
  for (let i = 0; i < 9; i++) {
    const dy = Math.round(Math.sin(i / 2 + n * 2.1) * 0.8);
    for (let j = 0; j < 5 - Math.floor(i / 2.4); j++) g.px(x + 1 + i, y + 1 + j + dy, cloth[j === 0 ? 4 : i % 4 === 3 ? 2 : 3]);
  }
}

function paintWatchtower(lit) {
  const g = new PixelGrid(48, 88), bottom = 86, r = WALL_RAMP;
  for (let y = 36; y < bottom; y++) {
    for (let x = 11; x < 37; x++) {
      const t = (x - 11) / 26;
      let c = wallStone(x + 3, y, 473);
      if (t < 0.14) c = mixColor(c, r[4], 0.4);
      else if (t > 0.7) c = scaleColor(c, t > 0.88 ? 0.7 : 0.85);
      g.px(x, y, y < 40 ? scaleColor(c, 0.7) : c);
    }
  }
  g.rect(9, 30, 30, 6, r[2]);
  g.rect(9, 30, 30, 1, r[4]);
  g.rect(9, 35, 30, 1, r[0]);
  for (let x = 9; x < 39; x += 8) {
    g.rect(x, 25, 5, 5, r[3]);
    g.rect(x, 25, 5, 1, r[4]);
    g.rect(x + 4, 26, 1, 4, r[1]);
  }
  paintConeRoof(g, 24, 9, 17, 14, ROOF_RAMPS[0]);
  paintPennant(g, 24, 0, "#3f6fb8");
  for (const y of [46, 62]) {
    g.rect(21, y - 1, 6, 10, r[0]);
    g.rect(22, y, 4, 8, lit ? col("#f6c667") : col("#1f1c28"));
    if (lit) g.rect(22, y + 3, 4, 3, col("#fff0b0"));
  }
  g.rect(10, bottom - 3, 28, 3, r[1]);
  g.rect(10, bottom - 3, 28, 1, r[3]);
  return g.outline();
}

SPREADING_TILES.add(TILE.WATCHTOWER);
registerTile(TILE.WATCHTOWER, {
  ground: "auto",
  prop: (tx, ty, env) => groundedProp("lit", nightly("watchtower", paintWatchtower, 24, 86), tx, ty, {
    shadow: 15, tile: ty * env.cols + tx, canopy: { x: -26, y: -160, w: 52, h: 124 }, lights: [{ radius: 70, color: "#ffb45c", power: 0.7, dy: -44, night: true }],
  }),
});

// Two square towers and the arch between them: five tiles across, the middle
// three open.
function paintGatehouse(lit) {
  const g = new PixelGrid(124, 62), r = WALL_RAMP, bottom = 60, cx = 62;
  for (let x = 30; x < 94; x++) {
    const u = (x + 0.5 - cx) / 31, under = bottom - 17 - Math.sqrt(Math.max(0, 1 - u * u)) * 11;
    for (let y = 18; y < under; y++) g.px(x, y, y > under - 3 ? r[(x + y) % 7 === 0 ? 1 : 4] : y > under - 4 ? r[0] : y < 21 ? r[3] : wallStone(x, y, 474));
    // The portcullis, drawn up.
    if ((x - 31) % 6 < 2) for (let y = Math.ceil(under); y < under + 4; y++) g.px(x, y, col((x - 31) % 6 ? "#2a2735" : "#6d6880"));
  }
  g.rect(30, 18, 64, 1, r[4]);
  for (let x = 32; x < 92; x += 10) {
    g.rect(x, 13, 6, 5, r[3]);
    g.rect(x, 13, 6, 1, r[4]);
    g.rect(x + 5, 14, 1, 4, r[1]);
  }
  for (const x0 of [5, 91]) {
    for (let y = 12; y < bottom; y++) {
      for (let x = x0; x < x0 + 28; x++) {
        const t = (x - x0) / 28;
        let c = wallStone(x + 1, y, 475);
        if (t < 0.12) c = mixColor(c, r[4], 0.45);
        else if (t > 0.86) c = scaleColor(c, 0.72);
        g.px(x, y, y < 16 ? scaleColor(c, 0.7) : c);
      }
    }
    g.rect(x0 - 2, 7, 32, 5, r[2]);
    g.rect(x0 - 2, 7, 32, 1, r[4]);
    g.rect(x0 - 2, 11, 32, 1, r[0]);
    for (let x = x0 - 2; x < x0 + 30; x += 9) {
      g.rect(x, 2, 5, 5, r[3]);
      g.rect(x, 2, 5, 1, r[4]);
      g.rect(x + 4, 3, 1, 4, r[1]);
    }
    g.rect(x0 - 1, bottom - 4, 30, 4, r[1]);
    g.rect(x0 - 1, bottom - 4, 30, 1, r[3]);
    // The town's colours: a white wave and an apple on blue.
    const bx = x0 + 8, blue = ramp("#1d3560", "#2b4f8c", "#3f6fb8", "#6a9ad8");
    for (let j = 0; j < 26; j++) for (let i = 0; i < 12; i++) if (j < 21 + Math.min(i, 11 - i)) g.px(bx + i, 18 + j, blue[i < 2 ? 3 : i > 9 ? 1 : 2]);
    g.rect(bx - 1, 17, 14, 2, col("#c9a45a"));
    g.stamp(bx + 2, 22, ["....g...", "...g....", ".rrrrrr.", "rrrrrrrr", "rRrrrrrr", ".rrrrrr.", "..rrrr.."], { r: col("#d8433c"), R: col("#ff9a86"), g: col("#8fd36a") });
    g.stamp(bx + 1, 33, ["ww..ww..ww", "..ww..ww.."], { w: WHITE });
    const tx = x0 === 5 ? x0 + 23 : x0 + 2;
    g.rect(tx, 36, 2, 8, OBJECT_WOOD[2]);
    g.rect(tx - 1, 34, 4, 3, col("#3a3540"));
    if (lit) paintFlame(g, tx + 1, 34, 3, 9, 1);
  }
  return g.outline();
}

GLOWING_TILES.add(TILE.GATEHOUSE);
SPREADING_TILES.add(TILE.GATEHOUSE);
registerTile(TILE.GATEHOUSE, {
  ground: "auto",
  prop: (tx, ty, env) => groundedProp("lit", nightly("gatehouse", paintGatehouse, 62, 60), tx, ty, {
    dx: 80, tile: ty * env.cols + tx, canopy: { x: -60, y: -94, w: 120, h: 56 },
    lights: [-66, 62].map((dx) => ({ radius: 150, color: "#ffb066", power: 0.95, dx, dy: -56, night: true, flicker: true })),
  }),
});

// --- square and street furniture -------------------------------------------

const FOUNTAIN_FRAMES = 6;

function paintFountain(n) {
  const g = new PixelGrid(76, 78), r = PALE_RAMP, cx = 38, phase = n / FOUNTAIN_FRAMES;
  const bowl = (cy, rx, ry, h, seed) => {
    for (let y = cy; y < cy + h + ry; y++) {
      const k = Math.max(0, (y - cy - h) / ry), half = rx * Math.sqrt(Math.max(0, 1 - k * k));
      for (let x = Math.round(cx - half); x < cx + half; x++) {
        const t = (x - cx + rx) / (rx * 2);
        g.px(x, y, r[y > cy + h + ry - 2 ? 0 : (Math.floor(x + seed) % 9 === 0 && y > cy + 2) ? 1 : t < 0.2 ? 4 : t < 0.55 ? 3 : t < 0.85 ? 2 : 1]);
      }
    }
    g.ellipse(cx, cy, rx, ry, r[4]);
    g.ellipse(cx, cy + 0.5, rx - 2.5, ry - 1.5, WATER_RAMP[1]);
    for (let i = 0; i < 3; i++) {
      const t = (phase + i / 3) % 1;
      for (let a = 0; a < 60; a++) {
        const q = (a / 60) * Math.PI * 2, x = cx + Math.cos(q) * (rx - 3) * (0.25 + t * 0.75), y = cy + 0.5 + Math.sin(q) * (ry - 2) * (0.25 + t * 0.75);
        if ((a + i * 7) % 5) g.px(x, y, WATER_RAMP[t < 0.6 ? 4 : 3]);
      }
    }
  };
  bowl(56, 34, 11, 8, 3);
  g.rect(cx - 4, 36, 8, 22, r[2]);
  g.rect(cx - 4, 36, 2, 22, r[4]);
  g.rect(cx + 2, 36, 2, 22, r[1]);
  bowl(34, 15, 5, 2, 5);
  // An otter on its hind legs, holding up the jet.
  g.ball(cx, 26, 4.5, 6, r, 0.2, 2);
  g.ball(cx, 18, 3.6, 3.4, r, 0.2, 4);
  g.rect(cx - 4, 15, 2, 2, r[3]);
  g.rect(cx + 2, 15, 2, 2, r[2]);
  g.px(cx - 2, 18, INK);
  g.px(cx + 1, 18, INK);
  g.line(cx - 4, 24, cx - 7, 18, r[3], 2);
  g.line(cx + 4, 24, cx + 7, 18, r[2], 2);
  const foam = col("#d8f2ee"), mid = col("#8fd0e6");
  for (let k = 0; k < 9; k++) g.px(cx + ((k + n) % 2), 14 - k, k % 3 === n % 3 ? foam : mid);
  for (const [from, top, reach, fall] of [[8, 5, 14, 30], [38, 34, 26, 58]]) {
    for (const side of [-1, 1]) {
      for (const spread of [0.55, 0.8, 1]) {
        for (let k = 0; k < 26; k++) {
          const t = k / 25, x = cx + side * (from === 8 ? 0 : 13 * spread) + side * t * (from === 8 ? reach : reach - 13) * spread;
          const y = top + (from === 8 ? -Math.sin(Math.min(1, t * 2) * Math.PI * 0.5) * 3 : 0) + (fall - top) * t * t;
          const beat = (k + n * 4 + Math.round(spread * 10)) % 8;
          if (beat < 6) g.px(x, y, beat < 2 ? foam : mid);
        }
      }
    }
  }
  return g.outline();
}

SPREADING_TILES.add(TILE.FOUNTAIN);
registerTile(TILE.FOUNTAIN, {
  ground: "auto",
  prop: (tx, ty) => groundedProp("fountain", Array.from({ length: FOUNTAIN_FRAMES }, (_, n) => cachedFrame(`fountain:${n}`, () => bakeFrame(paintFountain(n), 38, 75))), tx, ty, {
    shadow: 35, frameMs: 110, lights: [{ radius: 90, color: "#9fd8ff", power: 0.45, dy: -40, night: true }],
  }),
});

function paintLampPost(lit) {
  const g = new PixelGrid(20, 48), m = ramp("#1f2230", "#34384a", "#505670", "#7b829c");
  g.rect(9, 14, 3, 30, m[1]);
  g.rect(9, 14, 1, 30, m[3]);
  g.rect(7, 42, 7, 3, m[1]);
  g.rect(7, 42, 7, 1, m[3]);
  g.rect(8, 24, 5, 1, m[2]);
  g.rect(6, 12, 9, 2, m[2]);
  g.rect(7, 5, 7, 7, lit ? col("#ffd978") : col("#a9c2c4"));
  g.rect(8, 6, 2, 5, lit ? col("#fff8dc") : col("#d5e6e4"));
  g.rect(10, 5, 1, 7, m[1]);
  g.rect(6, 4, 9, 1, m[2]);
  g.rect(8, 2, 5, 2, m[1]);
  g.rect(10, 1, 1, 1, m[3]);
  return g.outline();
}

GLOWING_TILES.add(TILE.LAMP_POST);
registerTile(TILE.LAMP_POST, {
  ground: "auto",
  prop: (tx, ty) => tileProp("lit", nightly("lamppost", paintLampPost, 10, 44), tx, ty, { shadow: 6, lights: [{ radius: 170, color: "#ffc97a", power: 0.95, dy: -70, night: true }] }),
});

function paintPlanter(v) {
  const g = new PixelGrid(24, 24), rng = mulberry32(v * 77 + 9);
  stoneFace(g, 3, 14, 18, 8, WALL_RAMP);
  g.rect(2, 13, 20, 2, WALL_RAMP[4]);
  leafBall(g, 7, 10, 5, 5, LEAF_GREENS, v);
  leafBall(g, 17, 10, 5, 5, LEAF_GREENS, v + 3);
  leafBall(g, 12, 8, 6, 5.5, LEAF_GREENS, v + 6);
  const petals = ["#f58ea6", "#f5d95c", "#ee6a5f", "#a58ff0"];
  for (let i = 0; i < 12; i++) {
    const x = 3 + Math.floor(rng() * 17), y = 3 + Math.floor(rng() * 9), c = col(petals[(v + (i >> 2)) % 4]);
    if (!g.get(x, y)) continue;
    g.rect(x, y, 2, 2, c);
    g.px(x, y, mixColor(c, WHITE, 0.55));
  }
  return g.outline();
}
registerTile(TILE.PLANTER, { ground: "auto", prop: variantProp("planter", 4, paintPlanter, 12, 21, { shadow: 10 }) });

function paintCrate(g, x, y, w, h) {
  const r = OBJECT_WOOD;
  plankFace(g, x, y + 3, w, h - 3, r);
  g.rect(x, y, w, 3, r[4]);
  g.rect(x, y + 3, w, 1, r[1]);
  for (const i of [x, x + w - 2]) g.rect(i, y + 3, 2, h - 3, r[3]);
  g.line(x + 2, y + h - 2, x + w - 3, y + 5, r[1]);
}

function paintCrates(v) {
  const g = new PixelGrid(26, 32);
  if (v !== 2) paintCrate(g, 6, 2, 13, 13);
  paintCrate(g, 2, 15, 12, 14);
  paintCrate(g, 13, 14, 11, 15);
  if (v === 0) for (let i = 0; i < 9; i++) g.rect(3 + (i % 5) * 2, 13 - (i > 4 ? 2 : 0), 2, 2, col(i % 3 ? "#d8433c" : "#ff8a72"));
  if (v === 2) {
    leafBall(g, 18, 12, 6, 4, LEAF_GREENS, 3);
    for (const x of [14, 18, 21]) g.rect(x, 11, 2, 3, col("#f0863c"));
  }
  return g.outline();
}
registerTile(TILE.CRATES, { ground: "auto", prop: variantProp("crates", 3, paintCrates, 13, 28, { shadow: 12 }) });

function paintBarrel(g, cx, bottom, h = 16) {
  const w = OBJECT_WOOD;
  for (let j = 0; j < h; j++) {
    const half = 5 + (j > 2 && j < h - 3 ? 1 : 0), hoop = j === 3 || j === h - 4;
    for (let i = -half; i < half; i++) g.px(cx + i, bottom - h + j, hoop ? STEEL[i < -2 ? 3 : i < 3 ? 2 : 1] : w[i < -3 ? 4 : i < 0 ? 3 : i < 3 ? 2 : 1]);
  }
  g.ellipse(cx, bottom - h + 1, 5, 2, w[4]);
  g.ellipse(cx, bottom - h + 1.2, 3.6, 1.1, w[1]);
}

function paintBarrels(v) {
  const g = new PixelGrid(28, 32);
  if (v) paintBarrel(g, 13, 22);
  paintBarrel(g, 8, 29);
  paintBarrel(g, 20, 29);
  return g.outline();
}
registerTile(TILE.BARRELS, { ground: "auto", prop: variantProp("barrels", 2, paintBarrels, 14, 28, { shadow: 12 }) });

function paintCart(v) {
  const g = new PixelGrid(52, 38), r = OBJECT_WOOD;
  if (v) {
    g.ball(20, 14, 14, 8, WHEAT_RAMP, 0.7, 3);
    g.ball(28, 11, 9, 6, WHEAT_RAMP, 0.7, 5);
  } else {
    for (let i = 0; i < 9; i++) g.ball(12 + (i % 5) * 5 + (i > 4 ? 2 : 0), 14 - (i > 4 ? 4 : 0), 3, 3, rampFrom(i % 3 ? "#e8892f" : "#c9b13c", 4), 0.2, i);
  }
  plankFace(g, 6, 15, 32, 9, r);
  for (const x of [6, 21, 36]) g.rect(x, 13, 2, 12, r[1]);
  g.line(38, 21, 49, 26, r[2], 2);
  g.line(38, 19, 49, 24, r[4]);
  for (const x of [13, 31]) {
    g.ellipse(x, 28, 7, 7, r[0]);
    g.ellipse(x, 28, 5.4, 5.4, r[3]);
    g.ellipse(x, 28, 4.4, 4.4, r[0]);
    for (let a = 0; a < 6; a++) g.line(x, 28, x + Math.cos((a * Math.PI) / 3) * 5, 28 + Math.sin((a * Math.PI) / 3) * 5, r[3]);
    g.rect(x - 1, 27, 2, 2, STEEL[3]);
  }
  return g.outline();
}
registerTile(TILE.CART, { ground: "auto", prop: variantProp("cart", 2, paintCart, 24, 35, { shadow: 21, dx: 20 }) });

function paintSignpost(v) {
  const g = new PixelGrid(30, 36), r = OBJECT_WOOD;
  g.rect(13, 5, 4, 28, r[2]);
  g.rect(13, 5, 1, 28, r[4]);
  g.rect(16, 5, 1, 28, r[0]);
  g.rect(13, 4, 4, 1, r[4]);
  const arm = (y, dir) => {
    plankFace(g, dir > 0 ? 9 : 3, y, 18, 7, r);
    for (let i = 0; i < 4; i++) g.rect(dir > 0 ? 27 + i - 1 : 3 - i, y + i, 1, 7 - i * 2, r[3]);
    for (let i = 0; i < 4; i++) g.rect((dir > 0 ? 12 : 7) + i * 3, y + 3, 2, 1, r[0]);
  };
  arm(8, v ? 1 : -1);
  arm(18, v ? -1 : 1);
  return g.outline();
}
registerTile(TILE.SIGNPOST, { ground: "auto", flat: flatGrass, prop: variantProp("signpost", 2, paintSignpost, 15, 32, { shadow: 6 }) });

// --- farmland --------------------------------------------------------------

function paintWheat(v, bend) {
  const g = new PixelGrid(28, 26), rng = mulberry32(v * 61 + 13), r = WHEAT_RAMP;
  for (let i = 0; i < 13; i++) {
    const x = 3 + i * 1.75 + rng(), h = 13 + rng() * 5, lean = (rng() - 0.5) * 2 + bend;
    for (let j = 0; j < h; j++) g.px(x + lean * (j / h) ** 2, 25 - j, j < 4 ? col("#7a8a3c") : r[rng() < 0.4 ? 1 : 2]);
    for (let j = 0; j < 6; j++) g.rect(x + lean - (j % 2), 25 - h - j + 2, 2, 1, r[j > 3 ? 4 : j % 2 ? 3 : 2]);
  }
  return g;
}
registerTile(TILE.WHEAT, {
  ground: "mud",
  flat: (g, x, y) => { for (let j = 2; j < TILE_ART; j += 6) g.rect(x, y + j, TILE_ART, 2, MUD_RAMP[1]); },
  prop: (tx, ty) => {
    const row = (n) => {
      const v = pickVariant(tx, ty, 480 + n, 4);
      return makeProp("grass", GRASS_BENDS.map((bend, i) => cachedFrame(`wheat:${v}:${i}`, () => bakeFrame(paintWheat(v, bend), 14, 25))), tx * TILE_SIZE + 20, ty * TILE_SIZE + (n ? 40 : 21), { phase: tx * 0.6 + ty * 0.3 + n * 0.4 });
    };
    const back = row(0);
    back.next = row(1);
    return back;
  },
});

function paintHay(v) {
  const g = new PixelGrid(30, 28), r = WHEAT_RAMP;
  if (v === 0) {
    g.ball(15, 14, 12, 11, r, 0.8, 7);
    g.ellipse(18, 15, 8, 9, r[2]);
    for (let k = 0; k < 4; k++) for (let a = 0; a < 40; a++) g.px(18 + Math.cos(a / 6.4) * (7 - k * 2), 15 + Math.sin(a / 6.4) * (8 - k * 2.2), r[k % 2 ? 3 : 1]);
  } else {
    for (let y = 2; y < 26; y++) {
      const half = 3 + 10 * Math.sin((Math.min(1, (y - 2) / 18) * Math.PI) / 2);
      for (let x = Math.round(15 - half); x < 15 + half; x++) g.px(x, y, r[Math.max(0, Math.min(4, Math.round(3.4 - ((x - 15) / half) * 1.3 - (y / 26) * 1.2 + (pixelHash(x, y >> 1, 5) - 0.5) * 2)))]);
    }
    g.rect(14, 0, 2, 5, OBJECT_WOOD[2]);
  }
  return g.outline();
}
registerTile(TILE.HAY, { ground: "auto", flat: flatGrass, prop: variantProp("hay", 2, paintHay, 15, 24, { shadow: 13 }) });

function paintScarecrow() {
  const g = new PixelGrid(34, 42), r = OBJECT_WOOD, shirt = rampFrom("#4f78a8", 5);
  g.rect(16, 12, 2, 28, r[1]);
  g.rect(4, 17, 26, 2, r[2]);
  for (const x of [3, 28]) for (let i = 0; i < 4; i++) g.line(x + 1, 18, x - 1 + i, 23, WHEAT_RAMP[3]);
  g.poly([[7, 15], [27, 15], [28, 20], [23, 21], [24, 32], [10, 32], [11, 21], [6, 20]], shirt[2]);
  g.rect(11, 16, 5, 15, shirt[3]);
  g.rect(18, 23, 4, 4, col("#c98a4a"));
  g.rect(11, 27, 12, 1, r[0]);
  for (let i = 0; i < 7; i++) g.rect(11 + i * 2, 32, 1, 2 + (i % 3), WHEAT_RAMP[3]);
  g.ball(17, 10, 5, 5, ramp("#9a7440", "#c49a58", "#e0bf7c", "#f2dca4"));
  g.px(15, 10, INK);
  g.px(19, 10, INK);
  for (let i = 0; i < 5; i++) g.px(15 + i, 12 + (i % 2), INK);
  g.rect(9, 5, 16, 2, HIDE_RAMP[2]);
  g.rect(12, 1, 10, 4, HIDE_RAMP[3]);
  g.rect(12, 4, 10, 1, col("#b83a3a"));
  // One crow has seen through it.
  g.stamp(24, 11, [".kk..", "kkky.", "kkkk.", ".kkkk", "..k.."], { k: col("#2a2738"), y: col("#f0b63c") });
  return g.outline();
}
registerTile(TILE.SCARECROW, { ground: "mud", prop: variantProp("scarecrow", 1, paintScarecrow, 17, 39, { shadow: 7 }) });

const SAIL_FRAMES = 10, SAIL_SIZE = 100;
const MILL_HUB = 82; // art px from the ground to the sails' hub

function paintMill() {
  const g = new PixelGrid(76, 112), cx = 38, bottom = 109;
  for (let y = 24; y < bottom; y++) {
    const half = 13 + ((y - 24) / (bottom - 24)) * 11;
    for (let x = Math.round(cx - half); x < cx + half; x++) {
      const t = (x - cx + half) / (half * 2);
      let c = PLASTER_RAMP[t < 0.16 ? 4 : t < 0.55 ? 3 : t < 0.8 ? 2 : 1];
      if (noise2(x / 5, y / 4) > 0.78) c = mixColor(c, BRICK_RAMP[3], 0.55);
      if (y > bottom - 20) c = wallStone(x, y, 482);
      else if ((y - 24) % 22 < 2) c = WOOD_RAMP[1];
      g.px(x, y, c);
    }
    if (y < bottom - 20) for (const k of [-0.5, 0.5]) g.rect(Math.round(cx + half * k), y, 2, 1, WOOD_RAMP[1]);
  }
  paintConeRoof(g, cx, 6, 20, 18, ROOF_RAMPS[0]);
  g.rect(cx - 1, 1, 2, 6, WOOD_RAMP[3]);
  paintWindow(g, cx - 4, 48, 8, 8, false);
  paintWindow(g, cx - 4, 68, 8, 8, false);
  g.rect(cx - 8, bottom - 22, 16, 22, WOOD_RAMP[0]);
  plankFace(g, cx - 6, bottom - 20, 12, 20, OBJECT_WOOD, true);
  g.rect(cx + 3, bottom - 11, 2, 2, GOLD[3]);
  g.ball(16, bottom - 5, 6, 5, ramp("#8a7450", "#b89c6c", "#dcc692", "#f3e4bc"), 0.2, 2);
  g.rect(14, bottom - 11, 4, 2, OBJECT_WOOD[1]);
  return g.outline();
}

function paintSails(n) {
  const g = new PixelGrid(SAIL_SIZE, SAIL_SIZE), c = SAIL_SIZE / 2, turn = (n / SAIL_FRAMES) * (Math.PI / 2) + 0.2;
  for (let s = 0; s < 4; s++) {
    const a = turn + (s * Math.PI) / 2, ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
    for (let k = 10; k < 46; k += 0.5) {
      for (let w = 1; w < 11; w += 0.5) {
        const lattice = Math.floor(k) % 7 === 0 || w > 9.5 || k > 45 || Math.floor(w) === 5;
        g.px(c + ux * k + vx * w, c + uy * k + vy * w, lattice ? WOOD_RAMP[2] : col(w < 5 ? "#f3ead2" : "#d9cba8"));
      }
    }
    g.line(c, c, c + ux * 46, c + uy * 46, WOOD_RAMP[1], 2);
  }
  g.ellipse(c, c, 4, 4, WOOD_RAMP[0]);
  g.ellipse(c, c, 2.5, 2.5, WOOD_RAMP[4]);
  return g.outline();
}

SPREADING_TILES.add(TILE.WINDMILL);
registerTile(TILE.WINDMILL, {
  ground: "auto",
  prop: (tx, ty, env) => {
    const mill = groundedProp("mill", still("mill", paintMill, 38, 109), tx, ty, { shadow: 28, tile: ty * env.cols + tx, canopy: { x: -44, y: -200, w: 88, h: 150 } });
    mill.next = makeProp("sails", Array.from({ length: SAIL_FRAMES }, (_, n) => cachedFrame(`sails:${n}`, () => bakeFrame(paintSails(n), SAIL_SIZE / 2, SAIL_SIZE / 2 + MILL_HUB))), mill.x, mill.y, { base: mill.base + 1, frameMs: 130, noShadow: true, canopy: mill.canopy, tile: mill.tile });
    return mill;
  },
});

registerTile(TILE.ROWBOAT, {
  ground: "water",
  prop: (tx, ty) => tileProp("boat", [0, 1, 1, 0].map((dip, n) => cachedFrame(`boat:${n}`, () => {
    const g = new PixelGrid(48, 26), r = OBJECT_WOOD;
    g.poly([[3, 8 + dip], [44, 8 + dip], [38, 20 + dip], [9, 20 + dip]], r[2]);
    g.rect(4, 8 + dip, 40, 2, r[4]);
    g.poly([[7, 10 + dip], [41, 10 + dip], [38, 14 + dip], [10, 14 + dip]], r[0]);
    for (const x of [15, 28]) g.rect(x, 9 + dip, 5, 4, r[3]);
    g.rect(8, 16 + dip, 32, 1, r[1]);
    g.line(20, 11 + dip, 4, 3 + dip, r[4]);
    g.rect(1, 1 + dip, 5, 3, r[3]);
    g.outline();
    for (let x = 6; x < 42; x++) if ((x + n * 3) % 7 < 4) g.px(x, 22 + (x % 2), col("#d8f2ee"));
    return bakeFrame(g, 24, 20);
  })), tx, ty, { frameMs: 520, noShadow: true }),
});

// --- camps and wild places -------------------------------------------------

function paintTent(v) {
  const g = new PixelGrid(68, 56), r = v === 1 ? ramp("#4a2a2c", "#6e3c38", "#92544a", "#b5735c", "#d69c7c") : HIDE_RAMP, cx = 34, bottom = 53;
  for (let y = 8; y < bottom; y++) {
    const t = (y - 8) / (bottom - 8), half = 2 + t ** 0.85 * 27;
    for (let x = Math.round(cx - half); x < cx + half; x++) {
      const u = (x - cx) / half, seam = Math.abs(Math.abs(u) - 0.55) < 0.03;
      let i = u < -0.55 ? 4 : u < 0 ? 3 : u < 0.55 ? 2 : 1;
      if (noise2(x / 4 + v * 9, y / 4) > 0.7) i = Math.max(0, i - 1);
      g.px(x, y, seam || y > bottom - 3 ? r[0] : r[i]);
    }
  }
  g.poly([[cx, 24], [cx + 9, bottom], [cx - 9, bottom]], col("#1a1218"));
  g.poly([[cx, 24], [cx - 9, bottom], [cx - 14, bottom]], r[4]);
  for (const s of [-1, 1]) {
    g.line(cx, 10, cx + s * 6, 1, OBJECT_WOOD[2], 2);
    g.line(cx + s * 27, bottom - 4, cx + s * 32, bottom, OBJECT_WOOD[3]);
  }
  for (const [x, y, w] of [[16, 38, 6], [46, 30, 7]]) {
    g.rect(x, y, w, w - 1, r[1]);
    for (let i = 0; i < w; i += 2) g.px(x + i, y - 1, r[4]);
  }
  g.stamp(cx - 3, 15, [".bbbbb.", "bbbbbbb", "bkkbkkb", "bbbkbbb", ".b.b.b."], { b: BONE_RAMP[3], k: INK });
  return g.outline();
}
SPREADING_TILES.add(TILE.TENT);
registerTile(TILE.TENT, {
  ground: "auto",
  prop: (tx, ty, env) => {
    const v = pickVariant(tx, ty, 483, 2);
    return groundedProp("tent", still(`tent:${v}`, () => paintTent(v), 34, 53), tx, ty, { shadow: 30, tile: ty * env.cols + tx, canopy: { x: -40, y: -96, w: 80, h: 62 } });
  },
});

const SHROOM_CAPS = [ramp("#7a2430", "#b03a3c", "#d85c4c", "#f08a6c", "#ffc0a0"), ramp("#2c3a78", "#4454a8", "#6a7ed0", "#9ab0ee", "#d4e2ff"), ramp("#1c6a68", "#2c9488", "#52c2ac", "#92ead0", "#e0fff4")];

function paintGiantShroom(v, glow) {
  const g = new PixelGrid(42, 48), cap = SHROOM_CAPS[v % 3], stem = ramp("#8d8470", "#b5ab92", "#d8cfb4", "#f1ead4");
  const one = (cx, base, h, rx, ry) => {
    for (let y = base - h; y <= base; y++) {
      const half = 2.4 + rx * 0.09 + (y > base - 4 ? (y - base + 4) * 0.6 : 0);
      for (let x = Math.round(cx - half); x < cx + half; x++) g.px(x, y, stem[x < cx - half * 0.4 ? 3 : x < cx + half * 0.4 ? 2 : 1]);
    }
    g.ellipse(cx, base - h + 1, rx - 1.5, ry * 0.45, stem[0]);
    for (let x = Math.round(cx - rx + 3); x < cx + rx - 2; x += 2) g.px(x, base - h + 2, stem[2]);
    for (let y = Math.floor(base - h - ry); y <= base - h; y++) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - base + h) / ry;
        if (dx * dx + dy * dy > 1) continue;
        const l = 0.55 - dx * 0.5 - (dy + 0.5) * 0.7 + (glow ? 0.25 : 0);
        g.px(x, y, cap[Math.max(0, Math.min(4, Math.floor(l * 3.6 + 0.6)))]);
      }
    }
    for (const [ox, oy, s] of [[-0.5, -0.45, 2], [0.1, -0.7, 3], [0.55, -0.35, 2], [-0.05, -0.25, 2]]) g.rect(Math.round(cx + ox * rx), Math.round(base - h + oy * ry), s, s - 1, glow ? WHITE : cap[4]);
  };
  one(30, 43, 13, 8, 7);
  one(17, 45, 24, 15, 13);
  one(7, 45, 8, 5, 4);
  return g.outline();
}
registerTile(TILE.GIANT_SHROOM, {
  ground: "auto",
  flat: flatGrass,
  prop: (tx, ty) => {
    const v = pickVariant(tx, ty, 484, 3), light = ["#ff9a7a", "#9ab0ff", "#7af0d4"][v];
    return tileProp("moonleaf", [false, true].map((glow) => cachedFrame(`shroom:${v}:${glow}`, () => bakeFrame(paintGiantShroom(v, glow), 21, 45))), tx, ty, { shadow: 14, light: { radius: 88, color: light, power: 0.6, dy: -40 } });
  },
});

registerTile(TILE.WEB, {
  ground: "auto",
  flat: (g, x, y, tx, ty, env) => {
    flatGrass(g, x, y, tx, ty, env);
    const cx = x + 6 + pixelHash(tx, ty, 493) * 8, cy = y + 6 + pixelHash(tx, ty, 494) * 8, r = 6 + pixelHash(tx, ty, 485) * 10, turn = pixelHash(tx, ty, 486) * 1.2;
    const silk = (px, py, a) => { const under = g.get(Math.round(px), Math.round(py)); if (under) g.px(Math.round(px), Math.round(py), mixColor(under, col("#eef0f6"), a)); };
    for (let s = 0; s < 8; s++) {
      const a = turn + (s * Math.PI) / 4, b = a + Math.PI / 4;
      for (let k = 0; k < r; k += 0.7) silk(cx + Math.cos(a) * k, cy + Math.sin(a) * k * 0.8, 0.6);
      for (let ring = 3; ring < r; ring += 3) for (let t = 0; t <= 1; t += 0.12) {
        const q = ring * (1 - Math.sin(t * Math.PI) * 0.16);
        silk(cx + (Math.cos(a) * (1 - t) + Math.cos(b) * t) * q, cy + (Math.sin(a) * (1 - t) + Math.sin(b) * t) * q * 0.8, 0.45);
      }
    }
  },
  prop: (tx, ty) => {
    if (pixelHash(tx, ty, 487) > 0.2) return null;
    return tileProp("cocoon", still("cocoon", () => {
      const g = new PixelGrid(16, 26), r = ramp("#8d8c9c", "#b5b5c2", "#d8d9e2", "#f4f5fa");
      g.ball(8, 14, 5.5, 9.5, r, 0.5, 4);
      for (let i = 0; i < 5; i++) g.line(3, 8 + i * 3, 13, 10 + i * 3, r[0]);
      g.line(8, 5, 6, 0, r[3]);
      return g.outline();
    }, 8, 23), tx, ty, { shadow: 7 });
  },
});

registerTile(TILE.BONES, {
  ground: "auto",
  flat: (g, x, y, tx, ty, env) => {
    flatGrass(g, x, y, tx, ty, env);
    const b = BONE_RAMP[3], d = BONE_RAMP[1], v = pickVariant(tx, ty, 488, 3);
    if (v === 0) g.stamp(x + 2, y + 3, ["..bbb.......", ".bbbbb..b.b.", ".bkbkb.b.b.b", ".bbbbb.b.b.b", "..bdb..b.b.b", ".....bbbbbbb", ".......d.d.d"], { b, d, k: INK });
    else if (v === 1) g.stamp(x + 3, y + 5, ["bb.......bb", ".bbbbbbbbb.", "bbdddddddbb", "...........", "...bb...bb.", "...bbbbbbb."], { b, d });
    else g.stamp(x + 4, y + 4, ["h........h", "hh......hh", ".hbbbbbbh.", "..bkbbkb..", "..bbbbbb..", "...bkkb...", "...bbbb..."], { b, h: BONE_RAMP[2], k: INK });
  },
});

function paintIdol(kind, lit) {
  const g = new PixelGrid(30, 50), eye = lit ? col(kind === "wood" ? "#9dff7a" : "#ffb84a") : col("#1a1420");
  const r = kind === "wood" ? DEAD_BARK : ramp("#33413c", "#4d5f55", "#6f8172", "#96a68f", "#c3cdb0");
  for (let y = 6; y < 46; y++) {
    const half = kind === "wood" ? 8 + Math.sin(y / 5) * 0.8 : y < 24 ? 10 : 9;
    for (let x = Math.round(15 - half); x < 15 + half; x++) {
      const t = (x - 15 + half) / (half * 2);
      let i = t < 0.18 ? 4 : t < 0.5 ? 3 : t < 0.8 ? 2 : 1;
      if (kind === "wood" ? noise2(x * 0.9, y / 6) > 0.66 : pixelHash(x >> 1, y >> 1, 489) < 0.2) i = Math.max(0, i - 1);
      g.px(x, y, r[i]);
    }
  }
  if (kind === "wood") {
    // Kelish, as the townsfolk's grandparents carved it: antlers of branch, a long mouth.
    for (const s of [-1, 1]) {
      g.line(15 + s * 5, 8, 15 + s * 11, 1, r[2], 2);
      g.line(15 + s * 8, 5, 15 + s * 13, 5, r[3]);
    }
  } else {
    g.rect(3, 4, 24, 5, r[3]);
    g.rect(3, 4, 24, 1, r[4]);
    g.rect(3, 8, 24, 1, r[0]);
  }
  for (const x of [9, 17]) {
    g.rect(x - 1, 14, 6, 5, r[0]);
    g.rect(x, 15, 4, 3, eye);
    if (lit) g.rect(x + 1, 16, 2, 1, WHITE);
  }
  g.rect(13, 19, 4, 6, r[1]);
  g.rect(13, 19, 1, 6, r[4]);
  g.rect(8, 28, 14, 7, r[0]);
  for (let i = 0; i < 6; i++) g.rect(9 + i * 2 + (i > 2 ? 1 : 0), i % 2 ? 31 : 28, 1, 3, r[4]);
  g.rect(9, 39, 12, 1, r[1]);
  g.rect(5, 44, 20, 4, r[2]);
  g.rect(5, 44, 20, 1, r[4]);
  for (let i = 0; i < 24; i++) {
    const x = 5 + Math.floor(pixelHash(i, 3, 490) * 19), y = 6 + Math.floor(pixelHash(i, 4, 490) * 40);
    if (g.get(x, y) && g.get(x, y) !== eye) g.rect(x, y, 2, 1, col(i % 2 ? "#5c8a55" : "#86b266"));
  }
  return g.outline();
}
registerTile(TILE.IDOL, {
  ground: "auto",
  flat: flatGrass,
  prop: (tx, ty, env) => {
    const kind = env.theme(tx, ty) === "jungle" ? "stone" : "wood";
    return tileProp("lit", nightly(`idol:${kind}`, (lit) => paintIdol(kind, lit), 15, 46), tx, ty, { shadow: 12, lights: [{ radius: 70, color: kind === "wood" ? "#9dff7a" : "#ffb84a", power: 0.6, dy: -60, night: true }] });
  },
});

function paintGiantFlower(v) {
  const g = new PixelGrid(38, 34), petal = [ramp("#7a1f2c", "#b0353a", "#d95a4c", "#f59478"), ramp("#6a2470", "#9c3c9a", "#cf66c0", "#f5a6e0"), ramp("#a0501c", "#d67a26", "#f5a83c", "#ffdc84")][v % 3];
  for (const [x, y, w] of [[6, 27, 9], [32, 27, 9], [19, 30, 12]]) g.ellipse(x, y, w, 3, LEAF_GREENS[1]);
  for (const [x, y, w] of [[6, 26, 7], [32, 26, 7]]) g.ellipse(x, y, w, 2, LEAF_GREENS[2]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3, x = 19 + Math.cos(a) * 9, y = 17 + Math.sin(a) * 7;
    g.ball(x, y, 7, 5.6, petal, 0.3, i + v);
    g.px(x - 1, y - 1, WHITE);
    g.px(x + 2, y + 1, petal[3]);
  }
  g.ellipse(19, 17, 6, 4.6, petal[0]);
  g.ellipse(19, 17.6, 4.4, 3.2, col("#2a101c"));
  for (let i = 0; i < 5; i++) g.rect(16 + i * 1.6, 15 + (i % 2) * 2, 1, 2, col("#ffe27a"));
  return g.outline();
}
registerTile(TILE.GIANT_FLOWER, { ground: "auto", flat: flatGrass, prop: variantProp("bigflower", 3, paintGiantFlower, 19, 30, { shadow: 14 }) });

function paintStump(v) {
  const g = new PixelGrid(30, 28), r = BARK;
  paintTrunk(g, 15, 24, 12, 13, r, v);
  g.ellipse(15, 11, 8, 4.4, r[1]);
  g.ellipse(15, 10.6, 7, 3.6, col("#d9b077"));
  for (const k of [5.2, 3.2, 1.2]) for (let a = 0; a < 30; a++) if (a % 7) g.px(15 + Math.cos(a / 4.8) * k, 10.6 + Math.sin(a / 4.8) * k * 0.5, col("#b08450"));
  if (v === 1) {
    g.line(17, 9, 25, 0, OBJECT_WOOD[3], 2);
    g.stamp(11, 4, ["..sss", ".ssss", "sssss", ".ssd."], { s: STEEL[3], d: STEEL[1] });
  } else if (v === 2) for (const [x, y] of [[7, 17], [9, 14], [22, 19]]) {
    g.ellipse(x, y, 3, 1.6, col("#d98a4a"));
    g.rect(x - 2, y - 1, 3, 1, col("#f5c48a"));
  }
  return g.outline();
}
registerTile(TILE.STUMP, { ground: "auto", flat: flatGrass, prop: variantProp("stump", 4, paintStump, 15, 24, { shadow: 11 }) });

// --- the merchants' stalls -------------------------------------------------
// Each is three tiles wide in two pieces: shelves behind the keeper, and the
// counter, posts and awning in front.

const STALL_W = 78, STALL_H = 78, STALL_BOTTOM = 76, STALL_CX = 39;
const STALL_KEEPER_DROP = 15; // px the keeper steps up to the counter
const STALL_LABEL_LIFT = 76; // px from the keeper's tile up to the top of the awning

const STALLS = {
  [TILE.STALL_GOODS]: {
    id: "goods", label: "General Goods", a: "#c8443e", b: "#f5ead0",
    emblem: ["..kkk...", ".kkkkk..", "..kkk...", ".ggggg..", "gghhggg.", "gghgggg.", "ggggggg.", ".ggggg.."],
    emblemColors: { k: "#7a4a22", g: "#b57a2c", h: "#f7dc84" },
    shelf(g, y, n) {
      for (let i = 0; i < 9; i++) {
        const x = 14 + i * 6, c = rampFrom(["#c98a4a", "#7f9ab8", "#d8b05a", "#a8553a", "#6f9a5a"][(i + n * 2) % 5], 5);
        if ((i + n) % 3 === 0) g.ball(x + 1, y - 3, 2.6, 3, c);
        else g.rect(x - 1, y - 5, 4, 5, c[3]), g.rect(x - 1, y - 5, 4, 1, c[4]), g.rect(x + 2, y - 4, 1, 4, c[1]);
      }
    },
    counter(g, y) {
      const basket = (x, c) => {
        for (let i = 0; i < 6; i++) g.ball(x + 2 + (i % 3) * 3, y - 6 - (i > 2 ? 2 : 0), 2, 2, rampFrom(c[i % c.length], 4));
        plankFace(g, x, y - 5, 11, 5, HIDE_RAMP);
      };
      basket(13, ["#d8433c", "#e86a52"]);
      basket(54, ["#e8892f", "#8fbf4a"]);
      g.ball(46, y - 3, 4, 2.6, ramp("#8a5526", "#c08438", "#e0ae5c", "#f5d594"));
      g.rect(28, y - 6, 4, 6, col("#7f9ab8"));
      g.rect(28, y - 6, 4, 1, col("#d5e6f4"));
      g.rect(29, y - 8, 2, 2, col("#a87245"));
    },
    front(g, y) {
      paintCrate(g, 14, y - 11, 12, 11);
      g.ball(58, y - 5, 6, 5, ramp("#8a7450", "#b89c6c", "#dcc692", "#f3e4bc"), 0.2, 3);
      g.rect(56, y - 11, 4, 2, OBJECT_WOOD[1]);
    },
  },
  [TILE.STALL_SMITH]: {
    id: "smith", label: "Blacksmith", a: "#474c60", b: "#e08a3c",
    emblem: [".......s", "......ss", ".....ss.", "g...ss..", ".g.ss...", "..gs....", ".wgg....", "w...g..."],
    emblemColors: { s: "#e8f0f4", g: "#f7dc84", w: "#845a38" },
    shelf(g, y, n) {
      for (let i = 0; i < 8; i++) {
        const x = 15 + i * 7;
        if (n) {
          g.rect(x, y - 9, 2, 7, STEEL[i % 2 ? 3 : 2]);
          g.px(x, y - 9, STEEL[4]);
          g.rect(x - 1, y - 3, 4, 1, GOLD[2]);
          g.rect(x, y - 2, 2, 2, OBJECT_WOOD[1]);
        } else {
          g.ball(x + 1, y - 4, 3, 3.6, i % 2 ? STEEL : rampFrom("#a8553a", 5));
          g.px(x + 1, y - 4, GOLD[3]);
        }
      }
    },
    counter(g, y) {
      g.stamp(13, y - 8, ["sssssssss...", ".ssssssssss.", "..dsssss....", "...sss......", "..ddddd.....", ".sssssss...."], { s: STEEL[2], d: STEEL[1] });
      g.rect(13, y - 8, 9, 1, STEEL[4]);
      g.stamp(50, y - 9, ["...ss....", "..ssss...", ".ssssss..", ".skkkks..", ".ssssss..", ".s.ss.s..", ".s.ss.s.."], { s: STEEL[3], k: INK });
      g.rect(30, y - 2, 13, 2, STEEL[3]);
      g.rect(43, y - 3, 4, 3, OBJECT_WOOD[2]);
      g.rect(30, y - 2, 13, 1, STEEL[4]);
    },
    front(g, y) {
      g.ball(20, y - 7, 6, 7, [rampFrom("#a8383f", 5)[1], rampFrom("#a8383f", 5)[2], rampFrom("#a8383f", 5)[3], rampFrom("#a8383f", 5)[4]]);
      g.rect(19, y - 13, 2, 12, STEEL[3]);
      g.rect(14, y - 8, 12, 2, STEEL[3]);
      for (const x of [54, 58, 62]) {
        g.rect(x, y - 13, 2, 9, STEEL[3]);
        g.px(x, y - 14, STEEL[4]);
        g.rect(x - 1, y - 4, 4, 1, GOLD[2]);
        g.rect(x, y - 3, 2, 3, OBJECT_WOOD[1]);
      }
    },
  },
  [TILE.STALL_ALCHEMIST]: {
    id: "alchemist", label: "Alchemist", a: "#6a4fae", b: "#cfeede",
    emblem: ["..kkk...", "..www...", "..www...", ".wwwww..", "wpppppw.", "wphpppw.", "wpppppw.", ".wwwww.."],
    emblemColors: { k: "#845a38", w: "#d5e6f4", p: "#c04fc8", h: "#ffd8ff" },
    shelf(g, y, n) {
      const juice = ["#e0474f", "#4f8fe8", "#5fc05a", "#c04fc8", "#f0b63c", "#4fd0c0"];
      for (let i = 0; i < 9; i++) {
        const x = 14 + i * 6, c = rampFrom(juice[(i * 2 + n) % 6], 5), tall = (i + n) % 2;
        g.rect(x + 1, y - (tall ? 8 : 6), 2, 3, col("#d5e6f4"));
        g.rect(x + 1, y - (tall ? 9 : 7), 2, 1, OBJECT_WOOD[3]);
        g.ball(x + 2, y - 3, 2.6, 2.8, c);
        g.px(x + 1, y - 4, WHITE);
      }
    },
    counter(g, y) {
      for (const [x, c, s] of [[14, "#5fc05a", 3.4], [22, "#e0474f", 2.6], [48, "#4f8fe8", 2.6], [61, "#c04fc8", 3.6]]) {
        g.rect(x - 1, y - s * 2 - 4, 2, 4, col("#d5e6f4"));
        g.rect(x - 1, y - s * 2 - 5, 2, 1, OBJECT_WOOD[3]);
        g.ball(x, y - s, s, s, rampFrom(c, 5));
        g.px(x - 1, y - s - 1, WHITE);
      }
      g.rect(28, y - 3, 8, 3, STONE_RAMP[3]);
      g.rect(29, y, 6, 1, STONE_RAMP[1]);
      g.line(33, y - 3, 37, y - 8, STONE_RAMP[4]);
      g.rect(52, y - 4, 5, 4, col("#8a4a3a"));
      g.rect(52, y - 4, 5, 1, col("#f0e2c0"));
    },
    front(g, y) {
      const c = ramp("#24212e", "#3b3748", "#5a5568", "#837c90");
      g.ball(20, y - 6, 7, 6, c);
      g.ellipse(20, y - 10, 6, 2, c[0]);
      g.ellipse(20, y - 10, 4.6, 1.3, col("#6be08a"));
      for (const [x, h] of [[17, 3], [21, 5], [23, 2]]) g.rect(x, y - 11 - h, 2, 2, col("#b6ffc4"));
      for (let i = 0; i < 5; i++) {
        g.line(53 + i * 3, y - 1, 52 + i * 3.4, y - 7 - (i % 2) * 2, LEAF_GREENS[2]);
        g.rect(51 + i * 3.4, y - 9 - (i % 2) * 2, 3, 3, LEAF_GREENS[3 + (i % 2)]);
      }
      plankFace(g, 51, y - 4, 16, 4, OBJECT_WOOD);
    },
    hang(g, y) {
      for (const [x, c] of [[22, "#86ac58"], [29, "#b88ae0"], [49, "#d8b05a"], [55, "#6f9a5a"]]) {
        g.rect(x, y, 1, 2, OBJECT_WOOD[1]);
        for (let i = 0; i < 5; i++) g.rect(x - 2 + (i > 2 ? 1 : 0), y + 1 + i, 5 - (i > 2 ? 2 : 0), 1, rampFrom(c, 5)[4 - (i % 3)]);
      }
    },
  },
  [TILE.STALL_HUNTER]: {
    id: "hunter", label: "Hunter's Stall", a: "#4f7a3a", b: "#e4d3a4",
    emblem: ["..www...", "....ww..", ".....ws.", "fffffwsa", ".....ws.", "....ww..", "..www...", "........"],
    emblemColors: { w: "#d0a368", s: "#f4f8fa", f: "#f0e2c0", a: "#ccd6de" },
    shelf(g, y, n) {
      for (let i = 0; i < 6; i++) {
        const x = 14 + i * 9;
        if (n) g.poly([[x, y - 9], [x + 7, y - 9], [x + 8, y - 3], [x + 5, y - 1], [x + 3, y - 2], [x + 1, y], [x - 1, y - 4]], HIDE_RAMP[1 + (i % 3)]);
        else for (let k = 0; k < 5; k++) g.line(x + k, y - 1, x + k, y - 8 - (k % 2), k % 2 ? OBJECT_WOOD[3] : BONE_RAMP[3]);
      }
    },
    counter(g, y) {
      g.stamp(12, y - 10, ["h..h......h..h", "h..h..h...h..h", ".hhh..h...hhh.", "...hhhhhhhh...", ".....bbbb.....", "....bkbbkb....", "....bbbbbb....", ".....bkkb.....", ".....bbbb....."], { h: BONE_RAMP[2], b: BONE_RAMP[3], k: INK });
      g.ball(49, y - 3, 5, 3, ramp("#7a2f2a", "#a84a3c", "#cf7058", "#f0a88c"));
      g.rect(53, y - 3, 4, 2, BONE_RAMP[3]);
      g.rect(60, y - 5, 6, 5, HIDE_RAMP[2]);
      g.rect(60, y - 5, 6, 1, HIDE_RAMP[4]);
    },
    front(g, y) {
      g.poly([[13, y - 14], [27, y - 14], [28, y - 5], [24, y - 2], [20, y - 4], [16, y - 2], [12, y - 5]], HIDE_RAMP[2]);
      g.poly([[16, y - 13], [24, y - 13], [24, y - 6], [20, y - 5], [16, y - 6]], HIDE_RAMP[4]);
      for (let k = 0; k <= 12; k++) g.px(56 + Math.round(Math.sin((k / 12) * Math.PI) * 5), y - 1 - k, OBJECT_WOOD[3]);
      g.line(56, y - 1, 56, y - 13, BONE_RAMP[4]);
    },
    hang(g, y) {
      for (const x of [23, 28, 50, 55]) {
        g.rect(x, y, 1, 2, OBJECT_WOOD[1]);
        g.ball(x, y + 5, 2.4, 3.4, ramp("#6e2f26", "#9c4a34", "#c87450", "#ecae80"));
      }
    },
  },
};

// Where the floor of the counter's top sits, and its near edge.
const COUNTER_TOP = STALL_BOTTOM - 20, COUNTER_EDGE = STALL_BOTTOM - 14, VALANCE = STALL_BOTTOM - 43;

function paintStallBack(def, lit) {
  const g = new PixelGrid(STALL_W, STALL_H), x0 = 11, w = 56;
  plankFace(g, x0, VALANCE - 10, w, COUNTER_TOP - VALANCE + 14, OBJECT_WOOD, true);
  g.recolor((c, x, y) => scaleColor(c, lit ? 0.85 : y < VALANCE + 5 ? 0.5 : 0.68));
  [VALANCE + 11, VALANCE + 22].forEach((y, n) => {
    def.shelf(g, y, n);
    g.rect(x0, y, w, 1, OBJECT_WOOD[4]);
    g.rect(x0, y + 1, w, 1, OBJECT_WOOD[0]);
  });
  return g;
}

function paintStallFront(def, lit) {
  const g = new PixelGrid(STALL_W, STALL_H), a = rampFrom(def.a, 5), b = rampFrom(def.b, 5), r = OBJECT_WOOD;
  // Counter: a lit top, a boarded front with a cloth over its edge.
  g.rect(8, COUNTER_TOP, 62, COUNTER_EDGE - COUNTER_TOP, r[4]);
  for (let x = 14; x < 70; x += 13) g.rect(x, COUNTER_TOP, 1, COUNTER_EDGE - COUNTER_TOP, r[3]);
  plankFace(g, 9, COUNTER_EDGE, 60, STALL_BOTTOM - COUNTER_EDGE, r, true);
  for (let x = 8; x < 70; x++) {
    const stripe = Math.floor((x - 8) / 6) % 2, hem = 5 + ((x - 8) % 6 === 0 || (x - 8) % 6 === 5 ? 0 : 1);
    for (let k = 0; k < hem; k++) g.px(x, COUNTER_EDGE + k, (stripe ? b : a)[k === 0 ? 4 : k === hem - 1 ? 1 : 3]);
  }
  def.counter(g, COUNTER_TOP + 4);
  def.front(g, STALL_BOTTOM);
  for (const x of [8, 67]) {
    g.rect(x, 18, 3, COUNTER_TOP - 16, r[2]);
    g.rect(x, 18, 1, COUNTER_TOP - 16, r[4]);
    g.rect(x + 2, 18, 1, COUNTER_TOP - 16, r[0]);
  }
  if (def.hang) def.hang(g, VALANCE + 1);
  // The awning, sloping toward the street, with a scalloped edge.
  const top = 11, slope = VALANCE - 5 - top;
  for (let k = 0; k < slope; k++) {
    const t = k / slope, half = 29 + t * 9;
    for (let x = Math.round(STALL_CX - half); x < STALL_CX + half; x++) {
      const stripe = Math.floor(((x - STALL_CX) / half) * 5.5 + 5.5);
      g.px(x, top + k, (stripe % 2 ? b : a)[k < 2 ? 4 : t > 0.86 ? 2 : (stripe * 7 + k) % 11 === 0 ? 2 : 3]);
    }
  }
  for (let x = 1; x < STALL_W - 1; x++) {
    const u = ((x - STALL_CX) / 38) * 5.5 + 5.5, stripe = Math.floor(u), f = u - stripe;
    const drop = 3 + Math.round(Math.sin(f * Math.PI) * 3);
    for (let k = 0; k < drop; k++) g.px(x, VALANCE - 5 + k, (stripe % 2 ? b : a)[k === 0 ? 1 : k === drop - 1 ? 1 : 3]);
  }
  // The shop's sign over the middle.
  g.ellipse(STALL_CX, 11, 10, 10, r[0]);
  g.ellipse(STALL_CX, 11, 9, 9, r[4]);
  g.ellipse(STALL_CX, 11.4, 7.8, 7.8, col("#2c3a4c"));
  g.stamp(STALL_CX - 4, 7, def.emblem, Object.fromEntries(Object.entries(def.emblemColors).map(([k, c]) => [k, col(c)])));
  for (const x of [13, 62]) paintLantern(g, x, VALANCE - 1, lit);
  return g.outline();
}

function stallProp(def) {
  return (tx, ty, env) => {
    const anchor = [STALL_CX, STALL_BOTTOM];
    const back = groundedProp("lit", nightly(`stallback:${def.id}`, (lit) => paintStallBack(def, lit), ...anchor), tx, ty, {
      shadow: 33, noShadow: true, tile: ty * env.cols + tx, lights: [-52, 50].map((dx) => ({ radius: 120, color: "#ffc46e", power: 0.9, dx, dy: -78, night: true })),
    });
    back.next = groundedProp("lit", nightly(`stall:${def.id}`, (lit) => paintStallFront(def, lit), ...anchor), tx, ty, { tile: back.tile, canopy: { x: -74, y: -150, w: 148, h: 82 } });
    back.base = (ty - 1) * TILE_SIZE + 8;
    return back;
  };
}
for (const id in STALLS) {
  GLOWING_TILES.add(+id);
  SPREADING_TILES.add(+id);
  registerTile(+id, { ground: "cobble", prop: stallProp(STALLS[id]) });
}

// The stall somebody is keeping, if they are at one.
function stallOf(state, npc) {
  const row = state.map[npc.y + 1];
  return (row && STALLS[row[npc.x]]) || null;
}

// --- the smith's forge -----------------------------------------------------

function paintForge(n) {
  const g = new PixelGrid(56, 62), glow = ["#ff9a3c", "#ffb84a", "#ff8a32", "#ffa844"][n];
  stoneFace(g, 6, 14, 28, 44, BRICK_RAMP);
  g.rect(4, 11, 32, 4, WALL_RAMP[3]);
  g.rect(4, 11, 32, 1, WALL_RAMP[4]);
  stoneFace(g, 13, 0, 14, 12, BRICK_RAMP);
  g.rect(12, 0, 16, 2, WALL_RAMP[4]);
  for (let y = 0; y < 18; y++) {
    const half = y < 6 ? Math.sqrt(36 - (6 - y) ** 2) + 3 : 9;
    g.rect(Math.round(20 - half), 28 + y, Math.round(half * 2), 1, col("#1a0f12"));
  }
  for (let i = 0; i < 16; i++) g.rect(12 + i, 43 - Math.round(pixelHash(i, n, 491) * 3), 1, 4, col(pixelHash(i, n, 492) < 0.4 ? "#ffe08a" : glow));
  paintFlame(g, 17, 43, 4, 10, n);
  paintFlame(g, 23, 43, 3, 8, (n + 2) % 4);
  g.rect(8, 46, 24, 3, WALL_RAMP[3]);
  g.rect(8, 46, 24, 1, WALL_RAMP[4]);
  // The anvil on its block, with work in progress.
  plankFace(g, 41, 48, 10, 10, BARK, true);
  g.stamp(36, 40, ["ssssssssssssss..", ".ssssssssssssss.", "...sssssssss....", ".....ssssss.....", "....ssssssss....", "...dddddddddd..."], { s: STEEL[2], d: STEEL[1] });
  g.rect(36, 40, 14, 1, STEEL[4]);
  g.rect(41, 38, 8, 2, col(glow));
  g.rect(42, 38, 5, 1, col("#fff0b0"));
  return g.outline();
}
GLOWING_TILES.add(TILE.FORGE);
SPREADING_TILES.add(TILE.FORGE);
registerTile(TILE.FORGE, {
  ground: "auto",
  prop: (tx, ty) => groundedProp("forge", [0, 1, 2, 3].map((n) => cachedFrame(`forge:${n}`, () => bakeFrame(paintForge(n), 28, 58))), tx, ty, {
    dx: 20, shadow: 24, frameMs: 130, smoke: { x: -16, y: -122 }, lights: [{ radius: 170, color: "#ff9a4a", power: 0.95, dx: -14, dy: -36, flicker: true }],
  }),
});

registerTile(TILE.BLOCKED, { ground: "auto" });

// --- the guild hall and the inn --------------------------------------------

function hangBanner(g, x, y, h, cloth, emblem, colors) {
  const r = rampFrom(cloth, 5);
  g.rect(x - 1, y - 1, 14, 2, GOLD[2]);
  for (let j = 0; j < h; j++) for (let i = 0; i < 12; i++) if (j < h - 4 + Math.min(4, Math.abs(i - 5.5))) g.px(x + i, y + j + 1, r[i < 2 ? 4 : i > 9 ? 1 : j % 9 === 8 ? 2 : 3]);
  g.stamp(x + 2, y + 5, emblem, colors);
}

Object.assign(HOUSE_TRADES, {
  guild: {
    roof: 1,
    signDy: 10,
    plan: (b) => ({ wall: "stone", dormer: -1, ivy: 0, clutter: [], seed: b.x0 * 31 + b.y0 }),
    front(g, b) {
      const W = b.w * TILE_ART, bottom = ROOF_RISE + 8 + b.h * TILE_ART, wallTop = bottom - 28, doorX = HOUSE_PAD + b.door * TILE_ART + 10;
      // A gabled porch over the door, with the guild's crossed blades on it.
      const r = ROOF_RAMPS[1], half = 28, ridge = wallTop - 30;
      for (let y = ridge; y < wallTop + 6; y++) {
        const w = ((y - ridge) / (wallTop + 6 - ridge)) * half;
        for (let x = Math.round(doorX - w); x < doorX + w; x++) g.px(x, y, Math.abs(x - doorX) > w - 3 ? r[x < doorX ? 4 : 1] : houseWallColor("plaster", x + 7, 0, 8, 1, W));
      }
      g.rect(doorX - half, wallTop + 5, half * 2, 2, r[0]);
      for (const x of [doorX - half + 3, doorX + half - 7]) {
        g.rect(x, wallTop + 7, 4, 21, OBJECT_WOOD[2]);
        g.rect(x, wallTop + 7, 1, 21, OBJECT_WOOD[4]);
        g.rect(x + 3, wallTop + 7, 1, 21, OBJECT_WOOD[0]);
      }
      const shield = rampFrom("#3f6fb8", 5), sy = wallTop - 18;
      for (let j = 0; j < 19; j++) {
        const w = j < 11 ? 8 : 8 - (j - 10) * 0.95;
        for (let x = Math.round(doorX - w); x < doorX + w; x++) g.px(x, sy + j, Math.abs(x - doorX) > w - 1.5 || j === 0 ? GOLD[2] : shield[x < doorX ? 3 : 2]);
      }
      g.line(doorX - 5, sy + 3, doorX + 4, sy + 13, STEEL[4]);
      g.line(doorX + 4, sy + 3, doorX - 5, sy + 13, STEEL[4]);
      g.rect(doorX - 5, sy + 11, 3, 1, GOLD[3]);
      g.rect(doorX + 2, sy + 11, 3, 1, GOLD[3]);
      const sword = ["...ss...", "...ss...", "...ss...", "...ss...", "...ss...", ".gggggg.", "...ww...", "...ww..."], colors = { s: STEEL[4], g: GOLD[2], w: GOLD[1] };
      for (const x of [HOUSE_PAD + 24, HOUSE_PAD + W - 36]) hangBanner(g, x, wallTop - 16, 30, "#a8383f", sword, colors);
      // Pennants along the ridge.
      paintPennant(g, HOUSE_PAD + 10, 0, "#a8383f");
      paintPennant(g, HOUSE_PAD + W - 60, 0, "#3f6fb8");
    },
  },
  inn: {
    roof: 0,
    signDy: 10,
    plan: (b) => ({ wall: "plaster", dormer: 1, ivy: 1, clutter: [[b.door - 1, "barrel"], [b.door + 1, "barrel"]], seed: b.x0 * 31 + b.y0 }),
    front(g, b, lit) {
      const bottom = ROOF_RISE + 8 + b.h * TILE_ART, wallTop = bottom - 28, doorX = HOUSE_PAD + b.door * TILE_ART + 10;
      paintDormer(g, HOUSE_PAD + (b.w - 4) * TILE_ART, wallTop + 4 - DORMER_UP, 0, lit);
      // A board on an iron arm: a bed, a sword leaning on it, and a mug.
      const x = doorX + 16, y = wallTop - 11;
      g.rect(x - 2, y - 3, 30, 2, INK);
      g.rect(x + 2, y - 1, 1, 3, INK);
      g.rect(x + 22, y - 1, 1, 3, INK);
      g.rect(x - 1, y + 1, 27, 15, OBJECT_WOOD[0]);
      g.rect(x, y + 2, 25, 13, col("#2f5a4c"));
      g.rect(x, y + 2, 25, 1, col("#5a9a7c"));
      g.stamp(x + 2, y + 5, ["w............s", "w.........s.s.", "wppbbbbbbbbs.w", "wppbbbbbbbbbbw", "wwwwwwwwwwwwww", "w............w"], { w: col("#b5773f"), p: WHITE, b: col("#b8433f"), s: STEEL[4] });
      g.stamp(x + 18, y + 5, ["fffff.", "yyyyyh", "yyyyyh", "yyyyy.", "yyyyy."], { f: WHITE, y: col("#f0b63c"), h: col("#d8c9a0") });
    },
  },
});
