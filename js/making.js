// ---------------------------------------------------------------------------
// Making things for a quest: when an objective takes a tool the player doesn't
// have (or is to craft something), works out the next step toward it - what is
// still missing and where to find it, or that it can be crafted now.
// ---------------------------------------------------------------------------

// Materials that only come out of the ground, or a tree, with a tool in hand.
const MATERIAL_SOURCES = {
  log: { what: "tree", tool: "axe" },
  stone: { what: "rock", tool: "pickaxe" },
  iron_ore: { what: "rock", tool: "pickaxe" },
  copper_ore: { what: "rock", tool: "pickaxe" },
};

function withArticle(name) {
  return `${/^[AEIOU]/.test(name) ? "an" : "a"} ${name}`;
}

// The tool or item an objective can't go on without, or null.
function objectiveMaking(state, o) {
  if (o.kind === "craft") return CRAFTING_RECIPES.some((r) => r.result === o.item) ? o.item : null;
  const tool = o.kind === "gather" ? GATHER_TILES[o.what].tool
    : o.kind === "fish" ? GATHER_TILES.fish.tool
    : o.kind === "collect" && MATERIAL_SOURCES[o.item] ? MATERIAL_SOURCES[o.item].tool : null;
  return tool && !hasItem(state, tool) ? tool : null;
}

// The recipe's own set of ingredients that is closest to complete.
function nearestIngredientSet(state, recipe) {
  const missing = (set) => set.reduce((n, ing) => n + Math.max(0, ing.qty - countItem(state, ing.item)), 0);
  return getIngredientSets(recipe).reduce((best, set) => (missing(set) < missing(best) ? set : best));
}

// { item, recipe, short: [{ item, qty }], ready?, place?, goals } for the next
// thing to do toward having `itemId`; a material that takes a tool of its own
// comes back as the step for that tool.
function nextMakingStep(state, itemId, above = []) {
  const recipe = CRAFTING_RECIPES.find((r) => r.result === itemId);
  if (!recipe) return null;
  const short = nearestIngredientSet(state, recipe).filter((ing) => countItem(state, ing.item) < ing.qty);
  const step = { item: itemId, recipe, short, goals: [] };
  if (short.length) {
    for (const { item } of short) {
      const { tool } = MATERIAL_SOURCES[item] || {};
      if (tool && !hasItem(state, tool) && !above.includes(tool)) return nextMakingStep(state, tool, [...above, itemId]);
    }
    step.goals = short.flatMap((ing) => materialGoals(state, ing.item));
    return step;
  }
  if (!recipe.requiresTable || isNearCraftingTable(state)) return { ...step, ready: true };
  const table = questCraftGoals(state);
  if (table.length) return { ...step, table: true, goals: table };
  if (hasItem(state, "crafting_table")) return { ...step, place: true };
  return nextMakingStep(state, "crafting_table", [...above, itemId]);
}

function materialGoals(state, item) {
  const source = MATERIAL_SOURCES[item];
  if (source) return questTileGoals(state, { ...GATHER_TILES[source.what], label: GATHER_TILES[source.what].label });
  // Sticks and flint turn up under any bush.
  if (["stick", "flint"].includes(item)) {
    const lying = questPickupGoals(state, item).filter((g) => g.loc === state.location);
    return lying.length ? lying : questTileGoals(state, { tiles: new Set([TILE.BUSH]), label: `a bush to search for ${ITEMS[item].name}` });
  }
  return questCollectGoals(state, item);
}

function questMakingStep(state, quest) {
  const found = findActiveQuest(state, quest.id);
  if (!found || isQuestReady(state, quest, found.rec)) return null;
  for (let i = 0; i < quest.objectives.length; i++) {
    if (isObjectiveDone(state, quest, found.rec, i)) continue;
    const want = objectiveMaking(state, quest.objectives[i]);
    if (want) return nextMakingStep(state, want);
  }
  return null;
}

function shortText(state, step) {
  return step.short.map((ing) => `${ITEMS[ing.item].name} ${countItem(state, ing.item)}/${ing.qty}`).join(", ");
}

function stepText(state, step) {
  if (step.ready) return "Ready: press C to craft it";
  if (step.place) return "Set down your Crafting Table";
  if (step.table) return "Craft it by a Crafting Table";
  return `Find ${shortText(state, step)}`;
}

// The lines the quest tracker and the quest log add under an objective.
function makingLines(state, o) {
  const want = objectiveMaking(state, o);
  const step = want && nextMakingStep(state, want);
  if (!step) return [];
  return [...(step.item !== o.item ? [`First make ${withArticle(ITEMS[step.item].name)}`] : []), stepText(state, step)];
}

// Opens the crafting screen with one recipe picked out.
function openRecipe(state, itemId) {
  openMenuTab(state, "crafting");
  state.craftFilterIndex = 0;
  state.craftCursor = Math.max(0, getAvailableRecipes(state).findIndex((r) => r.result === itemId));
}

// Takes the player through a step that has no place to walk to. Returns
// whether there was one.
function takeMakingStep(state, step) {
  if (!step || !(step.ready || step.place)) return false;
  playSound("open");
  if (step.ready) openRecipe(state, step.item);
  else startPlacing(state, "crafting_table");
  return true;
}

function nearestGoal(state, goals) {
  const p = state.player;
  const cost = (g) => hopsBetween(state.location, g.loc) * 1000 + (g.loc === state.location ? dist2D(g.x, g.y, p.tileX, p.tileY) : 0);
  return goals.length ? goals.reduce((best, g) => (cost(g) < cost(best) ? g : best)) : null;
}

// Someone at a tree or a boulder without the tool for it.
function explainMissingTool(state, tool, purpose) {
  const step = nextMakingStep(state, tool);
  const { name } = ITEMS[tool];
  const needs = nearestIngredientSet(state, CRAFTING_RECIPES.find((r) => r.result === tool)).map((ing) => `${ing.qty} ${ITEMS[ing.item].name}`).join(" and ");
  const lines = [`You need ${withArticle(name)} to ${purpose}. One takes ${needs}${step.short.length ? `, and you have ${step.short.map((ing) => `${countItem(state, ing.item)} ${ITEMS[ing.item].name}`).join(" and ")}. Bushes hide both.` : "."}`];
  const choices = [];
  if (step.ready) {
    choices.push({ label: `Craft ${withArticle(name)}`, onSelect: () => { craftRecipe(state, step.recipe); flashWorld(state, `Crafted ${withArticle(name)}.`, 1800); showPickups(state, [{ item: tool, qty: 1 }]); } });
  } else {
    const goal = nearestGoal(state, step.goals);
    if (goal) choices.push({ label: "Show me where to look", onSelect: () => { if (showPathTo(state, goal)) flashWorld(state, `Follow the lights to ${goal.label}.`, 3000); } });
    choices.push({ label: "Open crafting", onSelect: () => openRecipe(state, tool) });
  }
  choices.push({ label: "Not now", cancel: true, onSelect: () => {} });
  Dialogue.show(lines, { choices, instant: true });
}
