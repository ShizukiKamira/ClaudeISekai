// ---------------------------------------------------------------------------
// Sun, sky and finish. lighting.js decides how bright a spot is; this file
// decides what that light does: the shadows it throws, the edges it catches,
// the sky it leaves in water, and the bloom and colour of the final picture.
// ---------------------------------------------------------------------------

const VISUALS = { full: { label: "Full" }, light: { label: "Light" } };

// Shadows and window light are always on; the rest is for computers that keep up.
function fullVisuals() {
  return GameSettings.visuals === "full" && !GameDisplay.struggling;
}

// Off-screen pictures of the view at one canvas pixel per art pixel, lined up
// with the world's own pixels so nothing crawls as the camera moves.
const artLayers = {};

function artLayer(name) {
  const w = Math.ceil(canvas.width / ART) + 2, h = Math.ceil(canvas.height / ART) + 2;
  let l = artLayers[name];
  if (!l || l.cv.width !== w || l.cv.height !== h) {
    const cv = makeCanvas(w, h);
    l = artLayers[name] = { cv, c2: cv.getContext("2d"), w, h };
  }
  l.x = Math.floor(Camera.x / ART) * ART;
  l.y = Math.floor(Camera.y / ART) * ART;
  l.c2.setTransform(1, 0, 0, 1, 0, 0);
  l.c2.globalCompositeOperation = "source-over";
  l.c2.globalAlpha = 1;
  l.c2.imageSmoothingEnabled = false;
  l.c2.clearRect(0, 0, w, h);
  return l;
}

function drawArtLayer(ctx, l) {
  ctx.drawImage(l.cv, l.x, l.y, l.w * ART, l.h * ART);
}

// Copies part of one layer onto another, or fills it, with a blend mode.
function blendLayer(l, mode, paint) {
  l.c2.setTransform(1, 0, 0, 1, 0, 0);
  l.c2.globalAlpha = 1;
  l.c2.globalCompositeOperation = mode;
  if (typeof paint === "string") {
    l.c2.fillStyle = paint;
    l.c2.fillRect(0, 0, l.w, l.h);
  } else l.c2.drawImage(paint, 0, 0);
  l.c2.globalCompositeOperation = "source-over";
}

// --- the hour --------------------------------------------------------------

// turnCount moves in steps; Sky.turn glides after it, like Mood does.
const Sky = { turn: 0, location: null, light: null, gold: 0, side: 1, wet: 0, state: null };

const SUN_EARLY = 32; // the sun is up this many steps before dawn ends and after dusk begins
const MOON_UP = [DAY_LENGTH + SUN_EARLY, CYCLE_LENGTH - SUN_EARLY];

// What the sky throws shadows with. A thing 1 px tall casts one reaching
// (kx, ky): long and sideways when the light is low, short at its height.
function skyLightAt(turn) {
  const phase = ((turn % CYCLE_LENGTH) + CYCLE_LENGTH) % CYCLE_LENGTH;
  const day = ((phase > DAY_LENGTH + SUN_EARLY ? phase - CYCLE_LENGTH : phase) + SUN_EARLY) / (DAY_LENGTH + SUN_EARLY * 2);
  if (day > 0 && day < 1) {
    const height = Math.sin(Math.PI * day);
    return { sun: true, side: day < 0.5 ? 1 : -1, height, kx: -Math.cos(Math.PI * day) * 1.3, ky: -(0.28 + 0.16 * height), alpha: 0.36 * Math.min(1, height * 3.2) };
  }
  const t = (phase - MOON_UP[0]) / (MOON_UP[1] - MOON_UP[0]);
  if (t <= 0 || t >= 1) return null;
  return { sun: false, side: t < 0.5 ? 1 : -1, height: Math.sin(Math.PI * t), kx: -Math.cos(Math.PI * t) * 0.8, ky: -0.36, alpha: 0.3 * Math.min(1, Math.sin(Math.PI * t) * 3) };
}

function updateSky(state) {
  const fresh = Sky.state !== state || Sky.location !== state.location;
  Sky.turn = fresh || Math.abs(state.turnCount - Sky.turn) > 4 ? state.turnCount : Sky.turn + (state.turnCount - Sky.turn) * 0.05;
  // The ground soaks in seconds and takes a minute or so to dry.
  const raining = isRainedOn(state);
  Sky.wet = fresh ? (raining ? 1 : 0) : uiClamp(Sky.wet + (raining ? frameDt / 14 : -frameDt / 70), 0, 1);
  Sky.state = state;
  Sky.location = state.location;
  const loc = currentLocation(state);
  Sky.light = loc.lit || loc.dark ? null : skyLightAt(Sky.turn);
  // Under rain clouds there is no one direction for light to come from.
  if (Sky.light) Sky.light.alpha *= 1 - 0.85 * RainView.amount;
  Sky.gold = Sky.light && Sky.light.sun ? uiClamp((0.62 - Sky.light.height) / 0.4, 0, 1) * Math.min(1, Math.max(0, Sky.light.height - 0.06) * 4.6) * (1 - RainView.amount) : 0;
  Sky.side = Sky.light ? Sky.light.side : 1;
}

// --- cast shadows ----------------------------------------------------------

let casters = []; // everything upright in view this frame
let shadowLamps = []; // last frame's lights, which this frame's shadows fall away from
const SHADOW_COLOR = "rgb(12,12,38)";
const LAMP_SHADOW = 0.6;

function beginAtmosphere(state) {
  updateSky(state);
  casters = [];
  frameWindows = [];
  shadowLamps = frameLights.filter((l) => l.radius >= 80 && l.power >= 0.4);
}

// (x, y) is where it touches the ground; lift is how far above that it floats.
function addCaster(frame, x, y, { scale = 1, lift = 0, box = null } = {}) {
  const c = { frame, x, y, scale, lift, box, lit: null };
  casters.push(c);
  return c;
}

// The lamp that matters most to something standing at (x, y).
function strongestLamp(x, y, night) {
  let best = null;
  for (const l of shadowLamps) {
    const dx = x - l.x, dy = y - l.foot, d = Math.hypot(dx, dy);
    if (d < 14 || d > l.radius) continue;
    const power = l.power * (1 - d / l.radius) * night * Math.min(1, (d - 14) / 16);
    if (!best || power > best.power) best = { power, d, ux: dx / d, uy: dy / d, cool: l.cool };
  }
  return best && best.power > 0.05 ? best : null;
}

function drawCaster(l, c, kx, ky) {
  const { frame, scale } = c, x = (c.x - l.x) / ART + (kx * c.lift) / ART, y = (c.y - l.y) / ART - 1 + (ky * c.lift) / ART;
  const reach = frame.ay * scale;
  if (x + frame.w * scale + Math.abs(kx) * reach < 0 || x - frame.w * scale - Math.abs(kx) * reach > l.w || y + Math.abs(ky) * reach < 0 || y - Math.abs(ky) * reach > l.h) return;
  // Row v of the sprite is (ay - v) above the feet, and lands that far along (kx, ky).
  l.c2.setTransform(scale, 0, -kx * scale, -ky * scale, x + scale * (kx * frame.ay - frame.ax), y + scale * ky * frame.ay);
  l.c2.drawImage(frame.src, 0, 0);
}

// A building is a box, so its shadow is its floor plan swept along the light.
function sweepBox(l, { x, y, w, h, tall }, kx, ky) {
  const steps = Math.ceil(tall * Math.max(Math.abs(kx), Math.abs(ky)));
  l.c2.setTransform(1, 0, 0, 1, 0, 0);
  l.c2.fillStyle = "#000";
  for (let i = 0; i <= steps; i++) {
    const t = (i / Math.max(1, steps)) * tall;
    l.c2.fillRect(Math.round((x - l.x) / ART + kx * t), Math.round((y - l.y) / ART + ky * t), w / ART, h / ART);
  }
}

function drawCastShadows(ctx, night) {
  const sky = Sky.light;
  if ((!sky || sky.alpha < 0.02) && (night < 0.1 || !shadowLamps.length)) return;
  const l = artLayer("shadow");
  if (sky && sky.alpha >= 0.02) {
    for (const c of casters) {
      if (c.box) sweepBox(l, c.box, sky.kx, sky.ky);
      else drawCaster(l, c, sky.kx, sky.ky);
    }
    // Where two shadows of the same sun overlap, the ground is no darker.
    blendLayer(l, "destination-in", `rgba(0,0,0,${sky.alpha.toFixed(3)})`);
  }
  if (night > 0.1) {
    for (const c of casters) {
      if (c.box || !c.lamp) continue;
      const { power, d, ux, uy } = c.lamp, long = uiClamp(d / 95, 0.4, 1.25);
      // Edge-on, a flat sprite would throw a hairline; keep some body to it.
      const ky = uy * long * 0.75;
      l.c2.globalAlpha = Math.min(0.62, power * LAMP_SHADOW * 1.4);
      drawCaster(l, c, ux * long, Math.abs(ky) < 0.16 ? (uy > 0 ? 0.16 : -0.16) : ky);
    }
  }
  blendLayer(l, "source-in", SHADOW_COLOR);
  drawArtLayer(ctx, l);
}

// --- light catching an edge ------------------------------------------------

const EDGE_TONES = { warm: [255, 214, 150], cool: [176, 226, 255] };
const EDGE_MIN = 0.06;

// The pixels just inside a sprite's left (-1) or right (1) outline.
function edgeFrame(frame, side, tone) {
  frame.edges = frame.edges || {};
  const key = tone + side;
  if (!frame.edges[key]) {
    const { w, h, data } = frame.grid, g = new PixelGrid(w, h), [r, gr, b] = EDGE_TONES[tone];
    const bright = packColor(r, gr, b, 255), soft = packColor(r, gr, b, 120);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!data[i] || (x + side >= 0 && x + side < w && data[i + side])) continue;
        // data[i] is the outline itself; the light lands on what it encloses.
        for (const [step, c] of [[1, bright], [2, soft]]) {
          const at = x - side * step;
          if (at < 0 || at >= w || !data[y * w + at]) break;
          g.data[y * w + at] = c;
        }
      }
    }
    frame.edges[key] = g.toCanvas();
  }
  return frame.edges[key];
}

// Which side of each thing is lit, and how strongly.
function lightCasters(night) {
  const full = fullVisuals();
  for (const c of casters) {
    c.lamp = night > 0.1 && !c.box ? strongestLamp(c.x, c.y, night) : null;
    if (!full || c.box) continue;
    if (c.lamp && c.lamp.power > 0.12) c.lit = { side: c.lamp.ux > 0 ? -1 : 1, tone: c.lamp.cool ? "cool" : "warm", alpha: Math.min(0.75, c.lamp.power * 1.1) * Math.min(1, Math.abs(c.lamp.ux) * 1.6) };
    else if (Sky.gold > 0.05) c.lit = { side: Sky.side, tone: "warm", alpha: Sky.gold * 0.6 };
  }
}

function drawEdgeLight(ctx, c) {
  if (!c || !c.lit || c.lit.alpha < EDGE_MIN) return;
  const { frame, scale } = c, before = ctx.globalAlpha;
  ctx.globalAlpha = before * c.lit.alpha;
  ctx.drawImage(edgeFrame(frame, c.lit.side, c.lit.tone), c.x - frame.ax * ART * scale, c.y - c.lift - frame.ay * ART * scale, frame.w * ART * scale, frame.h * ART * scale);
  ctx.globalAlpha = before;
}

// --- sky in the water ------------------------------------------------------

// [step of the day, far sky, near sky, how much of the water it covers]. Far
// water mirrors the horizon and near water what is overhead.
const SKY_IN_WATER = [
  [0, [255, 178, 120], [176, 120, 170], 0.36], [30, [176, 216, 238], [70, 140, 200], 0.18], [225, [176, 216, 238], [70, 140, 200], 0.18],
  [284, [226, 130, 138], [104, 78, 170], 0.5], [308, [238, 100, 104], [88, 50, 146], 0.6], [338, [66, 62, 140], [26, 30, 84], 0.42],
  [410, [54, 62, 136], [24, 30, 84], 0.42], [434, [236, 128, 146], [84, 70, 150], 0.5], [450, [255, 178, 120], [176, 120, 170], 0.36],
];
const RAIN_SKY = [128, 148, 170];
const SKY_BANDS = 16;
const PUDDLE_GROUNDS = new Set(["path", "mud", "pale", "cobble"].map((n) => GROUND_INDEX[n]));

function skyInWater(state) {
  const phase = ((Sky.turn % CYCLE_LENGTH) + CYCLE_LENGTH) % CYCLE_LENGTH;
  const i = Math.max(1, SKY_IN_WATER.findIndex((k) => k[0] >= phase));
  const [a, farA, nearA, coverA] = SKY_IN_WATER[i - 1], [b, farB, nearB, coverB] = SKY_IN_WATER[i], t = (phase - a) / (b - a);
  const rain = RainView.amount * (Sky.light && Sky.light.sun ? 0.85 : 0.3);
  // Bog water is too dark to mirror much.
  const clear = terrainEnv(state).theme(state.player.tileX, state.player.tileY) === "mire" ? 0.55 : 1;
  return { far: mixTriplet(mixTriplet(farA, farB, t), RAIN_SKY, rain), near: mixTriplet(mixTriplet(nearA, nearB, t), RAIN_SKY, rain * 0.7), cover: (coverA + (coverB - coverA) * t) * clear };
}

// Which pixels of a chunk can mirror something: open water, or the hollows
// that fill when it rains.
function mirrorMask(env, chunk, puddles) {
  const key = puddles ? "puddleMask" : "waterMask";
  if (chunk[key]) return chunk[key];
  const tx0 = chunk.cx * CHUNK_TILES, ty0 = chunk.cy * CHUNK_TILES;
  const tw = Math.min(CHUNK_TILES, env.cols - tx0), th = Math.min(CHUNK_TILES, env.drawRows - ty0);
  const { w, type, margin, ax0, ay0 } = (chunk.water && chunk.water.ground) || classifyGround(env, tx0, ty0, tw, th);
  const g = new PixelGrid(tw * TILE_ART, th * TILE_ART), solid = packColor(255, 255, 255, 255), WATER = GROUND_INDEX.water;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const i = (y + EDGE_PAD) * w + x + EDGE_PAD;
      if (!puddles) {
        if (type[i] === WATER && type[i - w * 3] === WATER) g.data[y * g.w + x] = solid;
      } else if (PUDDLE_GROUNDS.has(type[i]) && margin[i] > 0.16) {
        const wx = x + EDGE_PAD + ax0, wy = y + EDGE_PAD + ay0;
        if (noise2(wx / 13 + 210, wy / 6 + 77) * 0.8 + noise2(wx / 5, wy / 3 + 31) * 0.2 > 0.6) g.data[y * g.w + x] = solid;
      }
    }
  }
  const cv = g.toCanvas(), any = g.data.some((v) => v);
  return (chunk[key] = { cv, any, dark: puddles && any ? g.recolor(() => packColor(38, 40, 58)).toCanvas() : null });
}

function drawMirrors(ctx, env, view) {
  mirrorShine = null;
  if (!fullVisuals() || currentLocation(env.state).lit || currentLocation(env.state).dark) return;
  const spots = [];
  let painted = false;
  for (let cy = Math.floor(view.y0 / CHUNK_TILES); cy <= Math.floor(view.y1 / CHUNK_TILES); cy++) {
    for (let cx = Math.floor(view.x0 / CHUNK_TILES); cx <= Math.floor(view.x1 / CHUNK_TILES); cx++) {
      const chunk = env.chunk(cx, cy);
      if (chunk.water) spots.push([mirrorMask(env, chunk, false), cx, cy, 1]);
      if (Sky.wet <= 0.02) continue;
      // One new puddle map a frame: they fade in, so nobody sees them arrive.
      if (!chunk.puddleMask) {
        if (painted) continue;
        painted = true;
      }
      const mask = mirrorMask(env, chunk, true);
      if (!mask.any) continue;
      spots.push([mask, cx, cy, Sky.wet]);
      // Standing water shows the wet earth beneath it.
      ctx.globalAlpha = Sky.wet * 0.5;
      ctx.drawImage(mask.dark, cx * CHUNK_PX, cy * CHUNK_PX, mask.cv.width * ART, mask.cv.height * ART);
      ctx.globalAlpha = 1;
    }
  }
  if (!spots.length) return;

  const mask = artLayer("mask"), still = artLayer("still"), moving = artLayer("moving");
  let top = mask.h, bottom = 0;
  for (const [m, cx, cy, alpha] of spots) {
    const x = (cx * CHUNK_PX - mask.x) / ART, y = (cy * CHUNK_PX - mask.y) / ART;
    mask.c2.globalAlpha = alpha;
    mask.c2.drawImage(m.cv, x, y);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + m.cv.height);
  }
  top = Math.max(0, Math.floor(top / 2) * 2);
  bottom = Math.min(mask.h, bottom);

  const { far, near, cover } = skyInWater(env.state), now = gameNow() / 1000, band = Math.ceil(still.h / SKY_BANDS);
  for (let i = 0; i < SKY_BANDS; i++) {
    still.c2.fillStyle = `rgba(${mixTriplet(far, near, i / (SKY_BANDS - 1)).map(Math.round).join()},${cover.toFixed(3)})`;
    still.c2.fillRect(0, i * band, still.w, band);
  }
  drawMirroredClouds(still, now, cover);
  // Everything beside the water, upside down.
  still.c2.globalAlpha = 0.5;
  for (const c of casters) {
    if (c.box) continue;
    const { frame, scale } = c, x = (c.x - still.x) / ART, y = (c.y - still.y) / ART + 3 + c.lift / ART;
    if (y > bottom || y + frame.ay * scale < top || x + frame.w < 0 || x - frame.w > still.w) continue;
    still.c2.setTransform(scale, 0, 0, -0.9 * scale, x - frame.ax * scale, y + frame.ay * scale * 0.9);
    still.c2.drawImage(frame.src, 0, 0);
  }
  ripple(still, moving, top, bottom, now);
  blendLayer(moving, "destination-in", mask.cv);
  drawArtLayer(ctx, moving);

  // What shines in the water is kept back until the night has been laid down.
  const still2 = artLayer("still"), shine = artLayer("shine");
  if (!drawMirroredLights(still2, now, top, bottom)) return;
  ripple(still2, shine, top, bottom, now);
  blendLayer(shine, "destination-in", mask.cv);
  mirrorShine = shine;
}

let mirrorShine = null;

function drawMirrorShine(ctx) {
  if (!mirrorShine) return;
  ctx.globalAlpha = 1;
  drawArtLayer(ctx, mirrorShine);
}

// Each pair of rows slides on its own.
function ripple(from, to, top, bottom, now) {
  for (let y = top; y < bottom; y += 2) {
    const wy = y + from.y / ART;
    const slide = Math.round(Math.sin(wy * 0.5 + now * 2.1) * 1.1 + Math.sin(wy * 0.19 - now * 1.3) * 0.9);
    to.c2.drawImage(from.cv, 0, y, from.w, 2, slide, y, from.w, 2);
  }
}

// The sky is too far off to move as the player walks, so clouds, stars, sun
// and moon keep their place on the screen.
function drawMirroredClouds(l, now, cover) {
  const { flat, gold } = cloudTexture(), x = -((now * 3) % CLOUD_SIZE), day = 1 - darknessLevel() * 0.8;
  // A low sun lights the clouds from beneath.
  for (const [image, alpha] of [[flat, Math.min(0.4, cover * 1.3) * day * (1 - Sky.gold)], [gold, Math.min(1, Sky.gold * 1.3) * 0.8]]) {
    if (alpha < 0.02) continue;
    l.c2.globalAlpha = alpha;
    for (let ox = x; ox < l.w; ox += CLOUD_SIZE) for (let oy = -90; oy < l.h; oy += CLOUD_SIZE) l.c2.drawImage(image, Math.round(ox), oy);
  }
}

// Returns whether anything was drawn: the low sun's glitter, the moon and
// stars, and a streak under every lamp.
function drawMirroredLights(l, now, top, bottom) {
  const { c2 } = l, night = darknessLevel(), clear = night * (1 - RainView.amount);
  let any = false;
  if (Sky.gold > 0.05) {
    any = true;
    c2.fillStyle = "#ffe2a0";
    for (let i = 0; i < 150; i++) {
      const y = Math.floor(pixelHash(i, 5, 90) * l.h), life = Math.sin(now * (1.4 + pixelHash(i, 6, 90)) + i * 2.4);
      if (life < 0.1) continue;
      const len = 2 + Math.round(life * 6), x = l.w * (0.5 - Sky.side * 0.16) + (pixelHash(i, 7, 90) + pixelHash(i, 8, 90) - 1) * (22 + y * 0.12);
      c2.globalAlpha = Math.min(1, Sky.gold * 1.6) * life;
      c2.fillRect(Math.round(x - len / 2), y, len, 1);
    }
  }
  if (clear > 0.25) {
    any = true;
    c2.fillStyle = "#dfe8ff";
    for (let i = 0; i < 90; i++) {
      c2.globalAlpha = clear * (0.35 + 0.6 * Math.sin(now * (0.8 + pixelHash(i, 1, 90)) + i) ** 2);
      c2.fillRect(Math.floor(pixelHash(i, 2, 90) * l.w), Math.floor(pixelHash(i, 3, 90) * l.h), i % 4 ? 1 : 2, i % 4 ? 1 : 2);
    }
    c2.fillStyle = "#f4f1da";
    for (const [r, a] of [[19, 0.05], [14, 0.08], [9, 0.42]]) {
      c2.globalAlpha = clear * a;
      for (let dy = -r; dy < r; dy++) {
        const half = Math.round(Math.sqrt(r * r - (dy + 0.5) ** 2));
        c2.fillRect(Math.round(l.w * 0.6) - half, Math.round(l.h * 0.63) + dy, half * 2, 1);
      }
    }
  }
  if (night < 0.15) return any;
  for (const lamp of shadowLamps) {
    if (lamp.power < 0.7 || lamp.radius > 220) continue;
    const x = (lamp.x - l.x) / ART, y = (lamp.foot * 2 - lamp.y - l.y) / ART, half = lamp.radius * 0.07, tall = lamp.radius * 0.3;
    if (y + tall < top || y - tall > bottom || x + half < 0 || x - half > l.w) continue;
    any = true;
    c2.globalAlpha = 0.55 * night * lamp.power;
    c2.drawImage(lightSprite(lamp.color), x - half, y - tall * 0.5, half * 2, tall * 1.5);
  }
  return any;
}

// --- clouds, mist and sunbeams ---------------------------------------------

const CLOUD_SIZE = 256; // px across one repeat of the texture
let cloudCache = null;

// Seamless soft noise, in white for mist and reflections and dark for shade.
function cloudTexture() {
  if (cloudCache) return cloudCache;
  const n = CLOUD_SIZE, alpha = new Float32Array(n * n);
  for (const [cell, weight, seed] of [[64, 0.55, 81], [32, 0.3, 82], [16, 0.15, 83]]) {
    const cells = n / cell, at = (x, y) => pixelHash(x % cells, y % cells, seed), ease = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const cx = Math.floor(x / cell), cy = Math.floor(y / cell), fx = ease(x / cell - cx), fy = ease(y / cell - cy);
        const top = at(cx, cy) * (1 - fx) + at(cx + 1, cy) * fx, low = at(cx, cy + 1) * (1 - fx) + at(cx + 1, cy + 1) * fx;
        alpha[y * n + x] += (top * (1 - fy) + low * fy) * weight;
      }
    }
  }
  const paint = (r, g, b) => {
    const grid = new PixelGrid(n, n);
    for (let i = 0; i < alpha.length; i++) grid.data[i] = packColor(r, g, b, Math.round(255 * uiClamp((alpha[i] - 0.48) / 0.24, 0, 1)));
    return grid.toCanvas();
  };
  // In steps, for clouds that have to sit among pixel art.
  const stepped = (high, mid, low) => {
    const grid = new PixelGrid(n, n);
    for (let i = 0; i < alpha.length; i++) grid.data[i] = alpha[i] > 0.64 ? high : alpha[i] > 0.58 ? mid : alpha[i] > 0.545 ? low : 0;
    return grid.toCanvas();
  };
  return (cloudCache = {
    light: paint(255, 255, 255), dark: paint(16, 20, 58),
    flat: stepped(packColor(255, 255, 255, 235), packColor(255, 255, 255, 150), packColor(255, 255, 255, 70)),
    gold: stepped(packColor(255, 214, 128, 235), packColor(255, 164, 96, 190), packColor(248, 122, 110, 120)),
  });
}

// Tiles the texture over the view, drifting in world space. c2 may be any
// size: it is taken to cover the whole view.
function drawCloudLayer(c2, image, { sx, sy, vx, vy, alpha, ox = 0 }) {
  if (alpha < 0.01) return;
  const w = CLOUD_SIZE * sx, h = CLOUD_SIZE * sy, now = gameNow() / 1000, k = c2.canvas.width / canvas.width;
  const x0 = -wrapMote(Camera.x - now * vx - ox, w), y0 = -wrapMote(Camera.y - now * vy - ox, h);
  c2.imageSmoothingEnabled = true;
  c2.globalAlpha = alpha;
  for (let y = y0; y < canvas.height; y += h) for (let x = x0; x < canvas.width; x += w) c2.drawImage(image, x * k, y * k, w * k, h * k);
  c2.globalAlpha = 1;
}

// Clouds passing under the sun, for the light map.
function shadeClouds(c2) {
  if (Sky.light && Sky.light.sun) drawCloudLayer(c2, cloudTexture().dark, { sx: 5, sy: 4, vx: 15, vy: 5, alpha: Sky.light.alpha * 0.8 });
}

const MIST = { mire: 0.2, shrine_reach: 0.1, thornwild: 0.05, jungle: 0.09 };
const Mist = { amount: 0 };

// Where it is damp, at first light, and after rain.
function drawMist(c2, state) {
  const loc = currentLocation(state), theme = terrainEnv(state).theme(state.player.tileX, state.player.tileY);
  const phase = Sky.turn % CYCLE_LENGTH, dawn = Math.max(0, 1 - Math.abs((phase > 225 ? phase - CYCLE_LENGTH : phase) + 6) / 34);
  const want = loc.lit ? 0 : loc.dark ? 0.07 : Math.min(0.26, (MIST[theme] || 0) + dawn * 0.14 + Sky.wet * (1 - RainView.amount) * 0.12);
  Mist.amount += uiClamp(want - Mist.amount, -frameDt * 0.06, frameDt * 0.06);
  if (Mist.amount < 0.01) return;
  drawCloudLayer(c2, cloudTexture().light, { sx: 4, sy: 1.6, vx: 11, vy: 0, alpha: Mist.amount });
  drawCloudLayer(c2, cloudTexture().light, { sx: 3, sy: 1.2, vx: -7, vy: 1, alpha: Mist.amount * 0.7, ox: 300 });
  // It is only as bright as the hour.
  c2.globalCompositeOperation = "multiply";
  c2.fillStyle = `rgb(${Mood.rgb.map(Math.round).join()})`;
  c2.fillRect(0, 0, c2.canvas.width, c2.canvas.height);
}

// Slanted beams of low sun.
function drawSunbeams(c2) {
  const amount = Sky.gold * (1 - 0.5 * darknessLevel());
  if (amount < 0.05) return;
  const W = canvas.width, H = canvas.height, now = gameNow(), k = c2.canvas.width / W;
  const beam = cachedFrame("sunbeam", () => {
    const cv = makeCanvas(64, 128), g = cv.getContext("2d"), img = g.createImageData(64, 128);
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 64; x++) {
        const across = Math.sin((Math.PI * (x + 0.5)) / 64) ** 2, along = (1 - y / 128) ** 1.4;
        img.data.set([255, 214, 140, Math.round(255 * across * along)], (y * 64 + x) * 4);
      }
    }
    g.putImageData(img, 0, 0);
    return { cv };
  }).cv;
  c2.globalCompositeOperation = "lighter";
  for (let i = 0; i < 6; i++) {
    const breathe = 0.6 + 0.4 * Math.sin(now / 2700 + i * 2.1);
    const at = wrapMote(i * 190 + Math.sin(now / 9000 + i) * 24 - Camera.x * 0.35, W + 420) - 210;
    c2.globalAlpha = amount * breathe * 0.22;
    c2.setTransform(k, 0, -Sky.side * 0.62 * k, k, (at + Sky.side * 120) * k, 0);
    c2.drawImage(beam, 0, -20, 90 + (i % 3) * 46, H * 1.02);
  }
  c2.setTransform(1, 0, 0, 1, 0, 0);
  c2.globalAlpha = 1;
}

// --- glass and lit windows -------------------------------------------------

let frameWindows = []; // panes in view: { x, y } is the middle of the glass

// By day the panes carry a slow gleam, and the colour of a low sun.
function drawGlass(ctx, panes, night) {
  if (night > 0.3) return;
  const sweep = ((gameNow() / 5200) % 1) * 90 - 30;
  for (const pane of panes) {
    const { w, h } = pane, x = pane.x - w / 2, y = pane.y - h / 2;
    if (Sky.gold > 0.05) {
      ctx.globalAlpha = Sky.gold * 0.72;
      ctx.fillStyle = "#ffb057";
      ctx.fillRect(x, y, w, h);
    }
    ctx.globalAlpha = 0.5 * (1 - RainView.amount * 0.7);
    ctx.fillStyle = "#f6fbff";
    for (let row = 0; row < h; row += ART) {
      const at = Math.round((sweep - row * 0.8) / ART) * ART;
      const from = Math.max(0, at), to = Math.min(w, at + 6);
      if (to > from) ctx.fillRect(x + from, y + row, to - from, ART);
    }
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#3a2620";
    ctx.fillRect(x + w / 2, y, ART, h);
    ctx.fillRect(x, y + Math.floor(h / 4) * ART, w, ART);
  }
  ctx.globalAlpha = 1;
}

// Drawn after the darkness: the pane itself, and the patch it throws on the ground.
function drawWindowGlow(ctx, dark) {
  const glow = uiClamp((dark - 0.25) * 1.6, 0, 1);
  if (glow <= 0) return;
  ctx.fillStyle = "#ffb552";
  for (const w of frameWindows) {
    ctx.globalAlpha = glow * 0.34;
    ctx.fillRect(w.x - w.w / 2, w.y - w.h / 2, w.w, w.h);
    if (!w.ground) continue;
    for (let i = 0; i < 13; i++) {
      const half = 13 + i * 2;
      ctx.globalAlpha = glow * 0.2 * (1 - i / 13);
      ctx.fillRect(w.x - half, w.ground + i * 4, half * 2, 4);
      ctx.globalAlpha *= 0.4;
      ctx.fillRect(w.x - half - 6, w.ground + i * 4, half * 2 + 12, 4);
    }
  }
  ctx.globalAlpha = 1;
}

// --- bloom and colour ------------------------------------------------------

const softCanvases = {};

let bloomAge = 0;

function softCanvas(name, shrink) {
  const w = Math.ceil(canvas.width / shrink), h = Math.ceil(canvas.height / shrink);
  let cv = softCanvases[name];
  if (!cv || cv.width !== w || cv.height !== h) cv = softCanvases[name] = makeCanvas(w, h);
  const c2 = cv.getContext("2d");
  c2.globalAlpha = 1;
  c2.globalCompositeOperation = "source-over";
  c2.imageSmoothingEnabled = true;
  c2.imageSmoothingQuality = "medium";
  return c2;
}

function copyInto(c2, source) {
  c2.globalCompositeOperation = "copy";
  c2.drawImage(source, 0, 0, c2.canvas.width, c2.canvas.height);
}

// Everything soft and bright - bloom, sunbeams, mist - is mixed small and laid
// over the picture once, as light on light.
function drawGlowPass(ctx, state) {
  const near = softCanvas("near", 8), far = softCanvas("far", 20);
  // A blur one frame old looks the same, and reading the picture back is the
  // dearest step, so it is done every other frame.
  if (bloomAge++ % 2 === 0) {
    const sharp = softCanvas("sharp", 4);
    copyInto(sharp, canvas);
    // Squaring the picture twice leaves only what was bright; shrinking and
    // stretching it is the blur.
    sharp.globalCompositeOperation = "multiply";
    sharp.drawImage(sharp.canvas, 0, 0);
    sharp.drawImage(sharp.canvas, 0, 0);
    copyInto(near, sharp.canvas);
    copyInto(far, near.canvas);
  }

  const sum = softCanvas("sum", 4);
  sum.fillStyle = "#000";
  sum.fillRect(0, 0, sum.canvas.width, sum.canvas.height);
  drawMist(sum, state);
  sum.globalCompositeOperation = "lighter";
  sum.globalAlpha = 0.2 + 0.28 * darknessLevel() + 0.1 * Sky.gold;
  for (const { canvas: cv } of [near, far]) sum.drawImage(cv, 0, 0, sum.canvas.width, sum.canvas.height);
  drawSunbeams(sum);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.globalCompositeOperation = "screen";
  ctx.drawImage(sum.canvas, 0, 0, canvas.width, canvas.height);
  ctx.restore();
}

// Each place has its own cast, laid on as soft light: it deepens the darks
// and warms or cools the rest. [r, g, b, strength]
const GRADES = {
  glade: [255, 214, 130, 0.2], mire: [96, 176, 150, 0.26], thornwild: [255, 156, 84, 0.24], shrine_reach: [196, 168, 214, 0.2],
  town: [255, 210, 150, 0.2], meadow: [255, 228, 158, 0.18], jungle: [120, 214, 120, 0.24],
  crypt: [120, 104, 255, 0.28], lit: [255, 190, 110, 0.18],
};
const GOLD_GRADE = [255, 138, 50, 0.38], DUSK_GRADE = [150, 84, 214, 0.32], RAIN_GRADE = [92, 124, 168, 0.3];
const Grade = { now: null, location: null };

function drawGrade(ctx, state) {
  const loc = currentLocation(state);
  let want = GRADES[loc.lit ? "lit" : loc.dark ? "crypt" : terrainEnv(state).theme(state.player.tileX, state.player.tileY)] || GRADES.glade;
  const dark = darknessLevel(), dusk = loc.lit || loc.dark ? 0 : Math.max(0, 1 - Math.abs(dark - 0.45) / 0.4);
  want = mixTriplet(mixTriplet(mixTriplet(want, GOLD_GRADE, Sky.gold), DUSK_GRADE, dusk), RAIN_GRADE, loc.lit || loc.dark ? 0 : RainView.amount);
  Grade.now = !Grade.now || Grade.location !== state.location ? want : mixTriplet(Grade.now, want, 0.03);
  Grade.location = state.location;
  const [r, g, b, a] = Grade.now;
  ctx.save();
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a.toFixed(3)})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

// Over the lit world, under names, numbers and the HUD.
function finishPicture(ctx, state) {
  if (!fullVisuals()) return;
  drawGrade(ctx, state);
  drawGlowPass(ctx, state);
}

// --- small life ------------------------------------------------------------

const LEAF_FALL_MS = 7200;

// A leaf now and then from the trees in view. Where it is depends only on the
// clock and the tree, so there is nothing to keep track of.
function drawFallingLeaf(ctx, prop) {
  const turn = gameNow() / LEAF_FALL_MS + pixelHash(prop.x, prop.y, 95), n = Math.floor(turn), t = turn - n;
  if (pixelHash(prop.x + n, prop.y, 96) > 0.3) return;
  const down = Math.min(1, t / 0.72), from = pixelHash(prop.x, prop.y + n, 97);
  const x = prop.x + (from - 0.5) * 50 + down * 26 + Math.sin(down * 11 + from * 6) * 9 * (1 - down * 0.6), y = prop.y - 78 + down * (84 + from * 14);
  ctx.globalAlpha = t > 0.86 ? (1 - t) / 0.14 : 1;
  ctx.fillStyle = cssOf(prop.leaf[2 + Math.floor(from * 3)] || prop.leaf[2]);
  const flat = down === 1 || Math.sin(down * 26 + from * 9) > 0;
  ctx.fillRect(Math.round(x / ART) * ART, Math.round(y / ART) * ART, flat ? 6 : 2, flat ? 2 : 4);
  ctx.globalAlpha = 1;
}

const BUTTERFLY_COLORS = ["#f7e08a", "#f2f0e2", "#8fc7f0", "#f0a45e"];

function drawButterfly(ctx, prop, amount) {
  const seed = pixelHash(prop.x, prop.y, 98);
  if (seed > 0.35 || amount < 0.05) return;
  const t = gameNow() / 1000 + seed * 90;
  const x = Math.round((prop.x + Math.sin(t * 0.9) * 26 + Math.sin(t * 2.3) * 9) / ART) * ART, y = Math.round((prop.y - 26 + Math.cos(t * 1.2) * 13 + Math.sin(t * 4.1) * 4) / ART) * ART;
  const open = Math.sin(t * 17) > -0.2 ? 4 : 2;
  ctx.globalAlpha = amount;
  ctx.fillStyle = BUTTERFLY_COLORS[Math.floor(seed * 11.4)];
  ctx.fillRect(x - open, y - 2, open, 4);
  ctx.fillRect(x + 2, y - 2, open, 4);
  ctx.fillStyle = "#2a1f2c";
  ctx.fillRect(x, y - 2, 2, 6);
  ctx.globalAlpha = 1;
}

const FLOCK_EVERY_MS = 34000, FLOCK_CROSS_MS = 9500, FLOCK_HEIGHT = 150;

// Birds passing over, each a stamp of the same few pixels, with their shadows
// running along the ground beneath.
function drawFlock(ctx, state) {
  if (!Sky.light || !Sky.light.sun || RainView.amount > 0.3) return;
  const turn = gameNow() / FLOCK_EVERY_MS + 0.6, n = Math.floor(turn), t = ((turn - n) * FLOCK_EVERY_MS) / FLOCK_CROSS_MS;
  if (t > 1) return;
  const east = pixelHash(n, 1, 99) < 0.5, dir = east ? 1 : -1, count = 9 + Math.floor(pixelHash(n, 2, 99) * 16);
  const lane = Camera.y + canvas.height * (0.3 + pixelHash(n, 3, 99) * 0.5), span = canvas.width + 520;
  const lead = Camera.x + (east ? -60 + t * span : canvas.width + 60 - t * span);
  const bird = (flap, shade) => cachedFrame(`bird:${flap}:${shade}`, () => {
    const g = new PixelGrid(9, 5), c = shade ? col("#0c0c26") : col("#2c2f45"), l = shade ? c : col("#e9ecf4");
    g.stamp(0, 0, flap === 0 ? ["w.....w..", ".ww.ww...", "..www....", "...l.....", "........."] : flap === 1 ? [".........", ".........", "wwwwwww..", "...l.....", "........."] : [".........", ".........", "..www....", ".ww.ww...", "w..l..w.."], { w: c, l });
    return bakeFrame(g, 3, 2);
  });
  for (let i = 0; i < count; i++) {
    // A loose V behind the first bird.
    const back = Math.ceil(i / 2), arm = i % 2 ? 1 : -1;
    const x = lead - dir * (back * 19 + pixelHash(i, n, 100) * 9), y = lane + arm * back * 12 + Math.sin(gameNow() / 700 + i) * 4 + pixelHash(i, n, 101) * 7;
    const flap = Math.floor(gameNow() / 110 + i * 1.7) % 4;
    ctx.globalAlpha = Sky.light.alpha * 0.8;
    drawFrame(ctx, bird([0, 1, 2, 1][flap], true), Math.round(x + Sky.light.kx * 70), Math.round(y));
    ctx.globalAlpha = 1;
    drawFrame(ctx, bird([0, 1, 2, 1][flap], false), Math.round(x), Math.round(y - FLOCK_HEIGHT));
  }
}

function drawSmallLife(ctx, state, props) {
  const { leaves, flowers } = props;
  for (const prop of leaves) drawFallingLeaf(ctx, prop);
  const awake = (1 - RainView.amount) * uiClamp(1 - darknessLevel() * 3, 0, 1);
  if (Sky.light) for (const prop of flowers) drawButterfly(ctx, prop, awake);
  drawFlock(ctx, state);
}
