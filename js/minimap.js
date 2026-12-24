// ---------------------------------------------------------------------------
// Minimap (top right) with the clock, and the full-screen map on M. Terrain
// is painted once, tile by tile as the player uncovers it, into an off-screen
// canvas per visited map; each frame only copies a window of it.
// ---------------------------------------------------------------------------

const MINIMAP = { x: 650, y: 8, w: 142, nameH: 15, mapH: 89, clockH: 18 };
const MINIMAP_TILE_PX = 4;
const REVEAL_RADIUS = 8; // tiles
const REVEAL_RADIUS_DARK = 5;
const SMALL_MAP_TILES = 400; // a room this small is known at a glance
const MINIMAP_SENSE_TILES = 11; // how far off monsters show up

const MAP_FOG = "#0b110d";
const MAP_TILE_COLORS = {
  [TILE.GRASS]: "#447f42",
  [TILE.TREE]: "#1e4224",
  [TILE.TALLGRASS]: "#326b37",
  [TILE.WATER]: "#2f6fa0",
  [TILE.PATH]: "#b69a66",
  [TILE.SHRINE]: "#b49af0",
  [TILE.ROCK]: "#80807a",
  [TILE.FLOWER]: "#5c9150",
  [TILE.HERB]: "#5aa552",
  [TILE.MOONLEAF]: "#6fb8b0",
  [TILE.ROOF]: "#97402f",
  [TILE.WALL]: "#5a4632",
  [TILE.DOOR]: "#d9b45c",
  [TILE.FLOOR]: "#7d6243",
  [TILE.RUG]: "#8f4444",
  [TILE.BUSH]: "#29592c",
  [TILE.SAND]: "#cdb67e",
};

// A tile type with no colour of its own gets the average of its actual art.
function mapTileColor(tile) {
  if (MAP_TILE_COLORS[tile]) return MAP_TILE_COLORS[tile];
  let color = "#6a6a6a";
  try {
    const c = document.createElement("canvas");
    c.width = c.height = TILE_SIZE;
    const g = c.getContext("2d", { willReadFrequently: true });
    TILE_DRAWERS[tile](g, 0, 0, 1, 1);
    const data = g.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += data[i + k];
    // Walls read as walls when they are darker than the floor beside them.
    const dim = SOLID_TILES.has(tile) ? 0.7 : 1;
    color = `#${sum.map((v) => Math.round((v / (data.length / 4)) * dim).toString(16).padStart(2, "0")).join("")}`;
  } catch (e) {
    // No drawer for it (or an unreadable canvas): the neutral grey stands.
  }
  MAP_TILE_COLORS[tile] = color;
  return color;
}

function paintMapTile(g, tile, x, y, s) {
  g.fillStyle = shadeColor(mapTileColor(tile), Math.round((pixelHash(x, y, 31) - 0.5) * 14));
  g.fillRect(x * s, y * s, s, s);
  if (s < 4) return;
  const u = Math.max(1, Math.floor(s / 4));
  if (tile === TILE.TREE || tile === TILE.BUSH) {
    g.fillStyle = "#3a6e3a";
    g.fillRect(x * s + u, y * s + u, u * 2, u);
    g.fillStyle = "#142c18";
    g.fillRect(x * s, y * s + s - u, s, u);
  } else if (tile === TILE.WATER && pixelHash(x, y, 12) < 0.35) {
    g.fillStyle = "#5a96c2";
    g.fillRect(x * s + u, y * s + u * 2, u * 2, u);
  } else if (tile === TILE.ROCK) {
    g.fillStyle = "#b0b0a6";
    g.fillRect(x * s + u, y * s + u, u, u);
  } else if (tile === TILE.WALL || tile === TILE.ROOF) {
    g.fillStyle = "rgba(0,0,0,0.3)";
    g.fillRect(x * s, y * s + s - u, s, u);
  }
}

// ---------------------------------------------------------------------------
// Fog of war: one bit per tile per location, kept on state.explored
// ---------------------------------------------------------------------------

function exploredGrid(state, id = state.location) {
  const w = state.map[0].length, h = state.map.length;
  state.explored = state.explored || {};
  let grid = state.explored[id];
  if (!grid || (id === state.location && (grid.w !== w || grid.h !== h))) {
    const old = grid;
    grid = { w, h, bits: new Uint8Array(Math.ceil((w * h) / 8)) };
    // The map changed size since this was saved: keep whatever overlaps.
    if (old) {
      for (let y = 0; y < Math.min(h, old.h); y++) {
        for (let x = 0; x < Math.min(w, old.w); x++) if (gridHas(old, x, y)) gridSet(grid, x, y);
      }
    }
    state.explored[id] = grid;
  }
  return grid;
}

function gridHas(grid, x, y) {
  if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return false;
  const i = y * grid.w + x;
  return (grid.bits[i >> 3] & (1 << (i & 7))) !== 0;
}

function gridSet(grid, x, y) {
  const i = y * grid.w + x;
  grid.bits[i >> 3] |= 1 << (i & 7);
}

registerSaveSection("explored", {
  save: (state) => {
    const out = {};
    for (const [id, g] of Object.entries(state.explored || {})) {
      let bin = "";
      for (const b of g.bits) bin += String.fromCharCode(b);
      out[id] = { w: g.w, h: g.h, bits: btoa(bin) };
    }
    return out;
  },
  load: (state, data) => {
    state.explored = {};
    for (const [id, g] of Object.entries(data || {})) {
      const bits = new Uint8Array(Math.ceil((g.w * g.h) / 8));
      const bin = atob(g.bits);
      for (let i = 0; i < Math.min(bits.length, bin.length); i++) bits[i] = bin.charCodeAt(i);
      state.explored[id] = { w: g.w, h: g.h, bits };
    }
  },
});

// ---------------------------------------------------------------------------
// Terrain canvases, keyed by the map array itself, so travelling, loading a
// save or starting over all pick up the right one without being told
// ---------------------------------------------------------------------------

const terrainCache = new WeakMap(); // map -> { canvas, g, s, painted, scanRow, seenX, seenY }

function terrainFor(state) {
  const map = state.map;
  let t = terrainCache.get(map);
  if (t) return t;
  const w = map[0].length, h = map.length;
  const s = uiClamp(Math.floor(Math.min(MINIMAP.w / w, MINIMAP.mapH / h)), MINIMAP_TILE_PX, 12);
  const canvas = document.createElement("canvas");
  canvas.width = w * s;
  canvas.height = h * s;
  const g = canvas.getContext("2d");
  g.fillStyle = MAP_FOG;
  g.fillRect(0, 0, canvas.width, canvas.height);
  t = { canvas, g, s, painted: new Int16Array(w * h).fill(-1), scanRow: 0, seenX: -1, seenY: -1 };
  terrainCache.set(map, t);
  const grid = exploredGrid(state);
  for (let y = 0; y < h; y++) refreshTerrainRow(state, t, grid, y);
  return t;
}

// Repaints any known tile in the row that no longer matches the map (a felled
// tree, a picked herb).
function refreshTerrainRow(state, t, grid, y) {
  const row = state.map[y];
  for (let x = 0; x < grid.w; x++) {
    const i = y * grid.w + x;
    if (t.painted[i] === row[x] || !gridHas(grid, x, y)) continue;
    paintMapTile(t.g, row[x], x, y, t.s);
    t.painted[i] = row[x];
  }
}

function updateExploration(state) {
  const t = terrainFor(state);
  const grid = exploredGrid(state);
  const p = state.player;
  if (p.tileX !== t.seenX || p.tileY !== t.seenY) {
    t.seenX = p.tileX;
    t.seenY = p.tileY;
    const whole = grid.w * grid.h <= SMALL_MAP_TILES;
    const r = whole ? Math.max(grid.w, grid.h) : currentLocation(state).dark ? REVEAL_RADIUS_DARK : REVEAL_RADIUS;
    for (let y = Math.max(0, p.tileY - r); y <= Math.min(grid.h - 1, p.tileY + r); y++) {
      for (let x = Math.max(0, p.tileX - r); x <= Math.min(grid.w - 1, p.tileX + r); x++) {
        if (whole || (x - p.tileX) ** 2 + (y - p.tileY) ** 2 <= r * r + r) gridSet(grid, x, y);
      }
      refreshTerrainRow(state, t, grid, y);
    }
  }
  // A few rows a frame are re-checked, so an edit shows up within a second.
  for (let i = 0; i < Math.ceil(grid.h / 40); i++) {
    refreshTerrainRow(state, t, grid, t.scanRow);
    t.scanRow = (t.scanRow + 1) % grid.h;
  }
  return t;
}

// ---------------------------------------------------------------------------
// Markers, shared by both maps. Positions are in tiles, tile centres at .5.
// ---------------------------------------------------------------------------

function zoneOf(state, x, y) {
  return typeof zoneAt === "function" ? zoneAt(state, x, y) || null : null;
}

function placeName(state) {
  const zone = state.location === "overworld" && zoneOf(state, state.player.tileX, state.player.tileY);
  return zone ? zone.name : currentLocation(state).name;
}

const MAP_LANDMARKS = { quest_board: "Quest Board", crafting_table: "Crafting Table", campfire: "Campfire", furnace: "Furnace" };

function mapPlaces(state) {
  const grid = exploredGrid(state);
  const places = [];
  const add = (kind, x, y, label) => {
    if (gridHas(grid, x, y)) places.push({ kind, x: x + 0.5, y: y + 0.5, label });
  };
  for (const o of state.placedObjects) if (MAP_LANDMARKS[o.type]) add("landmark", o.x, o.y, MAP_LANDMARKS[o.type]);
  for (const p of currentLocation(state).portals || []) add("door", p.x, p.y, p.label || LOCATIONS[p.to].name);
  for (const n of state.npcs) add("npc", n.x, n.y, n.name);
  return places;
}

function monsterRank(monster) {
  return isBossMonster(monster) ? "boss" : monster.enemy.rank || "normal";
}

function mapMonsters(state) {
  const grid = exploredGrid(state);
  const p = state.player;
  return state.monsters
    .filter((m) => gridHas(grid, m.tileX, m.tileY) && dist2D(m.tileX, m.tileY, p.tileX, p.tileY) <= MINIMAP_SENSE_TILES)
    .map((m) => ({ kind: monsterRank(m), x: m.pixelX / TILE_SIZE + 0.5, y: m.pixelY / TILE_SIZE + 0.5, label: m.enemy.name }));
}

// Targets in another location point at the way there, if it is on this map.
function mapQuestTargets(state) {
  if (typeof getActiveQuestTargets !== "function") return [];
  const seen = new Set();
  const targets = [];
  for (const q of getActiveQuestTargets(state) || []) {
    let { x, y } = q;
    if (q.locationId && q.locationId !== state.location) {
      const portal = (currentLocation(state).portals || []).find((p) => p.to === q.locationId);
      if (!portal) continue;
      ({ x, y } = portal);
    }
    const key = `${x},${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({ kind: "quest", x: x + 0.5, y: y + 0.5, label: "Quest objective" });
  }
  return targets;
}

function drawMapMarker(ctx, kind, x, y, big = false) {
  x = Math.round(x);
  y = Math.round(y);
  const box = (r, color) => {
    ctx.fillStyle = "#10130e";
    ctx.fillRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2);
    ctx.fillStyle = color;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const diamond = (r, color) => {
    for (const [size, c] of [[r + 1, "#10130e"], [r, color]]) {
      ctx.fillStyle = c;
      for (let i = -size; i <= size; i++) ctx.fillRect(x - (size - Math.abs(i)), y + i, (size - Math.abs(i)) * 2 + 1, 1);
    }
  };
  const k = big ? 1 : 0;
  if (kind === "npc") box(2 + k, "#f6d97a");
  else if (kind === "landmark") box(2 + k, "#c98f5a");
  else if (kind === "door") {
    ctx.fillStyle = "#10130e";
    ctx.fillRect(x - 3 - k, y - 4 - k, 6 + k * 2, 8 + k * 2);
    ctx.fillStyle = "#c9b4f0";
    ctx.fillRect(x - 2 - k, y - 3 - k, 4 + k * 2, 6 + k * 2);
    ctx.fillStyle = "#5b4a86";
    ctx.fillRect(x - 1, y - 1, 2 + k, 4 + k);
  } else if (kind === "normal") {
    ctx.fillStyle = "#10130e";
    ctx.fillRect(x - 2 - k, y - 2 - k, 5 + k * 2, 5 + k * 2);
    ctx.fillStyle = "#f0513f";
    ctx.fillRect(x - 1 - k, y - 1 - k, 3 + k * 2, 3 + k * 2);
  } else if (kind === "elite") diamond(4 + k, "#ff9a3c");
  else if (kind === "boss") {
    ctx.fillStyle = "#10130e";
    ctx.fillRect(x - 6, y - 5, 12, 11);
    drawPixelSprite(ctx, UI_SPRITES.skull, { c: "#ff5a4a", d: "#10130e" }, x - 5, y - 4, 1);
  } else if (kind === "quest") {
    const r = 4 + k + (Math.floor(performance.now() / 300) % 2);
    diamond(r, "#ffe14a");
    ctx.fillStyle = "#3a2a10";
    ctx.fillRect(x, y - 2, 1, 3);
    ctx.fillRect(x, y + 2, 1, 1);
  }
}

function drawPlayerArrow(ctx, x, y, angle, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.8, -size * 0.8);
  ctx.lineTo(-size * 0.35, 0);
  ctx.lineTo(-size * 0.8, size * 0.8);
  ctx.closePath();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#10130e";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Minimap widget
// ---------------------------------------------------------------------------

function renderMinimap(ctx, state) {
  const { x, y, w, nameH, mapH, clockH } = MINIMAP;
  const t = updateExploration(state);
  const p = state.player;
  const h = nameH + mapH + clockH;
  state.uiHitboxes.minimapButton = [{ x, y, w, h, run: openWorldMap }];

  ctx.save();
  drawUiPanel(ctx, x, y, w, h, { fill: "rgba(10,14,12,0.88)", corner: 0 });
  ctx.font = `bold 10px ${UI_FONT}`;
  ctx.textAlign = "center";
  ctx.fillStyle = "#f6d97a";
  ctx.fillText(uiFitText(ctx, placeName(state), w - 12), x + w / 2, y + 11);

  // Keep the player centred, but stop at the map's edges; a map smaller than
  // the window sits in the middle of it.
  const mx = x + 1, my = y + nameH, mw = w - 2;
  const px = (p.pixelX / TILE_SIZE + 0.5) * t.s, py = (p.pixelY / TILE_SIZE + 0.5) * t.s;
  const scroll = (at, view, full) => (full <= view ? -Math.floor((view - full) / 2) : Math.round(uiClamp(at - view / 2, 0, full - view)));
  const sx = scroll(px, mw, t.canvas.width), sy = scroll(py, mapH, t.canvas.height);

  ctx.beginPath();
  ctx.rect(mx, my, mw, mapH);
  ctx.clip();
  ctx.fillStyle = MAP_FOG;
  ctx.fillRect(mx, my, mw, mapH);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(t.canvas, mx - sx, my - sy);

  const at = (m) => [mx + m.x * t.s - sx, my + m.y * t.s - sy];
  for (const m of [...mapPlaces(state), ...mapMonsters(state)]) drawMapMarker(ctx, m.kind, ...at(m));
  for (const q of mapQuestTargets(state)) {
    const [qx, qy] = at(q);
    const ex = uiClamp(qx, mx + 7, mx + mw - 7), ey = uiClamp(qy, my + 7, my + mapH - 7);
    drawMapMarker(ctx, "quest", ex, ey);
    // Off the edge: a tick on the side it lies beyond.
    if (Math.abs(ex - qx) + Math.abs(ey - qy) > 6) {
      const a = Math.atan2(qy - ey, qx - ex);
      ctx.fillStyle = "#ffe14a";
      ctx.fillRect(Math.round(ex + Math.cos(a) * 6) - 1, Math.round(ey + Math.sin(a) * 6) - 1, 3, 3);
    }
  }
  drawPlayerArrow(ctx, mx + px - sx, my + py - sy, p.facingAngle, 6);
  ctx.restore();

  renderClock(ctx, state, x, y + nameH + mapH, w, clockH);
}

// In-world hours: a day (DAY_LENGTH ticks) runs 06:00 to 21:00, night the rest.
function worldClock(turnCount) {
  const phase = turnCount % CYCLE_LENGTH;
  const hours = phase < DAY_LENGTH ? 6 + (phase / DAY_LENGTH) * 15 : 21 + ((phase - DAY_LENGTH) / NIGHT_LENGTH) * 9;
  const total = Math.floor(((hours % 24) * 60) / 10) * 10;
  const pad = (n) => String(n).padStart(2, "0");
  return { day: Math.floor(turnCount / CYCLE_LENGTH) + 1, time: `${pad(Math.floor(total / 60))}:${pad(total % 60)}`, phase };
}

function renderClock(ctx, state, x, y, w, h) {
  const { day, time, phase } = worldClock(state.turnCount);
  const night = isNightTime(state.turnCount);
  ctx.save();
  // A strip of the whole cycle along the bottom, daylight then dark.
  const dayW = Math.round(((w - 2) * DAY_LENGTH) / CYCLE_LENGTH);
  ctx.fillStyle = "#7a6426";
  ctx.fillRect(x + 1, y + h - 4, dayW, 3);
  ctx.fillStyle = "#2c3a66";
  ctx.fillRect(x + 1 + dayW, y + h - 4, w - 2 - dayW, 3);
  ctx.fillStyle = night ? "#c9d6f0" : "#ffe58a";
  ctx.fillRect(x + 1 + Math.round(((w - 5) * phase) / CYCLE_LENGTH), y + h - 4, 3, 3);

  const cx = x + 11, cy = y + 7;
  if (night) {
    ctx.fillRect(cx - 3, cy - 4, 5, 2);
    ctx.fillRect(cx - 5, cy - 2, 5, 4);
    ctx.fillRect(cx - 3, cy + 2, 6, 2);
    ctx.fillRect(cx + 1, cy + 1, 3, 1);
  } else {
    ctx.fillRect(cx - 3, cy - 3, 6, 6);
    for (const [dx, dy] of [[-6, -1], [4, -1], [-1, -6], [-1, 4]]) ctx.fillRect(cx + dx, cy + dy, 2, 2);
  }
  ctx.font = `bold 10px ${UI_FONT}`;
  ctx.textAlign = "left";
  const dusk = !night && phase > DAY_LENGTH - 30;
  ctx.fillStyle = night ? "#c9d6f0" : dusk ? "#f0a070" : UI_TEXT;
  ctx.fillText(time, x + 22, y + 11);
  ctx.fillStyle = "#cfd8cf";
  ctx.fillText(dusk ? "Dusk is near" : `Day ${day}`, x + 56, y + 11);
  if (!dusk) {
    ctx.textAlign = "right";
    ctx.fillStyle = UI_DIM;
    ctx.fillText("M: map", x + w - 6, y + 11);
  }
  ctx.restore();
}

registerHudWidget(renderMinimap);

// ---------------------------------------------------------------------------
// Full-screen map
// ---------------------------------------------------------------------------

const WORLD_MAP_PANEL = { x: 16, y: 14, w: 768, h: 572 };
const WORLD_MAP_AREA = { x: 28, y: 58, w: 744, h: 476 };
const worldMapView = { map: null, canvas: null, s: 1, zones: [] };

function openWorldMap(state) {
  buildWorldMapView(state);
  state.mode = "MAP";
  playSound("open");
}

// Painted once on opening, at whatever whole-pixel scale fits.
function buildWorldMapView(state) {
  const map = state.map;
  const grid = exploredGrid(state);
  const w = grid.w, h = grid.h;
  const s = uiClamp(Math.floor(Math.min(WORLD_MAP_AREA.w / w, WORLD_MAP_AREA.h / h)), 1, 32);
  const canvas = document.createElement("canvas");
  canvas.width = w * s;
  canvas.height = h * s;
  const g = canvas.getContext("2d");
  const zones = new Map(); // id -> { zone, n, sx, sy }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!gridHas(grid, x, y)) {
        g.fillStyle = shadeColor(MAP_FOG, Math.round(pixelHash(x, y, 5) * 7));
        g.fillRect(x * s, y * s, s, s);
        continue;
      }
      paintMapTile(g, map[y][x], x, y, s);
      const zone = zoneOf(state, x, y);
      if (!zone) continue;
      const z = zones.get(zone.id) || { zone, n: 0, sx: 0, sy: 0 };
      z.n += 1;
      z.sx += x;
      z.sy += y;
      zones.set(zone.id, z);
      // A dotted line where one zone gives way to the next.
      const right = x + 1 < w && zoneOf(state, x + 1, y), below = y + 1 < h && zoneOf(state, x, y + 1);
      g.fillStyle = "rgba(255,244,214,0.55)";
      if (right && right.id !== zone.id && y % 2 === 0) g.fillRect((x + 1) * s - 1, y * s, 2, s);
      if (below && below.id !== zone.id && x % 2 === 0) g.fillRect(x * s, (y + 1) * s - 1, s, 2);
    }
  }
  Object.assign(worldMapView, {
    map, canvas, s,
    // One zone covering the whole place says nothing its title doesn't.
    zones: zones.size > 1 ? [...zones.values()].filter((z) => z.n >= 40).map((z) => ({ ...z.zone, x: z.sx / z.n + 0.5, y: z.sy / z.n + 0.5 })) : [],
  });
}

function updateWorldMap(state) {
  const closed = uiHitAt(state.uiHitboxes.mapClose, Input.clickPos);
  if (Input.cancelPressed() || Input.confirmPressed() || Input.wasPressed("KeyM") || Input.menuPressed() || closed) {
    state.mode = "OVERWORLD";
    playSound("menu_select");
  }
}

function renderWorldMap(ctx, state, canvasW, canvasH) {
  if (worldMapView.map !== state.map) buildWorldMapView(state);
  const { canvas: terrain, s, zones } = worldMapView;
  const panel = WORLD_MAP_PANEL, area = WORLD_MAP_AREA;
  ctx.save();
  ctx.fillStyle = "rgba(4,8,6,0.7)";
  ctx.fillRect(0, 0, canvasW, canvasH);
  drawUiPanel(ctx, panel.x, panel.y, panel.w, panel.h, { fill: "rgba(12,18,14,0.97)" });
  drawPixelText(ctx, currentLocation(state).name, canvasW / 2, panel.y + 14, 3, { align: "center" });

  const ox = Math.round(area.x + (area.w - terrain.width) / 2), oy = Math.round(area.y + (area.h - terrain.height) / 2);
  ctx.fillStyle = "#000";
  ctx.fillRect(ox - 3, oy - 3, terrain.width + 6, terrain.height + 6);
  ctx.strokeStyle = "#7a6426";
  ctx.lineWidth = 1;
  ctx.strokeRect(ox - 2.5, oy - 2.5, terrain.width + 5, terrain.height + 5);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(terrain, ox, oy);
  const at = (m) => [ox + m.x * s, oy + m.y * s];

  const taken = []; // label boxes already on the map
  const free = (b) =>
    b.x >= ox && b.y >= oy && b.x + b.w <= ox + terrain.width && b.y + b.h <= oy + terrain.height &&
    !taken.some((o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h);

  const places = mapPlaces(state), quests = mapQuestTargets(state);
  const markers = [...places, ...mapMonsters(state), ...quests];
  const p = state.player;
  const player = { x: p.pixelX / TILE_SIZE + 0.5, y: p.pixelY / TILE_SIZE + 0.5 };
  for (const m of [...markers, player]) {
    const [x, y] = at(m);
    taken.push({ x: x - 6, y: y - 6, w: 12, h: 12 });
  }

  ctx.font = `bold 11px ${UI_FONT}`;
  for (const m of places) {
    const [x, y] = at(m);
    const w = Math.ceil(ctx.measureText(m.label).width) + 4;
    const spots = [[x - w / 2, y + 7], [x - w / 2, y - 21], [x + 8, y - 7], [x - 8 - w, y - 7], [x + 6, y + 5], [x - 6 - w, y - 19], [x + 6, y - 21], [x - 6 - w, y + 5], [x - w / 2, y + 22], [x - w / 2, y - 36]];
    const spot = spots.map(([bx, by]) => ({ x: bx, y: by, w, h: 14 })).find(free);
    if (!spot) continue;
    taken.push(spot);
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(8,12,9,0.6)";
    ctx.fillRect(spot.x, spot.y, spot.w, spot.h);
    drawHudText(ctx, m.label, spot.x + 2, spot.y + 11, m.kind === "door" ? "#ddd0f8" : m.kind === "npc" ? "#f6e4a8" : "#e8c9a0");
  }

  for (const z of zones) {
    const range = `Lv ${z.minLevel}-${z.maxLevel}`;
    const scale = fitPixelScale(z.name, 190, 2);
    const w = pixelTextWidth(z.name, scale) + 8, h = 34;
    const [zx, zy] = at(z);
    // Slide off anything already there, nearest free spot first.
    let box = null;
    for (let r = 0; r <= 120 && !box; r += 12) {
      for (const [dx, dy] of [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1], [1, -1], [-1, 1]]) {
        const b = { x: uiClamp(zx - w / 2 + dx * r, ox + 2, ox + terrain.width - w - 2), y: uiClamp(zy - h / 2 + dy * r, oy + 2, oy + terrain.height - h - 2), w, h };
        if (free(b)) {
          box = b;
          break;
        }
      }
    }
    if (!box) continue;
    taken.push(box);
    ctx.fillStyle = "rgba(8,12,9,0.45)";
    ctx.fillRect(box.x, box.y, w, h);
    drawPixelText(ctx, z.name, box.x + w / 2, box.y + 3, scale, { align: "center", top: "#ffffff", bottom: z.color || UI_GOLD, outline: "#0b110d" });
    ctx.font = `bold 11px ${UI_FONT}`;
    ctx.textAlign = "center";
    drawHudText(ctx, range, box.x + w / 2, box.y + 30, z.minLevel > p.level + 2 ? "#f08a6a" : "#e8f0d8");
  }

  for (const m of markers) drawMapMarker(ctx, m.kind, ...at(m), true);
  drawPlayerArrow(ctx, ...at(player), p.facingAngle, 8);

  renderMapLegend(ctx, state, quests.length > 0);
  const mouse = Input.mousePos;
  const over = markers.find((m) => {
    const [x, y] = at(m);
    return Math.abs(mouse.x - x) <= 7 && Math.abs(mouse.y - y) <= 7;
  });
  if (over) drawHudTooltip(ctx, over.label, mouse.x + 12, mouse.y - 26);
  ctx.restore();
}

function renderMapLegend(ctx, state, hasQuests) {
  const { x, y, w, h } = WORLD_MAP_PANEL;
  const ly = y + h - 20;
  let lx = x + 24;
  const entries = [["player", "You"], ["npc", "Folk"], ["landmark", "Landmark"], ["door", "Way through"], ["normal", "Monster"], ["elite", "Elite"], ["boss", "Boss"]];
  if (hasQuests) entries.push(["quest", "Quest"]);
  ctx.font = `12px ${UI_FONT}`;
  ctx.textAlign = "left";
  for (const [kind, label] of entries) {
    if (kind === "player") drawPlayerArrow(ctx, lx, ly, -Math.PI / 2, 7);
    else drawMapMarker(ctx, kind, lx, ly, true);
    ctx.fillStyle = "#cfd8cf";
    ctx.fillText(label, lx + 11, ly + 4);
    lx += 11 + ctx.measureText(label).width + 20;
  }
  const label = "Close (M)";
  const bw = 88, bx = x + w - bw - 14, by = y + 12;
  const hover = pointInRect(Input.mousePos.x, Input.mousePos.y, { x: bx, y: by, w: bw, h: 24 });
  ctx.fillStyle = hover ? "rgba(232,201,122,0.25)" : "rgba(255,255,255,0.06)";
  ctx.fillRect(bx, by, bw, 24);
  ctx.strokeStyle = UI_GOLD;
  ctx.lineWidth = 1;
  ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, 23);
  ctx.fillStyle = UI_TEXT;
  ctx.textAlign = "center";
  ctx.fillText(label, bx + bw / 2, by + 16);
  state.uiHitboxes.mapClose = [{ x: bx, y: by, w: bw, h: 24 }];
}

registerMode("MAP", { update: updateWorldMap, render: renderWorldMap });

registerUpdater((state) => {
  if (!Input.wasPressed("KeyM")) return;
  if (state.contextMenu || state.placingItem || state.fishing.active || state.storePrompt) return;
  openWorldMap(state);
});
