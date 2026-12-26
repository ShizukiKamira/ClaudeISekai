// ---------------------------------------------------------------------------
// The map on M: a parchment sheet with one hand-drawn chart per place, inked
// and washed from its real tiles. Each chart is painted once (a little at a
// time after arriving somewhere, so opening it is instant) and kept; what the
// player has yet to see is only faintly sketched in.
// ---------------------------------------------------------------------------

const SHEET = { x: 5, y: 3, w: 790, h: 594 };
const CHART_AREA = { x: 40, y: 60, w: 720, h: 474 }; // the most a chart may cover
const CHART_ART = 2; // charts are kept at twice screen size, for looking closer
const CHART_ZOOM_MAX = 2.6;
const MAP_INK = "#3a2614";
const MAP_SERIF = "'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, 'Times New Roman', serif";

// --- pen and brush ---------------------------------------------------------
// Everything below draws in screen pixels, on a context already scaled up.

let quill = mulberry32(7);
const shake = (n) => (quill() - 0.5) * 2 * n;

function penInk(g, fill, width, color) {
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (width) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }
}

// Corners land a little off, and edges bow.
function penShape(g, pts, { fill = null, width = 1, color = MAP_INK, open = false, off = 0.3 } = {}) {
  const p = pts.map(([x, y]) => [x + shake(off), y + shake(off)]);
  g.beginPath();
  g.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length + (open ? 0 : 1); i++) {
    const [ax, ay] = p[i - 1], [bx, by] = p[i % p.length];
    const len = Math.hypot(bx - ax, by - ay) || 1, bow = shake(Math.min(0.8, len * 0.035)) / len;
    g.quadraticCurveTo((ax + bx) / 2 - (by - ay) * bow, (ay + by) / 2 + (bx - ax) * bow, bx, by);
  }
  if (!open) g.closePath();
  penInk(g, fill, width, color);
}

function penLine(g, pts, width = 1, color = MAP_INK) {
  penShape(g, pts, { width, color, open: true });
}

// A smooth stroke through the points.
function penCurve(g, pts, { fill = null, width = 1, color = MAP_INK, close = false } = {}) {
  g.beginPath();
  if (close) {
    const n = pts.length, mid = (i) => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
    g.moveTo(...mid(0));
    for (let i = 1; i <= n; i++) g.quadraticCurveTo(...pts[i % n], ...mid(i));
    g.closePath();
  } else {
    g.moveTo(...pts[0]);
    for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
    g.lineTo(...pts[pts.length - 1]);
  }
  penInk(g, fill, width, color);
}

function penRound(g, cx, cy, rx, ry = rx, { fill = null, width = 1, color = MAP_INK, from = 0, to = Math.PI * 2 } = {}) {
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, from, to);
  penInk(g, fill, width, color);
}

// The scalloped outline of a crown, a cloud, a puff of smoke.
function penCloud(g, cx, cy, rx, ry, bumps, opts = {}) {
  const start = quill() * Math.PI, pts = [];
  for (let i = 0; i < bumps; i++) {
    const a = start + (i / bumps) * Math.PI * 2, k = 0.86 + quill() * 0.18;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, a]);
  }
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i <= bumps; i++) {
    const [x, y, at] = pts[i % bumps], a = at - Math.PI / bumps, puff = 1.32 + quill() * 0.14;
    g.quadraticCurveTo(cx + Math.cos(a) * rx * puff, cy + Math.sin(a) * ry * puff, x, y);
  }
  g.closePath();
  penInk(g, opts.fill || null, opts.width === undefined ? 1 : opts.width, opts.color || MAP_INK);
}

function hatch(g, x, y, count, dx, dy, len, slant, color = "rgba(58,38,20,0.55)", width = 0.7) {
  g.beginPath();
  for (let i = 0; i < count; i++) {
    const px = x + dx * i + shake(0.3), py = y + dy * i + shake(0.3), l = len * (0.7 + quill() * 0.5);
    g.moveTo(px, py);
    g.lineTo(px + Math.cos(slant) * l, py + Math.sin(slant) * l);
  }
  penInk(g, null, width, color);
}

function tint(hex, amount) {
  const n = parseInt(hex.slice(1), 16), part = (shift) => Math.max(0, Math.min(255, ((n >> shift) & 255) + Math.round(amount)));
  return `#${((1 << 24) | (part(16) << 16) | (part(8) << 8) | part(0)).toString(16).slice(1)}`;
}

// --- trees and scrub, each kind of land its own ----------------------------
// fn(g, h, color): stands on (0, 0), about h tall.

const FLORA = {
  round(g, h, c) {
    const rx = h * 0.4, ry = h * 0.36, cy = -h * 0.62;
    penLine(g, [[-0.9, 0], [-0.7, -h * 0.34]], 0.9);
    penLine(g, [[1, 0], [0.8, -h * 0.34]], 0.9);
    penCloud(g, 0, cy, rx * 0.86, ry * 0.86, 7, { fill: c });
    g.save();
    g.clip();
    penCloud(g, rx * 0.5, cy + ry * 0.45, rx * 0.72, ry * 0.7, 6, { fill: tint(c, -30), width: 0 });
    penCloud(g, -rx * 0.35, cy - ry * 0.4, rx * 0.4, ry * 0.34, 5, { fill: tint(c, 24), width: 0 });
    g.restore();
    for (const [x, y] of [[-0.3, 0.05], [0.25, -0.25], [0.3, 0.45]]) penRound(g, x * rx, cy + y * ry, rx * 0.24, ry * 0.22, { from: 0.2, to: 2.4, width: 0.7 });
  },
  poplar(g, h, c) {
    penLine(g, [[0, 0], [0, -h * 0.25]], 1.1);
    penCurve(g, [[0, -h * 1.05], [h * 0.17, -h * 0.72], [h * 0.19, -h * 0.35], [0, -h * 0.14], [-h * 0.19, -h * 0.35], [-h * 0.17, -h * 0.72]], { close: true, fill: c });
    g.save();
    g.clip();
    g.fillStyle = tint(c, -28);
    g.fillRect(h * 0.03, -h * 1.1, h, h * 1.2);
    g.restore();
    hatch(g, h * 0.05, -h * 0.75, 4, 0, h * 0.14, h * 0.1, 0.9);
  },
  pine(g, h, c) {
    const w = h * 0.31;
    penLine(g, [[0, 0], [0, -h * 0.2]], 1.6);
    const side = (k) => [[w * 0.42 * k, -h * 0.72], [w * 0.22 * k, -h * 0.7], [w * 0.74 * k, -h * 0.44], [w * 0.4 * k, -h * 0.43], [w * k, -h * 0.13]];
    penShape(g, [[0, -h], ...side(1), [0, -h * 0.17], ...side(-1).reverse()], { fill: c, off: 0.4 });
    g.save();
    g.clip();
    g.fillStyle = tint(c, -26);
    g.beginPath();
    g.moveTo(0, -h);
    g.lineTo(w * 1.2, 0);
    g.lineTo(w * 0.1, 0);
    g.closePath();
    g.fill();
    g.restore();
    hatch(g, w * 0.12, -h * 0.66, 5, w * 0.08, h * 0.11, w * 0.34, 1);
  },
  // Broad, leaning, older than it should be.
  gnarl(g, h, c) {
    const lean = shake(h * 0.1);
    penCurve(g, [[-h * 0.16, 0], [-h * 0.06, -h * 0.12], [-h * 0.07 + lean, -h * 0.5], [h * 0.08 + lean, -h * 0.5], [h * 0.06, -h * 0.12], [h * 0.18, 0]], { fill: "#7d6448", width: 0.9 });
    for (const [x, y, k] of [[-0.24, -0.6, 0.8], [0.24, -0.58, 0.8], [0, -0.78, 1]]) {
      const cx = x * h + lean, cy = y * h;
      penCloud(g, cx, cy, h * 0.24 * k, h * 0.17 * k, 6, { fill: x > 0 ? tint(c, -18) : c });
      penRound(g, cx + h * 0.04, cy + h * 0.02, h * 0.09, h * 0.06, { from: 0.2, to: 2.3, width: 0.7 });
    }
  },
  dead(g, h) {
    const lean = shake(h * 0.12);
    penLine(g, [[0, 0], [lean * 0.4, -h * 0.4], [lean, -h * 0.85]], 1.5);
    for (const [at, dx, dy] of [[0.35, -0.3, -0.2], [0.5, 0.3, -0.24], [0.66, -0.2, -0.2], [0.72, 0.18, -0.22]]) {
      const x = lean * at, y = -h * at;
      penLine(g, [[x, y], [x + dx * h * 0.6, y + dy * h * 0.35], [x + dx * h, y + dy * h]], 0.9);
      penLine(g, [[x + dx * h * 0.6, y + dy * h * 0.35], [x + dx * h * 0.95, y + dy * h * 0.1]], 0.6);
    }
  },
  palm(g, h, c) {
    const lean = (quill() < 0.5 ? -1 : 1) * h * (0.12 + quill() * 0.12), top = -h * 0.72;
    penCurve(g, [[0, 0], [lean * 0.2, top * 0.5], [lean, top]], { width: 2.6 });
    penCurve(g, [[0, 0], [lean * 0.2, top * 0.5], [lean, top]], { width: 1.2, color: "#b98d58" });
    for (const [dx, dy, k] of [[-0.46, 0.1, 1], [0.46, 0.12, 0], [-0.36, -0.22, 1], [0.38, -0.2, 0], [0.03, -0.32, 1], [-0.2, 0.28, 0], [0.24, 0.28, 0]]) {
      const ex = lean + dx * h, ey = top + dy * h, mx = lean + dx * h * 0.5, my = top + dy * h * 0.5 - h * 0.13;
      g.beginPath();
      g.moveTo(lean, top);
      g.quadraticCurveTo(mx, my - h * 0.05, ex, ey);
      g.quadraticCurveTo(mx, my + h * 0.1, lean, top);
      penInk(g, k ? c : tint(c, -20), 0.8, MAP_INK);
    }
    penRound(g, lean + 1, top + 1.4, 1.1, 1.1, { fill: "#8a5a34", width: 0.6 });
  },
  // Buttressed trunk with its crown in flat tiers, high over everything else.
  kapok(g, h, c) {
    penCurve(g, [[-h * 0.17, 0], [-h * 0.05, -h * 0.14], [-h * 0.05, -h * 0.66], [h * 0.05, -h * 0.66], [h * 0.05, -h * 0.14], [h * 0.17, 0]], { fill: "#a08a68", width: 0.9 });
    penLine(g, [[0, -h * 0.05], [0, -h * 0.4]], 0.5);
    for (const [x, y, rx, k] of [[-0.2, -0.62, 0.22, 0], [0.22, -0.66, 0.22, -20], [0, -0.84, 0.33, 10]]) {
      penCloud(g, x * h, y * h, rx * h, h * 0.12, 7, { fill: tint(c, k) });
      hatch(g, x * h - rx * h * 0.3, y * h + h * 0.05, 4, rx * h * 0.22, 0, h * 0.05, 1.5);
    }
  },
  birch(g, h, c) {
    penShape(g, [[-1, 0], [-0.7, -h * 0.6], [0.7, -h * 0.6], [1, 0]], { fill: "#f4ecdc", width: 0.8 });
    for (let i = 1; i < 4; i++) penLine(g, [[-0.8, -h * 0.13 * i], [0.3, -h * 0.13 * i]], 0.7);
    penCloud(g, 0, -h * 0.72, h * 0.23, h * 0.26, 7, { fill: c, width: 0.9 });
    hatch(g, h * 0.03, -h * 0.7, 4, h * 0.035, h * 0.05, h * 0.09, 1.1);
  },
  fruit(g, h, c) {
    FLORA.round(g, h, c);
    for (const [x, y] of [[-0.2, -0.7], [0.12, -0.56], [0.18, -0.78], [-0.08, -0.48]]) penRound(g, x * h, y * h, 1.2, 1.2, { fill: "#c8452e", width: 0.5 });
  },
  // Brambles: loops of cane with thorns on.
  thicket(g, h, c) {
    penCloud(g, 0, -h * 0.26, h * 0.42, h * 0.24, 8, { fill: c, width: 0.6 });
    for (const [x0, x1, top] of [[-0.42, 0.12, 0.62], [-0.12, 0.42, 0.56], [-0.3, 0.32, 0.4]]) {
      penCurve(g, [[x0 * h, 0], [x0 * h * 0.8, -top * h], [x1 * h * 0.8, -top * h], [x1 * h, -h * 0.02]], { width: 0.9 });
      penLine(g, [[(x0 + x1) * h * 0.4, -top * h * 0.82], [(x0 + x1) * h * 0.4 + 1.6, -top * h * 0.82 - 2]], 0.7);
    }
  },
  bush(g, h, c) {
    penCloud(g, 0, -h * 0.34, h * 0.42, h * 0.28, 6, { fill: c, width: 0.9 });
    penRound(g, h * 0.06, -h * 0.3, h * 0.14, h * 0.1, { from: 0.2, to: 2.5, width: 0.6 });
  },
  crag(g, h) {
    penShape(g, [[-h * 0.55, 0], [-h * 0.36, -h * 0.5], [-h * 0.08, -h * 0.42], [h * 0.1, -h * 0.8], [h * 0.36, -h * 0.34], [h * 0.58, 0]], { fill: "#c3b69c", off: 0.7 });
    penShape(g, [[h * 0.1, -h * 0.8], [h * 0.36, -h * 0.34], [h * 0.58, 0], [h * 0.12, 0], [h * 0.18, -h * 0.36]], { fill: "#94866e", width: 0.6 });
    hatch(g, h * 0.2, -h * 0.4, 4, h * 0.07, h * 0.08, h * 0.2, 1.3);
    penLine(g, [[-h * 0.36, -h * 0.5], [-h * 0.26, -h * 0.22]], 0.6);
  },
  hill(g, h) {
    penCurve(g, [[-h * 1.3, 0], [-h * 0.7, -h * 0.5], [-h * 0.1, -h * 0.78], [h * 0.6, -h * 0.46], [h * 1.2, 0]], { fill: "rgba(176,164,96,0.4)", width: 1 });
    hatch(g, h * 0.15, -h * 0.62, 6, h * 0.14, h * 0.09, h * 0.26, 1.2);
  },
  reeds(g, h) {
    for (const [x, k] of [[-2.4, 0.7], [-0.6, 1], [1.2, 0.85], [2.8, 0.6]]) {
      penLine(g, [[x, 0], [x + 0.6, -h * k]], 0.8, "#5e5a34");
      if (k > 0.8) penLine(g, [[x + 0.6, -h * k], [x + 0.5, -h * k + 2.6]], 1.8, "#6e4526");
    }
  },
  tuft(g, h) {
    penLine(g, [[-2.4, -h * 0.7], [-0.7, 0], [0, -h], [0.9, 0], [2.7, -h * 0.75]], 0.7, "rgba(74,66,34,0.75)");
  },
  flower(g, h, c) {
    penLine(g, [[0, 0], [0.3, -h * 0.6]], 0.6, "#5a6a34");
    penRound(g, 0.3, -h * 0.75, 1.5, 1.4, { fill: c, width: 0.6 });
  },
  shroom(g, h, c) {
    penShape(g, [[-h * 0.1, 0], [-h * 0.08, -h * 0.5], [h * 0.08, -h * 0.5], [h * 0.1, 0]], { fill: "#eadcc0", width: 0.8 });
    penCurve(g, [[-h * 0.44, -h * 0.42], [-h * 0.34, -h * 0.86], [h * 0.34, -h * 0.86], [h * 0.44, -h * 0.42], [0, -h * 0.36]], { close: true, fill: c });
    for (const [x, y] of [[-0.14, -0.62], [0.12, -0.7], [0.2, -0.52]]) penRound(g, x * h, y * h, 1.1, 0.9, { fill: "#f4e6cc", width: 0 });
  },
  bloom(g, h, c) {
    penCurve(g, [[0, 0], [h * 0.06, -h * 0.3], [0, -h * 0.55]], { width: 1.3, color: "#4e6a34" });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      penRound(g, Math.cos(a) * h * 0.2, -h * 0.66 + Math.sin(a) * h * 0.16, h * 0.15, h * 0.13, { fill: c, width: 0.7 });
    }
    penRound(g, 0, -h * 0.66, h * 0.1, h * 0.09, { fill: "#f0c648", width: 0.7 });
  },
  glow(g) {
    for (const [x, y, r] of [[-2, -1, 1.5], [1.5, -2, 1.9]]) penRound(g, x, y, r, r * 0.8, { fill: "#6fc4b4", width: 0.6 });
  },
  stump(g, h) {
    penShape(g, [[-h * 0.3, 0], [-h * 0.24, -h * 0.36], [h * 0.24, -h * 0.36], [h * 0.3, 0]], { fill: "#a0784c", width: 0.9 });
    penRound(g, 0, -h * 0.36, h * 0.25, h * 0.12, { fill: "#e2c590", width: 0.9 });
    penRound(g, 0, -h * 0.36, h * 0.1, h * 0.05, { width: 0.5 });
  },
  hay(g, h) {
    penCurve(g, [[-h * 0.46, 0], [-h * 0.4, -h * 0.5], [0, -h * 0.76], [h * 0.4, -h * 0.5], [h * 0.46, 0]], { fill: "#e0b654", width: 0.9 });
    hatch(g, -h * 0.26, -h * 0.4, 5, h * 0.13, 0, h * 0.24, 1.4);
  },
  bones(g) {
    penLine(g, [[-3, -0.6], [3, -2.6]], 1.6, "#efe6d0");
    penLine(g, [[-3, -0.6], [3, -2.6]], 0.5);
    penRound(g, 3.4, -1, 1.2, 1.1, { fill: "#efe6d0", width: 0.6 });
  },
  web(g, h) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.2;
      penLine(g, [[0, -h * 0.4], [Math.cos(a) * h * 0.5, -h * 0.4 + Math.sin(a) * h * 0.4]], 0.5, "rgba(70,60,70,0.7)");
    }
    for (const r of [0.2, 0.36]) penRound(g, 0, -h * 0.4, h * r, h * r * 0.8, { width: 0.5, color: "rgba(70,60,70,0.7)" });
  },
  grave(g, h) {
    penShape(g, [[-h * 0.24, 0], [-h * 0.24, -h * 0.5], [-h * 0.1, -h * 0.74], [h * 0.12, -h * 0.74], [h * 0.24, -h * 0.5], [h * 0.24, 0]], { fill: "#cfc8bd", width: 0.9 });
    penLine(g, [[0, -h * 0.6], [0, -h * 0.24]], 0.7);
    penLine(g, [[-h * 0.1, -h * 0.48], [h * 0.1, -h * 0.48]], 0.7);
  },
  pillar(g, h) {
    penShape(g, [[-h * 0.17, 0], [-h * 0.15, -h * 0.66], [-h * 0.02, -h * 0.78], [h * 0.15, -h * 0.6], [h * 0.17, 0]], { fill: "#d9d0c4", width: 0.9 });
    hatch(g, h * 0.05, -h * 0.5, 4, 0, h * 0.12, h * 0.08, 1);
  },
  idol(g, h) {
    penShape(g, [[-h * 0.2, 0], [-h * 0.24, -h * 0.7], [0, -h * 0.94], [h * 0.24, -h * 0.7], [h * 0.2, 0]], { fill: "#a9ab94", width: 0.9 });
    for (const x of [-0.09, 0.09]) penRound(g, x * h, -h * 0.58, 1, 1.2, { fill: MAP_INK, width: 0 });
    penLine(g, [[-h * 0.1, -h * 0.32], [h * 0.1, -h * 0.32]], 0.9);
  },
  sheaf(g, h) {
    for (let i = -2; i <= 2; i++) {
      penLine(g, [[i * 0.5, 0], [i * h * 0.12, -h * 0.8]], 0.8, "#8a6420");
      penRound(g, i * h * 0.13, -h * 0.84, 0.9, 1.7, { fill: "#edc452", width: 0.5 });
    }
  },
  scarecrow(g, h) {
    penLine(g, [[0, 0], [0, -h * 0.8]], 1);
    penLine(g, [[-h * 0.36, -h * 0.52], [h * 0.36, -h * 0.52]], 1);
    penShape(g, [[-h * 0.16, -h * 0.56], [h * 0.16, -h * 0.56], [h * 0.2, -h * 0.2], [-h * 0.2, -h * 0.2]], { fill: "#b0573a", width: 0.8 });
    penRound(g, 0, -h * 0.72, h * 0.13, h * 0.13, { fill: "#edd9a4", width: 0.8 });
    penShape(g, [[-h * 0.24, -h * 0.8], [h * 0.24, -h * 0.8], [0, -h * 1.08]], { fill: "#8a6a42", width: 0.8 });
  },
  lamp(g, h) {
    penLine(g, [[0, 0], [0, -h * 0.7]], 0.9);
    penRound(g, 0, -h * 0.84, 1.5, 1.8, { fill: "#f6cf62", width: 0.7 });
  },
  planter(g) {
    penShape(g, [[-3, 0], [-3, -2.6], [3, -2.6], [3, 0]], { fill: "#a87a4c", width: 0.7 });
    for (const [x, c] of [[-2, "#c8584a"], [0, "#e4c24a"], [2, "#9a6ac0"]]) penRound(g, x, -3.6, 1.2, 1.2, { fill: c, width: 0.4 });
  },
  boat(g, h) {
    penCurve(g, [[-h * 0.5, -h * 0.3], [-h * 0.3, 0], [h * 0.3, 0], [h * 0.5, -h * 0.3]], { close: true, fill: "#a87a4c", width: 0.9 });
  },
  cart(g, h) {
    penShape(g, [[-h * 0.6, -h * 0.24], [-h * 0.5, -h * 0.6], [h * 0.42, -h * 0.6], [h * 0.52, -h * 0.24]], { fill: "#b98d58", width: 0.9 });
    penRound(g, 0, -h * 0.2, h * 0.22, h * 0.22, { fill: "#e6d2a4", width: 1 });
    penLine(g, [[h * 0.5, -h * 0.34], [h * 0.95, -h * 0.12]], 0.9);
  },
  signpost(g, h) {
    penLine(g, [[0, 0], [0, -h]], 1.1);
    penShape(g, [[-h * 0.3, -h * 0.96], [h * 0.34, -h * 0.96], [h * 0.52, -h * 0.8], [h * 0.34, -h * 0.64], [-h * 0.3, -h * 0.64]], { fill: "#d2ab6c", width: 0.8 });
  },
  crate(g, h) {
    penShape(g, [[-h * 0.3, 0], [-h * 0.3, -h * 0.5], [h * 0.3, -h * 0.5], [h * 0.3, 0]], { fill: "#bd9058", width: 0.8 });
    penLine(g, [[-h * 0.3, -h * 0.5], [h * 0.3, 0]], 0.5);
  },
  barrel(g, h) {
    penCurve(g, [[-h * 0.2, 0], [-h * 0.3, -h * 0.28], [-h * 0.2, -h * 0.56], [h * 0.2, -h * 0.56], [h * 0.3, -h * 0.28], [h * 0.2, 0]], { close: true, fill: "#a87a4c", width: 0.8 });
    penLine(g, [[-h * 0.24, -h * 0.3], [h * 0.24, -h * 0.3]], 0.6);
  },
};

// The woods of each land: [species, colour, how often], and how tall they stand.
const WOODS = {
  town: { tall: 20, gap: 0.62, kinds: [["round", "#8fae58", 3], ["round", "#a2b458", 2], ["poplar", "#7f9f56", 2]] },
  meadow: { tall: 20, gap: 0.62, kinds: [["round", "#97b05a", 3], ["poplar", "#86a256", 2], ["round", "#b4a84e", 1]] },
  glade: { tall: 21, gap: 0.5, kinds: [["round", "#7f9f50", 5], ["round", "#93ad54", 3], ["round", "#b79a48", 1], ["pine", "#628a58", 2]] },
  thornwild: { tall: 25, gap: 0.42, kinds: [["pine", "#48735e", 5], ["pine", "#557f62", 3], ["gnarl", "#5d8060", 2], ["gnarl", "#6d7f5a", 1]] },
  mire: { tall: 20, gap: 0.7, kinds: [["dead", "#000000", 4], ["gnarl", "#7f8658", 1]] },
  jungle: { tall: 25, gap: 0.46, kinds: [["palm", "#84a848", 5], ["kapok", "#54904e", 3], ["palm", "#6b9c46", 3], ["round", "#4f8a4a", 2]] },
  shrine_reach: { tall: 21, gap: 0.6, kinds: [["birch", "#c4b9da", 3], ["birch", "#b2c4cc", 2]] },
};

// What else is on the ground: [drawing, height, colour, share of them drawn].
const GROUND_COVER = {
  [TILE.BUSH]: ["bush", 10, "#87a052", 0.8], [TILE.ROCK]: ["crag", 11, null, 0.9], [TILE.TALLGRASS]: ["tuft", 5, null, 0.2], [TILE.REEDS]: ["reeds", 8, null, 0.35],
  [TILE.FLOWER]: ["flower", 6, "#d2604a", 0.22], [TILE.HERB]: ["tuft", 5, null, 0.4], [TILE.MOONLEAF]: ["flower", 7, "#9fd8e4", 1], [TILE.THICKET]: ["thicket", 13, "#6f7a56", 0.55],
  [TILE.GLOWCAP]: ["glow", 5, null, 0.55], [TILE.RUIN]: ["pillar", 13, null, 0.85], [TILE.GRAVE]: ["grave", 11, null, 1], [TILE.FRUIT_TREE]: ["fruit", 17, "#8fae52", 1],
  [TILE.PLANTER]: ["planter", 6, null, 1], [TILE.LAMP_POST]: ["lamp", 11, null, 1], [TILE.CRATES]: ["crate", 11, null, 1], [TILE.BARRELS]: ["barrel", 12, null, 1],
  [TILE.HAY]: ["hay", 12, null, 1], [TILE.SCARECROW]: ["scarecrow", 18, null, 1], [TILE.SIGNPOST]: ["signpost", 12, null, 1], [TILE.CART]: ["cart", 15, null, 1],
  [TILE.GIANT_SHROOM]: ["shroom", 15, "#b85a5a", 1], [TILE.GIANT_FLOWER]: ["bloom", 15, "#d8688a", 0.9], [TILE.BONES]: ["bones", 5, null, 0.7], [TILE.WEB]: ["web", 11, null, 0.3],
  [TILE.IDOL]: ["idol", 15, null, 1], [TILE.STUMP]: ["stump", 11, null, 0.8], [TILE.WHEAT]: ["sheaf", 8, null, 0.42], [TILE.ROWBOAT]: ["boat", 14, null, 1],
};

// A drawing is inked a few times over and then stamped, so a wood of hundreds
// costs no more than a handful.
const FLOWER_INKS = ["#d2604a", "#e2b43c", "#8a68b8", "#e4dcc8"];
const mapStamps = new Map();

function stampOf(kind, h, color, variant) {
  const key = `${kind}|${h}|${color}|${variant}`;
  if (!mapStamps.has(key)) {
    const w = Math.ceil(h * (kind === "hill" ? 3.2 : 2)) + 10, tall = Math.ceil(h * 1.25) + 8;
    const cv = makeCanvas(w * CHART_ART, tall * CHART_ART), g = cv.getContext("2d");
    g.scale(CHART_ART, CHART_ART);
    g.translate(w / 2, tall - 4);
    g.lineCap = g.lineJoin = "round";
    quill = mulberry32(variant * 977 + h * 31 + kind.length);
    const ink = kind === "flower" && color === "#d2604a" ? FLOWER_INKS[variant % FLOWER_INKS.length] : color;
    FLORA[kind](g, h, ink && ink !== "#000000" ? tint(ink, shake(9)) : ink);
    mapStamps.set(key, { cv, w, tall });
  }
  return mapStamps.get(key);
}

function drawStamp(g, kind, h, color, variant, x, y) {
  const s = stampOf(kind, h, color, variant);
  g.drawImage(s.cv, x - s.w / 2, y - s.tall + 4, s.w, s.tall);
}

// --- the places themselves -------------------------------------------------
// fn(g): stands on (0, 0), some 40 across and as tall.

function penAt(g, x, y, fn, k = 1) {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  fn();
  g.restore();
}

function penHouse(g, x, w, h, roof, { wall = "#ecdcb4", door = 0, chimney = false, storeys = 1 } = {}) {
  const eave = -h * 0.52, half = w / 2;
  if (chimney) penShape(g, [[x + half * 0.45, -h * 0.7], [x + half * 0.45, -h * 1.06], [x + half * 0.7, -h * 1.06], [x + half * 0.7, -h * 0.6]], { fill: "#b7a58c", width: 0.9 });
  penShape(g, [[x - half * 0.88, 0], [x - half * 0.88, eave], [x + half * 0.88, eave], [x + half * 0.88, 0]], { fill: wall });
  g.fillStyle = "rgba(90,60,30,0.2)";
  g.fillRect(x + half * 0.3, eave, half * 0.58, -eave);
  penShape(g, [[x - half * 1.08, eave + 1], [x - half * 0.7, -h], [x + half * 0.7, -h], [x + half * 1.08, eave + 1]], { fill: roof });
  const tiles = Math.max(4, Math.round(w / 5));
  hatch(g, x - half * 0.7, -h * 0.9, tiles, (half * 1.5) / tiles, 0, h * 0.26, 1.5, "rgba(50,20,10,0.5)");
  const dx = x + door * half;
  penShape(g, [[dx - 2.2, 0], [dx - 2.2, -h * 0.26], [dx, -h * 0.34], [dx + 2.2, -h * 0.26], [dx + 2.2, 0]], { fill: "#7a5030", width: 0.8, off: 0.1 });
  for (const wx of storeys > 1 ? [-0.6, -0.3, 0.3, 0.6] : [-0.52, 0.52]) {
    if (Math.abs(wx - door) < 0.22) continue;
    penShape(g, [[x + wx * half - 1.5, -h * 0.2], [x + wx * half - 1.5, -h * 0.36], [x + wx * half + 1.5, -h * 0.36], [x + wx * half + 1.5, -h * 0.2]], { fill: "#f2cc66", width: 0.7, off: 0.1 });
  }
}

function penSmoke(g, x, y) {
  penCurve(g, [[x, y], [x + 3, y - 4], [x - 2, y - 8], [x + 4, y - 12], [x + 1, y - 16]], { width: 0.8, color: "rgba(58,38,20,0.6)" });
}

// A market stall with its trade hung over it on a painted board.
function penStall(g, stripe, emblem) {
  penShape(g, [[-15, 0], [-15, -8], [15, -8], [15, 0]], { fill: "#c59a62" });
  hatch(g, -12, -7, 7, 4, 0, 6, 1.57, "rgba(58,38,20,0.35)");
  for (const x of [-14, 14]) penLine(g, [[x, -8], [x, -19]], 1.3);
  g.fillStyle = "rgba(60,40,24,0.35)";
  g.fillRect(-13.5, -18, 27, 10);
  for (let i = 0; i < 6; i++) {
    const x0 = -18 + i * 6, t0 = -13 + i * 4.33;
    penCurve(g, [[t0, -27], [x0, -18], [x0 + 1, -15.5], [x0 + 3, -14.6], [x0 + 5, -15.5], [x0 + 6, -18], [t0 + 4.33, -27]], { fill: i % 2 ? "#f2e6c8" : stripe, width: 0.8 });
  }
  penRound(g, 0, -34, 9, 8.6, { fill: "#f6e8c4", width: 1.4 });
  penRound(g, 0, -34, 7.4, 7, { width: 0.5 });
  penAt(g, 0, -34, () => emblem(g));
}

function penTent(g, x, w, h, c) {
  penShape(g, [[x - w / 2, 0], [x, -h], [x + w / 2, 0]], { fill: c });
  penShape(g, [[x, -h], [x + w / 2, 0], [x + w * 0.12, 0]], { fill: tint(c, -30), width: 0.8 });
  penShape(g, [[x - w * 0.12, 0], [x, -h * 0.6], [x + w * 0.1, 0]], { fill: "#4a3220", width: 0.7 });
  penLine(g, [[x, -h], [x - 1.4, -h - 3]], 0.9);
  penLine(g, [[x, -h], [x + 1.4, -h - 3]], 0.9);
}

function penFire(g, x, y, k = 1) {
  penCurve(g, [[x - 3.4 * k, y], [x - 3 * k, y - 4 * k], [x - 0.6 * k, y - 9 * k], [x + 2.6 * k, y - 5 * k], [x + 3.4 * k, y]], { close: true, fill: "#e8823c", width: 0.8 });
  penCurve(g, [[x - 1.4 * k, y], [x, y - 5 * k], [x + 1.6 * k, y]], { close: true, fill: "#f8d666", width: 0 });
  penLine(g, [[x - 4 * k, y + 0.6], [x + 4 * k, y - 0.6]], 1.4);
}

function penSkull(g, x, y, k = 1, fill = "#f2e8d2") {
  penCurve(g, [[x - 6 * k, y - 5 * k], [x - 5 * k, y - 11 * k], [x + 5 * k, y - 11 * k], [x + 6 * k, y - 5 * k], [x + 3.4 * k, y - 2 * k], [x + 3 * k, y + k], [x - 3 * k, y + k], [x - 3.4 * k, y - 2 * k]], { close: true, fill, width: 1.1 });
  for (const s of [-1, 1]) penRound(g, x + s * 2.4 * k, y - 5.4 * k, 1.6 * k, 1.8 * k, { fill: MAP_INK, width: 0 });
  penLine(g, [[x, y - 3 * k], [x, y - 2 * k]], 0.9);
  for (const t of [-1.4, 0, 1.4]) penLine(g, [[x + t * k, y - 0.8 * k], [x + t * k, y + k]], 0.6);
}

function penCrown(g, x, y, w) {
  const h = w * 0.62;
  penShape(g, [[x - w / 2, y], [x - w * 0.56, y - h], [x - w * 0.24, y - h * 0.5], [x, y - h * 1.15], [x + w * 0.24, y - h * 0.5], [x + w * 0.56, y - h], [x + w / 2, y]], { fill: "#ecc04a", width: 1 });
  for (const t of [-0.3, 0, 0.3]) penRound(g, x + t * w, y - h * 0.22, 0.9, 0.9, { fill: "#b03a2e", width: 0.4 });
}

const EMBLEMS = {
  guild(g) {
    penHouse(g, 0, 58, 34, "#a24434", { storeys: 2, chimney: true });
    penHouse(g, 0, 22, 40, "#8a3428", { wall: "#f2e4c0" });
    penLine(g, [[0, -40], [0, -54]], 1.2);
    penShape(g, [[0, -54], [14, -51], [10, -48], [14, -45], [0, -43]], { fill: "#e0b03c" });
    for (const s of [-1, 1]) penShape(g, [[s * 17 - 3, -17], [s * 17 + 3, -17], [s * 17 + 3, -8], [s * 17, -5.4], [s * 17 - 3, -8]], { fill: "#3f6f9a", width: 0.8 });
  },
  goods(g) {
    penStall(g, "#4f8dae", (c) => {
      penCurve(c, [[-3.6, 4.6], [-4.6, 0], [-1.4, -2], [-2.4, -4.6], [2.4, -4.6], [1.4, -2], [4.6, 0], [3.6, 4.6]], { close: true, fill: "#c79a56", width: 0.9 });
      penLine(c, [[-1.6, -2.2], [1.6, -2.2]], 0.9);
      penRound(c, 0, 1.6, 1.5, 1.5, { fill: "#f0cc52", width: 0.6 });
    });
  },
  smith(g) {
    penStall(g, "#b0503a", (c) => {
      penShape(c, [[-5.4, -3.4], [4.8, -3.4], [4.8, -1.6], [2, -0.2], [1.6, 1.8], [3.4, 4], [-3, 4], [-1.4, 1.8], [-1.6, -0.2], [-3.6, -1.2]], { fill: "#6d6e76", width: 0.9, off: 0.1 });
      penLine(c, [[1, -7], [4, -4.6]], 1.6);
    });
  },
  alchemist(g) {
    penStall(g, "#4f9a72", (c) => {
      penCurve(c, [[-1.4, -5.4], [-1.4, -1.6], [-4.8, 3], [-3, 5], [3, 5], [4.8, 3], [1.4, -1.6], [1.4, -5.4]], { fill: "#eef2dc", width: 0.9 });
      penCurve(c, [[-3, 1.4], [-4.2, 3.2], [-3, 4.6], [3, 4.6], [4.2, 3.2], [3, 1.4]], { close: true, fill: "#6cc08a", width: 0 });
      penLine(c, [[-2.4, -5.6], [2.4, -5.6]], 1.3);
    });
  },
  hunter(g) {
    penStall(g, "#8a8a3c", (c) => {
      penCurve(c, [[-2, -5.6], [4, -3.4], [4, 3.4], [-2, 5.6]], { width: 1.5, color: "#7a4a24" });
      penLine(c, [[-2, -5.6], [-2, 5.6]], 0.5);
      penLine(c, [[-5, 0], [5.4, 0]], 0.9);
      penShape(c, [[6.4, 0], [3.6, -1.6], [3.6, 1.6]], { fill: "#8a8c92", width: 0.6 });
    });
  },
  fountain(g) {
    penRound(g, 0, -4, 17, 6.4, { fill: "#cfc6b4" });
    penRound(g, 0, -5, 13.4, 4.4, { fill: "#8fbcc4", width: 0.8 });
    penShape(g, [[-2, -5], [-1.6, -15], [1.6, -15], [2, -5]], { fill: "#cfc6b4", width: 0.9 });
    penRound(g, 0, -15.6, 6, 2.2, { fill: "#cfc6b4", width: 0.9 });
    for (const s of [-1, 1]) {
      penCurve(g, [[0, -17], [s * 4, -25], [s * 7, -20], [s * 8, -13]], { width: 0.9, color: "#4f8a9c" });
      penCurve(g, [[0, -17], [s * 7, -28], [s * 12, -18], [s * 11.4, -8]], { width: 0.8, color: "#4f8a9c" });
    }
  },
  inn(g) {
    penHouse(g, 0, 44, 32, "#7d5a34", { storeys: 2, chimney: true });
    penSmoke(g, 13, -35);
    penLine(g, [[20, -20], [31, -20]], 1.2);
    penRound(g, 27, -12.6, 6.4, 6, { fill: "#f6e8c4", width: 1.1 });
    penShape(g, [[24, -15], [24, -9.6], [28.4, -9.6], [28.4, -15]], { fill: "#d89a3c", width: 0.8 });
    penRound(g, 29, -12.2, 1.5, 1.7, { width: 0.8 });
  },
  pier(g) {
    penCurve(g, [[-13, -6], [-9, 0], [9, 0], [13, -7]], { close: true, fill: "#a5764a" });
    penLine(g, [[0, -4], [0, -32]], 1.3);
    penCurve(g, [[1, -31], [13, -22], [12, -9], [1, -8]], { close: true, fill: "#f4e8ce", width: 0.9 });
    penCurve(g, [[-1, -28], [-9, -20], [-9, -10], [-1, -9]], { close: true, fill: "#d8604a", width: 0.9 });
  },
  well(g) {
    penShape(g, [[-7, 0], [-7, -7], [7, -7], [7, 0]], { fill: "#bdb4a4" });
    penRound(g, 0, -7, 7, 2.4, { fill: "#4f7f92" });
    for (const s of [-1, 1]) penLine(g, [[s * 6, -7], [s * 6, -16]], 1.2);
    penShape(g, [[-10, -15], [0, -22], [10, -15]], { fill: "#a24434" });
  },
  orchard(g) {
    penCurve(g, [[-9, -7], [-7, 0], [7, 0], [9, -7]], { close: true, fill: "#bd9058" });
    hatch(g, -6, -5, 5, 3, 0, 4, 1.5);
    for (const [x, y] of [[-5, -8], [0, -9.4], [5, -8], [-2, -11.4], [3, -11.6]]) penRound(g, x, y, 2.6, 2.5, { fill: "#cc4a34", width: 0.8 });
  },
  windmill(g) {
    penShape(g, [[-10, 0], [-6.6, -28], [6.6, -28], [10, 0]], { fill: "#f0e4ca" });
    hatch(g, 4, -24, 6, 0.6, 4, 4, 0.2);
    penCurve(g, [[-7.4, -27], [-5, -35], [5, -35], [7.4, -27]], { close: true, fill: "#a24434" });
    penShape(g, [[-2.6, 0], [-2.6, -7], [2.6, -7], [2.6, 0]], { fill: "#7a5030", width: 0.8 });
    for (let i = 0; i < 4; i++) {
      const a = 0.5 + (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), at = (r, o) => [c * r - s * o, -29 + s * r + c * o];
      penShape(g, [at(5, 0), at(21, 0), at(21, 5.4), at(5, 4.4)], { fill: "#faf2de", width: 0.8, off: 0.15 });
      for (const r of [9, 13, 17]) penLine(g, [at(r, 0), at(r, 5)], 0.5);
      penLine(g, [at(0, 0), at(22, 0)], 1.2);
    }
    penRound(g, 0, -29, 1.8, 1.8, { fill: MAP_INK, width: 0 });
  },
  farm(g) {
    penHouse(g, -6, 28, 26, "#b0503a", { wall: "#d8a878" });
    penShape(g, [[11, 0], [11, -24], [20, -24], [20, 0]], { fill: "#d6cbb6" });
    penCurve(g, [[10.6, -24], [12, -31], [19, -31], [20.4, -24]], { close: true, fill: "#8a94a0" });
    hatch(g, 16, -21, 5, 0, 4, 3.4, 0);
  },
  wheat(g) {
    for (const [x, k] of [[-9, 0.8], [9, 0.8], [0, 1]]) {
      for (let i = -3; i <= 3; i++) {
        penLine(g, [[x + i * 0.5, 0], [x + i * 0.7, -10 * k], [x + i * 2.3 * k, -21 * k]], 0.9, "#a87a24");
        penRound(g, x + i * 2.4 * k, -22 * k, 1.2, 2.8, { fill: "#f0c652", width: 0.6 });
      }
      penLine(g, [[x - 3, -10 * k], [x + 3, -10 * k]], 2, "#b0503a");
    }
  },
  bridge(g) {
    penCurve(g, [[-19, 0], [-9, -9], [0, -11.6], [9, -9], [19, 0], [13, 0], [6, -5], [0, -6.4], [-6, -5], [-13, 0]], { close: true, fill: "#d0c2a6" });
    penCurve(g, [[-19, -6], [-9, -15], [0, -17.4], [9, -15], [19, -6]], { width: 1.1 });
    for (const [x, y] of [[-19, 0], [-9, -9], [0, -11.4], [9, -9], [19, 0]]) penLine(g, [[x, y], [x, y - 6]], 1);
  },
  meadow(g) {
    penCurve(g, [[-10, 0], [-11, -7], [-3, -10], [2, -8], [5, -12], [10, -9], [9, -4], [6, 0]], { close: true, fill: "#c9a878" });
    for (const x of [4.4, 7.4]) penCurve(g, [[x, -10.6], [x - 3, -18], [x - 1, -20], [x + 1.4, -12]], { fill: "#c9a878", width: 0.9 });
    penRound(g, 7.4, -8.6, 0.8, 0.8, { fill: MAP_INK, width: 0 });
    penRound(g, -10.6, -3.4, 2.4, 2.3, { fill: "#f4ecdc", width: 0.8 });
    for (const [x, c] of [[-17, "#d2604a"], [14, "#8a68b8"], [18, "#e2b43c"]]) penAt(g, x, 0, () => FLORA.flower(g, 9, c));
  },
  // A fallen star in a ring of flowers.
  clearing(g) {
    penRound(g, 0, -5, 17, 6.6, { fill: "#a9b878" });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      penRound(g, Math.cos(a) * 17, -5 + Math.sin(a) * 6.6, 1.9, 1.8, { fill: i % 2 ? "#e8d06a" : "#d87a8a", width: 0.6 });
    }
    const point = (i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 3.2 : 7.6; return [Math.cos(a) * r, -12 + Math.sin(a) * r]; };
    penShape(g, Array.from({ length: 10 }, (_, i) => point(i)), { fill: "#f2dc8a", width: 1 });
    for (const x of [-5, 0, 5]) penLine(g, [[x * 0.7 + 5, -23], [x + 9, -31]], 0.8, "#8a7a4a");
  },
  // A heron, minding its own business.
  lake(g) {
    penLine(g, [[-1, 0], [-0.4, -9]], 0.9);
    penLine(g, [[2, 0], [1.4, -9]], 0.9);
    penCurve(g, [[-8, -11], [-2, -17], [5, -15], [4, -9], [-3, -8.6]], { close: true, fill: "#b4c4cc" });
    penCurve(g, [[3.6, -14], [8, -18], [3.6, -23], [6, -27]], { width: 2.6 });
    penCurve(g, [[3.6, -14], [8, -18], [3.6, -23], [6, -27]], { width: 1.2, color: "#d4dee0" });
    penShape(g, [[6, -29], [14.6, -26.4], [6.4, -25.4]], { fill: "#e0a040", width: 0.8 });
    for (const [x, y, w] of [[-9, 0.6, 7], [6, 0.6, 9], [-3, 3, 5]]) penLine(g, [[x - w / 2, y], [x + w / 2, y]], 0.8, "#4f8a9c");
  },
  camp(g) {
    penTent(g, -12, 20, 18, "#b98454");
    penTent(g, 13, 18, 15, "#a06a48");
    penFire(g, 0, 1, 0.9);
    penLine(g, [[-23, 0], [-23, -26]], 1.2);
    penShape(g, [[-23, -26], [-12, -23], [-23, -19]], { fill: "#b03a2e", width: 0.9 });
  },
  ruin(g) {
    for (const [x, h, w] of [[-16, 17, 5], [-7, 24, 5.4], [6, 21, 5.4], [16, 13, 5]]) {
      penShape(g, [[x - w / 2, 0], [x - w / 2 + 0.6, -h], [x + w / 2 - 0.6, -h - 1.4], [x + w / 2, 0]], { fill: "#d6ccbc" });
      hatch(g, x + 0.6, -h + 4, 4, 0.1, h / 5, 2.4, 0.6);
    }
    penShape(g, [[-10.6, -24], [-10, -28], [9, -26], [9.4, -22]], { fill: "#e2d9c8" });
    penRound(g, 0, 0.6, 8, 2.4, { fill: "#9fd8e4", width: 0.7 });
  },
  tree(g) {
    FLORA.gnarl(g, 46, "#7f9f50");
  },
  // Older than the town, and awake.
  kelish(g) {
    for (const [x0, x1] of [[-8, -30], [-5, -18], [6, 20], [9, 31]]) penCurve(g, [[x0, -8], [(x0 + x1) / 2, -7], [x1 * 0.86, 1], [x1, -2]], { width: 3 });
    penCurve(g, [[-15, 1], [-9, -10], [-10, -34], [-14, -40], [14, -40], [10, -34], [9, -10], [15, 1]], { fill: "#6d5038", width: 1.3 });
    for (const [x, y, rx, ry, k] of [[-19, -45, 14, 9, -6], [19, -45, 14, 9, -22], [0, -54, 18, 11, 4]]) {
      penCloud(g, x, y, rx, ry, 8, { fill: tint("#4c6f56", k), width: 1.2 });
      hatch(g, x - 3, y + 2, 5, 3.4, 0, 5, 1.2);
    }
    for (const s of [-1, 1]) {
      penShape(g, [[s * 1.6, -26], [s * 7.4, -30], [s * 6.4, -24.6]], { fill: "#ff6a34", width: 1 });
      penRound(g, s * 4.8, -26.8, 0.9, 0.9, { fill: "#fff0a8", width: 0 });
    }
    penShape(g, [[-6.4, -17], [-3.6, -19.6], [-1.6, -17], [1, -19.8], [3, -17], [6.4, -19], [4, -11.6], [1.4, -13.6], [-1, -11], [-3.6, -13.4]], { fill: "#2c1a10", width: 1 });
    for (const [x, a] of [[-27, -1], [27, 1]]) penCurve(g, [[x * 0.5, -36], [x * 0.9, -34], [x, -27], [x + a * 2, -23]], { width: 1.8 });
  },
  slime(g) {
    penCurve(g, [[-19, 0], [-19, -10], [-9, -21], [9, -21], [19, -10], [19, 0], [0, 2.4]], { close: true, fill: "#7fbf7a", width: 1.3 });
    penCurve(g, [[-12, -8], [-11, -14], [-5, -17]], { width: 2.4, color: "rgba(255,255,255,0.6)" });
    for (const s of [-1, 1]) penRound(g, s * 5, -9, 1.9, 2.5, { fill: MAP_INK, width: 0 });
    penRound(g, 0, -5.4, 3, 1.8, { from: 0.1, to: 3, width: 1.1 });
    penCrown(g, 0, -20, 16);
  },
  swamp(g) {
    penAt(g, -7, 0, () => FLORA.dead(g, 32));
    penAt(g, 9, 0, () => FLORA.reeds(g, 15));
    penRound(g, 0, 1, 18, 3.4, { fill: "rgba(96,120,96,0.55)", width: 0.8 });
    for (const [x, y, r] of [[12, -22, 2.6], [2, -29, 1.8]]) {
      penRound(g, x, y, r * 2, r * 2, { fill: "rgba(150,220,200,0.45)", width: 0 });
      penRound(g, x, y, r, r, { fill: "#d6f4dc", width: 0.7 });
    }
  },
  web(g) {
    for (const s of [-1, 1]) penAt(g, s * 17, 0, () => FLORA.dead(g, 34));
    const thread = "#6a5c62", spoke = (i, r) => [Math.cos((i / 8) * Math.PI * 2 + 0.2) * r, -19 + Math.sin((i / 8) * Math.PI * 2 + 0.2) * r * 0.82];
    for (let i = 0; i < 8; i++) penLine(g, [[0, -19], spoke(i, 16)], 0.7, thread);
    for (const r of [5, 9, 13]) penShape(g, Array.from({ length: 8 }, (_, i) => spoke(i, r)), { width: 0.6, color: thread });
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) penCurve(g, [[0, -18], [s * 6, -23 + i * 2.6], [s * 8.4, -17 + i * 3.4]], { width: 1 });
    penRound(g, 0, -15.6, 3.6, 4.4, { fill: "#4a3034" });
    penRound(g, 0, -20.4, 2.3, 2.1, { fill: "#4a3034" });
    penRound(g, 0, -15.4, 1.2, 1.6, { fill: "#d84a34", width: 0 });
  },
  shrine(g) {
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + (i / 8) * Math.PI, far = i % 2 ? 24 : 28;
      penLine(g, [[Math.cos(a) * 19, -17 + Math.sin(a) * 19], [Math.cos(a) * far, -17 + Math.sin(a) * far]], 1, "#b08a3c");
    }
    const arch = (r) => { g.lineTo(-r, -18); g.arc(0, -18, r, Math.PI, 0); g.lineTo(r, 0); };
    g.beginPath();
    g.moveTo(-9, 0);
    arch(9);
    penInk(g, "#fdf6d8", 0.9, MAP_INK);
    penCurve(g, [[-4, -3], [-3, -12], [2, -16], [4, -8], [2, -2]], { close: true, fill: "rgba(170,140,230,0.5)", width: 0 });
    g.beginPath();
    g.moveTo(-15, 0);
    arch(15);
    g.lineTo(9.4, 0);
    g.lineTo(9.4, -18);
    g.arc(0, -18, 9.4, 0, Math.PI, true);
    g.lineTo(-9.4, 0);
    g.closePath();
    penInk(g, "#c4bccf", 1.2, MAP_INK);
    for (const [x, y] of [[-12, -8], [12, -8], [-11, -24], [11, -24], [0, -30]]) penRound(g, x, y, 1.2, 1.2, { fill: "#7a6aa8", width: 0.5 });
    penShape(g, [[-19, 3], [-19, 0], [19, 0], [19, 3]], { fill: "#d8d0c4", width: 0.9 });
  },
  crypt(g) {
    penShape(g, [[-15, 0], [-15, -18], [15, -18], [15, 0]], { fill: "#bdb6bc" });
    penShape(g, [[-19, -18], [0, -29], [19, -18]], { fill: "#9a939e" });
    for (const x of [-12, 12]) penShape(g, [[x - 2, 0], [x - 2, -18], [x + 2, -18], [x + 2, 0]], { fill: "#d8d2d4", width: 0.9 });
    penShape(g, [[-6, 0], [-6, -11], [0, -15], [6, -11], [6, 0]], { fill: "#2c2028" });
    penSkull(g, 0, -20, 0.62);
    for (const [x, h] of [[-25, 11], [24, 12]]) penAt(g, x, 1, () => FLORA.grave(g, h));
  },
  temple(g) {
    for (let i = 0; i < 4; i++) {
      const w = 24 - i * 5.4, y = -i * 7.4;
      penShape(g, [[-w, y], [-w + 1.6, y - 7.4], [w - 1.6, y - 7.4], [w, y]], { fill: tint("#c9bd98", -i * 4) });
      hatch(g, w * 0.3, y - 5.6, 4, w * 0.16, 0, 4, 1.4);
    }
    penShape(g, [[-3, 0], [-2, -29.6], [2, -29.6], [3, 0]], { fill: "#e2d8b8", width: 0.8 });
    for (let y = -4; y > -29; y -= 4) penLine(g, [[-2.6, y], [2.6, y]], 0.5);
    penShape(g, [[-6, -29.6], [-6, -38], [6, -38], [6, -29.6]], { fill: "#b3a680" });
    penRound(g, 0, -33.6, 2, 2.6, { fill: "#2c2018", width: 0.6 });
    for (const [x, y, l] of [[-19, -7, 9], [-12, -22, 10], [15, -14, 11], [5, -38, 8]]) penCurve(g, [[x, y], [x + 2, y + l * 0.4], [x - 1, y + l * 0.7], [x + 1, y + l]], { width: 1.6, color: "#5a8a42" });
  },
  bear(g) {
    penCloud(g, 0, -13, 23, 15, 9, { fill: "#a89a82", width: 1.2 });
    hatch(g, 10, -22, 6, 1.6, 3, 7, 1.1);
    penCurve(g, [[-12, 1], [-11, -14], [0, -21], [11, -14], [12, 1]], { fill: "#33241a" });
    for (const s of [-1, 1]) penRound(g, s * 5.6, -11.6, 2.6, 2.6, { fill: "#8a5c38" });
    penRound(g, 0, -6.4, 7.6, 7, { fill: "#9c6a42" });
    penRound(g, 0, -4, 3.6, 2.9, { fill: "#d8b088", width: 0.8 });
    penRound(g, 0, -5.4, 1.3, 1, { fill: MAP_INK, width: 0 });
    for (const s of [-1, 1]) penRound(g, s * 3, -8.4, 0.9, 1, { fill: MAP_INK, width: 0 });
  },
  horns(g) {
    for (const s of [-1, 1]) penCurve(g, [[s * 5, -16], [s * 15, -18], [s * 21, -27], [s * 19, -34], [s * 14, -24], [s * 5, -21]], { close: true, fill: "#e6d4ac", width: 1.1 });
    penCurve(g, [[-7, -19], [-6, -23], [6, -23], [7, -19], [5, -10], [4, 0], [-4, 0], [-5, -10]], { close: true, fill: "#f2e8d2", width: 1.2 });
    for (const s of [-1, 1]) {
      penShape(g, [[s * 1.8, -15], [s * 5.4, -17.4], [s * 4.6, -12.6]], { fill: MAP_INK, width: 0 });
      penRound(g, s * 1.5, -3.6, 0.8, 1.4, { fill: MAP_INK, width: 0 });
    }
    hatch(g, 1.6, -12, 4, 0.2, 2.4, 2.6, 0.5);
  },
  // Two loops and a head of whatever gave the river its name.
  river(g) {
    for (const [x, r] of [[-13, 7], [2, 8.4]]) {
      g.beginPath();
      g.arc(x, 0, r, Math.PI, 0);
      g.arc(x, 0, r - 4.6, 0, Math.PI, true);
      g.closePath();
      penInk(g, "#6f9a5c", 1.1, MAP_INK);
      for (let i = 1; i < 5; i++) {
        const c = Math.cos((i / 5) * Math.PI), s = Math.sin((i / 5) * Math.PI);
        penLine(g, [[x - c * r, -s * r], [x - c * (r + 2.4), -s * (r + 2.4)]], 1);
      }
    }
    penCurve(g, [[14, 0], [14, -12], [18, -19], [26, -17], [30, -13], [24, -12], [19, -11], [19.4, 0]], { close: true, fill: "#7faa66", width: 1.2 });
    penRound(g, 21.4, -15.6, 0.9, 0.9, { fill: MAP_INK, width: 0 });
    penLine(g, [[29, -13], [34, -14], [33, -12]], 0.8, "#b03a2e");
    for (const [x, w] of [[-13, 18], [3, 20], [17, 12]]) penLine(g, [[x - w / 2, 1.6], [x + w / 2, 1.6]], 0.9, "#4f8a9c");
  },
  door(g) {
    penShape(g, [[-6, 0], [-6, -11], [0, -16], [6, -11], [6, 0]], { fill: "#7a5030" });
    penRound(g, 3, -6, 0.8, 0.8, { fill: "#f0cc52", width: 0.4 });
  },
  king(g) {
    penSkull(g, 0, -2, 1.3);
    penCrown(g, 0, -16, 18);
  },
  grave(g) {
    FLORA.grave(g, 26);
  },
  chest(g) {
    penShape(g, [[-10, 0], [-10, -8], [10, -8], [10, 0]], { fill: "#a5703c" });
    penCurve(g, [[-10, -8], [-9, -15], [9, -15], [10, -8]], { close: true, fill: "#bd8448" });
    penRound(g, 0, -7.4, 2, 2.4, { fill: "#f0cc52", width: 0.8 });
  },
  bones(g) {
    penSkull(g, 0, -4, 0.9);
    penLine(g, [[-10, 2], [10, -4]], 1.6);
    penLine(g, [[-10, -4], [10, 2]], 1.6);
  },
  placed(g) {
    penShape(g, [[-7, 0], [-7, -6], [7, -6], [7, 0]], { fill: "#bd9058" });
    penLine(g, [[-9, -6], [9, -6]], 1.6);
  },
  campfire(g) {
    penFire(g, 0, 0, 1.3);
  },
  quest_board(g) {
    for (const x of [-8, 8]) penLine(g, [[x, 0], [x, -17]], 1.4);
    penShape(g, [[-11, -5], [-11, -16], [11, -16], [11, -5]], { fill: "#bd9058" });
    for (const [x, y] of [[-6, -14], [0, -13], [5, -14.4], [-3, -9]]) penShape(g, [[x - 2, y], [x + 2, y], [x + 2, y + 4.4], [x - 2, y + 4.4]], { fill: "#f8eed2", width: 0.6 });
  },
  gate(g) {
    for (const s of [-1, 1]) {
      penShape(g, [[s * 13 - 4.4, 0], [s * 13 - 4.4, -21], [s * 13 + 4.4, -21], [s * 13 + 4.4, 0]], { fill: "#d8ccb4" });
      penShape(g, [[s * 13 - 6, -21], [s * 13, -31], [s * 13 + 6, -21]], { fill: "#3f6f9a" });
      hatch(g, s * 13 + 1, -17, 4, 0, 4, 3, 0);
    }
    penShape(g, [[-9, -7], [-9, -17], [9, -17], [9, -7], [6, -11], [0, -13], [-6, -11]], { fill: "#d8ccb4" });
  },
  // Where the road goes on under the trees.
  trailhead(g) {
    penLine(g, [[0, 0], [0, -23]], 1.8);
    penShape(g, [[-13, -22], [9, -22], [14, -18], [9, -14], [-13, -14]], { fill: "#dcb878", width: 1.1 });
    penLine(g, [[-8, -18], [6, -18]], 0.9);
    penLine(g, [[3, -20], [6, -18], [3, -16]], 0.9);
  },
};

// --- the sheet itself ------------------------------------------------------

function sheetNoise(x, y) {
  return noise2(x, y) * 0.55 + noise2(x * 2.3 + 40, y * 2.3 + 9) * 0.3 + noise2(x * 5.1 + 7, y * 5.1 + 80) * 0.15;
}

// Old paper: blotched, creased where it was folded, and burnt round the edge.
let mapPaper = null;

function* paintPaper() {
  const { w, h } = SHEET, cv = makeCanvas(w, h), g = cv.getContext("2d"), img = g.createImageData(w, h), px = img.data;
  const folds = (d) => (d === 0 ? -0.1 : d === 1 ? 0.05 : Math.abs(d) < 12 ? (d < 0 ? -0.0022 : 0.0016) * (12 - Math.abs(d)) : 0);
  const foldX = [Math.round(w * 0.335), Math.round(w * 0.668)], foldY = Math.round(h * 0.5);
  for (let y = 0, i = 0; y < h; y++) {
    if (y % 12 === 0) yield;
    for (let x = 0; x < w; x++, i += 4) {
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      const burn = edge < 46 ? edge - 1 - sheetNoise(x / 15, y / 15) * 11 - noise2(x / 3.2, y / 3.2) * 3 : 46;
      if (burn < 0) continue;
      let shade = 0.93 + sheetNoise(x / 92, y / 92) * 0.15 + (pixelHash(x, y, 3) - 0.5) * 0.035 + (noise2(x / 60, y / 1.6) - 0.5) * 0.022;
      for (const c of foldX) if (Math.abs(x - c) < 14) shade += folds(x - c - Math.round(noise2(y / 30, c) * 2));
      if (Math.abs(y - foldY) < 14) shade += folds(y - foldY - Math.round(noise2(x / 30, foldY) * 2));
      const age = Math.max(0, 1 - burn / 46) ** 2.2, stain = Math.max(0, sheetNoise(x / 130 + 9, y / 130 + 4) - 0.6) * 1.1;
      let r = 233 * shade - age * 62 - stain * 60, gr = 211 * shade - age * 84 - stain * 72, b = 165 * shade - age * 86 - stain * 80;
      if (burn < 9) {
        const k = (burn / 9) ** 0.8;
        r = 26 + (r - 26) * k;
        gr = 15 + (gr - 15) * k * 0.92;
        b = 9 + (b - 9) * k * 0.86;
      }
      px[i] = r;
      px[i + 1] = gr;
      px[i + 2] = b;
      px[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  mapPaper = cv;
}

// --- shorelines and roads --------------------------------------------------

const CONTOUR_RES = 3; // samples to a tile

// A tile mask as a smooth field, padded so that whatever runs off the map
// closes outside it: { f, nx, ny }, sample (i, j) at tile ((i - pad) / res).
function maskField(map, is, { soften = 0.5, wander = 0.35, seed = 5 } = {}) {
  const rows = map.length, cols = map[0].length, pad = CONTOUR_RES * 2;
  const raw = (x, y) => (is(map[Math.max(0, Math.min(rows - 1, y))][Math.max(0, Math.min(cols - 1, x))]) ? 1 : 0);
  const soft = [];
  for (let y = -3; y < rows + 3; y++) {
    const row = new Float32Array(cols + 6);
    for (let x = -3; x < cols + 3; x++) {
      const near = raw(x - 1, y) + raw(x + 1, y) + raw(x, y - 1) + raw(x, y + 1), far = raw(x - 1, y - 1) + raw(x + 1, y - 1) + raw(x - 1, y + 1) + raw(x + 1, y + 1);
      row[x + 3] = raw(x, y) * (1 - soften) + (near / 4) * soften * 0.66 + (far / 4) * soften * 0.34;
    }
    soft.push(row);
  }
  const nx = cols * CONTOUR_RES + pad * 2 + 1, ny = rows * CONTOUR_RES + pad * 2 + 1, f = new Float32Array(nx * ny);
  for (let j = 1; j < ny - 1; j++) {
    for (let i = 1; i < nx - 1; i++) {
      let x = (i - pad) / CONTOUR_RES, y = (j - pad) / CONTOUR_RES;
      x += (noise2(x * 0.9 + seed, y * 0.9) - 0.5) * 2 * wander;
      y += (noise2(x * 0.9 + 60, y * 0.9 + seed) - 0.5) * 2 * wander;
      const tx = Math.max(-3, Math.min(cols + 1.99, x - 0.5)), ty = Math.max(-3, Math.min(rows + 1.99, y - 0.5));
      const x0 = Math.floor(tx), y0 = Math.floor(ty), fx = tx - x0, fy = ty - y0, a = soft[y0 + 3], b = soft[y0 + 4];
      f[j * nx + i] = (a[x0 + 3] * (1 - fx) + a[x0 + 4] * fx) * (1 - fy) + (b[x0 + 3] * (1 - fx) + b[x0 + 4] * fx) * fy;
    }
  }
  return { f, nx, ny, pad };
}

// How far each sample lies inside the shape, in tiles.
function depthField({ f, nx, ny, pad }, level) {
  const d = new Float32Array(nx * ny), step = 1 / CONTOUR_RES, diag = step * Math.SQRT2;
  for (let k = 0; k < d.length; k++) d[k] = f[k] > level ? 99 : 0;
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const k = j * nx + i;
    if (d[k]) d[k] = Math.min(d[k], d[k - 1] + step, d[k - nx] + step, d[k - nx - 1] + diag, d[k - nx + 1] + diag);
  }
  for (let j = ny - 2; j > 0; j--) for (let i = nx - 2; i > 0; i--) {
    const k = j * nx + i;
    if (d[k]) d[k] = Math.min(d[k], d[k + 1] + step, d[k + nx] + step, d[k + nx + 1] + diag, d[k + nx - 1] + diag);
  }
  return { f: d, nx, ny, pad };
}

// The loops along which a field crosses a level, as [x, y] in tiles.
function contourLoops({ f, nx, ny, pad }, level) {
  const links = new Map(); // edge id -> the edges it joins; ids: 2 * sample (+1 when the edge runs down)
  const join = (a, b) => {
    for (const [p, q] of [[a, b], [b, a]]) {
      const l = links.get(p);
      if (l) l.push(q);
      else links.set(p, [q]);
    }
  };
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i;
      const code = (f[k] > level ? 1 : 0) | (f[k + 1] > level ? 2 : 0) | (f[k + nx + 1] > level ? 4 : 0) | (f[k + nx] > level ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const top = k * 2, left = k * 2 + 1, right = (k + 1) * 2 + 1, bottom = (k + nx) * 2;
      if (code === 1 || code === 14) join(left, top);
      else if (code === 2 || code === 13) join(top, right);
      else if (code === 4 || code === 11) join(right, bottom);
      else if (code === 8 || code === 7) join(bottom, left);
      else if (code === 3 || code === 12) join(left, right);
      else if (code === 6 || code === 9) join(top, bottom);
      else if (code === 5) { join(left, top); join(right, bottom); } else { join(top, right); join(bottom, left); }
    }
  }
  const spot = (edge) => {
    const k = edge >> 1, down = edge & 1, i = k % nx, j = (k - i) / nx;
    const a = f[k], b = f[down ? k + nx : k + 1], t = (level - a) / (b - a);
    return [(i + (down ? 0 : t) - pad) / CONTOUR_RES, (j + (down ? t : 0) - pad) / CONTOUR_RES];
  };
  const loops = [];
  for (const first of links.keys()) {
    if (!links.get(first).length) continue;
    const loop = [];
    let at = first;
    while (at !== undefined) {
      loop.push(spot(at));
      const next = links.get(at).pop();
      if (next === undefined) break;
      const back = links.get(next);
      back.splice(back.indexOf(at), 1);
      at = next;
    }
    if (loop.length > 5) loops.push(loop);
  }
  return loops;
}

// Trims single stepping stones away and rounds what is left.
function easedLoops(loops, smallest) {
  const area = (l) => Math.abs(l.reduce((n, [x, y], i) => n + x * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * y, 0)) / 2;
  return loops.filter((l) => area(l) >= smallest).map((loop) => {
    for (let pass = 0; pass < 4; pass++) loop = loop.map(([x, y], i) => {
      const [ax, ay] = loop[(i + loop.length - 1) % loop.length], [bx, by] = loop[(i + 1) % loop.length];
      return [(ax + 2 * x + bx) / 4, (ay + 2 * y + by) / 4];
    });
    return loop;
  });
}

function tracePath(g, loops, s) {
  g.beginPath();
  for (const loop of loops) {
    const n = loop.length;
    g.moveTo(((loop[0][0] + loop[1][0]) / 2) * s, ((loop[0][1] + loop[1][1]) / 2) * s);
    for (let i = 1; i <= n; i++) {
      const [ax, ay] = loop[i % n], [bx, by] = loop[(i + 1) % n];
      g.quadraticCurveTo(ax * s, ay * s, ((ax + bx) / 2) * s, ((ay + by) / 2) * s);
    }
    g.closePath();
  }
}

// --- painting a chart ------------------------------------------------------

// Washes: [r, g, b, strength] over open ground and under the trees.
const WASHES = {
  town: { open: [190, 192, 112, 0.42], wood: [122, 148, 84, 0.55] },
  meadow: { open: [202, 198, 100, 0.48], wood: [128, 152, 78, 0.58] },
  glade: { open: [166, 182, 98, 0.46], wood: [96, 132, 70, 0.62] },
  thornwild: { open: [108, 138, 98, 0.52], wood: [54, 92, 76, 0.72] },
  mire: { open: [132, 132, 90, 0.58], wood: [98, 98, 92, 0.62] },
  jungle: { open: [134, 166, 78, 0.5], wood: [52, 110, 62, 0.7] },
  shrine_reach: { open: [198, 184, 208, 0.55], wood: [150, 142, 172, 0.55] },
};
const TILE_WASHES = {
  [TILE.WHEAT]: [232, 184, 70, 0.72], [TILE.SAND]: [236, 206, 138, 0.7], [TILE.MUD]: [116, 90, 66, 0.55], [TILE.PALE_STONE]: [222, 216, 226, 0.6], [TILE.COBBLE]: [222, 204, 172, 0.5],
  [TILE.WEB]: [206, 200, 210, 0.6],
};
const WOODED_TILES = new Set([TILE.TREE, TILE.DEAD_TREE, TILE.THICKET, TILE.GREAT_TREE]);
const WATERY_TILES = new Set([TILE.WATER, TILE.PIER, TILE.ROWBOAT]);
const ROAD_TILES = new Set([TILE.PATH, TILE.COBBLE, TILE.PIER, TILE.CRYPT_STAIRS]);
const HOUSE_TILES = new Set([TILE.ROOF, TILE.WALL, TILE.HOUSE_DOOR, TILE.DOOR]);
const HOUSE_ROOFS = ["#a8503a", "#8c6a3c", "#6f7f8c", "#a24434", "#7d6a4a"];

// Which drawing stands for a place; the rest are only lettered.
const LETTERED_ONLY = new Set(["district", "npc"]);
const EMBLEM_SCALE = { kelowna: 1, north_kelowna: 1, outer_forest: 0.92, dense_forest: 0.95, chaos_forest: 0.95 };

function emblemOf(place) {
  if (place.kind === "gate") return ZONES[place.gate.to].safe || place.label === "North Gate" ? "gate" : "trailhead";
  if (place.kind === "placed") return EMBLEMS[place.type] ? place.type : "placed";
  return LETTERED_ONLY.has(place.kind) || !EMBLEMS[place.kind] ? null : place.kind;
}

const charts = new Map(); // location -> { cv, w, h, s, map }

// The size of a place on the page, in screen pixels to a tile.
function chartScale(id, map) {
  const cols = map[0].length, rows = map.length;
  return Math.min(CHART_AREA.w / cols, CHART_AREA.h / rows, REGIONS[id] ? 99 : 34);
}

function chartOf(state, id) {
  const known = charts.get(id);
  if (known) return known;
  const work = chartWork && chartWork.id === id ? chartWork : { id, job: paintChart(state, id) };
  chartWork = null;
  let step = work.job.next();
  while (!step.done) step = work.job.next();
  charts.set(id, step.value);
  return step.value;
}

// A few milliseconds of painting a frame: the place the player is in, then the
// other pages, so that none has to be waited for.
let chartWork = null;
function paintAhead(state, ms) {
  const id = charts.has(state.location) ? mapPages(state).find((p) => !charts.has(p)) : state.location;
  if (!id) return;
  if (!chartWork || chartWork.id !== id) chartWork = { id, job: paintChart(state, id) };
  const until = performance.now() + ms;
  while (performance.now() < until) {
    const step = chartWork.job.next();
    if (!step.done) continue;
    charts.set(chartWork.id, step.value);
    chartWork = null;
    return;
  }
}
registerUpdater((state) => paintAhead(state, 2));

function* paintChart(state, id) {
  if (!mapPaper) yield* paintPaper();
  const map = tilesOf(state, id), s = chartScale(id, map), w = Math.round(map[0].length * s), h = Math.round(map.length * s);
  const cv = makeCanvas(w * CHART_ART, h * CHART_ART), g = cv.getContext("2d");
  g.scale(CHART_ART, CHART_ART);
  g.lineCap = g.lineJoin = "round";
  if (REGIONS[id]) yield* paintRegion(g, state, id, map, s, w, h);
  else yield* paintRooms(g, state, id, map, s);
  return { cv, w, h, s };
}

function* paintRegion(g, state, id, map, s, w, h) {
  const rows = map.length, cols = map[0].length, themes = themeGrid(id);
  paintWash(g, map, themes, w, h);
  yield;

  const water = maskField(map, (t) => WATERY_TILES.has(t), { wander: 0.3 });
  yield;
  paintWater(g, water, s, w, h);
  yield;

  const road = maskField(map, (t) => ROAD_TILES.has(t), { soften: 0.62, wander: 0.22, seed: 21 });
  tracePath(g, easedLoops(contourLoops(road, 0.42), 15), s);
  penInk(g, "rgba(238,218,172,0.92)", 1.1, "rgba(92,62,34,0.85)");
  yield;
  if (id === "kelowna") paintCobbles(g, map, s);
  paintPiers(g, map, s);
  yield;

  const places = placesIn(state, id).filter((p) => p.kind !== "npc" && p.kind !== "placed");
  const things = [], keep = new Set(), k = EMBLEM_SCALE[id];
  const cover = (x0, y0, x1, y1) => { for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) keep.add(y * 512 + x); };
  for (const p of places) {
    const kind = emblemOf(p);
    if (!kind) continue;
    const spot = emblemSpot(p, s, w, h), wide = (24 * k) / s, tall = (38 * k) / s;
    p.spot = spot;
    cover(spot.x / s - wide, spot.y / s - tall, spot.x / s + wide, spot.y / s + 22 / s); // and its name below it
    things.push({ y: spot.y, draw: () => { quill = mulberry32(p.x * 97 + p.y); penAt(g, spot.x, spot.y, () => EMBLEMS[kind](g), k); } });
  }
  paintWalls(g, map, s, things);
  paintHouses(g, map, s, things, places);
  yield;
  plantWoods(g, map, themes, s, things, keep);
  yield;
  coverGround(g, map, s, things, keep);
  if (ZONES[id].minLevel <= 2) raiseHills(g, map, s, things, keep);
  yield;
  things.sort((a, b) => a.y - b.y);
  for (let i = 0; i < things.length; i++) {
    things[i].draw();
    if (i % 60 === 59) yield;
  }
  paintFlourishes(g, id, s, w);
}

// Where a place is drawn: on it, or as near as keeps the drawing on the page.
function emblemSpot(p, s, w, h) {
  const up = p.gate && p.gate.dir === "up";
  return { x: uiClamp((p.x + 0.5) * s, 26, w - 26), y: uiClamp((p.y + (p.gate ? 0.5 : 1)) * s, up ? 30 : 34, h - 5) };
}

// Colour by land and by how thick the trees stand, run together while wet.
function paintWash(g, map, themes, w, h) {
  const rows = map.length, cols = map[0].length, near = (v, n) => Math.max(0, Math.min(n - 1, v));
  const cell = (x, y) => {
    const tile = map[near(y, rows)][near(x, cols)], wash = WASHES[themes[near(y, rows)][near(x, cols)]];
    return TILE_WASHES[tile] || (WOODED_TILES.has(tile) ? wash.wood : wash.open);
  };
  const low = makeCanvas(cols, rows), lg = low.getContext("2d"), img = lg.createImageData(cols, rows);
  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i += 4) {
      let r = 0, gr = 0, b = 0, a = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const c = cell(x + dx, y + dy), k = (dx || dy ? 0.5 : 2);
        r += c[0] * k * c[3];
        gr += c[1] * k * c[3];
        b += c[2] * k * c[3];
        a += c[3] * k;
        n += k;
      }
      img.data[i] = r / a;
      img.data[i + 1] = gr / a;
      img.data[i + 2] = b / a;
      img.data[i + 3] = 255 * Math.min(1, (a / n) * (0.78 + sheetNoise(x / 5, y / 5) * 0.5));
    }
  }
  lg.putImageData(img, 0, 0);
  g.save();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  // Twice, a little apart, so tile edges don't show as a grid.
  for (const [dx, dy, alpha] of [[0, 0, 0.75], [w / cols / 2, h / rows / 2, 0.5]]) {
    g.globalAlpha = alpha;
    g.drawImage(low, dx, dy, w, h);
  }
  g.restore();
}

function paintWater(g, field, s, w, h) {
  const shore = contourLoops(field, 0.5);
  if (!shore.length) return;
  g.save();
  tracePath(g, shore, s);
  g.globalCompositeOperation = "destination-out";
  g.fillStyle = "#000";
  g.fill("evenodd");
  g.globalCompositeOperation = "source-over";
  g.fillStyle = "rgba(132,176,184,0.78)";
  g.fill("evenodd");
  g.clip("evenodd");
  for (const [width, alpha] of [[9, 0.16], [5, 0.2], [2.4, 0.26]]) {
    g.lineWidth = width;
    g.strokeStyle = `rgba(52,98,122,${alpha})`;
    g.stroke();
  }
  g.restore();
  const depth = depthField(field, 0.5);
  g.save();
  g.lineCap = "round";
  [[0.62, 0.75, [11, 4, 5, 3]], [1.25, 0.55, [8, 6, 3, 5]], [2.1, 0.4, [6, 9]], [3.2, 0.28, [5, 14]]].forEach(([d, alpha, dash], i) => {
    tracePath(g, contourLoops(depth, d), s);
    g.setLineDash(dash);
    g.lineDashOffset = i * 7;
    penInk(g, null, 0.8, `rgba(48,88,110,${alpha})`);
  });
  g.restore();
  tracePath(g, shore, s);
  penInk(g, null, 1.5, "#33424a");
}

function paintCobbles(g, map, s) {
  g.beginPath();
  map.forEach((row, y) => row.forEach((tile, x) => {
    if (tile !== TILE.COBBLE || pixelHash(x, y, 8) > 0.55) return;
    const cx = (x + 0.2 + pixelHash(x, y, 9) * 0.6) * s, cy = (y + 0.25 + pixelHash(x, y, 10) * 0.5) * s;
    g.moveTo(cx - 1.7, cy);
    g.quadraticCurveTo(cx, cy - 1.8, cx + 1.7, cy);
  }));
  penInk(g, null, 0.7, "rgba(98,72,44,0.55)");
}

function paintPiers(g, map, s) {
  map.forEach((row, y) => row.forEach((tile, x) => {
    if (tile !== TILE.PIER) return;
    g.fillStyle = "#c9a068";
    g.fillRect(x * s - 0.3, y * s - 0.3, s + 0.6, s + 0.6);
    const down = map[y - 1] && (map[y - 1][x] === TILE.PIER || ROAD_TILES.has(map[y - 1][x]));
    for (let i = 0; i < 3; i++) {
      const o = ((i + 0.5) / 3) * s;
      if (down) penLine(g, [[x * s, y * s + o], [(x + 1) * s, y * s + o]], 0.5);
      else penLine(g, [[x * s + o, y * s], [x * s + o, (y + 1) * s]], 0.5);
    }
  }));
}

function paintWalls(g, map, s, things) {
  const at = (x, y) => (map[y] || [])[x];
  const wall = (x, y) => [TILE.RAMPART, TILE.WATCHTOWER].includes(at(x, y));
  map.forEach((row, y) => row.forEach((tile, x) => {
    const cx = (x + 0.5) * s, base = (y + 0.9) * s;
    if (tile === TILE.WATCHTOWER) {
      things.push({ y: base + 1, draw: () => {
        penShape(g, [[cx - 4.6, base], [cx - 4.6, base - 15], [cx + 4.6, base - 15], [cx + 4.6, base]], { fill: "#d2c6ae" });
        penShape(g, [[cx - 6.4, base - 14.6], [cx, base - 24], [cx + 6.4, base - 14.6]], { fill: "#5a7f9c" });
        penLine(g, [[cx, base - 9], [cx, base - 5.6]], 1.4);
      } });
    } else if (tile === TILE.RAMPART) {
      const across = wall(x - 1, y) || wall(x + 1, y);
      things.push({ y: base, draw: () => {
        if (across) {
          g.fillStyle = "#cbbfa8";
          g.fillRect(x * s - 0.4, base - 8, s + 0.8, 8);
          penLine(g, [[x * s, base], [(x + 1) * s, base]], 1.1);
          g.beginPath();
          g.moveTo(x * s, base - 7.4);
          for (let i = 0; i < 2; i++) {
            const a = x * s + (i * s) / 2;
            g.lineTo(a, base - 10);
            g.lineTo(a + s / 4, base - 10);
            g.lineTo(a + s / 4, base - 7.4);
            g.lineTo(a + s / 2, base - 7.4);
          }
          penInk(g, "#cbbfa8", 0.9, MAP_INK);
          if (x % 2) penLine(g, [[x * s + 2, base - 4], [x * s + 6, base - 4]], 0.5);
        } else {
          g.fillStyle = "#cbbfa8";
          g.fillRect(cx - 2.6, y * s - 1, 5.2, s + 1.4);
          for (const e of [-2.6, 2.6]) penLine(g, [[cx + e, y * s - 1], [cx + e, (y + 1) * s]], 1);
          penLine(g, [[cx - 2.6, y * s + s / 2], [cx + 2.6, y * s + s / 2]], 0.6);
        }
      } });
    } else if (tile === TILE.FENCE) {
      things.push({ y: base, draw: () => {
        const right = at(x + 1, y) === TILE.FENCE, below = at(x, y + 1) === TILE.FENCE;
        if (right) for (const o of [-1.6, -3.6]) penLine(g, [[cx, base + o], [cx + s, base + o]], 0.7);
        if (below) penLine(g, [[cx, base - 2.6], [cx, base + s - 2.6]], 0.7);
        penLine(g, [[cx, base], [cx, base - 5]], 1);
      } });
    }
  }));
}

function paintHouses(g, map, s, things, places) {
  const seen = new Set();
  map.forEach((row, y) => row.forEach((tile, x) => {
    if (!HOUSE_TILES.has(tile) || seen.has(y * 512 + x)) return;
    let x1 = x, y1 = y;
    while (HOUSE_TILES.has(row[x1 + 1])) x1++;
    while (map[y1 + 1] && HOUSE_TILES.has(map[y1 + 1][x])) y1++;
    for (let cy = y; cy <= y1; cy++) for (let cx = x; cx <= x1; cx++) seen.add(cy * 512 + cx);
    if (places.some((p) => p.spot && p.x >= x - 1 && p.x <= x1 + 1 && p.y >= y - 1 && p.y <= y1 + 1)) return; // it has a drawing of its own
    const doorX = map[y1].indexOf(TILE.HOUSE_DOOR, x);
    const wide = Math.max(15, (x1 - x + 1) * s * 0.86), tall = Math.max(14, Math.min(26, (y1 - y + 1) * s * 0.62)), mid = ((x + x1 + 1) / 2) * s;
    things.push({ y: (y1 + 1) * s, draw: () => {
      quill = mulberry32(x * 31 + y);
      const door = uiClamp(((doorX + 0.5) * s - mid) / (wide / 2), -0.6, 0.6);
      penAt(g, mid, (y1 + 1) * s, () => penHouse(g, 0, wide, tall, HOUSE_ROOFS[(x * 3 + y) % HOUSE_ROOFS.length], { chimney: pixelHash(x, y, 4) > 0.4, door: doorX < 0 ? 0 : door }));
    } });
  }));
}

function pickKind(kinds, roll) {
  let left = roll * kinds.reduce((n, k) => n + k[2], 0);
  return kinds.find((k) => (left -= k[2]) < 0) || kinds[0];
}

// One drawing stands for a few trees: as many as fit without a tangle.
function plantWoods(g, map, themes, s, things, keep) {
  const rows = map.length, cols = map[0].length, placed = new Map();
  const roadNear = (x, y) => [[0, -1], [0, -2], [1, -1], [-1, -1]].some(([dx, dy]) => map[y + dy] && ROAD_TILES.has(map[y + dy][x + dx]));
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const tile = map[y][x];
      if ((tile !== TILE.TREE && tile !== TILE.DEAD_TREE && tile !== TILE.GREAT_TREE && tile !== TILE.THICKET) || keep.has(y * 512 + x)) continue;
      const wood = WOODS[themes[y][x]], old = tile === TILE.GREAT_TREE;
      if (tile === TILE.THICKET && pixelHash(x, y, 19) < 0.45) continue;
      const px = (x + 0.2 + pixelHash(x, y, 11) * 0.6) * s, py = (y + 0.55 + pixelHash(x, y, 12) * 0.5) * s;
      const gap = wood.tall * wood.gap, bx = Math.floor(px / 16), by = Math.floor(py / 16);
      let clear = old;
      if (!old) {
        clear = true;
        for (let j = by - 1; j <= by + 1 && clear; j++) for (let i = bx - 1; i <= bx + 1 && clear; i++) {
          for (const [ox, oy] of placed.get(j * 512 + i) || []) if (Math.hypot(ox - px, (oy - py) * 1.35) < gap) clear = false;
        }
      }
      if (!clear) continue;
      const cell = by * 512 + bx;
      placed.set(cell, (placed.get(cell) || []).concat([[px, py]]));
      const crowded = roadNear(x, y);
      if (crowded && !old && pixelHash(x, y, 14) < 0.45) continue;
      const [kind, color] = tile === TILE.DEAD_TREE ? ["dead", "#000000"] : old ? ["gnarl", themes[y][x] === "jungle" ? "#3f7a48" : "#4f7560"] : pickKind(wood.kinds, pixelHash(x, y, 13));
      const tall = Math.round(wood.tall * (old ? 1.5 : crowded ? 0.66 : 0.88 + pixelHash(x, y, 15) * 0.24));
      const variant = Math.floor(pixelHash(x, y, 16) * 5);
      things.push({ y: py, draw: () => drawStamp(g, kind, tall, color, variant, px, py) });
    }
  }
}

function coverGround(g, map, s, things, keep) {
  map.forEach((row, y) => row.forEach((tile, x) => {
    const cover = GROUND_COVER[tile];
    if (!cover || keep.has(y * 512 + x) || pixelHash(x, y, 17) > cover[3]) return;
    const [kind, tall, color] = cover, px = (x + 0.5 + (pixelHash(x, y, 18) - 0.5) * 0.4) * s, py = (y + 0.85) * s;
    things.push({ y: py, draw: () => drawStamp(g, kind, tall, color, Math.floor(pixelHash(x, y, 16) * 4), px, py) });
  }));
}

// Rising ground, wherever there is room to show some.
function raiseHills(g, map, s, things, keep) {
  const open = new Set([TILE.GRASS, TILE.TALLGRASS, TILE.FLOWER, TILE.HERB, TILE.BUSH, TILE.STUMP]);
  for (let y = 5; y < map.length - 4; y += 4) {
    for (let x = 5; x < map[0].length - 5; x += 5) {
      if (pixelHash(x, y, 23) > 0.6) continue;
      let clear = true;
      for (let dy = -2; dy <= 1 && clear; dy++) for (let dx = -2; dx <= 2 && clear; dx++) clear = open.has(map[y + dy][x + dx]) && !keep.has((y + dy) * 512 + x + dx);
      if (clear) things.push({ y: (y + 0.4) * s, draw: () => drawStamp(g, "hill", 13, null, Math.floor(pixelHash(x, y, 24) * 4), (x + 0.5) * s, (y + 0.8) * s) });
    }
  }
}

function penSheep(g) {
  for (const x of [-3, -1.4, 1.6, 3]) penLine(g, [[x, -2], [x, 1.4]], 0.8);
  penCloud(g, 0, -4.4, 4.8, 3, 7, { fill: "#f8f0e0", width: 0.9 });
  penRound(g, -5.6, -5, 1.7, 2.1, { fill: "#5a4636", width: 0.7 });
}

function penStag(g) {
  for (const [x, foot] of [[-4, -4.6], [-2.6, -2.2], [3, 3.2], [4.4, 5]]) penLine(g, [[x, -6], [foot, 1]], 0.9);
  penCurve(g, [[-6, -8], [-3, -10.6], [3, -10], [6, -9], [5, -5], [-4, -5]], { close: true, fill: "#b98a58", width: 0.9 });
  penShape(g, [[-5.4, -9], [-8.4, -14], [-11, -13], [-9, -15.6], [-6.6, -15.4], [-3, -9.6]], { fill: "#b98a58", width: 0.9 });
  for (const s of [0, 2]) {
    penCurve(g, [[-7.4 + s, -15.4], [-8.4 + s * 1.6, -18.4], [-6.6 + s * 1.8, -21.6]], { width: 0.9 });
    penLine(g, [[-8 + s * 1.5, -18.2], [-10 + s * 1.8, -20.4]], 0.8);
  }
}

// What a mapmaker adds because there was room.
function paintFlourishes(g, id, s, w) {
  quill = mulberry32(id.length * 71);
  for (const [x, y] of id === "north_kelowna" ? [[27.4, 13], [30.2, 14.4], [33, 12.7], [31.4, 11.4], [48, 30], [50.6, 31]] : []) penAt(g, x * s, y * s, () => penSheep(g));
  for (const [x, y] of id === "outer_forest" ? [[35.5, 25], [62, 50]] : []) penAt(g, x * s, y * s, () => penStag(g));
  const birds = { kelowna: [[27, 30.4]], north_kelowna: [[50, 27], [27, 8]], outer_forest: [[34, 12], [60, 38]], dense_forest: [], chaos_forest: [[60, 24]] }[id];
  for (const [x, y] of birds) {
    for (const [dx, dy, r] of [[0, 0, 4], [9, -4, 3.2], [14, 3, 2.8]]) {
      const bx = x * s + dx, by = y * s + dy;
      penCurve(g, [[bx - r, by - r * 0.5], [bx - r * 0.4, by - r * 0.7], [bx, by], [bx + r * 0.4, by - r * 0.7], [bx + r, by - r * 0.5]], { width: 1 });
    }
  }
  if (id !== "kelowna") return;
  penAt(g, 2.9 * s, 15.6 * s, () => EMBLEMS.river(g), 0.78);
  g.save();
  g.translate(2.2 * s, 41.6 * s);
  g.rotate(-Math.PI / 2);
  g.font = `italic 15px ${MAP_SERIF}`;
  g.fillStyle = "rgba(38,72,92,0.85)";
  g.textAlign = "left";
  g.fillText("O k a n a g a n   L a k e", 0, 0);
  g.restore();
}

// Under a roof: rooms cut out of hatched stone, the way miners draw them.
function* paintRooms(g, state, id, map, s) {
  const floor = (x, y) => map[y] && map[y][x] !== undefined && ![TILE.CRYPT_WALL, TILE.WALL, TILE.ROOF].includes(map[y][x]);
  quill = mulberry32(99);
  map.forEach((row, y) => row.forEach((_, x) => {
    if (floor(x, y)) return;
    let near = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near = near || floor(x + dx, y + dy);
    if (!near) return;
    const cx = (x + 0.5) * s, cy = (y + 0.5) * s, a = pixelHash(x, y, 6) * Math.PI;
    for (let i = -1; i <= 1; i++) penLine(g, [[cx - Math.cos(a) * s * 0.7 - Math.sin(a) * i * 3, cy - Math.sin(a) * s * 0.7 + Math.cos(a) * i * 3], [cx + Math.cos(a) * s * 0.7 - Math.sin(a) * i * 3, cy + Math.sin(a) * s * 0.7 + Math.cos(a) * i * 3]], 0.7, "rgba(58,38,20,0.7)");
  }));
  yield;
  const lit = LOCATIONS[id].lit;
  map.forEach((row, y) => row.forEach((tile, x) => {
    if (!floor(x, y)) return;
    g.fillStyle = tile === TILE.RUG ? "#c98a6a" : lit ? "#e2c48e" : "#e6dcc8";
    g.fillRect(x * s - 0.4, y * s - 0.4, s + 0.8, s + 0.8);
  }));
  map.forEach((row, y) => row.forEach((tile, x) => {
    if (!floor(x, y)) return;
    const px = x * s, py = y * s;
    if (lit) for (let i = 1; i < 3; i++) penLine(g, [[px, py + (i * s) / 3], [px + s, py + (i * s) / 3]], 0.5, "rgba(90,60,30,0.45)");
    else penShape(g, [[px, py], [px + s, py], [px + s, py + s], [px, py + s]], { width: 0.4, color: "rgba(90,70,60,0.35)", off: 0.1 });
    for (const [dx, dy, ax, ay, bx, by] of [[0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1]]) {
      if (!floor(x + dx, y + dy)) penLine(g, [[px + ax * s, py + ay * s], [px + bx * s, py + by * s]], 2.2);
      else if (tile === TILE.RUG && map[y + dy][x + dx] !== TILE.RUG) {
        for (const inset of [0, 4]) penLine(g, [[px + ax * s - dx * inset, py + ay * s - dy * inset], [px + bx * s - dx * inset, py + by * s - dy * inset]], inset ? 0.8 : 1.4, "#7a2a1c");
      }
    }
  }));
  yield;
  map.forEach((row, y) => row.forEach((tile, x) => {
    const cx = (x + 0.5) * s, cy = (y + 0.9) * s;
    if (tile === TILE.BRAZIER) penFire(g, cx, cy, 0.75);
    else if (tile === TILE.CRYPT_GATE) for (const o of [0.2, 0.5, 0.8]) penLine(g, [[(x + o) * s, y * s], [(x + o) * s, (y + 1) * s]], 1.5);
  }));
  yield;
  for (const p of placesIn(state, id)) {
    const kind = emblemOf(p);
    if (kind && p.kind !== "placed") penAt(g, (p.x + 0.5) * s, (p.y + 1) * s, () => EMBLEMS[kind](g), 0.95);
  }
}

// --- round the edge of the sheet -------------------------------------------

const MAP_CRIMSON = "#8e2a22", MAP_CREAM = "#f6e9c6";

// The neatline: a chequered band between two rules, with a flower at each corner.
function drawMapFrame(g, f) {
  const band = 5, x0 = f.x - band - 2, y0 = f.y - band - 2, w = f.w + (band + 2) * 2, h = f.h + (band + 2) * 2;
  const deep = 26;
  for (const [x, y, w, h, ax, ay, bx, by] of [
    [f.x, f.y, f.w, deep, f.x, f.y, f.x, f.y + deep], [f.x, f.y + f.h - deep, f.w, deep, f.x, f.y + f.h, f.x, f.y + f.h - deep],
    [f.x, f.y, deep, f.h, f.x, f.y, f.x + deep, f.y], [f.x + f.w - deep, f.y, deep, f.h, f.x + f.w, f.y, f.x + f.w - deep, f.y],
  ]) {
    const shade = g.createLinearGradient(ax, ay, bx, by);
    shade.addColorStop(0, "rgba(70,40,16,0.3)");
    shade.addColorStop(1, "rgba(70,40,16,0)");
    g.fillStyle = shade;
    g.fillRect(x, y, w, h);
  }
  g.fillStyle = "#ecdcb0";
  g.fillRect(x0, y0, w, band + 2);
  g.fillRect(x0, y0 + h - band - 2, w, band + 2);
  g.fillRect(x0, y0, band + 2, h);
  g.fillRect(x0 + w - band - 2, y0, band + 2, h);
  g.fillStyle = "#5a3a20";
  const across = Math.round(f.w / 32) * 2 + 1, down = Math.round(f.h / 32) * 2 + 1;
  for (let i = 0; i < across; i += 2) for (const y of [y0 + 1, y0 + h - band - 1]) g.fillRect(f.x + (i * f.w) / across, y + 1, f.w / across, band - 2);
  for (let i = 0; i < down; i += 2) for (const x of [x0 + 1, x0 + w - band - 1]) g.fillRect(x + 1, f.y + (i * f.h) / down, band - 2, f.h / down);
  g.strokeStyle = MAP_INK;
  g.lineWidth = 1.4;
  g.strokeRect(x0, y0, w, h);
  g.lineWidth = 1;
  g.strokeRect(f.x - 0.5, f.y - 0.5, f.w + 1, f.h + 1);
  quill = mulberry32(5);
  for (const [cx, cy] of [[x0 + 3, y0 + 3], [x0 + w - 3, y0 + 3], [x0 + 3, y0 + h - 3], [x0 + w - 3, y0 + h - 3]]) {
    for (let i = 0; i < 4; i++) penRound(g, cx + Math.cos((i * Math.PI) / 2) * 5, cy + Math.sin((i * Math.PI) / 2) * 5, 4.4, 4.4, { fill: "#c9973e", width: 1 });
    penRound(g, cx, cy, 4, 4, { fill: MAP_CRIMSON, width: 1 });
  }
}

function drawCompass(g, x, y, r) {
  quill = mulberry32(3);
  const glow = g.createRadialGradient(x, y, r * 0.5, x, y, r * 1.55);
  glow.addColorStop(0, "rgba(238,220,174,0.95)");
  glow.addColorStop(1, "rgba(238,220,174,0)");
  g.fillStyle = glow;
  g.fillRect(x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2);
  penRound(g, x, y, r * 0.72, r * 0.72, { width: 1.2 });
  penRound(g, x, y, r * 0.62, r * 0.62, { width: 0.5 });
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    penLine(g, [[x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62], [x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72]], 0.5);
  }
  for (const [turn, len, wide, dark] of [[Math.PI / 4, 0.62, 0.13, "#a88848"], [0, 1, 0.17, MAP_CRIMSON]]) {
    for (let i = 0; i < 4; i++) {
      const a = turn + (i * Math.PI) / 2, tip = [x + Math.sin(a) * r * len, y - Math.cos(a) * r * len];
      const side = (s) => [x + Math.sin(a + s * (Math.PI / 4)) * r * wide * 1.4, y - Math.cos(a + s * (Math.PI / 4)) * r * wide * 1.4];
      penShape(g, [[x, y], side(-1), tip], { fill: "#f4e6c0", width: 0.8, off: 0 });
      penShape(g, [[x, y], side(1), tip], { fill: dark, width: 0.8, off: 0 });
    }
  }
  penRound(g, x, y, 2.2, 2.2, { fill: "#e8c050", width: 0.8 });
  g.font = `bold 12px ${MAP_SERIF}`;
  g.textAlign = "center";
  mapLetter(g, "N", x, y - r - 3, MAP_INK);
}

function mapLetter(g, text, x, y, color, halo = 3.4) {
  g.lineJoin = "round";
  g.lineWidth = halo;
  g.strokeStyle = "rgba(244,230,192,0.88)";
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

// The title, on a crimson ribbon folded back at its ends.
function drawMapRibbon(g, title, note) {
  const cx = canvas.width / 2, y = 11, h = 35;
  g.font = `bold 21px ${MAP_SERIF}`;
  const w = Math.max(200, g.measureText(title).width + 64), x = cx - w / 2;
  quill = mulberry32(11);
  for (const s of [-1, 1]) {
    const e = cx + (s * w) / 2;
    penShape(g, [[e - s * 16, y + 8], [e + s * 26, y + 8], [e + s * 17, y + 8 + h / 2], [e + s * 26, y + h + 8], [e - s * 16, y + h + 8]], { fill: "#74201b", width: 1.3 });
    penShape(g, [[e - s * 16, y + h], [e, y + h], [e - s * 16, y + h + 8]], { fill: "#45120f", width: 1 });
  }
  const sag = 2.6;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(cx, y + sag * 2, x + w, y);
  g.lineTo(x + w, y + h);
  g.quadraticCurveTo(cx, y + h + sag * 2, x, y + h);
  g.closePath();
  const silk = g.createLinearGradient(0, y, 0, y + h + 4);
  silk.addColorStop(0, "#b23c2e");
  silk.addColorStop(0.5, "#98302a");
  silk.addColorStop(1, "#7c2420");
  penInk(g, silk, 1.5, MAP_INK);
  for (const o of [3.4, h - 3.4]) {
    g.beginPath();
    g.moveTo(x + 5, y + o);
    g.quadraticCurveTo(cx, y + o + sag * 2, x + w - 5, y + o);
    penInk(g, null, 0.9, "rgba(240,206,120,0.75)");
  }
  g.textAlign = "center";
  g.fillStyle = "rgba(40,8,6,0.6)";
  g.fillText(title, cx + 1, y + 21 + 1);
  g.fillStyle = MAP_CREAM;
  g.fillText(title, cx, y + 21);
  g.font = `italic 10.5px ${MAP_SERIF}`;
  g.fillStyle = "#f0cf8a";
  g.fillText(note, cx, y + 33);
  return { left: x - 28, right: x + w + 28, y: y + h / 2 + 4 };
}

// --- the map screen --------------------------------------------------------

// How far a drawing reaches either side of and above where it stands.
const EMBLEM_REACH = {
  guild: [31, 55], kelish: [33, 66], goods: [19, 44], smith: [19, 44], alchemist: [19, 44], hunter: [19, 44], windmill: [22, 52], temple: [25, 39], tree: [20, 46], bear: [25, 30],
  trailhead: [15, 24], gate: [20, 32], crypt: [28, 30], inn: [33, 36], camp: [25, 30], shrine: [27, 46], horns: [22, 35], lake: [14, 31], river: [30, 20], fountain: [18, 28], well: [11, 23],
  orchard: [11, 15], pier: [14, 33], bridge: [20, 24], meadow: [21, 21], slime: [20, 33], swamp: [19, 33], web: [24, 35], ruin: [20, 29], clearing: [19, 31], farm: [21, 32], wheat: [22, 26],
};

const mapView = { id: null, zoom: 1, x: 0, y: 0, places: [], picked: null, sheet: null, stale: true, grab: null, note: null, floods: {} };

function mapPages(state) {
  const seen = state.flags.visitedZones || {};
  const pages = REGION_ORDER.filter((id) => seen[id] || id === state.location);
  if (seen.crypt) pages.push("crypt");
  if (!pages.includes(state.location)) pages.push(state.location);
  return pages;
}

function openWorldMap(state) {
  Object.assign(mapView, { id: null, note: null, floods: {}, grab: null, dragged: false });
  turnToPage(state, state.location);
  state.mode = "MAP";
  playSound("open");
}

function closeWorldMap(state) {
  state.mode = "OVERWORLD";
  closeContextMenu(state);
}

function turnToPage(state, id) {
  if (mapView.id === id) return;
  const { w, h, s } = chartOf(state, id);
  const area = CHART_AREA;
  Object.assign(mapView, {
    id, s, zoom: 1, x: 0, y: 0, picked: null, stale: true, grab: null, reveal: revealMask(state, id),
    frame: { x: Math.round(area.x + (area.w - w) / 2), y: Math.round(area.y + (area.h - h) / 2), w, h },
  });
}

function stepPage(state, by) {
  const pages = mapPages(state);
  if (pages.length < 2) return;
  turnToPage(state, pages[(pages.indexOf(mapView.id) + by + pages.length) % pages.length]);
  playSound("menu_move");
}

// From tiles of the page shown to the screen, and back.
function onSheet(x, y) {
  const { frame, s, zoom } = mapView;
  return { x: frame.x + (x * s - mapView.x) * zoom, y: frame.y + (y * s - mapView.y) * zoom };
}

function offSheet(px, py) {
  const { frame, s, zoom } = mapView;
  return { x: Math.floor(((px - frame.x) / zoom + mapView.x) / s), y: Math.floor(((py - frame.y) / zoom + mapView.y) / s) };
}

function clampMapView() {
  const { frame, zoom } = mapView;
  mapView.x = uiClamp(mapView.x, 0, frame.w - frame.w / zoom);
  mapView.y = uiClamp(mapView.y, 0, frame.h - frame.h / zoom);
  mapView.stale = true;
}

// How clearly each tile is drawn, or null where nothing is hidden. Gates and
// the first clearing are known to everyone.
const MAP_SKETCHED = 0.17;
function revealMask(state, id) {
  const map = tilesOf(state, id), h = map.length, w = map[0].length;
  if (isWhollyKnown(id, w, h)) return null;
  const grid = exploredGrid(state, id), known = placesIn(state, id).filter((p) => p.kind === "gate" || p.kind === "clearing" || p.kind === "door");
  let field = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) field[i] = gridHas(grid, x, y) || known.some((p) => Math.hypot(p.x - x, p.y - y) < 5.5) ? 1 : 0;
  for (let pass = 0; pass < 2; pass++) {
    const soft = new Float32Array(w * h);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h) continue;
        sum += field[(y + dy) * w + x + dx];
        n++;
      }
      soft[i] = sum / n;
    }
    field = soft;
  }
  const cv = makeCanvas(w, h), g = cv.getContext("2d"), img = g.createImageData(w, h);
  for (let i = 0; i < field.length; i++) img.data[i * 4 + 3] = 255 * (MAP_SKETCHED + (1 - MAP_SKETCHED) * Math.min(1, field[i] * 1.15));
  g.putImageData(img, 0, 0);
  return cv;
}

const mapScratch = { chart: null, sheet: null };

// Everything that stands still, as one picture: remade only when the page, the
// zoom or what is known has changed.
function composeMapSheet(state) {
  const v = mapView, { frame: f } = v, chart = chartOf(state, v.id);
  if (!mapScratch.sheet) {
    mapScratch.sheet = makeCanvas(canvas.width, canvas.height);
    mapScratch.chart = makeCanvas(CHART_AREA.w, CHART_AREA.h);
  }
  const cg = mapScratch.chart.getContext("2d"), g = mapScratch.sheet.getContext("2d");
  cg.clearRect(0, 0, CHART_AREA.w, CHART_AREA.h);
  cg.imageSmoothingEnabled = true;
  cg.imageSmoothingQuality = "high";
  const vw = f.w / v.zoom, vh = f.h / v.zoom;
  cg.drawImage(chart.cv, v.x * CHART_ART, v.y * CHART_ART, vw * CHART_ART, vh * CHART_ART, 0, 0, f.w, f.h);
  if (v.reveal) {
    cg.globalCompositeOperation = "destination-in";
    cg.drawImage(v.reveal, v.x / v.s, v.y / v.s, vw / v.s, vh / v.s, 0, 0, f.w, f.h);
    cg.globalCompositeOperation = "source-over";
  }
  g.save();
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.lineCap = g.lineJoin = "round";
  g.drawImage(mapPaper, SHEET.x, SHEET.y);
  g.drawImage(mapScratch.chart, 0, 0, f.w, f.h, f.x, f.y, f.w, f.h);
  layOutPlaces(state, g);
  g.save();
  g.beginPath();
  g.rect(f.x, f.y, f.w, f.h);
  g.clip();
  for (const p of v.places) if (p.kind === "placed") penAt(g, p.at.x, p.at.y, () => { quill = mulberry32(p.x); EMBLEMS[p.emblem](g); }, 0.6 * v.zoom ** 0.6);
  for (const p of v.places) if (p.text) letterPlace(g, p);
  g.restore();
  drawMapFrame(g, f);
  if (v.compass) drawCompass(g, v.compass.x, v.compass.y, 25);
  const zone = ZONES[v.id];
  v.ribbon = drawMapRibbon(g, (zone || LOCATIONS[v.id]).name, zone ? zone.note : "Home, for now");
  g.restore();
  v.stale = false;
}

// Lettering: what it says, over how many lines, and how it looks.
function placeLettering(p) {
  if (p.kind === "gate") {
    const to = ZONES[p.gate.to].name.replace(/ \(.*/, "");
    return p.label === to || to.includes(p.label) ? [{ text: `To ${to}`, font: `italic bold 12px ${MAP_SERIF}`, h: 13 }] : [{ text: p.label, font: `bold 12.5px ${MAP_SERIF}`, h: 13 }, { text: `to ${to}`, font: `italic 11px ${MAP_SERIF}`, h: 11 }];
  }
  if (p.kind === "npc" || p.kind === "placed") return null;
  if (p.kind === "district") return [{ text: p.label.toUpperCase().split("").join("\u200a"), font: `bold 12px ${MAP_SERIF}`, h: 13 }];
  if (["lake", "river", "swamp", "bridge", "meadow", "wheat"].includes(p.kind)) return [{ text: p.label, font: `italic bold 12px ${MAP_SERIF}`, h: 13 }];
  return [{ text: p.label, font: `bold 12.5px ${MAP_SERIF}`, h: 13 }];
}

const LETTER_COLORS = { gate: "#1f4260", lake: "#1d4a63", river: "#1d4a63", district: "#7a2a1c" };

const overlapOf = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// Finds each name a spot beside its place that covers neither another name nor
// another drawing.
function layOutPlaces(state, g) {
  const v = mapView, { frame: f, s, zoom } = v, k = (EMBLEM_SCALE[v.id] || 0.95) * zoom;
  const grid = v.reveal && exploredGrid(state, v.id), chartH = f.h, chartW = f.w;
  v.places = placesIn(state, v.id).map((p) => {
    const emblem = emblemOf(p), spot = p.kind === "npc" || p.kind === "placed" || !REGIONS[v.id] ? { x: (p.x + 0.5) * s, y: (p.y + (p.kind === "npc" ? 0.5 : 0.95)) * s } : emblemSpot(p, s, chartW, chartH);
    const at = onSheet(spot.x / s, spot.y / s), [half, tall] = p.kind === "npc" ? [5 / k, 9 / k] : p.kind === "placed" ? [9 / k, 14 / k] : (emblem && EMBLEM_REACH[emblem]) || (emblem ? [18, 28] : [2, 6]);
    const box = { x: at.x - half * k, y: at.y - tall * k, w: half * 2 * k, h: tall * k };
    return { ...p, emblem, at, box, met: !grid || p.kind === "gate" || p.kind === "clearing" || gridHas(grid, Math.round(p.x), Math.round(p.y)) || gridHas(grid, p.go.x, p.go.y) };
  });
  // Nor what is pinned to the map, nor whoever is reading it.
  const drawn = v.places.filter((p) => p.emblem && p.kind !== "placed"), taken = [];
  v.pins = null;
  const marks = mapPins(state).map((pin) => {
    const at = pinSpot(pin);
    return { x: at.x - 9, y: at.y - 26, w: 18, h: 27 };
  });
  if (v.id === state.location) {
    const at = onSheet(state.player.tileX + 0.5, state.player.tileY + 0.5);
    marks.push({ x: at.x - 11, y: at.y - 11, w: 22, h: 22 });
  }
  for (const p of v.places) if (p.kind === "npc") marks.push({ x: p.at.x - 4, y: p.at.y - 8, w: 8, h: 8 });
  const importance = (p) => (p.kind === "gate" ? 0 : p.kind === "district" ? 2 : 1);
  for (const p of [...v.places].sort((a, b) => importance(a) - importance(b))) {
    const lines = placeLettering(p);
    if (!lines || p.at.x < f.x - 40 || p.at.y < f.y - 10 || p.at.x > f.x + f.w + 40 || p.at.y > f.y + f.h + 60) continue;
    let w = 0, h = 0;
    for (const line of lines) {
      g.font = line.font;
      w = Math.max(w, g.measureText(line.text).width + 4);
      h += line.h;
    }
    const b = p.box, cx = p.at.x - w / 2, tries = [];
    const offer = (x, y, cost) => tries.push({ x, y, w, h, cost });
    for (const [dx, c] of [[0, 0], [-w * 0.25, 6], [w * 0.25, 6], [-w * 0.45, 14], [w * 0.45, 14]]) {
      offer(cx + dx, p.at.y + 3, c);
      offer(cx + dx, b.y - h - 1, c + 5);
      offer(cx + dx, p.at.y + 12, c + 16);
      offer(cx + dx, b.y - h - 10, c + 20);
    }
    for (const [dy, c] of [[0, 0], [-10, 5], [10, 5]]) {
      offer(b.x + b.w + 1, p.at.y - b.h / 2 - h / 2 + dy, 9 + c);
      offer(b.x - w - 1, p.at.y - b.h / 2 - h / 2 + dy, 9 + c);
    }
    let best = null;
    for (const t of tries) {
      t.x = uiClamp(t.x, f.x + 3, f.x + f.w - w - 3);
      const inside = overlapOf(t, f);
      t.cost += (w * h - inside) * 0.6;
      for (const o of taken) t.cost += overlapOf(t, o) * 1.6;
      for (const o of drawn) if (o !== p) t.cost += overlapOf(t, o.box) * 0.45;
      for (const o of marks) t.cost += overlapOf(t, o) * 0.5;
      t.cost += overlapOf(t, b) * 0.35;
      if (!best || t.cost < best.cost) best = t;
    }
    p.text = lines;
    p.name = best;
    taken.push(best);
  }
  // The compass goes in whichever corner has least in it.
  const r = 34, corners = [[1, 1], [0, 1], [1, 0], [0, 0]].map(([cx, cy]) => ({ x: f.x + (cx ? f.w - r - 8 : r + 8), y: f.y + (cy ? f.h - r - 6 : r + 12) }));
  v.compass = f.w < 300 ? null : corners.map((c) => {
    const box = { x: c.x - r, y: c.y - r - 8, w: r * 2, h: r * 2 + 8 };
    return { ...c, cost: [...drawn.map((p) => p.box), ...taken].reduce((n, o) => n + overlapOf(box, o), 0) };
  }).reduce((a, b) => (b.cost < a.cost ? b : a));
  if (v.compass && v.compass.cost > 260) v.compass = null;
}

function letterPlace(g, p, color = LETTER_COLORS[p.kind] || "#2e1c0e") {
  let y = p.name.y;
  g.save();
  g.textAlign = "center";
  if (!p.met) g.globalAlpha = 0.62;
  for (const line of p.text) {
    y += line.h;
    g.font = line.font;
    mapLetter(g, line.text, p.name.x + p.name.w / 2, y - 2.4, color);
  }
  g.restore();
}

// --- marks made while it is open -------------------------------------------

// Where quests want the player on the page shown: [{ x, y, label, quest, tracked }].
function mapPins(state) {
  const now = performance.now(), v = mapView;
  if (v.pins && v.pinsFor === v.id && now - v.pinsAt < 500) return v.pins;
  const tracked = trackedQuest(state), lead = storyLead(state), pins = [];
  for (const quest of [...activeQuests(state).map((a) => a.quest), ...(lead ? [lead] : [])]) {
    for (const goal of questGoals(state, quest)) {
      if (goal.loc !== v.id || pins.some((p) => Math.hypot(p.x - goal.x, p.y - goal.y) < 1.5)) continue;
      pins.push({ kind: "quest", x: goal.x, y: goal.y, goal, quest, label: quest.title || quest.name, tracked: tracked ? tracked.quest === quest : quest === lead });
    }
  }
  return Object.assign(v, { pins, pinsFor: v.id, pinsAt: now }).pins;
}

function pinSpot(pin) {
  const host = mapView.places.find((p) => p.emblem && Math.hypot(p.x - pin.x, p.y - pin.y) < 2.6);
  return host ? { x: host.at.x + host.box.w * 0.3, y: host.box.y + 4 } : onSheet(pin.x + 0.5, pin.y + 0.4);
}

function drawMapPin(ctx, x, y, tracked) {
  ctx.fillStyle = "rgba(50,28,12,0.35)";
  ctx.beginPath();
  ctx.ellipse(x, y + 1, 5, 2, 0, 0, Math.PI * 2);
  ctx.fill();
  y -= 2 + Math.abs(Math.sin(performance.now() / 420)) * 3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x - 9, y - 9, x - 8, y - 15);
  ctx.arc(x, y - 15, 8, Math.PI, 0);
  ctx.quadraticCurveTo(x + 9, y - 9, x, y);
  ctx.closePath();
  penInk(ctx, tracked ? "#efbe3c" : "#c9553c", 1.6, "#2c180a");
  ctx.fillStyle = tracked ? "#3a1c08" : "#fdf0d0";
  ctx.fillRect(x - 1.3, y - 20.5, 2.6, 7);
  ctx.fillRect(x - 1.3, y - 11.8, 2.6, 2.6);
}

function drawMapTrail(ctx, state) {
  const v = mapView, target = typeof navTarget === "function" ? navTarget(state) : null;
  const trail = v.id === state.location && trailHere(state);
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  if (trail) {
    const pts = trail.map((p) => onSheet(p.x, p.y));
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = "rgba(248,234,198,0.75)";
    ctx.stroke();
    ctx.setLineDash([8, 7]);
    ctx.lineDashOffset = -(performance.now() / 60) % 15;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#b5281c";
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // X marks the spot.
  if (target && target.loc === v.id) {
    const last = trail && trail[trail.length - 1], place = v.places.find((p) => p.emblem && p.go.x === target.x && p.go.y === target.y);
    const end = place ? { x: place.at.x, y: place.at.y - 7 } : last ? onSheet(last.x, last.y) : onSheet(target.x + 0.5, target.y + 0.5);
    for (const [width, color] of [[7, "rgba(248,234,198,0.85)"], [3.6, "#b5281c"]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(end.x - 5.5, end.y - 5);
      ctx.quadraticCurveTo(end.x + 1, end.y, end.x + 5.5, end.y + 5.5);
      ctx.moveTo(end.x + 5.5, end.y - 5.5);
      ctx.quadraticCurveTo(end.x - 1, end.y, end.x - 5, end.y + 5.5);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawMapPlayer(ctx, state) {
  if (mapView.id !== state.location) return;
  const p = state.player, at = onSheet(p.pixelX / TILE_SIZE + 0.5, p.pixelY / TILE_SIZE + 0.5);
  const beat = (performance.now() / 1400) % 1;
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = `rgba(142,42,34,${0.8 * (1 - beat)})`;
  ctx.beginPath();
  ctx.arc(at.x, at.y, 6 + beat * 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.translate(at.x, at.y);
  ctx.rotate(p.facingAngle || 0);
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-7.4, -7.6);
  ctx.lineTo(-3.4, 0);
  ctx.lineTo(-7.4, 7.6);
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = 4.6;
  ctx.strokeStyle = "#fbefcf";
  ctx.stroke();
  penInk(ctx, "#f2b52c", 1.8, "#2a1408");
  ctx.restore();
}

function drawMapTabs(ctx, state) {
  const v = mapView, pages = mapPages(state), boxes = [];
  const mouse = Input.mousePos, over = (b) => !state.contextMenu && pointInRect(mouse.x, mouse.y, b);
  if (pages.length > 1) {
    for (const [dir, x] of [[-1, v.ribbon.left], [1, v.ribbon.right]]) {
      const b = { x: x - 11 + dir * 6, y: v.ribbon.y - 13, w: 22, h: 26, step: dir };
      ctx.beginPath();
      ctx.moveTo(x + dir * 14, v.ribbon.y);
      ctx.lineTo(x + dir * 1, v.ribbon.y - 9);
      ctx.lineTo(x + dir * 1, v.ribbon.y + 9);
      ctx.closePath();
      penInk(ctx, over(b) ? "#f0c052" : "#d9b56a", 1.5, MAP_INK);
      boxes.push(b);
    }
    ctx.font = `bold 11.5px ${MAP_SERIF}`;
    ctx.textAlign = "center";
    const names = pages.map((id) => (ZONES[id] || LOCATIONS[id]).name), widths = names.map((n) => ctx.measureText(n).width + 20);
    let x = Math.round(canvas.width / 2 - (widths.reduce((a, b) => a + b, 0) + (pages.length - 1) * 5) / 2);
    pages.forEach((id, i) => {
      const b = { x, y: 548, w: widths[i], h: 19, id }, active = id === v.id;
      ctx.beginPath();
      ctx.moveTo(b.x + 3, b.y);
      ctx.lineTo(b.x + b.w - 3, b.y);
      ctx.lineTo(b.x + b.w, b.y + b.h);
      ctx.lineTo(b.x, b.y + b.h);
      ctx.closePath();
      penInk(ctx, active ? "#98302a" : over(b) ? "#f4dfa6" : "#dfc48a", 1.2, MAP_INK);
      ctx.fillStyle = active ? MAP_CREAM : "#3a2412";
      ctx.fillText(names[i], b.x + b.w / 2, b.y + 13.4);
      boxes.push(b);
      x += widths[i] + 5;
    });
  }
  state.uiHitboxes.mapTabs = boxes;

  const close = { x: 694, y: 22, w: 74, h: 21 };
  ctx.beginPath();
  ctx.rect(close.x, close.y, close.w, close.h);
  penInk(ctx, over(close) ? "#f4dfa6" : "#dfc48a", 1.2, MAP_INK);
  ctx.font = `bold 11.5px ${MAP_SERIF}`;
  ctx.textAlign = "center";
  ctx.fillStyle = "#3a2412";
  ctx.fillText("Close (M)", close.x + close.w / 2, close.y + 14.6);
  state.uiHitboxes.mapClose = [close];

  const note = v.note && performance.now() < v.noteUntil ? v.note : null;
  ctx.font = `italic ${note ? "bold " : ""}12px ${MAP_SERIF}`;
  mapLetter(ctx, note || "Right-click a place, or anywhere on the ground, to Auto navigate there.   Wheel to look closer.", canvas.width / 2, pages.length > 1 ? 581 : 566, note ? MAP_CRIMSON : "#4a2e18", 2.4);
}

// What the pointer is on: pins over names over drawings.
function mapPlaceUnder(state, pos) {
  if (!pointInRect(pos.x, pos.y, mapView.frame)) return null;
  const hits = (state.uiHitboxes.mapPlaces || []).filter((b) => pointInRect(pos.x, pos.y, b));
  return hits.length ? hits.reduce((a, b) => (b.rank < a.rank ? b : a)).place : null;
}

function renderWorldMap(ctx, state) {
  const v = mapView, f = v.frame;
  if (v.stale) composeMapSheet(state);
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(9,6,3,0.8)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(mapScratch.sheet, 0, 0);

  const boxes = [], pins = mapPins(state);
  for (const p of v.places) {
    if (p.name) boxes.push({ x: p.name.x - 2, y: p.name.y - 1, w: p.name.w + 4, h: p.name.h + 2, place: p, rank: 1 });
    if (p.emblem || p.kind === "npc") boxes.push({ ...p.box, place: p, rank: p.kind === "npc" || p.kind === "placed" ? 1.5 : 2 });
  }
  for (const pin of pins) {
    const at = pinSpot(pin);
    pin.at = at;
    boxes.push({ x: at.x - 9, y: at.y - 27, w: 18, h: 28, place: pin, rank: 0 });
  }
  state.uiHitboxes.mapPlaces = boxes;

  ctx.save();
  ctx.beginPath();
  ctx.rect(f.x, f.y, f.w, f.h);
  ctx.clip();
  const over = state.contextMenu ? v.picked : mapPlaceUnder(state, Input.mousePos);
  for (const p of v.places) {
    if (p.kind !== "npc") continue;
    ctx.beginPath();
    ctx.arc(p.at.x, p.at.y - 4, p === over ? 4.4 : 3.2, 0, Math.PI * 2);
    penInk(ctx, "#f4d67c", 1.4, MAP_INK);
  }
  drawMapTrail(ctx, state);
  if (typeof navTarget === "function" && navTarget(state)) for (const p of v.places) if (p.name) letterPlace(ctx, p); // names stay clear of the trail
  const lit = over || v.picked;
  if (lit && lit.text) letterPlace(ctx, { ...lit, met: true }, "#b02a1c");
  for (const pin of [...pins].sort((a, b) => a.tracked - b.tracked)) drawMapPin(ctx, pin.at.x, pin.at.y, pin.tracked);
  drawMapPlayer(ctx, state);
  ctx.restore();

  drawMapTabs(ctx, state);
  if (over && !state.contextMenu && !over.text) drawHudTooltip(ctx, over.label, Input.mousePos.x + 12, Input.mousePos.y - 8);
  ctx.restore();
  renderContextMenu(ctx, state);
}

// --- asking to be taken there ----------------------------------------------

// Where to walk to for a place on the page shown.
function mapTargetOf(state, place) {
  const id = mapView.id;
  if (place.kind === "quest") return { ...place.goal, questId: place.quest.id };
  if (place.kind === "gate") return { loc: place.go.loc, x: place.go.x, y: place.go.y, label: ZONES[id].safe || ZONES[place.go.loc].safe ? "the gate" : "the trailhead" };
  if (place.kind === "door") {
    const door = LOCATIONS[id].portals.find((p) => p.x === place.x && p.y === place.y);
    return { loc: door.to, x: door.toX, y: door.toY, label: "the door" };
  }
  return { loc: id, x: place.go.x, y: place.go.y, label: place.label, ...(place.reach ? { reach: place.reach } : {}) };
}

function noteOnMap(text) {
  Object.assign(mapView, { note: text, noteUntil: performance.now() + 3200 });
}

function autoNavigateFromMap(state, target) {
  closeWorldMap(state);
  if (typeof startAutoNavigate === "function") startAutoNavigate(state, target);
}

function showPathOnMap(state, target) {
  const found = typeof showPathTo === "function" && showPathTo(state, target);
  if (!found) noteOnMap("There is no way there from here.");
  else noteOnMap(target.loc === state.location ? "The way is marked in red." : `The way leads there by ${(ZONES[state.location] || LOCATIONS[state.location]).name}; follow the lights.`);
}

function openMapMenu(state, title, target, pos) {
  const options = [{ label: title, disabled: true }];
  if (target) {
    options.push({ label: "Auto navigate", onSelect: (s) => autoNavigateFromMap(s, target) }, { label: "Show path", onSelect: (s) => showPathOnMap(s, target) });
  } else options.push({ label: "No way to walk there", disabled: true });
  if (typeof navTarget === "function" && navTarget(state)) options.push({ label: "Hide path", onSelect: (s) => clearPath(s) });
  openContextMenu(state, pos.x, pos.y, options);
  playSound("menu_select");
}

// The tile clicked, or failing that one right beside it, if it can be walked to.
function reachableNear(state, x, y) {
  const { id, floods } = mapView, map = tilesOf(state, id);
  if (!floods[id]) {
    const from = id === state.location ? { x: state.player.tileX, y: state.player.tileY } : entryGoal(state, id, "");
    floods[id] = floodFrom(map, from.x, from.y);
  }
  let best = null, near = 2.3;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const d = Math.hypot(dx, dy);
    if (d < near && floods[id].seen[y + dy] && floods[id].seen[y + dy][x + dx]) {
      near = d;
      best = { x: x + dx, y: y + dy };
    }
  }
  return best;
}

function askAboutSpot(state, pos) {
  const place = mapPlaceUnder(state, pos);
  mapView.picked = place;
  if (place) {
    const to = place.kind === "gate" ? ZONES[place.gate.to].name : place.label;
    openMapMenu(state, to, mapTargetOf(state, place), pos);
    return;
  }
  const tile = offSheet(pos.x, pos.y), spot = reachableNear(state, tile.x, tile.y);
  openMapMenu(state, "This spot", spot && { loc: mapView.id, ...spot, label: "the spot you marked" }, pos);
}

function pickNextPlace(by) {
  const named = mapView.places.filter((p) => p.text);
  if (!named.length) return;
  const at = named.indexOf(mapView.picked);
  mapView.picked = named[at < 0 ? (by > 0 ? 0 : named.length - 1) : (at + by + named.length) % named.length];
  playSound("menu_move");
}

function updateWorldMap(state) {
  const v = mapView;
  if (!v.id) turnToPage(state, state.location);
  if (v.stale) composeMapSheet(state);
  paintAhead(state, 5);
  if (updateContextMenu(state)) {
    if (Input.wasPressed("KeyM") && state.mode === "MAP") closeWorldMap(state);
    return;
  }
  if (Input.wasPressed("KeyM") || Input.cancelPressed() || Input.menuPressed()) {
    closeWorldMap(state);
    return;
  }
  if (Input.wasPressed("ArrowLeft") || Input.wasPressed("KeyA")) return stepPage(state, -1);
  if (Input.wasPressed("ArrowRight") || Input.wasPressed("KeyD")) return stepPage(state, 1);
  if (Input.wasPressed("ArrowUp") || Input.wasPressed("KeyW")) pickNextPlace(-1);
  if (Input.wasPressed("ArrowDown") || Input.wasPressed("KeyS")) pickNextPlace(1);
  if (Input.confirmPressed()) {
    if (v.picked) autoNavigateFromMap(state, mapTargetOf(state, v.picked));
    else closeWorldMap(state);
    Input.consumeConfirm();
    return;
  }

  const mouse = Input.mousePos;
  if (Input.wheelDelta && pointInRect(mouse.x, mouse.y, v.frame)) {
    const zoom = uiClamp(v.zoom * Math.exp(-Input.wheelDelta * 0.0016), 1, CHART_ZOOM_MAX);
    const fx = mouse.x - v.frame.x, fy = mouse.y - v.frame.y;
    v.x += fx / v.zoom - fx / zoom;
    v.y += fy / v.zoom - fy / zoom;
    v.zoom = zoom;
    clampMapView();
  }
  const from = Input.mouseDownPos;
  if (Input.mouseIsDown && from && pointInRect(from.x, from.y, v.frame)) {
    if (!v.grab) v.grab = { x: v.x, y: v.y, dragged: false };
    if (Math.hypot(mouse.x - from.x, mouse.y - from.y) > 5) v.grab.dragged = true;
    if (v.grab.dragged && v.zoom > 1) {
      v.x = v.grab.x - (mouse.x - from.x) / v.zoom;
      v.y = v.grab.y - (mouse.y - from.y) / v.zoom;
      clampMapView();
    }
  }
  const dragged = v.grab && v.grab.dragged;
  if (!Input.mouseIsDown) v.grab = null;

  const click = Input.clickPos;
  if (Input.rightClickPos && pointInRect(Input.rightClickPos.x, Input.rightClickPos.y, v.frame)) askAboutSpot(state, Input.rightClickPos);
  else if (click && !dragged) {
    const tab = state.uiHitboxes.mapTabs.find((b) => pointInRect(click.x, click.y, b));
    if (state.uiHitboxes.mapClose.some((b) => pointInRect(click.x, click.y, b))) closeWorldMap(state);
    else if (tab && tab.step) stepPage(state, tab.step);
    else if (tab) {
      if (tab.id !== v.id) playSound("menu_move");
      turnToPage(state, tab.id);
    } else if (mapPlaceUnder(state, click)) askAboutSpot(state, click);
    else v.picked = null;
  }
}

registerMode("MAP", { update: updateWorldMap, render: renderWorldMap });

registerUpdater((state) => {
  if (!Input.wasPressed("KeyM")) return;
  if (state.contextMenu || state.placingItem || state.fishing.active || state.storePrompt) return;
  openWorldMap(state);
});
