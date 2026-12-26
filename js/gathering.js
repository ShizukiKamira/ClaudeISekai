// ---------------------------------------------------------------------------
// Resource gathering: chopping trees with an axe, mining boulders with a
// pickaxe, foraging, and sleeping until morning
// ---------------------------------------------------------------------------

function hasItem(state, itemId) {
  return state.player.inventory.some((i) => i.item === itemId);
}

// Chopping a tree or mining a boulder now takes RESOURCE_HITS_REQUIRED
// separate hits (via Enter or a click, from js/main.js) before it gives up
// its loot and clears. Progress is tracked per-tile in state.resourceHits,
// keyed by "x,y", so walking away and coming back resumes where you left off.
function hitResourceNode(state, x, y, tileType) {
  const isTree = tileType === TILE.TREE;
  const toolNeeded = isTree ? "axe" : "pickaxe";
  if (!hasItem(state, toolNeeded)) {
    explainMissingTool(state, toolNeeded, isTree ? "chop this tree" : "mine this boulder");
    return;
  }

  const p = state.player;
  p.lastToolSwingAt = gameNow();
  p.toolSwingType = toolNeeded;

  const key = `${x},${y}`;
  const hits = (state.resourceHits[key] || 0) + 1;
  if (hits < RESOURCE_HITS_REQUIRED) {
    state.resourceHits[key] = hits;
    playSound("chop");
    state.worldFlashMessage = `${isTree ? "Chopping" : "Mining"}... (${hits}/${RESOURCE_HITS_REQUIRED})`;
    state.worldFlashUntil = gameNow() + 700;
    return;
  }

  delete state.resourceHits[key];
  playSound("break");
  GameEvents.emit("resourceGathered", state, { kind: isTree ? "tree" : "rock", x, y });
  state.map[y][x] = TILE.GRASS;
  if (isTree) {
    const got = [
      { item: "log", qty: 2 + Math.floor(Math.random() * 2) }, // 2-3
      { item: "stick", qty: 2 + Math.floor(Math.random() * 2) }, // 2-3
    ];
    gainItems(state, got);
    logEvent(state, `Chopped down a tree: ${describeMaterials(got)}.`, "loot");
  } else {
    const stone = 2 + Math.floor(Math.random() * 2); // 2-3
    const oreType = Math.random() < 0.5 ? "iron_ore" : "copper_ore";
    const oreQty = Math.floor(Math.random() * 3); // 0-2
    const flint = 1 + Math.floor(Math.random() * 2); // 1-2
    const got = [{ item: "stone", qty: stone }, { item: "flint", qty: flint }, { item: oreType, qty: oreQty }].filter((e) => e.qty > 0);
    gainItems(state, got);
    logEvent(state, `Mined a boulder: ${describeMaterials(got)}.`, "loot");
  }
}

const FORAGE_BURST_MS = 450;

function spawnForageBurst(state, tileX, tileY) {
  state.forageEffects.push({
    x: tileX * TILE_SIZE + TILE_SIZE / 2,
    y: tileY * TILE_SIZE + TILE_SIZE / 2,
    startedAt: gameNow(),
  });
}

function sleepUntilMorning(state) {
  const p = state.player;
  p.hp = p.maxHp;
  p.mp = p.maxMp;
  clearStatuses(p);
  state.turnCount += CYCLE_LENGTH - (state.turnCount % CYCLE_LENGTH);
  GameEvents.emit("slept", state);
}

function handleCampfireInteract(state) {
  openStation(state, "campfire");
}

function restAtCampfire(state) {
  state.mode = "OVERWORLD";
  Dialogue.show(["You settle down by the campfire's warmth.", "Sleep comes quickly..."], {
    onComplete: () => sleepUntilMorning(state),
  });
}

// Herb/Moonleaf patches route through the same unified forage flow as
// bushes and sand, so the facing+Enter interact chain gives the exact same
// odds (including the bonus stick/flint chance) as clicking the popup.
function handleGatherHerb(state, x, y) {
  handleForage(state, x, y);
}

function handleGatherMoonleaf(state, x, y) {
  handleForage(state, x, y);
}

// Every forage source (bush, herb patch, moonleaf patch, sand patch) yields
// its own small random assortment, then clears back to grass, plus an
// independent chance of a bonus Stick and/or Flint on top - reachable via
// the facing+Enter interact chain, or by clicking the "Forage" popup drawn
// near the player.
function handleForage(state, x, y) {
  const foraged = state.map[y][x], source = FORAGE_SOURCES[foraged];
  if (!source) return;
  state.map[y][x] = TILE.GRASS;

  const rolls = source.minRolls + Math.floor(Math.random() * (source.maxRolls - source.minRolls + 1));
  const found = [];
  for (let i = 0; i < rolls; i++) found.push(source.table[Math.floor(Math.random() * source.table.length)]);
  const seed = rollForagedSeed(foraged);
  if (seed) found.push(seed);
  if (Math.random() < FORAGE_BONUS_CHANCE) found.push("stick");
  if (Math.random() < FORAGE_BONUS_CHANCE) found.push("flint");
  const got = [...new Set(found)].map((item) => ({ item, qty: found.filter((f) => f === item).length }));
  gainItems(state, got);

  spawnForageBurst(state, x, y);
  playSound("forage");
  GameEvents.emit("resourceGathered", state, { kind: "forage", x, y });
  logEvent(state, `Foraged ${describeMaterials(got)}.`, "loot");
}

function handleBedInteract(state) {
  if (isNightTime(state.turnCount)) {
    Dialogue.show(["You climb into the warm bed.", "Sleep comes quickly..."], {
      onComplete: () => sleepUntilMorning(state),
    });
  } else {
    Dialogue.show(["The bed looks inviting, but it's still daylight outside."]);
  }
}
