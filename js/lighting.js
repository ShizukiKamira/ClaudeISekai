// ---------------------------------------------------------------------------
// Light and mood. Sources are gathered while the world is drawn, added up on a
// small off-screen map over the hour's ambient colour, and multiplied onto the
// frame. Names, prompts and numbers go on afterwards so night never hides them.
// ---------------------------------------------------------------------------

const LIGHT_SCALE = 4; // screen px per light-map px
let frameLights = [];
let overheadDraws = [];
let gatheringOverheads = false;

// Lights the world around (x, y) for this frame. Call it from anything drawn
// inside renderMap: a world layer, a tile, a projectile.
// foot is where its lamp stands on the ground, for the shadows around it.
function addLight(x, y, radius, color, power = 1, flicker = false, foot = y + 16) {
  if (flicker) radius *= 0.96 + 0.05 * Math.sin(gameNow() / 90 + x) + 0.03 * Math.sin(gameNow() / 37 + y);
  frameLights.push({ x, y, radius, color, power, foot, cool: parseInt(color.slice(5, 7), 16) > parseInt(color.slice(1, 3), 16) });
}

// Runs draw(ctx) in world space after the darkness has been laid down. Outside
// of renderMap there is no later pass to wait for, so it runs at once.
function drawOverhead(ctx, draw) {
  if (gatheringOverheads) overheadDraws.push(draw);
  else draw(ctx);
}

function beginLighting() {
  frameLights = [];
  overheadDraws = [];
  gatheringOverheads = true;
}

// --- the hour's colour -----------------------------------------------------

const AMBIENT_NIGHT = [56, 64, 118], AMBIENT_CRYPT = [38, 36, 62];
// [daylight factor, colour] from light to dark, for each side of the night.
const AMBIENT_DUSK = [[1, [255, 232, 200]], [0.7, [240, 184, 172]], [0.4, [160, 120, 170]], [0.15, [88, 86, 148]], [0, AMBIENT_NIGHT]];
const AMBIENT_DAWN = [[1, [255, 255, 255]], [0.8, [255, 226, 196]], [0.5, [206, 160, 170]], [0.2, [98, 98, 154]], [0, AMBIENT_NIGHT]];
const GOLDEN_HOUR = 45; // last ticks of daylight, warming toward dusk

function mixTriplet(a, b, t) {
  return a.map((v, i) => v + (b[i] - v) * t);
}

function ambientFor(state) {
  const loc = currentLocation(state);
  if (loc.lit) return [255, 255, 255];
  if (loc.dark) return AMBIENT_CRYPT;
  const phase = state.turnCount % CYCLE_LENGTH;
  if (phase < DAY_LENGTH) return weatherTint(mixTriplet([255, 255, 255], AMBIENT_DUSK[0][1], Math.max(0, 1 - (DAY_LENGTH - phase) / GOLDEN_HOUR)));
  const d = getDaylightFactor(state.turnCount);
  const keys = phase - DAY_LENGTH < NIGHT_LENGTH / 2 ? AMBIENT_DUSK : AMBIENT_DAWN;
  const i = keys.findIndex((k, n) => n > 0 && d >= k[0]);
  return weatherTint(mixTriplet(keys[i][1], keys[i - 1][1], (d - keys[i][0]) / (keys[i - 1][0] - keys[i][0])));
}

const Mood = { rgb: [255, 255, 255], turn: -1, location: null };

// turnCount moves in steps, so the colour glides after it - unless time or
// place has jumped (sleeping, a door, a loaded save).
function updateMood(state) {
  const target = ambientFor(state);
  const jumped = Mood.location !== state.location || Math.abs(state.turnCount - Mood.turn) > 4;
  Mood.rgb = jumped ? target : mixTriplet(Mood.rgb, target, 0.05);
  Mood.turn = state.turnCount;
  Mood.location = state.location;
}

// 0 in full daylight, 1 in the dead of night.
function darknessLevel() {
  return Math.max(0, Math.min(1, (255 - (Mood.rgb[0] + Mood.rgb[1] + Mood.rgb[2]) / 3) / 170));
}

// --- light map -------------------------------------------------------------

const LIGHT_SPRITE = 96;
const LIGHT_SPRITES = new Map();

function lightSprite(color) {
  let cv = LIGHT_SPRITES.get(color);
  if (cv) return cv;
  cv = makeCanvas(LIGHT_SPRITE, LIGHT_SPRITE);
  const c2 = cv.getContext("2d"), r = LIGHT_SPRITE / 2;
  const [red, green, blue] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const grad = c2.createRadialGradient(r, r, 0, r, r, r);
  for (const [at, a] of [[0, 1], [0.25, 0.86], [0.5, 0.5], [0.75, 0.16], [1, 0]]) grad.addColorStop(at, `rgba(${red},${green},${blue},${a})`);
  c2.fillStyle = grad;
  c2.fillRect(0, 0, LIGHT_SPRITE, LIGHT_SPRITE);
  LIGHT_SPRITES.set(color, cv);
  return cv;
}

let lightMap = null;
const VIGNETTE_EDGE = 0.2;

function vignetteCanvas(w, h, edge, rgb) {
  return cachedFrame(`vignette:${w}:${h}:${edge}:${rgb}`, () => {
    const cv = makeCanvas(w, h), c2 = cv.getContext("2d");
    c2.scale(1, h / w);
    const grad = c2.createRadialGradient(w / 2, w / 2, w * 0.36, w / 2, w / 2, w * 0.74);
    grad.addColorStop(0, `rgba(${rgb},0)`);
    grad.addColorStop(1, `rgba(${rgb},${edge})`);
    c2.fillStyle = grad;
    c2.fillRect(0, 0, w, w);
    return { cv };
  }).cv;
}

function composeLight(rgb) {
  const w = Math.ceil(canvas.width / LIGHT_SCALE), h = Math.ceil(canvas.height / LIGHT_SCALE);
  if (!lightMap || lightMap.width !== w || lightMap.height !== h) lightMap = makeCanvas(w, h);
  const c2 = lightMap.getContext("2d");
  c2.globalCompositeOperation = "source-over";
  c2.globalAlpha = 1;
  c2.fillStyle = `rgb(${rgb.map(Math.round).join()})`;
  c2.fillRect(0, 0, w, h);
  if (fullVisuals()) shadeClouds(c2);
  // Brightest wins, per channel: added up, a warm lamp over a red dusk would
  // clip to white and turn the grass around it lime.
  c2.globalCompositeOperation = "lighten";
  for (const l of frameLights) {
    const r = l.radius / LIGHT_SCALE, x = (l.x - Camera.x) / LIGHT_SCALE, y = (l.y - Camera.y) / LIGHT_SCALE;
    if (x + r < 0 || y + r < 0 || x - r > w || y - r > h) continue;
    c2.globalAlpha = Math.max(0, Math.min(1, l.power));
    c2.drawImage(lightSprite(l.color), x - r, y - r, r * 2, r * 2);
  }
  c2.globalCompositeOperation = "source-over";
  c2.globalAlpha = 1;
  c2.drawImage(vignetteCanvas(w, h, VIGNETTE_EDGE, "6,6,20"), 0, 0, w, h);
  return lightMap;
}

// Called by main.js straight after renderMap, in screen space.
function renderNightOverlay(state) {
  const loc = currentLocation(state), W = canvas.width, H = canvas.height;
  gatheringOverheads = false;
  updateMood(state);
  const dark = darknessLevel();
  ctx.save();
  if (dark > 0.01 || (fullVisuals() && !loc.lit)) {
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(composeLight(Mood.rgb), 0, 0, W, H);
    // A little bloom at the heart of each source.
    ctx.globalCompositeOperation = "lighter";
    for (const l of frameLights) {
      if (l.radius > 230 || dark < 0.05) continue;
      const r = l.radius * 0.34, x = l.x - Camera.x, y = l.y - Camera.y;
      if (x + r < 0 || y + r < 0 || x - r > W || y - r > H) continue;
      ctx.globalAlpha = 0.26 * dark * Math.min(1, l.power);
      ctx.drawImage(lightSprite(l.color), x - r, y - r, r * 2, r * 2);
    }
    ctx.translate(-Camera.x, -Camera.y);
    drawWindowGlow(ctx, loc.dark ? 0 : dark);
    drawMirrorShine(ctx);
    ctx.translate(Camera.x, Camera.y);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  } else ctx.drawImage(vignetteCanvas(W, H, VIGNETTE_EDGE, "6,6,20"), 0, 0, W, H);

  ctx.imageSmoothingEnabled = false;
  ctx.translate(-Camera.x, -Camera.y);
  if (dark > 0.2 && !loc.dark && !loc.lit && !isRaining(state)) drawFireflies(ctx, state, Math.min(1, (dark - 0.2) * 1.6));
  drawFx(ctx, "glow");
  renderParticles(ctx, state, true);
  ctx.translate(Camera.x, Camera.y);
  finishPicture(ctx, state);
  ctx.translate(-Camera.x, -Camera.y);
  for (const draw of overheadDraws) draw(ctx);
  drawFloaters(ctx);
  ctx.restore();
  overheadDraws = [];
  drawLightning(ctx);

  const sinceHurt = gameNow() - playerHurtAt;
  if (sinceHurt >= 0 && sinceHurt < 380) {
    ctx.save();
    ctx.globalAlpha = 1 - sinceHurt / 380;
    ctx.drawImage(vignetteCanvas(W, H, 0.55, "190,20,30"), 0, 0, W, H);
    ctx.restore();
  }
}
