// ---------------------------------------------------------------------------
// Crafting tab, and the recipe browser it shares with the cooking and
// smelting screen (furnace.js). Recipes flagged requiresTable need a placed
// Crafting Table next to the player.
// ---------------------------------------------------------------------------

function getIngredientCount(state, itemId) {
  return countItem(state, itemId);
}

function getIngredientSets(recipe) {
  return recipe.altIngredients || [recipe.ingredients];
}

function findSatisfiableSet(state, recipe) {
  return getIngredientSets(recipe).find((set) => set.every((ing) => getIngredientCount(state, ing.item) >= ing.qty)) || null;
}

function canCraft(state, recipe) {
  return findSatisfiableSet(state, recipe) !== null && (!recipe.requiresTable || isNearCraftingTable(state));
}

function isNearCraftingTable(state) {
  return state.placedObjects.some(
    (o) => o.type === "crafting_table" && chebyshevDist(state.player.tileX, state.player.tileY, o.x, o.y) <= 1
  );
}

const CRAFT_GROUPS = [
  { id: "all", label: "All" },
  { id: "tools", label: "Tools" },
  { id: "gear", label: "Gear" },
  { id: "home", label: "Home" },
  { id: "alchemy", label: "Alchemy" },
  { id: "ready", label: "Can make" },
];

function getAvailableRecipes(state) {
  const group = CRAFT_GROUPS[state.craftFilterIndex || 0].id;
  return CRAFTING_RECIPES.filter((r) => group === "all" || r.group === group || (group === "ready" && canCraft(state, r)));
}

// Uses up the ingredients and hands over the result. Returns the item made
// (for a forge recipe, a freshly generated one), or null if it couldn't be.
function makeRecipe(state, recipe) {
  const set = findSatisfiableSet(state, recipe);
  if (!set) return null;
  for (const ing of set) removeItem(state, ing.item, ing.qty);
  const made = recipe.forge
    ? createGearItem({ slot: rollOne(recipe.forge), rarity: rollWeighted({ uncommon: 70, rare: 26, epic: 4 }), crafted: true })
    : recipe.result;
  addItem(state, made, recipe.resultQty);
  GameEvents.emit("itemCrafted", state, { item: made, qty: recipe.resultQty });
  return made;
}

function craftRecipe(state, recipe) {
  if (recipe.requiresTable && !isNearCraftingTable(state)) {
    playSound("error");
    return flashMenu(state, "Stand next to a Crafting Table to make that.");
  }
  const made = makeRecipe(state, recipe);
  if (!made) {
    playSound("error");
    return flashMenu(state, "Not enough materials.");
  }
  playSound(rarityOf(made).rank >= 2 && recipe.forge ? "loot_rare" : "craft");
  flashMenu(state, `Crafted ${ITEMS[made].name}.`);
  logEvent(state, state.menuFlashMessage, "loot");
}

// --- recipe browser --------------------------------------------------------
// view: { x, y, w, h, key, rows, buttonLabel, note(recipe), ready(recipe) }

function recipeLayout(key, x, y, rows) {
  return { key, x, y, cols: 6, rows, size: 50, gap: 7 };
}

function recipeEntries(recipes) {
  return recipes.map((r) => ({ item: r.result, qty: r.resultQty }));
}

function updateRecipeBrowser(state, layout, recipes, cursor) {
  const button = clickedItemButton(state);
  const next = updateItemGrid(state, layout, recipeEntries(recipes), cursor);
  const chosen = recipes[button === "make" ? next.cursor : next.act];
  return { cursor: next.cursor, chosen: chosen || null, button };
}

function renderRecipeBrowser(ctx, state, layout, recipes, cursor, view) {
  renderItemGrid(ctx, state, layout, recipeEntries(recipes), cursor, {
    emptyText: "Nothing you can make right now",
    slotOptions: (entry, idx) => ({ dim: !view.ready(recipes[idx]) }),
  });
  const { x, w, bottom } = view;
  const top = layout.y + gridSize(layout).h + 10;
  ctx.fillStyle = "rgba(20,28,20,0.6)";
  ctx.fillRect(x, top, w, bottom - top);
  ctx.strokeStyle = "rgba(199,167,95,0.35)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, top, w, bottom - top);
  const recipe = recipes[Math.min(cursor, recipes.length - 1)];
  if (!recipe) return;

  const pad = 12, innerW = w - pad * 2, left = x + pad;
  const data = ITEMS[recipe.result];
  ctx.fillStyle = rarityOf(recipe.result).color;
  drawItemLabel(ctx, recipe.resultQty > 1 ? `${data.name} x${recipe.resultQty}` : data.name, left, top + 20, innerW, 14, true);
  ctx.fillStyle = "#cfd8cf";
  setFont(ctx, 12);
  let y = drawItemText(ctx, data.desc, left, top + 38, innerW, 15, 3) + 6;

  const sets = getIngredientSets(recipe);
  const colW = innerW / 2;
  sets.forEach((set, si) => {
    if (si > 0) {
      ctx.fillStyle = "#9aa89a";
      drawItemLabel(ctx, "or", left, y + 2, innerW, 11);
      y += 16;
    }
    set.forEach((ing, i) => {
      const have = getIngredientCount(state, ing.item);
      const ix = left + (i % 2) * colW, iy = y + Math.floor(i / 2) * 22;
      drawItemIcon(ctx, ing.item, ix + 9, iy - 3, 16);
      noteItemTip(ing.item, { x: ix, y: iy - 14, w: colW - 6, h: 21 });
      ctx.fillStyle = have >= ing.qty ? "#7cd68a" : "#e88a5a";
      drawItemLabel(ctx, `${ITEMS[ing.item].name} ${have}/${ing.qty}`, ix + 22, iy + 1, colW - 28, 12);
    });
    y += Math.ceil(set.length / 2) * 22;
  });

  const note = view.note(recipe);
  if (note) {
    ctx.fillStyle = note.ok ? "#9aa89a" : "#e88a5a";
    drawItemLabel(ctx, note.text, left, bottom - 15, innerW - 118, 11);
  }
  itemButton(ctx, state, "make", view.buttonLabel(recipe), x + w - pad - 104, bottom - 34, 104, 26, { disabled: !view.ready(recipe) });
}

// --- crafting tab ----------------------------------------------------------

const CRAFT_ROWS = 4;

function updateCraftingTab(state) {
  const layout = recipeLayout("craftCards", 90, 128, CRAFT_ROWS);
  const tab = pickFilterTab(state, "craftFilterTabs", state.craftFilterIndex || 0, CRAFT_GROUPS.length);
  if (tab !== null) {
    state.craftFilterIndex = tab;
    state.craftCursor = 0;
    resetGrid(state, layout);
  }
  const { cursor, chosen } = updateRecipeBrowser(state, layout, getAvailableRecipes(state), state.craftCursor);
  state.craftCursor = cursor;
  if (chosen) craftRecipe(state, chosen);
}

function renderCraftingTab(ctx, state, x, y, w, h) {
  const leftW = Math.round(w * 0.56);
  const rightX = x + leftW + 18;
  const rightW = w - leftW - 18;
  beginItemScreen(state);
  drawFilterTabs(ctx, state, "craftFilterTabs", CRAFT_GROUPS.map((g) => g.label), state.craftFilterIndex || 0, x, y, leftW, 24);

  const nearTable = isNearCraftingTable(state);
  renderRecipeBrowser(ctx, state, recipeLayout("craftCards", x, y + 32, CRAFT_ROWS), getAvailableRecipes(state), state.craftCursor, {
    x, w: leftW, bottom: y + h + 50,
    ready: (r) => canCraft(state, r),
    buttonLabel: (r) => (r.forge ? "Forge" : "Craft"),
    note: (r) => (r.requiresTable && !nearTable ? { ok: false, text: "Needs a Crafting Table" } : null),
  });
  renderPlayerPanel(ctx, state, rightX, y, rightW, h);
}

registerMenuTab({
  id: "crafting",
  label: "Crafting",
  order: 30,
  hotkey: "KeyC",
  hint: "Click a recipe twice to craft it   [ ] category",
  update: updateCraftingTab,
  render: renderCraftingTab,
});
