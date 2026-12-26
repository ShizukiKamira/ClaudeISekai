// ---------------------------------------------------------------------------
// Full-screen views outside the world: title, class select, intro, endings
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Forest backdrop: a stepped sky and rows of pines, each row painted once
// into a canvas that wraps around, then drifted at its own speed
// ---------------------------------------------------------------------------

const SCENE_W = 1200; // width of a repeating row
const SCENE_PX = 4;

// rows: back to front. drift in px/s, sway = how far the row follows the mouse.
const FOREST_SCENES = {
  night: {
    sky: ["#080d20", "#0c1630", "#11243f", "#17364a", "#1f4c50"], horizon: 400,
    moon: { x: 716, y: 88, r: 40, color: "#eef0d8", halo: "160,190,200" }, stars: 90, fireflies: 30, mote: "214,244,140",
    rows: [
      { color: "#1b3f48", edge: "#234e55", base: 440, min: 60, max: 120, gap: 34, drift: 3, sway: 4 },
      { color: "#132e35", edge: "#1a3c41", base: 500, min: 110, max: 190, gap: 58, drift: 7, sway: 9 },
      { color: "#0b1d20", edge: "#12292b", base: 570, min: 180, max: 290, gap: 118, drift: 14, sway: 18 },
    ],
    ground: "#050d0b", blade: "#0b1a14", fog: "120,170,170",
  },
  day: {
    sky: ["#5aa0a8", "#7cbcae", "#a8d4b0", "#cfe6b4", "#eef2c4"], horizon: 420,
    shafts: "255,244,180", fireflies: 22, mote: "255,250,200",
    rows: [
      { color: "#7fb18a", edge: "#93c198", base: 450, min: 80, max: 150, gap: 34, drift: 0, sway: 5 },
      { color: "#4c8a5a", edge: "#5f9c68", base: 510, min: 140, max: 230, gap: 60, drift: 0, sway: 10 },
      { color: "#275a38", edge: "#336b42", base: 590, min: 240, max: 380, gap: 130, drift: 0, sway: 20 },
    ],
    ground: "#1d4427", blade: "#2f6a35", fog: "240,250,210",
  },
  dawn: {
    sky: ["#3a2c5c", "#7a4668", "#c96f62", "#f0a868", "#fbe09a"], horizon: 410,
    moon: { x: 400, y: 330, r: 56, color: "#fff2c0", halo: "255,220,140" }, stars: 24, fireflies: 30, mote: "255,226,150",
    rows: [
      { color: "#8a4a5c", edge: "#a85c62", base: 440, min: 50, max: 110, gap: 34, drift: 2, sway: 4 },
      { color: "#54304a", edge: "#6e3f54", base: 500, min: 100, max: 170, gap: 58, drift: 4, sway: 9 },
      { color: "#26182c", edge: "#382238", base: 575, min: 170, max: 270, gap: 126, drift: 8, sway: 18 },
    ],
    ground: "#140c18", blade: "#2a1a2c", fog: "255,200,150",
  },
};

// The title's sky at sunset; it sinks into the night scene and comes round again.
const TITLE_SUNSET = {
  sky: ["#2b2456", "#5b3470", "#a8466e", "#e8705a", "#ffae5e", "#ffdc8e"], horizon: 430,
  moon: { x: 560, y: 392, r: 44, color: "#fff0b4", halo: "255,190,110" },
  rows: ["#7c4260", "#472a4a", "#1c1428"],
};
const SUNSET_MS = { hold: 14000, sink: 26000, night: 45000, rise: 20000 };

function sunsetAmount(now) {
  const { hold, sink, night, rise } = SUNSET_MS;
  const t = now % (hold + sink + night + rise), ease = (v) => v * v * (3 - 2 * v);
  if (t < hold) return 1;
  if (t < hold + sink) return 1 - ease((t - hold) / sink);
  return t < hold + sink + night ? 0 : ease((t - hold - sink - night) / rise);
}

const sceneCache = {};

function makeSceneCanvas(w, h, paint) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d"));
  return c;
}

// A pine in stacked tiers, lit along one side.
function paintPine(g, x, base, height, color, edge) {
  const u = SCENE_PX;
  const snap = (v) => Math.round(v / u) * u;
  const tiers = Math.max(3, Math.round(height / 40));
  const trunk = Math.max(u, snap(height / 16));
  g.fillStyle = color;
  g.fillRect(snap(x) - trunk / 2, base - height * 0.2, trunk, height * 0.2 + 200);
  for (let t = 0; t < tiers; t++) {
    const top = base - height + (height * 0.8 * t) / tiers;
    const rows = Math.max(3, Math.round((height * 0.8) / tiers / u) + 2);
    const wide = (height * 0.12 * (t + 1.4)) / tiers + height * 0.06;
    for (let r = 0; r < rows; r++) {
      const half = snap((wide * (r + 1)) / rows * 1.6);
      const y = snap(top + r * u);
      g.fillStyle = color;
      g.fillRect(snap(x) - half, y, half * 2, u);
      if (half > u) {
        g.fillStyle = edge;
        g.fillRect(snap(x) - half, y, u, u);
      }
    }
  }
}

function paintSceneSky({ sky, horizon, moon }) {
  const W = canvas.width, H = canvas.height, u = SCENE_PX;
  return makeSceneCanvas(W, H, (g) => {
    const steps = 25;
    for (let i = 0; i < steps; i++) {
      const at = (i / (steps - 1)) * (sky.length - 1);
      g.fillStyle = mixHex(sky[Math.floor(at)], sky[Math.min(sky.length - 1, Math.floor(at) + 1)], at % 1);
      const h = Math.ceil(horizon / steps / u) * u;
      g.fillRect(0, i * h, W, i === steps - 1 ? H : h);
    }
    if (moon) paintMoon(g, moon);
  });
}

// Bars of cloud in the scene's coarse pixels, wrapping like the tree rows do.
function paintSceneClouds(top, under) {
  const u = SCENE_PX;
  return makeSceneCanvas(SCENE_W, 330, (g) => {
    for (let i = 0; i < 9; i++) {
      const cx = pixelHash(i, 1, 120) * SCENE_W, cy = 110 + i * 24, half = 70 + pixelHash(i, 2, 120) * 130;
      for (let row = 0; row < 5; row++) {
        const wide = Math.round((half * (row === 0 ? 0.4 : row === 1 ? 0.75 : row === 4 ? 0.6 : 1) * (0.85 + pixelHash(i, row, 121) * 0.3)) / u) * u;
        const x = Math.round((cx + (pixelHash(row, i, 122) - 0.5) * 60) / u) * u - wide;
        g.fillStyle = row > 2 ? under : top;
        for (const dx of [-SCENE_W, 0, SCENE_W]) g.fillRect(x + dx, Math.round(cy / u) * u + row * u, wide * 2, u);
      }
    }
  });
}

function tintedScene(cv, color) {
  return makeSceneCanvas(cv.width, cv.height, (g) => {
    g.drawImage(cv, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.globalAlpha = 0.86;
    g.fillStyle = color;
    g.fillRect(0, 0, cv.width, cv.height);
  });
}

function buildForestScene(kind) {
  const def = FOREST_SCENES[kind];
  const rng = mulberry32(kind.length * 977 + 41);
  const u = SCENE_PX;
  const W = canvas.width, H = canvas.height;
  const sky = paintSceneSky(def);
  const rows = def.rows.map((row) => makeSceneCanvas(SCENE_W, H, (g) => {
    const trees = [];
    for (let x = 0; x < SCENE_W; x += row.gap * (0.6 + rng() * 0.8)) trees.push([x, row.min + rng() * (row.max - row.min)]);
    trees.sort((a, b) => b[1] - a[1]);
    // Trees over the seam are drawn on both sides of it so the row wraps.
    for (const [x, h] of trees) for (const dx of [-SCENE_W, 0, SCENE_W]) paintPine(g, x + dx, row.base, h, row.color, row.edge);
    g.fillStyle = row.color;
    g.fillRect(0, row.base - 8, SCENE_W, H);
  }));
  const ground = makeSceneCanvas(W, H, (g) => {
    for (let x = 0; x < W; x += u) {
      const h = Math.round((18 + Math.sin(x / 90) * 6 + rng() * 6) / u) * u;
      g.fillStyle = def.ground;
      g.fillRect(x, H - h, u, h);
      if (rng() < 0.45) {
        const bh = (2 + Math.floor(rng() * 5)) * u;
        g.fillStyle = rng() < 0.5 ? def.blade : def.ground;
        g.fillRect(x, H - h - bh, u, bh);
      }
    }
  });
  const stars = Array.from({ length: def.stars || 0 }, () => ({ x: Math.floor((rng() * W) / u) * u, y: Math.floor((rng() * def.horizon * 0.75) / u) * u, big: rng() < 0.18, phase: rng() * 6.28, rate: 600 + rng() * 1400 }));
  const motes = Array.from({ length: def.fireflies }, () => ({ x: rng() * W, y: 300 + rng() * 270, rx: 20 + rng() * 60, ry: 10 + rng() * 34, phase: rng() * 6.28, rate: 2600 + rng() * 4200, size: rng() < 0.3 ? 4 : 2 }));
  return { def, sky, rows, ground, stars, motes };
}

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (shift) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function paintMoon(g, { x, y, r, color, halo }) {
  const u = SCENE_PX;
  const disc = (radius, style) => {
    g.fillStyle = style;
    for (let dy = -radius; dy < radius; dy += u) {
      const half = Math.round(Math.sqrt(Math.max(0, radius * radius - (dy + u / 2) ** 2)) / u) * u;
      g.fillRect(x - half, y + dy, half * 2, u);
    }
  };
  disc(r + 48, `rgba(${halo},0.06)`);
  disc(r + 24, `rgba(${halo},0.1)`);
  disc(r + 8, `rgba(${halo},0.18)`);
  disc(r, color);
  g.fillStyle = "rgba(120,130,110,0.25)";
  for (const [dx, dy, s] of [[-20, -8, 12], [8, -20, 8], [12, 8, 16], [-12, 16, 8]]) g.fillRect(x + dx, y + dy, s, s - u);
}

// lift shifts the trees down, as though looking up past them at the sky.
function renderForest(ctx, kind, { lift = 0, sunset = 0 } = {}) {
  const scene = sceneCache[kind] || (sceneCache[kind] = buildForestScene(kind));
  const { def } = scene;
  const now = performance.now();
  const mouse = uiClamp((Input.mousePos.x - canvas.width / 2) / (canvas.width / 2), -1, 1);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scene.sky, 0, 0);
  if (sunset > 0) {
    scene.dusk = scene.dusk || {
      sky: paintSceneSky(TITLE_SUNSET),
      clouds: paintSceneClouds("rgba(120,60,104,0.75)", "rgba(255,150,96,0.8)"),
      rows: scene.rows.map((row, i) => tintedScene(row, TITLE_SUNSET.rows[i])),
    };
    ctx.globalAlpha = sunset;
    ctx.drawImage(scene.dusk.sky, 0, 0);
    const x = -((now / 90) % SCENE_W);
    for (let dx = x; dx < canvas.width; dx += SCENE_W) ctx.drawImage(scene.dusk.clouds, Math.round(dx / SCENE_PX) * SCENE_PX, 60);
    ctx.globalAlpha = 1;
  }
  for (const s of scene.stars) {
    const glow = (0.45 + Math.sin(now / s.rate + s.phase) * 0.4) * (1 - sunset * 0.85);
    ctx.fillStyle = `rgba(240,244,220,${Math.max(0.05, glow).toFixed(2)})`;
    ctx.fillRect(s.x, s.y, s.big ? 4 : 2, s.big ? 4 : 2);
  }
  scene.rows.forEach((row, i) => {
    const r = def.rows[i];
    const x = -(((now / 1000) * r.drift + mouse * r.sway + SCENE_W * 10) % SCENE_W);
    const y = Math.round(lift * (0.4 + i * 0.3));
    for (let dx = x; dx < canvas.width; dx += SCENE_W) {
      ctx.drawImage(row, Math.round(dx), y);
      if (sunset <= 0) continue;
      ctx.globalAlpha = sunset;
      ctx.drawImage(scene.dusk.rows[i], Math.round(dx), y);
      ctx.globalAlpha = 1;
    }
    renderSceneFog(ctx, def.fog, r.base - 30 + y, now / (90 + i * 50), 0.05 + i * 0.015);
  });
  if (def.shafts) renderLightShafts(ctx, def.shafts, now);
  ctx.drawImage(scene.ground, 0, Math.round(lift));
  for (const m of scene.motes) {
    const glow = Math.max(0, Math.sin(now / 900 + m.phase * 3));
    if (glow < 0.05) continue;
    const x = Math.round(m.x + Math.sin(now / m.rate + m.phase) * m.rx), y = Math.round(m.y + Math.cos(now / (m.rate * 0.7) + m.phase) * m.ry);
    ctx.fillStyle = `rgba(${def.mote},${(glow * 0.14).toFixed(2)})`;
    ctx.fillRect(x - 8, y - 4, m.size + 16, m.size + 8);
    ctx.fillRect(x - 4, y - 8, m.size + 8, m.size + 16);
    ctx.fillStyle = `rgba(${def.mote},${(0.25 + glow * 0.75).toFixed(2)})`;
    ctx.fillRect(x, y, m.size, m.size);
  }
  ctx.restore();
}

function renderSceneFog(ctx, rgb, y, t, alpha) {
  for (let i = 0; i < 4; i++) {
    const w = 320 + i * 90;
    const x = ((t * (1 + i * 0.4) + i * 370) % (canvas.width + w * 2)) - w;
    ctx.fillStyle = `rgba(${rgb},${alpha})`;
    ctx.fillRect(Math.round(x), y + i * 14, w, 12);
    ctx.fillRect(Math.round(x) + 28, y + i * 14 - 8, w - 90, 8);
    ctx.fillRect(Math.round(x) + 44, y + i * 14 + 12, w - 70, 8);
  }
}

function renderLightShafts(ctx, rgb, now) {
  for (let i = 0; i < 5; i++) {
    const x = 60 + i * 170 + Math.sin(now / 4000 + i) * 14, w = 44 + (i % 3) * 22;
    const a = 0.09 + Math.sin(now / 2600 + i * 1.7) * 0.04;
    const grad = ctx.createLinearGradient(0, 0, 0, 480);
    grad.addColorStop(0, `rgba(${rgb},${(a * 1.8).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + w, 0);
    ctx.lineTo(x + w - 110, 480);
    ctx.lineTo(x - 150, 480);
    ctx.closePath();
    ctx.fill();
  }
}

function drawCornerButton(ctx, label, x, y, w, h) {
  const hover = pointInRect(Input.mousePos.x, Input.mousePos.y, { x, y, w, h });
  ctx.save();
  ctx.fillStyle = hover ? "rgba(232,201,122,0.28)" : "rgba(8,13,10,0.75)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = UI_GOLD;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = hover ? "#fbe9ae" : UI_TEXT;
  ctx.font = `13px ${UI_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(label, x + w / 2, y + h / 2 + 5);
  ctx.restore();
  return { x, y, w, h };
}

// ---------------------------------------------------------------------------
// Title
// ---------------------------------------------------------------------------

const titleUi = { panel: null, prompt: null, message: "", messageUntil: 0, options: null, readAt: 0 };

function savedAgo(savedAt) {
  if (!savedAt) return "";
  const min = Math.floor((Date.now() - savedAt) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 60 * 24) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 60 / 24)} d ago`;
}

// Saves are parsed at most once a second rather than on every frame.
function titleOptions() {
  if (titleUi.options && performance.now() - titleUi.readAt < 1000) return titleUi.options;
  titleUi.readAt = performance.now();
  titleUi.options = [
    ...listSaves().map((save, i) => ({
      label: i === 0 ? "Continue" : "Load",
      note: [describeSave(save), savedAgo(save.payload.savedAt)].filter(Boolean).join(" - "),
      save,
    })),
    { label: "New Game", action: "new" },
    { label: "How to Play", action: "help" },
    { label: "Settings", action: "settings" },
  ];
  return titleUi.options;
}

// A new run takes over the autosave slot within its first minute, so that is
// said up front; a manual save is a separate slot and is never touched.
function newGamePrompt(autosaved, manual, earlier) {
  const who = describeSave(autosaved).replace("Autosave: ", "");
  const replaced = earlier ? `, replacing ${describeSave(earlier).replace("Earlier autosave: ", "")}` : "";
  const keep = {
    title: "Start a new run?",
    lines: [`Your autosave (${who}) moves to the "Earlier autosave" slot once the new run saves itself${replaced}.`],
    options: [{ label: "Begin a new run", onSelect: openClassSelect }, { label: "Go back" }],
    cursor: 1,
  };
  if (manual) {
    keep.lines.push(`Your manual save (${describeSave(manual).replace("Manual save: ", "")}) is separate and stays as it is.`);
  } else {
    keep.lines.push("You have no manual save. You can turn the autosave into one first, and keep both.");
    keep.options.unshift({
      label: "Keep it as a manual save, then begin",
      onSelect: () => {
        if (writeSave(SAVE_KEY, autosaved.payload)) openClassSelect();
        else titleMessage("Could not copy the save - nothing was changed.");
      },
    });
    keep.cursor = 0;
  }
  return keep;
}

function openClassSelect() {
  resetRun();
  state = createInitialState();
  state.mode = "CLASS_SELECT";
  titleUi.options = null;
}

function titleMessage(text) {
  titleUi.message = text;
  titleUi.messageUntil = performance.now() + 3500;
  playSound("error");
}

function chooseTitleOption(option) {
  if (option.save) {
    resetRun();
    const loaded = loadGame(option.save);
    if (!loaded) {
      titleMessage("That save could not be read.");
      return;
    }
    state = loaded;
    state.mode = "OVERWORLD";
    titleUi.options = null;
  } else if (option.action === "new") {
    const saves = listSaves();
    const autosaved = saves.find((s) => s.key === AUTOSAVE_KEY);
    if (autosaved) titleUi.prompt = newGamePrompt(autosaved, saves.find((s) => s.key === SAVE_KEY), saves.find((s) => s.key === PREVIOUS_AUTOSAVE_KEY));
    else openClassSelect();
  } else if (option.action === "settings") {
    titleUi.panel = "settings";
    openSettingsPanel();
  } else {
    titleUi.panel = "controls";
    openControlsPanel(1);
  }
}

function updateTitle() {
  if (titleUi.panel) {
    const done = titleUi.panel === "settings" ? updateSettingsPanel(state) : updateControlsPanel(state);
    if (done) titleUi.panel = null;
    return;
  }
  if (titleUi.prompt) {
    const prompt = titleUi.prompt;
    const chosen = updateUiPrompt(state, prompt);
    if (chosen < 0) return;
    titleUi.prompt = null;
    if (prompt.options[chosen].onSelect) prompt.options[chosen].onSelect();
    return;
  }
  const options = titleOptions();
  const { cursor, chosen } = updateUiList(options.length, state.titleCursor, state.uiHitboxes.titleOptions);
  state.titleCursor = cursor;
  if (chosen >= 0) chooseTitleOption(options[chosen]);
}

// Kiri, keeping watch at the edge of the light. 4px blocks.
const FOX_SPRITE = [
  "............c...c..",
  "............cc.cc..",
  "............ccccc..",
  "............ckcck..",
  "............cccccw.",
  ".cc.........cwwwk..",
  "ccc........cccw....",
  "ccc.......ccccw....",
  "cccc.....cccccw....",
  ".cccc...ccccccw....",
  ".ccccc.cccccccd....",
  "..wccccccccccdd....",
  "...wwcccccccddd....",
  ".....ddddddd.dd....",
];

function renderTitleFox(ctx, x, y) {
  const t = performance.now();
  const blink = t % 4200 < 160;
  const flick = Math.floor(t / 700) % 5 === 0;
  ctx.save();
  drawPixelSprite(ctx, FOX_SPRITE.slice(0, 5), { c: "#d9793a", w: "#f2e6d0", k: blink ? "#d9793a" : "#fff2a0" }, x, y, 4);
  drawPixelSprite(ctx, FOX_SPRITE.slice(5), { c: "#c96a30", w: "#f2e6d0", d: "#5a2f1c", k: "#241410" }, x, y + 20, 4);
  if (flick) {
    ctx.fillStyle = "#d9793a";
    ctx.fillRect(x + 4, y + 16, 8, 4);
  }
  ctx.restore();
}

function renderTitle() {
  renderForest(ctx, "night", { sunset: sunsetAmount(performance.now()) });
  renderTitleFox(ctx, 92, 520);
  const cx = canvas.width / 2;
  const bob = Math.round(Math.sin(performance.now() / 1600) * 2);
  drawPixelText(ctx, "The", cx, 46 + bob, 4, { align: "center", top: "#e4f0d0", bottom: "#8fbf8a", outline: "#0a1a14" });
  drawPixelText(ctx, "Whispering", cx, 84 + bob, 9, { align: "center" });
  const woodW = drawPixelText(ctx, "Wood", cx, 162 + bob, 9, { align: "center" });
  renderTitleVines(ctx, cx, 84 + bob, woodW);
  ctx.save();
  ctx.textAlign = "center";
  ctx.font = `italic 15px ${UI_FONT}`;
  drawHudText(ctx, "You didn't choose this world. It chose you.", cx, 254, "#cfe0d0");

  const options = titleOptions();
  const rowH = (o) => (o.note ? 42 : options.length > 5 ? 32 : 38);
  const w = 400, h = options.reduce((sum, o) => sum + rowH(o) + 4, 20);
  const y = Math.min(290, canvas.height - 32 - h);
  drawUiPanel(ctx, cx - w / 2, y, w, h, { fill: "rgba(6,12,10,0.72)", corner: 10 });
  let rowY = y + 12;
  state.uiHitboxes.titleOptions = options.map((opt, i) => {
    const box = drawUiOption(ctx, opt.label, cx, rowY, w - 28, rowH(opt), { selected: i === state.titleCursor, note: opt.note || "" });
    rowY += rowH(opt) + 4;
    return { idx: i, ...box };
  });
  ctx.restore();

  if (performance.now() < titleUi.messageUntil) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = `bold 14px ${UI_FONT}`;
    drawHudText(ctx, titleUi.message, cx, 278, "#f08a6a");
    ctx.restore();
  }
  drawPanelHint(ctx, canvas.height - 14, "Up/Down or mouse to choose   Enter or click to select");
  if (titleUi.panel || titleUi.prompt) {
    ctx.fillStyle = "rgba(4,8,6,0.55)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (titleUi.panel === "settings") renderSettingsPanel(ctx, state);
  if (titleUi.panel === "controls") renderControlsPanel(ctx, state);
  if (titleUi.prompt) renderUiPrompt(ctx, state, titleUi.prompt);
}

// Moss along the tops of the big letters and a few hanging tendrils.
function renderTitleVines(ctx, cx, y, woodW) {
  const halfTop = pixelTextWidth("Whispering", 9) / 2, halfWood = woodW / 2;
  const greens = ["#3f7a3f", "#5a9a4d", "#2f5c30"];
  for (let i = 0; i < 46; i++) {
    const onWood = i % 3 === 2;
    const half = onWood ? halfWood : halfTop;
    const x = Math.round((cx - half + pixelHash(i, 3, 9) * half * 2) / 3) * 3;
    const top = y + (onWood ? 78 : 0) - 3;
    const cell = Math.floor((x - (cx - half)) / 9);
    if (!pixelTextTops(onWood ? "Wood" : "Whispering").has(cell)) continue;
    ctx.fillStyle = greens[i % 3];
    ctx.fillRect(x, top, 6 + (i % 2) * 3, 3);
    const len = Math.floor(pixelHash(i, 8, 2) * 5);
    for (let k = 0; k < len; k++) ctx.fillRect(x + (k % 3 === 2 ? 3 : 0), top + 3 + k * 3, 3, 3);
  }
}

// Columns of a string whose very top row is part of a letter.
function pixelTextTops(text) {
  const key = `tops|${text}`;
  if (!pixelTextCache.has(key)) pixelTextCache.set(key, new Set(pixelTextCells(text).cells.filter(([, row]) => row === 0).map(([col]) => col)));
  return pixelTextCache.get(key);
}

// ---------------------------------------------------------------------------
// Class select: one card per entry in CLASSES
// ---------------------------------------------------------------------------

function updateClassSelect() {
  const ids = Object.keys(CLASSES);
  if (Input.cancelPressed() || uiHitAt(state.uiHitboxes.classBack, Input.clickPos)) {
    playSound("menu_select");
    state.mode = "TITLE";
    return;
  }
  const digit = ids.findIndex((id, i) => Input.wasPressed(`Digit${i + 1}`));
  if (digit >= 0 && digit !== state.classCursor) {
    state.classCursor = digit;
    playSound("menu_move");
  }
  const { cursor, chosen } = updateUiList(ids.length, state.classCursor, state.uiHitboxes.classOptions, { horizontal: true });
  state.classCursor = cursor;
  if (chosen >= 0) beginAdventure(ids[chosen]);
}

// What the class opens with: its first hotbar skill, or its first passive.
function startingSkill(classId) {
  const skills = classSkillList(classId);
  return skills.find((s) => s.id === CLASSES[classId].hotbar[0]) || skills[0] || null;
}

function drawClassPreview(ctx, classId, cx, feetY, scale) {
  const def = CLASSES[classId];
  const live = state.player;
  // The sprite code reads class and gear off the current player, so stand
  // one of this class in for as long as it takes to draw.
  state.player = { ...live, class: classId, weapon: def.weapon, pixelX: 0, pixelY: 0, dir: "down", facingAngle: Math.PI / 2 };
  ctx.save();
  ctx.translate(Math.round(cx - (TILE_SIZE / 2) * scale), Math.round(feetY - TILE_SIZE * 0.95 * scale));
  ctx.scale(scale, scale);
  drawCharacter(ctx, 0, 0, def.color, "down", true, false);
  drawWeaponInHand(ctx, state.player);
  ctx.restore();
  state.player = live;
}

function renderClassSelect() {
  renderForest(ctx, "night");
  ctx.save();
  ctx.fillStyle = "rgba(4,9,8,0.55)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawPixelText(ctx, "Choose your path", canvas.width / 2, 24, 4, { align: "center" });

  const ids = Object.keys(CLASSES);
  const gap = 16;
  const cardW = Math.min(244, Math.floor((canvas.width - 32 - gap * (ids.length - 1)) / ids.length));
  const cardH = 442, y = 74;
  const left = Math.round((canvas.width - cardW * ids.length - gap * (ids.length - 1)) / 2);
  const best = (key) => Math.max(...ids.map((id) => CLASSES[id][key]));
  const stats = [["HP", "maxHp", "#4fae5a"], ["MP", "maxMp", "#4f8dae"], ["ATK", "atk", "#d9793a"], ["DEF", "def", "#c9b27a"]];
  const tops = Object.fromEntries(stats.map(([, key]) => [key, best(key)]));

  state.uiHitboxes.classOptions = ids.map((id, i) => {
    const x = left + i * (cardW + gap);
    renderClassCard(ctx, id, x, y, cardW, cardH, i === state.classCursor, stats, tops, i + 1);
    return { idx: i, x, y, w: cardW, h: cardH };
  });
  ctx.restore();
  state.uiHitboxes.classBack = [drawCornerButton(ctx, "Back", 20, canvas.height - 48, 90, 28)];
  drawPanelHint(ctx, canvas.height - 28, "Left/Right or mouse to look   Enter or click a card to begin   Esc back");
}

function renderClassCard(ctx, id, x, y, w, h, selected, stats, tops, number) {
  const def = CLASSES[id];
  const cx = x + w / 2;
  drawUiPanel(ctx, x, y, w, h, { fill: selected ? "rgba(16,26,20,0.95)" : "rgba(8,13,10,0.86)", border: selected ? UI_GOLD : "#5a5a42", corner: selected ? 14 : 8 });

  // Alcove with the character standing on a lit plinth.
  const alcoveH = 138;
  ctx.fillStyle = shadeColor(def.color, -120);
  ctx.fillRect(x + 10, y + 10, w - 20, alcoveH);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = shadeColor(def.color, -112 + i * (selected ? 13 : 7));
    const inset = 14 + i * 15;
    ctx.fillRect(x + 10 + inset, y + 10 + i * 10, w - 20 - inset * 2, alcoveH - i * 10);
  }
  ctx.fillStyle = "#3a3f3a";
  ctx.fillRect(cx - 52, y + alcoveH - 8, 104, 18);
  ctx.fillStyle = "#565e56";
  ctx.fillRect(cx - 52, y + alcoveH - 8, 104, 4);
  const lift = selected ? Math.round(Math.abs(Math.sin(performance.now() / 420)) * 4) : 0;
  drawClassPreview(ctx, id, cx, y + alcoveH - 4 - lift, 2);
  drawKeyCap(ctx, String(number), x + 16, y + 16);

  let ty = y + alcoveH + 24;
  drawPixelText(ctx, def.name, cx, ty, fitPixelScale(def.name, w - 30, 3), { align: "center", top: "#ffffff", bottom: shadeColor(def.color, 20) });
  ty += 40;
  ctx.fillStyle = "#cfd8cf";
  ctx.font = `12.5px ${UI_FONT}`;
  ctx.textAlign = "center";
  const lines = uiWrapLines(ctx, def.blurb, w - 28);
  if (lines.length > 6) lines[5] = uiFitText(ctx, `${lines[5]} ${lines[6]}`, w - 28);
  lines.slice(0, 6).forEach((line, i) => ctx.fillText(line, cx, ty + i * 16));

  ty = y + h - 142;
  stats.forEach(([label, key, color], i) => {
    const ry = ty + i * 17;
    ctx.textAlign = "left";
    ctx.font = `bold 11px ${UI_FONT}`;
    ctx.fillStyle = "#cfd8cf";
    ctx.fillText(label, x + 18, ry + 9);
    const bx = x + 50, segs = 10, seg = Math.floor((w - 104) / segs);
    for (let k = 0; k < segs; k++) {
      ctx.fillStyle = k < Math.round((def[key] / tops[key]) * segs) ? color : "#1d2620";
      ctx.fillRect(bx + k * seg, ry, seg - 2, 10);
    }
    ctx.textAlign = "right";
    ctx.fillStyle = UI_TEXT;
    ctx.fillText(String(def[key]), x + w - 18, ry + 9);
  });

  ty = y + h - 66;
  ctx.fillStyle = "rgba(232,201,122,0.25)";
  ctx.fillRect(x + 16, ty - 4, w - 32, 1);
  const skill = startingSkill(id);
  const row = (ry, drawIcon, title, note) => {
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fillRect(x + 16, ry, 24, 24);
    drawIcon(x + 28, ry + 12);
    ctx.textAlign = "left";
    ctx.font = `bold 12px ${UI_FONT}`;
    ctx.fillStyle = UI_TEXT;
    ctx.fillText(uiFitText(ctx, title, w - 66), x + 47, ry + 10);
    ctx.font = `11px ${UI_FONT}`;
    ctx.fillStyle = UI_DIM;
    ctx.fillText(uiFitText(ctx, note, w - 66), x + 47, ry + 22);
  };
  if (ITEMS[def.weapon]) row(ty + 1, (ix, iy) => drawItemIcon(ctx, def.weapon, ix, iy, 21), ITEMS[def.weapon].name, "Starting weapon");
  if (skill) {
    const icon = SKILL_ICON_DRAWERS[skill.id] || ((c, ix, iy) => drawPixelSprite(c, STATUS_ICON_BUFF, { c: def.color }, ix - 8, iy - 8, 2));
    row(ty + 29, (ix, iy) => icon(ctx, ix, iy, 20), skill.name, skill.type === "passive" ? "Passive skill" : `Skill - ${skillMpCost(state.player, skill)} MP`);
  }
}

function beginAdventure(classId) {
  applyClass(state, classId);
  GameEvents.emit("newGame", state);
  state.mode = "INTRO";
  Dialogue.show(INTRO_TEXT, { onComplete: () => { state.mode = "OVERWORLD"; } });
}

function applyClass(state, classId) {
  const def = CLASSES[classId];
  const p = state.player;
  p.class = classId;
  p.baseMaxHp = def.maxHp;
  p.baseMaxMp = def.maxMp;
  p.baseAtk = def.atk;
  p.baseDef = def.def;
  syncDerivedStats(p);
  p.hp = p.maxHp;
  p.mp = p.maxMp;
  addItem(state, def.weapon, 1);
  p.weapon = def.weapon;
  def.hotbar.forEach((skillId, i) => { p.hotbar[i] = skillId; });
}


// ---------------------------------------------------------------------------
// Intro: headlights, white, and then the canopy
// ---------------------------------------------------------------------------

const introUi = { index: -1, at: 0 };

function updateIntro() {
  if (Input.wasPressed("Escape") || uiHitAt(state.uiHitboxes.introSkip, Input.clickPos)) {
    Dialogue.finish(Dialogue.onComplete);
    return;
  }
  Dialogue.update();
}

function renderIntroBackdrop() {
  const now = performance.now();
  if (introUi.index !== Dialogue.index) {
    introUi.index = Dialogue.index;
    introUi.at = now;
  }
  const since = now - introUi.at;
  if (introUi.index === 0) {
    renderHeadlights(ctx, since);
  } else {
    // Look up through the leaves at first, then come back down to earth.
    const lifts = [0, 190, 150, 90, 40, 0];
    const to = lifts[Math.min(introUi.index, 5)], from = lifts[Math.min(introUi.index, 5) - 1] || 190;
    const t = Math.min(1, since / 1400);
    const lift = from + (to - from) * (1 - (1 - t) ** 3);
    renderForest(ctx, "day", { lift });
    renderIntroClearing(ctx, lift, introUi.index >= 5 ? t : 0);
    if (introUi.index === 1 && since < 1800) {
      ctx.fillStyle = `rgba(255,255,250,${(1 - since / 1800).toFixed(3)})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
  state.uiHitboxes.introSkip = [drawCornerButton(ctx, "Skip (Esc)", canvas.width - 112, 16, 96, 26)];
}

function renderHeadlights(ctx, since) {
  ctx.fillStyle = "#05070c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 60; i++) {
    // Rain, streaking through the beams.
    const x = pixelHash(i, 1, 3) * canvas.width, y = (pixelHash(i, 2, 3) * canvas.height + since * 0.9) % canvas.height;
    ctx.fillStyle = "rgba(170,190,220,0.22)";
    ctx.fillRect(Math.round(x), Math.round(y), 2, 14);
  }
  ctx.fillStyle = "#12151c";
  ctx.beginPath();
  ctx.moveTo(340, 250);
  ctx.lineTo(460, 250);
  ctx.lineTo(760, 600);
  ctx.lineTo(40, 600);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#8a8450";
  for (let i = 0; i < 6; i++) {
    const t = ((i / 6 + since / 1800) % 1) ** 2;
    ctx.fillRect(400 - 2 - t * 8, 255 + t * 340, 4 + t * 16, 6 + t * 46);
  }
  const near = Math.min(1, since / 5200) ** 2;
  const size = 8 + near * 72, apart = 26 + near * 190, y = 246 + near * 120;
  for (const side of [-1, 1]) {
    const x = 400 + (side * apart) / 2;
    for (const [grow, a] of [[6, 0.05], [3.4, 0.1], [2, 0.22], [1, 1]]) {
      ctx.fillStyle = `rgba(255,250,220,${a})`;
      const s = Math.round((size * grow) / 4) * 4;
      ctx.fillRect(x - s / 2, y - s / 4, s, s / 2);
      ctx.fillRect(x - s / 4, y - s / 2, s / 2, s);
    }
  }
}

// Leaves overhead and the moss underfoot, close enough to frame the view.
// `rise` brings the newcomer to their feet.
function renderIntroClearing(ctx, lift, rise) {
  const u = SCENE_PX;
  const W = canvas.width;
  sceneCache.canopy = sceneCache.canopy || makeSceneCanvas(W, 260, (g) => {
    const greens = ["#1d4a2a", "#275a38", "#336b42", "#4c8a5a"];
    for (let i = 0; i < 520; i++) {
      const x = pixelHash(i, 1, 6) * W;
      const reach = 60 + Math.abs(x - W / 2) / (W / 2) * 150;
      const y = pixelHash(i, 2, 6) ** 1.6 * reach;
      const shade = Math.min(3, Math.floor((y / reach) * 3 + pixelHash(i, 3, 6)));
      const r = (3 + Math.floor(pixelHash(i, 4, 6) * 4)) * u;
      g.fillStyle = greens[shade];
      const sx = Math.round((x - r) / u) * u, sy = Math.round((y - r) / u) * u;
      g.fillRect(sx + u, sy, r * 2 - u * 2, r);
      g.fillRect(sx, sy + u, r * 2, r - u * 2);
    }
  });
  sceneCache.moss = sceneCache.moss || makeSceneCanvas(W, 240, (g) => {
    for (let x = 0; x < W; x += u) {
      const top = Math.round((30 + Math.sin(x / 130) * 10 + Math.sin(x / 47) * 4) / u) * u;
      g.fillStyle = "#3a7a3c";
      g.fillRect(x, top, u, 240);
      g.fillStyle = "#5a9e4c";
      g.fillRect(x, top, u, u * (1 + Math.floor(pixelHash(x, 0, 8) * 2)));
      if (pixelHash(x, 1, 8) < 0.4) g.fillRect(x, top - u * (1 + Math.floor(pixelHash(x, 2, 8) * 4)), u, u * 4);
    }
    for (let i = 0; i < 260; i++) {
      g.fillStyle = i % 17 === 0 ? "#f2e08a" : i % 2 ? "#2f6a35" : "#4d8f4d";
      g.fillRect(Math.floor((pixelHash(i, 5, 8) * W) / u) * u, Math.floor((56 + pixelHash(i, 6, 8) * 180) / u) * u, u, u);
    }
  });
  const ground = Math.round(384 + lift * 1.6);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (rise > 0) {
    ctx.save();
    ctx.translate(W / 2 - TILE_SIZE * 1.5, ground - 74 + Math.round((1 - rise) * 90));
    ctx.scale(3, 3);
    drawCharacter(ctx, 0, 0, "#f2d9a0", "up", true, false);
    ctx.restore();
  }
  ctx.drawImage(sceneCache.moss, 0, ground);
  ctx.drawImage(sceneCache.canopy, 0, Math.round(-110 + lift * 0.55));
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Death and victory
// ---------------------------------------------------------------------------

// Dying costs a tenth of the gold on hand and wakes the player somewhere safe
// (or at the current location's own respawn point) - progress is never lost.
const DEATH_GOLD_LOSS = 0.1;
const DEATH_CLICK_DELAY_MS = 700; // the click that was meant for a monster doesn't skip the screen
const deathUi = { at: 0, cause: "", tip: "" };

GameEvents.on("playerDied", (state, { source }) => {
  const p = state.player;
  deathUi.at = performance.now();
  if (source && source.enemy) deathUi.cause = `Struck down by ${isBossMonster(source) || source.enemy.rank === "elite" ? "" : "a "}${source.enemy.name}`;
  else if (p.hunger <= 0 || p.thirst <= 0) deathUi.cause = p.thirst <= 0 ? "Taken by thirst" : "Taken by hunger";
  else deathUi.cause = "Your wounds were too much to bear";
  deathUi.tip = deathTip(state, source);
});

// The most useful thing to know before trying again.
function deathTip(state, source) {
  const p = state.player, points = p.statPoints + p.talentPoints;
  if (points > 0) return `You have ${points} unspent point${points > 1 ? "s" : ""}. Press ${p.statPoints ? "I, then Status," : "K"} to spend ${points > 1 ? "them" : "it"}.`;
  if (p.thirst <= 0) return "Drink at the well in Kelowna, or stand in the rain and press Enter. Lakes work too, but can make you sick.";
  if (p.hunger <= 0) return "Old Wren sells food in Kelowna, berries grow on the bushes, and a Hoe and some seeds will feed you for good.";
  if (!p.inventory.some((e) => (ITEMS[e.item] || {}).heal)) return "Pell sells potions in Kelowna. One on your hotbar can save you.";
  if (source && source.enemy && source.enemy.level > p.level + 1) return `That was level ${source.enemy.level} and you are level ${p.level}. Come back stronger.`;
  return "Glowing ground shows where an attack will land. Dash through it with Q.";
}

function updateGameOver() {
  const clicked = Input.clickPos && performance.now() - deathUi.at > DEATH_CLICK_DELAY_MS;
  if (Input.confirmPressed() || clicked) respawnPlayer(state);
}

function respawnPlayer(state) {
  const p = state.player;
  p.gold -= Math.floor(p.gold * DEATH_GOLD_LOSS);
  p.hp = Math.ceil(p.maxHp * 0.6);
  p.mp = Math.ceil(p.maxMp * 0.6);
  p.hunger = Math.max(p.hunger, 40);
  p.thirst = Math.max(p.thirst, 40);
  clearStatuses(p);
  p.crouching = false;
  state.mode = "OVERWORLD";
  for (const m of state.monsters) {
    m.alert = false;
    if (!m.isBoss) continue;
    m.currentHp = m.enemy.hp;
  }
  state.monsters = state.monsters.filter((m) => !m.summoned);
  const spot = currentLocation(state).respawn;
  if (spot) travelTo(state, state.location, spot.x, spot.y, "down");
  else {
    const { loc, x, y } = wakingPlace(state);
    travelTo(state, loc, x, y, "down");
  }
  flashWorld(state, "You wake with a start, lighter in the purse but alive.", 2600);
}

function renderGameOver() {
  renderWorldView();
  const age = performance.now() - deathUi.at;
  const t = Math.min(1, age / 900);
  const cx = canvas.width / 2;
  ctx.save();
  ctx.fillStyle = `rgba(22,3,6,${(0.45 + t * 0.4).toFixed(3)})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  dangerVignette = dangerVignette || buildDangerVignette();
  ctx.globalAlpha = 0.32 + Math.sin(performance.now() / 900) * 0.08;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(dangerVignette, 0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 1;
  for (let i = 0; i < 40; i++) {
    const fall = (pixelHash(i, 1, 4) * canvas.height + performance.now() * (0.012 + pixelHash(i, 2, 4) * 0.02)) % canvas.height;
    const x = pixelHash(i, 3, 4) * canvas.width + Math.sin(performance.now() / 1500 + i) * 12;
    ctx.fillStyle = i % 3 ? "rgba(220,150,130,0.35)" : "rgba(255,120,80,0.5)";
    ctx.fillRect(Math.round(x), Math.round(fall), i % 4 ? 2 : 4, i % 4 ? 2 : 4);
  }

  drawPixelText(ctx, "You perished", cx, 96 + Math.round((1 - t) * -16), 6, { align: "center", top: "#ffc9b0", bottom: "#b02a2a", outline: "#1c0406" });
  ctx.textAlign = "center";
  ctx.font = `bold 16px ${UI_FONT}`;
  drawHudText(ctx, `${deathUi.cause}.`, cx, 176, "#f0a890");
  ctx.font = `italic 15px ${UI_FONT}`;
  GAMEOVER_TEXT.forEach((line, i) => drawHudText(ctx, line, cx, 226 + i * 24, "#e0cfc8"));

  const p = state.player;
  const lost = Math.floor(p.gold * DEATH_GOLD_LOSS);
  const facts = [
    lost > 0 ? `You drop ${lost} of your ${p.gold} gold` : "You have no gold to lose",
    `Level ${p.level}, your EXP and everything you carry stay with you`,
    currentLocation(state).respawn ? `You will wake at the edge of ${currentLocation(state).name}` : `You will wake ${wakingPlace(state).words}`,
  ];
  drawUiPanel(ctx, cx - 210, 316, 420, 100, { fill: "rgba(14,4,6,0.8)", border: "#8a3a30", corner: 8 });
  ctx.font = `14px ${UI_FONT}`;
  facts.forEach((line, i) => drawHudText(ctx, line, cx, 346 + i * 25, i === 0 && lost > 0 ? "#f6d97a" : UI_TEXT));
  ctx.font = `italic 14px ${UI_FONT}`;
  drawHudText(ctx, deathUi.tip, cx, 440, "#f6d97a");
  drawUiOption(ctx, "Wake up", cx, 458, 220, 42, { selected: true });
  ctx.restore();
  drawPanelHint(ctx, canvas.height - 30, "Enter, Space or click to wake up");
}

function updateVictory() {
  if (Input.confirmPressed() || Input.clickPos || Input.cancelPressed()) {
    playSound("menu_select");
    state.mode = "OVERWORLD";
  }
}

// The shrine arch, standing open.
function renderVictoryArch(ctx, cx, base) {
  const now = performance.now();
  const u = 8;
  for (let i = 6; i > 0; i--) {
    ctx.fillStyle = `rgba(214,190,255,${(0.05 + Math.sin(now / 700 + i) * 0.015).toFixed(3)})`;
    ctx.fillRect(cx - 56 - i * 14, base - 176 - i * 10, 112 + i * 28, 176 + i * 10);
  }
  const grad = ctx.createLinearGradient(0, base - 160, 0, base);
  grad.addColorStop(0, "#f4eaff");
  grad.addColorStop(1, "#a98ae8");
  ctx.fillStyle = grad;
  ctx.fillRect(cx - 48, base - 144, 96, 144);
  ctx.fillRect(cx - 32, base - 160, 64, 16);
  const stone = ["#5e566a", "#4a4456", "#6e667a"];
  const block = (x, y, i) => {
    ctx.fillStyle = "#1a1420";
    ctx.fillRect(x, y, u * 3, u * 2);
    ctx.fillStyle = stone[i % 3];
    ctx.fillRect(x + 1, y + 1, u * 3 - 2, u * 2 - 2);
    ctx.fillStyle = "rgba(255,240,220,0.18)";
    ctx.fillRect(x + 1, y + 1, u * 3 - 2, 3);
  };
  for (let i = 0; i < 9; i++) {
    block(cx - 72, base - 16 - i * 16, i);
    block(cx + 48, base - 16 - i * 16, i + 1);
  }
  for (let i = 0; i < 5; i++) block(cx - 60 + i * 24, base - 160 - (i === 0 || i === 4 ? 0 : 14), i + 2);
}

function renderVictory() {
  renderForest(ctx, "dawn");
  const cx = canvas.width / 2;
  renderVictoryArch(ctx, cx, 584);
  ctx.save();
  drawPixelText(ctx, "Victory", cx, 40, 8, { align: "center" });
  ctx.font = `15px ${UI_FONT}`;
  const lines = VICTORY_TEXT.flatMap((l) => uiWrapLines(ctx, l, 600));
  drawUiPanel(ctx, cx - 330, 118, 660, lines.length * 23 + 58, { fill: "rgba(20,12,24,0.78)", corner: 10 });
  ctx.textAlign = "center";
  lines.forEach((line, i) => drawHudText(ctx, line, cx, 146 + i * 23, i === lines.length - 1 ? "#f6d97a" : UI_TEXT));
  const p = state.player;
  ctx.font = `13px ${UI_FONT}`;
  drawHudText(ctx, `Level ${p.level} ${CLASSES[p.class] ? CLASSES[p.class].name : "Traveler"} - day ${worldClock(state.turnCount).day} in the Wood`, cx, 146 + lines.length * 23 + 12, "#d8c8e8");
  ctx.restore();
  drawUiPanel(ctx, cx - 150, 508, 300, 66, { fill: "rgba(20,12,24,0.88)", corner: 8 });
  drawUiOption(ctx, "Keep exploring", cx, 516, 276, 34, { selected: true });
  drawPanelHint(ctx, 566, "Enter, Space or click");
}
