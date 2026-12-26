// ---------------------------------------------------------------------------
// Camera follow, screen shake, hit-stop, particles, floating numbers and the
// short one-off effects that sell a hit. Lighting lives in lighting.js.
// ---------------------------------------------------------------------------

// x/y is the final on-screen position, shake included, always whole pixels so
// the ground chunks meet without seams. baseX/baseY is the same without shake.
const Camera = { x: 0, y: 0, baseX: 0, baseY: 0 };
let cameraTrueX = 0, cameraTrueY = 0; // the smoothed position, before rounding
let cameraInitialized = false;

// The hotbar covers the bottom of the screen, so the view scrolls this far
// past the map's last row to lift whoever stands there clear of it.
const CAMERA_BOTTOM_SLACK = 110;

function mapScrollsY(map) {
  return map.length * TILE_SIZE > canvas.height;
}

// Scroll range along one axis. A map smaller than the viewport (e.g. the home
// interior) is centered rather than pinned to the top-left corner.
function cameraRange(mapPx, viewPx, slack) {
  if (mapPx <= viewPx) {
    const at = Math.round(-(viewPx - mapPx) / 2);
    return [at, at];
  }
  return [0, mapPx - viewPx + slack];
}

function clampTo([lo, hi], v) {
  return Math.max(lo, Math.min(hi, v));
}

function updateCamera(state) {
  const p = state.player;
  const rangeX = cameraRange(state.map[0].length * TILE_SIZE, canvas.width, 0);
  const rangeY = cameraRange(state.map.length * TILE_SIZE, canvas.height, CAMERA_BOTTOM_SLACK);
  const targetX = clampTo(rangeX, p.pixelX + TILE_SIZE / 2 - canvas.width / 2);
  const targetY = clampTo(rangeY, p.pixelY + TILE_SIZE / 2 - canvas.height / 2);

  if (!cameraInitialized) {
    cameraTrueX = targetX;
    cameraTrueY = targetY;
    cameraInitialized = true;
  } else {
    // Eases toward the clamped target instead of snapping to it every
    // frame, so panning (and especially the camera "catching up" after a
    // dash) reads as a smooth follow rather than a rigid lock.
    const t = Math.min(1, frameDt * CAMERA_LERP_SPEED);
    cameraTrueX += (targetX - cameraTrueX) * t;
    cameraTrueY += (targetY - cameraTrueY) * t;
  }

  Camera.baseX = Math.round(cameraTrueX);
  Camera.baseY = Math.round(cameraTrueY);
  const shake = getShakeOffset(state);
  // Clamped again so shaking at the map's edge never uncovers what isn't there.
  Camera.x = Math.round(rangeX[0] === rangeX[1] ? Camera.baseX + shake.x : clampTo(rangeX, cameraTrueX + shake.x));
  Camera.y = Math.round(rangeY[0] === rangeY[1] ? Camera.baseY + shake.y : clampTo(rangeY, cameraTrueY + shake.y));
}

// Rounds a world position the way the camera rounded itself. Two values that
// move together but round apart make a sprite tremble against the screen.
function snapToCamera(x, y) {
  return [Camera.baseX + Math.round(x - cameraTrueX), Camera.baseY + Math.round(y - cameraTrueY)];
}

function triggerHitStop(state, ms) {
  state.hitStopUntil = Math.max(state.hitStopUntil, performance.now() + ms);
}

// Camera-jitter "juice" for a landed hit - takes the stronger of an
// overlapping trigger rather than letting a weak one cut a strong one short.
function triggerShake(state, durationMs, magnitude) {
  const now = performance.now();
  if (now >= state.shakeUntil || magnitude >= state.shakeMag) {
    state.shakeMag = magnitude;
    state.shakeDurationMs = durationMs;
    state.shakeStartedAt = now;
    state.shakeUntil = now + durationMs;
  }
}

function getShakeOffset(state) {
  const now = performance.now();
  if (now >= state.shakeUntil || !GameSettings.shake) return { x: 0, y: 0 };
  const t = 1 - (now - state.shakeStartedAt) / state.shakeDurationMs; // 1 -> 0
  const mag = state.shakeMag * Math.max(0, t);
  return { x: (Math.random() * 2 - 1) * mag, y: (Math.random() * 2 - 1) * mag };
}

// ---------------------------------------------------------------------------
// Particles: small physics-driven bursts for hit feedback, death, and
// footstep dust. A flat list on state, integrated once a frame and drawn in
// world space. { x, y, vx, vy, size, color, life, maxLife, gravity } plus
// glow (drawn over the darkness instead of under it) and plus (a + shape).
// ---------------------------------------------------------------------------

function sprayParticles(state, x, y, { count, color, speed, spread = 0, size = 3, life = 0.35, gravity = 260, ...extra }) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = speed * (0.45 + Math.random() * 0.9);
    state.particles.push({
      x: x + (Math.random() * 2 - 1) * spread,
      y: y + (Math.random() * 2 - 1) * spread,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v,
      size: size * (0.7 + Math.random() * 0.8),
      color: Array.isArray(color) ? color[Math.floor(Math.random() * color.length)] : color,
      life: 0,
      maxLife: life * (0.7 + Math.random() * 0.7),
      gravity,
      ...extra,
    });
  }
}

function spawnHitParticles(state, x, y, color) {
  sprayParticles(state, x, y, { count: 5, color, speed: 110, life: 0.3 });
  sprayParticles(state, x, y, { count: 3, color: "#fff3d0", speed: 170, size: 2, life: 0.18, gravity: 60, glow: true });
}

function spawnDeathParticles(state, x, y, color) {
  sprayParticles(state, x, y, { count: 12, color, speed: 130, size: 4, life: 0.5, gravity: 320, spread: 8 });
  sprayParticles(state, x, y, { count: 8, color: ["#fff3d0", "#cfc6e8"], speed: 40, size: 3, life: 0.8, gravity: -70, spread: 12, glow: true });
}

const FOOTSTEP_COLORS = {
  grass: "rgba(150,196,110,0.55)",
  path: "rgba(214,190,146,0.6)",
  sand: "rgba(244,228,182,0.7)",
  mud: "rgba(84,72,56,0.7)",
  pale: "rgba(204,210,212,0.55)",
  crypt: "rgba(120,116,140,0.5)",
  wood: "rgba(214,190,146,0.3)",
};

// Called from tryMovePlayer while the player is moving - throttled to a
// puff every ~180ms rather than every frame, alternating slightly behind
// the player's feet.
function updateFootstepDust(state, player, dt) {
  player.footstepAccumMs += dt * 1000;
  if (player.footstepAccumMs < 180) return;
  player.footstepAccumMs = 0;
  const ground = GROUND_NAMES[terrainEnv(state).ground(player.tileX, player.tileY)];
  state.particles.push({
    x: player.pixelX + TILE_SIZE / 2 + (Math.random() * 10 - 5),
    y: player.pixelY + FEET_DY - 2,
    vx: (Math.random() * 2 - 1) * 14,
    vy: -8 - Math.random() * 8,
    size: 3 + Math.random() * 2,
    color: FOOTSTEP_COLORS[ground] || FOOTSTEP_COLORS.path,
    life: 0,
    maxLife: 0.35,
    gravity: 30,
  });
}

function updateParticles(state, dt) {
  if (state.particles.length === 0) return;
  state.particles = state.particles.filter((pt) => {
    pt.life += dt;
    if (pt.life >= pt.maxLife) return false;
    pt.vy += (pt.gravity || 0) * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= Math.max(0, 1 - dt * 4); // drag
    return true;
  });
}

// Called from within renderMap's translate(-Camera.x, -Camera.y) block, so
// particle x/y are plain world-space coordinates like everything else there.
function renderParticles(ctx, state, glow = false) {
  for (const pt of state.particles) {
    if (!!pt.glow !== glow) continue;
    const t = pt.life / pt.maxLife;
    const size = Math.max(ART, Math.round((pt.size * (1 - t * 0.6)) / ART) * ART);
    const x = Math.round(pt.x / ART) * ART, y = Math.round(pt.y / ART) * ART;
    ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4;
    ctx.fillStyle = pt.color;
    if (pt.plus) {
      ctx.fillRect(x - 1, y - 3, 2, 6);
      ctx.fillRect(x - 3, y - 1, 6, 2);
    } else ctx.fillRect(x - size / 2, y - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// One-off effects. playFx(ms, draw, opts) calls draw(ctx, t) each frame in
// world space with t running 0 -> 1. opts.layer: "ground" (under everyone),
// "world" (over them, still darkened by night) or "glow" (over the darkness).
// ---------------------------------------------------------------------------

let liveFx = [];

function playFx(ms, draw, { layer = "world" } = {}) {
  liveFx.push({ bornAt: gameNow(), ms, draw, layer });
  if (liveFx.length > 80) liveFx.shift();
}

function drawFx(ctx, layer) {
  const now = gameNow();
  if (layer === "ground") liveFx = liveFx.filter((fx) => now - fx.bornAt < fx.ms);
  for (const fx of liveFx) {
    if (fx.layer !== layer) continue;
    ctx.save();
    fx.draw(ctx, Math.max(0, Math.min(1, (now - fx.bornAt) / fx.ms)));
    ctx.restore();
  }
}

// --- floating numbers ------------------------------------------------------

let floaters = [];
const FLOATER_RISE = 26;

const FLOATER_COLORS = {
  hit: ["#ffffff", "#ffe2a0"],
  crit: ["#fff07a", "#ff8a2a"],
  hurt: ["#ffb8a8", "#f0424a"],
  heal: ["#dcffc4", "#5fd06a"],
  mana: ["#d4f1ff", "#5aa8f0"],
};

function floaterImage(text, colors, big) {
  if (!isPixelNumber(text)) return labelSprite(text, colors[1], `bold ${big ? 16 : 13}px 'Segoe UI', sans-serif`);
  return cachedFrame(`num:${text}:${colors.join()}:${big}`, () => {
    const g = paintPixelNumber(text, col(colors[0]), col(colors[1]));
    const cv = upscaleCanvas(g.toCanvas(), big ? 3 : 2);
    return { cv, w: cv.width, h: cv.height };
  });
}

// Text that pops out of (x, y), arcs up to a free spot and fades there. Spots
// are reserved, so numbers landing together stack instead of overprinting.
function spawnFloater(x, y, text, { colors = FLOATER_COLORS.hit, big = false, ms = 850 } = {}) {
  const now = gameNow();
  const { cv, w, h } = floaterImage(text, colors, big);
  floaters = floaters.filter((f) => now - f.bornAt < f.ms && now >= f.bornAt);
  let spot = null;
  for (let row = 0; row < 7 && !spot; row++) {
    for (const side of [0, 1, -1]) {
      const at = { x: Math.round(x + side * (w + 4) - w / 2), y: Math.round(y - FLOATER_RISE - row * 13 - h) };
      if (!floaters.some((f) => at.x < f.at.x + f.w && f.at.x < at.x + w && at.y < f.at.y + f.h - 2 && f.at.y < at.y + h - 2)) {
        spot = at;
        break;
      }
    }
  }
  // Everything nearby is taken: replace the oldest rather than overlap it.
  if (!spot) spot = floaters.shift().at;
  floaters.push({ text, x, y, at: spot, w, h, cv, big, bornAt: now, ms });
}

function drawFloaters(ctx) {
  const now = gameNow();
  for (const f of floaters) {
    const age = now - f.bornAt;
    if (age >= f.ms || age < 0) continue;
    const rise = easeOutCubic(Math.min(1, age / 260));
    const pop = age < 70 ? 0.5 + (age / 70) * (f.big ? 1.1 : 0.8) : age < 170 ? 1 + (1 - (age - 70) / 100) * (f.big ? 0.6 : 0.3) : 1;
    const cx = f.x + (f.at.x + f.w / 2 - f.x) * rise, cy = f.y + (f.at.y + f.h / 2 - f.y) * rise;
    ctx.globalAlpha = Math.min(1, (f.ms - age) / 220);
    if (pop === 1) ctx.drawImage(f.cv, Math.round(cx - f.w / 2), Math.round(cy - f.h / 2), f.w, f.h);
    else ctx.drawImage(f.cv, cx - (f.w * pop) / 2, cy - (f.h * pop) / 2, f.w * pop, f.h * pop);
  }
  ctx.globalAlpha = 1;
}

// The general form other modules call: any text, any colour.
function combatText(x, y, text, { color = "#f2f2ec", size = 13, ms = 850 } = {}) {
  const light = mixColor(rampFrom(color, 5)[4], WHITE, 0.4);
  const top = `#${((1 << 24) | ((light & 255) << 16) | (light & 0xff00) | ((light >> 16) & 255)).toString(16).slice(1)}`;
  spawnFloater(x, y, String(text), { colors: [top, color], big: size >= 17, ms });
}

// Combat code may print its own number for a blow before announcing it; the
// event handlers below then stay quiet.
function numberAlreadyShown(x, y, dmg) {
  return floaters.some((f) => f.bornAt === gameNow() && Math.hypot(f.x - x, f.y - y) < 70 && String(f.text).replace(/\D/g, "") === String(dmg));
}

// hpFloatText, mpFloatText and floatText are set all over the codebase as
// { text, until }; each new one becomes a floater the first time it is drawn.
const seenFloatTexts = new WeakSet();

function claimFloatText(note) {
  if (!note || seenFloatTexts.has(note)) return false;
  seenFloatTexts.add(note);
  return gameNow() < note.until;
}

function collectFloatTexts(state) {
  const p = state.player;
  const x = p.pixelX + TILE_SIZE / 2, y = p.pixelY - 6;
  if (claimFloatText(p.hpFloatText)) {
    const { text } = p.hpFloatText, healed = text[0] === "+";
    spawnFloater(x, y, text, { colors: healed ? FLOATER_COLORS.heal : ["#ffffff", "#d8f0e4"] });
    if (healed && parseInt(text, 10) >= p.maxHp * 0.08) healSparkles(state, "#8ff0a0");
  }
  if (claimFloatText(p.mpFloatText)) {
    spawnFloater(x, y, p.mpFloatText.text, { colors: FLOATER_COLORS.mana });
    if (parseInt(p.mpFloatText.text, 10) >= p.maxMp * 0.12) healSparkles(state, "#8fd0ff");
  }
  // A monster's numbers come from the monsterHit event; this is for words.
  for (const m of state.monsters) {
    if (claimFloatText(m.floatText) && !/\d/.test(m.floatText.text)) spawnFloater(m.pixelX + TILE_SIZE / 2, m.pixelY, m.floatText.text, { colors: ["#ffffff", "#a8dcff"] });
  }
  for (const a of state.animals) {
    if (claimFloatText(a.floatText)) spawnFloater(a.pixelX + TILE_SIZE / 2, a.pixelY + 10, a.floatText.text.replace("-", ""));
  }
}

// --- bursts ----------------------------------------------------------------

// Four-point flash where a blow lands; a critical adds diagonals.
function hitSparkFrame(n, crit, color) {
  return cachedFrame(`spark:${n}:${crit}:${color}`, () => {
    const g = new PixelGrid(44, 44), warm = col(color);
    const r0 = [0, 4, 9, 14][n], r1 = [9, 14, 17, 18][n] * (crit ? 1.15 : 0.85);
    const arms = crit ? 8 : 4;
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * Math.PI * 2 + (crit ? 0 : 0.5), len = i % 2 && crit ? 0.7 : 1;
      const c = Math.cos(a), s = Math.sin(a), mid = r0 + (r1 - r0) * 0.7;
      g.line(22 + c * r0, 22 + s * r0, 22 + c * r1 * len, 22 + s * r1 * len, warm, n < 2 ? 3 : 2);
      if (n < 3) g.line(22 + c * r0, 22 + s * r0, 22 + c * mid * len, 22 + s * mid * len, WHITE);
    }
    if (n < 2) g.ball(22, 22, 5 - n, 5 - n, [warm, WHITE, WHITE]);
    return bakeFrame(g, 22, 22);
  });
}

function hitSpark(x, y, crit, color) {
  playFx(crit ? 170 : 120, (ctx, t) => drawFrame(ctx, hitSparkFrame(Math.min(3, Math.floor(t * 4)), crit, color), Math.round(x), Math.round(y)), { layer: "glow" });
}

// A flat ellipse outline made of square blocks.
function pixelRing(ctx, cx, cy, rx, ry, color, block = PX_UNIT) {
  const steps = Math.max(8, Math.round((rx * 6) / block));
  ctx.fillStyle = color;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    ctx.fillRect(Math.round((cx + Math.cos(a) * rx - block / 2) / ART) * ART, Math.round((cy + Math.sin(a) * ry - block / 2) / ART) * ART, block, block);
  }
}

function healSparkles(state, color) {
  const p = state.player;
  sprayParticles(state, p.pixelX + TILE_SIZE / 2, p.pixelY + 16, { count: 10, color: [color, "#ffffff"], speed: 16, spread: 15, life: 0.8, gravity: -90, plus: true, glow: true });
  playFx(420, (ctx, t) => {
    ctx.globalAlpha = 0.7 * (1 - t);
    pixelRing(ctx, p.pixelX + TILE_SIZE / 2, p.pixelY + FEET_DY - t * 34, 18, 7, color);
  }, { layer: "glow" });
}

function levelUpBurst(state) {
  const p = state.player;
  sprayParticles(state, p.pixelX + TILE_SIZE / 2, p.pixelY + 18, { count: 26, color: ["#fff3b8", "#f6d97a", "#ffb648"], speed: 120, size: 4, life: 0.9, gravity: -40, glow: true });
  const center = () => [Math.round(p.pixelX + TILE_SIZE / 2), Math.round(p.pixelY + FEET_DY)];
  const fade = (t) => (t < 0.45 ? 1 : (1 - t) / 0.55);
  playFx(1200, (ctx, t) => {
    const [x, y] = center();
    addLight(x, y - 30, 260, "#ffe08a", fade(t));
  }, { layer: "ground" });
  playFx(1200, (ctx, t) => {
    const [x, y] = center();
    const rise = easeOutCubic(Math.min(1, t * 3)), step = Math.ceil(18 * rise);
    ctx.fillStyle = "#ffd873";
    ctx.globalCompositeOperation = "lighter";
    for (const [w, alpha] of [[44, 0.16], [28, 0.22], [12, 0.34]]) {
      const width = Math.round((w * (1 - t * 0.6)) / 4) * 4;
      for (let i = 0; i < 9; i++) {
        ctx.globalAlpha = alpha * fade(t) * (1 - i / 9);
        ctx.fillRect(x - width / 2, y - (i + 1) * step, width, step);
      }
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = fade(t);
    const spread = easeOutCubic(t);
    pixelRing(ctx, x, y, 12 + spread * 58, 5 + spread * 24, "#ffe08a");
    pixelRing(ctx, x, y, 8 + spread * 38, 4 + spread * 15, "#ffffff", 2);
  }, { layer: "glow" });
  // Skill code that announces levels itself has already said so.
  if (typeof fxLevelUp !== "function") spawnFloater(p.pixelX + TILE_SIZE / 2, p.pixelY - 12, "LEVEL UP!", { colors: ["#ffffff", "#ffd24a"], big: true, ms: 1700 });
}

const DISSOLVE_STEPS = 7;

// The sprite eaten away by noise, with a hot rim along the bite.
function dissolveFrame(frame, key, n) {
  return cachedFrame(`dissolve:${key}:${n}`, () => {
    const g = new PixelGrid(frame.w, frame.h), t = (n + 1) / DISSOLVE_STEPS;
    for (let y = 0; y < g.h; y++) {
      for (let x = 0; x < g.w; x++) {
        const c = frame.grid.get(x, y);
        if (!c) continue;
        const v = noise2(x / 2.6 + 7, y / 2.6) * 0.75 + (y / g.h) * 0.35 - t * 1.05;
        if (v >= 0) g.px(x, y, v < 0.045 ? WHITE : v < 0.09 ? col("#ffb04a") : mixColor(c, INK, t * 0.35));
      }
    }
    return bakeFrame(g, frame.ax, frame.ay);
  });
}

function monsterDissolve(monster) {
  const pose = monsterFrame(monster);
  if (!pose) return;
  const x = Math.round(monster.pixelX + TILE_SIZE / 2), y = Math.round(monster.pixelY + FEET_DY - pose.lift);
  playFx(rankOf(monster) === "boss" ? 1300 : 520, (ctx, t) => {
    const n = Math.min(DISSOLVE_STEPS - 1, Math.floor(t * DISSOLVE_STEPS));
    drawFrame(ctx, dissolveFrame(pose.frame, pose.key, n), x, y - Math.round(t * 10), { scale: pose.scale });
  });
}

// --- chopping and mining ---------------------------------------------------

const RESOURCE_SHAKE_MS = 240;
let resourceShakes = new Map(); // "x,y" -> { hits, at }

// Sideways offset of a tree or boulder that has just taken a hit.
function resourceShake(tileX, tileY) {
  const s = resourceShakes.get(`${tileX},${tileY}`);
  if (!s) return 0;
  const t = (gameNow() - s.at) / RESOURCE_SHAKE_MS;
  return t < 0 || t >= 1 ? 0 : Math.round(Math.sin(t * Math.PI * 5) * (1 - t) * 4);
}

function watchResourceHits(state) {
  for (const key in state.resourceHits) {
    const hits = state.resourceHits[key], known = resourceShakes.get(key);
    if (known && known.hits === hits) continue;
    // A half-chopped tree seen for the first time after loading is not a hit.
    const fresh = known || gameNow() - state.player.lastToolSwingAt < 100;
    resourceShakes.set(key, { hits, at: fresh ? gameNow() : -1e9 });
    if (fresh) resourceChips(state, ...key.split(",").map(Number), 5);
  }
}

function cssOf(c) {
  return `rgb(${c & 255},${(c >> 8) & 255},${(c >> 16) & 255})`;
}

function resourceChips(state, tileX, tileY, count) {
  const prop = terrainEnv(state).prop(tileX, tileY);
  const x = tileX * TILE_SIZE + TILE_SIZE / 2, y = tileY * TILE_SIZE + 24;
  if (prop && prop.kind === "tree") {
    sprayParticles(state, x, y, { count, color: ["#b48a5c", "#8d6643", "#e6c79a"], speed: 110, size: 4, life: 0.4 });
    if (prop.leaf) sprayParticles(state, x, y - 56, { count: count + 2, color: prop.leaf.slice(1).map(cssOf), speed: 34, spread: 24, size: 4, life: 0.9, gravity: 70 });
  } else sprayParticles(state, x, y, { count: count + 3, color: ["#7d7e88", "#a3a3a8", "#61626e"], speed: 130, size: 4, life: 0.45, gravity: 420 });
}

// Emitted before the tile changes, so the tree's own sprite can still be had.
function fellResource(state, { kind, x, y }) {
  const prop = terrainEnv(state).prop(x, y);
  resourceShakes.delete(`${x},${y}`);
  resourceChips(state, x, y, 10);
  if (kind !== "tree" || !prop) return;
  const frame = prop.frames[prop.frames.length >> 1];
  const side = state.player.pixelX + TILE_SIZE / 2 <= prop.x ? 1 : -1;
  let landed = false;
  playFx(760, (ctx, t) => {
    const fall = Math.min(1, t / 0.62);
    if (fall === 1 && !landed) {
      landed = true;
      if (prop.leaf) sprayParticles(state, prop.x + side * 62, prop.y - 6, { count: 18, color: prop.leaf.slice(1).map(cssOf), speed: 70, spread: 26, size: 4, life: 0.8, gravity: 60 });
    }
    ctx.globalAlpha = t < 0.72 ? 1 : (1 - t) / 0.28;
    ctx.translate(prop.x, prop.y);
    ctx.rotate(side * fall * fall * fall * Math.PI * 0.48);
    drawFrame(ctx, frame, 0, 0);
  });
}

// --- wiring ----------------------------------------------------------------

let playerHurtAt = -1e9; // last blow taken, for the red flash

GameEvents.on("monsterHit", (state, { monster, dmg, crit, periodic }) => {
  const x = monster.pixelX + TILE_SIZE / 2, y = monster.pixelY + TILE_SIZE / 2;
  if (!periodic) hitSpark(x, y - 6, crit, crit ? "#ffb04a" : "#ffe08a");
  if (numberAlreadyShown(x, y, dmg)) return;
  const status = periodic && activeStatuses(monster).find((s) => STATUS_DEFS[s.id].tick);
  spawnFloater(x, y - 14, crit ? `${dmg}!` : String(dmg), {
    colors: crit ? FLOATER_COLORS.crit : status ? ["#ffffff", STATUS_DEFS[status.id].color] : FLOATER_COLORS.hit,
    big: !!crit,
    ms: crit ? 1050 : 850,
  });
});

GameEvents.on("playerHit", (state, { dmg }) => {
  const p = state.player, x = p.pixelX + TILE_SIZE / 2, y = p.pixelY + TILE_SIZE / 2;
  playerHurtAt = gameNow();
  if (!numberAlreadyShown(x, y, dmg)) spawnFloater(x, y - 18, `-${dmg}`, { colors: FLOATER_COLORS.hurt, big: dmg >= p.maxHp * 0.25 });
});

GameEvents.on("monsterKilled", (state, { monster }) => monsterDissolve(monster));
GameEvents.on("levelUp", (state) => levelUpBurst(state));
GameEvents.on("resourceGathered", fellResource);

function clearFx() {
  liveFx = [];
  floaters = [];
  resourceShakes = new Map();
  playerHurtAt = -1e9;
}
for (const name of ["newGame", "gameLoaded", "locationEntered"]) GameEvents.on(name, clearFx);

// ---------------------------------------------------------------------------
// Ambient life: leaves and pollen by day, fireflies by night. Every mote's
// place is a function of the clock, so there is nothing to update or save.
// ---------------------------------------------------------------------------

// leaf: share of motes that flutter like a leaf instead of hanging as a speck
const DRIFTS = {
  glade: { count: 16, colors: ["#86c456", "#c9d86a", "#f4f0dc"], vx: 17, vy: 11, leaf: 0.5 },
  mire: { count: 20, colors: ["#9fc7a8", "#c8d8b0"], vx: 6, vy: -5, leaf: 0 },
  thornwild: { count: 20, colors: ["#c9803f", "#ad6540", "#d8b05a", "#5e8c4a"], vx: 24, vy: 17, leaf: 0.85 },
  shrine_reach: { count: 20, colors: ["#e6d9ff", "#c9a2ff", "#a9c9ff"], vx: 5, vy: -11, leaf: 0 },
  town: { count: 11, colors: ["#fbd5d6", "#f4f0dc", "#eda3b0"], vx: 15, vy: 9, leaf: 0.7 },
  meadow: { count: 22, colors: ["#fff6d0", "#f5e7a0", "#ffffff"], vx: 20, vy: -3, leaf: 0.12 },
  jungle: { count: 26, colors: ["#d8f27a", "#8fe06a", "#ffd98a", "#5fae4a"], vx: 7, vy: 6, leaf: 0.35 },
  crypt: { count: 14, colors: ["#8f86a8", "#6a6384"], vx: 4, vy: -4, leaf: 0 },
};
const MOTE_SPAN_X = 880, MOTE_SPAN_Y = 700;

function wrapMote(v, span) {
  return ((v % span) + span) % span;
}

// Calls fn(x, y, i, phase) for `count` motes spread over the view.
function eachMote(count, vx, vy, wander, seed, fn) {
  const t = gameNow() / 1000;
  for (let i = 0; i < count; i++) {
    const speed = 0.6 + pixelHash(i, seed, 1) * 0.8, phase = pixelHash(i, seed, 2) * 40;
    const x = wrapMote(pixelHash(i, seed, 3) * MOTE_SPAN_X + t * vx * speed + Math.sin(t * 1.1 + phase) * wander - Camera.x, MOTE_SPAN_X) + Camera.x - 40;
    const y = wrapMote(pixelHash(i, seed, 4) * MOTE_SPAN_Y + t * vy * speed + Math.sin(t * 0.7 + phase * 2) * wander * 0.6 - Camera.y, MOTE_SPAN_Y) + Camera.y - 50;
    fn(Math.round(x / ART) * ART, Math.round(y / ART) * ART, i, t + phase);
  }
}

function driftFor(state) {
  const loc = currentLocation(state);
  if (loc.lit) return null;
  if (loc.dark) return DRIFTS.crypt;
  return DRIFTS[terrainEnv(state).theme(state.player.tileX, state.player.tileY)] || DRIFTS.glade;
}

function drawDrift(ctx, state) {
  const d = driftFor(state);
  if (!d) return;
  eachMote(d.count, d.vx, d.vy, 14, 11, (x, y, i, t) => {
    ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 1.3) ** 2;
    ctx.fillStyle = d.colors[i % d.colors.length];
    if (pixelHash(i, 11, 5) >= d.leaf) ctx.fillRect(x, y, 2, 2);
    else if (Math.sin(t * 4) > 0) ctx.fillRect(x, y, 6, 2);
    else ctx.fillRect(x + 2, y - 2, 2, 4);
  });
  ctx.globalAlpha = 1;
}

const FIREFLY_COLORS = ["#d8f27a", "#f4e88a", "#a8f0a0"];

function drawFireflies(ctx, state, amount) {
  const env = terrainEnv(state);
  eachMote(26, 5, 3, 34, 29, (x, y, i, t) => {
    const pulse = Math.max(0, Math.sin(t * 1.7 + i)) * amount;
    if (pulse < 0.08 || env.ground(Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE)) !== GROUND_INDEX.grass) return;
    ctx.globalAlpha = pulse * 0.28;
    ctx.fillStyle = FIREFLY_COLORS[i % 3];
    ctx.fillRect(x - 4, y - 2, 10, 6);
    ctx.fillRect(x - 2, y - 4, 6, 10);
    ctx.globalAlpha = pulse;
    ctx.fillRect(x, y, 2, 2);
  });
  ctx.globalAlpha = 1;
}

// Chimney smoke and the sparks over a fire, on the same clock-driven terms.
function drawSmoke(ctx, x, y) {
  const now = gameNow() / 2600;
  for (let i = 0; i < 6; i++) {
    const t = (now + i / 6) % 1;
    const size = 6 + Math.round(t * 6) * 2;
    ctx.globalAlpha = 0.34 * (1 - t) * Math.min(1, t * 6);
    ctx.fillStyle = "#d9d6df";
    ctx.fillRect(Math.round((x + t * 26 + Math.sin(t * 7 + i) * 4 - size / 2) / ART) * ART, Math.round((y - t * 58 - size / 2) / ART) * ART, size, size);
  }
  ctx.globalAlpha = 1;
}

function drawEmbers(ctx, x, y, seed) {
  const now = gameNow() / 1100;
  for (let i = 0; i < 5; i++) {
    const t = (now + i / 5 + seed) % 1;
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = t < 0.5 ? "#ffd27a" : "#f0783a";
    ctx.fillRect(Math.round((x + Math.sin(t * 6 + i * 2.1) * 9) / ART) * ART, Math.round((y - t * 46) / ART) * ART, 2, 2);
  }
  ctx.globalAlpha = 1;
}
