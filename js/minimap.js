// ---------------------------------------------------------------------------
// Minimap (top right) with the clock, and what both maps share: how much of
// each place has been seen, and what is worth marking there. Terrain is
// painted once, tile by tile as the player uncovers it, into an off-screen
// canvas; each frame only copies a window of it. The map on M is parchment.js.
// ---------------------------------------------------------------------------

const MINIMAP = { x: 650, y: 8, w: 142, nameH: 15, mapH: 89, clockH: 18 };
const MINIMAP_TILE_PX = 4;
const REVEAL_RADIUS = 8; // tiles
const REVEAL_RADIUS_DARK = 5;
const SMALL_MAP_TILES = 400; // a room this small is known at a glance
const MINIMAP_SENSE_TILES = 11; // how far off monsters show up
const CHARTED_ZONES = new Set(["kelowna", "north_kelowna"]); // everyone knows their way round these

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
  [TILE.MUD]: "#6b5238",
  [TILE.DEAD_TREE]: "#4a4636",
  [TILE.REEDS]: "#6f8a4a",
  [TILE.THICKET]: "#24382a",
  [TILE.GLOWCAP]: "#4a8a80",
  [TILE.PALE_STONE]: "#a9a6b4",
  [TILE.RUIN]: "#7d7a88",
  [TILE.GRAVE]: "#8a8894",
  [TILE.FENCE]: "#8a6a42",
  [TILE.HOUSE_DOOR]: "#6e4a2c",
  [TILE.COBBLE]: "#a29a8c",
  [TILE.RAMPART]: "#6c6a70",
  [TILE.GATEHOUSE]: "#a29a8c",
  [TILE.WATCHTOWER]: "#8e8c94",
  [TILE.WHEAT]: "#d3ab4c",
  [TILE.FRUIT_TREE]: "#5a8a3a",
  [TILE.PLANTER]: "#8a7a5a",
  [TILE.FOUNTAIN]: "#6fb0d8",
  [TILE.LAMP_POST]: "#a29a8c",
  [TILE.CRATES]: "#8a6a42",
  [TILE.BARRELS]: "#7d5c38",
  [TILE.CART]: "#8a6a42",
  [TILE.HAY]: "#d8b860",
  [TILE.SCARECROW]: "#d3ab4c",
  [TILE.SIGNPOST]: "#8a6a42",
  [TILE.WINDMILL]: "#e0d4bc",
  [TILE.TENT]: "#a8704a",
  [TILE.STALL_GOODS]: "#4f8dae",
  [TILE.STALL_SMITH]: "#b0573a",
  [TILE.STALL_ALCHEMIST]: "#5aa57a",
  [TILE.STALL_HUNTER]: "#8a9a4a",
  [TILE.GREAT_TREE]: "#173a22",
  [TILE.GIANT_SHROOM]: "#a85a6a",
  [TILE.WEB]: "#b8b8c4",
  [TILE.BONES]: "#c8c0a8",
  [TILE.IDOL]: "#7a8a78",
  [TILE.PIER]: "#8a6a42",
  [TILE.GIANT_FLOWER]: "#c85a7a",
  [TILE.ROWBOAT]: "#8a6a42",
  [TILE.STUMP]: "#7a5c3a",
  [TILE.FORGE]: "#d87a3a",
};

// Stands in for ground something bigger is built over.
const BUILT_OVER = "#7d6a58";

// A tile type with no colour of its own gets the average of its actual art.
function mapTileColor(tile) {
  if (tile === TILE.BLOCKED) return BUILT_OVER;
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
  if (tile === TILE.TREE || tile === TILE.BUSH || tile === TILE.THICKET || tile === TILE.GREAT_TREE) {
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

// The tiles of any place, visited or not.
function tilesOf(state, id) {
  if (id === state.location) return state.map;
  if (REGIONS[id]) return pristineMap(id);
  const stored = state.locationStore[id];
  return stored ? stored.map : LOCATIONS[id].buildMap();
}

function exploredGrid(state, id = state.location) {
  state.explored = state.explored || {};
  let grid = state.explored[id];
  if (grid && id !== state.location) return grid;
  const map = tilesOf(state, id), w = map[0].length, h = map.length;
  if (!grid || grid.w !== w || grid.h !== h) {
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

// Nothing here is hidden: a charted zone, or a room taken in at a glance.
function isWhollyKnown(id, w, h) {
  return CHARTED_ZONES.has(id) || w * h <= SMALL_MAP_TILES;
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
      if (!LOCATIONS[id] || !g || !(g.w > 0 && g.h > 0) || typeof g.bits !== "string") continue; // a place this version doesn't have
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
    const whole = isWhollyKnown(state.location, grid.w, grid.h);
    const r = whole ? (t.whole ? 0 : Math.max(grid.w, grid.h)) : currentLocation(state).dark ? REVEAL_RADIUS_DARK : REVEAL_RADIUS;
    t.whole = whole;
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

function placeName(state) {
  return (zoneAt(state) || currentLocation(state)).name;
}

// Things the player (or the town) has put down that are worth finding again.
const MAP_LANDMARKS = { quest_board: "Notice Board", crafting_table: "Crafting Table", campfire: "Campfire", furnace: "Furnace" };

// Indoors there is no region to say what is where.
const INDOOR_LANDMARKS = {
  crypt: [
    { id: "throne", x: 23, y: 8, label: "The Hollow King's Hall", kind: "king" },
    { id: "warden", x: 8, y: 9, label: "Gravewarden's Cell", kind: "grave" },
    { id: "vault", x: 39, y: 9, label: "The Vault", kind: "chest" },
    { id: "barracks", x: 7, y: 25, label: "Barracks", kind: "bones" },
    { id: "ossuary", x: 40, y: 26, label: "Ossuary", kind: "bones" },
  ],
};

// Lettering short enough for the corner of the screen.
const SHORT_LABELS = {
  guild: "Guild", goods: "Goods", smithy: "Smith", apothecary: "Alchemy", hides: "Hunter", plaza: "Square", inn: "Inn", pier: "Pier", windmill: "Mill", farm: "Farm",
  clearing: "Clearing", camp: "Camp", warcamp: "Camp", circle: "Stones", oldoak: "Old Oak", logging: "Loggers", grove: "Grove", wallow: "Wallow", webs: "Webs", cottage: "Cottage",
  shrine: "Shrine", crypt: "Crypt", temple: "Temple", den: "Bears", goring: "Horns", brood: "Brood",
};

// Everything named in a place: [{ id, kind, x, y, go, label, short?, npc?, gate? }],
// in tiles. `go` is where to stand to have reached it; a gate's leads through.
function placesIn(state, id) {
  const def = REGIONS[id];
  const out = [];
  const add = (p) => out.push({ go: { x: p.x, y: p.y }, ...p });
  for (const g of def ? def.gates : []) {
    const mid = g.w >> 1;
    add({ id: `gate_${g.to}`, kind: "gate", x: g.x + mid, y: g.y, label: g.label, short: g.label, gate: g, go: { loc: g.to, x: g.toX + mid, y: g.toY } });
  }
  for (const l of def ? def.landmarks : INDOOR_LANDMARKS[id] || []) add({ ...l, short: SHORT_LABELS[l.id] });
  for (const p of LOCATIONS[id].portals || []) {
    // Gates are three tiles of portal, and some doors belong to a landmark.
    if (out.some((o) => dist2D(o.x, o.y, p.x, p.y) < 3)) continue;
    add({ id: `door_${p.to}`, kind: "door", x: p.x, y: p.y, label: p.label || LOCATIONS[p.to].name, short: p.label });
  }
  const here = id === state.location ? state : state.locationStore[id];
  for (const o of here ? here.placedObjects : []) {
    if (MAP_LANDMARKS[o.type]) add({ id: `${o.type}_${o.x}_${o.y}`, kind: "placed", type: o.type, x: o.x, y: o.y, label: MAP_LANDMARKS[o.type], reach: 1 });
  }
  for (const n of here ? here.npcs : (def && def.npcs) || []) {
    if (!out.some((o) => o.npc === n.id)) add({ id: `npc_${n.id}`, kind: "npc", x: n.x, y: n.y, label: n.name, reach: 1 });
  }
  return out;
}

const PLACE_COLORS = {
  gate: "#c9b4f0", door: "#c9b4f0", placed: "#c98f5a", npc: "#f6d97a", guild: "#e8c97a", goods: "#7cc0e4", smith: "#f0926a", alchemist: "#7fd8a4", hunter: "#c4d46a", clearing: "#f0d68a", inn: "#f0b070",
  shrine: "#d8c4ff", crypt: "#b9a7e0", kelish: "#ff8a5a", slime: "#8ce08a", web: "#d4d4e0", bear: "#d8a070", horns: "#e8a878", camp: "#e89a6a", lake: "#8cc4e8", river: "#8cc4e8",
};

function monsterRank(monster) {
  return isBossMonster(monster) ? "boss" : monster.enemy.rank || "normal";
}

function mapMonsters(state) {
  const grid = exploredGrid(state);
  const p = state.player;
  return state.monsters
    .filter((m) => m.engaged || !MONSTER_SPRITES[m.enemy.id]?.sleeps) // Kelish asleep is only a tree
    .filter((m) => gridHas(grid, m.tileX, m.tileY) && dist2D(m.tileX, m.tileY, p.tileX, p.tileY) <= MINIMAP_SENSE_TILES)
    .map((m) => ({ kind: monsterRank(m), x: m.pixelX / TILE_SIZE + 0.5, y: m.pixelY / TILE_SIZE + 0.5, label: m.enemy.name }));
}

// Targets in another location point at the way there, if it is on this map.
function mapQuestTargets(state) {
  const seen = new Set();
  const targets = [];
  for (const q of getActiveQuestTargets(state) || []) {
    let { x, y } = q;
    if (q.locationId && q.locationId !== state.location) {
      const portal = (currentLocation(state).portals || []).find((p) => p.to === q.locationId);
      if (!portal) continue;
      ({ x, y } = portal);
    }
    const key = `${Math.round(x)},${Math.round(y)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({ kind: "quest", x: x + 0.5, y: y + 0.5, questId: q.questId });
  }
  return targets;
}

// The way being shown or walked, on whichever map the player is looking at.
function trailHere(state) {
  return (typeof navTrail === "function" && navTrail(state)) || null;
}

function drawMapMarker(ctx, kind, x, y, big = false, color = "#c98f5a") {
  x = Math.round(x);
  y = Math.round(y);
  const box = (r, c) => {
    ctx.fillStyle = "#10130e";
    ctx.fillRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2);
    ctx.fillStyle = c;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const diamond = (r, fill) => {
    for (const [size, c] of [[r + 1, "#10130e"], [r, fill]]) {
      ctx.fillStyle = c;
      for (let i = -size; i <= size; i++) ctx.fillRect(x - (size - Math.abs(i)), y + i, (size - Math.abs(i)) * 2 + 1, 1);
    }
  };
  const k = big ? 1 : 0;
  if (kind === "npc") box(2 + k, "#f6d97a");
  else if (kind === "place") diamond(3 + k, color);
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
  state.uiHitboxes.minimapButton = [{ x, y, w, h, run: (s) => openWorldMap(s) }];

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
  const onView = (mx0, my0) => mx0 > mx && mx0 < mx + mw && my0 > my && my0 < my + mapH;
  drawMinimapTrail(ctx, state, at);
  drawMinimapPlaces(ctx, state, at, onView, { x: mx + 1, y: my + 1, w: mw - 2, h: mapH - 2 });
  for (const m of mapMonsters(state)) drawMapMarker(ctx, m.kind, ...at(m));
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

function drawMinimapTrail(ctx, state, at) {
  const trail = trailHere(state);
  if (!trail || trail.length < 2) return;
  const march = Math.floor(performance.now() / 90) % 6;
  ctx.save();
  ctx.lineJoin = "round";
  for (const [color, width, dash] of [["rgba(16,19,14,0.75)", 4, []], ["#ffe14a", 2, [4, 2]]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.lineDashOffset = -march;
    ctx.beginPath();
    trail.forEach((t, i) => (i ? ctx.lineTo(...at(t)) : ctx.moveTo(...at(t))));
    ctx.stroke();
  }
  ctx.restore();
}

// Names go beside whatever is nearest first; one that would cover another, or
// run off the edge, is left to its marker.
function drawMinimapPlaces(ctx, state, at, onView, area) {
  const grid = exploredGrid(state), p = state.player;
  const near = placesIn(state, state.location)
    .map((place) => ({ place, pos: at({ x: place.x + 0.5, y: place.y + 0.5 }), d: dist2D(place.x, place.y, p.tileX, p.tileY) }))
    .filter(({ place, pos }) => onView(...pos) && gridHas(grid, place.x, place.y))
    .sort((a, b) => a.d - b.d);
  const [px, py] = at({ x: p.pixelX / TILE_SIZE + 0.5, y: p.pixelY / TILE_SIZE + 0.5 });
  const markers = (folk) => near.filter(({ place }) => (place.kind === "npc") === folk).map(({ pos: [x, y] }) => ({ x: x - 4, y: y - 4, w: 8, h: 8 }));
  const taken = [{ x: px - 6, y: py - 6, w: 12, h: 12 }, ...markers(false)], folk = markers(true);
  const hits = (b, list) => list.some((o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h);
  for (const { place, pos } of near) {
    if (place.kind === "npc") drawMapMarker(ctx, "npc", ...pos);
    else if (place.kind === "gate" || place.kind === "door") drawMapMarker(ctx, "door", ...pos);
    else drawMapMarker(ctx, "place", ...pos, false, PLACE_COLORS[place.kind]);
  }
  ctx.save();
  ctx.font = `bold 9px ${UI_FONT}`;
  ctx.textAlign = "left";
  ctx.lineJoin = "round";
  for (const { place, pos: [x, y] } of near) {
    if (!place.short) continue;
    const w = Math.ceil(ctx.measureText(place.short).width) + 2, h = 9;
    const side = (bx) => uiClamp(bx, area.x, area.x + area.w - w), level = uiClamp(y - 5, area.y, area.y + area.h - h);
    const free = [[side(x - w / 2), y + 5], [side(x - w / 2), y - 14], [x + 6, level], [x - 6 - w, level]]
      .map(([bx, by]) => ({ x: Math.round(bx), y: Math.round(by), w, h }))
      .filter((b) => b.x >= area.x && b.y >= area.y && b.x + w <= area.x + area.w && b.y + h <= area.y + area.h && !hits(b, taken));
    const spot = free.find((b) => !hits(b, folk)) || free[0]; // better over a passer-by than not at all
    if (!spot) continue;
    taken.push(spot);
    ctx.strokeStyle = "rgba(10,14,12,0.9)";
    ctx.lineWidth = 3;
    ctx.strokeText(place.short, spot.x + 1, spot.y + 8);
    ctx.fillStyle = PLACE_COLORS[place.kind] || "#f2e6c8";
    ctx.fillText(place.short, spot.x + 1, spot.y + 8);
  }
  ctx.restore();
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
