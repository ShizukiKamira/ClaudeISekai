// ---------------------------------------------------------------------------
// Weather and clean water: spells of rain over the forest, drinking it, and
// the flasks, buckets and barrels that catch it. Everything runs on clock
// steps, so a night's sleep plays out the rain that fell during it.
// ---------------------------------------------------------------------------

const DRY_STEPS = [160, 330];
const RAIN_STEPS = [70, 130];
const FIRST_RAIN_STEPS = 170; // a new game sees its first shower after about two and a half minutes
const STORM_CHANCE = 0.3;
const STORM_FILL = 1.5; // how much faster a storm fills things

const RAIN_DRINK = 35; // thirst from one mouthful of rain
const HELD_DRINK = 50; // and from one drink out of a bucket, barrel or flask
const LAKE_SICK_CHANCE = 0.2;

// cap: drinks it holds. steps: of rain to catch one.
const WATER_HOLDERS = {
  empty_flask: { name: "flask", cap: 1, steps: 14 },
  wooden_bucket: { name: "bucket", cap: 4, steps: 14 },
  rain_barrel: { name: "barrel", cap: 12, steps: 8 },
};

const between = ([min, max]) => min + Math.floor(Math.random() * (max - min + 1));

function weatherOf(state) {
  if (!state.weather) state.weather = { kind: "clear", until: state.turnCount + FIRST_RAIN_STEPS, step: state.turnCount };
  return state.weather;
}

function isRaining(state) {
  return weatherOf(state).kind !== "clear";
}

function isRainedOn(state) {
  return state.location === "overworld" && isRaining(state);
}

function setWeather(state, kind, steps) {
  const w = weatherOf(state);
  w.kind = kind;
  w.until = w.step + steps;
}

registerSaveSection("weather", {
  save: (state) => state.weather || null,
  load: (state, data) => { state.weather = data && Number.isFinite(data.until) && Number.isFinite(data.step) ? data : null; },
});

registerUpdater((state) => {
  const w = weatherOf(state);
  const wasRaining = isRaining(state);
  while (w.step < state.turnCount) {
    w.step += 1;
    if (w.step >= w.until) {
      if (w.kind !== "clear") setWeather(state, "clear", between(DRY_STEPS));
      else setWeather(state, Math.random() < STORM_CHANCE ? "storm" : "rain", between(RAIN_STEPS));
    }
    GameEvents.emit("clockStep", state, { step: w.step });
  }
  if (isRaining(state) === wasRaining) return;
  if (wasRaining) logEvent(state, "The rain has stopped.", "info");
  else {
    logEvent(state, w.kind === "storm" ? "A storm rolls in over the wood." : "It starts to rain.", "info");
    if (!state.flags.sawRain && isRainedOn(state)) {
      state.flags.sawRain = true;
      flashWorld(state, "Rain! Press Enter in the open to drink it, or put out a flask or bucket.", 4200);
    }
  }
});

// --- catching rain ----------------------------------------------------------

GameEvents.on("clockStep", (state) => {
  if (!isRaining(state)) return;
  const speed = weatherOf(state).kind === "storm" ? STORM_FILL : 1;
  for (const obj of overworldBundle(state).placedObjects) {
    const holder = WATER_HOLDERS[obj.type];
    if (holder) obj.water = Math.min(holder.cap, (obj.water || 0) + speed / holder.steps);
  }
});

// Whole drinks. The sum of many small steps can stop a hair short of one.
function waterIn(obj) {
  return Math.floor((obj.water || 0) + 1e-6);
}

function isThirsty(player) {
  return player.thirst < THIRST_MAX * 0.9;
}

function quenchThirst(state, amount, text) {
  const p = state.player, before = p.thirst;
  p.thirst = Math.min(THIRST_MAX, before + amount);
  playSound("drink");
  const gained = `+${Math.ceil(p.thirst - before)} thirst`;
  flashWorld(state, `${text} ${gained}`);
  logEvent(state, `${text} ${gained}`, "heal");
}

function fillFlask(state, itemId, text) {
  removeItem(state, "empty_flask", 1);
  addItem(state, itemId, 1);
  playSound("drink");
  flashWorld(state, text);
  logEvent(state, text, "loot");
}

// Enter in the open while it rains.
function handleRain(state) {
  if (isThirsty(state.player)) quenchThirst(state, RAIN_DRINK, "You drink the rain.");
  else if (hasItem(state, "empty_flask")) fillFlask(state, "fresh_water", "You catch a flask of clean rainwater.");
  else if (canFillCan(state)) fillWateringCan(state);
  else flashWorld(state, "You stand in the rain. You are not thirsty.");
}

function handleWell(state) {
  if (isThirsty(state.player)) quenchThirst(state, THIRST_MAX, "You drink from the well.");
  else if (hasItem(state, "empty_flask")) fillFlask(state, "fresh_water", "You fill a flask at the well.");
  else if (canFillCan(state)) fillWateringCan(state);
  else flashWorld(state, "The well water is cold and clean. You are not thirsty.");
}

function drinkFromHolder(state, obj) {
  obj.water -= 1;
  quenchThirst(state, HELD_DRINK, `You drink from the ${WATER_HOLDERS[obj.type].name}.`);
}

function fillFlaskFromHolder(state, obj) {
  obj.water -= 1;
  fillFlask(state, "fresh_water", `You fill a flask from the ${WATER_HOLDERS[obj.type].name}.`);
}

function fillCanFromHolder(state, obj) {
  obj.water -= 1;
  fillWateringCan(state);
}

function takeFlask(state, obj) {
  const full = waterIn(obj) >= 1;
  state.placedObjects = state.placedObjects.filter((o) => o !== obj);
  addItem(state, full ? "fresh_water" : "empty_flask", 1);
  flashWorld(state, full ? "You pick up a flask of clean rainwater." : "You pick up the flask. It is still empty.");
}

function handleWaterHolder(state, obj) {
  const { name, cap } = WATER_HOLDERS[obj.type], water = waterIn(obj);
  if (obj.type === "empty_flask" && water >= 1) takeFlask(state, obj);
  else if (water < 1) flashWorld(state, state.location === "overworld" ? `The ${name} is empty. Rain will fill it.` : `No rain reaches the ${name} in here. Put it outside.`, 1800);
  else if (isThirsty(state.player)) drinkFromHolder(state, obj);
  else if (hasItem(state, "empty_flask")) fillFlaskFromHolder(state, obj);
  else if (canFillCan(state)) fillCanFromHolder(state, obj);
  else flashWorld(state, `The ${name} holds ${water} of ${cap} drinks.`);
}

function waterHolderMenu(state, obj) {
  const dry = waterIn(obj) < 1;
  if (obj.type === "empty_flask") return [{ label: "Pick up", onSelect: () => takeFlask(state, obj) }];
  return [
    { label: "Drink", disabled: dry || state.player.thirst >= THIRST_MAX, onSelect: () => drinkFromHolder(state, obj) },
    { label: "Fill a flask", disabled: dry || !hasItem(state, "empty_flask"), onSelect: () => fillFlaskFromHolder(state, obj) },
    { label: "Fill watering can", disabled: dry || !canFillCan(state), onSelect: () => fillCanFromHolder(state, obj) },
    { label: "Pack up", onSelect: () => openStorePrompt(state, obj) },
  ];
}

for (const type of Object.keys(WATER_HOLDERS)) {
  OBJECT_INTERACTIONS[type] = handleWaterHolder;
  OBJECT_MENUS[type] = waterHolderMenu;
}

registerWorldLayer("above", (ctx, state) => {
  if (state.mode !== "OVERWORLD" || Dialogue.active) return;
  const p = state.player;
  for (let y = p.tileY - 1; y <= p.tileY + 1; y++) {
    for (let x = p.tileX - 1; x <= p.tileX + 1; x++) if ((state.map[y] || [])[x] === TILE.WELL) drawInteractPrompt(ctx, x, y, "Enter: drink or fill");
  }
});

// --- how rain looks and sounds ---------------------------------------------

const RAIN_LIGHT = [172, 186, 212];
const RAIN_DROPS = 150;
const RAIN_SPLASHES = 34;
const THUNDER_EVERY_MS = [9000, 20000];
const LIGHTNING_MS = 700;

// amount eases between 0 and 1, so rain sets in and dies down.
const RainView = { amount: 0, location: null, state: null, strikeAt: -1e9, nextStrikeAt: 0 };

function rainAmount(state) {
  const target = isRainedOn(state) ? 1 : 0;
  if (RainView.state !== state || RainView.location !== state.location) {
    Object.assign(RainView, { state, location: state.location, amount: target });
  }
  RainView.amount += uiClamp(target - RainView.amount, -frameDt / 2.5, frameDt / 2.5);
  return RainView.amount;
}

function weatherTint(rgb) {
  return RainView.amount > 0 ? rgb.map((v, i) => (v * (255 + (RAIN_LIGHT[i] - 255) * RainView.amount)) / 255) : rgb;
}

registerWorldLayer("ground", (ctx, state) => {
  const amount = rainAmount(state);
  if (amount <= 0) return;
  const now = gameNow();
  ctx.fillStyle = "#cfe4f6";
  for (let i = 0; i < Math.round(RAIN_SPLASHES * amount); i++) {
    const turn = now / 420 + pixelHash(i, 5, 71), n = Math.floor(turn), t = turn - n;
    const x = Math.round((Camera.x + pixelHash(i, n, 72) * canvas.width) / ART) * ART;
    const y = Math.round((Camera.y + pixelHash(i, n, 73) * canvas.height) / ART) * ART;
    ctx.globalAlpha = 0.5 * (1 - t);
    if (t < 0.4) ctx.fillRect(x, y - 2, 2, 2);
    else {
      ctx.fillRect(x - 4, y, 2, 2);
      ctx.fillRect(x + 4, y, 2, 2);
      ctx.fillRect(x - 2, y + 2, 6, 2);
    }
  }
  ctx.globalAlpha = 1;
});

function drawRain(ctx, state) {
  const { amount } = RainView;
  if (amount <= 0) return;
  const storm = weatherOf(state).kind === "storm";
  ctx.fillStyle = "#c4dcf2";
  eachMote(Math.round(RAIN_DROPS * amount * (storm ? 1.5 : 1)), storm ? -190 : -90, 720, 0, 43, (x, y, i) => {
    ctx.globalAlpha = 0.22 + pixelHash(i, 43, 6) * 0.3;
    ctx.fillRect(x + 2, y, 2, 8);
    ctx.fillRect(x, y + 8, 2, 8);
  });
  ctx.globalAlpha = 1;
}

// One slow swell of light, never a flicker.
function drawLightning(ctx) {
  const t = (performance.now() - RainView.strikeAt) / LIGHTNING_MS;
  if (t < 0 || t >= 1) return;
  ctx.save();
  ctx.globalAlpha = 0.16 * Math.sin(Math.PI * t) ** 2;
  ctx.fillStyle = "#dfe8ff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

registerUpdater((state) => {
  if (weatherOf(state).kind !== "storm" || state.location !== "overworld") {
    RainView.nextStrikeAt = 0;
    return;
  }
  const now = performance.now();
  if (!RainView.nextStrikeAt) RainView.nextStrikeAt = now + between(THUNDER_EVERY_MS);
  if (now < RainView.nextStrikeAt) return;
  RainView.strikeAt = now;
  RainView.nextStrikeAt = now + between(THUNDER_EVERY_MS);
  playSound("thunder");
});

// --- the rain button ---------------------------------------------------------

registerHudWidget((ctx, state) => {
  if (Dialogue.active || state.placingItem || !isRainedOn(state)) return;
  const p = state.player;
  const does = isThirsty(p) ? "drink" : hasItem(state, "empty_flask") ? "fill a flask" : canFillCan(state) ? "fill the can" : null;
  const text = does ? `Raining - ${does}` : "Raining";
  ctx.save();
  ctx.font = `bold 12px ${UI_FONT}`;
  const w = Math.ceil(ctx.measureText(text).width) + 34, h = 24;
  const box = { x: Math.round((canvas.width - w) / 2), y: canvas.height - 104 - h, w, h };
  const hover = does && pointInRect(Input.mousePos.x, Input.mousePos.y, box);
  drawUiPanel(ctx, box.x, box.y, w, h, { corner: 0, fill: hover ? "rgba(40,66,84,0.95)" : HUD_PANEL });
  drawPixelSprite(ctx, UI_SPRITES.drop, { c: "#4f9dc8", l: "#d8f0fa", d: "#2f6a94" }, box.x + 6, box.y + 4, 2);
  ctx.textAlign = "left";
  drawHudText(ctx, text, box.x + 26, box.y + 16, does ? "#d8f0fa" : "#9ab0bc");
  ctx.restore();
  if (does) state.uiHitboxes.hudButtons.push({ ...box, run: handleRain });
});
