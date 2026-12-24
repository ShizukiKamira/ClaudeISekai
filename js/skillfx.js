// ---------------------------------------------------------------------------
// Everything skills leave in the world: timed effects (explosions, telegraphs,
// traps, channels), floating combat text, projectile sprites, and the marks
// statuses put on whoever carries them. None of it is saved; it is dropped
// whenever the player changes place.
// ---------------------------------------------------------------------------

// { layer: "ground"|"above", bornAt, ms, draw(ctx, t, now)?, update(state, now, dt)? }
// t runs 0 -> 1 over the effect's life. update may return true to end early.
let worldEffects = [];
let combatTexts = [];

function addEffect(effect) {
  const full = { layer: "above", bornAt: gameNow(), ms: 400, ...effect };
  worldEffects.push(full);
  return full;
}

function clearWorldEffects() {
  worldEffects = [];
  combatTexts = [];
}

for (const event of ["newGame", "gameLoaded", "locationEntered", "playerDied"]) GameEvents.on(event, clearWorldEffects);

registerUpdater(function updateWorldEffects(state, dt) {
  const now = gameNow();
  const live = worldEffects;
  worldEffects = []; // an effect may add new ones while it updates
  const kept = live.filter((fx) => !(fx.update && fx.update(state, now, dt)) && now - fx.bornAt < fx.ms);
  worldEffects = kept.concat(worldEffects);
  combatTexts = combatTexts.filter((t) => now - t.bornAt < t.ms);
});

function drawEffects(ctx, layer) {
  const now = gameNow();
  for (const fx of worldEffects) {
    if (fx.layer !== layer || !fx.draw) continue;
    ctx.save();
    fx.draw(ctx, Math.min(1, (now - fx.bornAt) / fx.ms), now);
    ctx.restore();
  }
}

registerWorldLayer("ground", (ctx) => drawEffects(ctx, "ground"));
registerWorldLayer("above", (ctx, state) => {
  drawStatusMarks(ctx, state);
  drawEffects(ctx, "above");
  drawCombatTexts(ctx);
});

// --- pixel shapes ----------------------------------------------------------

function snapPx(v) {
  return Math.round(v / 2) * 2;
}

function fillBlock(ctx, x, y, size, color) {
  ctx.fillStyle = color;
  ctx.fillRect(snapPx(x - size / 2), snapPx(y - size / 2), size, size);
}

function pixelArc(ctx, cx, cy, r, size, color, from = 0, to = Math.PI * 2) {
  const steps = Math.max(4, Math.ceil((r * (to - from)) / size));
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    fillBlock(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, size, color);
  }
}

function pixelDisc(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  for (let dy = -r; dy < r; dy += PX_UNIT) {
    const half = Math.sqrt(Math.max(0, r * r - (dy + PX_UNIT / 2) ** 2));
    ctx.fillRect(snapPx(cx - half), snapPx(cy + dy), snapPx(half * 2), PX_UNIT);
  }
}

// A burst of particles; colors are picked at random per particle.
function burst(state, x, y, { count = 10, colors, speed = 120, size = 3, life = 0.4, gravity = 200, spread = 0 }) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8);
    state.particles.push({
      x: x + (Math.random() * 2 - 1) * spread,
      y: y + (Math.random() * 2 - 1) * spread,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      size: size * (0.7 + Math.random() * 0.6),
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 0,
      maxLife: life * (0.7 + Math.random() * 0.6),
      gravity,
    });
  }
}

// --- combat text -----------------------------------------------------------

function combatText(x, y, text, { color = "#f2f2ec", size = 13, ms = 800 } = {}) {
  // Numbers landing together fan out instead of printing over each other.
  const crowd = combatTexts.filter((t) => gameNow() - t.bornAt < 260 && Math.hypot(t.x0 - x, t.y0 - y) < 26).length;
  const side = crowd % 2 === 0 ? 1 : -1;
  combatTexts.push({ x0: x, y0: y, x: x + side * Math.ceil(crowd / 2) * 16, y: y - crowd * 7, text, color, size, ms, bornAt: gameNow() });
  if (combatTexts.length > 60) combatTexts.shift();
}

function drawCombatTexts(ctx) {
  const now = gameNow();
  ctx.save();
  ctx.textAlign = "center";
  for (const t of combatTexts) {
    const age = (now - t.bornAt) / t.ms;
    if (age >= 1) continue;
    const pop = age < 0.18 ? 1.45 - (age / 0.18) * 0.45 : 1;
    ctx.globalAlpha = age > 0.6 ? 1 - (age - 0.6) / 0.4 : 1;
    ctx.font = `bold ${Math.round(t.size * pop)}px 'Segoe UI', sans-serif`;
    const y = t.y - easeOutCubic(age) * 26;
    ctx.fillStyle = "rgba(10,12,10,0.85)";
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 2]]) ctx.fillText(t.text, t.x + ox, y + oy);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, y);
  }
  ctx.restore();
}

// --- projectile sprites ----------------------------------------------------

const FIRE_COLORS = ["#c9642f", "#e8935a", "#f6d97a", "#fff3b8"];
const ICE_COLORS = ["#4f8dae", "#8ec9e8", "#d8f1ff", "#ffffff"];

function drawProjectileTrail(ctx, proj, colors, length, size) {
  const speed = Math.hypot(proj.vx, proj.vy) || 1;
  const ux = proj.vx / speed, uy = proj.vy / speed;
  const flicker = Math.floor(gameNow() / 40);
  for (let i = length; i >= 1; i--) {
    const wobble = (pixelHash(i, flicker, 7) - 0.5) * size;
    ctx.globalAlpha = 0.75 * (1 - i / (length + 1));
    fillBlock(ctx, proj.x - ux * i * size * 0.9 - uy * wobble, proj.y - uy * i * size * 0.9 + ux * wobble, Math.max(2, size - i), colors[i % colors.length]);
  }
  ctx.globalAlpha = 1;
}

PROJECTILE_DRAWERS.fireball = (ctx, proj) => {
  ctx.save();
  drawProjectileTrail(ctx, proj, FIRE_COLORS, 7, 9);
  fillBlock(ctx, proj.x, proj.y, 16, "#c9642f");
  fillBlock(ctx, proj.x, proj.y, 12, "#e8935a");
  fillBlock(ctx, proj.x, proj.y, 8, "#f6d97a");
  fillBlock(ctx, proj.x, proj.y, 4, "#fff3b8");
  ctx.restore();
};

PROJECTILE_DRAWERS.slow = (ctx, proj) => {
  ctx.save();
  drawProjectileTrail(ctx, proj, ICE_COLORS, 6, 7);
  ctx.translate(proj.x, proj.y);
  ctx.rotate(proj.angle);
  ctx.fillStyle = "#4f8dae";
  ctx.fillRect(-10, -4, 18, 8);
  ctx.fillStyle = "#8ec9e8";
  ctx.fillRect(-8, -3, 20, 6);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-2, -1, 16, 2);
  ctx.restore();
};

function drawArrowSprite(ctx, proj, shaft, head, fletch) {
  ctx.save();
  ctx.translate(proj.x, proj.y);
  ctx.rotate(proj.angle);
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = head;
  ctx.fillRect(-34, -1, 24, 2);
  ctx.globalAlpha = 1;
  ctx.fillStyle = shaft;
  ctx.fillRect(-12, -1, 20, 3);
  ctx.fillStyle = head;
  ctx.fillRect(8, -3, 4, 6);
  ctx.fillRect(12, -1, 3, 3);
  ctx.fillStyle = fletch;
  ctx.fillRect(-14, -3, 5, 2);
  ctx.fillRect(-14, 2, 5, 2);
  ctx.restore();
}

PROJECTILE_DRAWERS.player_arrow = (ctx, proj) => drawArrowSprite(ctx, proj, "#c79a5a", "#f2f2ec", "#7cd65a");
PROJECTILE_DRAWERS.poison_arrow = (ctx, proj) => {
  ctx.save();
  drawProjectileTrail(ctx, proj, ["#3f8a3f", "#7cd65a", "#b8f08a"], 6, 7);
  ctx.restore();
  drawArrowSprite(ctx, proj, "#3f8a3f", "#b8f08a", "#7cd65a");
};

// --- basic attacks ---------------------------------------------------------

// A crescent sweeping `half` radians either side of `angle`, following the
// player. `blocks` lists { r, size, color } bands from the outside in.
function sweepFx(state, { angle, half, ms, blocks, direction = 1 }) {
  const p = state.player;
  addEffect({
    ms,
    draw(ctx, t) {
      const [cx, cy] = entityCenter(p);
      const head = -half + easeOutCubic(t) * half * 2;
      const tail = Math.max(-half, head - half * 1.3);
      ctx.globalAlpha = 1 - t * t;
      const a = angle + tail * direction, b = angle + head * direction;
      for (const band of blocks) pixelArc(ctx, cx, cy, band.r, band.size, band.color, Math.min(a, b), Math.max(a, b));
    },
  });
}

function fxFinisherSwing(state) {
  sweepFx(state, {
    angle: state.player.facingAngle,
    half: FINISHER_HALF_ANGLE,
    ms: 260,
    direction: -1,
    blocks: [{ r: 70, size: 8, color: "#e8935a" }, { r: 62, size: 8, color: "#f6d97a" }, { r: 54, size: 6, color: "#fff3b8" }],
  });
}

function fxWovenStrike(state) {
  const p = state.player;
  const [cx, cy] = entityCenter(p);
  const x = cx + Math.cos(p.facingAngle) * 44, y = cy + Math.sin(p.facingAngle) * 44;
  addEffect({
    ms: 280,
    draw(ctx, t) {
      ctx.globalAlpha = 1 - t;
      pixelArc(ctx, x, y, 8 + t * 26, 6, "#c9b8f0");
      pixelArc(ctx, x, y, 4 + t * 16, 4, "#8e6fce");
    },
  });
  burst(state, x, y, { count: 10, colors: ["#c9b8f0", "#8e6fce", "#ffffff"], gravity: 0 });
}

function fxArrowExpire(state, proj) {
  if (proj.alreadyHit.length) return;
  burst(state, proj.x, proj.y, { count: 4, colors: ["#c79a5a", "#8a5a32"], speed: 50, size: 2, life: 0.25 });
}

function fxParry(state) {
  const [cx, cy] = entityCenter(state.player);
  addEffect({
    ms: 260,
    draw(ctx, t) {
      ctx.globalAlpha = 1 - t;
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        for (let d = 8 + t * 14; d < 18 + t * 22; d += 4) fillBlock(ctx, cx + Math.cos(a) * d, cy - 8 + Math.sin(a) * d, 4, "#fff3b8");
      }
    },
  });
  burst(state, cx, cy - 8, { count: 8, colors: ["#fff3b8", "#f6d97a", "#c7cdd4"], speed: 150, size: 2 });
}

function fxCrit(state, x, y) {
  addEffect({
    ms: 200,
    draw(ctx, t) {
      ctx.globalAlpha = 1 - t;
      const r = 10 + t * 18;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        fillBlock(ctx, x + dx * r, y + dy * r, 6, "#ffb04a");
        fillBlock(ctx, x + dx * r * 0.55, y + dy * r * 0.55, 4, "#fff3b8");
      }
    },
  });
  burst(state, x, y, { count: 5, colors: ["#ffb04a", "#fff3b8"], speed: 170, size: 2.5, life: 0.3 });
}

// --- shared skill visuals --------------------------------------------------

function fxExplosion(state, x, y, r, colors, { ms = 420, shake = 0 } = {}) {
  const [dark, mid, bright, core] = colors;
  addEffect({
    ms,
    draw(ctx, t) {
      const grow = easeOutCubic(t);
      if (t < 0.45) {
        ctx.globalAlpha = 0.85 * (1 - t / 0.45);
        pixelDisc(ctx, x, y, r * (0.45 + grow * 0.4), mid);
        pixelDisc(ctx, x, y, r * (0.25 + grow * 0.25), bright);
        pixelDisc(ctx, x, y, r * 0.2, core);
      }
      ctx.globalAlpha = 1 - t;
      pixelArc(ctx, x, y, r * (0.3 + grow * 0.7), 8, dark);
      pixelArc(ctx, x, y, r * (0.25 + grow * 0.62), 6, bright);
    },
  });
  burst(state, x, y, { count: Math.round(8 + r / 6), colors, speed: r * 2.4, size: 3.5, life: 0.5 });
  if (shake) triggerShake(state, 260, shake);
}

function fxRing(x, y, from, to, color, { ms = 380, size = 6, layer = "ground" } = {}) {
  addEffect({
    layer,
    ms,
    draw(ctx, t) {
      ctx.globalAlpha = 1 - t;
      pixelArc(ctx, x, y, from + (to - from) * easeOutCubic(t), size, color);
    },
  });
}

// A lightning bolt through a list of {x, y} points, re-jagged as it flickers.
function fxLightning(points) {
  addEffect({
    ms: 320,
    draw(ctx, t, now) {
      const flick = Math.floor(now / 45);
      ctx.globalAlpha = 1 - t * t;
      for (let i = 0; i + 1 < points.length; i++) {
        if (t < i * 0.12) break;
        const a = points[i], b = points[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const steps = Math.max(3, Math.round(len / 7));
        const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
        for (let s = 0; s <= steps; s++) {
          const f = s / steps;
          const jag = s === 0 || s === steps ? 0 : (pixelHash(s, i, flick) - 0.5) * 22;
          const x = a.x + (b.x - a.x) * f + nx * jag, y = a.y + (b.y - a.y) * f + ny * jag;
          fillBlock(ctx, x, y, 8, "#4f8dae");
          fillBlock(ctx, x, y, 4, s % 3 === 0 ? "#fff3b8" : "#ffffff");
        }
      }
    },
  });
}

// The shrinking-ring marker on the ground before an area attack lands.
function drawTelegraph(ctx, x, y, r, t, now, color, fill) {
  ctx.globalAlpha = 0.16 + t * 0.2;
  pixelDisc(ctx, x, y, r, fill);
  ctx.globalAlpha = 0.9;
  const spin = now / 900;
  for (let i = 0; i < 8; i++) {
    const a = spin + (i / 8) * Math.PI * 2;
    pixelArc(ctx, x, y, r, 4, color, a, a + 0.42);
  }
  pixelArc(ctx, x, y, Math.max(4, r * (1 - t)), 4, color);
}

function fxLevelUp(state) {
  const p = state.player;
  addEffect({
    ms: 1100,
    draw(ctx, t) {
      const [cx, cy] = entityCenter(p);
      ctx.globalAlpha = 1 - t;
      pixelArc(ctx, cx, cy + 12, 10 + easeOutCubic(t) * 46, 6, "#f6d97a");
      for (let i = 0; i < 10; i++) {
        const x = cx + (pixelHash(i, 3) - 0.5) * 50;
        const y = cy + 18 - ((t * 1.3 + pixelHash(i, 9)) % 1) * 64;
        fillBlock(ctx, x, y, 4, i % 2 ? "#fff3b8" : "#e8c97a");
      }
    },
  });
}

// --- status marks ----------------------------------------------------------

function drawStatusMarks(ctx, state) {
  for (const m of state.monsters) {
    if (m.statuses && m.statuses.length) drawBodyStatusMarks(ctx, m, monsterRadius(m) / MONSTER_RADIUS);
  }
  drawBodyStatusMarks(ctx, state.player, 1);
}

function drawBodyStatusMarks(ctx, body, scale) {
  const [x, y] = entityCenter(body);
  ctx.save();
  for (const s of activeStatuses(body)) {
    ctx.globalAlpha = 1;
    if (STATUS_MARKS[s.id]) STATUS_MARKS[s.id](ctx, x, y, scale, body);
  }
  ctx.restore();
}

// `n` blocks drifting up (or down, for a negative rise) from a body.
function drawMotes(ctx, cx, cy, scale, n, colors, { rise = 26, size = 4, period = 700, width = 26 } = {}) {
  const now = gameNow();
  for (let i = 0; i < n; i++) {
    const phase = (now / period + pixelHash(i, 21)) % 1;
    ctx.globalAlpha = 1 - phase;
    fillBlock(ctx, cx + (pixelHash(i, 5) - 0.5) * width * scale, cy + (8 - phase * rise) * scale, size, colors[i % colors.length]);
  }
}

// status id -> fn(ctx, centerX, centerY, scale, body)
const STATUS_MARKS = {
  burn: (ctx, x, y, scale) => drawMotes(ctx, x, y + 6, scale, 8, FIRE_COLORS, { period: 520, size: 6 }),
  poison: (ctx, x, y, scale) => drawMotes(ctx, x, y, scale, 5, ["#7cd65a", "#3f8a3f", "#b8f08a"], { period: 1100 }),
  bleed: (ctx, x, y, scale) => drawMotes(ctx, x, y - 4, scale, 5, ["#c94f4f", "#8a2f2f"], { rise: -20, period: 650 }),
  slow: (ctx, x, y, scale) => {
    ctx.globalAlpha = 0.7;
    for (let i = 0; i < 6; i++) fillBlock(ctx, x + (i - 2.5) * 5 * scale, y + 16 * scale + (i % 2) * 3, 4, ICE_COLORS[1 + (i % 2)]);
  },
  root: (ctx, x, y, scale) => {
    for (let i = 0; i < 6; i++) {
      const dx = (i - 2.5) * 7 * scale;
      fillBlock(ctx, x + dx, y + 16 * scale, 4, "#8d99a8");
      fillBlock(ctx, x + dx, y + (i % 2 ? 11 : 8) * scale, 4, i % 2 ? "#c7cdd4" : "#c79a5a");
    }
  },
  freeze: (ctx, x, y, scale) => {
    const w = 34 * scale, h = 40 * scale;
    const left = snapPx(x - w / 2), top = snapPx(y - h / 2);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = "#8ec9e8";
    ctx.fillRect(left, top, w, h);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#d8f1ff";
    ctx.fillRect(left, top, w, 4);
    ctx.fillRect(left, top, 4, h);
    ctx.fillRect(left + 10, top + 10, 4, 10);
    ctx.fillRect(left + 14, top + 18, 4, 6);
    ctx.fillStyle = "#4f8dae";
    ctx.fillRect(left, top + h - 4, w, 4);
    ctx.fillRect(left + w - 4, top + 4, 4, h - 4);
  },
  stun: (ctx, x, y, scale) => {
    for (let i = 0; i < 3; i++) {
      const a = gameNow() / 220 + (i / 3) * Math.PI * 2;
      const sx = x + Math.cos(a) * 14 * scale, sy = y - 20 * scale + Math.sin(a) * 4;
      fillBlock(ctx, sx, sy, 6, "#f6d97a");
      fillBlock(ctx, sx, sy, 2, "#ffffff");
    }
  },
  haste: (ctx, x, y, scale, body) => {
    if (!body.moving || body.facingAngle === undefined) return;
    const ux = Math.cos(body.facingAngle), uy = Math.sin(body.facingAngle);
    for (let i = 0; i < 4; i++) {
      const back = 14 + ((gameNow() / 6 + i * 11) % 24);
      const side = (i - 1.5) * 8;
      ctx.globalAlpha = 0.6 * (1 - back / 40);
      fillBlock(ctx, x - ux * back - uy * side, y - uy * back + ux * side, 4, "#8ff0c0");
    }
  },
  frenzy: (ctx, x, y, scale) => drawMotes(ctx, x, y, scale, 5, ["#ffb04a", "#c94f4f"], { period: 420, rise: 34 }),
  battle_shout: (ctx, x, y, scale) => drawMotes(ctx, x, y + 6, scale, 5, ["#e8a04a", "#c94f4f", "#f6d97a"], { period: 900, rise: 38, width: 34 }),
  spell_weaver: (ctx, x, y, scale) => drawMotes(ctx, x, y, scale, 4, ["#c9b8f0", "#8e6fce"], { period: 800, width: 34 }),
  overload: (ctx, x, y) => {
    const flick = Math.floor(gameNow() / 70);
    for (let i = 0; i < 4; i++) fillBlock(ctx, x + (pixelHash(i, flick) - 0.5) * 40, y + (pixelHash(i, flick, 4) - 0.5) * 44, 4, i % 2 ? "#ffe45a" : "#ffffff");
  },
  sure_shot: (ctx, x, y) => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) fillBlock(ctx, x + dx * 6, y - 34 + dy * 6, 4, "#f6d97a");
  },
  barrier: (ctx, x, y) => {
    ctx.globalAlpha = 0.18;
    pixelDisc(ctx, x, y, 26, "#8ec9e8");
    ctx.globalAlpha = 0.85;
    pixelArc(ctx, x, y, 26, 4, "#8ec9e8");
    pixelArc(ctx, x, y, 22, 4, "#ffffff", -2.4, -1.5);
  },
  shield_wall: (ctx, x, y) => {
    for (let i = 0; i < 3; i++) {
      const a = gameNow() / 500 + (i / 3) * Math.PI * 2;
      const sx = snapPx(x + Math.cos(a) * 26), sy = snapPx(y + Math.sin(a) * 18);
      ctx.fillStyle = "#4a5563";
      ctx.fillRect(sx - 6, sy - 8, 12, 14);
      ctx.fillStyle = "#c7cdd4";
      ctx.fillRect(sx - 4, sy - 6, 8, 10);
      ctx.fillStyle = "#c79a5a";
      ctx.fillRect(sx - 2, sy - 6, 4, 10);
    }
  },
};
