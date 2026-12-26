// ---------------------------------------------------------------------------
// The beasts of the Chaos Forest: how each fights and what it looks like.
// Their numbers and drops are in ENEMIES (data.js). Loaded after bosses.js.
// ---------------------------------------------------------------------------

const BEAR_RAGE_AT = 0.45; // share of its HP
const BROOD_CALL_AT = 0.5;

Object.assign(MONSTER_ROLES, {
  // One heavy swipe, and as often as not the other paw straight after; anyone
  // keeping their distance it runs down. Badly hurt it roars, and is quicker
  // from then on.
  maul(state, m, dt) {
    const d = distToPlayer(state, m);
    if (canStartAttack(state, m)) {
      if (!m.raged && m.currentHp < m.enemy.hp * BEAR_RAGE_AT) {
        m.raged = true;
        playSound("boss_roar");
        startWindup(state, m, "roar", 720).hazard = spawnHazard(state, {
          shape: "circle", anchor: m, r: 104, delay: 720, source: m, mult: 0.4, color: "#d88a4a", text: `${m.enemy.name}'s roar staggers you!`,
          onHit: (s) => applyStatus(s, s.player, "slow", { ms: 1200 }),
        });
        return undefined;
      }
      if (d > 125 && d < 260 && m.pathClear && gameNow() > (m.nextRushAt || 0)) {
        m.nextRushAt = gameNow() + 4200;
        const attack = startWindup(state, m, "rush", 640, { track: 0.6 });
        attack.hazard = spawnHazard(state, { shape: "line", anchor: m, len: 250, w: 36, angle: attack.angle, delay: 640, source: m });
        return undefined;
      }
      if (d <= strikeRange(m)) {
        const again = m.secondPaw;
        startStrike(state, m, { mult: again ? 0.8 : 1 });
        m.secondPaw = !again && Math.random() < 0.55;
        if (m.secondPaw) m.nextAttackAt = m.attack.hitAt + 160;
        else m.recoverUntil = m.attack.hitAt + (again ? 900 : 350);
        return undefined;
      }
    }
    return chasePlayer(state, m, dt, contactDist(m));
  },

  // Prowls just out of reach, springs, and slips away again.
  stalk(state, m, dt) {
    const d = distToPlayer(state, m);
    if (canStartAttack(state, m)) {
      if (d <= strikeRange(m)) return startStrike(state, m);
      if (d > 85 && d < 225 && m.pathClear) {
        const attack = startWindup(state, m, "pounce", 460, { track: 0.6 });
        attack.hazard = spawnHazard(state, { shape: "line", anchor: m, len: 215, w: 26, angle: attack.angle, delay: 460, source: m });
        return undefined;
      }
    }
    if (gameNow() < (m.prowlUntil || 0) && seesPlayer(state, m)) return keepRange(state, m, dt, 130, 205);
    return chasePlayer(state, m, dt, contactDist(m));
  },

  // A webweaver grown large enough to have a family.
  brood(state, m, dt) {
    if (!m.calledBrood && m.currentHp < m.enemy.hp * BROOD_CALL_AT) {
      m.calledBrood = true;
      playSound("hit_flesh");
      m.floatText = { text: "The brood stirs!", until: gameNow() + 1200 };
      summonAround(state, m, "spider", 2, Math.max(1, m.enemy.level - 3));
    }
    return MONSTER_ROLES.venom(state, m, dt);
  },

  // Fists up close; anything heavy that comes to hand from further off.
  hurl(state, m, dt) {
    const d = distToPlayer(state, m);
    if (canStartAttack(state, m)) {
      if (d <= 68) {
        const ms = m.enemy.windup * 1.15;
        playSound("telegraph");
        startWindup(state, m, "pound", ms, { track: 0 }).hazard = spawnHazard(state, {
          shape: "circle", anchor: m, r: 72, delay: ms, source: m, mult: 1.1, fx: "slam", lingerMs: 420,
          onFire: (s) => { m.recoverUntil = gameNow() + 800; triggerShake(s, 220, 5); playSound("break"); },
        });
        return undefined;
      }
      if (d > 135 && d < 340 && seesPlayer(state, m)) {
        const [x, y] = leadPoint(state, 420);
        startWindup(state, m, "hurl", BOULDER_LIFT_MS, { track: 0 });
        m.nextAttackAt += 900;
        spawnHazard(state, {
          shape: "circle", x, y, r: 44, delay: BOULDER_LIFT_MS + BOULDER_FLIGHT_MS, source: m, mult: 0.9, fx: "slam", lingerMs: 420,
          text: "A boulder comes down on you!", boulder: { from: m, launchAt: gameNow() + BOULDER_LIFT_MS },
          onFire: (s) => { triggerShake(s, 200, 4); playSound("break"); },
        });
        return undefined;
      }
    }
    return chasePlayer(state, m, dt, contactDist(m));
  },
});

Object.assign(ATTACK_RELEASES, {
  roar(state, m) {
    m.moveSpeed *= 1.3;
    m.cadence *= 0.65;
    m.floatText = { text: "Enraged!", until: gameNow() + 1200 };
    triggerShake(state, 260, 4);
  },
  rush(state, m, attack) {
    m.burst = { kind: "lunge", angle: attack.angle, speed: 430, until: gameNow() + 520, recoverMs: 520, mult: 1.15, text: `${m.enemy.name} bowls you over!` };
  },
  pounce(state, m, attack) {
    m.burst = { kind: "lunge", angle: attack.angle, speed: 540, until: gameNow() + 360, recoverMs: 380, mult: 1.2, text: `${m.enemy.name} drops on you!` };
    m.prowlUntil = gameNow() + 2100;
  },
});

// --- a boulder in the air --------------------------------------------------

const BOULDER_LIFT_MS = 620;
const BOULDER_FLIGHT_MS = 560;
const BOULDER_ARC = 130; // px at its highest

function boulderFrame() {
  return cachedFrame("boulder", () => {
    const g = new PixelGrid(18, 17), r = ramp("#2f3338", "#4c5356", "#6f7873", "#97a08f", "#c3c9b0");
    g.ball(9, 9, 7.4, 6.8, r, 0.5, 3);
    g.line(5, 7, 8, 10, r[0]);
    g.line(8, 10, 8, 13, r[0]);
    g.rect(10, 4, 3, 1, col("#7fa05a"));
    g.px(12, 5, col("#5d7f45"));
    return bakeFrame(g.outline(), 9, 9);
  });
}

registerWorldLayer("above", (ctx, state) => {
  const now = gameNow();
  for (const hz of hazardList(state)) {
    const b = hz.boulder;
    if (!b || hz.fired || now < b.launchAt) continue;
    if (!b.x) [b.x, b.y] = centerOf(b.from);
    const t = Math.min(1, (now - b.launchAt) / (hz.fireAt - b.launchAt));
    const x = b.x + (hz.x - b.x) * t, y = b.y - 40 * (1 - t) + (hz.y - b.y) * t - Math.sin(t * Math.PI) * BOULDER_ARC;
    drawFrame(ctx, boulderFrame(), Math.round(x), Math.round(y));
  }
});

// --- sprites ---------------------------------------------------------------

const FUR_BEAR = ramp("#251814", "#432c20", "#68452f", "#8c6243", "#b48a60");
const FUR_HORNED = ramp("#2a1a1c", "#4d2f2a", "#784a3a", "#a36c50", "#cb9a74");
const MANE_HORNED = ramp("#17121a", "#2a2028", "#43333a", "#645050", "#8a7068");
const FUR_PANTHER = ramp("#0b0c16", "#161829", "#242943", "#3b4468", "#6b78a4");
const CHITIN = ramp("#1a0e1c", "#34182c", "#572842", "#85425c", "#c27c86");
const APE_FUR = ramp("#1b2226", "#2f3b3e", "#4a5a58", "#6d7f76", "#a3b3a0");
const APE_SKIN = ramp("#2c2628", "#4b4040", "#6d5d58", "#8f7d72");
const CLAW = col("#efe6cc"), MAW = col("#7a2030"), TONGUE = col("#c8505a");

// A leg or arm through `points`, lit along its leading edge.
function beastLimb(g, points, r, shade, thick) {
  for (let i = 0; i + 1 < points.length; i++) {
    g.line(...points[i], ...points[i + 1], r[shade], thick);
    g.line(points[i][0] - (thick >> 1), points[i][1], points[i + 1][0] - (thick >> 1), points[i + 1][1], r[Math.min(4, shade + 1)], 1);
  }
}

function clawMarks(g, x, y, n, dx, dy) {
  for (let i = 0; i < n; i++) g.line(x + i * 2, y, x + i * 2 + dx, y + dy, CLAW);
}

// A curved horn from (x, y), swinging out by `s` and up or forward.
function curvedHorn(g, x, y, s, len, lift, r) {
  let px = x, py = y;
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    const nx = x + s * len * Math.sin(t * 1.9), ny = y - lift * t * t + (1 - t) * t * 6;
    g.line(px, py, nx, ny, r[t < 0.35 ? 1 : t < 0.8 ? 2 : 3], t < 0.4 ? 4 : t < 0.75 ? 3 : 2);
    if (t < 0.7) g.px(nx, ny - 1, r[3]);
    px = nx;
    py = ny;
  }
  g.px(px, py, WHITE);
}

const HORN_RAMP = ramp("#5a4438", "#94785c", "#cdb48c", "#f3e6c2");

function paintBear(g, dir, a) {
  const r = FUR_BEAR, cx = 34, foot = 50;
  const run = a.state === "move", rear = a.state === "windup", hit = a.state === "strike";
  const swing = run ? Math.sin(a.ph) : 0, bob = run ? Math.round(Math.abs(Math.cos(a.ph)) * 1.6) : a.state === "idle" ? (a.n > 1 ? 1 : 0) : 0;
  const muzzle = ramp("#7a5638", "#a97e56", "#d2ab7c");
  const face = (x, y, side) => {
    for (const s of side ? [-1] : [-1, 1]) {
      g.ball(x + s * 6, y - 6, 3.4, 3.2, r.slice(0, 4));
      g.ball(x + s * 6, y - 5.4, 1.6, 1.5, [r[0], muzzle[0]]);
    }
    if (side) g.ball(x + 2, y - 7, 3.2, 3, r.slice(1));
    g.ball(x, y, 8.6, 7.6, r, 0.3, 9);
    const mx = side ? x + 7 : x, open = rear || hit;
    g.ball(mx, y + 3, side ? 5 : 4.8, 3.6, muzzle, 0.1);
    g.rect(side ? mx + 3 : mx - 2, y, side ? 3 : 4, 2, INK);
    if (open) {
      g.rect(side ? mx - 3 : mx - 3, y + 4, side ? 7 : 6, 4, MAW);
      g.rect(side ? mx - 1 : mx - 1, y + 6, 3, 1, TONGUE);
      for (const k of side ? [-2, 3] : [-3, 2]) g.rect(mx + k, y + 4, 1, 2, WHITE);
    } else g.rect(side ? mx : mx - 1, y + 4, 3, 1, r[0]);
    for (const ex of side ? [2] : [-4, 2]) {
      g.rect(x + ex, y - 2, 2, 2, INK);
      g.px(x + ex + (ex < 0 ? 1 : 0), y - 2, open ? EYE_RED : EYE_GLOW);
      if (open) g.rect(x + ex - 1, y - 4, 4, 1, r[0]);
    }
  };

  if (dir === "right") {
    if (rear) {
      // Up on its hind legs, paws high.
      const top = foot - 42 - a.n;
      beastLimb(g, [[cx - 8, foot - 10], [cx - 9, foot - 2]], r, 0, 7);
      beastLimb(g, [[cx + 1, foot - 10], [cx + 2, foot - 2]], r, 2, 7);
      clawMarks(g, cx + 3, foot - 1, 3, 2, 0);
      beastLimb(g, [[cx + 3, top + 18], [cx + 14, top + 13], [cx + 19, top + 5]], r, 1, 6);
      g.ball(cx - 5, foot - 15, 12, 12, r, 0.35, 2);
      g.ball(cx - 1, foot - 26, 11, 13, r, 0.35, 5);
      g.ball(cx + 4, foot - 22, 5, 9, [r[2], r[3], r[3], r[4]], 0.3, 6);
      face(cx + 6, top + 3, true);
      beastLimb(g, [[cx + 1, top + 17], [cx + 13, top + 20], [cx + 21, top + 12]], r, 2, 7);
      clawMarks(g, cx + 19, top + 9, 3, 2, -4);
      clawMarks(g, cx + 17, top + 3, 3, 2, -4);
      return;
    }
    const by = foot - 18 + bob;
    [[-13, 0], [9, Math.PI], [-9, Math.PI * 0.9], [14, Math.PI * 1.9]].forEach(([lx, ph], i) => {
      const far = i < 2, step = run ? Math.sin(a.ph + ph) * 5 : 0, lift = run ? Math.max(0, Math.cos(a.ph + ph)) * 3 : 0;
      if (hit && i === 3) return;
      beastLimb(g, [[cx + lx, by + 5], [cx + lx + step * 0.6, foot - 6 - lift * 0.5], [cx + lx + step, foot - 2 - lift]], r, far ? 0 : 1, 7);
      g.rect(cx + lx + step - 2, foot - 2 - lift, 8, 2, r[far ? 0 : 1]);
      if (!far) clawMarks(g, cx + lx + step + 3, foot - 1 - lift, 2, 1, 0);
    });
    g.ball(cx - 18, by - 2, 2.6, 2.4, r.slice(0, 3));
    g.ball(cx - 5, by, 15, 10.4, r, 0.35, 2);
    g.ball(cx + 7, by - 2, 11.4, 11.6, r, 0.35, 5);
    for (let i = 0; i < 9; i++) g.line(cx + 1 + i * 1.7, by - 11 + Math.abs(i - 4) * 0.7, cx - 1 + i * 1.7, by - 14 + Math.abs(i - 4) * 0.8, r[i % 2 ? 3 : 1]);
    g.ball(cx - 4, by + 7, 11, 3, [r[0], r[1]]);
    if (hit) {
      beastLimb(g, [[cx + 11, by + 2], [cx + 20, by + 1], [cx + 27, by + 7]], r, 2, 7);
      clawMarks(g, cx + 26, by + 9, 3, 3, 4);
    }
    face(cx + 18 + (hit ? 2 : 0), by - 3 + (hit ? 2 : 0) + (a.state === "idle" && a.n === 3 ? 2 : 0), true);
    return;
  }

  const back = dir === "up", up = rear ? 11 + a.n : 0;
  const by = foot - 17 + bob;
  for (const s of [-1, 1]) {
    const lift = run ? Math.max(0, swing * s) * 3 : 0;
    beastLimb(g, [[cx + s * 8, by + 5], [cx + s * 9, foot - 3 - lift]], r, s < 0 ? 2 : 1, 7);
    g.rect(cx + s * 9 - 4, foot - 2 - lift, 8, 2, r[1]);
    if (!back) clawMarks(g, cx + s * 9 - 3, foot - 1 - lift, 3, 0, 1);
  }
  g.ball(cx, by - up * 0.4, 14, 12 + up * 0.35, r, 0.35, 2);
  if (rear) g.ball(cx, by - 11, 13, 12, r, 0.35, 5);
  if (!back) g.ball(cx, by + 1 - up * 0.6, 7.6, 7.4 + up * 0.3, [r[2], r[3], r[3], r[4]], 0.3, 6);
  const arm = (s) => {
    if (rear) {
      beastLimb(g, [[cx + s * 11, by - 16], [cx + s * 20, by - 20], [cx + s * 21, by - 31 - a.n]], r, s < 0 ? 2 : 1, 7);
      clawMarks(g, cx + s * 21 - 3, by - 34 - a.n, 3, 0, -4);
    } else if (hit) {
      beastLimb(g, [[cx + s * 11, by - 4], [cx + s * 15, by + 6], [cx + s * 8, by + 14]], r, s < 0 ? 2 : 1, 7);
      if (!back) clawMarks(g, cx + s * 8 - 3, by + 16, 3, 0, 4);
    }
  };
  if (back) {
    arm(-1);
    arm(1);
    g.ball(cx, by + 6, 2.8, 2.6, r.slice(0, 3));
    const hy = by - 13 - up;
    for (const s of [-1, 1]) g.ball(cx + s * 6, hy - 5, 3.4, 3.2, r.slice(0, 4));
    g.ball(cx, hy, 8.4, 7, r, 0.3, 9);
    g.ball(cx, by - 7 - up * 0.6, 12, 7, r, 0.35, 4);
    return;
  }
  face(cx, by - 9 - up + (hit ? 5 : 0), false);
  arm(-1);
  arm(1);
}

function paintHornedBeast(g, dir, a) {
  const r = FUR_HORNED, m = MANE_HORNED, cx = 36, foot = 49;
  const run = a.state === "move", low = a.state === "windup", hit = a.state === "strike";
  const bob = run ? Math.round(Math.sin(a.ph * 2) * 1.2) : a.state === "idle" ? (a.n > 1 ? 1 : 0) : 0;
  const by = foot - 18 + bob;
  const eye = low || hit ? EYE_RED : col("#ffb04a");
  if (dir === "right") {
    [[-15, 0], [8, Math.PI], [-11, Math.PI * 0.35], [13, Math.PI * 1.35]].forEach(([lx, ph], i) => {
      const far = i < 2;
      const paw = low && i === 3 ? (a.n ? -5 : 1) : 0;
      const step = run ? Math.sin(a.ph + ph) * 6 : hit ? (lx > 0 ? 6 : -5) : paw, lift = run ? Math.max(0, Math.cos(a.ph + ph)) * 3 : paw < 0 ? 2 : 0;
      beastLimb(g, [[cx + lx, by + 6], [cx + lx + step * 0.4 + 1, foot - 8 - lift * 0.5], [cx + lx + step, foot - 3 - lift]], r, far ? 0 : 1, 5);
      g.rect(cx + lx + step - 2, foot - 3 - lift, 6, 3, INK);
      g.rect(cx + lx + step - 2, foot - 3 - lift, 6, 1, far ? m[2] : HORN_RAMP[1]);
    });
    const wag = Math.sin(a.ph) * 2;
    g.line(cx - 20, by - 5, cx - 25, by + 1 + wag, r[1], 2);
    g.ball(cx - 25, by + 4 + wag, 2.2, 3.4, m.slice(0, 3), 0.4);
    g.ball(cx - 8, by - 1, 14, 9.6, r, 0.3, 2);
    for (let i = 0; i < 5; i++) g.line(cx - 16 + i * 4, by - 6 + (i % 2) * 2, cx - 15 + i * 4, by + 2 + (i % 2) * 2, r[1]); // brindle
    // The hump, shaggy from crown to chest.
    g.ball(cx + 7, by - 4, 13, 13, m, 0.55, 5);
    for (let i = 0; i < 13; i++) {
      const x = cx - 4 + i * 1.9, h = 16 - Math.abs(i - 5) * 0.9;
      g.line(x, by - h, x - 2, by - h - 3 - (i % 2), m[i % 3 ? 1 : 3]);
    }
    for (let i = 0; i < 8; i++) g.line(cx + 2 + i * 2, by + 7 - (i % 2), cx + 1 + i * 2, by + 11 + (i % 3), m[i % 2 ? 1 : 2]);
    const hx = cx + 20 + (hit ? 3 : 0), hy = by - 2 + (low ? 7 : hit ? 4 : 0) + (a.state === "idle" && a.n === 3 ? 2 : 0);
    curvedHorn(g, hx - 1, hy - 4, 1, 13, low ? 3 : 9, HORN_RAMP.map((c) => scaleColor(c, 0.72)));
    g.ball(hx, hy, 7.4, 7, r, 0.3, 7);
    g.ball(hx + 6, hy + 3, 5, 4.4, r.slice(1), 0.1);
    g.rect(hx + 9, hy + 2, 2, 2, INK);
    g.rect(hx + 5, hy + 6, 5, 1, r[0]);
    g.poly([[hx + 6, hy - 1], [hx + 11, hy - 9], [hx + 9, hy + 1]], HORN_RAMP[2]); // the short one on its nose
    g.line(hx + 7, hy - 1, hx + 10, hy - 8, HORN_RAMP[3]);
    g.rect(hx + 1, hy - 2, 3, 2, INK);
    g.rect(hx + 2, hy - 2, 2, 1, eye);
    g.ball(hx - 3, hy - 5, 4.4, 3.4, m, 0.5, 3);
    curvedHorn(g, hx - 4, hy - 3, 1, 16, low ? 2 : 10, HORN_RAMP);
    if (low) for (let i = 0; i < 3; i++) g.rect(hx + 12 + i * 3 + a.n * 2, hy + 3 - i, 2, 2, col(i ? "#d8d6e0" : "#f4f2f8"));
    return;
  }
  const back = dir === "up", step = run ? Math.sin(a.ph) : 0;
  for (const s of [-1, 1]) {
    const lift = Math.max(0, step * s) * 3;
    beastLimb(g, [[cx + s * 8, by + 6], [cx + s * 8, foot - 4 - lift]], r, s < 0 ? 2 : 1, 5);
    g.rect(cx + s * 8 - 3, foot - 3 - lift, 6, 3, INK);
    g.rect(cx + s * 8 - 3, foot - 3 - lift, 6, 1, HORN_RAMP[1]);
  }
  const hy = by - (back ? 11 : 1) + (low ? 6 : hit ? 3 : 0);
  if (back) {
    for (const s of [-1, 1]) curvedHorn(g, cx + s * 6, hy, s, 14, 10, HORN_RAMP);
    g.ball(cx, by - 8, 14, 11, m, 0.55, 5);
    g.ball(cx, by, 12, 11, r, 0.3, 2);
    for (let i = 0; i < 4; i++) g.line(cx - 7 + i * 4, by - 4, cx - 6 + i * 4, by + 3, r[1]);
    const wag = Math.sin(a.ph) * 2;
    g.line(cx, by, cx + wag, by + 9, r[1], 2);
    g.ball(cx + wag, by + 11, 2.2, 3, m.slice(0, 3), 0.4);
    return;
  }
  g.ball(cx, by - 5, 15, 13, m, 0.55, 5);
  for (let i = 0; i < 12; i++) g.line(cx - 12 + i * 2.2, by - 14 + Math.abs(i - 5.5) * 0.9, cx - 13 + i * 2.3, by - 18 + Math.abs(i - 5.5) * 1.1, m[i % 3 ? 1 : 3]);
  for (let i = 0; i < 9; i++) g.line(cx - 8 + i * 2, by + 6, cx - 8 + i * 2, by + 9 + (i % 3), m[i % 2 ? 1 : 2]);
  for (const s of [-1, 1]) curvedHorn(g, cx + s * 6, hy - 5, s, 15, low ? 3 : 10, HORN_RAMP);
  g.ball(cx, hy, 8, 8, r, 0.3, 7);
  g.ball(cx, hy + 6, 5.6, 4.4, r.slice(1), 0.1);
  g.rect(cx - 3, hy + 5, 2, 2, INK);
  g.rect(cx + 2, hy + 5, 2, 2, INK);
  g.rect(cx - 2, hy + 9, 5, 1, r[0]);
  g.poly([[cx - 2, hy + 3], [cx + 0.5, hy - 6], [cx + 3, hy + 3]], HORN_RAMP[2]);
  g.line(cx, hy + 2, cx, hy - 4, HORN_RAMP[3]);
  for (const s of [-1, 1]) {
    g.rect(cx + (s < 0 ? -6 : 4), hy - 2, 3, 2, INK);
    g.rect(cx + (s < 0 ? -5 : 4), hy - 2, 2, 1, eye);
  }
  g.ball(cx, hy - 6, 6, 3.2, m, 0.5, 3);
  if (low) for (const s of [-1, 1]) g.rect(cx + s * (6 + a.n * 2), hy + 8 + a.n, 2, 2, col("#f4f2f8"));
}

function paintGiantSpider(g, dir, a) {
  const r = CHITIN, cx = 40, side = dir === "right";
  const rear = a.state === "windup", hit = a.state === "strike";
  const by = 30 + (rear ? 2 : hit ? -2 : 0) + (a.state === "idle" ? Math.round(Math.sin(a.ph) * 1.1) : 0);
  // Eight legs, banded and bristling, stepping in two sets of four.
  for (const s of [-1, 1]) {
    for (let i = 3; i >= 0; i--) {
      const step = a.state === "move" ? Math.sin(a.ph + i * Math.PI + (s > 0 ? Math.PI : 0)) : 0;
      const lift = Math.max(0, step) * 5, raise = rear && i === 0 ? 15 + a.n * 2 : 0;
      const hx = cx + s * (6 + i), hy = by - 1 + i * 1.6;
      const kx = cx + s * (17 + [1, 4, 4, 1][i]), ky = by - 14 + i * 5 - lift - raise * 0.7;
      const fx = cx + s * (20 + [2, 12, 11, 4][i]) + step * 2.4, fy = 44 + [-1, -2, 3, 7][i] - lift - raise * 2;
      g.line(hx, hy, kx, ky, r[1], 4);
      g.line(hx, hy - 1, kx, ky - 1, r[3], 1);
      g.line(kx, ky, fx, fy, r[2], 3);
      g.line(kx, ky, fx, fy, r[1], 1);
      for (const t of [0.3, 0.62]) g.rect(kx + (fx - kx) * t - 1, ky + (fy - ky) * t - 1, 3, 2, col("#d98a5a"));
      for (const t of [0.2, 0.5, 0.8]) g.px(kx + (fx - kx) * t + s * 2, ky + (fy - ky) * t - 1, r[4]);
      g.rect(kx - 1, ky - 2, 3, 2, r[4]);
      g.px(fx, fy + 1, INK);
    }
  }
  const abdomen = (x, y) => {
    g.ball(x, y, 15.5, 13, r, 0.45, 3);
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * Math.PI * 2;
      g.line(x + Math.cos(t) * 14, y + Math.sin(t) * 11.6, x + Math.cos(t) * 16.5, y + Math.sin(t) * 14 - 1, r[i % 2 ? 1 : 3]);
    }
    // A mark like something screaming.
    g.stamp(x - 5, y - 7, ["..mmmmmm...", ".mmmmmmmm..", "mm..mm..mm.", "mm..mm..mm.", ".mmmmmmmm..", "..mm..mm...", "...m..m....", "...mmmm....", "....mm....."], { m: col("#e8b04a") });
  };
  const eyes = (list) => {
    const c = col(rear ? "#f4ffb0" : "#a8e05a");
    for (const [x, y, s] of list) {
      g.rect(x, y, s, s, INK);
      g.rect(x, y, Math.max(1, s - 1), Math.max(1, s - 1), c);
    }
  };
  if (side) {
    abdomen(cx - 10, by - 6);
    g.ball(cx + 9, by + 1, 9, 7.4, r, 0.35, 5);
    eyes([[cx + 13, by - 3, 3], [cx + 9, by - 5, 2], [cx + 16, by + 1, 2], [cx + 7, by - 1, 2], [cx + 12, by + 1, 1]]);
    for (const [x, k] of [[13, 0], [17, 1]]) {
      g.line(cx + x, by + 6, cx + x + 2, by + 11 + (rear ? 2 : 0), BONE[2 + k], 2);
      g.px(cx + x + 2, by + 12 + (rear ? 2 : 0), col("#a8e05a"));
    }
  } else if (dir === "up") {
    g.ball(cx, by + 2, 9, 7, r, 0.35, 5);
    abdomen(cx, by - 5);
  } else {
    abdomen(cx, by - 9);
    g.ball(cx, by + 2, 10, 7.6, r, 0.35, 5);
    eyes([[cx - 5, by, 3], [cx + 2, by, 3], [cx - 8, by - 2, 2], [cx + 6, by - 2, 2], [cx - 3, by - 3, 2], [cx + 1, by - 3, 2], [cx - 6, by + 4, 1], [cx + 5, by + 4, 1]]);
    for (const s of [-1, 1]) {
      g.line(cx + s * 3, by + 7, cx + s * (rear ? 5 : 3), by + 12, BONE[3], 2);
      g.rect(cx + s * (rear ? 5 : 3), by + 13, 1, rear ? 3 : 1, col("#a8e05a"));
    }
  }
}

function paintPanther(g, dir, a) {
  const r = FUR_PANTHER, cx = 32, foot = 34;
  const run = a.state === "move", low = a.state === "windup", hit = a.state === "strike";
  const bob = run ? Math.round(Math.sin(a.ph * 2)) : low ? 4 : hit ? -3 : a.state === "idle" ? (a.n > 1 ? 1 : 0) : 0;
  const by = foot - 13 + bob, glow = col(low || hit ? "#f6ff8a" : "#b8e04a");
  const rosettes = (list) => {
    for (const [x, y] of list) {
      g.px(x, y, r[0]);
      g.px(x + 2, y, r[0]);
      g.px(x + 1, y - 1, r[0]);
      g.px(x + 1, y, r[3]);
    }
  };
  const tail = (x, y, s) => {
    const wag = Math.sin(a.ph + 1) * 2;
    let px = x, py = y;
    for (let i = 1; i <= 14; i++) {
      const nx = x + s * i * 1.05, ny = y + Math.sin(i / 3.2) * 4 - (i > 9 ? (i - 9) * 1.5 : 0) + (wag * i) / 14;
      g.line(px, py, nx, ny, r[i > 11 ? 1 : 2], 2);
      g.px(nx, ny - 1, r[3]);
      px = nx;
      py = ny;
    }
  };
  if (dir === "right") {
    [[-11, 0], [8, Math.PI], [-8, Math.PI * 0.4], [11, Math.PI * 1.4]].forEach(([lx, ph], i) => {
      const far = i < 2, front = lx > 0;
      const step = run ? Math.sin(a.ph + ph) * 7 : hit ? (front ? 9 : -8) : low ? (front ? 4 : -3) : 0;
      const lift = run ? Math.max(0, Math.cos(a.ph + ph)) * 3 : hit ? (front ? 5 : 2) : 0;
      beastLimb(g, [[cx + lx, by + 2], [cx + lx + step * 0.35 + (front ? 0 : -2), (by + foot) / 2 + 1], [cx + lx + step, foot - 2 - lift]], r, far ? 0 : 1, 3);
      g.rect(cx + lx + step - 1, foot - 1 - lift, 5, 1, r[far ? 0 : 2]);
      if (hit && front) clawMarks(g, cx + lx + step + 3, foot - 1 - lift, 2, 2, 1);
    });
    tail(cx - 15, by - 2, -1);
    g.ball(cx - 9, by - 1, 7.6, 6.2, r, 0.25, 2);
    g.ball(cx, by, 12, 5, r, 0.25, 3);
    g.ball(cx + 9, by - 1 + (low ? 2 : 0), 7, 6, r, 0.25, 4);
    g.line(cx - 6, by + 4, cx + 5, by + 4, r[1]);
    rosettes([[cx - 12, by - 2], [cx - 7, by - 3], [cx - 3, by], [cx + 1, by - 3], [cx + 6, by - 1], [cx - 8, by + 2]]);
    const hx = cx + 17 + (hit ? 3 : 0), hy = by - 5 + (low ? 4 : hit ? 1 : 0);
    g.ball(hx - 3, hy - 4, 2, 2.4, r.slice(0, 3));
    g.ball(hx, hy, 5.2, 4.6, r, 0.2, 7);
    g.ball(hx + 1, hy - 4.6, 2, 2.2, r.slice(1, 4));
    g.ball(hx + 4.4, hy + 1.6, 3.2, 2.4, r.slice(2));
    g.rect(hx + 7, hy, 1, 2, col("#a8707a"));
    g.rect(hx + 1, hy - 1, 3, 2, INK);
    g.rect(hx + 2, hy - 1, 2, low || hit ? 2 : 1, glow);
    if (low || hit) {
      g.rect(hx + 2, hy + 3, 6, 3, MAW);
      g.rect(hx + 3, hy + 3, 1, 2, WHITE);
      g.rect(hx + 6, hy + 3, 1, 2, WHITE);
    } else g.rect(hx + 3, hy + 3, 4, 1, r[0]);
    return;
  }
  const back = dir === "up", step = run ? Math.sin(a.ph) : 0;
  if (!back) tail(cx + 5, by - 4, 1);
  for (const s of [-1, 1]) {
    const lift = Math.max(0, step * s) * 3;
    beastLimb(g, [[cx + s * 5, by + 3], [cx + s * (low ? 8 : 5), foot - 2 - lift]], r, s < 0 ? 2 : 1, 3);
    g.rect(cx + s * (low ? 8 : 5) - 2, foot - 1 - lift, 5, 1, r[3]);
    if (hit) {
      beastLimb(g, [[cx + s * 6, by - 2], [cx + s * 12, by - 6]], r, 2, 3);
      clawMarks(g, cx + s * 12 - 1, by - 8, 2, s, -2);
    }
  }
  g.ball(cx, by - (back ? 1 : 3), 7.4, 8, r, 0.25, 2);
  if (back) {
    const hy = by - 10 + (low ? 2 : 0);
    for (const s of [-1, 1]) g.ball(cx + s * 4, hy - 4, 2.2, 2.4, r.slice(0, 3));
    g.ball(cx, hy, 5.6, 4.8, r, 0.2, 7);
    g.ball(cx, by - 1, 7, 7.4, r, 0.25, 2);
    rosettes([[cx - 5, by - 4], [cx + 1, by - 5], [cx - 2, by - 1], [cx + 3, by], [cx - 5, by + 2]]);
    tail(cx, by + 3, 1);
    return;
  }
  const hy = by - 5 + (low ? 4 : hit ? 1 : 0);
  for (const s of [-1, 1]) {
    g.ball(cx + s * 4.6, hy - 4.4, 2.4, 2.8, r.slice(0, 4));
    g.px(cx + s * 5 - (s > 0 ? 1 : 0), hy - 5, col("#a8707a"));
  }
  g.ball(cx, hy, 6.4, 5.2, r, 0.2, 7);
  g.ball(cx, hy + 2.6, 3.4, 2.6, r.slice(2));
  g.rect(cx - 1, hy + 1, 2, 1, col("#a8707a"));
  for (const x of [-5, 2]) {
    g.rect(cx + x, hy - 2, 3, 2, INK);
    g.rect(cx + x + (x < 0 ? 1 : 0), hy - 2, 2, low || hit ? 2 : 1, glow);
  }
  if (low || hit) {
    g.rect(cx - 3, hy + 3, 6, 3, MAW);
    for (const x of [-3, 2]) g.rect(cx + x, hy + 3, 1, 2, WHITE);
  } else g.rect(cx - 1, hy + 4, 2, 1, r[0]);
}

function paintGreatApe(g, dir, a) {
  const r = APE_FUR, k = APE_SKIN, cx = 34, foot = 50, side = dir === "right", back = dir === "up";
  const run = a.state === "move", up = a.state === "windup", hit = a.state === "strike";
  const sway = run ? Math.sin(a.ph) : 0, bob = run ? Math.round(Math.abs(Math.cos(a.ph)) * 2) : a.state === "idle" ? (a.n > 1 ? 1 : 0) : up ? -3 : 3;
  const by = foot - 21 + bob, stone = ramp("#3a4044", "#5b6466", "#838d86", "#b0b8a6");
  const fist = (x, y) => {
    g.ball(x, y, 5.2, 4.8, stone, 0.5, 3);
    g.rect(x - 3, y - 3, 3, 1, col("#7fa05a"));
    g.line(x + 1, y - 2, x + 2, y + 2, stone[0]);
  };
  const lean = side ? 5 : 0;
  for (const s of [-1, 1]) {
    const lift = run ? Math.max(0, sway * s) * 3 : 0, x = cx - lean + s * (side ? 5 : 7);
    beastLimb(g, [[x, by + 10], [x + s * 2, foot - 3 - lift]], r, s < 0 ? 1 : 0, 6);
    g.rect(x + s * 2 - 3, foot - 2 - lift, side ? 9 : 7, 2, k[2]);
  }
  const arm = (s) => {
    const far = side && s < 0, shade = far ? 0 : s < 0 ? 2 : 1;
    const sx = cx + (side ? 3 : 0) + s * (side ? 3 : 13), sy = by - 4;
    let elbow, hand;
    if (up) [elbow, hand] = [[sx + s * (side ? 2 : 6), sy - 13], [cx + s * (side ? 3 : 8) + (side ? 5 : 0), sy - 24 - a.n]];
    else if (hit) [elbow, hand] = [[sx + s * 3 + lean, sy + 12], [cx + s * 9 + lean * 2, foot - 4]];
    else [elbow, hand] = [[sx + s * (side ? 2 : 5) + (side ? 4 : 0), sy + 10], [sx + s * (side ? 5 : 4) + (side ? 8 : 0) + sway * s * (side ? 5 : 1.5), foot - 5 - (run ? Math.max(0, -sway * s) * 4 : 0)]];
    beastLimb(g, [[sx, sy], elbow, hand], r, shade, 7);
    fist(...hand);
  };
  if (side) arm(-1);
  else if (back || up) {
    arm(-1);
    arm(1);
  }
  g.ball(cx - lean, by + 6, 10, 9, r, 0.35, 2);
  g.ball(cx + (side ? 1 : 0), by - 3, side ? 13 : 15, 12, r, 0.4, 5);
  if (back || side) { // the silver saddle
    const sx = cx - (side ? 7 : 0);
    g.ball(sx, by - 2, side ? 6 : 9, 8, ramp("#5d6f6c", "#87998f", "#b4c4b4", "#dbe6d6"), 0.5, 8);
  } else {
    g.ball(cx - 5, by - 3, 5, 5, k, 0.1);
    g.ball(cx + 5, by - 3, 5, 5, k, 0.1);
    g.line(cx, by - 7, cx, by + 3, k[0]);
  }
  for (const [x, y] of [[-8, -11], [5, -12], [9, -7]]) g.rect(cx + x - (side ? 3 : 0), by + y, 3, 2, col(back || side ? "#7fa05a" : "#5d7f45")); // moss
  const hx = cx + (side ? 11 : 0), hy = by - 13 + (hit ? 6 : 0);
  g.poly([[hx - 5, hy - 4], [hx - (side ? 2 : 0), hy - 12], [hx + 5, hy - 4]], r[2]);
  g.ball(hx, hy, 7, 7, r, 0.35, 9);
  if (!back) {
    const ox = side ? 3 : 0;
    g.ball(hx + ox, hy + 1, 5, 5, k, 0.1);
    g.ball(hx + ox, hy + 4, 4.6, 3, k.slice(1), 0.1);
    g.rect(hx + ox - 5, hy - 3, side ? 9 : 10, 2, k[0]);
    for (const ex of side ? [1] : [-4, 2]) {
      g.rect(hx + ox + ex, hy - 1, 2, 2, INK);
      g.px(hx + ox + ex + (ex < 0 ? 1 : 0), hy - 1, up || hit ? EYE_RED : EYE_GLOW);
    }
    g.px(hx + ox - 1, hy + 2, INK);
    g.px(hx + ox + 1, hy + 2, INK);
    if (up || hit) {
      g.rect(hx + ox - 3, hy + 4, 7, 4, MAW);
      for (const x of [-3, 3]) g.rect(hx + ox + x, hy + 4, 1, 3, WHITE);
    } else g.rect(hx + ox - 2, hy + 5, 5, 1, k[0]);
  }
  if (side) arm(1);
  else if (!back && !up) {
    arm(-1);
    arm(1);
  }
}

Object.assign(MONSTER_SPRITES, {
  bear: { w: 68, h: 54, ax: 33, ay: 50, shadow: 19, moveMs: 95, idleMs: 380, paint: paintBear },
  horned_beast: { w: 74, h: 54, ax: 36, ay: 49, shadow: 20, moveMs: 80, idleMs: 340, paint: paintHornedBeast },
  giant_spider: { w: 82, h: 56, ax: 40, ay: 48, shadow: 24, moveMs: 62, idleMs: 300, paint: paintGiantSpider },
  panther: { w: 64, h: 38, ax: 32, ay: 34, shadow: 14, moveMs: 62, idleMs: 320, paint: paintPanther },
  great_ape: { w: 68, h: 56, ax: 34, ay: 50, shadow: 19, moveMs: 110, idleMs: 380, paint: paintGreatApe },
});
