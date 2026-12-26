// ---------------------------------------------------------------------------
// Player settings, canvas scaling, and the pause menu with its settings and
// controls panels (the title screen opens the same two panels)
// ---------------------------------------------------------------------------

const SETTINGS_KEY = "isekai_whispering_wood_settings";
const SETTINGS_DEFAULTS = { master: 0.8, music: 0.5, sfx: 0.8, mute: false, shake: true, visuals: "full", lootRarity: "normal", devMode: false };

const GameSettings = readSettings();

function readSettings() {
  const settings = { ...SETTINGS_DEFAULTS };
  try {
    const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
    for (const key of Object.keys(SETTINGS_DEFAULTS)) {
      if (typeof stored[key] === typeof SETTINGS_DEFAULTS[key]) settings[key] = stored[key];
    }
  } catch (e) {
    // Unreadable or blocked storage: play with the defaults.
  }
  if (!LOOT_RARITY[settings.lootRarity]) settings.lootRarity = SETTINGS_DEFAULTS.lootRarity;
  if (!VISUALS[settings.visuals]) settings.visuals = SETTINGS_DEFAULTS.visuals;
  return settings;
}

function changeSetting(key, value) {
  GameSettings[key] = typeof value === "number" ? Math.round(uiClamp(value, 0, 1) * 100) / 100 : value;
  // Asking for the full effects again gives them another chance.
  if (key === "visuals") Object.assign(GameDisplay, { struggling: false, slowMs: 0 });
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(GameSettings));
  } catch (e) {
    // The change still applies for this visit.
  }
  applyAudioSettings();
}

// ---------------------------------------------------------------------------
// Canvas scaling. The game draws in fixed 800x600 units; when the page shows
// the canvas at any other size the backing store is doubled and the browser
// scales that down, so text and pixel edges stay sharp instead of smearing.
// ---------------------------------------------------------------------------

const GameDisplay = { canvas: null, ctx: null, logicalW: 0, logicalH: 0, scale: 1, shownW: 0, pinned: false, inline: null, maxScale: 2, slowMs: 0, struggling: false };

function attachDisplay(canvas, ctx) {
  Object.assign(GameDisplay, {
    canvas, ctx, logicalW: canvas.width, logicalH: canvas.height,
    inline: { width: canvas.style.width, height: canvas.style.height },
  });
  // Everything else reads canvas.width/height as game units.
  Object.defineProperty(canvas, "width", { get: () => GameDisplay.logicalW, configurable: true });
  Object.defineProperty(canvas, "height", { get: () => GameDisplay.logicalH, configurable: true });
  canvas.style.imageRendering = "auto";
  canvas.style.outline = "none";
  canvas.tabIndex = 0;

  const focusGame = () => {
    window.focus();
    canvas.focus({ preventScroll: true });
  };
  canvas.addEventListener("pointerdown", focusGame);
  focusGame();
  fitDisplay();
  window.addEventListener("resize", fitDisplay);
  window.addEventListener("load", fitDisplay);
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(() => {
      const shown = canvas.getBoundingClientRect().width;
      if (Math.abs(shown - GameDisplay.shownW) > 0.5) fitDisplay();
    }).observe(canvas);
  }
}

function setBackingScale(scale) {
  const { canvas, ctx } = GameDisplay;
  const native = (prop) => Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, prop).set;
  native("width").call(canvas, GameDisplay.logicalW * scale);
  native("height").call(canvas, GameDisplay.logicalH * scale);
  // Resizing a canvas resets its context.
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = false;
  GameDisplay.scale = scale;
}

function fitDisplay() {
  const { canvas } = GameDisplay;
  if (GameDisplay.pinned) {
    Object.assign(canvas.style, GameDisplay.inline);
    GameDisplay.pinned = false;
  }
  setBackingScale(1);
  const shown = canvas.getBoundingClientRect();
  const ratio = (shown.width * (window.devicePixelRatio || 1)) / GameDisplay.logicalW;
  if (GameDisplay.maxScale > 1 && ratio > 0.6 && Math.abs(ratio - 1) > 0.01) setBackingScale(2);
  // On a page that sizes the canvas from its own pixel dimensions, doubling
  // those would double it on screen too.
  if (Math.abs(canvas.getBoundingClientRect().width - shown.width) > 0.5) {
    canvas.style.width = `${shown.width}px`;
    canvas.style.height = `${shown.height}px`;
    GameDisplay.pinned = true;
  }
  GameDisplay.shownW = canvas.getBoundingClientRect().width;
}

const SLOW_FRAME_MS = 40, SLOW_EFFECTS_MS = 28;
const SLOW_LIMIT_MS = 4000;

// A computer that cannot keep up drops the sharp canvas first, then the
// costlier effects. Very long gaps are a hidden tab, not a slow frame.
function watchFrameRate(frameMs) {
  if (frameMs > 400 || (GameDisplay.scale === 1 && !fullVisuals())) return;
  GameDisplay.slowMs = Math.max(0, GameDisplay.slowMs + (frameMs > (fullVisuals() ? SLOW_EFFECTS_MS : SLOW_FRAME_MS) ? frameMs : -frameMs));
  if (GameDisplay.slowMs < SLOW_LIMIT_MS) return;
  GameDisplay.slowMs = 0;
  if (GameDisplay.scale > 1) {
    GameDisplay.maxScale = 1;
    fitDisplay();
  } else GameDisplay.struggling = true;
}

// ---------------------------------------------------------------------------
// Settings panel
// ---------------------------------------------------------------------------

const SETTINGS_ROWS = [
  { key: "master", label: "Master volume" },
  { key: "music", label: "Music" },
  { key: "sfx", label: "Sound effects" },
  { key: "mute", label: "Mute all sound" },
  { key: "shake", label: "Screen shake" },
  { key: "visuals", label: "Visual effects", options: VISUALS },
  { key: "lootRarity", label: "Loot rarity", options: LOOT_RARITY },
  { key: "devMode", label: "Dev mode" },
  { label: "Back" },
];
const SETTINGS_ROW_H = 38;
const settingsUi = { cursor: 0, drag: null };

function openSettingsPanel() {
  settingsUi.cursor = 0;
  settingsUi.drag = null;
  Input.mouseDownPos = null;
}

function sliderValueAt(track, x) {
  return uiClamp((x - track.x) / track.w, 0, 1);
}

// Returns true once the player is done with the panel. In the menu the same
// rows are a tab, with no way "back" and W and S left to the menu.
function updateSettingsPanel(state, { inMenu = false } = {}) {
  const rows = inMenu ? MENU_SETTINGS_ROWS : SETTINGS_ROWS;
  if (!inMenu && Input.cancelPressed()) {
    playSound("menu_select");
    return true;
  }

  const tracks = state.uiHitboxes.settingsTracks || [];
  const grabbed = uiHitAt(tracks, Input.mouseDownPos);
  Input.mouseDownPos = null;
  if (grabbed) settingsUi.drag = grabbed.key;
  if (settingsUi.drag) {
    const track = tracks.find((t) => t.key === settingsUi.drag);
    changeSetting(track.key, sliderValueAt({ x: track.x + 8, w: track.w - 16 }, Input.mousePos.x));
    settingsUi.cursor = rows.findIndex((r) => r.key === track.key);
    if (!Input.mouseIsDown) {
      settingsUi.drag = null;
      playSound("coin");
    }
    Input.clickPos = null;
    return false;
  }
  if (uiHitAt(tracks, Input.clickPos)) Input.clickPos = null;

  const { cursor, chosen } = updateUiList(rows.length, settingsUi.cursor, state.uiHitboxes.settingsRows, { letters: !inMenu });
  settingsUi.cursor = cursor;
  const row = rows[cursor];
  const step = (Input.wasPressed("ArrowRight") || Input.wasPressed("KeyD") ? 1 : 0) - (Input.wasPressed("ArrowLeft") || Input.wasPressed("KeyA") ? 1 : 0);
  if (typeof GameSettings[row.key] === "number") {
    if (step) {
      changeSetting(row.key, GameSettings[row.key] + step * 0.1);
      playSound("coin");
    }
  } else if (row.options) {
    if (step || chosen >= 0) {
      const ids = Object.keys(row.options);
      const next = ids.indexOf(GameSettings[row.key]) + (step || 1);
      changeSetting(row.key, ids[(next + ids.length) % ids.length]);
      playSound("coin");
    }
  } else if (row.key) {
    if (step || chosen >= 0) {
      changeSetting(row.key, !GameSettings[row.key]);
      if (inMenu && row.key === "devMode") flashMenu(state, GameSettings.devMode ? "The Dev tab is in the menu now (` key)." : "Dev mode is off.");
    }
  } else if (chosen >= 0) {
    return true;
  }
  return false;
}

function renderSettingsPanel(ctx, state) {
  const w = 500, h = 536;
  const x = (canvas.width - w) / 2, y = (canvas.height - h) / 2;
  drawUiPanel(ctx, x, y, w, h);
  drawPixelText(ctx, "Settings", canvas.width / 2, y + 20, 3, { align: "center" });

  renderSettingsRows(ctx, state, SETTINGS_ROWS, x, y + 60, w);
  drawPanelHint(ctx, y + h - 14, "Up/Down choose   Left/Right adjust   Enter change   Esc back");
}

function renderSettingsRows(ctx, state, rows, x, y, w) {
  state.uiHitboxes.settingsRows = [];
  state.uiHitboxes.settingsTracks = [];
  ctx.save();
  rows.forEach((row, i) => {
    const ry = y + i * SETTINGS_ROW_H;
    const selected = i === settingsUi.cursor;
    const box = { idx: i, x: x + 22, y: ry, w: w - 44, h: SETTINGS_ROW_H - 4 };
    state.uiHitboxes.settingsRows.push(box);
    if (!row.key) {
      drawUiOption(ctx, row.label, canvas.width / 2, ry + 4, 200, SETTINGS_ROW_H - 6, { selected });
      return;
    }
    if (selected) {
      ctx.fillStyle = "rgba(232,201,122,0.14)";
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.fillStyle = UI_GOLD;
      ctx.fillRect(box.x, box.y, 3, box.h);
    }
    ctx.textAlign = "left";
    ctx.fillStyle = selected ? "#f6d97a" : UI_TEXT;
    ctx.font = `${selected ? "bold " : ""}15px ${UI_FONT}`;
    ctx.fillText(row.label, box.x + 16, ry + 23);
    const value = GameSettings[row.key];
    if (typeof value === "number") {
      const track = { key: row.key, x: x + 210, y: ry + 6, w: 190, h: 24 };
      drawSlider(ctx, track, value, selected, GameSettings.mute);
      state.uiHitboxes.settingsTracks.push(track);
      ctx.textAlign = "right";
      ctx.fillStyle = "#cfd8cf";
      ctx.font = `13px ${UI_FONT}`;
      ctx.fillText(`${Math.round(value * 100)}%`, x + w - 34, ry + 23);
    } else if (row.options) {
      drawChoice(ctx, x + 218, ry + 6, 174, row.key === "visuals" && GameDisplay.struggling && value === "full" ? "Light (auto)" : row.options[value].label, selected);
    } else {
      drawToggle(ctx, x + 210, ry + 8, value);
      if (row.key !== "devMode") return;
      ctx.fillStyle = UI_DIM;
      ctx.font = `12px ${UI_FONT}`;
      ctx.fillText("Adds a tab of testing tools", x + 312, ry + 23);
    }
  });
  ctx.restore();
  drawLootOdds(ctx, x + 22, y + rows.length * SETTINGS_ROW_H + 6, w - 44);
}

const MENU_SETTINGS_ROWS = SETTINGS_ROWS.filter((row) => row.key);

registerMenuTab({
  id: "settings",
  label: "Settings",
  order: 50,
  hint: "Up/Down choose   Left/Right adjust   Enter change",
  update: (state) => updateSettingsPanel(state, { inMenu: true }),
  render: (ctx, state) => renderSettingsRows(ctx, state, MENU_SETTINGS_ROWS, 120, 100, 560),
});

function drawSlider(ctx, track, value, selected, muted) {
  const x = track.x + 8, w = track.w - 16, cy = track.y + track.h / 2;
  const segs = 20, segW = w / segs;
  for (let i = 0; i < segs; i++) {
    const on = i < Math.round(value * segs);
    ctx.fillStyle = on ? (muted ? "#5a6a5a" : "#c99a45") : "#1d2620";
    ctx.fillRect(Math.round(x + i * segW), cy - 5, Math.floor(segW) - 1, 10);
  }
  const kx = Math.round(x + w * value);
  ctx.fillStyle = "#1a1208";
  ctx.fillRect(kx - 5, cy - 10, 10, 20);
  ctx.fillStyle = selected ? "#fbe9ae" : UI_GOLD;
  ctx.fillRect(kx - 3, cy - 8, 6, 16);
}

function drawToggle(ctx, x, y, on) {
  ctx.fillStyle = "#1a1208";
  ctx.fillRect(x + 8, y, 44, 20);
  ctx.fillStyle = on ? "#3f7a3f" : "#3a3f3a";
  ctx.fillRect(x + 10, y + 2, 40, 16);
  ctx.fillStyle = on ? "#c8f0b4" : UI_DIM;
  ctx.fillRect(on ? x + 34 : x + 12, y + 4, 14, 12);
  ctx.textAlign = "left";
  ctx.font = `13px ${UI_FONT}`;
  ctx.fillText(on ? "On" : "Off", x + 62, y + 15);
}

function drawChoice(ctx, x, y, w, label, selected) {
  ctx.fillStyle = "#1d2620";
  ctx.fillRect(x, y, w, 24);
  ctx.textAlign = "center";
  ctx.fillStyle = selected ? "#fbe9ae" : UI_GOLD;
  ctx.font = `bold 14px ${UI_FONT}`;
  ctx.fillText(label, x + w / 2, y + 17);
  for (const side of [-1, 1]) {
    const tip = side < 0 ? x + 8 : x + w - 8;
    ctx.beginPath();
    ctx.moveTo(tip, y + 12);
    ctx.lineTo(tip - side * 7, y + 6);
    ctx.lineTo(tip - side * 7, y + 18);
    ctx.fill();
  }
}

function oddsText(share) {
  const percent = share * 100;
  return percent ? `${percent < 9.95 ? Number(percent.toFixed(1)) : Math.round(percent)}%` : "-";
}

// What the Loot rarity setting means in numbers.
function drawLootOdds(ctx, x, y, w) {
  const labelW = 74, colW = (w - labelW) / 6;
  const cell = (text, col, row, color) => {
    ctx.fillStyle = color;
    ctx.fillText(text, x + labelW + (col + 0.5) * colW, y + 16 + row * 17);
  };
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fillRect(x, y, w, 75);
  ctx.font = `bold 11px ${UI_FONT}`;
  ctx.textAlign = "center";
  cell("Gear", 0, 0, UI_DIM);
  const rarities = Object.keys(RARITIES);
  rarities.forEach((id, i) => cell(RARITIES[id].label, i + 1, 0, RARITIES[id].color));
  ctx.font = `12px ${UI_FONT}`;
  [["normal", "Humanoids"], ["elite", "Elites"], ["boss", "Bosses"]].forEach(([rank, label], r) => {
    const { chance, rarity } = gearOdds(rank);
    const total = Object.values(rarity).reduce((sum, weight) => sum + weight, 0);
    ctx.textAlign = "left";
    ctx.fillStyle = UI_TEXT;
    ctx.fillText(label, x + 10, y + 33 + r * 17);
    ctx.textAlign = "center";
    cell(oddsText(chance), 0, r + 1, UI_TEXT);
    rarities.forEach((id, i) => cell(oddsText((rarity[id] || 0) / total), i + 1, r + 1, RARITIES[id].color));
  });
  ctx.restore();
}

function drawPanelHint(ctx, y, text) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = UI_DIM;
  ctx.font = `12px ${UI_FONT}`;
  ctx.fillText(text, canvas.width / 2, y);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Controls panel: a key list, and the how-to-play notes as a second page
// ---------------------------------------------------------------------------

// `short` entries also make up the page footer line.
const CONTROLS_LIST = [
  { keys: "WASD / Arrows", text: "Move, in any of 8 directions", short: "move" },
  { keys: "F / Click", text: "Attack toward the mouse; cast a line at water", short: "attack" },
  { keys: "1 - 9", text: "Use the skill or item in that hotbar slot", short: "hotbar" },
  { keys: "Q", text: "Dash (3 charges)", short: "dash" },
  { keys: "C", text: "Crafting", short: "crafting" },
  { keys: "V", text: "Crouch: slower, but harder to spot" },
  { keys: "Enter / Space", text: "Talk, open, gather, loot (Space takes all)", short: "interact" },
  { keys: "Right-click", text: "More options; on the map, Auto navigate" },
  { keys: "I / Tab", text: "Menu (Q next tab, S save)", short: "menu" },
  { keys: "J", text: "Quest log; click a tracked quest for the way", short: "quests" },
  { keys: "K", text: "Skills and talents", short: "skills" },
  { keys: "M", text: "Map of where you are", short: "map" },
  { keys: "Esc", text: "Pause; back out of anything open", short: "pause" },
];
const CONTROLS_PAGES = ["Controls", "How to play"];
const controlsUi = { page: 0 };

function openControlsPanel(page = 0) {
  controlsUi.page = page;
}

function updateControlsPanel(state) {
  const hit = uiHitAt(state.uiHitboxes.controlsButtons, Input.clickPos);
  if (Input.cancelPressed() || Input.confirmPressed() || (hit && hit.action === "back")) {
    playSound("menu_select");
    return true;
  }
  const flip = ["ArrowLeft", "ArrowRight", "KeyA", "KeyD", "KeyQ"].some((c) => Input.wasPressed(c));
  const page = hit ? hit.page : flip ? (controlsUi.page + 1) % CONTROLS_PAGES.length : controlsUi.page;
  if (page !== controlsUi.page) {
    controlsUi.page = page;
    playSound("menu_move");
  }
  return false;
}

function renderControlsPanel(ctx, state) {
  const w = 600, h = 520;
  const x = (canvas.width - w) / 2, y = (canvas.height - h) / 2;
  drawUiPanel(ctx, x, y, w, h);
  state.uiHitboxes.controlsButtons = [];

  ctx.save();
  CONTROLS_PAGES.forEach((label, i) => {
    const active = i === controlsUi.page;
    const tw = 200, tx = canvas.width / 2 - tw - 6 + i * (tw + 12), ty = y + 18;
    ctx.fillStyle = active ? "rgba(232,201,122,0.18)" : "rgba(255,255,255,0.04)";
    ctx.fillRect(tx, ty, tw, 32);
    ctx.fillStyle = active ? UI_GOLD : "#4a5a4a";
    ctx.fillRect(tx, ty + 30, tw, 2);
    drawPixelText(ctx, label, tx + tw / 2, ty + 9, 2, active ? { align: "center" } : { align: "center", top: "#a8b4a8", bottom: "#7c8c7c" });
    state.uiHitboxes.controlsButtons.push({ page: i, x: tx, y: ty, w: tw, h: 32 });
  });

  if (controlsUi.page === 0) {
    CONTROLS_LIST.forEach((c, i) => {
      const ry = y + 62 + i * 27;
      if (i % 2 === 0) {
        ctx.fillStyle = "rgba(255,255,255,0.03)";
        ctx.fillRect(x + 24, ry, w - 48, 27);
      }
      let kx = x + 34;
      c.keys.split(" / ").forEach((key) => { kx += drawKeyCap(ctx, key, kx, ry + 5) + 6; });
      ctx.fillStyle = UI_TEXT;
      ctx.font = `14px ${UI_FONT}`;
      ctx.fillText(c.text, x + 220, ry + 20);
    });
  } else {
    ctx.font = `13px ${UI_FONT}`;
    let ty = y + 78;
    for (const para of HOW_TO_PLAY_TEXT) {
      ctx.fillStyle = UI_GOLD;
      ctx.fillRect(x + 32, ty - 8, 6, 6);
      ctx.fillStyle = UI_TEXT;
      for (const line of uiWrapLines(ctx, para, w - 90)) {
        ctx.fillText(line, x + 50, ty);
        ty += 17;
      }
      ty += 10;
    }
  }
  ctx.restore();

  const back = drawUiOption(ctx, "Back", canvas.width / 2, y + h - 58, 180, 32, { selected: true });
  state.uiHitboxes.controlsButtons.push({ action: "back", ...back });
  drawPanelHint(ctx, y + h - 10, "Left/Right switch page   Enter or Esc back");
}

function drawKeyCap(ctx, label, x, y) {
  ctx.save();
  ctx.font = `bold 12px ${UI_FONT}`;
  const w = Math.max(20, Math.ceil(ctx.measureText(label).width) + 12);
  ctx.fillStyle = "#0a0f0c";
  ctx.fillRect(x, y, w, 20);
  ctx.fillStyle = "#3a463c";
  ctx.fillRect(x + 1, y + 1, w - 2, 16);
  ctx.fillStyle = "#4d5c50";
  ctx.fillRect(x + 1, y + 1, w - 2, 2);
  ctx.fillStyle = "#fbe9ae";
  ctx.textAlign = "center";
  ctx.fillText(label, x + w / 2, y + 14);
  ctx.restore();
  return w;
}

// The line under the canvas, on pages that have one, comes from the same
// table so the two can't disagree.
const controlsLine = document.getElementById("controls-line");
if (controlsLine) {
  // Non-breaking spaces inside an entry, so a narrow page wraps between them.
  controlsLine.textContent = CONTROLS_LIST.filter((c) => c.short).map((c) => `${c.keys}: ${c.short}`.replace(/ /g, "\u00a0")).join("  |  ");
}

// ---------------------------------------------------------------------------
// Pause menu
// ---------------------------------------------------------------------------

const PAUSE_OPTIONS = [
  { label: "Resume", run: (state) => { state.mode = "OVERWORLD"; } },
  {
    label: "Save game",
    run: () => {
      const ok = saveGame(state);
      pauseUi.message = ok ? "Game saved." : "Could not save - storage is unavailable.";
      pauseUi.messageOk = ok;
      pauseUi.messageUntil = performance.now() + 2200;
      if (!ok) playSound("error");
    },
  },
  { label: "Settings", run: () => { pauseUi.panel = "settings"; openSettingsPanel(); } },
  { label: "Controls", run: () => { pauseUi.panel = "controls"; openControlsPanel(); } },
  { label: "Quit to title", run: () => { pauseUi.prompt = quitPrompt(); } },
];

const pauseUi = { cursor: 0, panel: null, prompt: null, message: "", messageOk: true, messageUntil: 0 };

function openPause(state) {
  Object.assign(pauseUi, { cursor: 0, panel: null, prompt: null, messageUntil: 0 });
  state.mode = "PAUSE";
  playSound("open");
}

function quitPrompt() {
  return {
    title: "Quit to title?",
    lines: ["Your progress is autosaved first, so you can pick up right here with Continue."],
    options: [{ label: "Save and quit", onSelect: () => quitToTitle() }, { label: "Keep playing" }],
    cursor: 1,
  };
}

function quitToTitle(force = false) {
  if (!force && !autosave(state)) {
    pauseUi.prompt = {
      title: "Could not save",
      lines: ["This browser is not letting the game store anything. Quitting now loses everything since your last save."],
      options: [{ label: "Quit anyway", onSelect: () => quitToTitle(true) }, { label: "Keep playing" }],
      cursor: 1,
    };
    return;
  }
  resetRun();
  state = createInitialState();
}

function updatePause(state) {
  if (pauseUi.panel) {
    const done = pauseUi.panel === "settings" ? updateSettingsPanel(state) : updateControlsPanel(state);
    if (done) pauseUi.panel = null;
    return;
  }
  if (pauseUi.prompt) {
    const prompt = pauseUi.prompt;
    const chosen = updateUiPrompt(state, prompt);
    if (chosen < 0) return;
    pauseUi.prompt = null;
    if (prompt.options[chosen].onSelect) prompt.options[chosen].onSelect();
    return;
  }
  if (Input.cancelPressed()) {
    playSound("menu_select");
    state.mode = "OVERWORLD";
    return;
  }
  const { cursor, chosen } = updateUiList(PAUSE_OPTIONS.length, pauseUi.cursor, state.uiHitboxes.pauseOptions);
  pauseUi.cursor = cursor;
  if (chosen >= 0) PAUSE_OPTIONS[chosen].run(state);
}

function renderPause(ctx, state, canvasW, canvasH) {
  ctx.fillStyle = "rgba(4,8,6,0.62)";
  ctx.fillRect(0, 0, canvasW, canvasH);
  if (pauseUi.panel === "settings") return renderSettingsPanel(ctx, state);
  if (pauseUi.panel === "controls") return renderControlsPanel(ctx, state);

  const w = 340, h = 330;
  const x = (canvasW - w) / 2, y = (canvasH - h) / 2;
  drawUiPanel(ctx, x, y, w, h);
  drawPixelText(ctx, "Paused", canvasW / 2, y + 22, 4, { align: "center" });
  const p = state.player;
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = UI_DIM;
  ctx.font = `12px ${UI_FONT}`;
  ctx.fillText(`Lv.${p.level} ${CLASSES[p.class] ? CLASSES[p.class].name : "Traveler"} - ${currentLocation(state).name}`, canvasW / 2, y + 70);
  if (performance.now() < pauseUi.messageUntil) {
    ctx.fillStyle = pauseUi.messageOk ? "#7cd68a" : "#e88a5a";
    ctx.font = `bold 13px ${UI_FONT}`;
    ctx.fillText(pauseUi.message, canvasW / 2, y + h - 16);
  }
  ctx.restore();
  state.uiHitboxes.pauseOptions = PAUSE_OPTIONS.map((opt, i) => ({
    idx: i,
    ...drawUiOption(ctx, opt.label, canvasW / 2, y + 86 + i * 41, w - 56, 36, { selected: !pauseUi.prompt && i === pauseUi.cursor }),
  }));
  if (pauseUi.prompt) renderUiPrompt(ctx, state, pauseUi.prompt);
}

registerMode("PAUSE", { update: updatePause, render: renderPause });

// Escape first backs out of whatever is open; those all get it themselves
// (a context menu consumes the key as it closes).
registerUpdater((state) => {
  if (!Input.wasPressed("Escape")) return;
  if (state.contextMenu || state.placingItem || state.fishing.active || state.storePrompt) return;
  openPause(state);
});
