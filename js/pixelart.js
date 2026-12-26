// ---------------------------------------------------------------------------
// Pixel-art toolkit. Sprites are painted once into a small PixelGrid (one cell
// = ART px on screen, half a PX_UNIT), outlined, and baked to a canvas, so a
// frame costs a single drawImage however detailed the art is.
// ---------------------------------------------------------------------------

const ART = 2; // screen px per art pixel
const TILE_ART = TILE_SIZE / ART; // art pixels per tile side

// Deterministic per-tile pseudo-random value (stable across frames, unlike
// Math.random) so texture patterns don't flicker as the camera pans.
function pixelHash(x, y, seed = 0) {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

function shadeColor(hex, amt) {
  const num = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (num >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (num & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

// --- smooth noise ----------------------------------------------------------

const NOISE_SIZE = 256;
const NOISE_LATTICE = (() => {
  const out = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  const rng = mulberry32(90210);
  for (let i = 0; i < out.length; i++) out[i] = rng();
  return out;
})();

// Value noise in 0..1, one lattice cell per unit.
function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const x0 = xi & 255, y0 = (yi & 255) << 8, x1 = (xi + 1) & 255, y1 = ((yi + 1) & 255) << 8;
  const a = NOISE_LATTICE[y0 + x0], b = NOISE_LATTICE[y0 + x1];
  const c = NOISE_LATTICE[y1 + x0], d = NOISE_LATTICE[y1 + x1];
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}

// --- colours ---------------------------------------------------------------
// Packed little-endian RGBA, the layout an ImageData's Uint32Array view uses.

const COLOR_CACHE = new Map();

function col(hex) {
  let v = COLOR_CACHE.get(hex);
  if (v === undefined) {
    const n = parseInt(hex.slice(1), 16);
    v = packColor(n >> 16, (n >> 8) & 255, n & 255);
    COLOR_CACHE.set(hex, v);
  }
  return v;
}

function packColor(r, g, b, a = 255) {
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

function mixColor(a, b, t) {
  const s = 1 - t;
  return packColor(
    (a & 255) * s + (b & 255) * t,
    ((a >> 8) & 255) * s + ((b >> 8) & 255) * t,
    ((a >> 16) & 255) * s + ((b >> 16) & 255) * t
  );
}

function scaleColor(c, f) {
  return packColor(
    Math.min(255, (c & 255) * f),
    Math.min(255, ((c >> 8) & 255) * f),
    Math.min(255, ((c >> 16) & 255) * f)
  );
}

const INK = col("#17121f");
const WHITE = col("#ffffff");

// Builds a dark-to-light ramp around a base colour, shifting shadows cooler
// and highlights warmer so a flat hex still shades like hand-picked art.
function rampFrom(hex, steps = 5) {
  const key = `ramp:${hex}:${steps}`;
  if (COLOR_CACHE.has(key)) return COLOR_CACHE.get(key);
  const base = hex[0] === "#" ? col(hex) : colFromCss(hex);
  const mid = (steps - 1) / 2;
  const ramp = [];
  for (let i = 0; i < steps; i++) {
    const t = (i - mid) / mid;
    ramp.push(t < 0 ? mixColor(base, col("#1c1838"), -t * 0.62) : mixColor(base, col("#fff3c4"), t * 0.5));
  }
  COLOR_CACHE.set(key, ramp);
  return ramp;
}

function colFromCss(css) {
  const m = css.match(/\d+(\.\d+)?/g);
  return m && m.length >= 3 ? packColor(+m[0], +m[1], +m[2]) : col("#888888");
}

function ramp(...hexes) {
  return hexes.map(col);
}

// --- grid ------------------------------------------------------------------

const LIGHT_X = -0.48, LIGHT_Y = -0.66, LIGHT_Z = 0.58;

class PixelGrid {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint32Array(w * h);
  }

  px(x, y, c) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data[y * this.w + x] = c;
  }

  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.data[y * this.w + x];
  }

  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }

  // Rows of characters mapped to colours; anything unmapped is transparent.
  stamp(x, y, rows, map) {
    for (let j = 0; j < rows.length; j++) {
      for (let i = 0; i < rows[j].length; i++) {
        const c = map[rows[j][i]];
        if (c !== undefined) this.px(x + i, y + j, c);
      }
    }
  }

  line(x0, y0, x1, y1, c, thick = 1) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= steps; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / steps), y = Math.round(y0 + ((y1 - y0) * i) / steps);
      if (thick === 1) this.px(x, y, c);
      else this.rect(x - (thick >> 1), y - (thick >> 1), thick, thick, c);
    }
  }

  ellipse(cx, cy, rx, ry, c) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.px(x, y, c);
      }
    }
  }

  // An ellipse lit like a ball from the top left, quantised to the ramp.
  // `rough` jitters the shading so fur, leaves and stone don't look moulded.
  ball(cx, cy, rx, ry, colors, rough = 0, seed = 0) {
    const n = colors.length;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        let l = dx * LIGHT_X + dy * LIGHT_Y + Math.sqrt(1 - d) * LIGHT_Z;
        if (rough) l += (pixelHash(x, y, seed) - 0.5) * rough;
        this.px(x, y, colors[Math.max(0, Math.min(n - 1, Math.floor((l + 0.55) / 1.5 * n)))]);
      }
    }
  }

  poly(points, c) {
    let minY = Infinity, maxY = -Infinity;
    for (const [, y] of points) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const xs = [];
      for (let i = 0; i < points.length; i++) {
        const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length];
        if ((ay <= y + 0.5) !== (by <= y + 0.5)) xs.push(ax + ((y + 0.5 - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        for (let x = Math.round(xs[i]); x < Math.round(xs[i + 1]); x++) this.px(x, y, c);
      }
    }
  }

  // Copies another grid on top, optionally flipped.
  blit(src, ox, oy, flip = false) {
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const c = src.data[y * src.w + (flip ? src.w - 1 - x : x)];
        if (c) this.px(ox + x, oy + y, c);
      }
    }
  }

  // Runs fn(color, x, y) over opaque cells in a region and stores the result.
  recolor(fn, x0 = 0, y0 = 0, w = this.w, h = this.h) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const c = this.get(x, y);
        if (c) this.px(x, y, fn(c, x, y));
      }
    }
    return this;
  }

  // Rings the opaque shape. "auto" tints each outline pixel from the colour
  // it borders, which reads softer than a uniform black line.
  outline(c = "auto") {
    const { w, h, data } = this;
    const out = data.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[y * w + x]) continue;
        const n = this.get(x, y + 1) || this.get(x + 1, y) || this.get(x - 1, y) || this.get(x, y - 1);
        if (n) out[y * w + x] = c === "auto" ? mixColor(scaleColor(n, 0.32), INK, 0.45) : c;
      }
    }
    this.data = out;
    return this;
  }

  flipped() {
    const g = new PixelGrid(this.w, this.h);
    g.blit(this, 0, 0, true);
    return g;
  }

  // Nearest-neighbour rotation about (cx, cy) into a new square grid.
  rotated(angle, cx, cy, size) {
    const g = new PixelGrid(size, size);
    const half = size / 2, cos = Math.cos(angle), sin = Math.sin(angle);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x + 0.5 - half, dy = y + 0.5 - half;
        const c = this.get(Math.floor(cx + dx * cos + dy * sin), Math.floor(cy - dx * sin + dy * cos));
        if (c) g.data[y * size + x] = c;
      }
    }
    return g;
  }

  toCanvas() {
    const cv = makeCanvas(this.w, this.h);
    const c2 = cv.getContext("2d");
    const img = c2.createImageData(this.w, this.h);
    new Uint32Array(img.data.buffer).set(this.data);
    c2.putImageData(img, 0, 0);
    return cv;
  }
}

// A grid with spare room around it, for sprites whose limbs, hats and leaps
// reach past the box they are drawn in. Same coordinates as a plain one.
class RoomyGrid extends PixelGrid {
  constructor(w, h, room) {
    super(w + room * 2, h + room * 2);
    this.room = room;
  }

  px(x, y, c) {
    super.px(x + this.room, y + this.room, c);
  }

  get(x, y) {
    return super.get(x + this.room, y + this.room);
  }

  // Cut down to what was painted, plus a border for the outline. Returns the
  // plain grid and where its corner sits in this one's coordinates.
  trimmed() {
    const { w, h, data, room } = this;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!data[y * w + x]) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = y;
      }
    }
    if (x1 < 0) x0 = y0 = x1 = y1 = 0;
    const g = new PixelGrid(x1 - x0 + 3, y1 - y0 + 3);
    for (let y = y0; y <= y1; y++) g.data.set(data.subarray(y * w + x0, y * w + x1 + 1), (y - y0 + 1) * g.w + 1);
    return { grid: g, x: x0 - 1 - room, y: y0 - 1 - room };
  }
}

function makeCanvas(w, h) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  return cv;
}

function upscaleCanvas(src, factor) {
  const cv = makeCanvas(src.width * factor, src.height * factor);
  const c2 = cv.getContext("2d");
  c2.imageSmoothingEnabled = false;
  c2.drawImage(src, 0, 0, cv.width, cv.height);
  return cv;
}

// --- frames ----------------------------------------------------------------

// A baked sprite: `cv` is at screen scale, (ax, ay) is its anchor in art px -
// normally the point on the ground between the feet.
function bakeFrame(grid, ax, ay) {
  const src = grid.toCanvas();
  return { grid, src, cv: upscaleCanvas(src, ART), w: grid.w, h: grid.h, ax, ay, tints: null };
}

const FRAME_CACHE = new Map();
const FRAME_CACHE_MAX = 2600;

// Returns the frame stored under key, painting it on first use.
function cachedFrame(key, paint) {
  let f = FRAME_CACHE.get(key);
  if (!f) {
    if (FRAME_CACHE.size >= FRAME_CACHE_MAX) FRAME_CACHE.clear();
    f = paint();
    FRAME_CACHE.set(key, f);
  }
  return f;
}

// The frame's silhouette in one flat colour, for hit flashes and afterimages.
function tintedFrame(frame, color) {
  frame.tints = frame.tints || {};
  if (!frame.tints[color]) {
    const cv = makeCanvas(frame.cv.width, frame.cv.height);
    const c2 = cv.getContext("2d");
    c2.drawImage(frame.cv, 0, 0);
    c2.globalCompositeOperation = "source-in";
    c2.fillStyle = color;
    c2.fillRect(0, 0, cv.width, cv.height);
    frame.tints[color] = cv;
  }
  return frame.tints[color];
}

// The frame's outline ring alone, in one colour - an elite's aura.
function rimFrame(frame, color) {
  frame.rims = frame.rims || {};
  if (!frame.rims[color]) {
    const g = new PixelGrid(frame.w + 2, frame.h + 2);
    g.blit(frame.grid, 1, 1);
    const solid = g.data.slice();
    g.outline(col(color));
    for (let i = 0; i < solid.length; i++) if (solid[i]) g.data[i] = 0;
    frame.rims[color] = upscaleCanvas(g.toCanvas(), ART);
  }
  return frame.rims[color];
}

// Draws a frame with its anchor at (x, y). scale is relative to world size.
function drawFrame(ctx, frame, x, y, { scale = 1, sx = 1, sy = 1, image = frame.cv } = {}) {
  if (scale === 1 && sx === 1 && sy === 1) {
    ctx.drawImage(image, x - frame.ax * ART, y - frame.ay * ART, frame.w * ART, frame.h * ART);
    return;
  }
  const kx = scale * sx, ky = scale * sy;
  ctx.drawImage(image, x - frame.ax * ART * kx, y - frame.ay * ART * ky, frame.w * ART * kx, frame.h * ART * ky);
}

// Soft pixel ellipse under anything standing on the ground.
function drawGroundShadow(ctx, x, y, rx, ry = Math.max(2, Math.round(rx * 0.42)), alpha = 0.3) {
  const f = cachedFrame(`shadow:${rx}:${ry}:${alpha}`, () => {
    const g = new PixelGrid(rx * 2 + 2, ry * 2 + 2);
    g.ellipse(rx + 1, ry + 1, rx, ry, packColor(10, 8, 24, alpha * 255));
    return bakeFrame(g, rx + 1, ry + 1);
  });
  drawFrame(ctx, f, x, y);
}

// --- pixel digits ----------------------------------------------------------
// Damage numbers use their own chunky face so they match the sprites.

const DIGIT_ROWS = {
  0: ["01110", "11011", "11011", "11011", "11011", "11011", "01110"],
  1: ["00110", "01110", "00110", "00110", "00110", "00110", "01111"],
  2: ["11110", "00011", "00011", "01110", "11000", "11000", "11111"],
  3: ["11110", "00011", "00011", "01110", "00011", "00011", "11110"],
  4: ["11011", "11011", "11011", "11111", "00011", "00011", "00011"],
  5: ["11111", "11000", "11110", "00011", "00011", "11011", "01110"],
  6: ["01110", "11000", "11110", "11011", "11011", "11011", "01110"],
  7: ["11111", "00011", "00110", "00110", "01100", "01100", "01100"],
  8: ["01110", "11011", "11011", "01110", "11011", "11011", "01110"],
  9: ["01110", "11011", "11011", "11011", "01111", "00011", "01110"],
  "+": ["000", "010", "111", "010", "000"].map((r) => r),
  "-": ["000", "000", "111", "000", "000"],
  "!": ["11", "11", "11", "11", "00", "11", "11"],
};

function isPixelNumber(text) {
  return /^[0-9+\-!]+$/.test(text);
}

function paintPixelNumber(text, top, bottom) {
  let w = 0;
  for (const ch of text) w += DIGIT_ROWS[ch][0].length + 1;
  const g = new PixelGrid(w + 3, 11);
  let x = 2;
  for (const ch of text) {
    const rows = DIGIT_ROWS[ch], oy = 2 + (7 - rows.length);
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] === "1") g.px(x + i, oy + j - (rows.length === 5 ? 1 : 0), j < 3 ? top : bottom);
    });
    x += rows[0].length + 1;
  }
  return g.outline(INK);
}

// --- cached text -----------------------------------------------------------
// Outlined labels are drawn every frame above every head; stroking text that
// often is slow, so each distinct label is rendered once.

const LABEL_CACHE = new Map();
let labelDetail = 1; // canvas px per label px

// On a high-density screen the main canvas is scaled up; labels are rendered
// at that scale too, or they would be the one blurred thing on it.
function matchLabelDetail(ctx) {
  labelDetail = Math.max(1, Math.round(ctx.getTransform().a));
}

function labelSprite(text, color, font = "bold 11px 'Segoe UI', sans-serif", outline = "rgba(12,10,20,0.92)") {
  const key = `${labelDetail}|${font}|${color}|${outline}|${text}`;
  let s = LABEL_CACHE.get(key);
  if (s) return s;
  if (LABEL_CACHE.size > 400) LABEL_CACHE.clear();
  const probe = labelSprite.probe || (labelSprite.probe = makeCanvas(1, 1).getContext("2d"));
  probe.font = font;
  const w = Math.ceil(probe.measureText(text).width) + 8;
  const size = parseInt(font.match(/(\d+)px/)[1], 10);
  const h = Math.ceil(size * 1.35) + 6;
  const cv = makeCanvas(w * labelDetail, h * labelDetail);
  const c2 = cv.getContext("2d");
  c2.scale(labelDetail, labelDetail);
  c2.font = font;
  c2.textBaseline = "alphabetic";
  c2.lineJoin = "round";
  c2.lineWidth = 3;
  c2.strokeStyle = outline;
  c2.strokeText(text, 4, 3 + size);
  c2.fillStyle = color;
  c2.fillText(text, 4, 3 + size);
  s = { cv, w, h, base: 3 + size };
  LABEL_CACHE.set(key, s);
  return s;
}

// Centred on x with its baseline at y.
function drawLabel(ctx, text, x, y, color, font) {
  const s = labelSprite(text, color, font);
  ctx.drawImage(s.cv, Math.round(x - s.w / 2), Math.round(y - s.base), s.w, s.h);
  return s.w - 8;
}
