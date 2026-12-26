// ---------------------------------------------------------------------------
// Shared screen furniture: block-letter pixel text, framed panels, and the
// keyboard + mouse list navigation used by every title/pause/ending screen
// ---------------------------------------------------------------------------

const UI_GOLD = "#e8c97a";
const UI_TEXT = "#f2f2ec";
const UI_DIM = "#8a9a8a";
const UI_FONT = "'Segoe UI', sans-serif";

function uiClamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Trims to fit maxWidth using whatever font is currently set.
function uiFitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  while (text.length > 1 && ctx.measureText(text + "...").width > maxWidth) text = text.slice(0, -1);
  return text.trimEnd() + "...";
}

// Splits text into lines no wider than maxWidth in the current font.
function uiWrapLines(ctx, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const test = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(test).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// --- pixel lettering -------------------------------------------------------

// 5x7 glyphs, one number per row, bit 4 = leftmost column.
const PIXEL_GLYPHS = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 25, 21, 19, 19, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31],
  3: [31, 2, 4, 2, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14],
  6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14],
  9: [14, 17, 17, 15, 1, 2, 12],
  "!": [4, 4, 4, 4, 4, 0, 4], "?": [14, 17, 1, 2, 4, 0, 4], ".": [0, 0, 0, 0, 0, 12, 12],
  ",": [0, 0, 0, 0, 12, 4, 8], "'": [12, 4, 8, 0, 0, 0, 0], "-": [0, 0, 0, 31, 0, 0, 0],
  "+": [0, 4, 4, 31, 4, 4, 0], ":": [0, 12, 12, 0, 12, 12, 0], "/": [0, 1, 2, 4, 8, 16, 0], "(": [2, 4, 4, 4, 4, 4, 2], ")": [8, 4, 4, 4, 4, 4, 8],
};
const PIXEL_GLYPH_ROWS = 7;
const PIXEL_SPACE_COLS = 3;

// Filled cells of a string as [col, row] pairs, with each glyph trimmed to
// its own width so narrow letters don't leave gaps.
function pixelTextCells(text) {
  const cells = [];
  let col = 0;
  for (const ch of text.toUpperCase()) {
    const glyph = PIXEL_GLYPHS[ch];
    if (!glyph) {
      col += PIXEL_SPACE_COLS;
      continue;
    }
    const mask = glyph.reduce((m, row) => m | row, 0);
    let left = 0, right = 4;
    while (!(mask & (16 >> left))) left++;
    while (!(mask & (16 >> right))) right--;
    glyph.forEach((row, y) => {
      for (let x = left; x <= right; x++) if (row & (16 >> x)) cells.push([col + x - left, y]);
    });
    col += right - left + 2;
  }
  return { cells, cols: Math.max(1, col - 1) };
}

function pixelTextWidth(text, scale) {
  return pixelTextCells(text).cols * scale;
}

const pixelTextCache = new Map();

// Each letter pixel is a lit block: `top`..`bottom` runs down the glyph, the
// upper edge catches light and the lower edge falls into shade.
function pixelTextSprite(text, scale, top, bottom, outline) {
  const key = [text, scale, top, bottom, outline].join("|");
  if (pixelTextCache.has(key)) return pixelTextCache.get(key);
  if (pixelTextCache.size > 120) pixelTextCache.clear();

  const { cells, cols } = pixelTextCells(text);
  const edge = Math.max(1, Math.round(scale / 3));
  const drop = scale >= 3 ? edge : 0;
  const sprite = document.createElement("canvas");
  sprite.width = cols * scale + edge * 2;
  sprite.height = PIXEL_GLYPH_ROWS * scale + edge * 2 + drop;
  const g = sprite.getContext("2d");
  g.fillStyle = outline;
  for (const [cx, cy] of cells) g.fillRect(cx * scale, cy * scale, scale + edge * 2, scale + edge * 2 + drop);
  const filled = new Set(cells.map(([cx, cy]) => cx + cy * 1000));
  const grad = g.createLinearGradient(0, edge, 0, edge + PIXEL_GLYPH_ROWS * scale);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  for (const [cx, cy] of cells) {
    const x = edge + cx * scale, y = edge + cy * scale;
    g.fillStyle = grad;
    g.fillRect(x, y, scale, scale);
    if (scale < 3) continue;
    if (!filled.has(cx + (cy - 1) * 1000)) {
      g.fillStyle = "rgba(255,255,255,0.45)";
      g.fillRect(x, y, scale, edge);
    }
    if (!filled.has(cx + (cy + 1) * 1000)) {
      g.fillStyle = "rgba(0,0,0,0.28)";
      g.fillRect(x, y + scale - edge, scale, edge);
    }
  }
  const entry = { canvas: sprite, edge, w: cols * scale };
  pixelTextCache.set(key, entry);
  return entry;
}

// (x, y) is the top of the letters; align positions them around x.
function drawPixelText(ctx, text, x, y, scale, { align = "left", top = "#fbe9ae", bottom = "#c98f3a", outline = "#1a1208" } = {}) {
  const sprite = pixelTextSprite(text, scale, top, bottom, outline);
  const left = align === "center" ? x - sprite.w / 2 : align === "right" ? x - sprite.w : x;
  ctx.drawImage(sprite.canvas, Math.round(left) - sprite.edge, Math.round(y) - sprite.edge);
  return sprite.w;
}

// The largest scale from maxScale down that keeps text inside maxWidth.
function fitPixelScale(text, maxWidth, maxScale) {
  let scale = maxScale;
  while (scale > 1 && pixelTextWidth(text, scale) > maxWidth) scale--;
  return scale;
}

// --- panels and controls ---------------------------------------------------

function drawUiPanel(ctx, x, y, w, h, { fill = "rgba(8,13,10,0.92)", border = UI_GOLD, corner = 12 } = {}) {
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(x + 4, y + 4, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.lineWidth = 1;
  ctx.strokeStyle = border;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  if (corner) drawPixelFrameCorners(ctx, x, y, w, h, corner, border);
  ctx.restore();
}

// One row of a vertical choice list, centred on cx. Returns its hit box.
function drawUiOption(ctx, label, cx, y, w, h, { selected = false, disabled = false, note = "" } = {}) {
  const x = Math.round(cx - w / 2);
  ctx.save();
  if (selected) {
    ctx.fillStyle = "rgba(232,201,122,0.16)";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = UI_GOLD;
    ctx.fillRect(x, y, 3, h);
    ctx.fillRect(x + w - 3, y, 3, h);
    const nudge = Math.floor(performance.now() / 350) % 2 * 2;
    for (let i = 0; i < 4; i++) ctx.fillRect(x + 12 + nudge + i * 2, y + h / 2 - 7 + i * 2, 2, 14 - i * 4);
  }
  ctx.textAlign = "center";
  ctx.fillStyle = disabled ? "#5a6a5a" : selected ? "#f6d97a" : UI_TEXT;
  ctx.font = `${selected ? "bold " : ""}17px ${UI_FONT}`;
  ctx.fillText(uiFitText(ctx, label, w - 60), cx, y + h / 2 + (note ? -1 : 6));
  if (note) {
    ctx.fillStyle = UI_DIM;
    ctx.font = `11px ${UI_FONT}`;
    ctx.fillText(uiFitText(ctx, note, w - 40), cx, y + h / 2 + 13);
  }
  ctx.restore();
  return { x, y, w, h };
}

// --- list navigation -------------------------------------------------------

// Input.mousePos is replaced on every mousemove, so identity tells "the mouse
// moved" apart from "it is still parked there" - hovering must not fight the
// arrow keys for the cursor.
let uiLastMousePos = Input.mousePos;

function uiHitAt(boxes, pos) {
  return pos ? (boxes || []).find((b) => pointInRect(pos.x, pos.y, b)) || null : null;
}

// Moves a list cursor by keyboard or hover. Returns { cursor, chosen }, where
// chosen is the index just confirmed by Enter/Space/Z or a click, or -1.
// Hit boxes carry their row in `idx`.
function updateUiList(count, cursor, boxes, { horizontal = false, letters = true } = {}) {
  const before = cursor = uiClamp(cursor || 0, 0, Math.max(0, count - 1));
  const pressed = (...codes) => codes.some((c) => (letters || !c.startsWith("Key")) && Input.wasPressed(c));
  if (pressed("ArrowUp", "KeyW") || (horizontal && pressed("ArrowLeft", "KeyA"))) cursor = (cursor - 1 + count) % count;
  if (pressed("ArrowDown", "KeyS") || (horizontal && pressed("ArrowRight", "KeyD"))) cursor = (cursor + 1) % count;
  if (Input.mousePos !== uiLastMousePos) {
    uiLastMousePos = Input.mousePos;
    const over = uiHitAt(boxes, Input.mousePos);
    if (over) cursor = over.idx;
  }
  let chosen = Input.confirmPressed() ? cursor : -1;
  const clicked = uiHitAt(boxes, Input.clickPos);
  if (clicked) chosen = cursor = clicked.idx;
  if (chosen >= 0) playSound("menu_select");
  else if (cursor !== before) playSound("menu_move");
  return { cursor, chosen };
}

// --- choice prompt ---------------------------------------------------------

// A modal question: { title, lines: [text], options: [{ label, onSelect? }],
// cursor }. The last option is the safe way out and is what Escape picks.
function updateUiPrompt(state, prompt) {
  if (Input.cancelPressed()) {
    playSound("menu_select");
    return prompt.options.length - 1;
  }
  const { cursor, chosen } = updateUiList(prompt.options.length, prompt.cursor, state.uiHitboxes.promptOptions);
  prompt.cursor = cursor;
  return chosen;
}

function renderUiPrompt(ctx, state, prompt) {
  const w = 460, pad = 26;
  ctx.save();
  ctx.fillStyle = "rgba(4,8,6,0.6)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = `14px ${UI_FONT}`;
  const lines = prompt.lines.flatMap((l) => uiWrapLines(ctx, l, w - pad * 2));
  const rowH = 36;
  const h = 78 + lines.length * 20 + prompt.options.length * (rowH + 4) + 18;
  const x = Math.round((canvas.width - w) / 2), y = Math.round((canvas.height - h) / 2);
  drawUiPanel(ctx, x, y, w, h);
  drawPixelText(ctx, prompt.title, canvas.width / 2, y + 22, fitPixelScale(prompt.title, w - pad * 2, 3), { align: "center" });
  ctx.fillStyle = "#cfd8cf";
  ctx.font = `14px ${UI_FONT}`;
  ctx.textAlign = "center";
  lines.forEach((line, i) => ctx.fillText(line, canvas.width / 2, y + 72 + i * 20));
  const top = y + 66 + lines.length * 20 + 12;
  state.uiHitboxes.promptOptions = prompt.options.map((opt, i) => ({
    idx: i,
    ...drawUiOption(ctx, opt.label, canvas.width / 2, top + i * (rowH + 4), w - pad * 2, rowH, { selected: i === prompt.cursor }),
  }));
  ctx.restore();
}

// --- little sprites --------------------------------------------------------

// Draws rows of characters as px-sized blocks; characters missing from the
// palette are transparent.
function drawPixelSprite(ctx, rows, palette, x, y, px) {
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const color = palette[row[rx]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x + rx * px, y + ry * px, px, px);
    }
  });
}

const UI_SPRITES = {
  meat: ["...ccc..", "..ccccc.", "..clccc.", "..ccccc.", "...ccd..", "..w.....", "ww......", ".w......"],
  drop: ["...c....", "...cc...", "..ccc...", ".ccccc..", ".clccc..", ".clccd..", ".ccccd..", "..ccc..."],
  skull: [".ccccccc.", "ccccccccc", "cddcccddc", "cddcccddc", "ccccdcccc", ".ccccccc.", ".cdcdcdc.", ".c.c.c.c."],
};
