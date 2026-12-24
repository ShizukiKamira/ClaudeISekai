// ---------------------------------------------------------------------------
// The rest of the living world: how deer look and are hunted, birds that
// scatter from footsteps, and the raw materials beasts leave behind.
// ---------------------------------------------------------------------------

// animal kind -> fn(ctx, animal), in world space; anything else is a rabbit.
const ANIMAL_DRAWERS = {
  deer(ctx, animal) {
    const flash = gameNow() < animal.hitFlashUntil;
    const step = animal.moving ? Math.floor(gameNow() / 120) % 2 : 0;
    const left = animal.dir.includes("left");
    const x = Math.round(animal.pixelX + TILE_SIZE / 2), y = Math.round(animal.pixelY + TILE_SIZE - 6);
    const box = (color, dx, dy, w, h) => {
      ctx.fillStyle = flash ? "#f2f2ec" : color;
      ctx.fillRect(left ? x - dx - w : x + dx, y + dy, w, h);
    };
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(x - 14, y - 2, 28, 4);
    for (const [dx, off] of [[-12, step], [-7, 1 - step], [4, step], [9, 1 - step]]) box("#7d5433", dx, -11 + off * 2, 3, 11 - off * 2);
    box("#a9764a", -14, -21, 26, 11);
    box("#c0905e", -12, -21, 22, 3);
    box("#ead9b8", -16, -20, 3, 5);
    for (const [dx, dy] of [[-8, -17], [-2, -19], [3, -16]]) box("#e2c79c", dx, dy, 2, 2);
    box("#a9764a", 9, -31, 6, 13);
    box("#b5835a", 9, -36, 12, 7);
    box("#1f1710", 15, -34, 2, 2);
    box("#4a3324", 19, -33, 3, 3);
    box("#d8c8a4", 9, -43, 2, 8);
    box("#d8c8a4", 14, -43, 2, 8);
    box("#d8c8a4", 6, -43, 3, 2);
    box("#d8c8a4", 16, -43, 3, 2);
    if (animal.currentHp < ANIMAL_DEFS.deer.hp) drawBar(ctx, x - 14, animal.pixelY - 14, 28, 4, animal.currentHp / ANIMAL_DEFS.deer.hp, "#4fae5a");
    if (animal.floatText && gameNow() < animal.floatText.until) {
      const age = 1 - (animal.floatText.until - gameNow()) / 700;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - age);
      ctx.fillStyle = "#ffdf7a";
      ctx.font = "bold 12px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(animal.floatText.text, x, animal.pixelY - 18 - age * 12);
      ctx.restore();
    }
  },
};

// The melee swing itself only looks for rabbits; bigger game is struck here,
// on the same swing, unless something else already landed it.
registerUpdater((state) => {
  const p = state.player;
  if (p.lastAttackAt === state.lastHuntSwingAt) return;
  state.lastHuntSwingAt = p.lastAttackAt;
  if (gameNow() - p.lastAttackAt > 120) return;
  const quarry = state.animals.filter((a) => a.kind !== "rabbit" && a.hitFlashUntil <= p.lastAttackAt);
  for (const a of meleeHitTargets(p, quarry, centerOf)) damageAnimal(state, a, Math.max(2, playerAtk(p) + rollVariance()));
});

// --- birds -----------------------------------------------------------------
// Pure scenery, so they live outside the state and are never saved.

const BIRD_FLOCK_GAP_MS = 9000;
const BIRD_COLORS = [["#3a3f52", "#5a6078"], ["#7a4a34", "#b57a52"], ["#d8d4c4", "#f2efe2"]];
let birds = [];
let nextFlockAt = 0;

GameEvents.on("locationEntered", () => { birds = []; });

function spawnFlock(state) {
  const p = state.player;
  const angle = Math.random() * Math.PI * 2;
  const tx = Math.round(p.tileX + Math.cos(angle) * 13), ty = Math.round(p.tileY + Math.sin(angle) * 10);
  if (!isPassable(state, tx, ty)) return;
  const colors = BIRD_COLORS[Math.floor(Math.random() * BIRD_COLORS.length)];
  for (let i = 0; i < 3 + Math.floor(Math.random() * 4); i++) {
    birds.push({ x: (tx + 0.5) * TILE_SIZE + (Math.random() - 0.5) * 70, y: (ty + 0.5) * TILE_SIZE + (Math.random() - 0.5) * 50, vx: 0, vy: 0, z: 0, flying: false, colors, seed: Math.random() * 1000 });
  }
}

function updateBirds(state, dt) {
  if (state.location !== "overworld") return;
  const now = gameNow();
  if (nextFlockAt - now > BIRD_FLOCK_GAP_MS * 2) nextFlockAt = now; // the clock was reset by a new game
  if (now >= nextFlockAt) {
    nextFlockAt = now + BIRD_FLOCK_GAP_MS * (0.6 + Math.random());
    if (birds.length < 12 && !isNightTime(state.turnCount)) spawnFlock(state);
  }
  const [px, py] = centerOf(state.player);
  const scare = state.player.crouching ? 70 : 135;
  const startled = birds.some((b) => !b.flying && Math.hypot(b.x - px, b.y - py) < scare);
  birds = birds.filter((b) => {
    const d = Math.hypot(b.x - px, b.y - py);
    if (startled && !b.flying && d < scare * 2) {
      const a = Math.atan2(b.y - py, b.x - px) + (Math.random() - 0.5) * 1.2;
      b.flying = true;
      b.vx = Math.cos(a) * (150 + Math.random() * 80);
      b.vy = Math.sin(a) * 90 - 40;
    }
    if (b.flying) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z = Math.min(140, b.z + 110 * dt);
    }
    return d < 900;
  });
}

function drawBird(ctx, b) {
  const t = gameNow() + b.seed;
  const x = Math.round(b.x), y = Math.round(b.y - b.z);
  const [dark, light] = b.colors;
  if (b.flying) {
    const up = Math.floor(t / 90) % 2;
    ctx.fillStyle = dark;
    ctx.fillRect(x - 3, y - 2, 6, 4);
    ctx.fillStyle = light;
    ctx.fillRect(x - 9, y - (up ? 7 : 0), 6, 3);
    ctx.fillRect(x + 3, y - (up ? 7 : 0), 6, 3);
    return;
  }
  const peck = Math.floor(t / 260) % 5 === 0 ? 2 : 0;
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fillRect(x - 5, y + 2, 10, 2);
  ctx.fillStyle = dark;
  ctx.fillRect(x - 5, y - 4, 8, 5);
  ctx.fillStyle = light;
  ctx.fillRect(x - 4, y - 2, 5, 2);
  ctx.fillRect(x + 1, y - 7 + peck, 4, 4);
  ctx.fillStyle = "#e0a040";
  ctx.fillRect(x + 5, y - 5 + peck, 2, 2);
}

registerUpdater(updateBirds);
registerWorldLayer("ground", (ctx, state) => {
  if (state.location === "overworld") for (const b of birds) if (!b.flying) drawBird(ctx, b);
});
registerWorldLayer("above", (ctx, state) => {
  if (state.location === "overworld") for (const b of birds) if (b.flying) drawBird(ctx, b);
});

// --- what beasts leave behind ----------------------------------------------

function addMaterial(id, name, desc, value, boxes, extra = {}) {
  if (!ITEMS[id]) ITEMS[id] = { name, desc, type: "material", category: "ingredients", value, ...extra };
  if (ITEM_ICONS[id]) return;
  ITEM_ICONS[id] = (ctx, cx, cy, size) => {
    const u = size / 10;
    for (const [color, x, y, w, h] of boxes) {
      ctx.fillStyle = color;
      ctx.fillRect(cx + (x - 5) * u, cy + (y - 5) * u, w * u, h * u);
    }
  };
}

addMaterial("boar_hide", "Bristle Hide", "Coarse, stubborn leather. It turns a knife better than most shirts.", 14,
  [["#5f3d28", 1, 2, 8, 6], ["#8a5a3c", 2, 1, 6, 8], ["#a87450", 3, 3, 3, 2], ["#3f2718", 6, 6, 2, 1]]);
addMaterial("spider_silk", "Spider Silk", "Wound from a Webweaver's snare. Stronger than it has any right to be.", 12,
  [["#b8b8c8", 2, 2, 6, 6], ["#ececf6", 3, 3, 4, 1], ["#ececf6", 3, 5, 4, 1], ["#8c8ca0", 2, 7, 6, 1], ["#ececf6", 7, 7, 2, 2]]);
addMaterial("wisp_dust", "Wisp Dust", "A pinch of light that never quite settles.", 16,
  [["#5fbfc0", 4, 1, 2, 2], ["#8ee0d8", 2, 4, 2, 2], ["#eafffb", 5, 5, 2, 2], ["#8ee0d8", 7, 3, 1, 1], ["#5fbfc0", 3, 7, 2, 1], ["#eafffb", 7, 7, 1, 1]]);
addMaterial("rotwood_heart", "Rotwood Heart", "A knot of living wood, still beating slowly.", 26,
  [["#4a3521", 2, 2, 6, 6], ["#6d5030", 3, 1, 4, 8], ["#8fbf4a", 4, 4, 2, 2], ["#c8f08a", 4, 4, 1, 1]]);
addMaterial("bone_shard", "Bone Shard", "A splinter of something that kept walking long after it should have stopped.", 11,
  [["#cfc8b0", 2, 6, 3, 2], ["#e8e2cc", 3, 4, 4, 2], ["#cfc8b0", 6, 2, 2, 3], ["#a39c84", 2, 8, 2, 1]]);
addMaterial("venison", "Venison", "A haunch of deer. Restores 55 Hunger.", 20,
  [["#8a3a34", 1, 3, 6, 5], ["#b8564a", 2, 3, 4, 3], ["#e8b0a0", 2, 7, 4, 1], ["#e8dfc9", 7, 5, 2, 2]], { type: "consumable", category: "items", restoreHunger: 55 });
