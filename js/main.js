// ---------------------------------------------------------------------------
// Game bootstrap: state container, title/menu screens, main loop
// ---------------------------------------------------------------------------

function createInitialState() {
  const state = {
    // TITLE | CLASS_SELECT | INTRO | OVERWORLD | MENU | GAMEOVER | VICTORY, or
    // any screen added through registerMode (SHOP, FURNACE, CHEST, ...).
    mode: "TITLE",
    location: "outer_forest",
    locationStore: {}, // id -> stashed bundle for every visited place the player isn't currently in
    lootTarget: null, // id of the corpse open in the CORPSE_LOOT panel
    storePrompt: null, // { x, y, type } of a placed object pending a "store it?" confirm
    dragging: null, // { from: "inv"|"hotbar", idx, itemId } while the inventory/hotbar drag is in progress
    eventLog: [], // { text, kind, at } - a running record of loot/damage/kills/etc, shown top-left
    eventLogMinimized: false,
    eventLogRect: { x: 8, y: 160, w: 218, h: 88 }, // player-adjustable position/size
    eventLogDrag: null, // { offsetX, offsetY } while the panel is being dragged by its header
    eventLogResize: null, // { startW, startH, startMouseX, startMouseY } while the panel is being resized
    contextMenu: null, // { x, y, w, rowH, pad, options: [{ label, disabled, onSelect }] } - right-click popup
    hitStopUntil: 0, // gameplay dt is slowed near-to-zero until this timestamp, for impact weight
    shakeUntil: 0, // camera jitter (see triggerShake/getShakeOffset) is active until this timestamp
    shakeMag: 0,
    shakeDurationMs: 0,
    shakeStartedAt: 0,
    placingItem: null,
    placeHoverTile: null,
    player: createPlayer(),
    flags: { metFox: false, bossDefeated: false },
    turnCount: 0,
    tickAccumMs: 0, // real ms accumulated toward the next TICK_INTERVAL_MS game tick
    lastAutosaveAt: 0,
    titleCursor: 0,
    classCursor: 0,
    menuCursor: 0,
    menuTab: "inventory",
    menuFilterIndex: 0,
    menuFlashMessage: "",
    menuFlashUntil: 0,
    craftCursor: 0,
    fishing: { active: false },
    chestTarget: null, // { x, y } of the placedObject currently open
    chestSelected: null, // { side, idx } highlighted slot
    chestPrompt: null, // { side, itemId, maxQty, customInput } while the amount prompt is open
    shop: { mode: "buy", filterIndex: 0, cursor: 0, stockId: "general", title: "Shop" },
    shopFlashMessage: "",
    shopFlashUntil: 0,
    worldFlashMessage: "",
    worldFlashUntil: 0,
    furnaceHold: { active: false, longFired: false },
    furnaceCursor: 0,
    furnaceTarget: null,
    // Clickable regions from the most recent render, keyed by screen (e.g.
    // uiHitboxes.craftCards). Populated by each render*() call, read back by
    // the matching update*() call on the next frame.
    uiHitboxes: {},
  };
  // map, npcs, monsters, animals, corpses, projectiles, particles,
  // itemPickups, placedObjects, ... - see LOCATION_ENTITY_KEYS.
  applyLocationBundle(state, buildLocationBundle(state, "outer_forest"));
  return state;
}

let state = createInitialState();

// Clears everything that lives outside `state`, so nothing from the previous
// run (an open textbox, a running cooldown, held keys) leaks into the next.
function resetRun() {
  Dialogue.reset();
  Input.reset();
  setGameClock(0);
  cameraInitialized = false;
}

// ---------------------------------------------------------------------------
// Canvas setup
// ---------------------------------------------------------------------------

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
// Setting canvas.width/height resets the 2D context state, so disable
// smoothing (for a crisp pixel-fantasy look) only after resizing.
canvas.width = VIEWPORT_COLS * TILE_SIZE;
canvas.height = VIEWPORT_ROWS * TILE_SIZE;
ctx.imageSmoothingEnabled = false;
attachDisplay(canvas, ctx);

canvas.addEventListener("click", (e) => {
  const rect = canvas.getBoundingClientRect();
  Input.clickPos = {
    x: (e.clientX - rect.left) * (canvas.width / rect.width),
    y: (e.clientY - rect.top) * (canvas.height / rect.height),
  };
});

canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  Input.wheelDelta += e.deltaY;
}, { passive: false });

function canvasEventPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (canvas.width / rect.width),
    y: (e.clientY - rect.top) * (canvas.height / rect.height),
  };
}

// Right-click and drag support (used by the chest storage UI): the browser's
// own context menu is suppressed on the canvas so a right-click can drive
// the take/store-amount prompt instead.
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

canvas.addEventListener("mousedown", (e) => {
  if (e.button === 2) {
    Input.rightClickPos = canvasEventPos(e);
  } else if (e.button === 0) {
    Input.mouseDownPos = canvasEventPos(e);
    Input.mouseIsDown = true;
  }
});

canvas.addEventListener("mouseup", (e) => {
  if (e.button === 0) {
    Input.mouseUpPos = canvasEventPos(e);
    Input.mouseIsDown = false;
  }
});

// Safety net: if the button is released outside the canvas (or focus is
// lost mid-drag), still clear the held-down flag so a UI drag can't get
// stuck following the cursor forever.
window.addEventListener("mouseup", () => {
  Input.mouseIsDown = false;
});
window.addEventListener("blur", () => Input.reset());

canvas.addEventListener("mousemove", (e) => {
  Input.mousePos = canvasEventPos(e);
});

function pointInRect(px, py, box) {
  return px >= box.x && px <= box.x + box.w && py >= box.y && py <= box.y + box.h;
}

// Converts a click's canvas-pixel position into the world tile it landed on,
// accounting for the current camera scroll.
function screenToTile(clickPos) {
  return {
    x: Math.floor((clickPos.x + Camera.x) / TILE_SIZE),
    y: Math.floor((clickPos.y + Camera.y) / TILE_SIZE),
  };
}

Input.init();

let lastTime = performance.now();
let frameDt = 1 / 60; // last raw (pre-hitstop) frame delta, in seconds - camera lerp reads this

function loop(now) {
  let dt = Math.min(0.05, (now - lastTime) / 1000);
  watchFrameRate(now - lastTime);
  lastTime = now;
  frameDt = dt;
  if (state.mode === "OVERWORLD" && !Dialogue.active) advanceGameClock(dt * 1000);

  // A landed hit briefly slows gameplay to a near-freeze (not the render or
  // input loop, just the dt gameplay code advances by) for a bit of impact
  // weight - see triggerHitStop.
  if (now < state.hitStopUntil) dt *= HITSTOP_DT_SCALE;

  // One bad frame must not end the game: the error still reaches the console,
  // but the next frame is scheduled regardless.
  try {
    update(dt);
    dropStaleUiState();
    render();
  } finally {
    Input.endFrame();
    requestAnimationFrame(loop);
  }
}

let lastScreen = "";

// Drags, prompts and right-click menus belong to the screen they began on.
function dropStaleUiState() {
  const screen = state.mode === "MENU" ? `MENU:${state.menuTab}` : state.mode;
  if (screen !== lastScreen) {
    lastScreen = screen;
    state.dragging = null;
    state.contextMenu = null;
    state.storePrompt = null;
    Input.mouseDownPos = null;
  } else if (state.dragging && !Input.mouseIsDown && !Input.mouseUpPos) {
    state.dragging = null; // released outside the canvas
  }
}

function update(dt) {
  if (MODE_DEFS[state.mode]) {
    MODE_DEFS[state.mode].update(state, dt);
    return;
  }
  switch (state.mode) {
    case "TITLE":
      updateTitle();
      break;
    case "CLASS_SELECT":
      updateClassSelect();
      break;
    case "INTRO":
      updateIntro();
      break;
    case "OVERWORLD":
      updateOverworld(dt);
      break;
    case "MENU":
      updateMenu();
      break;
    case "GAMEOVER":
      updateGameOver();
      break;
    case "VICTORY":
      updateVictory();
      break;
  }
}

// Whoever is serving behind a counter, when the counter is what's in front.
const COUNTER_TILES = new Set([TILE.STALL_GOODS, TILE.STALL_SMITH, TILE.STALL_ALCHEMIST, TILE.STALL_HUNTER]);

function stallKeeperAt(state, x, y) {
  const row = state.map[y] || [];
  const counter = [0, -1, 1].map((dx) => x + dx).find((cx) => COUNTER_TILES.has(row[cx]));
  if (counter === undefined || (counter !== x && row[x] !== TILE.BLOCKED)) return null;
  return findNpcAt(state, counter, y - 1);
}

function isAtCounterOf(state, npc) {
  const { tileX, tileY } = state.player;
  return COUNTER_TILES.has((state.map[npc.y + 1] || [])[npc.x]) && tileY === npc.y + 2 && Math.abs(tileX - npc.x) <= 1;
}

// Finds whichever NPC or placed object sits at the given tile, if any -
// shared by the facing+Enter interact chain and the click-at-range one.
function findInteractableAt(state, x, y) {
  const npc = findNpcAt(state, x, y) || stallKeeperAt(state, x, y);
  if (npc) return { npc };
  const obj = state.placedObjects.find((o) => o.x === x && o.y === y);
  if (!obj || (obj.passable && !OBJECT_INTERACTIONS[obj.type])) return null;
  return !OBJECT_READY[obj.type] || OBJECT_READY[obj.type](state, obj) ? { obj } : null;
}

// An NPC with its own onTalk handles the whole conversation; otherwise it
// opens its shop or plays its fixed dialogue.
function talkToNpc(state, npc) {
  GameEvents.emit("npcTalked", state, { npc });
  if (npc.onTalk) {
    npc.onTalk(state, npc);
  } else if (npc.shop) {
    openShop(state, npc.shop, npc.name);
  } else {
    Dialogue.show(npc.dialogue, {
      speaker: npc.name,
      onComplete: () => npc.onComplete && npc.onComplete(state),
    });
  }
}

// Opens whatever a target resolves to - a shop or dialogue for an NPC, the
// matching UI/interaction for a placed object. Returns true if it recognized
// and handled the target, so callers can fall back to other behavior (e.g.
// the tile-based gather chain) when it's something with no interaction of
// its own (a bridge, say). Other modules add object types via
// OBJECT_INTERACTIONS (core.js).
// Prompts show for anything next to the player, so Enter has to reach it
// whichever way they happen to face. Whatever is straight ahead still wins.
const ENTER_TILES = new Set([...CHOPPABLE_TILES, TILE.ROCK, TILE.HERB, TILE.MOONLEAF, TILE.WATER, TILE.WELL, ...Object.keys(FORAGE_SOURCES).map(Number)]);

function turnToNearbyInteractable(state) {
  const p = state.player;
  const ahead = facingTile(p);
  if (findInteractableAt(state, ahead.x, ahead.y)) return;
  if (ENTER_TILES.has((state.map[ahead.y] || [])[ahead.x]) && !isBorderTile(state.map, ahead.x, ahead.y)) return;
  let best = null;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || !findInteractableAt(state, p.tileX + dx, p.tileY + dy)) continue;
      const dist = dist2D(p.pixelX, p.pixelY, (p.tileX + dx) * TILE_SIZE, (p.tileY + dy) * TILE_SIZE);
      if (!best || dist < best.dist) best = { dx, dy, dist };
    }
  }
  if (best) p.dir = Object.keys(DIR8_VECS).find((d) => Math.round(DIR8_VECS[d][0]) === best.dx && Math.round(DIR8_VECS[d][1]) === best.dy);
}

function performInteraction(state, target) {
  if (target.npc) {
    const npc = target.npc;
    talkToNpc(state, npc);
    return true;
  }

  const obj = target.obj;
  if (OBJECT_INTERACTIONS[obj.type]) {
    return OBJECT_INTERACTIONS[obj.type](state, obj) !== false;
  }
  if (obj.type === "campfire") {
    handleCampfireInteract(state);
    return true;
  }
  if (obj.type === "crafting_table") {
    openMenuTab(state, "crafting");
    state.craftCursor = 0;
    return true;
  }
  if (obj.type === "bed") {
    handleBedInteract(state);
    return true;
  }
  if (obj.type === "basic_trap") {
    handleTrapInteract(state, obj);
    return true;
  }
  if (obj.contents) {
    state.mode = "CHEST";
    state.chestTarget = { x: obj.x, y: obj.y };
    state.chestSelected = null;
    state.chestPrompt = null;
    return true;
  }
  if (obj.type === "furnace") {
    // A click always gets the short-press "open the smelting UI" behavior -
    // the long-press-to-pick-up hold mechanic only makes sense for a facing
    // Enter press (see updateFurnaceHold), not an at-range click.
    openFurnace(state, obj);
    return true;
  }
  // The cabin's own furniture has its own words; the player's has its description.
  const words = obj.fixed ? HOME_FLAVOR_TEXT[obj.type] : HOMEMADE.has(obj.type) && ITEMS[obj.type].desc;
  if (words) {
    Dialogue.show([words]);
    return true;
  }
  return false;
}

function openObjectMenu(state, obj, pos) {
  const options = OBJECT_MENUS[obj.type](state, obj).map((o) => ({
    ...o,
    // The world runs on under the menu: the object may be gone or out of reach.
    onSelect: () => { if (state.placedObjects.includes(obj) && isTileInReach(state, obj.x, obj.y)) o.onSelect(); },
  }));
  openContextMenu(state, pos.x, pos.y, options);
  state.contextMenu.tile = { x: obj.x, y: obj.y };
}

function monsterInReach(state) {
  const p = state.player;
  return state.monsters.some((m) => dist2D(p.pixelX, p.pixelY, m.pixelX, m.pixelY) <= MELEE_RANGE);
}

// The water tile F would fish in: straight ahead, with a rod in the bag, and
// nothing hunting the player or close enough for their weapon.
function fishingSpotAhead(state) {
  const p = state.player, spot = facingTile(p);
  if (!hasItem(state, "fishing_rod") || (state.map[spot.y] || [])[spot.x] !== TILE.WATER) return null;
  const reach = getWeaponKind(p) === "bow" ? bowRange(p) : MELEE_RANGE;
  const threat = state.monsters.some((m) => dist2D(p.pixelX, p.pixelY, m.pixelX, m.pixelY) <= (m.alert ? BOW_RANGE : reach));
  return threat ? null : spot;
}

// The monster drawn at a canvas position, if any.
function monsterUnderPoint(state, pos) {
  const wx = pos.x + Camera.x - TILE_SIZE / 2, wy = pos.y + Camera.y - TILE_SIZE / 2;
  return state.monsters.find((m) => dist2D(wx, wy, m.pixelX, m.pixelY) <= monsterRadius(m) + 6) || null;
}

function updateOverworld(dt) {
  // A textbox pauses the whole world, clock included: monsters stand still, so
  // hunger must not kill the player mid-sentence, nor regen heal them for free.
  if (Dialogue.active) {
    Dialogue.update();
    return;
  }
  accumulateGameTicks(state, dt * 1000);
  if (state.mode !== "OVERWORLD" || Dialogue.active) return;

  updateMonstersMovement(state, dt);
  updateAnimalsMovement(state, dt);
  updateDashCharges(state);

  // Consumes any click/drag aimed at the event log panel (move/resize/
  // minimize) so it never leaks into world interactions below - but doesn't
  // pause the rest of the frame, so monsters keep moving and ticks keep
  // firing while the player repositions it.
  updateEventLogPanel(state);

  // A context menu (e.g. from right-clicking a water tile) claims any click
  // aimed at it by nulling Input.clickPos/rightClickPos below, so the world
  // click-dispatch further down simply never sees it.
  updateContextMenu(state);
  swallowPlacingPress(state);

  // Danger keeps running while the player is busy placing something or
  // fishing - neither one is a safe spot to hide from a monster.
  // A shot that ends the fight opens a textbox, and nothing may hit after it.
  updateProjectiles(state, dt);
  if (!Dialogue.active) updateMonsterCombat(state, dt);
  if (!Dialogue.active) updateStatuses(state);
  updateCorpseDespawn(state);
  updateParticles(state, dt);
  syncDerivedStats(state.player);
  for (const fn of WORLD_UPDATERS) fn(state, dt);
  if (state.mode !== "OVERWORLD" || Dialogue.active) return;

  if (state.placingItem) {
    updatePlacing(dt);
    return;
  }
  if (state.fishing.active) {
    updateFishing(state, dt);
    return;
  }

  if (Input.menuPressed()) {
    openMenuTab(state, state.menuTab);
    return;
  }
  const hotkeyTab = MENU_TAB_DEFS.find((t) => t.hotkey && Input.wasPressed(t.hotkey));
  if (hotkeyTab) {
    openMenuTab(state, hotkeyTab.id);
    return;
  }
  if (Input.wasPressed("KeyC")) {
    state.player.crouching = !state.player.crouching;
  }
  if (Input.wasPressed("KeyF")) {
    const water = fishingSpotAhead(state);
    if (water) startFishing(state, water.x, water.y);
    else tryPlayerAttack(state);
  }
  if (Input.wasPressed("KeyQ")) {
    tryStartDash(state);
  }
  for (let i = 0; i < HOTBAR_SIZE; i++) {
    if (Input.wasPressed(`Digit${i + 1}`)) {
      activateHotbarSlot(state, i);
    }
  }
  if (Input.clickPos) {
    const hit = (state.uiHitboxes.hotbar || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (hit) {
      activateHotbarSlot(state, hit.idx);
      Input.clickPos = null;
    }
  }

  // The "Forage" popup near a bush takes priority over the world-click
  // combat/gathering dispatch below, so a click on it never also swings.
  if (Input.clickPos) {
    const forageHit = (state.uiHitboxes.forageButtons || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (forageHit) {
      handleForage(state, forageHit.tileX, forageHit.tileY);
      Input.clickPos = null;
    }
  }

  // Corpse looting: Enter or Space loots the nearest corpse in range all at once;
  // clicking its "Loot" popup does the same; clicking the corpse sprite
  // itself instead opens a panel to choose individual items.
  if (Input.confirmPressed()) {
    const p = state.player;
    const nearest = findNearestCorpse(state, p.pixelX + TILE_SIZE / 2, p.pixelY + TILE_SIZE / 2, CORPSE_LOOT_RANGE);
    if (nearest) {
      lootCorpseAll(state, nearest);
      Input.consumeConfirm(); // so the same press doesn't also talk to or chop whatever is ahead
    }
  }
  if (Input.clickPos) {
    const lootHit = (state.uiHitboxes.lootButtons || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (lootHit) {
      const corpse = state.corpses.find((c) => c.id === lootHit.corpseId);
      if (corpse) lootCorpseAll(state, corpse);
      Input.clickPos = null;
    }
  }
  if (Input.clickPos && !monsterUnderPoint(state, Input.clickPos)) {
    const corpseHit = (state.uiHitboxes.corpseHitboxes || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (corpseHit) {
      const corpse = state.corpses.find((c) => c.id === corpseHit.corpseId);
      const p = state.player;
      if (corpse && dist2D(p.pixelX + TILE_SIZE / 2, p.pixelY + TILE_SIZE / 2, corpse.x, corpse.y) <= CORPSE_LOOT_RANGE) {
        openCorpseLoot(state, corpse);
        Input.clickPos = null;
      }
    }
  }

  // Right-clicking a placed object prompts to store it back in the
  // inventory, removing it from the world; right-clicking a water tile
  // instead opens the fish/fill-bottle/drink menu.
  if (Input.rightClickPos && !Dialogue.active) {
    const clicked = screenToTile(Input.rightClickPos);
    const withinRange = chebyshevDist(clicked.x, clicked.y, state.player.tileX, state.player.tileY) <= INTERACT_CLICK_RANGE;
    const obj = state.placedObjects.find((o) => o.x === clicked.x && o.y === clicked.y);
    const tileType = state.map[clicked.y] && state.map[clicked.y][clicked.x];
    const storable = obj && !obj.fixed && ITEMS[obj.type] && ITEMS[obj.type].type === "placeable";
    if (withinRange && obj && OBJECT_MENUS[obj.type]) {
      openObjectMenu(state, obj, Input.rightClickPos);
      Input.rightClickPos = null;
    } else if (withinRange && storable) {
      openStorePrompt(state, obj);
      Input.rightClickPos = null;
    } else if (withinRange && (tileType === TILE.WATER || tileType === TILE.WELL)) {
      openWaterContextMenu(state, clicked.x, clicked.y, Input.rightClickPos.x, Input.rightClickPos.y);
      Input.rightClickPos = null;
    }
  }
  if (state.storePrompt) {
    updateStorePrompt(state);
    Input.clickPos = null; // modal: a click beside the buttons must not swing or walk into something
  }

  // Clicking directly on an NPC or a placed object (crafting table, chest,
  // furnace, trap, bed) within INTERACT_CLICK_RANGE tiles opens it right
  // away, without needing to walk up and face it first.
  if (Input.clickPos && !Dialogue.active) {
    const clicked = screenToTile(Input.clickPos);
    const withinRange = chebyshevDist(clicked.x, clicked.y, state.player.tileX, state.player.tileY) <= INTERACT_CLICK_RANGE;
    if (withinRange) {
      const interactTarget = findInteractableAt(state, clicked.x, clicked.y);
      if (interactTarget && performInteraction(state, interactTarget)) {
        Input.clickPos = null;
      }
    }
  }
  if (state.mode !== "OVERWORLD" || Dialogue.active) return;

  tryMovePlayer(state, dt);
  updatePlayerTileEffects(state);
  if (state.mode !== "OVERWORLD" || Dialogue.active) return;

  if (Input.confirmPressed() && !Input.moveVector() && !state.player.dash) turnToNearbyInteractable(state);
  const target = facingTile(state.player);
  const placedAtTarget = state.placedObjects.find((o) => o.x === target.x && o.y === target.y);
  const facingFurnace = placedAtTarget && placedAtTarget.type === "furnace";
  // Judged by the keys rather than leftover speed, so a press right after
  // letting go still counts while the player glides to a stop.
  const standing = !Input.moveVector() && !state.player.dash;

  if (facingFurnace && standing) {
    updateFurnaceHold(state, placedAtTarget);
  } else if (state.furnaceHold.active) {
    state.furnaceHold.active = false;
    state.furnaceHold.longFired = false;
  }

  if (!facingFurnace && Input.confirmPressed() && standing) {
    const npc = findNpcAt(state, target.x, target.y) || stallKeeperAt(state, target.x, target.y);
    const handled = npc
      ? performInteraction(state, { npc })
      : placedAtTarget
      ? performInteraction(state, { obj: placedAtTarget })
      : false;
    if (!handled) {
      const tile = state.map[target.y] && state.map[target.y][target.x];
      if (CHOPPABLE_TILES.has(tile) && !isBorderTile(state.map, target.x, target.y)) {
        hitResourceNode(state, target.x, target.y, TILE.TREE);
      } else if (tile === TILE.ROCK) {
        hitResourceNode(state, target.x, target.y, TILE.ROCK);
      } else if (tile === TILE.HERB) {
        handleGatherHerb(state, target.x, target.y);
      } else if (tile === TILE.MOONLEAF) {
        handleGatherMoonleaf(state, target.x, target.y);
      } else if (FORAGE_SOURCES[tile]) {
        handleForage(state, target.x, target.y);
      } else if (tile === TILE.WATER) {
        handleDrinkWater(state);
      } else if (tile === TILE.WELL) {
        handleWell(state);
      } else if (shrineAwaits(state)) {
        triggerShrineEvent(state);
      } else if (isRainedOn(state)) {
        handleRain(state);
      }
    }
  }

  // Mouse: clicking the tree/boulder directly ahead (with the right tool)
  // chops/mines it; any other click on the world swings a melee attack, so
  // combat and gathering both work without touching the keyboard.
  if (Input.clickPos && !Dialogue.active) {
    const clicked = screenToTile(Input.clickPos);
    const facingTileType = state.map[target.y] && state.map[target.y][target.x];
    const clickedFacingTile = clicked.x === target.x && clicked.y === target.y && !monsterInReach(state);
    if (clickedFacingTile && CHOPPABLE_TILES.has(facingTileType) && !isBorderTile(state.map, target.x, target.y) && hasItem(state, "axe")) {
      hitResourceNode(state, target.x, target.y, TILE.TREE);
      Input.clickPos = null;
    } else if (clickedFacingTile && facingTileType === TILE.ROCK && hasItem(state, "pickaxe")) {
      hitResourceNode(state, target.x, target.y, TILE.ROCK);
      Input.clickPos = null;
    } else if (clickedFacingTile && facingTileType === TILE.WATER && hasItem(state, "fishing_rod")) {
      startFishing(state, target.x, target.y);
    } else {
      tryPlayerAttack(state);
      Input.clickPos = null;
    }
  }
}

function startPlacing(state, itemId) {
  state.mode = "OVERWORLD";
  state.placingItem = itemId;
  state.placeHoverTile = null;
}

function stopPlacing(state) {
  state.placingItem = null;
  state.placeHoverTile = null;
}

function inPlacingRange(state, tile) {
  return chebyshevDist(tile.x, tile.y, state.player.tileX, state.player.tileY) <= PLACEMENT_RANGE;
}

// Why the item in hand can't go on that tile, or null.
function placingRefusal(state, x, y) {
  const aimed = AIMED_ITEMS[state.placingItem];
  if (aimed) return aimed.refusal(state, x, y);
  return canPlaceItemAt(state, state.placingItem, x, y) ? null : "Can't place it there.";
}

function usePlacingItem(state, x, y) {
  const itemId = state.placingItem;
  if (AIMED_ITEMS[itemId]) {
    AIMED_ITEMS[itemId].use(state, x, y);
    if (!hasItem(state, itemId)) stopPlacing(state);
    return;
  }
  const placed = { type: itemId, x, y };
  if (STORAGE_OBJECTS.has(itemId)) placed.contents = [];
  if (ITEMS[itemId].passable) placed.passable = true;
  state.placedObjects.push(placed);
  removeItem(state, itemId, 1);
  playSound("place");
  if (!ITEMS[itemId].placeMany || !hasItem(state, itemId)) stopPlacing(state);
}

let placingSweep = false; // the held mouse button has already used the item
const AIMED_GAP_MS = 170; // between tiles while the button is held
let aimedReadyAt = 0;

// The press that used up the last seed must not swing a weapon on release.
function swallowPlacingPress(state) {
  if (!placingSweep || state.placingItem) return;
  if (!Input.mouseIsDown) placingSweep = false;
  Input.clickPos = null;
}

// The target tile follows the mouse cursor while that is within PLACEMENT_RANGE
// tiles, and is otherwise the one the player faces - state.placeHoverTile is
// read back by renderMap for the ghost preview.
function updatePlacing(dt) {
  tryMovePlayer(state, dt);

  // The hotbar and the attack key put the item away and do their usual thing.
  let slot = Array.from({ length: HOTBAR_SIZE }, (_, i) => i).find((i) => Input.wasPressed(`Digit${i + 1}`)) ?? -1;
  const clickedSlot = Input.clickPos && (state.uiHitboxes.hotbar || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
  if (clickedSlot) {
    slot = clickedSlot.idx;
    Input.clickPos = null;
  }
  if (Input.cancelPressed() || slot >= 0 || Input.wasPressed("KeyF")) {
    const inHand = state.placingItem;
    stopPlacing(state);
    if (slot >= 0 && state.player.hotbar[slot] !== inHand) activateHotbarSlot(state, slot);
    if (Input.wasPressed("KeyF")) tryPlayerAttack(state);
    return;
  }

  const hover = screenToTile(Input.mousePos);
  const inRange = inPlacingRange(state, hover);
  const target = inRange ? hover : facingTile(state.player);
  state.placeHoverTile = target;

  // Holding the button down works a whole row in one sweep.
  if (!Input.mouseIsDown && !Input.clickPos) placingSweep = false;
  if (AIMED_ITEMS[state.placingItem] && Input.mouseIsDown && inRange && !placingRefusal(state, target.x, target.y)) {
    if (gameNow() < aimedReadyAt) return;
    usePlacingItem(state, target.x, target.y);
    placingSweep = true;
    aimedReadyAt = gameNow() + AIMED_GAP_MS;
    return;
  }
  const clicked = !!Input.clickPos && !placingSweep;
  Input.clickPos = null;
  if (!clicked && !Input.confirmPressed()) return;
  const refusal = clicked && !inRange ? "That is too far away." : placingRefusal(state, target.x, target.y);
  if (refusal) flashWorld(state, refusal, 1200);
  else usePlacingItem(state, target.x, target.y);
}

function updateMenu() {
  if (state.contextMenu) {
    updateContextMenu(state);
    return;
  }
  const tab = findMenuTab(state.menuTab);
  if (Input.cancelPressed() || Input.menuPressed() || (tab.hotkey && Input.wasPressed(tab.hotkey))) {
    state.mode = "OVERWORLD";
    state.dragging = null;
    return;
  }
  const hotkeyTab = MENU_TAB_DEFS.find((t) => t !== tab && t.hotkey && Input.wasPressed(t.hotkey));
  if (hotkeyTab) {
    openMenuTab(state, hotkeyTab.id);
    return;
  }
  if (Input.wasPressed("KeyQ")) {
    const idx = MENU_TAB_DEFS.indexOf(tab);
    openMenuTab(state, MENU_TAB_DEFS[(idx + 1) % MENU_TAB_DEFS.length].id);
    state.dragging = null;
    return;
  }
  if (Input.wasPressed("KeyS")) {
    flashMenu(state, saveGame(state) ? "Game saved." : "Could not save - storage is unavailable.", 1600);
  }
  if (Input.clickPos) {
    const hit = (state.uiHitboxes.menuTabs || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (hit) {
      openMenuTab(state, hit.tab);
      state.dragging = null;
      Input.clickPos = null;
      return;
    }
  }
  syncDerivedStats(state.player);
  tab.update(state);
}

function renderWorldView() {
  updateCamera(state);
  ctx.save();
  ctx.translate(-Camera.x, -Camera.y);
  renderMap(ctx, state);
  ctx.restore();
  renderNightOverlay(state);
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (MODE_DEFS[state.mode]) {
    renderWorldView();
    MODE_DEFS[state.mode].render(ctx, state, canvas.width, canvas.height);
    return;
  }
  switch (state.mode) {
    case "TITLE":
      renderTitle();
      break;
    case "CLASS_SELECT":
      renderClassSelect();
      break;
    case "INTRO":
      renderIntroBackdrop();
      bakeGroundWhileIdle(terrainEnv(state), state.player.tileX, state.player.tileY);
      Dialogue.render(ctx, canvas.width, canvas.height);
      break;
    case "OVERWORLD":
      renderWorldView();
      Dialogue.render(ctx, canvas.width, canvas.height);
      renderHud();
      if (state.fishing.active && state.fishing.phase === "minigame") {
        drawFishingMinigame(ctx, state);
      }
      break;
    case "MENU":
      renderWorldView();
      renderMenu();
      break;
    case "GAMEOVER":
      renderGameOver();
      break;
    case "VICTORY":
      renderVictory();
      break;
  }
}

function renderMenu() {
  const panelX = 60, panelY = 40, panelW = canvas.width - 120, panelH = canvas.height - 80;
  ctx.fillStyle = "rgba(6,10,8,0.9)";
  ctx.fillRect(panelX, panelY, panelW, panelH);
  ctx.strokeStyle = "#e8c97a";
  ctx.strokeRect(panelX, panelY, panelW, panelH);
  drawPixelFrameCorners(ctx, panelX, panelY, panelW, panelH, 16, "#e8c97a");

  const active = findMenuTab(state.menuTab);
  const tabY = 76;
  // Shrinks to fit however many tabs have been registered.
  let tabFont = 20;
  const tabGap = 24;
  const labelOf = (t) => (t === active ? `> ${t.label} <` : t.label);
  let totalW;
  do {
    ctx.font = `bold ${tabFont}px 'Segoe UI', sans-serif`;
    totalW = MENU_TAB_DEFS.reduce((w, t) => w + ctx.measureText(labelOf(t)).width + tabGap, -tabGap);
    tabFont -= 1;
  } while (totalW > panelW - 50 && tabFont > 11);
  let tabX = 86;
  state.uiHitboxes.menuTabs = [];
  for (const t of MENU_TAB_DEFS) {
    ctx.fillStyle = t === active ? "#e8c97a" : "#f2f2ec";
    ctx.fillText(labelOf(t), tabX, tabY);
    const labelW = ctx.measureText(labelOf(t)).width;
    state.uiHitboxes.menuTabs.push({ tab: t.id, x: tabX - tabGap / 2, y: tabY - 22, w: labelW + tabGap, h: 30 });
    tabX += labelW + tabGap;
  }

  active.render(ctx, state, 90, 96, panelW - 60, panelH - 96 - 44);

  if (performance.now() < state.menuFlashUntil) {
    ctx.fillStyle = "#7cd68a";
    ctx.font = "13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(state.menuFlashMessage, canvas.width / 2, panelY + panelH + 22, panelW);
    ctx.textAlign = "left";
  }

  ctx.fillStyle = "#8a9a8a";
  ctx.font = "12px 'Segoe UI', sans-serif";
  const hint = `${active.hint}   Q tab   S save   Esc close`;
  ctx.fillText(hint, 90, canvas.height - 56);

  drawItemTooltip(ctx, state);
  renderContextMenu(ctx, state);
}

requestAnimationFrame(loop);
