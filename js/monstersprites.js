// ---------------------------------------------------------------------------
// Monster sprites. MONSTER_SPRITES[speciesId] = {
//   w, h, ax, ay   grid size and anchor (between the feet), in art px
//   paint(g, dir, a)  dir is "down" | "up" | "right" (left is mirrored);
//                  a = { state, n, t, ph }: "idle" | "move" | "windup" |
//                  "strike", the frame, its 0..1 phase and the same in radians
//   shadow         ground shadow half-width in art px
//   hover?         px it floats above the ground
//   head           px from the feet to the top of the head, for name plates
//   moveMs?, idleMs?  frame times
// }
// Species without an entry are drawn as a plain blob by drawMonsterSprite.
// ---------------------------------------------------------------------------

const MONSTER_ROOM = 16;
const MONSTER_FRAMES = { idle: 4, move: 6, windup: 2, strike: 1 };
const EYE_RED = col("#ff4a3c"), EYE_GLOW = col("#ffd6a0");

const FUR_WOLF = ramp("#1f2233", "#343a52", "#525c78", "#7a86a2", "#aeb8cc");
const FUR_BOAR = ramp("#2c1c1c", "#4c2f28", "#71483a", "#966650", "#bd8f70");
const GOBLIN_SKIN = ramp("#38502c", "#55753a", "#7a9c4a", "#a5c264", "#d0de94");
const BONE = ramp("#6b6458", "#a39a84", "#d2c9ae", "#ede6cf", "#fffbea");
const SPIDER_FUR = ramp("#1e1430", "#352348", "#523668", "#75508c", "#a27fb8");
const ROT_BARK = ramp("#281e22", "#43322c", "#62493a", "#85674c", "#ab8d68");
const SHADOW_ROBE = ramp("#1a1430", "#2d2350", "#463674", "#66519c", "#8f79c4");

const MONSTER_SPRITES = {
  slime: {
    w: 30, h: 26, ax: 15, ay: 23, shadow: 9, moveMs: 90,
    paint(g, dir, a) {
      const r = ramp("#1e5a3c", "#2f8a4c", "#54bd5e", "#8ce07a", "#d4ffb4");
      // One hop per move cycle: squash, stretch into the air, land.
      const hop = a.state === "move" ? Math.max(0, Math.sin(a.ph)) : 0;
      let wide = a.state === "move" ? -hop * 1.6 + (a.n === 0 || a.n === 4 ? 1.4 : 0) : Math.sin(a.ph) * 0.7;
      if (a.state === "windup") wide = a.n ? 3 : 2.4;
      if (a.state === "strike") wide = -2.6;
      paintSlimeBody(g, 15, 22 - hop * 5, 9 + wide, 14 - wide * 1.4, r, dir, a);
    },
  },

  king_slime: {
    w: 84, h: 72, ax: 42, ay: 66, shadow: 32, moveMs: 110, idleMs: 230,
    paint(g, dir, a) {
      const r = ramp("#123f38", "#1f6b4c", "#34985a", "#63c56a", "#b4f29a");
      const hop = a.state === "move" ? Math.max(0, Math.sin(a.ph)) : 0;
      let wide = a.state === "move" ? -hop * 4 : Math.sin(a.ph) * 1.6;
      if (a.state === "windup") wide = a.n ? 6 : 5;
      if (a.state === "strike") wide = -5;
      const cx = 42, base = 65 - hop * 8, rx = 31 + wide, h = 45 - wide * 1.5;
      paintSlimeBody(g, cx, base, rx, h, r, dir, a, 2.4);
      // Things it has swallowed, drifting inside.
      const drift = Math.round(Math.sin(a.ph) * 1.4);
      g.stamp(cx - 22, base - 17 + drift, [".bbb.", "bdbdb", "bbbbb", ".b.b."], { b: r[4], d: r[1] });
      g.line(cx + 14, base - 10 - drift, cx + 21, base - 18 - drift, r[4], 2);
      g.line(cx + 13, base - 16 - drift, cx + 18, base - 11 - drift, r[4]);
      // Crown, always a touch late to follow the wobble.
      const cy = Math.round(base - h - 5 + Math.sin(a.ph - 0.8) * 1.2);
      g.rect(cx - 12, cy + 4, 24, 6, GOLD[2]);
      g.rect(cx - 12, cy + 4, 24, 1, GOLD[3]);
      g.rect(cx - 12, cy + 9, 24, 1, GOLD[0]);
      for (const [x, tall] of [[-12, 5], [-5, 7], [2, 7], [9, 5]]) {
        g.poly([[cx + x - 1, cy + 5], [cx + x + 1.5, cy + 5 - tall], [cx + x + 4, cy + 5]], GOLD[2]);
        g.rect(cx + x + 1, cy + 4 - tall, 2, 2, GOLD[3]);
      }
      for (const [x, c] of [[-8, "#e0475a"], [-1, "#5ab0f0"], [6, "#e0475a"]]) {
        g.rect(cx + x, cy + 6, 3, 3, col(c));
        g.px(cx + x, cy + 6, WHITE);
      }
    },
  },

  goblin: {
    w: 36, h: 36, ax: 18, ay: 32, shadow: 8,
    paint(g, dir, a) {
      paintGoblin(g, dir, a, { hood: false });
      const { hx, hy } = g.hand;
      // A notched cleaver.
      const up = a.state === "windup" ? -2.3 : a.state === "strike" ? 0.5 : -0.9;
      const ex = hx + Math.cos(up) * 10, ey = hy + Math.sin(up) * 10;
      g.line(hx, hy, hx + Math.cos(up) * 3, hy + Math.sin(up) * 3, LEATHER[2], 2);
      g.line(hx + Math.cos(up) * 4, hy + Math.sin(up) * 4, ex, ey, STEEL[2], 3);
      g.line(hx + Math.cos(up) * 4, hy + Math.sin(up) * 4 - 1, ex, ey - 1, STEEL[4]);
      g.px(hx + Math.cos(up) * 7, hy + Math.sin(up) * 7 + 1, STEEL[0]);
    },
  },

  goblin_archer: {
    w: 38, h: 36, ax: 19, ay: 32, shadow: 8,
    paint(g, dir, a) {
      paintGoblin(g, dir, a, { hood: true, cx: 19 });
      const { hx, hy } = g.hand;
      const drawn = a.state === "windup";
      const s = dir === "right" ? 1 : dir === "down" ? -1 : 1;
      const w = ramp("#4c3324", "#80583a", "#b38454");
      let px = null, py = null;
      for (let i = -8; i <= 8; i++) {
        const x = hx + s * (4 - (i * i) / (drawn ? 11 : 15)), y = hy + i;
        if (px !== null) g.line(px, py, x, y, w[i < 0 ? 2 : 1], 2);
        px = x;
        py = y;
      }
      const sx = hx + s * (4 - 64 / (drawn ? 11 : 15)), string = col("#e8e0c8");
      g.line(sx, hy - 8, drawn ? hx - s * 7 : sx, hy, string);
      g.line(sx, hy + 8, drawn ? hx - s * 7 : sx, hy, string);
      if (drawn) {
        g.line(hx - s * 7, hy, hx + s * 7, hy, col("#d2b27a"));
        g.rect(hx + s * 7 - (s < 0 ? 1 : 0), hy - 1, 2, 3, a.n ? WHITE : STEEL[3]);
      }
    },
  },

  wolf: {
    w: 48, h: 36, ax: 24, ay: 31, shadow: 13, moveMs: 70,
    paint(g, dir, a) {
      paintBeast(g, dir, a, {
        fur: FUR_WOLF, belly: FUR_WOLF[3], cx: 24, foot: 31, bodyRx: 11, bodyRy: 5.4, legs: 8, headR: 5.4, snout: 5, ears: "tall", eye: col("#ff5a4a"),
        tail: (x, y, wag) => {
          for (let i = 0; i < 9; i++) g.ball(x - i * 1.1, y - 1 + Math.sin(i / 3) * 2 - i * 0.3 + wag * i * 0.12, 2.6 - Math.abs(i - 4) * 0.25, 2.2 - Math.abs(i - 4) * 0.2, i > 6 ? FUR_WOLF.slice(0, 2) : FUR_WOLF, 0.3, i);
        },
        mane: true,
      });
    },
  },

  boar: {
    w: 50, h: 38, ax: 25, ay: 33, shadow: 14, moveMs: 75,
    paint(g, dir, a) {
      paintBeast(g, dir, a, {
        fur: FUR_BOAR, belly: FUR_BOAR[2], cx: 25, foot: 33, bodyRx: 12.5, bodyRy: 7.6, legs: 6, headR: 6.4, snout: 4, ears: "flop", eye: col("#ffb04a"), pig: true,
        tail: (x, y, wag) => {
          g.line(x, y - 2, x - 3, y - 4 + wag, FUR_BOAR[1], 1);
          g.rect(x - 4, y - 3 + wag, 2, 2, FUR_BOAR[0]);
        },
      });
    },
  },

  spider: {
    w: 48, h: 34, ax: 24, ay: 29, shadow: 13, moveMs: 60,
    paint(g, dir, a) {
      const r = SPIDER_FUR, cx = 24;
      const crouch = a.state === "windup" ? 3 : 0, lunge = a.state === "strike" ? -2 : 0;
      const by = 18 + crouch + lunge + (a.state === "idle" ? Math.round(Math.sin(a.ph) * 0.8) : 0);
      const rear = a.state === "windup";
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const step = a.state === "move" ? Math.sin(a.ph + i * Math.PI + (s > 0 ? Math.PI : 0)) : 0;
          const lift = Math.max(0, step) * 3;
          const front = dir === "right" ? s > 0 : false;
          const raise = rear && i === 0 ? 8 : 0;
          const kx = cx + s * (9 + i * 1.8 + (front ? 1 : 0)), ky = by - 8 + i * 2.6 - lift - raise;
          const fx = cx + s * (13 + [1, 6, 5, 1][i]) + step * 1.4, fy = 24 + [1, 0, 3, 5][i] - lift - raise * 1.6;
          g.line(cx + s * 4, by - 1 + i, kx, ky, r[1], 2);
          g.line(kx, ky, fx, fy, r[2], 1);
          g.line(kx + 1, ky, fx + 1, fy, r[0], 1);
          g.px(kx, ky - 1, r[4]);
        }
      }
      if (dir === "right") {
        g.ball(cx - 6, by - 4, 9, 7.6, r, 0.35, 3);
        paintSpiderMark(g, cx - 8, by - 7);
        g.ball(cx + 6, by + 1, 5.6, 4.6, r, 0.2, 5);
        for (const [x, y, s] of [[9, -1, 2], [7, -3, 1], [11, 1, 1], [5, 0, 1]]) g.rect(cx + x, by + y, s, s, EYE_RED);
        g.px(cx + 9, by - 1, WHITE);
        g.line(cx + 10, by + 4, cx + 11, by + 7, BONE[3]);
        g.line(cx + 8, by + 4, cx + 8, by + 7, BONE[2]);
      } else if (dir === "up") {
        g.ball(cx, by, 5.6, 4.6, r, 0.2, 5);
        g.ball(cx, by - 2, 10, 8.4, r, 0.35, 3);
        paintSpiderMark(g, cx - 2, by - 6);
      } else {
        g.ball(cx, by - 6, 10, 7.6, r, 0.35, 3);
        paintSpiderMark(g, cx - 2, by - 11);
        g.ball(cx, by + 1, 6.6, 5, r, 0.2, 5);
        for (const [x, y, s] of [[-3, 0, 2], [1, 0, 2], [-5, -1, 1], [4, -1, 1], [-2, -2, 1], [1, -2, 1]]) g.rect(cx + x, by + y, s, s, EYE_RED);
        g.px(cx - 3, by, WHITE);
        g.px(cx + 1, by, WHITE);
        for (const s of [-2, 1]) {
          g.rect(cx + s, by + 4, 1, 3, BONE[3]);
          g.px(cx + s, by + 7, rear ? col("#a8e05a") : BONE[2]);
        }
      }
    },
  },

  wisp: {
    w: 34, h: 42, ax: 17, ay: 38, shadow: 6, hover: 12, idleMs: 110, moveMs: 90,
    light: { radius: 120, color: "#8ef0e4", power: 0.85 },
    paint(g, dir, a) {
      const r = ramp("#2f7f9a", "#55bcc4", "#9cecdf", "#e0fff6", "#ffffff");
      const flare = a.state === "windup" ? 1.35 + a.n * 0.12 : a.state === "strike" ? 0.8 : 1;
      const cy = 27;
      // A teardrop of cold fire, licking upward.
      for (let y = 2; y < cy + 9; y++) {
        const up = (cy - y) / 22;
        const sway = up > 0 ? Math.sin(a.ph + up * 4) * up * 4 : 0;
        const half = (up > 0 ? 8 * (1 - up) ** 0.8 : Math.sqrt(Math.max(0, 1 - ((y - cy) / 8.5) ** 2)) * 8) * (0.9 + 0.1 * Math.sin(a.ph * 2 + y)) * flare;
        for (let x = Math.floor(17 - half + sway); x < 17 + half + sway; x++) {
          const u = Math.abs(x + 0.5 - 17 - sway) / Math.max(0.5, half);
          const d = u * 0.75 + Math.max(0, up) * 0.65 + (noise2(x / 2 + a.n * 3, y / 2) - 0.5) * 0.25;
          g.px(x, y, r[d < 0.28 ? 3 : d < 0.55 ? 2 : d < 0.82 ? 1 : 0]);
        }
      }
      for (let i = 0; i < 4; i++) {
        const p = (a.t + i / 4) % 1;
        g.rect(17 + Math.sin(i * 2.4 + p * 4) * 11, 34 - p * 28, p < 0.5 ? 2 : 1, p < 0.5 ? 2 : 1, r[p < 0.5 ? 2 : 1]);
      }
      if (dir === "up") return;
      const ox = dir === "right" ? 3 : 0, eye = col("#123848");
      const angry = a.state !== "idle" && a.state !== "move";
      for (const x of [-4, 2]) {
        g.rect(17 + ox + x, cy - 3, 2, angry ? 2 : 4, eye);
        if (angry) g.px(17 + ox + (x < 0 ? x : x + 1), cy - 4, eye);
      }
      if (angry) g.rect(15 + ox, cy + 2, 4, 3, eye);
      else g.rect(16 + ox, cy + 3, 2, 1, eye);
    },
  },

  treant: {
    w: 72, h: 76, ax: 36, ay: 70, shadow: 19, moveMs: 170, idleMs: 420,
    paint(g, dir, a) {
      const r = ROT_BARK, leaf = ramp("#26352a", "#3b4f33", "#586f3e", "#80944c", "#b3b866");
      const walk = a.state === "move" ? Math.sin(a.ph) : 0;
      const lean = Math.round(walk * 1.5);
      const cx = 36 + lean, sink = a.state === "strike" ? 4 : a.state === "idle" ? Math.round(Math.sin(a.ph) * 0.8) : 0;
      // Root feet.
      for (const s of [-1, 1]) {
        const lift = a.state === "move" ? Math.max(0, Math.sin(a.ph + (s > 0 ? Math.PI : 0))) * 4 : 0;
        for (let i = 0; i < 3; i++) g.line(cx + s * 6, 60, 36 + s * (8 + i * 4), 69 - lift - (i === 2 ? 1 : 0), r[2 - (i & 1)], 3);
      }
      // Arms: hang, rise over its head, then slam.
      const raised = a.state === "windup";
      for (const s of [-1, 1]) {
        const sx = cx + s * 11, sy = 38 + sink;
        const swing = a.state === "move" ? walk * s * 3 : 0;
        const [ex, ey] = raised ? [cx + s * 23, 30 - a.n] : a.state === "strike" ? [cx + s * 22, 56] : [cx + s * 19, 46 + swing];
        const [hx, hy] = raised ? [cx + s * 27, 13 - a.n * 2] : a.state === "strike" ? [cx + s * 19, 67] : [cx + s * 21, 60 + swing];
        g.line(sx, sy, ex, ey, r[2], 5);
        g.line(sx - 1, sy - 1, ex - 1, ey - 1, r[3], 2);
        g.line(ex, ey, hx, hy, r[2], 4);
        g.line(ex - 1, ey, hx - 1, hy, r[3], 1);
        for (const k of [-3, 0, 3]) g.line(hx, hy, hx + k, hy + (raised ? -5 : 4), r[1], 2);
        g.ball(ex, ey - 1, 4.4, 3.4, leaf, 0.5, s + 3);
      }
      // Trunk, hollow and split.
      for (let y = 26; y < 64; y++) {
        const half = 10 + Math.max(0, y - 54) * 0.6 + (y < 32 ? (32 - y) * 0.3 : 0) + Math.sin(y * 0.7) * 0.6;
        for (let x = Math.round(cx - half); x < cx + half; x++) {
          const u = (x - cx) / half;
          let i = u < -0.55 ? 3 : u < 0.2 ? 2 : u < 0.7 ? 1 : 0;
          const grain = noise2(x * 0.8, y / 5 + 4);
          if (grain > 0.68) i = Math.max(0, i - 1);
          else if (grain < 0.2) i = Math.min(4, i + 1);
          g.px(x, y + sink * 0.6, r[i]);
        }
      }
      for (const [x, y, h] of [[-9, 28, 9], [-4, 26, 12], [5, 26, 10], [9, 28, 8]]) g.line(cx + x, y + sink, cx + x * 1.6, y - h + sink, r[1], 3);
      leafBall(g, cx - 13, 19 + sink, 9, 7, leaf, 2);
      leafBall(g, cx + 13, 18 + sink, 9, 7, leaf, 5);
      leafBall(g, cx, 14 + sink, 12, 9, leaf, 8);
      for (let i = 0; i < 7; i++) g.rect(cx - 16 + i * 5, 16 + sink + (i % 3) * 3, 2, 2, col(i % 2 ? "#c96a4a" : "#8a3f4a"));
      if (dir === "up") {
        g.ball(cx + 2, 44 + sink, 4, 5, [r[0], r[0], r[1]]);
        return;
      }
      const ox = dir === "right" ? 4 : 0, glow = a.state === "windup" ? col("#ffe07a") : col("#e8a53c");
      for (const s of [-1, 1]) {
        g.ball(cx + ox + s * 4.5, 37 + sink, 3, 2.6, [INK, INK]);
        g.rect(cx + ox + s * 4.5 - 1, 36 + sink, 2, 2, glow);
        g.line(cx + ox + s * 2, 34 + sink, cx + ox + s * 7, 32 + sink, r[4]);
      }
      const gape = a.state === "windup" ? 7 : 4;
      for (let y = 0; y < gape; y++) for (let x = -5 + (y >> 1); x < 6 - (y >> 1); x++) g.px(cx + ox + x, 43 + y + sink, (y === 0 || y === gape - 1) && x % 3 === 0 ? r[4] : INK);
      g.rect(cx - 10, 52 + sink, 4, 2, col("#d2b27a"));
      g.rect(cx - 9, 50 + sink, 4, 2, col("#ecd6a4"));
    },
  },

  skeleton: {
    w: 42, h: 42, ax: 21, ay: 38, shadow: 9,
    paint(g, dir, a) {
      const { cx, top, hx, hy } = paintSkeleton(g, dir, a, 21);
      // Dented kettle helm.
      const s = ramp("#33343f", "#555766", "#7d8190", "#a9aeb8", "#d6dade");
      for (let y = 0; y < 5; y++) for (let x = y === 0 ? 2 : y === 1 ? 1 : 0; x < 11 - (y === 0 ? 2 : y === 1 ? 1 : 0); x++) g.px(cx - 5 + x, top - 2 + y, s[x < 3 ? 4 : x < 7 ? 3 : 1]);
      g.rect(cx - 7, top + 2, 15, 1, s[3]);
      g.rect(cx - 7, top + 3, 15, 1, s[0]);
      const ang = a.state === "windup" ? -2.2 : a.state === "strike" ? 0.6 : -1.0;
      const c = Math.cos(ang), n = Math.sin(ang), rust = ramp("#5e3a2c", "#96694c", "#b9a48c", "#dcd8c8");
      g.line(hx - n * 3, hy + c * 3, hx + n * 3, hy - c * 3, rust[1], 2);
      g.line(hx + c * 2, hy + n * 2, hx + c * 14, hy + n * 14, rust[2], 2);
      g.line(hx + c * 2, hy + n * 2 - 1, hx + c * 13, hy + n * 13 - 1, rust[3]);
      for (const k of [5, 9, 12]) g.px(hx + c * k, hy + n * k, rust[0]);
      if (dir !== "up") {
        // Splintered round shield on the other arm.
        const x = dir === "right" ? cx - 4 : cx + 9, y = top + 17;
        g.ball(x, y, 5, 5.4, OBJECT_WOOD);
        g.ball(x, y, 1.8, 1.8, STEEL);
        g.line(x - 2, y - 5, x, y - 1, OBJECT_WOOD[0]);
      }
    },
  },

  skeleton_mage: {
    w: 42, h: 46, ax: 21, ay: 42, shadow: 9,
    light: { radius: 70, color: "#b48cff", power: 0.5 },
    paint(g, dir, a) {
      const r = SHADOW_ROBE, walk = a.state === "move" ? Math.sin(a.ph) : 0;
      const cx = 21, bob = a.state === "idle" ? Math.round(Math.sin(a.ph) * 0.8) : a.state === "move" ? -Math.round(Math.abs(walk)) : a.state === "windup" ? -1 : 1;
      const top = 11 + bob;
      // Robe, frayed at the hem.
      for (let y = top + 9; y < 42; y++) {
        const t = (y - top - 9) / (33 - top), half = 5 + t * 5.5;
        const sway = walk * t * 2;
        if (y > 38 && pixelHash(y, a.n, 2) < 0) continue;
        for (let x = Math.round(cx - half + sway); x < cx + half + sway; x++) {
          if (y > 38 && (x + a.n) % 3 === 0) continue;
          const u = (x - cx - sway) / half;
          g.px(x, y, r[(x + 60) % 5 === 0 ? 0 : u < -0.5 ? 3 : u < 0.4 ? 2 : 1]);
        }
      }
      if (dir !== "up") g.rect(cx - (dir === "right" ? -1 : 1), top + 11, 2, 22, GOLD[1]);
      // Hood with a skull deep inside it.
      for (let y = -4; y < 12; y++) {
        const half = y < 0 ? 4 + y * 0.4 + 1 : y < 9 ? 7 : 8;
        for (let x = Math.round(cx - half); x < cx + half; x++) g.px(x, top + y, r[x < cx - 3 ? 4 : x < cx + 2 ? 3 : 1]);
      }
      if (dir !== "up") {
        const ox = dir === "right" ? 2 : 0;
        g.ball(cx + ox, top + 5, 5, 5.4, [INK, INK]);
        g.ball(cx + ox, top + 5, 3.8, 4.2, BONE);
        const eye = col(a.state === "windup" ? "#f4d0ff" : "#c07aff");
        for (const s of dir === "right" ? [1, 4] : [-3, 1]) {
          g.rect(cx + s, top + 4, 2, 2, INK);
          g.px(cx + s, top + 4, eye);
        }
        g.rect(cx + ox - 2, top + 8, 4, 1, BONE[0]);
      }
      // Staff with a caged flame, thrust up to cast.
      const up = a.state === "windup" ? 7 + a.n : a.state === "strike" ? 2 : 0;
      const sx = dir === "right" ? cx + 10 : cx - 11;
      g.line(cx + (dir === "right" ? 4 : -5), top + 13, sx, top + 17 - up, r[2], 3);
      g.rect(sx - 1, top + 16 - up, 3, 2, BONE[3]);
      g.rect(sx, top + 1 - up, 1, 27, ROT_BARK[3]);
      g.rect(sx + 1, top + 1 - up, 1, 27, ROT_BARK[1]);
      g.stamp(sx - 3, top - 5 - up, ["b.....b", "b..v..b", "b.vwv.b", "bb.v.bb", ".bbbbb."], { b: BONE[2], v: col("#a45cff"), w: WHITE });
      if (a.state === "windup") g.ball(sx + 0.5, top - 3 - up, 3.6 + a.n, 3.6 + a.n, ramp("#6a3ac0", "#a45cff", "#d8b0ff", "#ffffff"));
    },
  },

  hollow_king: {
    w: 72, h: 80, ax: 36, ay: 74, shadow: 18, moveMs: 130, idleMs: 300,
    light: { radius: 150, color: "#b9a7ff", power: 0.7 },
    paint(g, dir, a) {
      const cx = 36, plate = ramp("#1d1c30", "#343352", "#55557c", "#8485a8", "#c0c4dc"), cape = ramp("#2a1030", "#4a1c48", "#722c5c", "#9c4470");
      const walk = a.state === "move" ? Math.sin(a.ph) : 0;
      const bob = a.state === "idle" ? Math.round(Math.sin(a.ph)) : a.state === "move" ? -Math.round(Math.abs(walk) * 1.4) : a.state === "windup" ? -2 : 3;
      const top = 20 + bob;
      const paintCape = () => {
        for (let y = top + 14; y < 73; y++) {
          const t = (y - top - 14) / (59 - top), half = 13 + t * 9;
          const sway = walk * t * 3 + Math.sin(a.ph + t * 3) * t * 1.5;
          for (let x = Math.round(cx - half + sway); x < cx + half + sway; x++) {
            if (y > 68 && (x + a.n * 2) % 4 === 0) continue;
            g.px(x, y, cape[(x + 80) % 6 === 0 ? 0 : x < cx - 8 ? 3 : dir === "up" ? 2 : 1]);
          }
        }
      };
      if (dir !== "up") paintCape();
      for (const s of [-1, 1]) {
        const lift = a.state === "move" ? Math.max(0, walk * s) * 3 : 0;
        for (let y = top + 34; y < 74 - lift; y++) g.rect(cx + s * 6 - 3, y, 6, 1, plate[y > 68 - lift ? 3 : y % 7 === 0 ? 0 : 2]);
        g.rect(cx + s * 6 - 4 + (dir === "right" ? 1 : 0), 72 - lift, 8, 2, plate[1]);
        g.rect(cx + s * 6 - 3, top + 34, 1, 38 - top - lift, plate[4]);
      }
      // Ribcage showing through a split breastplate.
      for (let y = top + 13; y < top + 36; y++) {
        const half = y < top + 26 ? 11 : 8 + (y - top - 26) * 0.3;
        for (let x = Math.round(cx - half); x < cx + half; x++) {
          const u = (x - cx) / half;
          g.px(x, y, plate[u < -0.5 ? 4 : u < 0 ? 3 : u < 0.6 ? 2 : 1]);
        }
      }
      if (dir === "up") paintCape();
      else {
        const ox = dir === "right" ? 3 : 0;
        for (let y = 0; y < 13; y++) for (let x = -4; x < 5; x++) g.px(cx + ox + x, top + 15 + y, y % 3 === 1 ? BONE[Math.abs(x) < 1 ? 4 : 3] : x === 0 ? BONE[2] : col("#120c1e"));
        g.ball(cx + ox + 0.5, top + 21, 2.6, 2.8, ramp("#6a5ad0", "#a99cff", "#f0ecff"));
        g.rect(cx - 8, top + 30, 16, 3, GOLD[1]);
        g.rect(cx - 8, top + 30, 16, 1, GOLD[3]);
        g.stamp(cx - 2 + ox, top + 29, [".gg.", "gvvg", "gvvg", ".gg."], { g: GOLD[2], v: col("#a45cff") });
      }
      for (const s of [-1, 1]) {
        g.ball(cx + s * 13, top + 15, 6.4, 5.6, plate);
        g.poly([[cx + s * 11, top + 11], [cx + s * 17, top + 3], [cx + s * 17, top + 13]], BONE[2]);
        g.line(cx + s * 9, top + 19, cx + s * 17, top + 19, GOLD[2]);
      }
      // Skull, crown and a pair of cold eyes.
      const ox = dir === "right" ? 2 : 0;
      g.ball(cx + ox, top + 5, 7.4, 7.6, BONE, 0.15);
      if (dir !== "up") {
        g.rect(cx + ox - 3, top + 10, 7, 4, BONE[2]);
        for (let x = -3; x < 4; x += 2) g.rect(cx + ox + x, top + 11, 1, 3, BONE[0]);
        const eye = col(a.state === "windup" ? "#ffffff" : "#b7a4ff");
        for (const s of dir === "right" ? [0, 5] : [-5, 2]) {
          g.rect(cx + ox + s, top + 4, 3, 4, INK);
          g.rect(cx + ox + s + 1, top + 5, 2, 2, eye);
        }
        g.rect(cx + ox, top + 9, 1, 2, INK);
      }
      g.rect(cx + ox - 8, top - 3, 16, 4, GOLD[1]);
      g.rect(cx + ox - 8, top - 3, 16, 1, GOLD[3]);
      for (const [x, h] of [[-8, 5], [-4, 7], [0, 10], [4, 7], [7, 5]]) g.poly([[cx + ox + x - 1, top - 2], [cx + ox + x + 0.5, top - 2 - h], [cx + ox + x + 3, top - 2]], GOLD[h > 6 ? 2 : 1]);
      g.rect(cx + ox - 1, top - 2, 3, 3, col("#a45cff"));
      // Greatsword.
      const ang = a.state === "windup" ? -2.05 : a.state === "strike" ? 0.75 : 1.2;
      const s = dir === "right" ? 1 : -1, c = Math.cos(ang) * s, n = Math.sin(ang);
      const hx = cx + s * 19, hy = top + (a.state === "windup" ? 12 : 27);
      g.line(cx + s * 14, top + 17, hx, hy, plate[2], 5);
      g.line(cx + s * 14 - 1, top + 16, hx - 1, hy - 1, plate[4]);
      g.line(hx - c * 4, hy - n * 4, hx + c * 2, hy + n * 2, LEATHER[1], 2);
      g.line(hx + n * 5, hy - c * 5, hx - n * 5, hy + c * 5, GOLD[2], 2);
      g.line(hx + c * 3, hy + n * 3, hx + c * 30, hy + n * 30, STEEL[2], 4);
      g.line(hx + c * 3 - n, hy + n * 3 + c, hx + c * 29 - n, hy + n * 29 + c, col("#8f7cf0"), 1);
      g.line(hx + c * 3 + n, hy + n * 3 - c, hx + c * 29 + n, hy + n * 29 - c, STEEL[4], 1);
      g.line(cx - s * 14, top + 17, cx - s * 18, top + 30, plate[2], 4);
      g.rect(cx - s * 18 - 2, top + 30, 4, 4, BONE[3]);
    },
  },

  guardian: {
    w: 84, h: 92, ax: 42, ay: 84, shadow: 18, hover: 6, moveMs: 130, idleMs: 200,
    light: { radius: 200, color: "#c9a2ff", power: 0.9 },
    paint(g, dir, a) {
      const cx = 42, float = Math.round(Math.sin(a.ph) * 1.6);
      const stone = ramp("#2a2146", "#453670", "#6b559e", "#9b84cc", "#d6c6f4"), gold = GOLD, rift = ramp("#5a3fd0", "#a184ff", "#e4d6ff", "#ffffff");
      const top = 22 + float + (a.state === "windup" ? -2 : a.state === "strike" ? 3 : 0);
      const lit = a.state === "windup";
      // Broken halo turning behind it.
      for (let i = 0; i < 40; i++) {
        const ang = (i / 40) * Math.PI * 2 + a.ph * 0.1;
        if (i % 10 > 7) continue;
        g.rect(cx + Math.cos(ang) * 25, top + 12 + Math.sin(ang) * 25, 2, 2, i % 5 === 0 ? gold[3] : lit ? rift[2] : gold[1]);
      }
      // Wings of shard, three a side, spreading as it winds up.
      const spread = lit ? 0.32 : a.state === "strike" ? -0.15 : Math.sin(a.ph) * 0.05;
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const ang = -0.95 + i * 0.62 - spread * (1.4 - i * 0.6);
          const len = 32 - i * 5, x0 = cx + s * 11, y0 = top + 20 + i * 4;
          const c = Math.cos(ang) * s, n = Math.sin(ang);
          const tx = x0 + c * len, ty = y0 + n * len, wx = n * 4, wy = -c * 4 * s;
          g.poly([[x0, y0 - 2], [x0 + c * len * 0.55 + wx * s, y0 + n * len * 0.55 + wy], [tx, ty], [x0 + c * len * 0.5 - wx * 0.6 * s, y0 + n * len * 0.5 - wy * 0.6], [x0, y0 + 3]], stone[2 - (i & 1)]);
          g.line(x0, y0, tx, ty, lit ? rift[2] : rift[1]);
          g.line(x0 + c * len * 0.55 + wx * s, y0 + n * len * 0.55 + wy, tx, ty, stone[4]);
        }
      }
      // Tapering robe of stone plates that never quite touches the ground.
      for (let y = top + 30; y < 82 + float; y++) {
        const t = (y - top - 30) / (52 - (top - 22)), half = 10 * (1 - t) + 2;
        const sway = Math.sin(a.ph + t * 3) * t * 3;
        for (let x = Math.round(cx - half + sway); x < cx + half + sway; x++) {
          const u = (x - cx - sway) / half, seam = (y - top) % 8 === 0;
          g.px(x, y, seam ? rift[lit ? 2 : 0] : stone[u < -0.4 ? 3 : u < 0.35 ? 2 : 1]);
        }
      }
      // Torso and pauldrons.
      for (let y = top + 13; y < top + 32; y++) {
        const half = 13 - Math.max(0, y - top - 20) * 0.35;
        for (let x = Math.round(cx - half); x < cx + half; x++) {
          const u = (x - cx) / half;
          g.px(x, y, stone[u < -0.55 ? 4 : u < 0 ? 3 : u < 0.55 ? 2 : 1]);
        }
      }
      g.rect(cx - 12, top + 13, 24, 1, gold[2]);
      for (const s of [-1, 1]) {
        g.ball(cx + s * 15, top + 16, 7, 6, stone);
        g.line(cx + s * 9, top + 20, cx + s * 21, top + 20, gold[2]);
        g.poly([[cx + s * 14, top + 11], [cx + s * 22, top + 4], [cx + s * 20, top + 14]], gold[1]);
      }
      if (dir !== "up") {
        const ox = dir === "right" ? 3 : 0;
        g.poly([[cx + ox, top + 17], [cx + ox + 5, top + 23], [cx + ox, top + 30], [cx + ox - 5, top + 23]], rift[1]);
        g.poly([[cx + ox, top + 19], [cx + ox + 3, top + 23], [cx + ox, top + 27], [cx + ox - 3, top + 23]], rift[lit ? 3 : 2]);
      }
      // Arms: two great floating hands.
      for (const s of [-1, 1]) {
        const raise = lit ? -14 - a.n * 2 : a.state === "strike" ? 10 : Math.round(Math.sin(a.ph + s) * 1.5);
        const hx = cx + s * (lit ? 26 : 24), hy = top + 36 + raise;
        g.line(cx + s * 17, top + 20, hx, hy - 5, stone[1], 4);
        g.ball(hx, hy, 6, 6, stone);
        g.rect(hx - 5, hy - 4, 10, 2, gold[2]);
        for (let i = 0; i < 3; i++) g.rect(hx - 4 + i * 3, hy + 4, 2, 4, stone[3 - i % 2]);
        if (lit) g.ball(hx, hy - 9, 3.6 + a.n, 3.6 + a.n, rift);
      }
      // Mask: one long face, one eye.
      const ox = dir === "right" ? 2 : 0;
      for (let y = -6; y < 15; y++) {
        const half = y < 0 ? 7 + y * 0.35 : 7.5 - Math.max(0, y - 5) * 0.55;
        for (let x = Math.round(cx + ox - half); x < cx + ox + half; x++) g.px(x, top + y, dir === "up" ? stone[x < cx ? 2 : 1] : [BONE[4], BONE[3], BONE[2]][x < cx + ox - 2 ? 0 : x < cx + ox + 3 ? 1 : 2]);
      }
      for (const s of [-1, 1]) g.poly([[cx + ox + s * 5, top - 3], [cx + ox + s * 14, top - 17], [cx + ox + s * 9, top - 1]], gold[s < 0 ? 3 : 1]);
      g.poly([[cx + ox - 3, top - 5], [cx + ox, top - 16], [cx + ox + 3, top - 5]], gold[2]);
      if (dir !== "up") {
        g.poly([[cx + ox - 6, top + 3], [cx + ox, top - 1], [cx + ox + 6, top + 3], [cx + ox, top + 7]], INK);
        g.ball(cx + ox, top + 3, 2.6, 2.6, rift);
        g.rect(cx + ox - 0, top + 8, 1, 5, gold[1]);
        g.rect(cx + ox - 4, top + 9, 1, 3, rift[1]);
        g.rect(cx + ox + 4, top + 9, 1, 3, rift[1]);
      }
    },
  },

  deer: {
    w: 52, h: 52, ax: 24, ay: 47, shadow: 13, moveMs: 75, idleMs: 520,
    paint(g, dir, a) {
      const r = ramp("#4a3026", "#7a5236", "#a87648", "#c89a64", "#e8c792"), horn = ramp("#8a6c4c", "#c4a878", "#ecdcb4");
      const run = a.state === "move", stride = run ? Math.sin(a.ph) : 0;
      const y = 28 - (run ? Math.round(Math.abs(stride) * 2) : 0);
      // Now and then it drops its head to graze.
      const graze = !run && a.n >= 3 ? 1 : 0;
      const antler = (x, top, s) => {
        g.line(x, top, x + s * 3, top - 6, horn[1]);
        g.line(x + s * 3, top - 6, x + s * 2, top - 11, horn[2]);
        g.line(x + s * 2, top - 4, x + s * 6, top - 8, horn[2]);
        g.line(x + s * 3, top - 7, x + s * 6, top - 11, horn[1]);
      };
      if (dir === "right") {
        for (const [x, s, shade] of [[16, 1, 0], [29, -1, 0], [13, -1, 1], [32, 1, 1]]) {
          const reach = Math.round(stride * s * 4);
          g.line(x, y + 3, x + Math.round(reach / 2), y + 10, r[1 + shade], 3);
          g.line(x + Math.round(reach / 2), y + 10, x + reach, 45 - Math.max(0, reach), r[shade ? 2 : 1], 2);
          g.rect(x + reach - 1, 45 - Math.max(0, reach), 3, 2, r[0]);
        }
        g.ball(22, y, 12, 6, r, 0.2);
        g.ball(31, y - 1, 6, 6, r, 0.25);
        for (const [x, dy] of [[15, -3], [19, -4], [23, -3], [18, -1], [26, -4]]) g.px(x, y + dy, r[4]);
        g.ball(10, y - 3, 2.6, 3, ramp("#cfc0a4", "#f6efe0"));
        const hx = graze ? 42 : 39, hy = graze ? y + 6 : y - 14;
        for (let i = 0; i <= 8; i++) g.ball(32 + (hx - 34) * (i / 8), y - 2 + (hy - y + 4) * (i / 8), 3.6 - i * 0.12, 3.6 - i * 0.12, r, 0.3);
        antler(hx - 2, hy - 3, -0.6);
        antler(hx, hy - 3, 1);
        g.ball(hx, hy, 4, 3.4, r);
        g.ball(hx + 4, hy + 1.5, 3, 2, r);
        g.line(hx - 4, hy - 2, hx - 7, hy - 4, r[2], 2);
        g.rect(hx + 6, hy + 1, 1, 2, INK);
        g.rect(hx + 1, hy - 1, 1, 2, INK);
        return;
      }
      const cx = 24, back = dir === "up";
      for (const s of [-1, 1]) {
        const lift = run ? Math.max(0, stride * s) * 3 : 0;
        g.rect(cx + s * 5 - 1, y + 4, 3, 16 - lift, r[s < 0 ? 3 : 2]);
        g.rect(cx + s * 5 - 1, 45 - lift, 3, 2, r[0]);
      }
      g.ball(cx, y, 7.6, 8, r, 0.2);
      const hy = graze && !back ? y + 1 : y - 13;
      if (back) {
        g.ball(cx, y + 1, 3, 4, ramp("#cfc0a4", "#f6efe0"));
        for (const [x, dy] of [[-4, -4], [3, -5], [-1, -6], [5, -1]]) g.px(cx + x, y + dy, r[4]);
      } else g.ball(cx, y + 2, 3.6, 4.6, [r[3], r[4], r[4]]);
      if (hy < y) g.rect(cx - 3, hy + 2, 6, 8, r[2]);
      for (const s of [-1, 1]) {
        antler(cx + s * 2, hy - 3, s);
        g.line(cx + s * 3, hy - 1, cx + s * 8, hy - 3, r[2], 2);
      }
      g.ball(cx, hy, 4.4, 4, r);
      if (!back) {
        g.ball(cx, hy + 4, 2.6, 2.6, [r[2], r[3], r[4]]);
        g.rect(cx - 1, hy + 5, 2, 1, INK);
        g.rect(cx - 4, hy, 1, 2, INK);
        g.rect(cx + 3, hy, 1, 2, INK);
      }
    },
  },
  rabbit: {
    w: 28, h: 26, ax: 14, ay: 22, shadow: 6, moveMs: 70,
    paint(g, dir, a) {
      const r = ramp("#5e4434", "#8f6c50", "#bd9870", "#dcbf98", "#f4e2c4");
      const hop = a.state === "move" ? Math.max(0, Math.sin(a.ph)) : 0;
      const y = 17 - Math.round(hop * 5), sniff = a.state === "idle" && a.n === 2 ? 1 : 0;
      if (dir === "right") {
        g.ball(12, y, 6, 4.6, r, 0.2);
        g.ball(6, y, 2.2, 2, ramp("#d8cdbb", "#ffffff"));
        g.rect(7, y + 3, 5, 2, r[1]);
        g.rect(16 + Math.round(hop * 2), y + 3, 2, 2, r[2]);
        g.ball(18, y - 3 + sniff, 3.8, 3.2, r);
        const tip = Math.round(hop * 3);
        g.line(17, y - 5, 15 - tip, y - 11 + tip, r[2], 2);
        g.line(18, y - 5, 18 - tip, y - 11 + tip, r[3], 1);
        g.rect(19, y - 4 + sniff, 1, 2, INK);
        g.px(21, y - 2 + sniff, col("#d98a86"));
      } else {
        g.ball(14, y, 5, 5, r, 0.2);
        for (const s of [-1, 1]) {
          g.rect(14 + s * 3 - 1, y + 3, 2, 2, r[2]);
          g.rect(14 + s * 2 - 1, y - 12 + (s > 0 ? sniff * 2 : 0), 2, 8, r[3]);
          if (dir === "down") g.rect(14 + s * 2 - (s > 0 ? 0 : 1), y - 10 + (s > 0 ? sniff * 2 : 0), 1, 5, col("#d98a86"));
        }
        g.ball(14, y - 3 + sniff, 4, 3.4, r);
        if (dir === "down") {
          g.rect(11, y - 4 + sniff, 1, 2, INK);
          g.rect(16, y - 4 + sniff, 1, 2, INK);
          g.px(14, y - 2 + sniff, col("#d98a86"));
          g.px(13, y - 2 + sniff, col("#d98a86"));
        } else g.ball(14, y + 2, 2.2, 2, ramp("#d8cdbb", "#ffffff"));
      }
    },
  },
};

// --- shared bodies ---------------------------------------------------------

function paintSlimeBody(g, cx, base, rx, h, r, dir, a, faceScale = 1) {
  const cy = base - h * 0.42;
  for (let y = Math.floor(base - h); y <= base; y++) {
    const v = (y - cy) / (y < cy ? h * 0.58 : h * 0.42);
    const half = rx * (y < cy ? Math.sqrt(Math.max(0, 1 - v * v)) : 1 - v * v * 0.1);
    for (let x = Math.round(cx - half); x < Math.round(cx + half); x++) {
      const u = (x + 0.5 - cx) / rx;
      const rim = Math.abs(u) * 0.75 + (y > base - 3 * faceScale ? 0.45 : 0);
      let l = 0.62 - u * 0.4 - (y - (base - h)) / h * 0.55 + (rim > 0.75 ? -0.2 : 0);
      // Light gathers at the bottom of the jelly, as it does in real gel.
      if (y > base - h * 0.32 && Math.abs(u) < 0.62) l += 0.3;
      g.px(x, y, r[l < 0.05 ? 0 : l < 0.32 ? 1 : l < 0.6 ? 2 : 3]);
    }
  }
  const s = faceScale;
  const hx = Math.round(cx - rx * 0.45), hy = Math.round(base - h * 0.82);
  g.rect(hx, hy, Math.round(3 * s), Math.round(2 * s), r[4]);
  g.rect(hx - Math.round(s), hy + Math.round(2 * s), Math.round(s), Math.round(2 * s), r[4]);
  // Bubbles rising.
  for (let i = 0; i < 3; i++) {
    const p = (a.t + i / 3) % 1;
    g.rect(cx + (i - 1) * rx * 0.42, base - 2 - p * h * 0.55, Math.round(s), Math.round(s), r[3]);
  }
  if (dir === "up") return;
  const ox = dir === "right" ? rx * 0.3 : 0, ey = Math.round(base - h * 0.5);
  const angry = a.state === "windup" || a.state === "strike";
  for (const k of [-1, 1]) {
    const ex = Math.round(cx + ox + k * rx * 0.34 - s);
    g.rect(ex, ey, Math.round(2 * s), Math.round((angry ? 2 : 3) * s), INK);
    g.rect(ex, ey, Math.round(s), Math.round(s), angry ? EYE_GLOW : WHITE);
    if (angry) for (let i = 0; i < 3 * s; i++) g.rect(ex + (k < 0 ? i : 2 * s - i), ey - s * 1.6 + i * 0.5, 1, s, r[0]);
  }
  const my = Math.min(Math.round(ey + 4 * s), Math.round(base - 3 * s));
  if (angry) {
    g.rect(cx + ox - 2 * s, my, 4 * s, 2.4 * s, INK);
    g.rect(cx + ox - 1.6 * s, my, s, s, WHITE);
    g.rect(cx + ox + 0.8 * s, my, s, s, WHITE);
  } else g.rect(Math.round(cx + ox - s), my, Math.round(2 * s), Math.round(s), r[0]);
}

function paintSpiderMark(g, x, y) {
  g.stamp(x, y, ["m..m", ".mm.", ".mm.", "m..m"], { m: col("#e0a34a") });
}

// Leaves the weapon hand's position in g.hand.
function paintGoblin(g, dir, a, { hood, cx = 18 }) {
  const r = GOBLIN_SKIN, rag = hood ? ramp("#2c3a2a", "#43573a", "#5f7a4a", "#86a062") : ramp("#3a261e", "#5c3c2a", "#80563a", "#a87a52");
  const walk = a.state === "move" ? Math.sin(a.ph) : 0;
  const bob = a.state === "move" ? Math.round(Math.abs(Math.cos(a.ph))) : a.state === "idle" ? (a.n > 1 ? 0 : 1) : a.state === "windup" ? 1 : 0;
  const side = dir === "right", top = 9 + bob;
  for (const s of [-1, 1]) {
    const lift = Math.max(0, walk * s) * 2;
    const x = side ? cx - 1 + s * walk * 3.4 : cx + s * 3 - 1;
    g.rect(x, 26 - lift, 3, 4, r[s < 0 ? 2 : 1]);
    g.rect(x - (side ? 0 : s < 0 ? 1 : 0), 30 - lift, 4, 2, LEATHER[1]);
  }
  // Hunched body with a spined back.
  for (let y = 0; y < 9; y++) for (let x = -4; x < 5; x++) g.px(cx + x, top + 11 + y, y < 5 ? r[x < -1 ? 3 : x < 2 ? 2 : 1] : rag[(x + 9) % 3 === 0 ? 1 : 2]);
  g.rect(cx - 4, top + 15, 9, 1, LEATHER[0]);
  if (dir !== "down") {
    const thorns = side ? [[-5, 12], [-5, 15], [-6, 18]] : [[-2, 11], [1, 13], [-2, 15], [1, 17]];
    for (const [x, y] of thorns) {
      g.rect(cx + x, top + y, 2, 2, BONE[2]);
      g.px(cx + x - (side ? 1 : 0), top + y - 1, BONE[4]);
    }
  }
  const raise = a.state === "windup" ? -7 : a.state === "strike" ? 2 : 0;
  const s = side ? 1 : dir === "down" ? -1 : 1;
  const hx = cx + s * (side ? 7 : 8), hy = top + 17 + raise + Math.round(walk);
  g.line(cx + s * 4, top + 13, hx, hy, r[s < 0 ? 3 : 1], 2);
  g.line(cx - s * 4, top + 13, cx - s * 7, top + 18 - Math.round(walk), r[s < 0 ? 1 : 3], 2);
  g.rect(hx - 1, hy - 1, 3, 3, r[2]);
  // Head: wide, with ears like handles.
  const ox = side ? 2 : 0;
  for (const k of side ? [-1] : [-1, 1]) g.poly([[cx + ox + k * 5, top + 3], [cx + ox + k * 13, top - 1], [cx + ox + k * 6, top + 8]], r[k < 0 ? 3 : 1]);
  if (!side) {
    g.line(cx - 7, top + 4, cx - 10, top + 2, col("#c98a72"));
    g.line(cx + 6, top + 4, cx + 9, top + 2, col("#a86a5a"));
  }
  g.ball(cx + ox, top + 5, 7, 6.2, r, 0.12);
  if (hood) {
    for (let y = -3; y < 5; y++) {
      const half = y < 0 ? 5 + y : 7.4;
      for (let x = Math.round(cx + ox - half); x < cx + ox + half; x++) {
        if (dir !== "up" && y > 2 && Math.abs(x - cx - ox) < 6) continue;
        g.px(x, top + y, rag[x < cx + ox - 2 ? 3 : x < cx + ox + 3 ? 2 : 1]);
      }
    }
    g.stamp(cx + ox + (side ? -10 : 4), top - 5, ["..w", ".ww", "ww.", "w.."], { w: col("#d9584f") });
  } else for (const x of [-3, 0, 3]) g.rect(cx + ox + x, top - 3 + Math.abs(x) / 3, 1, 3, BONE[3]);
  if (dir !== "up") {
    const angry = a.state !== "idle";
    for (const ex of side ? [4] : [-4, 2]) {
      g.rect(cx + ox + ex - (side ? 1 : 0), top + 4, 3, angry ? 2 : 3, col("#ffe08a"));
      g.rect(cx + ox + ex + (side ? 1 : ex < 0 ? 1 : 0), top + 4, 1, angry ? 2 : 3, INK);
    }
    g.rect(cx + ox - (side ? -5 : 1), top + 6, side ? 4 : 2, 2, r[1]);
    const mw = side ? 5 : 7, mx = cx + ox - (side ? 0 : 3);
    g.rect(mx, top + 9, mw, a.state === "windup" ? 3 : 1, INK);
    g.px(mx + 1, top + 8, BONE[4]);
    g.px(mx + mw - 2, top + 8, BONE[4]);
  }
  g.hand = { hx, hy };
}

// Four-legged animals. `o` sets the proportions and trimmings.
function paintBeast(g, dir, a, o) {
  const { fur: r, cx, foot, bodyRx, bodyRy, legs, headR } = o;
  const run = a.state === "move";
  const wind = a.state === "windup", strike = a.state === "strike";
  const bob = run ? Math.round(Math.sin(a.ph * 2) * 1) : a.state === "idle" ? (a.n > 1 ? 1 : 0) : wind ? 2 : -1;
  const by = foot - legs - bodyRy + 1.5 + bob;
  if (dir === "right") {
    const stretch = strike ? 3 : wind ? -1 : 0;
    const legX = [[-bodyRx + 3, 0], [-bodyRx + 6, Math.PI * 0.3], [bodyRx - 6, Math.PI], [bodyRx - 3, Math.PI * 1.3]];
    legX.forEach(([lx, phase], i) => {
      const swing = run ? Math.sin(a.ph + phase) * 4 : strike ? (lx > 0 ? 5 : -4) : wind ? (lx > 0 ? 2 : -1) : 0;
      const lift = run ? Math.max(0, Math.cos(a.ph + phase)) * 2 : 0;
      const far = i % 2 === 1;
      const x0 = cx + lx, y0 = by + bodyRy - 3;
      g.line(x0, y0, x0 + swing * 0.5, (y0 + foot) / 2, r[far ? 0 : 2], 3);
      g.line(x0 + swing * 0.5, (y0 + foot) / 2, x0 + swing, foot - 1 - lift, r[far ? 0 : 1], 2);
      g.rect(x0 + swing - 1, foot - 1 - lift, 3, 1, o.pig ? INK : r[far ? 0 : 1]);
    });
    o.tail(cx - bodyRx + 1, by - 1, Math.sin(a.ph) * 3);
    g.ball(cx - 1, by, bodyRx, bodyRy, r, 0.35, 2);
    g.ball(cx + bodyRx - 6, by - 0.5, bodyRy + 1.4, bodyRy + 1, r, 0.35, 4);
    for (let x = -bodyRx + 4; x < bodyRx - 5; x++) g.px(cx + x, by + bodyRy - 1, o.belly);
    if (o.mane) for (let i = 0; i < 6; i++) g.line(cx + 2 + i * 1.6, by - 4 - i * 0.6, cx - 1 + i * 1.6, by - 8 - (wind ? 1.6 : 0) - i * 0.6, r[i % 2 ? 1 : 0], 2);
    if (o.pig) for (let i = 0; i < 12; i++) g.rect(cx - 9 + i * 1.6, by - bodyRy - 1 - (i % 2) - (wind ? 1 : 0), 1, 4, r[i % 2 ? 4 : 0]);
    const hx = cx + bodyRx + 1 + stretch, hy = by - (o.pig ? -1 : 4) + (wind ? 3 : 0);
    paintBeastHead(g, hx, hy, "right", a, o);
    return;
  }
  // Front and back views foreshorten the body behind or before the head.
  const back = dir === "up";
  const step = run ? Math.sin(a.ph) * 2.4 : 0;
  for (const s of [-1, 1]) {
    const x = cx + s * (bodyRy - 1);
    g.rect(x - 1 + s, foot - legs + 1, 3, legs - 2 - Math.max(0, -step * s), r[0]);
    g.rect(x - 1, foot - legs + 2, 3, legs - 2 - Math.max(0, step * s), r[s < 0 ? 2 : 1]);
    g.rect(x - 1, foot - 1 - Math.max(0, step * s), 3, 1, INK);
  }
  if (back) {
    paintBeastHead(g, cx, by - bodyRy - 1, dir, a, o);
    g.ball(cx, by - 1, bodyRy + 2, bodyRy + 2.4, r, 0.35, 2);
    if (o.pig) for (let i = 0; i < 5; i++) g.rect(cx - 2 + i, by - bodyRy - 2 + (i % 2), 1, 7, r[i % 2 ? 4 : 0]);
    for (let i = 0; i < (o.pig ? 3 : 8); i++) g.ball(cx + Math.sin(a.ph) * i * 0.3, by - 1 + i, o.pig ? 0.8 : 2.2 - i * 0.12, 1.4, r, 0.3, i);
  } else {
    if (o.mane) for (let i = -3; i <= 3; i++) g.line(cx + i * 2, by - 5, cx + i * 2.6, by - 10 + Math.abs(i), r[Math.abs(i) % 2], 2);
    g.ball(cx, by - 1, bodyRy + 2, bodyRy + 2, r, 0.35, 2);
    if (o.pig) for (let i = 0; i < 7; i++) g.rect(cx - 5 + i * 1.7, by - bodyRy - 4 + (i % 2), 1, 5, r[i % 2 ? 4 : 0]);
    paintBeastHead(g, cx, by + (o.pig ? 1 : -2) + (wind ? 2 : 0), dir, a, o);
  }
}

function paintBeastHead(g, hx, hy, dir, a, o) {
  const { fur: r, headR: k } = o;
  const snarl = a.state === "windup" || a.state === "strike";
  if (dir === "right") {
    if (o.ears === "tall") {
      g.poly([[hx - 4, hy - 3], [hx - 3, hy - 11], [hx + 1, hy - 4]], r[1]);
      g.poly([[hx - 1, hy - 3], [hx + 1, hy - 10], [hx + 4, hy - 3]], r[3]);
    }
    g.ball(hx, hy, k, k * 0.88, r, 0.25, 7);
    if (o.pig) {
      g.ball(hx + k - 1, hy + 2, 4, 3.2, r.slice(1));
      g.rect(hx + k + 2, hy, 2, 5, col("#c98a78"));
      g.px(hx + k + 3, hy + 1, INK);
      g.px(hx + k + 3, hy + 3, INK);
      g.line(hx + k - 2, hy + 4, hx + k + 1, hy - 1, BONE[4], 2);
      g.ball(hx - 3, hy - 4, 2.4, 3, r.slice(0, 3));
    } else {
      g.ball(hx + k + 0.5, hy + 1.6, o.snout, 2.2, r.slice(1), 0.1);
      g.rect(hx + k + o.snout - 1, hy, 2, 2, INK);
      if (snarl) {
        g.rect(hx + 3, hy + 4, o.snout + 3, 2, col("#7a2030"));
        for (let i = 0; i < 3; i++) g.rect(hx + 4 + i * 3, hy + 3, 1, 2, WHITE);
        g.rect(hx + 3, hy + 6, o.snout + 1, 1, r[1]);
      } else g.rect(hx + 4, hy + 3, o.snout + 1, 1, r[0]);
    }
    g.rect(hx + 1, hy - 2, 3, 2, INK);
    g.rect(hx + 2, hy - 2, 2, snarl ? 2 : 1, o.eye);
    return;
  }
  const front = dir === "down";
  if (o.ears === "tall") {
    for (const s of [-1, 1]) {
      g.poly([[hx + s * 1.5, hy - 3], [hx + s * 5.4, hy - 11], [hx + s * 6, hy]], r[s < 0 ? 3 : 1]);
      if (front) g.line(hx + s * 4, hy - 4, hx + s * 5, hy - 8, col("#a8707a"));
    }
  } else for (const s of [-1, 1]) g.ball(hx + s * k, hy - 4, 2.8, 2.6, r.slice(0, 3));
  g.ball(hx, hy, k + 0.6, k * 0.95, r, 0.25, 7);
  if (!front) return;
  if (o.pig) {
    g.ball(hx, hy + 3, 4.4, 3, ramp("#8a5a50", "#b57a6a", "#d9a08c"));
    g.rect(hx - 2, hy + 3, 1, 2, INK);
    g.rect(hx + 1, hy + 3, 1, 2, INK);
    for (const s of [-1, 1]) g.line(hx + s * 5, hy + 5, hx + s * 6.4, hy, BONE[4], 2);
  } else {
    g.ball(hx, hy + 3, 3.4, 3, r.slice(2));
    g.rect(hx - 1, hy + 1, 2, 2, INK);
    if (snarl) {
      g.rect(hx - 3, hy + 4, 6, 3, col("#7a2030"));
      for (const x of [-3, -1, 2]) g.rect(hx + x, hy + 4, 1, 2, WHITE);
    } else g.rect(hx - 1, hy + 4, 2, 1, r[0]);
  }
  for (const s of [-1, 1]) {
    const ex = hx + (s < 0 ? -5 : 2);
    g.rect(ex, hy - 2, 3, 2, INK);
    g.rect(ex + (s < 0 ? 1 : 0), hy - 2, 2, snarl ? 2 : 1, o.eye);
  }
}

function paintSkeleton(g, dir, a, cx) {
  const r = BONE, dark = ramp("#241c2c", "#3a2f40");
  const walk = a.state === "move" ? Math.sin(a.ph) : 0, side = dir === "right";
  const bob = a.state === "idle" ? (a.n > 1 ? 1 : 0) : a.state === "move" ? Math.round(Math.abs(Math.cos(a.ph))) : a.state === "windup" ? -1 : 1;
  const top = 7 + bob;
  for (const s of [-1, 1]) {
    const lift = Math.max(0, walk * s) * 3;
    const x = side ? cx + s * walk * 4 : cx + s * 3;
    g.line(side ? cx : cx + s * 2, top + 21, x, 32 - lift, r[s < 0 ? 3 : 1], 1);
    g.line(x, 32 - lift, x, 37 - lift, r[s < 0 ? 3 : 1], 1);
    g.rect(x - 1, 31 - lift, 2, 2, r[3]);
    g.rect(x - 1, 36 - lift, 4, 2, r[2]);
  }
  // Ribs over a dark cavity, tattered cloth at the hips.
  g.rect(cx - 5, top + 11, 10, 9, dark[0]);
  for (let i = 0; i < 4; i++) {
    g.rect(cx - 5, top + 11 + i * 2, 10, 1, r[i ? 2 : 3]);
    g.px(cx - 5, top + 12 + i * 2, r[1]);
    g.px(cx + 4, top + 12 + i * 2, r[1]);
  }
  g.rect(cx - 1, top + 11, 2, 11, r[dir === "up" ? 4 : 3]);
  const cloth = ramp("#3a2030", "#5c3040", "#7e4650");
  for (let x = -5; x < 5; x++) g.rect(cx + x, top + 20, 1, 4 + ((x + a.n + 10) % 3), cloth[x < -2 ? 2 : 1]);
  const s = side ? 1 : dir === "down" ? -1 : 1;
  const raise = a.state === "windup" ? -10 : a.state === "strike" ? 2 : 0;
  const hx = cx + s * (side ? 8 : 9), hy = top + 19 + raise + Math.round(walk);
  g.line(cx + s * 5, top + 12, cx + s * 7, top + 15 + raise * 0.5, r[3], 2);
  g.line(cx + s * 7, top + 15 + raise * 0.5, hx, hy, r[2], 2);
  g.line(cx - s * 5, top + 12, cx - s * 7, top + 18, r[1], 2);
  g.ball(cx + (side ? 1 : 0), top + 4, 5.6, 5.4, r, 0.1);
  if (dir !== "up") {
    const ox = side ? 2 : 0;
    g.rect(cx + ox - 3, top + 8, 6, 3, r[2]);
    for (let x = -2; x < 3; x += 2) g.rect(cx + ox + x, top + 9, 1, 2, r[0]);
    const eye = col(a.state === "windup" ? "#ffffff" : "#6fe0ff");
    for (const x of side ? [1, 4] : [-4, 1]) {
      g.rect(cx + x, top + 4, 3, 3, INK);
      g.px(cx + x + 1, top + 5, eye);
    }
    g.px(cx + ox, top + 7, INK);
  }
  return { cx: cx + (side ? 1 : 0), top, hx, hy };
}

// --- drawing ---------------------------------------------------------------

function monsterSpeciesId(monster) {
  const enemy = monster.enemy;
  if (MONSTER_SPRITES[enemy.id]) return enemy.id;
  // A boss made from a template without an id still finds its sprite.
  return Object.keys(MONSTER_SPRITES).find((id) => ENEMIES[id] && ENEMIES[id].name === enemy.name) || null;
}

function speciesFrame(id, dir, anim, n) {
  const def = MONSTER_SPRITES[id], flip = dir === "left";
  return cachedFrame(`mon:${id}:${dir}:${anim}:${n}`, () => {
    const roomy = new RoomyGrid(def.w, def.h, MONSTER_ROOM);
    const count = MONSTER_FRAMES[anim], t = n / count;
    def.paint(roomy, flip ? "right" : dir, { state: anim, n, t, ph: t * Math.PI * 2 });
    const { grid, x, y } = roomy.trimmed(), ax = def.ax - x, ay = def.ay - y;
    return bakeFrame((flip ? grid.flipped() : grid).outline(), flip ? grid.w - ax : ax, ay);
  });
}

const STRIKE_POSE_MS = 170; // the follow-through is held this long after a wind-up

// Which animation a monster is in, and how far along.
function monsterPose(monster, seed) {
  const now = gameNow(), def = MONSTER_SPRITES[monsterSpeciesId(monster)];
  const windup = monster.windupUntil || 0;
  if (now < windup) return ["windup", Math.floor(now / 90) % MONSTER_FRAMES.windup];
  if (monster.burst || (windup > 0 && now - windup < STRIKE_POSE_MS)) return ["strike", 0];
  if (monster.moving) return ["move", Math.floor((now + seed) / (def.moveMs || 95)) % MONSTER_FRAMES.move];
  return ["idle", Math.floor((now + seed) / (def.idleMs || 260)) % MONSTER_FRAMES.idle];
}

function entitySeed(entity) {
  const id = String(entity.id || "");
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973;
  return h;
}

const RANK_COLORS = { normal: "#f2f2ec", elite: "#ffb648", boss: "#ff7a6a" };

function rankOf(monster) {
  return monster.isBoss ? "boss" : monster.enemy.rank || "normal";
}

function monsterScale(monster) {
  return rankOf(monster) === "elite" ? 1.25 : 1;
}

// The frame a monster shows right now, with its cache key, scale and height
// above the ground; null for a species without art.
function monsterFrame(monster) {
  const id = monsterSpeciesId(monster);
  if (!id) return null;
  const def = MONSTER_SPRITES[id], dir = dir8To4(monster.dir || "down"), seed = entitySeed(monster);
  const [anim, n] = monsterPose(monster, seed);
  return {
    id, def, anim,
    frame: speciesFrame(id, dir, anim, n),
    key: `${id}:${dir}:${anim}:${n}`,
    scale: monsterScale(monster),
    lift: def.hover ? def.hover + Math.sin((gameNow() + seed) / 340) * 4 : 0,
  };
}

// Draws a monster's body and shadow. Returns the px height of its head above
// its feet, for whatever is written over it.
function drawMonsterBody(ctx, monster) {
  const now = gameNow(), pose = monsterFrame(monster);
  const x = Math.round(monster.pixelX + TILE_SIZE / 2), y = Math.round(monster.pixelY + FEET_DY);
  const hurt = monster.hitFlashUntil && now < monster.hitFlashUntil;
  if (!pose) {
    const radius = monster.isBoss ? 18 : 12;
    drawMonsterSprite(ctx, monster.pixelX, monster.pixelY, hurt ? "#f2f2ec" : monster.enemy.color, dir8To4(monster.dir || "down"), radius, monster.moving, monster.isBoss);
    return radius * 3;
  }
  const { id, frame, def, scale, lift, anim } = pose;
  // A blow flattens it for an instant; it springs back past its own height.
  let sx = 1, sy = 1;
  if (hurt) {
    const k = Math.sin((1 - (monster.hitFlashUntil - now) / 150) * Math.PI) * 0.16;
    sx = 1 + k;
    sy = 1 - k;
  }
  // Mid-leap the boss code draws the shadow where it will land.
  if (!monster.leap || !monster.leap.height) drawGroundShadow(ctx, x, y, Math.round(def.shadow * scale));
  const o = { scale, sx, sy }, rank = rankOf(monster), fy = Math.round(y - lift);
  if (rank === "elite") drawAura(ctx, frame, x, fy, o, eliteColor(monster), 0.75 + Math.sin(now / 220) * 0.25);
  else if (rank === "boss" && anim === "windup") drawAura(ctx, frame, x, fy, o, "#ffd98a", 0.9);
  const flash = hurt && monster.hitFlashUntil - now > 60;
  drawFrame(ctx, frame, x, fy, flash ? { ...o, image: tintedFrame(frame, "#ffffff") } : o);
  const head = headHeight(id) * scale;
  if (def.light) addLight(x, fy - head * 0.5, def.light.radius * scale, def.light.color, def.light.power);
  return head * sy + lift;
}

function eliteColor(monster) {
  const affix = monster.enemy.affixes && typeof ELITE_AFFIXES !== "undefined" && ELITE_AFFIXES[monster.enemy.affixes[0]];
  return affix ? affix.color : RANK_COLORS.elite;
}

// px from the feet to the top of its idle sprite.
function headHeight(id) {
  const f = speciesFrame(id, "down", "idle", 0);
  if (f.head === undefined) f.head = (f.ay - Math.floor(f.grid.data.findIndex((c) => c) / f.w)) * ART;
  return f.head;
}

function drawAura(ctx, frame, x, y, { scale, sx, sy }, color, alpha) {
  const rim = rimFrame(frame, color);
  const kx = scale * sx, ky = scale * sy;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(rim, x - (frame.ax + 1) * ART * kx, y - (frame.ay + 1) * ART * ky, (frame.w + 2) * ART * kx, (frame.h + 2) * ART * ky);
  ctx.restore();
}

// One species in a w x h box, for bestiaries and boss bars.
function drawMonsterPortrait(ctx, speciesId, x, y, w, h, dir = "down") {
  const def = MONSTER_SPRITES[speciesId];
  if (!def) return;
  const n = Math.floor(performance.now() / (def.idleMs || 260)) % MONSTER_FRAMES.idle;
  const frame = speciesFrame(speciesId, dir, "idle", n);
  const scale = Math.min(w / frame.cv.width, h / frame.cv.height);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(frame.cv, x + (w - frame.cv.width * scale) / 2, y + h - frame.cv.height * scale, frame.cv.width * scale, frame.cv.height * scale);
  ctx.restore();
}

// The blocky stand-in for any species without art of its own.
function drawMonsterSprite(ctx, px, py, color, dir, radius, moving, isBoss) {
  const scale = radius / 12;
  const x = Math.round(px + TILE_SIZE / 2), y = Math.round(py + FEET_DY);
  const n = moving ? Math.floor(gameNow() / 200) % 2 : 0;
  const flip = dir === "left";
  const frame = cachedFrame(`blob:${color}:${dir}:${n}:${!!isBoss}`, () => {
    const g = new PixelGrid(30, 28), r = rampFrom(color, 5);
    paintSlimeBody(g, 15, 25, n ? 10 : 9, n ? 12 : 14, r, flip ? "right" : dir, { state: "idle", t: n / 2 });
    if (isBoss) for (const s of [-1, 1]) g.poly([[15 + s * 3, 13], [15 + s * 8, 5], [15 + s * 8, 14]], r[4]);
    return bakeFrame((flip ? g.flipped() : g).outline(), 15, 25);
  });
  drawGroundShadow(ctx, x, y, Math.round(9 * scale));
  drawFrame(ctx, frame, x, y, { scale });
}
