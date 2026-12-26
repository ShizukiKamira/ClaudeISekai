// ---------------------------------------------------------------------------
// People and furniture: the player, townsfolk, held weapons, placed objects.
// ---------------------------------------------------------------------------

// Every humanoid is painted on this grid, anchored between the feet.
const BODY_W = 40, BODY_H = 44, BODY_AX = 20, BODY_AY = 40;
const FEET_DY = 37; // px from a tile's top to where its occupant's feet rest
const WALK_FRAMES = 6;
const WALK_FRAME_MS = 88;

const SKIN = ramp("#a8694e", "#cf9169", "#eebb8c", "#fbd9ac");
const STEEL = ramp("#3d4152", "#66708a", "#98a5b8", "#ccd6de", "#f4f8fa");
const GOLD = ramp("#7a4a22", "#b57a2c", "#e2ad42", "#f7dc84");
const LEATHER = ramp("#3f281f", "#603f2b", "#85593a", "#ab7a4f");

function clothRamp(hex) {
  return rampFrom(hex, 5).slice(0, 5);
}

// outfit: "robe" | "armour" | "cloak" | "apron" | "tunic"
// headgear: "none" | "hood" | "wide" | "cap" | "wizard"
const CLASS_LOOKS = {
  mage: { outfit: "robe", cloth: "#6a4fae", trim: "#e2ad42", hair: "#5a3b2a", headgear: "wizard", hat: "#5a4099" },
  swordsman: { outfit: "armour", cloth: "#a8383f", trim: "#e2ad42", hair: "#7a4a26", headgear: "none", hat: "#a8383f" },
  ranger: { outfit: "cloak", cloth: "#4f8a4a", trim: "#c89a5a", hair: "#4a2f22", headgear: "hood", hat: "#447a42", quiver: true },
};

const NPC_LOOKS = {
  merchant: { outfit: "robe", cloth: "#3f7396", trim: "#d9c48a", hair: "#d8d4c8", headgear: "wide", hat: "#7a5636", beard: true, pack: true, stoop: 1 },
  elder: { outfit: "robe", cloth: "#7d5a8c", trim: "#e0d2b0", hair: "#b9b4ac", headgear: "none", bun: true, shawl: "#b06a7a", stoop: 1 },
  smith: { outfit: "apron", cloth: "#8a4f3a", trim: "#5a4032", hair: "#3a2a1c", headgear: "none", beard: true, broad: true, sleeves: false },
  alchemist: { outfit: "cloak", cloth: "#4f8a6a", trim: "#b7e08a", hair: "#6b4a7a", headgear: "hood", hat: "#3f7a62", flasks: true },
  hunter: { outfit: "tunic", cloth: "#5f7a3a", trim: "#c89a5a", hair: "#7a4a2a", headgear: "cap", hat: "#8a5230", feather: true, quiver: true, tail: true },
};

// Turns drawCharacter's loose arguments into a complete look.
function resolveLook(color, isPlayer, opts) {
  const classId = opts.class || opts.classId || (isPlayer && typeof state !== "undefined" && state && state.player ? state.player.class : null);
  let look = CLASS_LOOKS[classId] || NPC_LOOKS[opts.npcId];
  if (!look) look = { outfit: "tunic", cloth: color, trim: "#d8c79a", hair: isPlayer ? "#5c3d24" : "#3a2a20", headgear: "none" };
  if (!opts.look) return look;
  const { hair, hat, beard } = opts.look;
  return { ...look, hair: hair || look.hair, headgear: hat || look.headgear, beard: beard ?? look.beard };
}

// --- painting --------------------------------------------------------------

// pose: { step: -1..1 stride, lift: which foot is off the ground (-1 left, 1
// right, 0 neither), bob: px the body rises, breathe: 0|1, crouch, blink }
function paintHumanoid(look, dir, pose) {
  const g = new PixelGrid(BODY_W, BODY_H);
  const side = dir === "right";
  const cloth = clothRamp(look.cloth), trim = rampFrom(look.trim, 5), hair = rampFrom(look.hair, 5), hat = clothRamp(look.hat || look.cloth);
  const sink = (pose.crouch ? 5 : 0) + (look.stoop || 0) - pose.bob;
  const parts = { g, look, dir, side, pose, cloth, trim, hair, hat, headTop: 18 + sink + (pose.breathe ? 1 : 0), torsoTop: 27 + sink, foot: 39 };
  const back = dir === "up";
  if (look.pack && !back) paintPack(parts);
  if (look.quiver && !back) paintQuiver(parts);
  if (look.outfit === "cloak" && !back) paintCloakBack(parts);
  paintLegs(parts);
  paintArm(parts, 1);
  paintTorso(parts);
  paintArm(parts, 0);
  if (back && look.outfit === "cloak") paintCloakBack(parts);
  if (look.pack && back) paintPack(parts);
  if (look.quiver && back) paintQuiver(parts);
  paintHead(parts);
  return g.outline();
}

function paintLegs({ g, look, side, pose, cloth, torsoTop, foot }) {
  const top = torsoTop + 6;
  const boots = look.outfit === "armour" ? [STEEL[1], STEEL[2], STEEL[3]] : [LEATHER[0], LEATHER[1], LEATHER[2]];
  const pants = look.outfit === "armour" ? [STEEL[0], STEEL[1], STEEL[2]] : look.outfit === "apron" ? ramp("#2c2a38", "#403e50", "#565468") : ramp("#33293a", "#4a3c4c", "#64525e");
  if (look.outfit === "robe") {
    // The hem swings with the stride and the toes peek out under it.
    const sway = Math.round(pose.step * 1.4);
    if (side) {
      g.rect(17 + sway * 2, foot - 1, 5, 2, boots[1]);
      g.rect(19 - sway * 2, foot - 1, 4, 2, boots[0]);
    } else {
      g.rect(15, foot - (pose.lift < 0 ? 2 : 1), 4, 2, boots[1]);
      g.rect(21, foot - (pose.lift > 0 ? 2 : 1), 4, 2, boots[1]);
    }
    for (let y = top; y < foot - 1; y++) {
      const t = (y - top) / (foot - 1 - top);
      const half = (side ? 3.6 : 4.6) + t * 2;
      const shift = sway * t;
      for (let x = Math.round(20 - half + shift); x < Math.round(20 + half + shift); x++) {
        const u = (x - 20 - shift) / half;
        let i = u < -0.35 ? 3 : u < 0.45 ? 2 : 1;
        if ((x + Math.round(shift)) % 4 === 0) i = Math.max(0, i - 1);
        g.px(x, y, y === foot - 2 ? rampFrom(look.trim, 5)[u < 0.2 ? 3 : 2] : cloth[i]);
      }
    }
    return;
  }
  const leg = (x, dx, up, shade) => {
    for (let y = top; y <= foot - up; y++) {
      const t = (y - top) / Math.max(1, foot - top);
      const boot = y > foot - up - 3;
      const px = Math.round(x + dx * t);
      const r = boot ? boots : pants;
      g.rect(px, y, 3, 1, r[shade ? 0 : 1]);
      g.px(px, y, r[shade ? 1 : 2]);
    }
    if (side) g.rect(Math.round(x + dx) + 3, foot - up, 1, 1, boots[shade ? 0 : 1]);
  };
  if (side) {
    const s = pose.step * 3.4;
    leg(19, -s, pose.lift < 0 ? 2 : 0, true);
    leg(18, s, pose.lift > 0 ? 2 : 0, false);
  } else {
    const w = look.broad ? 1 : 0;
    leg(16 - w, 0, pose.lift < 0 ? 2 : 0, false);
    leg(21 + w, 0, pose.lift > 0 ? 2 : 0, false);
    g.rect(19, top, 2, 1, pants[0]);
  }
}

function paintTorso({ g, look, dir, side, cloth, trim, torsoTop }) {
  const half = (side ? 3 : 4) + (look.broad ? 1 : 0);
  const armour = look.outfit === "armour";
  const r = armour ? STEEL : cloth;
  for (let y = torsoTop; y < torsoTop + 7; y++) {
    for (let x = 20 - half; x < 20 + half; x++) {
      const u = (x + 0.5 - 20) / half, v = (y - torsoTop) / 7;
      const l = 0.55 - u * 0.5 - v * 0.55;
      g.px(x, y, r[Math.max(0, Math.min(r.length - 1, l > 0.75 ? 4 : l > 0.4 ? 3 : l > 0 ? 2 : 1))]);
    }
  }
  const belt = torsoTop + 5;
  g.rect(20 - half, belt, half * 2, 1, LEATHER[1]);
  if (dir === "down") g.rect(19, belt, 2, 1, GOLD[2]);
  if (armour) {
    // Breastplate ridge, gold gorget and a tabard strip.
    if (dir === "down") {
      g.rect(19, torsoTop + 1, 2, 4, cloth[3]);
      g.rect(19, torsoTop + 6, 2, 3, cloth[2]);
      g.px(18, torsoTop + 2, STEEL[1]);
      g.px(21, torsoTop + 2, STEEL[1]);
    } else if (dir === "up") {
      // Short cape.
      for (let y = torsoTop; y < torsoTop + 9; y++) for (let x = 16; x < 24; x++) g.px(x, y, cloth[x < 18 ? 3 : x % 3 === 0 ? 1 : 2]);
    } else {
      for (let y = torsoTop; y < torsoTop + 9; y++) g.rect(16 - (y > torsoTop + 5 ? 1 : 0), y, 2, 1, cloth[y > torsoTop + 5 ? 1 : 2]);
    }
    g.rect(20 - half, torsoTop, half * 2, 1, GOLD[2]);
  } else if (look.outfit === "robe") {
    if (dir === "down") {
      g.rect(19, torsoTop, 2, 5, trim[2]);
      g.rect(19, torsoTop, 1, 5, trim[3]);
      g.rect(17, torsoTop, 6, 1, trim[3]);
    } else g.rect(20 - half, torsoTop, half * 2, 1, trim[2]);
  } else if (look.outfit === "apron") {
    if (dir !== "up") {
      const x0 = side ? 21 : 17, w = side ? 3 : 6;
      g.rect(x0, torsoTop + 1, w, 8, LEATHER[2]);
      g.rect(x0, torsoTop + 1, 1, 8, LEATHER[3]);
      g.rect(x0, torsoTop + 8, w, 1, LEATHER[0]);
      g.rect(x0 + 1, torsoTop + 5, Math.max(1, w - 3), 1, LEATHER[0]);
    } else {
      g.line(16, torsoTop, 23, torsoTop + 5, LEATHER[1]);
      g.line(23, torsoTop, 16, torsoTop + 5, LEATHER[1]);
    }
  } else if (dir === "down") {
    g.px(19, torsoTop, SKIN[2]);
    g.px(20, torsoTop, SKIN[1]);
    g.rect(19, torsoTop + 1, 2, 1, trim[2]);
    if (look.quiver) g.line(17, torsoTop, 22, torsoTop + 5, LEATHER[1]);
  }
  if (look.flasks && dir !== "up") {
    g.rect(17, belt + 1, 2, 3, col("#e0607a"));
    g.px(17, belt + 1, col("#ffd0d8"));
    g.rect(21, belt + 1, 2, 3, col("#6fd0b0"));
    g.px(21, belt + 1, col("#e0fff4"));
  }
  if (look.shawl) {
    const s = rampFrom(look.shawl, 5);
    for (let y = 0; y < 4; y++) for (let x = 20 - half - 1; x < 20 + half + 1; x++) if (dir !== "down" || Math.abs(x + 0.5 - 20) > 1.5 - y * 0.3 || y > 2) g.px(x, torsoTop + y, s[y === 3 ? 1 : x < 18 ? 3 : 2]);
  }
}

// near: 0 the arm on the viewer's side, 1 the far one.
function paintArm({ g, look, dir, side, pose, cloth, torsoTop }, far) {
  const armour = look.outfit === "armour";
  const sleeve = armour ? STEEL : look.sleeves === false ? SKIN : cloth;
  const top = torsoTop + (armour ? 0 : 1), len = 5;
  const hand = SKIN;
  if (side) {
    const swing = Math.round(pose.step * 2.2) * (far ? 1 : -1);
    const x = far ? 21 : 18;
    for (let j = 0; j < len; j++) {
      const px = x + Math.round((swing * j) / len);
      g.rect(px, top + j, 2 + (far ? 0 : 1), 1, sleeve[far ? 1 : j < 2 ? 3 : 2]);
    }
    g.rect(x + swing, top + len, 2, 2, hand[far ? 1 : 2]);
    if (armour && !far) {
      g.rect(17, top - 1, 5, 3, STEEL[3]);
      g.rect(17, top - 1, 5, 1, STEEL[4]);
      g.rect(17, top + 1, 5, 1, STEEL[1]);
    }
    return;
  }
  const w = look.broad ? 1 : 0;
  // Front and back view: the arms trade a pixel of height as they swing.
  const left = far === 1, x = left ? 13 - w : 24 + w - 1;
  const drop = Math.round(pose.step * 1.3) * (left ? 1 : -1);
  for (let j = 0; j < len; j++) g.rect(x, top + j, 3, 1, sleeve[j === 0 ? 3 : left ? 3 : 1]);
  for (let j = 1; j < len; j++) g.px(left ? x + 2 : x, top + j, sleeve[left ? 2 : 2]);
  g.rect(left ? x : x + 1, top + len + Math.min(0, drop), 2, 2, hand[left ? 2 : 1]);
  if (armour) {
    const px = left ? 12 : 23;
    g.rect(px, top - 1, 5, 3, STEEL[left ? 3 : 2]);
    g.rect(px, top - 1, 5, 1, STEEL[4]);
    g.rect(px, top + 1, 5, 1, STEEL[1]);
    g.px(px + 2, top, GOLD[2]);
  }
}

function paintCloakBack({ g, look, dir, side, pose, cloth, torsoTop, foot }) {
  const sway = Math.round(pose.step * 1.5);
  const bottom = foot - 3;
  for (let y = torsoTop; y < bottom; y++) {
    const t = (y - torsoTop) / (bottom - torsoTop);
    const x0 = side ? 14 - Math.round(t * 2) : Math.round(15 - t * 2), x1 = side ? 19 : Math.round(25 + t * 2);
    for (let x = x0; x < x1; x++) {
      const fold = (x + (t > 0.6 ? sway : 0)) % 4 === 0;
      if (y === bottom - 1 && (x + sway) % 3 === 0) continue;
      g.px(x + (t > 0.5 ? Math.round(sway * (t - 0.5)) : 0), y, cloth[dir === "up" ? (fold ? 1 : x < 19 ? 3 : 2) : fold ? 0 : 1]);
    }
  }
}

function paintQuiver({ g, dir, side, torsoTop }) {
  const up = dir === "up";
  const x = side ? 13 : up ? 21 : 24, y = torsoTop - 3;
  g.rect(x, y + 2, 3, 8, LEATHER[1]);
  g.rect(x, y + 2, 1, 8, LEATHER[3]);
  g.rect(x, y + 2, 3, 1, GOLD[1]);
  for (let i = 0; i < 3; i++) g.rect(x + i, y - (i & 1), 1, 2, col(i === 1 ? "#e8e2cc" : "#c94f4f"));
}

function paintPack({ g, dir, side, torsoTop }) {
  const x0 = side ? 11 : 13, w = side ? 7 : 14, y = torsoTop - 3, r = LEATHER;
  for (let j = 0; j < 11; j++) for (let i = 0; i < w; i++) g.px(x0 + i, y + j, r[j < 2 ? 3 : i < 2 ? 3 : i > w - 3 ? 1 : 2]);
  g.rect(x0, y + 4, w, 1, r[0]);
  if (dir === "up") {
    g.rect(x0 + 5, y + 4, 3, 3, GOLD[2]);
    g.rect(x0 + 2, y + 7, 4, 3, r[1]);
  }
  // Bedroll strapped across the top.
  const b = rampFrom("#b0574a", 5);
  g.rect(x0 - 1, y - 3, w + 2, 3, b[2]);
  g.rect(x0 - 1, y - 3, w + 2, 1, b[3]);
  g.rect(x0 + 1, y - 3, 1, 3, r[0]);
  g.rect(x0 + w - 2, y - 3, 1, 3, r[0]);
}

function paintHead(parts) {
  const { g, look, dir, side, pose, hair, headTop } = parts;
  const y0 = headTop, up = dir === "up", hx = side ? 21 : 20;
  // Skull, 12 x 10 with trimmed corners.
  for (let y = 0; y < 10; y++) {
    const cut = y === 0 || y === 9 ? 2 : y === 1 || y === 8 ? 1 : 0;
    for (let x = cut; x < 12 - cut; x++) {
      const px = hx - 6 + x;
      const shade = y > 7 || x > 9 ? 1 : x < 3 && y < 6 ? 3 : 2;
      g.px(px, y0 + y, up ? hair[shade === 1 ? 1 : 2] : SKIN[shade]);
    }
  }
  if (!up) {
    const eye = col("#2a1c2e");
    const ey = y0 + 5;
    const eyes = side ? [hx + 2] : [hx - 3, hx + 2];
    for (const ex of eyes) {
      if (pose.blink) g.rect(ex, ey + 1, 1, 1, SKIN[0]);
      else {
        g.rect(ex, ey, 1, 2, eye);
        g.px(ex, ey - 1, hair[1]);
      }
    }
    if (!side) {
      g.px(hx - 4, y0 + 7, col("#e89a7c"));
      g.px(hx + 3, y0 + 7, col("#e0906f"));
    } else g.px(hx + 5, y0 + 6, SKIN[2]);
  }
  paintHair(parts, hx, y0, up);
  if (look.beard && !up) paintBeard(parts, hx, y0);
  HEADGEAR[look.headgear](parts, hx, y0, up);
}

function paintHair({ g, look, side, hair }, hx, y0, up) {
  if (look.headgear === "hood") {
    if (!up) g.rect(hx - 4 + (side ? 3 : 0), y0 + 2, side ? 6 : 8, 2, hair[2]);
    return;
  }
  for (let y = -1; y < 3; y++) {
    const cut = y === -1 ? 2 : y === 0 ? 1 : 0;
    for (let x = cut; x < 12 - cut; x++) g.px(hx - 6 + x, y0 + y, hair[y === -1 || (x < 5 && y < 1) ? 4 : x > 8 ? 1 : x % 3 === 0 ? 2 : 3]);
  }
  if (up) {
    for (let y = 3; y < 8; y++) for (let x = 0; x < 12; x++) if (y < 7 || x % 2) g.px(hx - 6 + x, y0 + y, hair[x < 3 ? 3 : (x + y) % 4 === 0 ? 1 : 2]);
  } else if (side) {
    for (let y = 3; y < 8; y++) g.rect(hx - 6, y0 + y, y < 6 ? 4 : 3, 1, hair[y < 5 ? 2 : 1]);
    g.rect(hx + 2, y0 + 3, 3, 1, hair[3]);
    g.px(hx + 4, y0 + 4, hair[2]);
  } else {
    // Fringe parted off-centre, with locks down each temple.
    for (const [x, len] of [[0, 4], [1, 2], [2, 2], [3, 1], [6, 1], [7, 2], [8, 1], [9, 2], [10, 2], [11, 4]]) for (let j = 0; j < len; j++) g.px(hx - 6 + x, y0 + 3 + j, hair[x < 4 ? 3 : x > 9 ? 1 : 2]);
  }
  if (look.bun) {
    const bx = side ? hx - 7 : hx;
    g.ball(bx, y0 - 2 + (side ? 2 : 0), 3, 2.6, hair);
  }
  if (look.tail) {
    const tx = side ? hx - 8 : hx + 4, r = hair;
    for (let j = 0; j < 7; j++) g.rect(tx + (j > 4 ? 1 : 0), y0 + 5 + j, 2, 1, r[j < 3 ? 3 : 2]);
  }
}

function paintBeard({ g, side, hair }, hx, y0) {
  const w = side ? 5 : 8, x0 = side ? hx + 1 : hx - 4;
  for (let y = 0; y < 5; y++) {
    const cut = y > 2 ? y - 2 : 0;
    for (let x = cut; x < w - cut; x++) g.px(x0 + x, y0 + 7 + y, hair[y === 0 ? 4 : x < 3 ? 3 : 2]);
  }
  if (!side) g.rect(hx - 1, y0 + 8, 2, 1, SKIN[0]);
}

const HEADGEAR = {
  none() {},

  hood({ g, side, hat }, hx, y0, up) {
    for (let y = -2; y < 10; y++) {
      const cut = y === -2 ? 3 : y === -1 ? 1 : 0;
      for (let x = -1 + cut; x < 13 - cut; x++) {
        const inFace = !up && y >= 2 && y < 9 && (side ? x > 5 && x < 12 : x > 1 && x < 10);
        if (inFace) continue;
        g.px(hx - 6 + x, y0 + y, hat[y < 0 || (x < 3 && y < 4) ? 4 : x > 9 ? 1 : x < 3 ? 3 : 2]);
      }
    }
    if (up) for (let y = 0; y < 8; y++) g.px(hx, y0 + y, hat[1]);
    // The point of the hood droops behind.
    if (side) g.stamp(hx - 9, y0, ["hh.", "mhh", ".mm"], { h: hat[3], m: hat[1] });
    // Shadowed inside edge.
    if (!up) for (let x = side ? 6 : 2; x < (side ? 12 : 10); x++) g.px(hx - 6 + x, y0 + 2, hat[0]);
  },

  wide({ g, side, hat }, hx, y0) {
    for (let y = -4; y < 1; y++) {
      const half = y === -4 ? 4 : 5;
      for (let x = -half; x < half; x++) g.px(hx + x, y0 + y, hat[y === -4 ? 4 : x < -1 ? 3 : x > 2 ? 1 : 2]);
    }
    g.rect(hx - 5, y0, 10, 1, rampFrom("#c9a04a", 5)[2]);
    for (let x = -10; x < 10; x++) {
      const edge = x < -8 || x > 7;
      g.px(hx + x, y0 + 1 + (edge ? 0 : 0), hat[x < -2 ? 4 : 3]);
      if (!edge) g.px(hx + x, y0 + 2, hat[x < 4 ? 1 : 0]);
    }
  },

  cap({ g, look, side, hat }, hx, y0, up) {
    for (let y = -3; y < 2; y++) {
      const cut = y === -3 ? 2 : y === -2 ? 1 : 0;
      for (let x = cut; x < 12 - cut; x++) g.px(hx - 6 + x, y0 + y, hat[y === -3 || x < 3 ? 4 : x > 8 ? 1 : 2]);
    }
    if (side) g.rect(hx + 4, y0 + 1, 5, 1, hat[1]);
    else if (!up) g.rect(hx - 6, y0 + 2, 12, 1, hat[0]);
    if (look.feather) g.stamp(side ? hx - 7 : hx + 3, y0 - 8, side ? ["ww..", "rww.", ".rw.", "..rw", "...w"] : ["..ww", ".wwr", ".wr.", "wr..", "w..."], { w: col("#f0ead8"), r: col("#d9584f") });
  },

  wizard({ g, side, up, hat, trim, pose }, hx, y0) {
    // Tall cone with a kink; the tip trails a pixel behind the step.
    const lag = Math.round(pose.step);
    const rows = [[-13, 2, 5], [-12, 3, 5], [-11, 3, 4], [-10, 4, 2], [-9, 5, 1], [-8, 6, 1], [-7, 6, 0], [-6, 7, 0], [-5, 8, 0], [-4, 9, 0], [-3, 10, 0]];
    for (const [y, w, bend] of rows) {
      const lean = bend ? (side ? -bend : bend) + lag : 0;
      const x0 = Math.round(hx - w / 2 + lean);
      for (let i = 0; i < w; i++) g.px(x0 + i, y0 + y, hat[i === 0 && w > 3 ? 4 : i < w * 0.45 ? 3 : i < w * 0.8 ? 2 : 1]);
    }
    for (let x = -6; x < 6; x++) {
      g.px(hx + x, y0 - 2, trim[x < 0 ? 3 : 2]);
      g.px(hx + x, y0 - 1, trim[1]);
    }
    if (!side) g.rect(hx - 1, y0 - 2, 2, 2, trim[4]);
    for (let x = -10; x < 10; x++) {
      g.px(hx + x, y0 + (Math.abs(x + 0.5) > 8 ? 1 : 0), hat[x < -2 ? 4 : 3]);
      if (Math.abs(x + 0.5) < 9) g.px(hx + x, y0 + 1, hat[x < 5 ? 2 : 1]);
      if (Math.abs(x + 0.5) < 7) g.px(hx + x, y0 + 2, hat[0]);
    }
  },
};

// A little fox made of dusk and embers, three tails and all.
function paintFoxSpirit(dir, n, moving) {
  const g = new PixelGrid(40, 36);
  const fur = ramp("#7a3020", "#b84e24", "#e87f32", "#f9ab54", "#ffd790");
  const pale = ramp("#c9a98c", "#f0dcc0", "#fff6e2"), flame = ramp("#3f78c0", "#74c2ee", "#c4f2ff");
  const phase = (n / 6) * Math.PI * 2;
  const tail = (angle, len, seed) => {
    let x = dir === "right" ? 13 : 20, y = 26;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const a = angle + Math.sin(phase + seed + t * 2.6) * 0.42 * t + t * (angle > -Math.PI / 2 ? -0.7 : 0.7);
      x += Math.cos(a) * 1.25;
      y += Math.sin(a) * 1.25;
      const r = 1.3 + Math.sin(Math.min(1, t * 1.15) * Math.PI) * 2.3;
      g.ball(x, y, r + 0.3, r, t > 0.72 ? [flame[0], flame[1], flame[2]] : t > 0.55 ? pale : [fur[1], fur[2], fur[3]], 0.2, i);
    }
  };
  if (dir === "right") {
    tail(-Math.PI * 0.62, 13, 0);
    tail(-Math.PI * 0.82, 14, 1.8);
    tail(-Math.PI * 1.02, 12, 3.4);
  } else {
    tail(-Math.PI * 0.18, 13, 0);
    tail(-Math.PI * 0.82, 13, 1.8);
    tail(-Math.PI * 0.5, 14, 3.4);
  }
  const bob = moving ? (n % 3 === 1 ? -1 : 0) : n > 2 && n < 5 ? 1 : 0;
  const blink = !moving && n === 5;
  if (dir === "right") {
    g.ball(18, 27, 7, 4.6, fur, 0.2);
    for (const [x, k] of [[13, 0], [16, 1], [21, 1], [24, 0]]) {
      const step = moving ? Math.round(Math.sin(phase + k * Math.PI) * 1.6) : 0;
      g.rect(x + step, 29, 2, 5, k ? fur[1] : fur[2]);
      g.rect(x + step, 32, 2, 2, col("#4a2a2c"));
    }
    g.ball(24, 27, 3, 3.4, pale);
    const hy = 20 + bob;
    g.poly([[21, hy - 4], [22, hy - 11], [26, hy - 4]], fur[2]);
    g.poly([[26, hy - 4], [28, hy - 10], [30, hy - 3]], fur[1]);
    g.px(23, hy - 7, fur[0]);
    g.ball(26, hy, 6, 4.8, fur, 0.15);
    g.rect(30, hy + 1, 4, 2, pale[2]);
    g.rect(28, hy + 3, 4, 1, pale[1]);
    g.px(34, hy + 1, INK);
    g.rect(28, hy - 1, 1, blink ? 1 : 2, INK);
    if (!blink) g.px(28, hy - 1, flame[1]);
    g.stamp(24, hy - 3, ["m.m", ".m."], { m: flame[1] });
  } else {
    const back = dir === "up";
    g.ball(20, 27, 5.6, 5.4, fur, 0.2);
    if (!back) g.ball(20, 28, 3, 4, pale);
    for (const x of [16, 21]) {
      const step = moving && (n < 3) === (x === 16) ? 1 : 0;
      g.rect(x, 30 - step, 3, 4, fur[2]);
      g.rect(x, 32 - step, 3, 2, col("#4a2a2c"));
    }
    const hy = 19 + bob;
    for (const s of [-1, 1]) {
      const ex = 20 + s * 5;
      g.poly([[ex - 3, hy - 2], [ex + s * 2, hy - 10], [ex + 3, hy - 1]], fur[s < 0 ? 3 : 1]);
      if (!back) g.poly([[ex - 1, hy - 2], [ex + s, hy - 7], [ex + 2, hy - 1]], fur[0]);
    }
    g.ball(20, hy, 7.6, 5.4, fur, 0.15);
    if (!back) {
      g.ball(15.5, hy + 2.4, 3, 2.4, pale);
      g.ball(24.5, hy + 2.4, 3, 2.4, pale);
      g.rect(18, hy + 1, 4, 4, pale[2]);
      g.rect(19, hy + 2, 2, 1, INK);
      for (const x of [16, 23]) {
        g.rect(x, hy - (blink ? 0 : 1), 1, blink ? 1 : 2, INK);
        if (!blink) g.px(x, hy - 1, flame[1]);
      }
      // Spirit mark on the brow.
      g.stamp(18, hy - 4, ["m..m", ".mm.", ".mm."], { m: flame[1] });
    }
  }
  return g.outline();
}

// --- drawing ---------------------------------------------------------------

function humanoidFrame(look, dir, pose, poseKey) {
  const flip = dir === "left";
  const key = `body:${JSON.stringify(look)}:${dir}:${poseKey}`;
  return cachedFrame(key, () => {
    const g = paintHumanoid(look, flip ? "right" : dir, pose);
    return bakeFrame(flip ? g.flipped() : g, BODY_AX, BODY_AY);
  });
}

const WALK_POSES = Array.from({ length: WALK_FRAMES }, (_, i) => {
  const s = Math.sin((i / WALK_FRAMES) * Math.PI * 2), c = Math.cos((i / WALK_FRAMES) * Math.PI * 2);
  return { step: s, lift: c > 0.4 ? 1 : c < -0.4 ? -1 : 0, bob: Math.abs(s) < 0.5 ? 1 : 0, breathe: 0, blink: false };
});

function posePick(moving, crouch, seed) {
  const now = gameNow() + seed * 997;
  if (moving) {
    const i = Math.floor(now / (crouch ? WALK_FRAME_MS * 1.5 : WALK_FRAME_MS)) % WALK_FRAMES;
    return [{ ...WALK_POSES[i], crouch }, `w${i}${crouch ? "c" : ""}`];
  }
  const breathe = Math.floor(now / 620) % 2, blink = now % 3700 < 130;
  return [{ step: 0, lift: 0, bob: 0, breathe, blink, crouch }, `i${breathe}${blink ? "b" : ""}${crouch ? "c" : ""}`];
}

// Draws a person standing on the tile whose top-left is (px, py).
// opts: {
//   class        class id for the outfit (the player's own by default),
//   npcId, look  townsfolk: a known id and/or { hair, hat, beard },
//   weapon       item id to hold; weaponAngle/weaponReach pose it for a swing,
//   crouch, hurt (true flashes white, or a CSS colour), alpha,
//   seed         offsets the idle cycle so a crowd doesn't breathe in unison,
//   shadow       false to leave the ground shadow out
// }
function characterFrame(color, dir, isPlayer, moving, opts) {
  const seed = opts.seed || 0;
  if (opts.npcId === "fox_spirit") {
    const n = Math.floor((gameNow() + seed * 997) / (moving ? 90 : 190)) % 6, flip = dir === "left";
    return {
      frame: cachedFrame(`fox:${dir}:${n}:${moving}`, () => {
        const g = paintFoxSpirit(flip ? "right" : dir, n, moving);
        return bakeFrame(flip ? g.flipped() : g, 20, 34);
      }),
    };
  }
  const [pose, key] = posePick(moving, !!opts.crouch, seed);
  return { pose, frame: humanoidFrame(resolveLook(color, isPlayer, opts), dir, pose, key) };
}

function drawCharacter(ctx, px, py, color, dir, isPlayer = false, moving = false, radius = 12, opts = {}) {
  const scale = radius / 12;
  const x = Math.round(px + TILE_SIZE / 2), y = Math.round(py + 20 + (FEET_DY - 20) * scale);
  const { frame, pose } = characterFrame(color, dir, isPlayer, moving, opts);
  const held = pose && opts.weapon ? heldWeapon(opts.weapon, dir, { ...opts, pose }) : null;
  if (opts.shadow !== false) drawGroundShadow(ctx, x, y, Math.round(8 * scale));
  const image = opts.tint ? tintedFrame(frame, opts.tint) : opts.hurt ? tintedFrame(frame, opts.hurt === true ? "#ffffff" : opts.hurt) : frame.cv;
  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha *= opts.alpha;
  if (held && held.behind) drawHeld(ctx, held, x, y, scale, opts);
  drawFrame(ctx, frame, x, y, { scale, image });
  if (held && !held.behind) drawHeld(ctx, held, x, y, scale, opts);
  ctx.restore();
}

// Head and shoulders in a size x size box, for portraits.
function drawCharacterPortrait(ctx, x, y, size, color, isPlayer = true, opts = {}) {
  // A tall hat needs headroom.
  const tall = resolveLook(color, isPlayer, opts).headgear === "wizard";
  const scale = size / (tall ? 50 : 40);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, size, size);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(x + size / 2 - 40 * scale, y + (tall ? 26 : 20) * scale);
  ctx.scale(scale * 2, scale * 2);
  drawCharacter(ctx, 0, 0, color, "down", isPlayer, false, 12, { ...opts, shadow: false });
  ctx.restore();
}

// --- held weapons ----------------------------------------------------------
// Painted lying along +x with the grip at (WEAPON_PIVOT, WEAPON_PIVOT), then
// turned on the pixel grid so a swing never leaves the art's resolution.

const WEAPON_GRID = 56, WEAPON_PIVOT = 28;
const WEAPON_TURNS = 32; // distinct angles kept per weapon

const HELD_TOOLS = { axe: "axe", pickaxe: "pickaxe", fishing_rod: "rod", hoe: "hoe", watering_can: "can" };

// Colours for an item in the hand: its own tint, else a guess by name.
function weaponLook(id) {
  const data = ITEMS[id] || {};
  const rarity = typeof RARITIES !== "undefined" && data.rarity && data.rarity !== "common" ? RARITIES[data.rarity] : null;
  const kind = HELD_TOOLS[id] || data.weaponKind || (/bow/.test(id) ? "bow" : /staff/.test(id) ? "staff" : /dagger|fang/.test(id) ? "dagger" : "sword");
  const tint = data.tint || (/bronze/.test(id) ? "#c98a4a" : /wolf/.test(id) ? "#e6dcc0" : kind === "sword" || kind === "dagger" ? "#a9b6c6" : /hunter/.test(id) ? "#6f4a34" : "#9a6a40");
  const gem = data.gem || (kind === "staff" ? staffGemColor(id) : rarity ? rarity.color : "#e2ad42");
  return { kind, tint, gem, glow: rarity ? rarity.color : null };
}

function staffGemColor(weaponId) {
  const data = ITEMS[weaponId] || {};
  return data.gem || (weaponId === "wooden_staff" ? "#7ad0e0" : "#b58af0");
}

const WEAPON_PAINTERS = {
  sword(g, c, look) {
    const b = rampFrom(look.tint, 5), gem = rampFrom(look.gem, 5);
    g.rect(c - 3, c - 1, 5, 2, LEATHER[1]);
    g.rect(c - 3, c - 1, 5, 1, LEATHER[2]);
    g.rect(c - 5, c - 1, 2, 2, gem[3]);
    g.rect(c + 2, c - 4, 2, 7, GOLD[1]);
    g.rect(c + 2, c - 4, 1, 7, GOLD[2]);
    for (let i = 0; i < 15; i++) {
      const w = i > 12 ? 14 - i : 2;
      if (w > 0 || i === 13) g.rect(c + 4 + i, c - 2, 1, 1, i > 12 ? 0 : b[4]);
      g.rect(c + 4 + i, c - 1, 1, 1, b[3]);
      g.rect(c + 4 + i, c, 1, 1, i > 13 ? 0 : b[2]);
      if (i < 13) g.px(c + 4 + i, c + 1, b[1]);
    }
    g.rect(c + 5, c - 1, 8, 1, b[4]);
  },
  dagger(g, c, look) {
    const b = rampFrom(look.tint, 5);
    g.rect(c - 2, c - 1, 4, 2, LEATHER[1]);
    g.rect(c + 2, c - 3, 1, 5, GOLD[2]);
    for (let i = 0; i < 8; i++) {
      if (i < 6) g.px(c + 3 + i, c - 2, b[4]);
      g.px(c + 3 + i, c - 1, b[3]);
      if (i < 7) g.px(c + 3 + i, c, b[1]);
    }
  },
  staff(g, c, look) {
    const w = rampFrom(look.tint, 5), gem = rampFrom(look.gem, 5);
    for (let i = -11; i < 12; i++) {
      const y = c - 1 + (i % 7 === 0 ? 1 : 0);
      g.px(c + i, y, w[3]);
      g.px(c + i, y + 1, w[1]);
    }
    g.rect(c - 2, c - 1, 4, 2, LEATHER[1]);
    // Prongs cradling the stone.
    g.line(c + 11, c - 1, c + 14, c - 4, w[2], 1);
    g.line(c + 14, c - 4, c + 18, c - 4, w[3], 1);
    g.line(c + 11, c, c + 14, c + 3, w[1], 1);
    g.line(c + 14, c + 3, c + 18, c + 3, w[2], 1);
    g.ball(c + 15, c, 3, 3, gem);
    g.px(c + 14, c - 2, WHITE);
  },
  bow(g, c, look, drawn) {
    const w = rampFrom(look.tint, 5);
    const bend = drawn ? 1.18 : 1;
    let px = null, py = null;
    for (let i = -10; i <= 10; i++) {
      const t = i / 10;
      const x = Math.round(c + 5 * bend - t * t * 7 * bend), y = c + Math.round(i * (drawn ? 0.86 : 1));
      if (px !== null) g.line(px, py, x, y, w[i < 0 ? 3 : 2], 2);
      px = x;
      py = y;
    }
    g.rect(c + 3, c - 2, 3, 5, LEATHER[1]);
    const tipX = Math.round(c + 5 * bend - 7 * bend), tipY = Math.round(10 * (drawn ? 0.86 : 1));
    g.px(tipX - 1, c - tipY, look.glow ? col(look.glow) : GOLD[2]);
    g.px(tipX - 1, c + tipY, look.glow ? col(look.glow) : GOLD[2]);
    const string = col("#efe8d2");
    if (drawn) {
      g.line(tipX - 1, c - tipY + 1, c - 7, c, string);
      g.line(tipX - 1, c + tipY - 1, c - 7, c, string);
      g.line(c - 7, c, c + 10, c, col("#c79a5a"));
      g.rect(c + 10, c - 1, 2, 3, STEEL[3]);
      g.px(c + 12, c, STEEL[4]);
    } else g.line(tipX - 1, c - tipY + 1, tipX - 1, c + tipY - 1, string);
  },
  axe(g, c) {
    const w = rampFrom("#8a5a38", 5);
    g.rect(c - 4, c - 1, 17, 1, w[3]);
    g.rect(c - 4, c, 17, 1, w[1]);
    g.poly([[c + 8, c - 1], [c + 6, c - 8], [c + 11, c - 9], [c + 15, c - 6], [c + 13, c - 1]], STEEL[2]);
    g.line(c + 6, c - 8, c + 14, c - 8, STEEL[4]);
    g.rect(c + 9, c + 1, 4, 2, STEEL[1]);
  },
  pickaxe(g, c) {
    const w = rampFrom("#8a5a38", 5);
    g.rect(c - 4, c - 1, 17, 1, w[3]);
    g.rect(c - 4, c, 17, 1, w[1]);
    for (let i = -9; i <= 9; i++) {
      const x = c + 13 - Math.round((i * i) / 16);
      g.rect(x, c + i, 2, 1, STEEL[i < 0 ? 3 : 2]);
      g.px(x + 1, c + i, STEEL[4]);
    }
  },
  hoe(g, c) {
    const w = rampFrom("#8a5a38", 5);
    g.rect(c - 4, c - 1, 18, 1, w[3]);
    g.rect(c - 4, c, 18, 1, w[1]);
    g.rect(c + 12, c - 1, 3, 7, STEEL[2]);
    g.rect(c + 14, c - 1, 1, 7, STEEL[4]);
  },
  can(g, c) {
    const m = rampFrom("#c98a4a", 5);
    g.rect(c + 1, c - 1, 8, 8, m[2]);
    g.rect(c + 1, c - 1, 8, 2, m[4]);
    g.rect(c + 1, c + 5, 8, 2, m[0]);
    g.line(c + 9, c + 4, c + 14, c - 1, m[3]);
    g.rect(c + 13, c - 3, 2, 4, m[4]);
    g.line(c, c + 1, c + 3, c - 4, m[1]);
    g.line(c + 3, c - 4, c + 7, c - 2, m[1]);
  },
  rod(g, c) {
    const w = rampFrom("#a9793f", 5);
    g.line(c - 4, c, c + 20, c - 1, w[3]);
    g.line(c - 4, c + 1, c + 10, c, w[1]);
    g.rect(c - 1, c + 1, 3, 3, STEEL[2]);
  },
};

function weaponFrame(id, angle, drawn = false) {
  const look = weaponLook(id);
  const turn = ((Math.round((angle / (Math.PI * 2)) * WEAPON_TURNS) % WEAPON_TURNS) + WEAPON_TURNS) % WEAPON_TURNS;
  return cachedFrame(`held:${id}:${turn}:${drawn}`, () => {
    const base = new PixelGrid(WEAPON_GRID, WEAPON_GRID);
    WEAPON_PAINTERS[look.kind](base, WEAPON_PIVOT, look, drawn);
    const g = base.rotated((turn / WEAPON_TURNS) * Math.PI * 2, WEAPON_PIVOT, WEAPON_PIVOT, WEAPON_GRID);
    return bakeFrame(g.outline(), WEAPON_PIVOT, WEAPON_PIVOT);
  });
}

// Where the hand is (art px from the feet) and how the weapon rests in it.
const REST_GRIP = {
  down: { x: -7, y: -7, lean: -2.15, behind: false },
  up: { x: 7, y: -7, lean: -1.0, behind: true },
  right: { x: 1, y: -7, lean: -0.75, behind: false },
  left: { x: -1, y: -7, lean: -2.4, behind: false },
};

// opts.weaponAngle: aim it there instead (a swing, a thrust, a drawn bow),
// opts.weaponReach px out from the chest.
function heldWeapon(id, dir, opts) {
  const { kind } = weaponLook(id);
  const sink = opts.crouch ? 3 : 0;
  if (opts.weaponAngle !== undefined) {
    const a = opts.weaponAngle, reach = opts.weaponReach ?? 10;
    return { frame: weaponFrame(id, a, opts.drawn), x: (Math.cos(a) * reach) / ART, y: -9 + sink + (Math.sin(a) * reach) / ART, behind: Math.sin(a) < -0.35 };
  }
  const grip = REST_GRIP[dir];
  const swing = opts.pose ? Math.round(opts.pose.step * (dir === "right" || dir === "left" ? 2 : 0)) * (dir === "left" ? 1 : -1) : 0;
  let angle = grip.lean;
  if (kind === "staff") angle = dir === "right" ? -1.4 : dir === "left" ? -1.75 : -Math.PI / 2;
  if (kind === "bow") angle = dir === "left" || dir === "down" ? Math.PI : 0;
  if (kind === "dagger") angle = dir === "right" ? 0.4 : dir === "left" ? Math.PI - 0.4 : dir === "down" ? 2.2 : 0.9;
  const lift = kind === "staff" ? -2 : 0;
  // Long things are held out ahead, clear of the face.
  const ahead = kind === "staff" || kind === "bow" ? (dir === "right" ? 6 : dir === "left" ? -6 : 0) : 0;
  return { frame: weaponFrame(id, angle), x: grip.x + ahead + swing, y: grip.y + sink + lift, behind: grip.behind };
}

function drawHeld(ctx, held, x, y, scale, opts) {
  const image = opts.tint ? tintedFrame(held.frame, opts.tint) : held.frame.cv;
  drawFrame(ctx, held.frame, x + held.x * ART * scale, y + held.y * ART * scale, { scale, image });
}

// The equipped weapon at rest, for callers that drew the body themselves.
function drawWeaponInHand(ctx, player) {
  if (!player.weapon || !getWeaponKind(player)) return;
  const held = heldWeapon(player.weapon, dir8To4(player.dir || "down"), { crouch: player.crouching });
  drawHeld(ctx, held, Math.round(player.pixelX + TILE_SIZE / 2), Math.round(player.pixelY + FEET_DY), 1, {});
}

// --- placed objects --------------------------------------------------------

const OBJECT_WOOD = ramp("#3e271e", "#5e3d29", "#845a38", "#ab7c4c", "#d0a368");

function plankFace(g, x, y, w, h, r = OBJECT_WOOD, vertical = false) {
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = vertical ? i % 4 : j % 4;
      g.px(x + i, y + j, k === 3 ? r[1] : k === 0 ? r[3] : r[2]);
    }
  }
  g.rect(x, y, w, 1, r[4]);
  g.rect(x, y + h - 1, w, 1, r[0]);
}

function stoneFace(g, x, y, w, h, r = STONE_RAMP) {
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const row = Math.floor(j / 4), lx = (i + (row & 1) * 3) % 7;
      g.px(x + i, y + j, j % 4 === 3 || lx === 6 ? r[0] : j % 4 === 0 ? r[4] : pixelHash(Math.floor((i + (row & 1) * 3) / 7), row, 5) < 0.4 ? r[2] : r[3]);
    }
  }
}

// type -> { w, h, ax, ay, frames?, light?, flat?, paint(g, n, obj) }. Frames
// cycle at 120 ms; `flat` objects lie on the ground under everyone's feet.
// The open mouth of a bucket or barrel. level: 0 dry to 3 full.
function paintWaterTop(g, cx, cy, rx, ry, level) {
  g.ellipse(cx, cy, rx, ry, OBJECT_WOOD[4]);
  g.ellipse(cx, cy + 0.4, rx - 1.2, ry - 0.8, col("#20161a"));
  if (!level) return;
  g.ellipse(cx, cy + 1.4 - level * 0.45, rx - 1.4 - (3 - level) * 0.6, ry - 0.9, col("#3f86b8"));
  g.rect(cx - 3, Math.round(cy + 1 - level * 0.45), 4, 1, col("#a8dcf4"));
}

// variant(obj): whatever else changes how the object looks, passed on to paint.
const OBJECT_SPRITES = {
  campfire: {
    w: 26, h: 30, ax: 13, ay: 26, frames: 4, light: { radius: 190, color: "#ffb066", power: 1, dy: -8, flicker: true },
    paint(g, n) {
      g.ellipse(13, 24, 11, 4, col("#2c2430"));
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        g.ball(13 + Math.cos(a) * 9.5, 23.5 + Math.sin(a) * 3.6, 2.4, 2, STONE_RAMP);
      }
      g.line(7, 24, 18, 20, OBJECT_WOOD[1], 2);
      g.line(19, 24, 8, 20, OBJECT_WOOD[2], 2);
      paintFlame(g, 13, 22, 6, 16, n);
    },
  },
  furnace: {
    w: 28, h: 36, ax: 14, ay: 33, frames: 4, light: { radius: 130, color: "#ff9a4a", power: 0.85, dy: -10, flicker: true },
    paint(g, n) {
      stoneFace(g, 4, 10, 20, 23);
      g.rect(3, 8, 22, 3, STONE_RAMP[3]);
      g.rect(3, 8, 22, 1, STONE_RAMP[4]);
      stoneFace(g, 9, 1, 10, 8);
      g.rect(8, 0, 12, 2, STONE_RAMP[4]);
      g.rect(8, 19, 12, 11, INK);
      g.rect(9, 18, 10, 1, INK);
      for (let i = 0; i < 12; i++) g.rect(8 + i, 28 - Math.round(pixelHash(i, n, 3) * 5), 1, 2 + Math.round(pixelHash(i, n, 3) * 5), col(i % 3 ? "#ee7d2c" : "#ffc14d"));
      g.rect(8, 28, 12, 2, col("#c8432a"));
      for (let i = 9; i < 20; i += 3) g.rect(i, 19, 1, 11, STONE_RAMP[0]);
    },
  },
  crafting_table: {
    w: 30, h: 28, ax: 15, ay: 25,
    paint(g) {
      for (const x of [4, 23]) plankFace(g, x, 13, 3, 12, OBJECT_WOOD, true);
      g.rect(7, 19, 16, 2, OBJECT_WOOD[1]);
      plankFace(g, 2, 5, 26, 7);
      g.rect(2, 12, 26, 3, OBJECT_WOOD[1]);
      g.rect(2, 12, 26, 1, OBJECT_WOOD[0]);
      // Hammer, saw and a half-finished thing.
      g.rect(5, 7, 7, 1, OBJECT_WOOD[4]);
      g.rect(11, 5, 3, 4, STEEL[2]);
      g.rect(11, 5, 3, 1, STEEL[4]);
      g.line(17, 9, 24, 6, STEEL[3]);
      g.line(17, 10, 24, 7, STEEL[1]);
      g.rect(23, 5, 3, 3, LEATHER[2]);
    },
  },
  chest: { w: 24, h: 24, ax: 12, ay: 21, paint: (g) => paintChest(g, OBJECT_WOOD, STEEL, false) },
  treasure_chest: { w: 24, h: 24, ax: 12, ay: 21, light: { radius: 60, color: "#ffd98a", power: 0.45, dy: -14 }, paint: (g) => paintChest(g, ramp("#3a1a26", "#5c2734", "#863c40", "#ad5a4c", "#d2855e"), GOLD, false) },
  treasure_chest_open: { w: 24, h: 28, ax: 12, ay: 25, paint: (g) => paintChest(g, ramp("#3a1a26", "#5c2734", "#863c40", "#ad5a4c", "#d2855e"), GOLD, true) },
  bed: {
    w: 24, h: 36, ax: 12, ay: 32,
    paint(g) {
      plankFace(g, 2, 2, 20, 9, OBJECT_WOOD, true);
      g.rect(3, 11, 18, 18, col("#e8e0cc"));
      g.rect(5, 9, 14, 6, col("#f7f2e4"));
      g.rect(5, 14, 14, 1, col("#c9bda4"));
      const q = ramp("#4a2740", "#743a54", "#a04e62", "#c4707a");
      for (let y = 16; y < 30; y++) for (let x = 3; x < 21; x++) g.px(x, y, (x + y) % 6 === 0 || (x - y + 60) % 6 === 0 ? q[1] : x < 6 ? q[3] : q[2]);
      g.rect(3, 16, 18, 2, q[3]);
      plankFace(g, 2, 29, 20, 4);
    },
  },
  table: {
    w: 28, h: 26, ax: 14, ay: 23,
    paint(g) {
      for (const x of [4, 21]) g.rect(x, 13, 3, 10, OBJECT_WOOD[1]);
      plankFace(g, 2, 4, 24, 8);
      g.rect(2, 12, 24, 2, OBJECT_WOOD[1]);
      g.rect(5, 6, 5, 3, col("#e6dcc4"));
      g.rect(6, 7, 3, 1, col("#b0713c"));
      g.rect(16, 3, 2, 5, col("#f4efe0"));
      g.rect(16, 1, 2, 2, col("#ffc14d"));
      g.rect(15, 8, 4, 1, GOLD[1]);
    },
    light: { radius: 80, color: "#ffc98a", power: 0.5, dy: -30, flicker: true },
  },
  chair: {
    w: 18, h: 26, ax: 9, ay: 23,
    paint(g) {
      for (const x of [4, 12]) g.rect(x, 15, 2, 8, OBJECT_WOOD[1]);
      plankFace(g, 3, 3, 12, 10, OBJECT_WOOD, true);
      g.rect(3, 13, 12, 4, OBJECT_WOOD[3]);
      g.rect(3, 13, 12, 1, OBJECT_WOOD[4]);
      g.rect(3, 16, 12, 1, OBJECT_WOOD[0]);
    },
  },
  bookshelf: {
    w: 24, h: 38, ax: 12, ay: 34,
    paint(g) {
      plankFace(g, 1, 1, 22, 34);
      const spines = ["#a8433f", "#3f6fa0", "#4f8a55", "#c49a3e", "#7a5aa0", "#c4b79a"];
      for (const [k, y] of [4, 14, 24].entries()) {
        g.rect(3, y, 18, 8, col("#20161a"));
        for (let x = 3; x < 20;) {
          const w = 2 + Math.floor(pixelHash(x, y, 4) * 2), h = 5 + Math.floor(pixelHash(x, y, 5) * 3);
          const r = rampFrom(spines[Math.floor(pixelHash(x, k, 6) * spines.length)], 5);
          if (pixelHash(x, y, 7) > 0.12) {
            g.rect(x, y + 8 - h, Math.min(w, 21 - x), h, r[2]);
            g.rect(x, y + 8 - h, 1, h, r[3]);
          }
          x += w;
        }
        g.rect(2, y + 8, 20, 2, OBJECT_WOOD[3]);
      }
    },
  },
  cabinet: {
    w: 24, h: 34, ax: 12, ay: 30,
    paint(g) {
      plankFace(g, 1, 2, 22, 28);
      g.rect(0, 1, 24, 3, OBJECT_WOOD[4]);
      for (const x of [3, 13]) {
        plankFace(g, x, 7, 8, 19, OBJECT_WOOD.slice().reverse().map((c) => scaleColor(c, 0.85)).reverse(), true);
        g.rect(x + (x === 3 ? 6 : 1), 16, 1, 3, GOLD[3]);
      }
      g.ball(7, 0, 2.6, 2, ramp("#3f6fa0", "#6f9fc8", "#b8d8ec"));
    },
  },
  weapon_rack: {
    w: 26, h: 34, ax: 13, ay: 30,
    paint(g) {
      plankFace(g, 1, 4, 24, 4);
      plankFace(g, 1, 22, 24, 4);
      for (const x of [2, 21]) g.rect(x, 2, 3, 28, OBJECT_WOOD[2]);
      g.rect(7, 3, 2, 18, STEEL[3]);
      g.rect(7, 3, 1, 18, STEEL[4]);
      g.rect(5, 20, 6, 2, GOLD[2]);
      g.rect(7, 22, 2, 4, LEATHER[1]);
      g.rect(14, 1, 2, 27, OBJECT_WOOD[4]);
      g.ball(15, 2, 2.6, 2.6, ramp("#3f78c0", "#74c2ee", "#c4f2ff"));
      g.rect(19, 8, 2, 12, STEEL[2]);
      g.rect(18, 18, 4, 1, GOLD[2]);
    },
  },
  fireplace: {
    w: 34, h: 42, ax: 17, ay: 38, frames: 4, light: { radius: 210, color: "#ffab5c", power: 1, dy: -14, flicker: true },
    paint(g, n) {
      stoneFace(g, 6, 0, 22, 14);
      stoneFace(g, 1, 14, 32, 24);
      g.rect(0, 12, 34, 4, OBJECT_WOOD[3]);
      g.rect(0, 12, 34, 1, OBJECT_WOOD[4]);
      g.rect(0, 15, 34, 1, OBJECT_WOOD[0]);
      for (let y = 21; y < 37; y++) for (let x = 8; x < 26; x++) if (y > 23 || Math.hypot(x - 16.5, y - 24) < 9) g.px(x, y, col("#1a1016"));
      g.line(11, 35, 23, 33, OBJECT_WOOD[1], 2);
      g.line(23, 35, 11, 33, OBJECT_WOOD[2], 2);
      paintFlame(g, 17, 34, 6, 12, n);
      g.rect(3, 9, 2, 3, col("#e6dcc4"));
      g.ball(28, 10, 2, 2, GOLD);
    },
  },
  inn_counter: {
    w: 20, h: 34, ax: 10, ay: 30, outlined: true, variant: (obj) => obj.part,
    paint(g, n, obj, part) {
      plankFace(g, 0, 14, 20, 17, OBJECT_WOOD, true);
      g.rect(0, 11, 20, 4, OBJECT_WOOD[3]);
      g.rect(0, 11, 20, 1, OBJECT_WOOD[4]);
      g.rect(0, 15, 20, 1, OBJECT_WOOD[0]);
      g.rect(0, 30, 20, 1, INK);
      if (part === "bell") {
        g.rect(0, 11, 1, 20, INK);
        g.ball(10, 8.5, 4, 3.4, GOLD);
        g.rect(5, 10, 10, 1, GOLD[0]);
        g.rect(9, 4, 2, 2, GOLD[3]);
      } else if (part === "ledger") {
        g.rect(3, 8, 14, 5, col("#6e2f2c"));
        g.rect(4, 8, 6, 4, col("#f0e6cc"));
        g.rect(10, 8, 6, 4, col("#e2d4b2"));
        for (const y of [9, 11]) for (const x of [5, 11]) g.rect(x, y, 4, 1, col("#8a7a5c"));
        g.line(15, 8, 18, 3, WHITE);
      } else {
        g.rect(19, 11, 1, 20, INK);
        for (const x of [3, 11]) {
          g.rect(x, 5, 5, 6, col("#c79a56"));
          g.rect(x, 5, 1, 6, col("#e6bd78"));
          g.rect(x + 5, 6, 1, 3, col("#a5763c"));
          g.rect(x, 4, 5, 1, WHITE);
        }
      }
    },
  },
  key_rack: {
    w: 24, h: 40, ax: 12, ay: 30, noShadow: true,
    paint(g) {
      plankFace(g, 1, 1, 22, 14);
      g.rect(1, 14, 22, 1, OBJECT_WOOD[0]);
      for (let i = 0; i < 6; i++) {
        const x = 4 + (i % 3) * 7, y = 3 + Math.floor(i / 3) * 6;
        g.rect(x, y, 2, 1, STEEL[1]);
        if (i === 4) continue;
        g.rect(x, y + 1, 1, 4, GOLD[2]);
        g.rect(x + 1, y + 3, 1, 1, GOLD[1]);
        g.px(x + 1, y + 1, GOLD[3]);
      }
    },
  },
  ale_barrels: {
    w: 26, h: 34, ax: 13, ay: 31,
    paint(g) {
      const cask = (cx, cy) => {
        g.ellipse(cx, cy, 6.2, 6.2, OBJECT_WOOD[0]);
        g.ellipse(cx, cy, 5.2, 5.2, OBJECT_WOOD[3]);
        for (const x of [-3, 0, 3]) g.rect(cx + x, cy - 4, 1, 8, OBJECT_WOOD[2]);
        g.rect(cx - 1, cy + 1, 2, 3, STEEL[2]);
      };
      cask(7, 25);
      cask(19, 25);
      cask(13, 14);
      g.rect(1, 31, 24, 2, OBJECT_WOOD[1]);
    },
  },
  bench: {
    w: 30, h: 20, ax: 15, ay: 17,
    paint(g) {
      for (const x of [4, 24]) g.rect(x, 9, 2, 8, OBJECT_WOOD[1]);
      plankFace(g, 2, 3, 26, 5);
      g.rect(2, 8, 26, 2, OBJECT_WOOD[1]);
      g.rect(6, 13, 18, 1, OBJECT_WOOD[0]);
    },
  },
  lantern_post: {
    w: 18, h: 42, ax: 7, ay: 39, light: { radius: 210, color: "#ffc27a", power: 1, dy: -52, flicker: true },
    paint(g) {
      plankFace(g, 6, 4, 3, 35, OBJECT_WOOD, true);
      g.rect(4, 37, 7, 2, OBJECT_WOOD[1]);
      g.rect(6, 5, 9, 2, OBJECT_WOOD[3]);
      g.line(8, 11, 12, 7, OBJECT_WOOD[1]);
      g.rect(13, 7, 1, 2, STEEL[1]);
      g.rect(11, 9, 5, 1, STEEL[2]);
      g.rect(11, 10, 5, 6, col("#ffcf6a"));
      g.rect(12, 11, 3, 4, col("#fff2c0"));
      for (const x of [11, 15]) g.rect(x, 10, 1, 6, STEEL[1]);
      g.rect(11, 16, 5, 1, STEEL[2]);
    },
  },
  woven_rug: {
    w: 20, h: 20, ax: 10, ay: 19, flat: true,
    paint(g) {
      const r = ramp("#4a2740", "#8f3f52", "#c4606a"), cream = col("#e8d6ae"), gold = GOLD[2];
      g.rect(0, 3, 20, 14, r[1]);
      g.rect(1, 4, 18, 12, cream);
      g.rect(2, 5, 16, 10, r[1]);
      for (let y = 6; y < 14; y++) for (let x = 3; x < 17; x++) if ((Math.abs(x - 9.5) + Math.abs(y - 9.5)) % 4 < 1) g.px(x, y, r[2]);
      for (const x of [6, 10, 13]) g.px(x, 10, gold);
      for (let y = 3; y < 17; y += 2) {
        g.px(0, y, cream);
        g.px(19, y, cream);
      }
      g.rect(0, 16, 20, 1, r[0]);
    },
  },
  potted_plant: {
    w: 20, h: 32, ax: 10, ay: 29,
    paint(g) {
      const clay = ramp("#7a3a2a", "#a8553a", "#cf7a50", "#ec9f70"), leaf = ramp("#1f4a34", "#2f7040", "#4f9a48", "#86c456");
      for (const [x, y] of [[4, 8], [15, 7], [7, 3], [13, 2], [3, 14], [17, 13]]) {
        g.line(10, 19, x, y, leaf[1]);
        g.ball(x, y, 2.8, 2.2, leaf);
      }
      g.ball(10, 9, 3.6, 4, leaf);
      g.rect(9, 6, 2, 2, col("#f4b8c8"));
      g.rect(4, 18, 12, 3, clay[3]);
      for (let y = 21; y < 29; y++) g.rect(5 + ((y - 21) >> 2), y, 10 - 2 * ((y - 21) >> 2), 1, clay[2]);
      g.rect(5, 21, 2, 6, clay[3]);
      g.rect(12, 21, 2, 8, clay[1]);
      g.rect(5, 21, 10, 1, clay[0]);
    },
  },
  wood_fence: {
    w: 28, h: 28, ax: 14, ay: 26, outlined: true,
    variant: (obj) => joinMask(obj.x, obj.y, (x, y) => (placedObjectAt(state, x, y) || {}).type === "wood_fence"),
    paint: (g, n, obj, mask) => g.blit(paintFence(mask), 0, 0),
  },
  empty_flask: {
    w: 12, h: 16, ax: 6, ay: 14, variant: (obj) => waterIn(obj) > 0,
    paint(g, n, obj, full) {
      const glass = ramp("#8fb0b8", "#c4dde2", "#f2fbfc"), water = ramp("#2f6a94", "#4f9dc8", "#a8dcf4");
      g.ball(6, 10, 4.2, 4.2, full ? water : glass);
      g.rect(5, 2, 3, 5, glass[1]);
      g.rect(5, 2, 1, 5, glass[2]);
      g.rect(4, 1, 5, 1, glass[0]);
      g.rect(3, 8, 1, 3, glass[2]);
    },
  },
  wooden_bucket: {
    w: 20, h: 22, ax: 10, ay: 19, variant: (obj) => Math.min(3, Math.ceil((waterIn(obj) / WATER_HOLDERS.wooden_bucket.cap) * 3)),
    paint(g, n, obj, level) {
      g.line(3, 7, 6, 1, STEEL[2]);
      g.line(16, 7, 13, 1, STEEL[2]);
      g.rect(6, 1, 8, 1, STEEL[3]);
      for (let y = 7; y < 19; y++) {
        const inset = (y - 7) >> 2;
        for (let x = 3 + inset; x < 17 - inset; x++) g.px(x, y, OBJECT_WOOD[x < 6 ? 4 : (x + inset) % 4 === 0 ? 1 : x > 13 ? 2 : 3]);
      }
      for (const y of [10, 15]) g.rect(3 + ((y - 7) >> 2), y, 14 - 2 * ((y - 7) >> 2), 1, STEEL[2]);
      paintWaterTop(g, 10, 7, 7, 2.4, level);
    },
  },
  rain_barrel: {
    w: 24, h: 32, ax: 12, ay: 29, variant: (obj) => Math.min(3, Math.ceil((waterIn(obj) / WATER_HOLDERS.rain_barrel.cap) * 3)),
    paint(g, n, obj, level) {
      for (let y = 5; y < 29; y++) {
        const half = 8 + Math.round(Math.sin(((y - 5) / 24) * Math.PI) * 2);
        for (let x = 12 - half; x < 12 + half; x++) g.px(x, y, OBJECT_WOOD[x < 12 - half + 2 ? 4 : (x + 1) % 4 === 0 ? 1 : x > 12 + half - 4 ? 2 : 3]);
        if ([9, 10, 22, 23].includes(y)) g.rect(12 - half, y, half * 2, 1, STEEL[y % 2 ? 3 : 1]);
      }
      paintWaterTop(g, 12, 5, 8, 3, level);
    },
  },
  basic_trap: {
    w: 24, h: 18, ax: 12, ay: 14,
    paint(g, n, obj) {
      g.ellipse(12, 11, 10, 4.5, STEEL[1]);
      g.ellipse(12, 11, 8, 3.2, col("#2c2832"));
      for (let i = 0; i < 6; i++) {
        g.rect(3 + i * 3, 6, 1, 3, STEEL[4]);
        g.rect(4 + i * 3, 13, 1, 2, STEEL[3]);
      }
      if (obj && obj.loaded) {
        g.ball(12, 9, 4.5, 3.6, ramp("#8a6d4c", "#b89470", "#dcbf98"));
        g.rect(9, 3, 1, 4, col("#dcbf98"));
        g.rect(12, 3, 1, 4, col("#b89470"));
      } else g.rect(10, 10, 4, 2, col("#8fd36a"));
    },
  },
  bridge: {
    w: 24, h: 24, ax: 12, ay: 21, flat: true,
    paint(g) {
      for (let y = 2; y < 22; y++) for (let x = 2; x < 22; x++) {
        const k = (x - 2) % 5;
        g.px(x, y, k === 4 ? OBJECT_WOOD[0] : k === 0 ? OBJECT_WOOD[4] : noise2(x, y / 4) > 0.65 ? OBJECT_WOOD[2] : OBJECT_WOOD[3]);
      }
      for (const y of [4, 18]) g.rect(2, y, 20, 2, OBJECT_WOOD[1]);
    },
  },
  quest_board: {
    w: 32, h: 40, ax: 16, ay: 37,
    paint(g) {
      for (const x of [4, 25]) plankFace(g, x, 6, 3, 31, OBJECT_WOOD, true);
      plankFace(g, 3, 9, 26, 18);
      for (let y = 0; y < 7; y++) for (let x = 5 - y; x < 27 + y; x++) g.px(x, y + 1, ROOF_RAMPS[0][y % 3 === 2 ? 0 : (x + (y / 3 | 0) * 3) % 5 === 0 ? 1 : y % 3 === 0 ? 3 : 2]);
      const paper = col("#efe3c2"), ink = col("#8a7a62"), dark = col("#cdbd96");
      for (const [x, y, w, h] of [[6, 12, 7, 8], [15, 11, 6, 6], [22, 13, 5, 8], [14, 19, 7, 6]]) {
        g.rect(x, y, w, h, paper);
        g.rect(x, y + h - 1, w, 1, dark);
        for (let j = 2; j < h - 1; j += 2) g.rect(x + 1, y + j, w - 2 - (j % 4 ? 1 : 0), 1, ink);
        g.px(x + (w >> 1), y, col("#d9483f"));
      }
    },
  },
};

function paintChest(g, wood, metal, open) {
  const y = open ? 11 : 7;
  if (open) {
    plankFace(g, 2, 1, 20, 8, wood);
    g.rect(2, 1, 20, 1, metal[3]);
    g.rect(3, 9, 18, 4, INK);
  } else {
    for (let j = 0; j < 7; j++) for (let i = j < 2 ? 1 : 0; i < (j < 2 ? 19 : 20); i++) g.px(2 + i, 3 + j, wood[j < 2 ? 4 : j < 4 ? 3 : 2]);
    g.rect(2, 9, 20, 1, wood[0]);
  }
  plankFace(g, 2, y + 3, 20, 11, wood);
  for (const x of [2, 11, 20]) g.rect(x - (x === 20 ? 0 : 0), open ? y + 3 : 3, 2, open ? 11 : 18, metal[x === 11 ? 2 : 1]);
  g.rect(2, y + 3, 20, 1, metal[2]);
  if (!open) {
    g.rect(10, 9, 4, 5, metal[3]);
    g.rect(11, 11, 2, 2, INK);
  }
}

function objectFrame(obj) {
  const def = OBJECT_SPRITES[obj.type];
  const n = def.frames ? Math.floor(gameNow() / 120 + obj.x * 1.7) % def.frames : 0;
  const variant = def.variant ? def.variant(obj) : !!obj.loaded;
  return cachedFrame(`obj:${obj.type}:${n}:${variant}`, () => {
    const g = new PixelGrid(def.w, def.h);
    def.paint(g, n, obj, variant);
    return bakeFrame(def.outlined ? g : g.outline(), def.ax, def.ay);
  });
}

function drawPlacedObject(ctx, obj) {
  const cx = obj.x * TILE_SIZE + TILE_SIZE / 2, by = obj.y * TILE_SIZE + FEET_DY;
  const def = OBJECT_SPRITES[obj.type];
  if (!def) {
    drawGroundShadow(ctx, cx, by, 8);
    drawItemIcon(ctx, obj.type, cx, obj.y * TILE_SIZE + TILE_SIZE / 2, TILE_SIZE * 0.85);
    return;
  }
  if (!def.flat && !def.noShadow) drawGroundShadow(ctx, cx, by, Math.round(def.w * 0.42));
  drawFrame(ctx, objectFrame(obj), cx, by);
}
