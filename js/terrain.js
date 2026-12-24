// ---------------------------------------------------------------------------
// How the zones look and heal: drawers for their tiles, a colour wash that
// gives each its own light, and the slow regrowth of whatever was gathered.
// ---------------------------------------------------------------------------

function speckleTile(ctx, px, py, tx, ty, base, specks, count) {
  ctx.fillStyle = base;
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = specks[i % specks.length];
    ctx.fillRect(px + Math.floor(pixelHash(tx, ty, i * 2) * 10) * PX_UNIT, py + Math.floor(pixelHash(tx, ty, i * 2 + 1) * 10) * PX_UNIT, PX_UNIT, PX_UNIT);
  }
}

// Fills [x, y, w, h] boxes given in PX_UNIT cells within the tile.
function tileBoxes(ctx, px, py, color, boxes) {
  ctx.fillStyle = color;
  for (const [x, y, w, h] of boxes) ctx.fillRect(px + x * PX_UNIT, py + y * PX_UNIT, w * PX_UNIT, h * PX_UNIT);
}

function drawMudTile(ctx, px, py, tx, ty) {
  speckleTile(ctx, px, py, tx, ty, "#5a4a30", ["#4a3c26", "#6d5b3c", "#4a3c26", "#3f3a2c"], 9);
  if (pixelHash(tx, ty, 77) < 0.3) tileBoxes(ctx, px, py, "#46503f", [[3, 4, 4, 1], [2, 5, 6, 1], [4, 6, 3, 1]]);
}

function drawDeadTreeTile(ctx, px, py, tx, ty) {
  drawGrassTile(ctx, px, py, tx, ty);
  tileBoxes(ctx, px, py, "rgba(0,0,0,0.28)", [[2, 9, 6, 1]]);
  tileBoxes(ctx, px, py, "#4a4036", [[4, 3, 2, 7], [3, 9, 4, 1], [2, 3, 2, 1], [1, 1, 1, 2], [6, 4, 2, 1], [8, 2, 1, 2], [4, 0, 1, 3], [6, 1, 1, 2]]);
  tileBoxes(ctx, px, py, "#6d6152", [[4, 3, 1, 6], [1, 1, 1, 1], [8, 2, 1, 1], [4, 0, 1, 1]]);
}

function drawReedsTile(ctx, px, py, tx, ty) {
  speckleTile(ctx, px, py, tx, ty, "#4c4a2c", ["#3f3d25", "#5d5a36"], 6);
  for (let i = 0; i < 7; i++) {
    const x = Math.floor(pixelHash(tx, ty, i * 3 + 50) * 10);
    const h = 4 + Math.floor(pixelHash(tx, ty, i * 3 + 51) * 5);
    tileBoxes(ctx, px, py, i % 2 ? "#7c8a3e" : "#5f6e33", [[x, 10 - h, 1, h]]);
    if (i % 3 === 0) tileBoxes(ctx, px, py, "#8a5a34", [[x, 9 - h, 1, 2]]);
  }
}

function drawThicketTile(ctx, px, py, tx, ty) {
  speckleTile(ctx, px, py, tx, ty, "#18301f", ["#23482c", "#1d3a25", "#2f5c38", "#10241a"], 26);
  for (let i = 0; i < 4; i++) {
    const x = Math.floor(pixelHash(tx, ty, i + 90) * 8), y = Math.floor(pixelHash(tx, ty, i + 95) * 8);
    tileBoxes(ctx, px, py, "#5a3b3a", [[x, y, 2, 1], [x + 1, y + 1, 1, 1]]);
  }
}

function drawGlowcapTile(ctx, px, py, tx, ty) {
  drawGrassTile(ctx, px, py, tx, ty);
  const glow = 0.25 + Math.sin(gameNow() / 600 + tx + ty) * 0.1;
  tileBoxes(ctx, px, py, `rgba(120,230,210,${glow.toFixed(2)})`, [[1, 2, 8, 6], [2, 1, 6, 8]]);
  tileBoxes(ctx, px, py, "#d8e8d0", [[3, 6, 1, 2], [6, 5, 1, 3]]);
  tileBoxes(ctx, px, py, "#4fc0b0", [[2, 5, 3, 1], [5, 4, 3, 1], [6, 3, 1, 1]]);
  tileBoxes(ctx, px, py, "#c8fff0", [[3, 5, 1, 1], [6, 4, 1, 1]]);
}

function drawPaleStoneTile(ctx, px, py, tx, ty) {
  speckleTile(ctx, px, py, tx, ty, "#a9b0b8", ["#9aa1aa", "#bcc3ca"], 7);
  tileBoxes(ctx, px, py, "#7f868f", [[0, 9, 10, 1], [9, 0, 1, 10]]);
  if (pixelHash(tx, ty, 21) < 0.5) tileBoxes(ctx, px, py, "#7f868f", [[4, 0, 1, 5], [0, 5, 5, 1]]);
  if (pixelHash(tx, ty, 22) < 0.35) tileBoxes(ctx, px, py, "#6f9a6a", [[7, 7, 2, 1], [8, 6, 1, 1]]);
}

function drawRuinTile(ctx, px, py, tx, ty) {
  drawPaleStoneTile(ctx, px, py, tx, ty);
  const top = 1 + Math.floor(pixelHash(tx, ty, 23) * 3);
  tileBoxes(ctx, px, py, "rgba(0,0,0,0.3)", [[1, 9, 9, 1]]);
  tileBoxes(ctx, px, py, "#c9ced6", [[1, top, 8, 9 - top]]);
  tileBoxes(ctx, px, py, "#e6eaf0", [[1, top, 8, 1], [1, top, 1, 9 - top]]);
  tileBoxes(ctx, px, py, "#8a919c", [[8, top + 1, 1, 8 - top], [1, 6, 8, 1], [4, top + 1, 1, 5 - top], [6, 7, 1, 2], [1, 9, 8, 0.5]]);
}

function drawGraveTile(ctx, px, py, tx, ty) {
  drawGrassTile(ctx, px, py, tx, ty);
  tileBoxes(ctx, px, py, "#4d3f2c", [[2, 8, 6, 2]]);
  tileBoxes(ctx, px, py, "#8d939b", [[3, 2, 4, 7], [2, 3, 6, 6]]);
  tileBoxes(ctx, px, py, "#b3b9c0", [[3, 2, 4, 1], [2, 3, 1, 5]]);
  tileBoxes(ctx, px, py, "#5f656d", [[4, 4, 2, 1], [4.5, 3.5, 1, 3]]);
}

function drawFenceTile(ctx, px, py, tx, ty) {
  drawGrassTile(ctx, px, py, tx, ty);
  tileBoxes(ctx, px, py, "#6b4a2f", [[1, 3, 2, 6], [7, 3, 2, 6], [0, 7, 10, 1]]);
  tileBoxes(ctx, px, py, "#8a6a45", [[0, 4, 10, 1], [1, 3, 1, 5], [7, 3, 1, 5]]);
}

function drawWellTile(ctx, px, py, tx, ty) {
  drawGrassTile(ctx, px, py, tx, ty);
  tileBoxes(ctx, px, py, "#6f7278", [[1, 5, 8, 4], [2, 9, 6, 1]]);
  tileBoxes(ctx, px, py, "#9a9ea6", [[1, 5, 8, 1], [1, 7, 2, 1], [5, 7, 2, 1]]);
  tileBoxes(ctx, px, py, "#1f3f57", [[2, 6, 6, 1]]);
  tileBoxes(ctx, px, py, "#6b4a2f", [[1, 2, 1, 4], [8, 2, 1, 4], [4, 2, 1, 3]]);
  tileBoxes(ctx, px, py, "#8a4632", [[0, 0, 10, 2]]);
}

function drawHouseDoorTile(ctx, px, py, tx, ty) {
  drawWallTile(ctx, px, py, tx, ty);
  tileBoxes(ctx, px, py, "#3a2a1a", [[2, 1, 6, 9]]);
  tileBoxes(ctx, px, py, "#7d5a34", [[3, 2, 4, 8]]);
  tileBoxes(ctx, px, py, "#5f4327", [[5, 2, 0.5, 8], [3, 5, 4, 0.5]]);
  tileBoxes(ctx, px, py, "#e8c97a", [[6, 6, 1, 1]]);
}

function drawCryptFloorTile(ctx, px, py, tx, ty) {
  speckleTile(ctx, px, py, tx, ty, (tx + ty) % 2 ? "#3b3946" : "#413f4d", ["#33313d", "#4b4958"], 6);
  tileBoxes(ctx, px, py, "#2a2833", [[0, 9.5, 10, 0.5], [9.5, 0, 0.5, 10]]);
  if (pixelHash(tx, ty, 24) < 0.12) tileBoxes(ctx, px, py, "#8d8776", [[3, 6, 3, 1], [2, 5, 1, 1], [6, 7, 1, 1]]);
}

function drawCryptWallTile(ctx, px, py, tx, ty) {
  // Rock with no room beside it is left as darkness.
  const { map } = state;
  let buried = true;
  for (let dy = -1; dy <= 1 && buried; dy++) {
    for (let dx = -1; dx <= 1; dx++) if (map[ty + dy] && ![undefined, TILE.CRYPT_WALL].includes(map[ty + dy][tx + dx])) buried = false;
  }
  ctx.fillStyle = buried ? "#0d0c12" : "#24222c";
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
  if (buried) return;
  for (let row = 0; row < 3; row++) {
    const shift = (row + ty) % 2 ? 0 : -2;
    for (let col = 0; col < 4; col++) {
      const x = Math.max(0, shift + col * 4), right = Math.min(10, shift + col * 4 + 3.5);
      if (right <= x) continue;
      tileBoxes(ctx, px, py, pixelHash(tx * 4 + col, ty * 3 + row, 25) < 0.5 ? "#55515f" : "#4c4856", [[x, row * 3.4, right - x, 2.9]]);
      tileBoxes(ctx, px, py, "#676273", [[x, row * 3.4, right - x, 0.5]]);
    }
  }
}

function drawCryptGateTile(ctx, px, py, tx, ty) {
  drawCryptFloorTile(ctx, px, py, tx, ty);
  tileBoxes(ctx, px, py, "#14121a", [[0, 0, 10, 10]]);
  tileBoxes(ctx, px, py, "#7a7488", [[1, 0, 1, 10], [4, 0, 1, 10], [7, 0, 1, 10], [0, 2, 10, 1], [0, 7, 10, 1]]);
  tileBoxes(ctx, px, py, "#a49db5", [[1, 0, 0.5, 10], [4, 0, 0.5, 10], [7, 0, 0.5, 10]]);
  tileBoxes(ctx, px, py, "#e8c97a", [[4, 4, 2, 2]]);
}

function drawCryptStairsTile(ctx, px, py, tx, ty) {
  tileBoxes(ctx, px, py, "#0b0a10", [[0, 0, 10, 10]]);
  for (let i = 0; i < 4; i++) tileBoxes(ctx, px, py, ["#1b1924", "#2b2836", "#3d3a4a", "#565264"][i], [[1, 1 + i * 2.2, 8, 1.6]]);
  tileBoxes(ctx, px, py, "#67627a", [[0, 0, 1, 10], [9, 0, 1, 10], [0, 0, 10, 1]]);
}

function drawBrazierTile(ctx, px, py, tx, ty) {
  if (state.location === "crypt") drawCryptFloorTile(ctx, px, py, tx, ty);
  else drawGrassTile(ctx, px, py, tx, ty);
  const lick = Math.floor(gameNow() / 130 + tx * 3) % 3;
  tileBoxes(ctx, px, py, "rgba(246,169,74,0.22)", [[0, 1, 10, 7], [1, 0, 8, 9]]);
  tileBoxes(ctx, px, py, "#3a3742", [[2, 6, 6, 1], [3, 7, 4, 1], [4, 8, 2, 1], [2, 9, 6, 1]]);
  tileBoxes(ctx, px, py, "#e8793a", [[3, 4, 4, 2], [3 + lick, 2, 1, 2]]);
  tileBoxes(ctx, px, py, "#f6d97a", [[4, 5, 2, 1], [5 - (lick >> 1), 3, 1, 2]]);
}

Object.assign(TILE_DRAWERS, {
  [TILE.MUD]: drawMudTile,
  [TILE.DEAD_TREE]: drawDeadTreeTile,
  [TILE.REEDS]: drawReedsTile,
  [TILE.THICKET]: drawThicketTile,
  [TILE.GLOWCAP]: drawGlowcapTile,
  [TILE.PALE_STONE]: drawPaleStoneTile,
  [TILE.RUIN]: drawRuinTile,
  [TILE.GRAVE]: drawGraveTile,
  [TILE.FENCE]: drawFenceTile,
  [TILE.WELL]: drawWellTile,
  [TILE.HOUSE_DOOR]: drawHouseDoorTile,
  [TILE.CRYPT_FLOOR]: drawCryptFloorTile,
  [TILE.CRYPT_WALL]: drawCryptWallTile,
  [TILE.CRYPT_GATE]: drawCryptGateTile,
  [TILE.CRYPT_STAIRS]: drawCryptStairsTile,
  [TILE.BRAZIER]: drawBrazierTile,
});

for (const t of [TILE.DEAD_TREE, TILE.THICKET, TILE.RUIN, TILE.HOUSE_DOOR, TILE.CRYPT_WALL, TILE.CRYPT_GATE]) PROJECTILE_BLOCKERS.add(t);

// --- zone light ------------------------------------------------------------

const ZONE_WASH = { // r, g, b, alpha
  glade: [255, 236, 150, 0.05],
  mire: [70, 66, 24, 0.34],
  thornwild: [8, 34, 40, 0.34],
  shrine_reach: [196, 208, 240, 0.22],
};

let zoneWashCache = null;

// One colour per tile, averaged with its neighbours' so borders fade.
function zoneWashGrid() {
  if (zoneWashCache) return zoneWashCache;
  const zones = overworldZoneGrid();
  zoneWashCache = zones.map((row, y) => row.map((_, x) => {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const z = zones[y + dy] && zones[y + dy][x + dx];
        if (!z) continue;
        const [zr, zg, zb, za] = ZONE_WASH[z];
        r += zr * za; g += zg * za; b += zb * za; a += za; n += 1;
      }
    }
    return `rgba(${Math.round(r / a)},${Math.round(g / a)},${Math.round(b / a)},${(a / n).toFixed(3)})`;
  }));
  return zoneWashCache;
}

// Rounds world coordinates to whole screen pixels. Translucent shapes laid
// edge to edge would otherwise show a seam while the camera is between pixels.
function screenSnapper(ctx) {
  const { e, f } = ctx.getTransform();
  return { x: (v) => Math.round(v + e) - e, y: (v) => Math.round(v + f) - f };
}

registerWorldLayer("ground", (ctx, state) => {
  if (state.location !== "overworld") return;
  const wash = zoneWashGrid();
  const snap = screenSnapper(ctx);
  const x0 = Math.max(0, Math.floor(Camera.x / TILE_SIZE)), x1 = Math.min(MAP_COLS - 1, Math.floor((Camera.x + canvas.width) / TILE_SIZE));
  const y0 = Math.max(0, Math.floor(Camera.y / TILE_SIZE)), y1 = Math.min(MAP_ROWS - 1, Math.floor((Camera.y + canvas.height) / TILE_SIZE));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1;) {
      let end = x + 1;
      while (end <= x1 && wash[y][end] === wash[y][x]) end += 1;
      ctx.fillStyle = wash[y][x];
      const left = snap.x(x * TILE_SIZE), top = snap.y(y * TILE_SIZE);
      ctx.fillRect(left, top, snap.x(end * TILE_SIZE) - left, snap.y((y + 1) * TILE_SIZE) - top);
      x = end;
    }
  }
});

// Mud drags at the feet.
registerStatSource((player) => (player.inMud ? { moveSpeed: -0.22 } : null));
registerUpdater((state) => {
  const p = state.player;
  p.inMud = state.location === "overworld" && state.map[p.tileY][p.tileX] === TILE.MUD;
});

// A dead tree can be felled like a live one.
registerUpdater((state) => {
  const target = facingTile(state.player);
  if (state.player.moving || !state.map[target.y] || state.map[target.y][target.x] !== TILE.DEAD_TREE) return;
  const clicked = Input.clickPos && hasItem(state, "axe") && screenToTile(Input.clickPos);
  if (Input.confirmPressed() || (clicked && clicked.x === target.x && clicked.y === target.y)) {
    Input.clickPos = null;
    hitResourceNode(state, target.x, target.y, TILE.TREE);
  }
});

// --- regrowth --------------------------------------------------------------
// Anything gathered or felled comes back after a few in-game days, but only
// out of the player's sight and never under something they built.

const REGROW_DAYS = {
  [TILE.HERB]: 2, [TILE.MOONLEAF]: 3, [TILE.BUSH]: 2, [TILE.SAND]: 2, [TILE.TREE]: 4, [TILE.DEAD_TREE]: 4, [TILE.ROCK]: 5,
};
const REGROW_CHECK_MS = 4000;
const REGROW_SIGHT = 14; // tiles

function overworldBundle(state) {
  return state.location === "overworld" ? state : state.locationStore.overworld;
}

// Schedules every cleared tile that isn't already waiting to come back.
function scheduleRegrowth(state) {
  const world = overworldBundle(state);
  if (!world) return;
  const fresh = pristineOverworld();
  const waiting = new Set((state.regrowth || []).map((r) => `${r.x},${r.y}`));
  state.regrowth = state.regrowth || [];
  for (let y = 0; y < MAP_ROWS; y++) {
    for (let x = 0; x < MAP_COLS; x++) {
      if (world.map[y][x] !== TILE.GRASS || !REGROW_DAYS[fresh[y][x]] || waiting.has(`${x},${y}`)) continue;
      state.regrowth.push({ x, y, at: state.turnCount + REGROW_DAYS[fresh[y][x]] * CYCLE_LENGTH });
    }
  }
}

function updateRegrowth(state) {
  if (!state.regrowth || !state.regrowth.length) return;
  const world = overworldBundle(state);
  const fresh = pristineOverworld();
  const p = state.player;
  const outside = state.location === "overworld";
  state.regrowth = state.regrowth.filter((r) => {
    if (state.turnCount < r.at) return true;
    if (world.map[r.y][r.x] !== TILE.GRASS) return false; // changed by something else since
    if (outside && chebyshevDist(r.x, r.y, p.tileX, p.tileY) < REGROW_SIGHT) return true;
    const taken = (o) => (o.tileX ?? o.x) === r.x && (o.tileY ?? o.y) === r.y;
    if (world.placedObjects.some(taken) || world.monsters.some(taken) || world.animals.some(taken)) return true;
    world.map[r.y][r.x] = fresh[r.y][r.x];
    return false;
  });
}

let regrowthDirty = false;
GameEvents.on("resourceGathered", () => { regrowthDirty = true; });
GameEvents.on("gameLoaded", () => { regrowthDirty = true; });
registerUpdater((state) => {
  if (gameNow() < (state.nextRegrowthCheckAt || 0)) return;
  state.nextRegrowthCheckAt = gameNow() + REGROW_CHECK_MS;
  if (regrowthDirty) {
    regrowthDirty = false;
    scheduleRegrowth(state);
  }
  updateRegrowth(state);
});

registerSaveSection("regrowth", {
  save: (state) => state.regrowth || [],
  load: (state, data) => { state.regrowth = data || []; },
});
