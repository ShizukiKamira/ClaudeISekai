// ---------------------------------------------------------------------------
// Kelish, the Elder Wood: the tree the town's stories are about, and lord of
// the Dense Forest. Slow, and dangerous at any distance, but every blow shows
// where it will land. Its numbers are in BOSSES (data.js).
// ---------------------------------------------------------------------------

const ROOT_LINE_LEN = 470;
const CAGE_RADIUS = 82; // px from the middle of a cage to its bars
const THORN_FAN = 0.62; // radians either side of the aim

function snaredByRoots(ms) {
  return (state) => applyStatus(state, state.player, "root", { ms });
}

// Roots along each of `angles`, out from Kelish itself.
function kelishRootLines(state, boss, angles, delay) {
  const wave = {};
  for (const angle of angles) {
    bossHazard(state, boss, {
      wave, shape: "line", len: ROOT_LINE_LEN, w: 34, angle, delay, mult: 0.95, fx: "roots", lingerMs: 520, color: "#c98a3c",
      text: "Roots burst up beneath you!", onHit: snaredByRoots(500),
    });
  }
  bossAfter(boss, delay, () => {
    playSound("break");
    triggerShake(state, 180, 4);
  });
}

function kelishThornRain(state, boss, x, y, delay = 950) {
  spawnHazard(state, { shape: "circle", x, y, r: 46, delay, source: boss, mult: 0.7, fx: "roots", lingerMs: 480, color: "#c98a3c", text: "Thorns erupt beneath you!" });
}

BOSS_LOGIC.kelish = {
  wakeText: "The oldest tree opens its eyes. Kelish wakes!",
  phases: [0.75, 0.5, 0.25],
  gapMs: (b) => [1000, 850, 650, 480][b.phase],
  onPhase(state, boss, phase) {
    playSound("boss_roar");
    triggerShake(state, 600, 6);
    bossCommit(boss, 800, 1700);
    flashWorld(state, ["The forest answers Kelish.", "Kelish tears its roots from the ground!", "The Elder Wood rages! Mind your feet!"][phase - 1], 2400);
    bossHazard(state, boss, { shape: "circle", r: 96, delay: 800, mult: 0.7, fx: "slam", lingerMs: 380, text: "Kelish heaves you away!" });
    bossAfter(boss, 820, () => {
      if (countCalled(state, boss) < 5) bossCall(state, boss, "sapling", phase === 1 ? 2 : 3, boss.enemy.level - 2);
    });
    if (phase === 2) boss.moveSpeed = boss.enemy.speed * 1.5;
    if (phase === 3) boss.nextRainAt = gameNow() + 3000;
  },
  always(state, boss, now) {
    if (boss.phase < 3 || now < boss.nextRainAt) return;
    boss.nextRainAt = now + 3600;
    kelishThornRain(state, boss, ...centerOf(state.player));
  },
  attacks: [
    {
      id: "slam", weight: 6, when: (s, b, d) => d < 125,
      start(state, boss) {
        const windup = boss.phase >= 2 ? 760 : 820;
        bossCommit(boss, windup, windup + 1050);
        bossHazard(state, boss, {
          shape: "circle", r: 106, delay: windup, mult: 1.25, fx: "slam", lingerMs: 420, text: "Kelish brings both arms down on you!",
          onFire: (s) => { playSound("explosion"); triggerShake(s, 300, 6); },
        });
        if (boss.phase >= 1) bossHazard(state, boss, { shape: "ring", r: 106, maxR: 270, speed: 150, w: 16, delay: windup + 240, mult: 0.55, color: "#c98a3c", text: "The ground rolls under you!" });
      },
    },
    {
      id: "root_lines", weight: 5,
      start(state, boss) {
        const aim = angleToPlayer(state, boss), step = 0.44, delay = 880;
        const reach = boss.phase >= 2 ? 2 : 1, first = [], between = [];
        for (let i = -reach; i <= reach; i++) first.push(aim + i * step);
        kelishRootLines(state, boss, first, delay);
        if (boss.phase === 0) {
          bossCommit(boss, delay, delay + 900);
          return;
        }
        // Then the gaps between them. Outside the fan stays safe both times.
        for (let i = -reach + 0.5; i < reach; i++) between.push(aim + i * step);
        bossAfter(boss, delay - 100, () => kelishRootLines(state, boss, between, delay));
        bossCommit(boss, delay * 2 - 100, delay * 2 + 800);
      },
    },
    {
      // Bars first, then the floor of the cage: slip out between them early, or
      // wait them out and step clear.
      id: "cage", weight: 4, when: (s, b, d) => d > 90,
      start(state, boss) {
        const [x, y] = leadPoint(state, 160), spin = Math.random() * Math.PI, wave = {};
        for (let i = 0; i < 6; i++) {
          const a = spin + (i * Math.PI) / 3;
          spawnHazard(state, {
            wave, shape: "circle", x: x + Math.cos(a) * CAGE_RADIUS, y: y + Math.sin(a) * CAGE_RADIUS, r: 25, delay: 760, source: boss, mult: 0.6,
            fx: "roots", lingerMs: 420, color: "#c98a3c", text: "A cage of roots closes on you!", onHit: snaredByRoots(350),
          });
        }
        spawnHazard(state, { shape: "circle", x, y, r: 54, delay: 1640, source: boss, mult: 1.1, fx: "roots", lingerMs: 520, text: "The cage crushes shut on you!" });
        bossAfter(boss, 760, () => playSound("break"));
        bossAfter(boss, 1640, () => { playSound("explosion"); triggerShake(state, 220, 5); });
        bossCommit(boss, 760, boss.phase >= 2 ? 1700 : 2400);
      },
    },
    {
      id: "thorn_volley", weight: 4, when: (s, b, d) => d > 110,
      start(state, boss) {
        const waves = [3, 3, 4, 5][boss.phase], volley = { safeUntil: 0 };
        let aim = angleToPlayer(state, boss);
        bossCommit(boss, 680, 680 + waves * 380 + 800);
        for (let w = 0; w < waves; w++) {
          bossAfter(boss, 680 + w * 380, () => {
            // It turns only so fast: running round it gets out of the way.
            const off = angleToPlayer(state, boss) - aim, turn = Math.atan2(Math.sin(off), Math.cos(off));
            aim += Math.max(-0.14, Math.min(0.14, turn));
            const shots = 6 + (w % 2);
            playSound("arrow");
            for (let i = 0; i < shots; i++) {
              fireMonsterBolt(state, boss, aim + ((i / (shots - 1)) * 2 - 1) * THORN_FAN, {
                kind: "kelish_leaf", speed: 235, life: 2300, radius: 7, mult: 0.7, volley, text: "Razor leaves tear at you!",
              });
            }
          });
        }
      },
    },
    {
      id: "thorn_chase", weight: 4, when: (s, b) => b.phase >= 1,
      start(state, boss) {
        const count = boss.phase >= 2 ? 6 : 4;
        bossCommit(boss, 600, count * 330 + 1500);
        for (let i = 0; i < count; i++) {
          bossAfter(boss, i * 330, () => {
            const [x, y] = leadPoint(state, i % 2 ? 380 : 0);
            kelishThornRain(state, boss, x, y, 820);
          });
          bossAfter(boss, i * 330 + 820, () => playSound("break"));
        }
      },
    },
    {
      id: "sow", weight: 2, when: (s, b) => b.phase >= 1 && countCalled(s, b) === 0,
      start(state, boss) {
        bossCommit(boss, 700, 1700);
        bossAfter(boss, 700, () => bossCall(state, boss, "sapling", 2, boss.enemy.level - 2));
      },
    },
  ],
};

// --- roots and leaves ------------------------------------------------------

function rootFrame(n) {
  return cachedFrame(`kelish_root:${n}`, () => {
    const g = new PixelGrid(16, 22), r = KELISH_BARK, s = n % 2 ? -1 : 1;
    let x = 8 - s * 2, y = 21;
    for (let i = 0; i < 17; i++) {
      const nx = 8 - s * 2 + Math.sin(i / 5 + n) * s * 3.2, thick = i < 5 ? 5 : i < 10 ? 4 : i < 14 ? 3 : 1;
      g.line(x, y, nx, 20 - i, r[2], thick);
      g.px(nx - (thick >> 1), 20 - i, r[4]);
      if (i % 5 === 3) g.line(nx, 20 - i, nx + (i % 2 ? 4 : -4), 17 - i, r[3], 1);
      x = nx;
      y = 20 - i;
    }
    g.rect(3, 20, 10, 2, r[0]);
    return bakeFrame(g.outline(), 8, 21);
  });
}

HAZARD_FX.roots = (ctx, hz, t) => {
  const up = t < 0.12 ? t / 0.12 : t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
  const spots = [];
  if (hz.shape === "line") {
    for (let d = 40; d < hz.len; d += 27) {
      const off = (pixelHash(Math.round(d), 3, 5) - 0.5) * hz.w * 0.7;
      spots.push([hz.x + Math.cos(hz.angle) * d - Math.sin(hz.angle) * off, hz.y + Math.sin(hz.angle) * d + Math.cos(hz.angle) * off]);
    }
  } else {
    spots.push([hz.x, hz.y + 6]);
    const count = Math.max(3, Math.round(hz.r / 7));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.4;
      spots.push([hz.x + Math.cos(a) * hz.r * 0.62, hz.y + 6 + Math.sin(a) * hz.r * 0.55]);
    }
  }
  ctx.globalAlpha = Math.min(1, 3 * (1 - t));
  spots.sort((a, b) => a[1] - b[1]);
  spots.forEach(([x, y], i) => drawFrame(ctx, rootFrame(i % 4), Math.round(x), Math.round(y), { sy: Math.max(0.05, up) }));
};

PROJECTILE_DRAWERS.kelish_leaf = (ctx, proj) => {
  ctx.save();
  ctx.translate(Math.round(proj.x), Math.round(proj.y));
  ctx.rotate(proj.angle + Math.sin(gameNow() / 70 + proj.angle * 9) * 0.35);
  ctx.fillStyle = "#23331f";
  ctx.fillRect(-11, -3, 20, 6);
  ctx.fillRect(-7, -6, 12, 12);
  ctx.fillStyle = "#6fa045";
  ctx.fillRect(-9, -2, 16, 4);
  ctx.fillRect(-6, -4, 9, 8);
  ctx.fillStyle = "#d4e88a";
  ctx.fillRect(-9, -1, 19, 2);
  ctx.restore();
};
PROJECTILE_LIGHTS.kelish_leaf = { radius: 46, color: "#b8e07a", power: 0.5 };

// --- sprites ---------------------------------------------------------------

const KELISH_BARK = ramp("#1d181d", "#372a28", "#574033", "#7c6045", "#a98c62");
const KELISH_LEAF = ramp("#16281f", "#26432c", "#3f6636", "#6a9145", "#a8c45e");
const KELISH_MOSS = ramp("#2a3a22", "#44592c", "#667f38", "#93a84c");
const KELISH_GLOW = { sleep: null, idle: "#c8f06a", move: "#c8f06a", windup: "#fff2a0", strike: "#ff9a4a" };

// A limb of old wood along `points`, narrowing from `from` to `to` px.
function gnarledLimb(g, points, from, to, r, shade = 2) {
  const steps = 12 * (points.length - 1);
  let px = points[0][0], py = points[0][1];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, k = Math.min(points.length - 2, Math.floor(t * (points.length - 1))), u = t * (points.length - 1) - k;
    const x = points[k][0] + (points[k + 1][0] - points[k][0]) * u + Math.sin(i * 1.3) * 0.7, y = points[k][1] + (points[k + 1][1] - points[k][1]) * u;
    const thick = Math.max(1, Math.round(from + (to - from) * t));
    g.line(px, py, x, y, r[shade], thick);
    g.line(px - thick / 2, py, x - thick / 2, y, r[Math.min(4, shade + 1)], thick > 4 ? 2 : 1);
    if (thick > 4) g.line(px + thick / 2 - 1, py, x + thick / 2 - 1, y, r[Math.max(0, shade - 1)], 1);
    px = x;
    py = y;
  }
}

function glowcap(g, x, y, big) {
  g.rect(x, y, big ? 2 : 1, 3, col("#d8e8d0"));
  g.rect(x - (big ? 2 : 1), y - 2, big ? 6 : 3, 2, col("#4fc8a8"));
  g.rect(x - (big ? 1 : 0), y - 3, big ? 4 : 1, 1, col("#b8ffe0"));
}

function paintKelish(g, dir, a) {
  const r = KELISH_BARK, base = 104;
  const sleep = a.state === "sleep", raised = a.state === "windup", hit = a.state === "strike";
  const walk = a.state === "move" ? Math.sin(a.ph) : 0;
  const cx = 60 + Math.round(walk * 2), sink = hit ? 5 : raised ? -2 : a.state === "idle" ? Math.round(Math.sin(a.ph)) : 0;
  const side = dir === "right", back = dir === "up";

  // Crown of bare boughs behind everything, hung with what leaves it has kept.
  const lift = raised ? -3 : 0;
  for (const s of [-1, 1]) {
    gnarledLimb(g, [[cx + s * 9, 42 + sink], [cx + s * 20, 27 + sink + lift], [cx + s * 25, 9 + sink + lift]], 8, 2, r, s < 0 ? 2 : 1);
    gnarledLimb(g, [[cx + s * 18, 29 + sink + lift], [cx + s * 34, 21 + sink + lift], [cx + s * 41, 10 + sink + lift]], 5, 1, r, s < 0 ? 2 : 1);
    gnarledLimb(g, [[cx + s * 5, 38 + sink], [cx + s * 9, 20 + sink + lift], [cx + s * 6, 4 + sink + lift]], 6, 1, r, 2);
  }
  for (const [x, y, rx, ry, seed] of [[-34, 19, 11, 8, 2], [35, 20, 11, 8, 5], [-22, 9, 10, 7, 7], [23, 9, 10, 7, 11], [0, 9, 13, 8, 3], [-12, 22, 12, 8, 9], [13, 22, 12, 8, 13]]) {
    leafBall(g, cx + x, y + sink + lift, rx, ry, KELISH_LEAF, seed);
  }
  for (let i = 0; i < 11; i++) g.rect(cx - 38 + i * 7.5, 13 + sink + lift + ((i * 5) % 11), 2, 2, col(i % 3 ? "#d8a03c" : "#c8603a"));
  // Creepers trailing from the boughs.
  for (const [x, y, len] of [[-37, 26, 15], [-28, 27, 9], [30, 27, 12], [39, 26, 17]]) {
    for (let i = 0; i < len; i++) g.px(cx + x + Math.sin(i / 3 + a.ph) * 1.4, y + sink + lift + i, KELISH_MOSS[i % 4 === 3 ? 3 : 1]);
  }

  // Roots for feet.
  for (const s of [-1, 1]) {
    const step = a.state === "move" ? Math.max(0, Math.sin(a.ph + (s > 0 ? Math.PI : 0))) * 5 : 0;
    for (let i = 3; i >= 0; i--) {
      const reach = 12 + i * 8;
      gnarledLimb(g, [[cx + s * (6 + i * 2), 88], [60 + s * (reach - 3), 97 - step * 0.6], [60 + s * (reach + 4), base - (i % 2) * 2 - step]], 7 - i, 2, r, i % 2 ? 1 : 2);
    }
  }

  const arm = (s) => {
    const sx = cx + s * 17, sy = 53 + sink, swing = walk * s * 5;
    const [elbow, hand] = raised ? [[cx + s * 36, 42 - a.n], [cx + s * 38, 17 - a.n * 2]]
      : hit ? [[cx + s * 34, 74], [cx + s * 27, 97]]
        : [[cx + s * 32, 68 + swing], [cx + s * 33, 88 + swing]];
    gnarledLimb(g, [[sx, sy], elbow, hand], 10, 6, r, s < 0 ? 2 : 1);
    for (const k of [-6, -2, 2, 6]) gnarledLimb(g, [hand, [hand[0] + k * 0.7, hand[1] + (raised ? -5 : 5)], [hand[0] + k * 1.2 - s * 1.5, hand[1] + (raised ? -11 : 10)]], 3, 1, r, k * s > 0 ? 1 : 3);
    leafBall(g, elbow[0], elbow[1] - 3, 7, 5, KELISH_LEAF, s + 4);
    leafBall(g, sx + s * 2, sy - 4, 9, 6, KELISH_MOSS.concat([KELISH_MOSS[3]]), s + 8);
  };
  if (side) arm(-1);

  // The trunk: twisted grain, ridges and a flare at the roots.
  for (let y = 34; y < 97; y++) {
    const half = 17 + Math.max(0, y - 80) * 0.55 + Math.max(0, 44 - y) * 0.5 + Math.sin(y * 0.33) * 1.2;
    const lean = Math.sin(y / 17) * 1.6;
    for (let x = Math.round(cx + lean - half); x < cx + lean + half; x++) {
      const u = (x - cx - lean) / half;
      let i = u < -0.62 ? 3 : u < 0.12 ? 2 : u < 0.66 ? 1 : 0;
      const grain = noise2((x + Math.sin(y / 9) * 4) * 0.62, y / 9 + 7);
      if (grain > 0.66) i = Math.max(0, i - 1);
      else if (grain < 0.24) i = Math.min(4, i + 1);
      g.rect(x, Math.round(y + sink * (1 - (y - 34) / 63)), 1, 2, r[i]);
    }
  }
  for (const [x, y, w] of [[-14, 78, 7], [6, 86, 9], [-9, 91, 8]]) {
    g.rect(cx + x, y, w, 2, KELISH_MOSS[2]);
    g.rect(cx + x + 1, y - 1, w - 3, 1, KELISH_MOSS[3]);
  }

  const glow = KELISH_GLOW[a.state] && col(KELISH_GLOW[a.state]);
  if (back) {
    g.ball(cx + 3, 62 + sink, 5, 7, [r[0], r[0], r[1]]);
    g.ball(cx + 3, 62 + sink, 3, 5, [INK, INK]);
    for (const [x, y, big] of [[-12, 56, true], [-8, 60, false], [11, 74, true]]) glowcap(g, cx + x, y + sink, big);
  } else {
    const ox = cx + (side ? 6 : 0), fy = 47 + sink;
    // Something alight inside, seen through the split in its chest.
    if (glow) {
      const heart = ramp("#4a5a24", "#8aa83c", KELISH_GLOW[a.state], "#fffbe0");
      for (let y = 0; y < 16; y++) {
        const w = 3 - Math.abs(y - 7) * 0.36 + (y % 3 === 0 ? 1 : 0);
        for (let x = Math.round(-w); x <= w; x++) g.px(ox + x + Math.sin(y / 2) * 1.5, fy + 27 + y, heart[Math.abs(x) < w - 2 ? 3 : Math.abs(x) < w - 1 ? 2 : 1]);
      }
    } else g.line(ox - 1, fy + 28, ox + 1, fy + 42, r[0], 3);
    // Brow and nose, standing proud of the trunk.
    g.ball(ox, fy + 6, side ? 13 : 14, 11, r.slice(1), 0.35, 4);
    for (const s of [-1, 1]) {
      const ex = ox + s * (side && s < 0 ? 4 : 7);
      g.ball(ex, fy + 4, 4.6, 3.8, [INK, INK]);
      if (glow) {
        g.ball(ex, fy + 4, 2.6, 2.2, [glow, glow, WHITE]);
        g.px(ex + s, fy + 8, glow);
        g.px(ex + s, fy + 9, glow);
      } else g.rect(ex - 3, fy + 4, 6, 1, r[3]);
      g.line(ex - s * 5, fy + (sleep ? 1 : 3), ex + s * 6, fy - (sleep ? 0 : 3), r[4], 2);
      g.line(ex - s * 5, fy - 1 + (sleep ? 1 : 3), ex + s * 6, fy - 2 - (sleep ? 0 : 3), r[1], 2);
    }
    gnarledLimb(g, [[ox, fy + 2], [ox + (side ? 3 : 1), fy + 8], [ox + (side ? 4 : 0), fy + 12]], 4, 5, r, 3);
    // The mouth, over a beard of moss.
    const gape = raised || hit ? 9 : sleep ? 1 : 4;
    for (let i = -9; i <= 9; i++) {
      const len = 9 - Math.abs(i) * 0.6 + ((i * 7 + 21) % 4);
      for (let y = 0; y < len; y++) g.px(ox + i + Math.sin(a.ph + y / 3) * 0.6, fy + 15 + gape * 0.7 + y, KELISH_MOSS[(i + y + 30) % 4 === 0 ? 3 : Math.abs(i) % 3 === 0 ? 1 : 2]);
    }
    for (let y = 0; y < gape; y++) for (let x = -7 + (y >> 1); x <= 7 - (y >> 1); x++) g.px(ox + x, fy + 14 + y, INK);
    if (gape > 2) {
      for (const x of [-6, -2, 2, 5]) g.rect(ox + x, fy + 14, 2, 2, r[4]);
      for (const x of [-4, 0, 3]) g.rect(ox + x, fy + 13 + gape - 1, 1, 2, r[4]);
      if (gape > 5) g.rect(ox - 3, fy + 18, 7, 2, col(KELISH_GLOW[a.state]));
    }
    for (const [x, y, big] of [[-15, 72, true], [-11, 76, false], [13, 66, true], [15, 71, false]]) glowcap(g, cx + x, y + sink, big);
  }
  if (side) arm(1);
  else {
    arm(-1);
    arm(1);
  }
}

function paintSapling(g, dir, a) {
  const r = KELISH_BARK, cx = 17, foot = 34, walk = a.state === "move" ? Math.sin(a.ph) : 0;
  const up = a.state === "windup", hit = a.state === "strike";
  const top = foot - 22 + (hit ? 2 : up ? -1 : a.state === "idle" && a.n > 1 ? 1 : 0);
  for (const s of [-1, 1]) g.line(cx + s * 2, foot - 6, cx + s * 5, foot - 1 - Math.max(0, walk * s) * 3, r[s < 0 ? 3 : 1], 3);
  g.line(cx, top + 6, cx, foot - 6, r[2], 8);
  g.line(cx - 3, top + 6, cx - 3, foot - 6, r[4], 1);
  g.line(cx + 3, top + 6, cx + 3, foot - 6, r[0], 1);
  for (const s of [-1, 1]) {
    const hy = up ? top + 1 : hit ? foot - 5 : top + 15 + walk * s * 2;
    g.line(cx + s * 4, top + 9, cx + s * 9, (top + 9 + hy) / 2, r[2], 2);
    g.line(cx + s * 9, (top + 9 + hy) / 2, cx + s * (hit ? 8 : 10), hy, r[3], 2);
    leafBall(g, cx + s * (hit ? 8 : 10), hy, 3, 2.4, KELISH_LEAF, s + 3);
  }
  leafBall(g, cx - 5, top + 2, 6, 4.6, KELISH_LEAF, 2);
  leafBall(g, cx + 5, top + 2, 6, 4.6, KELISH_LEAF, 6);
  leafBall(g, cx, top - 2, 6.4, 5, KELISH_LEAF, 9);
  g.rect(cx + 2, top - 5, 2, 2, col("#d8a03c"));
  if (dir === "up") return;
  const ox = dir === "right" ? 2 : 0, glow = col(up || hit ? "#fff2a0" : "#c8f06a");
  for (const x of [-3, 1]) {
    g.rect(cx + ox + x, top + 8, 3, 3, INK);
    g.px(cx + ox + x + 1, top + 9, glow);
  }
  g.rect(cx + ox - 1, top + 13, 3, up || hit ? 3 : 1, INK);
}

Object.assign(MONSTER_SPRITES, {
  kelish: {
    w: 120, h: 110, ax: 60, ay: 103, shadow: 32, moveMs: 190, idleMs: 460, sleeps: true,
    light: { radius: 150, color: "#b8f07a", power: 0.55 }, paint: paintKelish,
  },
  sapling: { w: 34, h: 36, ax: 17, ay: 34, shadow: 9, moveMs: 90, idleMs: 300, paint: paintSapling },
});
