// ---------------------------------------------------------------------------
// Farming: turn grass into soil with a Hoe, plant seeds, keep the soil wet and
// harvest. A plot is a placed object of its location, so it is saved with it.
//   { type: "farm_plot", x, y, passable, crop, growth, wet }
// growth and wet count clock steps. A dry crop waits; it never dies.
// ---------------------------------------------------------------------------

const TILLABLE_TILES = new Set([TILE.GRASS, TILE.TALLGRASS, TILE.FLOWER]);
const WET_STEPS = 220; // how long one watering or shower lasts
const CAN_CHARGES = 8;
const SPARE_SEED_CHANCE = 0.3;
const DRY_MARK_RANGE = 4; // tiles from which a thirsty crop shows its water drop

// steps: of wet soil from seed to harvest. weight: how common its seeds are.
const CROPS = {
  carrot: { name: "Carrots", seed: "carrot_seeds", steps: 260, crop: [2, 4], weight: 38 },
  wheat: { name: "Wheat", seed: "wheat_seeds", steps: 300, crop: [3, 5], weight: 32 },
  potato: { name: "Potatoes", seed: "potato_seeds", steps: 340, crop: [2, 4], weight: 22 },
  pumpkin: { name: "Pumpkins", seed: "pumpkin_seeds", steps: 520, crop: [1, 2], weight: 8 },
};
const CROP_OF_SEED = Object.fromEntries(Object.entries(CROPS).map(([id, c]) => [c.seed, id]));

const FORAGE_SEED_CHANCE = { [TILE.BUSH]: 0.35, [TILE.HERB]: 0.15 };

// --- seeds ------------------------------------------------------------------

// `rare` evens the odds, so the big ones drop pumpkins far more often.
function rollSeed(rare = false) {
  return rollWeighted(Object.fromEntries(Object.values(CROPS).map((c) => [c.seed, rare ? 25 : c.weight])));
}

function rollForagedSeed(tile) {
  return Math.random() < (FORAGE_SEED_CHANCE[tile] || 0) ? rollSeed() : null;
}

// Drops for a monster of the earth: { item, qty } or null.
function rollMonsterSeeds(enemy) {
  if (!enemy.seeds || Math.random() >= enemy.seeds) return null;
  const rich = enemy.seeds >= 0.8;
  return { item: rollSeed(rich), qty: rich ? 2 : 1 };
}

GameEvents.on("itemGained", (state, { item }) => {
  if (!CROP_OF_SEED[item] || state.flags.foundSeeds) return;
  state.flags.foundSeeds = true;
  logEvent(state, "Seeds! Till grass with a Hoe to plant.", "info");
});

// The line a seed or the watering can adds to its tooltip.
function farmItemLine(state, itemId) {
  if (itemId === "watering_can") return `Holds water for ${canCharges(state)} of ${CAN_CHARGES} plots`;
  const crop = CROPS[CROP_OF_SEED[itemId]];
  if (!crop) return null;
  const minutes = Math.round((crop.steps * TICKS_PER_CLOCK_STEP * TICK_INTERVAL_MS) / 60000);
  return `Ripe after ${minutes} min in wet soil`;
}

// --- plots ------------------------------------------------------------------

// Placed objects by tile. Kept until the list or its length changes: objects
// are only ever pushed onto it or filtered into a new one.
let objectIndexCache = { list: null, length: 0, byTile: new Map() };

function placedObjectAt(state, x, y) {
  const list = state.placedObjects;
  if (objectIndexCache.list !== list || objectIndexCache.length !== list.length) {
    objectIndexCache = { list, length: list.length, byTile: new Map(list.map((o) => [`${o.x},${o.y}`, o])) };
  }
  return objectIndexCache.byTile.get(`${x},${y}`) || null;
}

function plotAt(state, x, y) {
  const obj = placedObjectAt(state, x, y);
  return obj && obj.type === "farm_plot" ? obj : null;
}

function isRipe(plot) {
  return !!plot.crop && plot.growth >= CROPS[plot.crop].steps;
}

GameEvents.on("clockStep", (state) => {
  const rain = isRaining(state);
  for (const obj of outdoorObjects(state)) {
    if (obj.type !== "farm_plot") continue;
    if (rain) obj.wet = WET_STEPS;
    else if (obj.wet > 0) obj.wet -= 1;
    if (obj.crop && obj.wet > 0 && !isRipe(obj)) obj.growth += 1;
  }
});

// The seeds Enter plants: the kind planted last, or whichever are at hand.
function seedsInHand(state) {
  const p = state.player;
  if (p.lastSeed && hasItem(state, p.lastSeed)) return p.lastSeed;
  return Object.keys(CROP_OF_SEED).find((id) => hasItem(state, id)) || null;
}

function plantSeed(state, plot, seedId) {
  plot.crop = CROP_OF_SEED[seedId];
  plot.growth = 0;
  state.player.lastSeed = seedId;
  removeItem(state, seedId, 1);
  playSound("plant");
  flashWorld(state, `Planted ${CROPS[plot.crop].name}.${plot.wet > 0 ? "" : " They need water to grow."}`);
}

function harvestPlot(state, plot) {
  const { crop } = plot, def = CROPS[crop];
  const qty = between(def.crop), seeds = 1 + (Math.random() < SPARE_SEED_CHANCE ? 1 : 0);
  plot.crop = null;
  plot.growth = 0;
  addItem(state, crop, qty);
  addItem(state, def.seed, seeds);
  spawnForageBurst(state, plot.x, plot.y);
  playSound("forage");
  const text = `Harvested ${ITEMS[crop].name} x${qty} and ${ITEMS[def.seed].name} x${seeds}.`;
  flashWorld(state, text);
  logEvent(state, text, "loot");
  GameEvents.emit("cropHarvested", state, { crop, qty });
}

function canCharges(state) {
  return state.player.canCharges || 0;
}

function canFillCan(state) {
  return hasItem(state, "watering_can") && canCharges(state) < CAN_CHARGES;
}

function fillWateringCan(state) {
  state.player.canCharges = CAN_CHARGES;
  playSound("pour");
  flashWorld(state, `Watering can filled: enough for ${CAN_CHARGES} plots.`);
}

function waterPlot(state, plot) {
  state.player.canCharges = canCharges(state) - 1;
  plot.wet = WET_STEPS;
  playSound("pour");
}

function removePlot(state, plot) {
  state.placedObjects = state.placedObjects.filter((o) => o !== plot);
  playSound("till");
}

// What Enter or a click does to a plot now, or null when it only needs time.
function plotAction(state, plot) {
  if (isRipe(plot)) return { label: "harvest", run: () => harvestPlot(state, plot) };
  if (!plot.crop) {
    const seed = seedsInHand(state);
    return seed && { label: `plant ${CROPS[CROP_OF_SEED[seed]].name}`, run: () => plantSeed(state, plot, seed) };
  }
  if (plot.wet > 0 || !hasItem(state, "watering_can") || !canCharges(state)) return null;
  return { label: "water", run: () => waterPlot(state, plot) };
}

function plotReport(plot) {
  if (!plot.crop) return "Tilled soil";
  const grown = Math.floor((plot.growth / CROPS[plot.crop].steps) * 100);
  return `${CROPS[plot.crop].name} ${grown}%${plot.wet > 0 ? "" : " - needs water"}`;
}

// Idle plots let Enter and clicks through to whatever else is there, and none
// of them gets in the way of a fight.
OBJECT_READY.farm_plot = (state, plot) => !!plotAction(state, plot) && !monsterInReach(state);

OBJECT_INTERACTIONS.farm_plot = (state, plot) => {
  const action = plotAction(state, plot);
  if (action) action.run();
  else if (isRainedOn(state)) return false;
  else flashWorld(state, plot.crop ? `${plotReport(plot)}.` : "Tilled soil. Bushes and monsters of the earth carry seeds for it.", 1800);
  return true;
};

OBJECT_MENUS.farm_plot = (state, plot) => {
  const options = [];
  if (isRipe(plot)) options.push({ label: "Harvest", onSelect: () => harvestPlot(state, plot) });
  if (!plot.crop) {
    for (const id of Object.keys(CROP_OF_SEED).filter((s) => hasItem(state, s))) {
      options.push({ label: `Plant ${ITEMS[id].name} (${countItem(state, id)})`, onSelect: () => plantSeed(state, plot, id) });
    }
  }
  if (hasItem(state, "watering_can") && plot.wet < WET_STEPS) {
    options.push({ label: `Water (${canCharges(state)}/${CAN_CHARGES})`, disabled: !canCharges(state), onSelect: () => waterPlot(state, plot) });
  }
  options.push({ label: plot.crop ? "Dig up the crop" : "Fill in the soil", onSelect: () => removePlot(state, plot) });
  return options;
};

// --- tools used tile by tile --------------------------------------------------

function swingTool(state, tool, x, y) {
  const p = state.player;
  p.facingAngle = Math.atan2(y * TILE_SIZE - p.pixelY, x * TILE_SIZE - p.pixelX);
  p.dir = angleToDir8(p.facingAngle);
  p.toolSwingType = tool;
  p.lastToolSwingAt = gameNow();
}

AIMED_ITEMS.hoe = {
  verb: "Till",
  doing: () => "Tilling the soil",
  refusal(state, x, y) {
    if (!isOutdoors(state)) return "Only open ground outdoors can be tilled.";
    if (ZONES[state.location].safe) return "The town won't thank you for digging up its lawns.";
    if (plotAt(state, x, y)) return "This soil is already tilled.";
    if (!TILLABLE_TILES.has((state.map[y] || [])[x])) return "Only grass can be tilled.";
    return canPlaceAt(state, x, y) ? null : "Something is in the way.";
  },
  use(state, x, y) {
    state.map[y][x] = TILE.GRASS;
    state.placedObjects.push({ type: "farm_plot", x, y, passable: true, crop: null, growth: 0, wet: isRaining(state) ? WET_STEPS : 0 });
    swingTool(state, "hoe", x, y);
    playSound("till");
  },
};

AIMED_ITEMS.watering_can = {
  verb: "Water",
  doing: (state) => `Watering (${canCharges(state)} of ${CAN_CHARGES} left)`,
  refusal(state, x, y) {
    const tile = (state.map[y] || [])[x], obj = placedObjectAt(state, x, y);
    if (tile === TILE.WATER || tile === TILE.WELL) return canFillCan(state) ? null : "The watering can is full.";
    if (obj && WATER_HOLDERS[obj.type]) return waterIn(obj) < 1 ? "There is no water in it." : canFillCan(state) ? null : "The watering can is full.";
    if (!plotAt(state, x, y)) return "Water a tilled plot, or fill the can at water.";
    if (!canCharges(state)) return "The watering can is empty. Fill it at a well, a lake or a barrel.";
    return obj.wet >= WET_STEPS * 0.9 ? "This soil is already wet." : null;
  },
  use(state, x, y) {
    const plot = plotAt(state, x, y), obj = placedObjectAt(state, x, y);
    swingTool(state, "watering_can", x, y);
    if (plot) waterPlot(state, plot);
    else if (obj && WATER_HOLDERS[obj.type]) fillCanFromHolder(state, obj);
    else fillWateringCan(state);
  },
};

for (const seedId of Object.keys(CROP_OF_SEED)) {
  AIMED_ITEMS[seedId] = {
    verb: "Plant",
    doing: (state) => `Planting ${ITEMS[seedId].name} (${countItem(state, seedId)} left)`,
    refusal(state, x, y) {
      const plot = plotAt(state, x, y);
      if (!plot) return "Seeds need tilled soil. Use a Hoe on grass first.";
      return plot.crop ? "Something already grows here." : null;
    },
    use: (state, x, y) => plantSeed(state, plotAt(state, x, y), seedId),
  };
}

// --- drawing ------------------------------------------------------------------

const SOIL_DRY = ramp("#4a2f28", "#6b4433", "#8a5c40", "#a87852");
const SOIL_WET = ramp("#2c1f28", "#432c30", "#5a3c38", "#704e44");
const CROP_STAGES = 5; // seed, sprout, young, tall, ripe
const LEAF = ramp("#1f4a34", "#2f7040", "#4f9a48", "#86c456");
const STRAW = ramp("#7a4f24", "#b07a34", "#dcae4a", "#f4d982");
const CARROT = ramp("#a8461f", "#e0752c", "#f6a34e");
const PUMPKIN = ramp("#8f3a1c", "#c95a22", "#ec8a34", "#fbbd62");
const SPUD = ramp("#7a5232", "#a87a4a", "#cfa56c");

// Soil fills the tile and joins the plots beside it (L 1, R 2, U 4, D 8).
function paintSoil(mask, wet) {
  const g = new PixelGrid(20, 20), r = wet ? SOIL_WET : SOIL_DRY;
  const x0 = mask & 1 ? 0 : 1, x1 = mask & 2 ? 20 : 19, y0 = mask & 4 ? 0 : 1, y1 = mask & 8 ? 20 : 19;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const corner = (x === x0 && !(mask & 1)) || (x === x1 - 1 && !(mask & 2)), cap = (y === y0 && !(mask & 4)) || (y === y1 - 1 && !(mask & 8));
      if (corner && cap) continue;
      const row = y % 5, speck = pixelHash(x, y, 17);
      g.px(x, y, corner || cap || row === 4 ? r[0] : row === 0 ? r[speck > 0.3 ? 3 : 2] : speck > 0.86 ? r[1] : speck < 0.08 ? r[3] : r[row === 3 ? 1 : 2]);
    }
  }
  return g;
}

const CROP_PAINTERS = {
  carrot(g, x, y, stage) {
    const h = [0, 2, 4, 6, 6][stage];
    for (const dx of stage > 1 ? [-2, 0, 2] : [0]) g.line(x, y, x + dx, y - h, LEAF[dx ? 2 : 3]);
    if (stage > 2) for (const dx of [-1, 1]) g.px(x + dx, y - 3, LEAF[1]);
    if (stage === 4) {
      g.rect(x - 1, y - 1, 3, 2, CARROT[1]);
      g.rect(x - 1, y - 1, 1, 1, CARROT[2]);
      g.rect(x, y + 1, 1, 1, CARROT[0]);
    }
  },
  wheat(g, x, y, stage) {
    const h = [0, 3, 6, 10, 12][stage], stalk = stage === 4 ? STRAW : LEAF;
    for (const dx of stage > 1 ? [-2, 0, 2] : [0]) {
      g.rect(x + dx, y - h + Math.abs(dx), 1, h - Math.abs(dx) + 1, stalk[dx < 0 ? 2 : 1]);
      if (stage > 2) g.rect(x + dx, y - h + Math.abs(dx) - 1, stage === 4 ? 2 : 1, 4, stalk[3]);
    }
  },
  potato(g, x, y, stage) {
    const s = [0, 1.4, 2.4, 3.6, 3.8][stage];
    g.ball(x, y - s, s + 0.6, s, LEAF);
    if (stage === 4) {
      g.px(x - 1, y - 6, col("#f2ecff"));
      g.px(x + 2, y - 4, col("#f2ecff"));
      g.ball(x + 2, y + 1, 2, 1.4, SPUD);
    }
  },
};

function paintCrop(crop, stage) {
  const g = new PixelGrid(24, 34); // the tile's top-left corner sits at (2, 12)
  if (stage === 0) {
    for (const [x, y] of [[7, 18], [16, 18], [7, 27], [16, 27]]) g.rect(x, y, 2, 1, col("#e6d3a0"));
    return g;
  }
  if (crop === "pumpkin") {
    const s = [0, 1.6, 3, 5, 7.4][stage];
    g.line(12, 26, 5, 21, LEAF[1]);
    g.line(12, 26, 19, 29, LEAF[1]);
    for (const [x, y] of [[5, 21], [19, 29], [18, 20]].slice(0, stage)) g.ball(x, y, 2.4, 1.8, LEAF);
    if (stage < 3) g.ball(12, 25, s, s * 0.8, LEAF);
    else {
      const skin = stage === 4 ? PUMPKIN : LEAF;
      g.ball(12, 24, s, s * 0.78, skin);
      for (const dx of [-0.45, 0, 0.45]) g.line(Math.round(12 + dx * s), Math.round(24 - s * 0.55), Math.round(12 + dx * s), Math.round(24 + s * 0.55), skin[0]);
      g.rect(12, Math.round(24 - s * 0.78) - 2, 2, 3, LEAF[0]);
    }
    return g.outline();
  }
  for (const [x, y] of [[7, 19], [16, 19], [7, 28], [16, 28]]) CROP_PAINTERS[crop](g, x, y, stage);
  return g.outline();
}

function cropStage(plot) {
  if (isRipe(plot)) return CROP_STAGES - 1;
  return Math.min(CROP_STAGES - 2, Math.floor((plot.growth / CROPS[plot.crop].steps) * (CROP_STAGES - 1)));
}

function joinMask(x, y, joins) {
  return (joins(x - 1, y) ? 1 : 0) | (joins(x + 1, y) ? 2 : 0) | (joins(x, y - 1) ? 4 : 0) | (joins(x, y + 1) ? 8 : 0);
}

OBJECT_DRAWERS.farm_plot = (ctx, state, plot) => {
  const x = plot.x * TILE_SIZE, y = plot.y * TILE_SIZE;
  const mask = joinMask(plot.x, plot.y, (tx, ty) => plotAt(state, tx, ty));
  const soil = cachedFrame(`soil:${mask}:${plot.wet > 0}`, () => bakeFrame(paintSoil(mask, plot.wet > 0), 0, 0));
  stand(-1e9, () => drawFrame(ctx, soil, x, y));
  if (plot.crop) {
    const stage = cropStage(plot);
    const plant = cachedFrame(`crop:${plot.crop}:${stage}`, () => bakeFrame(paintCrop(plot.crop, stage), 2, 12));
    stand(stage === 0 ? -1e9 + 1 : y + FEET_DY - 6, () => drawFrame(ctx, plant, x, y));
  }
  if (plot.crop && plot.wet <= 0 && !isRipe(plot) && chebyshevDist(plot.x, plot.y, state.player.tileX, state.player.tileY) <= DRY_MARK_RANGE) {
    const bob = Math.sin(gameNow() / 420 + plot.x) > 0 ? 0 : 2;
    drawOverhead(ctx, (c) => drawPixelSprite(c, UI_SPRITES.drop, { c: "#4f9dc8", l: "#d8f0fa", d: "#2f6a94" }, x + 12, y - 8 + bob, 2));
  }
  const ahead = facingTile(state.player);
  if (state.mode !== "OVERWORLD" || state.placingItem || ahead.x !== plot.x || ahead.y !== plot.y) return;
  const action = plotAction(state, plot);
  drawInteractPrompt(ctx, plot.x, plot.y, action ? `Enter: ${action.label}` : plotReport(plot));
};

// --- item icons: 10x10 art with an outline ------------------------------------

const FARM_ICON_COLORS = {
  w: "#8a5a38", W: "#b98452", s: "#9fb0c0", S: "#dbe6ee", g: "#4f9a48", G: "#86c456", d: "#2f7040",
  o: "#e0752c", O: "#f6a34e", r: "#a8461f", y: "#dcae4a", Y: "#f4d982", b: "#a87a4a", B: "#cfa56c", k: "#7a5232",
  c: "#c98a4a", C: "#ecba78", x: "#6b4433", t: "#e8dcc0", T: "#c9b48c", u: "#5fa8d8",
};

function farmIcon(id, rows) {
  ITEM_ICONS[id] = (ctx, cx, cy, size) => {
    const frame = cachedFrame(`icon:${id}`, () => {
      const g = new PixelGrid(12, 12);
      g.stamp(1, 1, rows, Object.fromEntries(Object.entries(FARM_ICON_COLORS).map(([k, hex]) => [k, col(hex)])));
      return bakeFrame(g.outline(), 0, 0);
    });
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frame.cv, Math.round(cx - size / 2), Math.round(cy - size / 2), Math.round(size), Math.round(size));
    ctx.restore();
  };
}

const seedBag = (a, b) => ["...tttt...", "..T.tt.T..", "...TTTT...", "..tttttt..", ".tttttttt.", `.ttt${a}${b}ttT.`, `.tt${a}${a}${b}${b}tT.`, `.ttt${a}${b}ttT.`, ".tttttTTT.", "..TTTTTT.."];

farmIcon("carrot_seeds", seedBag("O", "o"));
farmIcon("wheat_seeds", seedBag("Y", "y"));
farmIcon("potato_seeds", seedBag("b", "k"));
farmIcon("pumpkin_seeds", seedBag("o", "r"));
farmIcon("carrot", ["......G.g.", ".....gG.G.", "......GGg.", "....OogG..", "...OOoo...", "..OOoo....", "..Oor.....", ".Oor......", ".or.......", "r........."]);
farmIcon("wheat", ["..Y..Y..Y.", ".YyY.y.Yy.", "..yY.Y.y..", ".Yy.YyY.y.", "..y..y.Yy.", "...y.y.y..", "....yyy...", "...rrrr...", "....yyy...", "...y.y.y.."]);
farmIcon("potato", ["..........", "...BBBB...", ".BBBBBbb..", ".BBkBBBbb.", "BBBBBBbbb.", "BBBBBkBbbk", ".BBBBBbbk.", ".bbBkbbbk.", "..kbbbkk..", ".........."]);
farmIcon("pumpkin", ["....dg....", "....dg....", ".OOooOoor.", "OOoOooOoor", "OoOoOooror", "OoOoOooror", "OoOoOooror", "OoOoOoorrr", ".roororrr.", "..rrrrrr.."]);
farmIcon("bread", ["..........", "...CCCCC..", ".CCcCcCcc.", "CCcCCcCccw", "CcCCcCCccw", "CCCCCCCccw", "cccccccccw", "wcccccccww", ".wwwwwwww.", ".........."]);
farmIcon("baked_potato", ["..........", "....YY....", "..BYYYYb..", ".BBtYYtbb.", "BBtttttbbk", "BBBtttbbbk", "BbBBbbbbkk", ".bbbbbbkk.", "..kkkkkk..", ".........."]);
farmIcon("vegetable_stew", ["..t...t...", "...t...t..", "..t...t...", ".wwwwwwww.", "wOobGgoOBw", "WrrgrrbrrW", "WwwwwwwwwW", ".Wwwwwwww.", "..wwwwww..", "...xxxx..."]);
farmIcon("pumpkin_soup", ["...t...t..", "..t...t...", "...t...t..", ".wwwwwwww.", "wOOOttOOOw", "WoOOOOOooW", "WwwwwwwwwW", ".Wwwwwwww.", "..wwwwww..", "...xxxx..."]);
farmIcon("hoe", [".......SSs", "....SSsssW", "...Ss..Ww.", "...s..Ww..", ".....Ww...", "....Ww....", "...Ww.....", "..Ww......", ".Ww.......", "Ww........"]);
farmIcon("watering_can", ["...cccc...", "..c....c..", "..c....c..", "C.CCCCCc..", "cC.CCcccc.", ".cCCCcccxc", "..CCCcccxc", "...CCcccxc", "...CCcccc.", "...xxxxx.."]);

ITEM_ICONS.fresh_water = (ctx, cx, cy, size) => {
  ctx.save();
  drawFlaskIcon(ctx, cx, cy, size, "#7cc8f0");
  ctx.restore();
};
