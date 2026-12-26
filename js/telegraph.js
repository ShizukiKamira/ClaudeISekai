// ---------------------------------------------------------------------------
// Telegraphs: every monster and boss attack that lands on the ground is one of
// these - a shape painted while it winds up, that strikes when it fills.
//
// spawnHazard(state, {
//   shape: "circle" {r} | "cone" {r, angle, half} | "line" {len, w, angle} |
//          "ring" {r, maxR, speed, w} (a shockwave spreading from r to maxR),
//   x, y            world px (taken from `anchor` each frame if that is set)
//   delay           ms from now until it strikes
//   source          the monster dealing it; its death calls the attack off
//   anchor          a monster the shape stays attached to, following its aim
//   mult            multiple of source.enemy.atk; 0 or omitted = a mere warning
//   text, knockback, onHit(state), onFire(state, hazard)
//   wave            an object shared by shapes that strike as one: it hurts once
//   fx              "slam" | "spikes" | "rift" | "burst", how the strike looks
//   lingerMs, outlives (keeps going after the source dies), color
// })
// ---------------------------------------------------------------------------

const HAZARD_SLACK = 6; // px of the player's body a shape must overlap to hurt
const HAZARD_COLOR = "#e0483c";

function hazardList(state) {
  if (!state.hazards) state.hazards = [];
  return state.hazards;
}

function spawnHazard(state, spec) {
  const now = gameNow();
  const hz = {
    shape: "circle", angle: 0, delay: 600, lingerMs: 220, color: HAZARD_COLOR, fx: "burst",
    ...spec,
    startAt: now,
    fireAt: now + (spec.delay ?? 600),
    fired: false,
    hitPlayer: false,
  };
  if (hz.anchor) followAnchor(hz);
  hazardList(state).push(hz);
  return hz;
}

function clearHazards(state) {
  state.hazards = [];
}

function followAnchor(hz) {
  hz.x = hz.anchor.pixelX + TILE_SIZE / 2;
  hz.y = hz.anchor.pixelY + TILE_SIZE / 2;
  if (hz.anchor.attack) hz.angle = hz.anchor.attack.angle;
}

function angleDiff(a, b) {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

// `slack` widens the shape; `scale` shrinks it for the filling-up part.
function hazardCovers(hz, x, y, slack = 0, scale = 1) {
  const dx = x - hz.x, dy = y - hz.y;
  const d = Math.hypot(dx, dy);
  if (hz.shape === "circle") return d <= hz.r * scale + slack;
  if (hz.shape === "ring") return Math.abs(d - hz.r) <= hz.w / 2 + slack;
  if (hz.shape === "cone") {
    return d <= hz.r * scale + slack && (d < 8 + slack || angleDiff(Math.atan2(dy, dx), hz.angle) <= hz.half);
  }
  const along = dx * Math.cos(hz.angle) + dy * Math.sin(hz.angle);
  const across = Math.abs(dy * Math.cos(hz.angle) - dx * Math.sin(hz.angle));
  return along >= -slack && along <= hz.len * scale + slack && across <= hz.w / 2 + slack;
}

function strikeHazard(state, hz) {
  const p = state.player;
  if (!hz.source || hz.hitPlayer || (hz.wave && hz.wave.hit) || state.mode === "GAMEOVER") return;
  if (!hazardCovers(hz, p.pixelX + TILE_SIZE / 2, p.pixelY + TILE_SIZE / 2, HAZARD_SLACK)) return;
  if (hz.shape === "ring" && p.dash) return; // a dash clears the wave
  hz.hitPlayer = true;
  if (hz.wave) hz.wave.hit = true;
  if (hz.mult) monsterHitsPlayer(state, hz.source, hz.mult, hz);
  else if (hz.onHit) hz.onHit(state);
}

function updateHazards(state, dt) {
  const now = gameNow();
  const live = hazardList(state);
  state.hazards = []; // onFire may add more mid-loop
  const kept = live.filter((hz) => {
    if (hz.source && !hz.outlives && !state.monsters.includes(hz.source)) return false;
    if (hz.cancelled) return false;
    if (!hz.fired) {
      if (hz.anchor) followAnchor(hz);
      if (now < hz.fireAt) return true;
      hz.fired = true;
      hz.firedAt = now;
      if (hz.mult || hz.onHit) strikeHazard(state, hz);
      if (hz.onFire && state.mode !== "GAMEOVER") hz.onFire(state, hz);
      return true;
    }
    if (hz.shape === "ring") {
      hz.r += hz.speed * dt;
      strikeHazard(state, hz);
      return hz.r < hz.maxR;
    }
    return now - hz.firedAt < hz.lingerMs;
  });
  // A hit that killed the player has already cleared the field.
  state.hazards = state.mode === "GAMEOVER" ? [] : kept.concat(state.hazards);
}

// Whether standing at a point is unsafe once anything already painted lands.
function isPointThreatened(state, x, y, slack = HAZARD_SLACK) {
  return hazardList(state).some((hz) => (hz.mult || hz.onHit) && !hz.fired && hz.shape !== "ring" && hazardCovers(hz, x, y, slack));
}

// --- drawing ---------------------------------------------------------------

function hazardExtent(hz) {
  if (hz.shape === "line") return hz.len;
  return hz.shape === "ring" ? hz.r + hz.w / 2 : hz.r;
}

// The range of on-screen grid cells a shape can touch: [left, top, right, bottom].
function hazardCellBounds(hz, cell) {
  let x0 = hz.x, x1 = hz.x, y0 = hz.y, y1 = hz.y;
  let pad = hazardExtent(hz) + cell;
  if (hz.shape === "line") {
    const ex = hz.x + Math.cos(hz.angle) * hz.len, ey = hz.y + Math.sin(hz.angle) * hz.len;
    x0 = Math.min(x0, ex); x1 = Math.max(x1, ex); y0 = Math.min(y0, ey); y1 = Math.max(y1, ey);
    pad = hz.w / 2 + cell;
  }
  return [
    Math.floor(Math.max(x0 - pad, Camera.x) / cell), Math.floor(Math.max(y0 - pad, Camera.y) / cell),
    Math.ceil(Math.min(x1 + pad, Camera.x + canvas.width) / cell), Math.ceil(Math.min(y1 + pad, Camera.y + canvas.height) / cell),
  ];
}

// Paints the cells of the pixel grid a shape covers, one row-run at a time.
function fillHazardCells(ctx, hz, cell, scale, color) {
  const [left, top, right, bottom] = hazardCellBounds(hz, cell);
  const snap = screenSnapper(ctx);
  ctx.fillStyle = color;
  for (let cy = top; cy < bottom; cy++) {
    let start = null;
    for (let cx = left; cx <= right; cx++) {
      const inside = cx < right && hazardCovers(hz, (cx + 0.5) * cell, (cy + 0.5) * cell, 0, scale);
      if (inside && start === null) start = cx;
      if (!inside && start !== null) {
        const x = snap.x(start * cell), y = snap.y(cy * cell);
        ctx.fillRect(x, y, snap.x(cx * cell) - x, snap.y((cy + 1) * cell) - y);
        start = null;
      }
    }
  }
}

function strokeHazardCells(ctx, hz, cell, color) {
  const covers = (cx, cy) => hazardCovers(hz, (cx + 0.5) * cell, (cy + 0.5) * cell);
  const [left, top, right, bottom] = hazardCellBounds(hz, cell);
  ctx.fillStyle = color;
  for (let cy = top; cy < bottom; cy++) {
    for (let cx = left; cx < right; cx++) {
      if (!covers(cx, cy)) continue;
      if (!(covers(cx - 1, cy) && covers(cx + 1, cy) && covers(cx, cy - 1) && covers(cx, cy + 1))) ctx.fillRect(cx * cell, cy * cell, cell, cell);
    }
  }
}

const HAZARD_FX = {
  burst(ctx, hz, t, cell) {
    ctx.globalAlpha = 0.6 * (1 - t);
    fillHazardCells(ctx, hz, cell, 1, "#ffe9c0");
  },
  slam(ctx, hz, t, cell) {
    ctx.globalAlpha = 0.5 * (1 - t);
    fillHazardCells(ctx, hz, cell, 1, "#f0dcae");
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = "#3a2d1c";
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      for (let s = 0.25; s < 1; s += 0.13) {
        const wob = (pixelHash(i, Math.round(s * 100), 7) - 0.5) * 14;
        ctx.fillRect(Math.round((hz.x + Math.cos(a) * hz.r * s + wob) / 4) * 4, Math.round((hz.y + Math.sin(a) * hz.r * s + wob) / 4) * 4, 8, 4);
      }
    }
  },
  spikes(ctx, hz, t) {
    const h = 26 * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85);
    ctx.globalAlpha = Math.min(1, 2 * (1 - t));
    for (let d = 14; d < hz.len; d += 20) {
      for (const side of [-1, 1]) {
        const off = side * hz.w * 0.22;
        const x = Math.round((hz.x + Math.cos(hz.angle) * d - Math.sin(hz.angle) * off) / 4) * 4;
        const y = Math.round((hz.y + Math.sin(hz.angle) * d + Math.cos(hz.angle) * off) / 4) * 4;
        ctx.fillStyle = "#8f8873";
        ctx.fillRect(x - 6, y - h * 0.55, 12, h * 0.55);
        ctx.fillStyle = "#e6dfc6";
        ctx.fillRect(x - 4, y - h, 8, h);
        ctx.fillRect(x - 2, y - h - 6, 4, 6);
      }
    }
  },
  rift(ctx, hz, t, cell) {
    ctx.globalAlpha = 0.85 * (1 - t);
    fillHazardCells(ctx, hz, cell, 1, "#b48cff");
    if (hz.shape !== "line") return;
    ctx.globalAlpha = 1 - t;
    fillHazardCells(ctx, { ...hz, w: hz.w * 0.35 }, 4, 1, "#ffffff");
  },
};

function drawHazard(ctx, hz) {
  const now = gameNow();
  const thin = hz.shape === "line" && hz.w < 24;
  const cell = hazardExtent(hz) > 70 && !thin ? 8 : 4;
  ctx.save();
  if (hz.shape === "ring") {
    if (hz.fired) {
      ctx.globalAlpha = 0.75;
      fillHazardCells(ctx, hz, 8, 1, hz.color);
      ctx.globalAlpha = 0.9;
      fillHazardCells(ctx, { ...hz, w: hz.w * 0.4 }, 8, 1, "#fff2c8");
    } else { // how far the wave will carry
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = hz.color;
      const dots = Math.round(hz.maxR / 5);
      for (let i = 0; i < dots; i++) {
        const a = (i / dots) * Math.PI * 2;
        ctx.fillRect(Math.round((hz.x + Math.cos(a) * hz.maxR) / 4) * 4, Math.round((hz.y + Math.sin(a) * hz.maxR) / 4) * 4, 8, 4);
      }
    }
  } else if (!hz.fired) {
    const t = Math.min(1, (now - hz.startAt) / Math.max(1, hz.fireAt - hz.startAt));
    ctx.globalAlpha = hz.mult || hz.onHit ? 0.2 : 0.14;
    fillHazardCells(ctx, hz, cell, 1, hz.color);
    ctx.globalAlpha = hz.mult || hz.onHit ? 0.32 : 0.2;
    fillHazardCells(ctx, hz, cell, t, hz.color);
    ctx.globalAlpha = 0.45 + 0.4 * t;
    strokeHazardCells(ctx, hz, cell, hz.color);
  } else if (hz.mult || hz.onHit || hz.onFire) {
    HAZARD_FX[hz.fx](ctx, hz, Math.min(1, (now - hz.firedAt) / hz.lingerMs), cell);
  }
  ctx.restore();
}

registerWorldLayer("ground", (ctx, state) => {
  for (const hz of hazardList(state)) drawHazard(ctx, hz);
});

GameEvents.on("locationEntered", clearHazards);
GameEvents.on("playerDied", clearHazards);
