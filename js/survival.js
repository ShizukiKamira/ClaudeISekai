// ---------------------------------------------------------------------------
// Survival: hunger/thirst drain as the player walks (restored by eating and
// drinking), plus the rabbits and deer that live alongside the monsters.
// ---------------------------------------------------------------------------

function tickHungerThirst(state) {
  if (devCheat("noNeeds")) return;
  const p = state.player;
  p.hunger = Math.max(0, p.hunger - HUNGER_DECAY_PER_TILE);
  p.thirst = Math.max(0, p.thirst - THIRST_DECAY_PER_TILE);

  if ((p.hunger <= 0 || p.thirst <= 0) && state.ticks % STARVATION_INTERVAL_TILES === 0) {
    p.hp = Math.max(0, p.hp - STARVATION_DAMAGE);
    state.worldFlashMessage = p.thirst <= 0 && p.hunger <= 0
      ? "You're starving and dehydrated! -1 HP"
      : p.thirst <= 0
      ? "You're dehydrated! -1 HP"
      : "You're starving! -1 HP";
    state.worldFlashUntil = gameNow() + 1200;
    logEvent(state, state.worldFlashMessage, "damage");
    if (p.hp <= 0) killPlayer(state, null);
  }
}

// A night's sleep takes something out of a body, but never the last of it.
const SLEEP_HUNGER = 15, SLEEP_THIRST = 20, SLEEP_FLOOR = 10;

GameEvents.on("slept", (state) => {
  const p = state.player;
  p.hunger = Math.max(Math.min(p.hunger, SLEEP_FLOOR), p.hunger - SLEEP_HUNGER);
  p.thirst = Math.max(Math.min(p.thirst, SLEEP_FLOOR), p.thirst - SLEEP_THIRST);
});

// At or below this, hunger halves passive healing and thirst slows the legs.
const SURVIVAL_LOW = 25;
const THIRSTY_SLOW = 0.12;

registerStatSource((player) => (player.thirst <= SURVIVAL_LOW ? { moveSpeed: -THIRSTY_SLOW } : null));

// Enter at the water's edge drinks when thirsty, and otherwise fills an Empty
// Flask if there is one.
function handleDrinkWater(state) {
  if (!isThirsty(state.player) && hasItem(state, "empty_flask")) fillFlaskWithDirtyWater(state);
  else drinkWaterDirectly(state);
}

// Also the water context menu's "Drink" option.
function drinkWaterDirectly(state) {
  const p = state.player;
  if (p.thirst >= THIRST_MAX) {
    Dialogue.show(["You're not thirsty right now."]);
    return;
  }
  p.thirst = THIRST_MAX;
  playSound("drink");
  const lines = ["You cup your hands and drink from the water. Thirst restored."];
  logEvent(state, "Drank lake water. Thirst restored.", "heal");
  if (Math.random() < LAKE_SICK_CHANCE) {
    applyPoison(state);
    lines.push("It was foul, and your stomach turns. Rain, a well or boiled water would have been safe.");
    logEvent(state, "The lake water made you sick.", "damage");
  }
  Dialogue.show(lines);
}

// Right-clicking a lake or a well opens this instead of requiring the player
// to face it and press Enter - a quick menu of every water-related action
// available from here.
function openWaterContextMenu(state, tileX, tileY, screenX, screenY) {
  const options = [];
  // The range is checked again on the click: the player may have walked off
  // between opening the menu and picking from it.
  const ifInReach = (fn) => () => {
    if (isTileInReach(state, tileX, tileY)) fn();
  };

  const well = state.map[tileY][tileX] === TILE.WELL;
  if (!well) {
    const hasRod = hasItem(state, "fishing_rod");
    options.push({
      label: hasRod ? "Fish" : "Fish (Requires Fishing Rod)",
      disabled: !hasRod,
      onSelect: ifInReach(() => startFishing(state, tileX, tileY)),
    });
  }
  if (hasItem(state, "empty_flask")) {
    options.push({
      label: "Fill Empty Bottle",
      onSelect: ifInReach(() => (well ? fillFlask(state, "fresh_water", "You fill a flask at the well.") : fillFlaskWithDirtyWater(state))),
    });
  }
  if (canFillCan(state)) options.push({ label: "Fill watering can", onSelect: ifInReach(() => fillWateringCan(state)) });
  options.push({
    label: "Drink",
    disabled: well && state.player.thirst >= THIRST_MAX,
    onSelect: ifInReach(() => (well ? quenchThirst(state, THIRST_MAX, "You drink from the well.") : drinkWaterDirectly(state))),
  });

  openContextMenu(state, screenX, screenY, options);
  state.contextMenu.tile = { x: tileX, y: tileY };
}

function isTileInReach(state, tileX, tileY) {
  const p = state.player;
  return chebyshevDist(tileX, tileY, p.tileX, p.tileY) <= INTERACT_CLICK_RANGE;
}

// Runs before any key this frame can open a screen or talk to someone, so the
// menu is gone by the time the mode changes rather than drawn over it.
function updateTileMenu(state) {
  const tile = state.contextMenu && state.contextMenu.tile;
  if (!tile) return;
  const leavingWorld = Input.menuPressed() || Input.confirmPressed() || menuTabs().some(tabKeyPressed);
  if (leavingWorld || !isTileInReach(state, tile.x, tile.y)) closeContextMenu(state);
}

registerUpdater(updateTileMenu);

function fillFlaskWithDirtyWater(state) {
  removeItem(state, "empty_flask", 1);
  gainItems(state, [{ item: "dirty_water", qty: 1 }]);
  playSound("drink");
  flashWorld(state, "You fill the flask with murky lake water. Boil it before you drink it.", 2200);
  logEvent(state, "Filled the flask with dirty water.", "loot");
}

// ---------------------------------------------------------------------------
// Animals: harmless, and quick to run. Rabbits can also be trapped.
// ---------------------------------------------------------------------------

// notice: tiles at which it bolts. How many roam a region is up to its map.
const ANIMAL_DEFS = {
  rabbit: {
    name: "rabbit", hp: RABBIT_MAX_HP, speed: RABBIT_MOVE_SPEED, notice: RABBIT_NOTICE_RADIUS, color: "#c9a878",
    carcass: "rabbit_carcass", killText: "You hunted a rabbit!",
  },
  deer: {
    name: "deer", hp: 46, speed: 172, notice: 5, color: "#a9764a",
    carcass: "deer_carcass", killText: "You brought down a deer!",
  },
};

let animalSeq = 0;

function spawnAnimal(state, kind, x, y) {
  animalSeq += 1;
  const def = ANIMAL_DEFS[kind];
  const animal = {
    id: `${kind}${animalSeq}`,
    kind,
    tileX: x,
    tileY: y,
    pixelX: x * TILE_SIZE,
    pixelY: y * TILE_SIZE,
    moving: false,
    dir: "down",
    moveSpeed: def.speed,
    currentHp: def.hp,
    hitFlashUntil: 0,
    floatText: null,
  };
  state.animals.push(animal);
  return animal;
}

function isTileFreeForAnimal(state, x, y) {
  return isTileFreeForMonster(state, x, y) && !state.animals.some((a) => a.tileX === x && a.tileY === y);
}

function spawnAnimalInCover(state, kind) {
  const themes = Object.keys(REGIONS[state.location].spawns);
  const spot = pickSpawnSpot(state, themes[Math.floor(Math.random() * themes.length)]);
  return spot && isTileFreeForAnimal(state, spot.x, spot.y) ? spawnAnimal(state, kind, spot.x, spot.y) : null;
}

function countAnimals(state, kind) {
  return state.animals.filter((a) => a.kind === kind).length;
}

function spawnInitialAnimals(state) {
  for (const [kind, limit] of Object.entries(REGIONS[state.location].animals)) {
    for (let i = 0; i < limit * 3 && countAnimals(state, kind) < limit; i++) spawnAnimalInCover(state, kind);
  }
}

function tryRabbitSpawn(state) {
  if (!isOutdoors(state) || Math.random() >= RABBIT_SPAWN_CHANCE) return;
  const { animals } = REGIONS[state.location];
  const short = Object.keys(animals).filter((kind) => countAnimals(state, kind) < animals[kind]);
  if (short.length) spawnAnimalInCover(state, short[Math.floor(Math.random() * short.length)]);
}

// An animal that notices the player bolts directly away, keeps going for a
// moment after losing them, and turns aside at whatever blocks it.
const FLEE_MS = 900;

function stepAnimal(state, animal, dt) {
  const radius = MONSTER_RADIUS * 0.8;
  const p = state.player;
  const now = gameNow();
  if (updateKnockback(state, animal, dt, radius)) {
    animal.moving = true;
    updateDerivedTile(animal);
    return;
  }
  const d = distToPlayer(state, animal);
  if (d > ACTIVE_RADIUS) return;
  const notice = ANIMAL_DEFS[animal.kind].notice * (p.crouching ? 0.55 : 1) * TILE_SIZE;
  if (d <= notice || animal.currentHp < ANIMAL_DEFS[animal.kind].hp && d <= notice * 1.6) animal.fleeUntil = now + FLEE_MS;
  if (now < (animal.fleeUntil || 0)) {
    if (!(now < (animal.fleeTurnUntil || 0))) animal.fleeAngle = Math.atan2(animal.pixelY - p.pixelY, animal.pixelX - p.pixelX);
    const speed = effectiveMoveSpeed(animal);
    const fromX = animal.pixelX, fromY = animal.pixelY;
    moveWithCollision(state, animal, Math.cos(animal.fleeAngle) * speed, Math.sin(animal.fleeAngle) * speed, dt, radius);
    const moved = Math.hypot(animal.pixelX - fromX, animal.pixelY - fromY);
    if (moved < speed * dt * 0.4) {
      animal.fleeAngle += (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random());
      animal.fleeTurnUntil = now + 350;
    }
    animal.moving = moved > 0.05;
    animal.dir = angleToDir8(animal.fleeAngle);
  } else {
    wanderEntity(state, animal, dt, radius);
  }
  updateDerivedTile(animal);
}

// Damages an animal exactly like damageMonster does a field monster (hit
// flash, floating damage text, HP depletion) - the direct alternative to
// waiting on a loaded trap.
function damageAnimal(state, animal, dmg) {
  if (animal.currentHp <= 0) return; // already dead this tick - never double-process a kill
  const def = ANIMAL_DEFS[animal.kind];
  resetOutOfCombat(state);
  animal.currentHp = Math.max(0, (animal.currentHp ?? def.hp) - dmg);
  animal.hitFlashUntil = gameNow() + 150;
  animal.floatText = { text: `-${dmg}`, until: gameNow() + 700 };
  const p = state.player;
  applyKnockback(animal, p.pixelX + TILE_SIZE / 2, p.pixelY + TILE_SIZE / 2, KNOCKBACK_FORCE_RABBIT);
  spawnHitParticles(state, animal.pixelX + TILE_SIZE / 2, animal.pixelY + TILE_SIZE / 2, def.color);
  triggerHitStop(state, HITSTOP_MS_HIT);
  triggerShake(state, SHAKE_MS_HIT, SHAKE_MAG_HIT);
  if (animal.currentHp <= 0) killAnimal(state, animal);
}

function killAnimal(state, animal) {
  const def = ANIMAL_DEFS[animal.kind];
  state.animals = state.animals.filter((a) => a !== animal);
  const label = `${def.name[0].toUpperCase()}${def.name.slice(1)} Corpse`;
  spawnCorpse(state, animal.pixelX + TILE_SIZE / 2, animal.pixelY + TILE_SIZE / 2, [{ item: def.carcass, qty: 1 }], label);
  flashWorld(state, def.killText);
  logEvent(state, `Hunted a ${def.name}.`, "kill");
  GameEvents.emit("animalKilled", state, { animal });
}

// A trap catches any rabbit currently adjacent to it with a flat per-tick
// chance; the trap then shows a "!" until the player collects it.
function updateTraps(state) {
  const traps = state.placedObjects.filter((o) => o.type === "basic_trap" && !o.loaded);
  if (!traps.length || !state.animals.length) return;
  for (const trap of traps) {
    const nearbyRabbit = state.animals.find(
      (a) => a.kind === "rabbit" && chebyshevDist(a.tileX, a.tileY, trap.x, trap.y) <= 1
    );
    if (nearbyRabbit && Math.random() < TRAP_CATCH_CHANCE) {
      state.animals = state.animals.filter((a) => a !== nearbyRabbit);
      trap.loaded = true;
    }
  }
}

function updateAnimalsMovement(state, dt) {
  for (const animal of state.animals) stepAnimal(state, animal, dt);
}

function collectTrappedRabbit(state) {
  const got = dressGame(state, [{ item: "rabbit_carcass", qty: 1 }]);
  gainItems(state, got);
  playSound("loot");
}

function handleTrapInteract(state, trapObj) {
  if (trapObj.loaded) {
    trapObj.loaded = false;
    collectTrappedRabbit(state);
    flashWorld(state, "A rabbit! You reset the snare.", 1600);
    logEvent(state, "Collected a rabbit from the trap.", "loot");
  } else {
    Dialogue.show(["The trap is empty. Wait for a rabbit to wander close."]);
  }
}
