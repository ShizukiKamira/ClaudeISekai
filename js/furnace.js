// ---------------------------------------------------------------------------
// Fires: a furnace smelts, boils and cooks, burning sticks or logs; a campfire
// or a hearth indoors cooks for free. A short press opens the screen, a long
// one (with a Pickaxe) breaks a furnace back down into the inventory.
// ---------------------------------------------------------------------------

// Rain and well water cook as well as boiled lake water does.
function withCleanWater(ingredients) {
  return ["fresh_water", "purified_water"].map((item) => [...ingredients, { item, qty: 1 }]);
}

// Recipes marked cook also work at a campfire. verb is the past tense shown
// when one is made.
const STATION_RECIPES = [
  { id: "iron_ingot", name: "Iron Ingot", result: "iron_ingot", resultQty: 1, altIngredients: [[{ item: "iron_ore", qty: 1 }], [{ item: "rusted_scrap", qty: 1 }]], verb: "Smelted" },
  { id: "copper_ingot", name: "Copper Ingot", result: "copper_ingot", resultQty: 1, ingredients: [{ item: "copper_ore", qty: 1 }], verb: "Smelted" },
  { id: "empty_flask_fired", name: "Empty Flask", result: "empty_flask", resultQty: 1, ingredients: [{ item: "sand", qty: 3 }], verb: "Fired" },
  { id: "purified_water", name: "Purified Water", result: "purified_water", resultQty: 1, cook: true, ingredients: [{ item: "dirty_water", qty: 1 }], verb: "Boiled" },
  { id: "roast_rabbit", name: "Roast Rabbit", result: "roast_rabbit", resultQty: 1, cook: true, ingredients: [{ item: "rabbit_meat", qty: 1 }], verb: "Roasted" },
  { id: "roast_venison", name: "Roast Venison", result: "roast_venison", resultQty: 1, cook: true, ingredients: [{ item: "venison", qty: 1 }], verb: "Roasted" },
  { id: "roast_game", name: "Roast Game", result: "roast_game", resultQty: 1, cook: true, ingredients: [{ item: "game_meat", qty: 1 }], verb: "Roasted" },
  {
    id: "grilled_fish", name: "Grilled Fish", result: "grilled_fish", resultQty: 1, cook: true, verb: "Grilled",
    altIngredients: [[{ item: "fish_small", qty: 2 }], [{ item: "fish_medium", qty: 1 }]],
  },
  {
    id: "fish_stew", name: "Fish Stew", result: "fish_stew", resultQty: 1, cook: true, verb: "Cooked",
    ingredients: [{ item: "fish_large", qty: 1 }, { item: "healing_herb", qty: 1 }, { item: "berry", qty: 2 }],
  },
  {
    id: "berry_tea", name: "Berry Tea", result: "berry_tea", resultQty: 1, cook: true, verb: "Brewed",
    altIngredients: withCleanWater([{ item: "berry", qty: 2 }, { item: "moonleaf", qty: 1 }]),
  },
  { id: "bread", name: "Bread", result: "bread", resultQty: 1, cook: true, ingredients: [{ item: "wheat", qty: 3 }], verb: "Baked" },
  { id: "baked_potato", name: "Baked Potato", result: "baked_potato", resultQty: 1, cook: true, ingredients: [{ item: "potato", qty: 1 }], verb: "Baked" },
  {
    id: "vegetable_stew", name: "Vegetable Stew", result: "vegetable_stew", resultQty: 1, cook: true, verb: "Cooked",
    altIngredients: withCleanWater([{ item: "carrot", qty: 2 }, { item: "potato", qty: 1 }]),
  },
  {
    id: "pumpkin_soup", name: "Pumpkin Soup", result: "pumpkin_soup", resultQty: 1, cook: true, verb: "Cooked",
    altIngredients: withCleanWater([{ item: "pumpkin", qty: 1 }]),
  },
  {
    id: "hunters_feast", name: "Hunter's Feast", result: "hunters_feast", resultQty: 1, cook: true, verb: "Cooked",
    altIngredients: [
      [{ item: "fish_extra_large", qty: 1 }, { item: "rabbit_meat", qty: 1 }, { item: "berry", qty: 3 }],
      [{ item: "fish_extra_large", qty: 1 }, { item: "venison", qty: 1 }, { item: "berry", qty: 3 }],
    ],
  },
];

// Burned in this order, so sticks go before the logs that build things.
const FURNACE_FUEL_ITEMS = ["stick", "log"];
const STATION_TITLES = { furnace: "Furnace", campfire: "Campfire", fireplace: "Hearth" };
const STATION_ROWS = 4;

function stationRecipes(state) {
  return state.stationType === "furnace" ? STATION_RECIPES : STATION_RECIPES.filter((r) => r.cook);
}

function findFuel(state) {
  return FURNACE_FUEL_ITEMS.find((id) => getIngredientCount(state, id) > 0) || null;
}

function canUseStation(state, recipe) {
  return findSatisfiableSet(state, recipe) !== null && (state.stationType !== "furnace" || !!findFuel(state));
}

function runStationRecipe(state, recipe) {
  if (!canUseStation(state, recipe)) {
    playSound("error");
    return flashMenu(state, findSatisfiableSet(state, recipe) ? "You need a Stick or a Log to burn." : "Not enough ingredients.");
  }
  const fuel = state.stationType === "furnace" ? findFuel(state) : null;
  if (fuel) removeItem(state, fuel, 1);
  makeRecipe(state, recipe);
  playSound("craft");
  flashMenu(state, `${recipe.verb} ${ITEMS[recipe.result].name}${fuel ? ` (burned a ${ITEMS[fuel].name})` : ""}.`, 1600);
  logEvent(state, state.menuFlashMessage, "loot");
}

function openStation(state, type, obj) {
  state.mode = "FURNACE";
  state.stationType = type;
  state.furnaceCursor = 0;
  state.gridArmed = null;
  state.furnaceTarget = obj ? { x: obj.x, y: obj.y } : null;
  playSound("open");
}

function openFurnace(state, furnaceObj) {
  openStation(state, "furnace", furnaceObj);
}

OBJECT_INTERACTIONS.fireplace = (state, obj) => openStation(state, "fireplace", obj);

function updateFurnaceUI(state) {
  if (Input.cancelPressed() || Input.menuPressed()) {
    state.mode = "OVERWORLD";
    return;
  }
  const layout = recipeLayout("furnaceCards", 90, 104, STATION_ROWS);
  const { cursor, chosen, button } = updateRecipeBrowser(state, layout, stationRecipes(state), state.furnaceCursor);
  state.furnaceCursor = cursor;
  if (state.stationType === "campfire" && isNightTime(state.turnCount) && (button === "rest" || Input.wasPressed("KeyR"))) {
    restAtCampfire(state);
    return;
  }
  if (chosen) runStationRecipe(state, chosen);
}

function renderFurnaceUI(ctx, state, canvasW, canvasH) {
  beginItemScreen(state);
  drawItemPanel(ctx, state, STATION_TITLES[state.stationType]);
  const x = 90, w = 620, leftW = 347;
  const rightX = x + leftW + 18;
  const burnsFuel = state.stationType === "furnace";
  const fuel = burnsFuel ? findFuel(state) : null;
  renderRecipeBrowser(ctx, state, recipeLayout("furnaceCards", x, 104, STATION_ROWS), stationRecipes(state), state.furnaceCursor, {
    x, w: leftW, bottom: 526,
    ready: (r) => canUseStation(state, r),
    buttonLabel: (r) => (r.cook ? "Cook" : r.verb === "Fired" ? "Fire" : "Smelt"),
    note: () => {
      if (!burnsFuel) return null;
      return fuel ? { ok: true, text: `Burns 1 ${ITEMS[fuel].name} (have ${getIngredientCount(state, fuel)})` } : { ok: false, text: "Needs a Stick or a Log to burn" };
    },
  });

  if (state.stationType === "campfire") {
    const night = isNightTime(state.turnCount);
    itemButton(ctx, state, "rest", night ? "Rest until morning (R)" : "Too early to sleep", x + leftW - 170, 58, 170, 26, { disabled: !night });
  }
  renderPlayerPanel(ctx, state, rightX, 96, w - leftW - 18, 380);
  drawItemHint(ctx, "Click twice, or press Enter, to make one   Arrows select   Esc leave");
  if (performance.now() < state.menuFlashUntil) drawItemToast(ctx, state.menuFlashMessage);
  drawItemTooltip(ctx, state);
}

function pickUpFurnace(state, furnaceObj) {
  if (!canStoreObject(furnaceObj)) return;
  if (!hasItem(state, "pickaxe")) {
    flashWorld(state, "You need a Pickaxe to break this down.");
    return;
  }
  state.placedObjects = state.placedObjects.filter((o) => o !== furnaceObj);
  gainItems(state, [{ item: "furnace", qty: 1 }]);
  logEvent(state, "Picked up the Furnace.", "info");
}

// Only a press that starts here counts: one still held from dismissing a
// textbox, or from placing the furnace, belongs to whatever came before.
function updateFurnaceHold(state, furnaceObj) {
  const fh = state.furnaceHold;
  if (Input.confirmPressed()) {
    fh.active = true;
    fh.longFired = false;
  }
  if (!fh.active) return;
  if (Input.lostFocus) {
    fh.active = false;
  } else if (!Input.confirmDown()) {
    fh.active = false;
    if (!fh.longFired) openFurnace(state, furnaceObj);
    fh.longFired = false;
  } else if (Input.confirmHeldMs() >= FURNACE_LONG_PRESS_MS && !fh.longFired) {
    fh.longFired = true;
    pickUpFurnace(state, furnaceObj);
  }
}

registerMode("FURNACE", { update: updateFurnaceUI, render: renderFurnaceUI });
