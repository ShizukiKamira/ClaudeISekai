// ---------------------------------------------------------------------------
// Loot: what monsters drop, and the corpses that hold it until collected.
// Enter or Space beside one opens what it holds, and Space again takes it all.
// Unlooted corpses fade away after CORPSE_DESPAWN_MS, rare ones much later.
// ---------------------------------------------------------------------------

// A small green-framed popup, like drawForagePrompt but centered on an
// arbitrary pixel point rather than a tile - corpses aren't tile-aligned.
function drawForageStylePrompt(ctx, cx, topY, text) {
  ctx.font = "bold 12px 'Segoe UI', sans-serif";
  const textW = ctx.measureText(text).width;
  const boxW = textW + 20, boxH = 20;
  const bx = cx - boxW / 2, by = topY - boxH;
  ctx.fillStyle = "rgba(37,92,42,0.9)";
  ctx.fillRect(bx, by, boxW, boxH);
  ctx.strokeStyle = "#9adf7a";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bx, by, boxW, boxH);
  ctx.fillStyle = "#f2f2ec";
  ctx.textAlign = "center";
  ctx.fillText(text, cx, by + boxH - 6);
  ctx.textAlign = "left";
  return { x: bx, y: by, w: boxW, h: boxH };
}

// --- drop tables -----------------------------------------------------------

// Materials a species leaves on top of its own enemy.drops.
const SPECIES_MATERIALS = {
  goblin: [{ item: "copper_ore", chance: 0.25 }],
  goblin_archer: [{ item: "flint", chance: 0.3 }],
  skeleton: [{ item: "rusted_scrap", chance: 0.3 }],
  skeleton_mage: [{ item: "arcane_dust", chance: 0.3 }],
};
const RANK_MATERIALS = {
  normal: [],
  elite: [{ item: "arcane_dust", chance: 1, min: 1, max: 2 }],
  boss: [{ item: "arcane_dust", chance: 1, min: 3, max: 5 }],
};

// What ordinary creatures had on them, and how they came by it. Anything not
// listed carries nothing, so it only leaves materials. `chance` scales how
// often, `kind` is one of GEAR_KINDS.
const GOBLIN_BOOTS = {
  kind: "leather_boots", name: "Worn Goblin Boots", tint: "#7a6a3a",
  desc: "Two left boots, stolen from two different travellers. The goblin stuffed the toes with moss to make them fit.",
};
const GOBLIN_NECKLACE = {
  kind: "accessory", name: "Goblin Necklace", tint: "#c8b890",
  desc: "Goblin shamans string these from teeth and river pebbles, and hang one on every raider who comes home alive.",
};
const WORN_GEAR = {
  goblin: {
    chance: 1,
    pieces: [
      GOBLIN_BOOTS, GOBLIN_NECKLACE,
      { kind: "leather_helmet", name: "Dented Goblin Cap", tint: "#8a8478", desc: "It was a cooking pot once. Goblins wear whatever stops a thrown rock." },
      { kind: "leather_armor", name: "Goblin Hide Jerkin", tint: "#8a6a40", desc: "Boar hide sewn with gut. The goblin before this one left the hole in the back." },
      { kind: "dagger", name: "Goblin Shiv", tint: "#9a8a6a", desc: "Goblins can't forge steel, so they steal a broken sword and grind what is left of it back to an edge." },
      { kind: "sword", name: "Raider's Chopper", tint: "#8a8f86", desc: "A woodcutter's blade on a new handle. Someone in Kelowna will be missing it." },
    ],
  },
  goblin_archer: {
    chance: 1,
    pieces: [
      GOBLIN_BOOTS, GOBLIN_NECKLACE,
      { kind: "bow", name: "Goblin Shortbow", tint: "#7f8a4a", desc: "Strung with wolf gut. The archer cut a notch in it for every hit. There are three." },
      { kind: "leather_helmet", name: "Goblin Archer's Hood", tint: "#5f7040", desc: "Daylight hurts a goblin's eyes, so their archers shoot from under a hood." },
      { kind: "ring", name: "Bone Thumb Ring", tint: "#d8d0b8", desc: "Goblin archers wear one on the draw thumb so the string doesn't take the skin off." },
    ],
  },
  skeleton: {
    chance: 1,
    pieces: [
      { kind: "sword", name: "Rusted Grave Sword", tint: "#9a6a4a", desc: "Buried in a soldier's hands. When the soldier got up again, it was still in them." },
      { kind: "plate_helmet", name: "Cracked Burial Helm", tint: "#8a8478", desc: "The crack is how the owner died. They have gone on wearing it regardless." },
      { kind: "plate_armor", name: "Grave-Worn Hauberk", tint: "#8a7462", desc: "The Hollow King's guard were buried in their mail. The rust is most of what holds it together." },
      { kind: "plate_boots", name: "Barrow Greaves", tint: "#7a746a", desc: "Full of dry earth. The soldier had not bothered to empty them." },
      { kind: "ring", name: "Tarnished Burial Ring", tint: "#a89a6a", desc: "Put on a finger at a funeral. There is a name inside, worn too smooth to read." },
    ],
  },
  skeleton_mage: {
    chance: 1,
    pieces: [
      { kind: "staff", name: "Bone-Topped Staff", tint: "#cfc8b0", desc: "An acolyte's staff. The knuckle at the top belonged to the acolyte before." },
      { kind: "cloth_helmet", name: "Moth-Eaten Cowl", tint: "#5a4a6e", desc: "The Hollow King's acolytes swore never to show their faces. This one no longer has one to show." },
      { kind: "cloth_armor", name: "Tattered Grave Robe", tint: "#6a5a7e", desc: "Stitched with prayers for a long rest. They didn't take." },
      { kind: "accessory", name: "Acolyte's Cracked Amulet", tint: "#8e6fce", desc: "It held the spell that woke its wearer. It cracked when you put them down again." },
    ],
  },
  slime: {
    chance: 0.4,
    pieces: [
      { kind: "ring", name: "Gel-Etched Ring", tint: "#7fc08a", desc: "The slime had swallowed somebody's ring. Weeks inside it have eaten the pattern smooth." },
      { kind: "leather_boots", name: "Half-Digested Boots", tint: "#6a7a4a", desc: "The slime went over a sleeping traveller's camp and had only got as far as the laces." },
    ],
  },
  spider: {
    chance: 0.4,
    pieces: [
      { kind: "accessory", name: "Silk-Wrapped Charm", tint: "#d0d0dc", desc: "Cut out of a cocoon in the web. Whoever wore it isn't going to ask for it back." },
      { kind: "cloth_boots", name: "Cocooned Slippers", tint: "#c0c0d0", desc: "Spun right over by the spider. They were on somebody at the time." },
    ],
  },
  giant_spider: {
    chance: 0.6,
    pieces: [
      { kind: "accessory", name: "Silk-Wrapped Charm", tint: "#d0d0dc", desc: "Cut out of a cocoon in the web. Whoever wore it isn't going to ask for it back." },
      { kind: "leather_armor", name: "Cocooned Jerkin", tint: "#b8a8b8", desc: "A hunter's coat, still in its silk. The Dread Weaver was keeping what was in it for later." },
    ],
  },
  wisp: {
    chance: 0.4,
    pieces: [
      { kind: "accessory", name: "Wisp-Lit Pendant", tint: "#8ee0d8", desc: "Wisps gather around things the dead were fond of. This one was still warm." },
      { kind: "cloth_helmet", name: "Mourner's Circlet", tint: "#a8d8d0", desc: "Left on a grave in the marsh. The wisp had been going round and round it." },
    ],
  },
  treant: {
    chance: 0.6,
    pieces: [
      { kind: "sword", name: "Rootbound Sword", tint: "#7a8a5a", desc: "Somebody left it in the trunk years ago, and the treant grew around it." },
      { kind: "staff", name: "Living Branch", tint: "#6f8a3c", desc: "A limb of the treant itself. It hasn't noticed that it came off." },
    ],
  },
  great_ape: {
    chance: 0.5,
    pieces: [
      { kind: "plate_helmet", name: "Ape's Trophy Helm", tint: "#8a949e", desc: "Great apes take shiny things from travellers and wear them. This one had bent the helm to fit, and then bent it back." },
      { kind: "ring", name: "Ape's Keepsake", tint: "#e0bf6a", desc: "Found in its fist. It had been carrying the ring for so long that the gold is worn thin." },
    ],
  },
};

// One of a creature's pieces, leaning towards what the class can use.
function pickWornGear(enemyId, classId) {
  const classGear = CLASS_GEAR[classId] || ANY_CLASS_GEAR;
  const { pieces } = WORN_GEAR[enemyId];
  const fit = ({ kind }) => (classGear.weapon[kind] ?? classGear.style[GEAR_KINDS[kind].style] ?? 50) + 10;
  return pieces[rollWeighted(Object.fromEntries(pieces.map((piece, i) => [i, fit(piece)])))];
}

// chance of one piece of gear, chance of a second, and the odds per rarity.
// Ordinary creatures drop what they wore; elites and bosses hoard anything.
const GEAR_DROPS = {
  normal: { chance: 0.12, second: 0, rarity: { common: 58, uncommon: 31, rare: 9, epic: 2 } },
  elite: { chance: 0.65, second: 0, rarity: { uncommon: 50, rare: 37, epic: 11, legendary: 2 } },
  boss: { chance: 1, second: 0.5, rarity: { rare: 54, epic: 34, legendary: 12 } },
};

// The Loot rarity setting. `gear` multiplies how often gear drops, and `luck`
// multiplies a rarity's odds once for every step it is above common.
const LOOT_RARITY = {
  normal: { label: "Normal", gear: 1, luck: 1 },
  good: { label: "Good", gear: 1.5, luck: 1.6 },
  very_good: { label: "Very good", gear: 2, luck: 2.4 },
  amazing: { label: "Amazing", gear: 3, luck: 3.5 },
};

// GEAR_DROPS for one rank with the setting applied; `min` leaves out every
// rarity below it.
function gearOdds(rank, min = "common") {
  const { gear, luck } = LOOT_RARITY[GameSettings.lootRarity];
  const table = GEAR_DROPS[rank];
  const kept = Object.entries(table.rarity).filter(([id]) => RARITIES[id].rank >= RARITIES[min].rank);
  return {
    chance: Math.min(1, table.chance * gear),
    second: Math.min(1, table.second * gear),
    rarity: Object.fromEntries(kept.map(([id, weight]) => [id, weight * luck ** RARITIES[id].rank])),
  };
}

function lootRank(monster) {
  const { rank, finalBoss } = monster.enemy;
  if (GEAR_DROPS[rank] && rank !== "normal") return rank;
  return monster.isBoss || finalBoss ? "boss" : "normal";
}

// What a defeated monster leaves behind: its enemy.drops table of
// { item, chance, min?, max? }, materials for its species and rank, and gear
// of about its own level.
function rollMonsterLoot(state, monster) {
  const { enemy } = monster;
  const rank = lootRank(monster);
  const own = enemy.drops || [];
  const extra = (SPECIES_MATERIALS[enemy.id] || []).filter((m) => !own.some((d) => d.item === m.item));
  const drops = [];
  for (const d of [...own, ...extra, ...RANK_MATERIALS[rank]]) {
    if (!ITEMS[d.item] || Math.random() >= d.chance) continue;
    const min = d.min || 1, max = d.max || min;
    const qty = min + Math.floor(Math.random() * (max - min + 1));
    const same = drops.find((e) => e.item === d.item);
    if (same) same.qty += qty;
    else drops.push({ item: d.item, qty });
  }

  const seeds = rollMonsterSeeds(enemy);
  if (seeds) drops.push(seeds);

  const table = gearOdds(rank);
  const wears = rank === "normal" && WORN_GEAR[enemy.id];
  const chance = rank === "normal" ? (wears ? table.chance * wears.chance : 0) : table.chance;
  const pieces = Math.random() < chance ? 1 + (Math.random() < table.second ? 1 : 0) : 0;
  for (let i = 0; i < pieces; i++) {
    const level = Math.max(1, (enemy.level || state.player.level) + Math.floor(Math.random() * 3) - 1);
    const item = createGearItem({ level, rarity: rollWeighted(table.rarity), classId: state.player.class, worn: wears ? pickWornGear(enemy.id, state.player.class) : undefined });
    drops.push({ item, qty: 1 });
  }
  return drops;
}

// --- corpses ---------------------------------------------------------------

const RARE_CORPSE_DESPAWN_MS = 600000;

let corpseSeq = 0;

function allCorpses(state) {
  return [state, ...Object.values(state.locationStore)].flatMap((bundle) => bundle.corpses || []);
}

// The counter restarts with the page while saved corpses keep their ids, so
// it always skips past every id still in the world.
function nextCorpseId(state) {
  const taken = allCorpses(state).map((c) => Number(String(c.id).replace("corpse", "")) || 0);
  corpseSeq = Math.max(corpseSeq, ...taken) + 1;
  return `corpse${corpseSeq}`;
}

// A save can predate unique ids, or hold items the game no longer has.
GameEvents.on("gameLoaded", (state) => {
  const known = (e) => ITEMS[e.item];
  for (const bundle of [state, ...Object.values(state.locationStore)]) {
    for (const c of bundle.corpses) c.items = c.items.filter(known);
    bundle.corpses = bundle.corpses.filter((c) => c.items.length);
    for (const o of bundle.placedObjects) if (o.contents) o.contents = o.contents.filter(known);
  }
  allCorpses(state).forEach((c, i) => { c.id = `corpse${i + 1}`; });
});

function spawnCorpse(state, pixelX, pixelY, items, label) {
  if (!items.length) return;
  const corpse = {
    id: nextCorpseId(state),
    x: pixelX,
    y: pixelY,
    items,
    label,
    spawnedAt: gameNow(),
  };
  state.corpses.push(corpse);
  const prize = corpsePrize(corpse);
  if (rarityOf(prize.item).rank < 2) return;
  playSound("loot_rare");
  logEvent(state, `${rarityOf(prize.item).label} drop: ${ITEMS[prize.item].name}!`, "loot");
}

// The rarest thing on a corpse.
function corpsePrize(corpse) {
  return corpse.items.reduce((best, e) => (rarityOf(e.item).rank > rarityOf(best.item).rank ? e : best));
}

function updateCorpseDespawn(state) {
  const now = gameNow();
  state.corpses = state.corpses.filter((c) => {
    const rare = c.items.length > 0 && rarityOf(corpsePrize(c).item).rank >= 2;
    return now - c.spawnedAt < (rare ? RARE_CORPSE_DESPAWN_MS : CORPSE_DESPAWN_MS);
  });
}

function findNearestCorpse(state, px, py, range) {
  let best = null, bestDist = Infinity;
  for (const c of state.corpses) {
    const d = Math.hypot(px - c.x, py - c.y);
    if (d <= range && d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return best;
}

function lootLabel(entry) {
  const name = ITEMS[entry.item].name;
  return entry.qty > 1 ? `${entry.qty} ${name}` : name;
}

function takeLoot(state, corpse, entries) {
  const known = dressGame(state, entries.filter((e) => ITEMS[e.item]));
  for (const e of known) addItem(state, e.item, e.qty);
  corpse.items = corpse.items.filter((e) => !entries.includes(e));
  if (!corpse.items.length) state.corpses = state.corpses.filter((c) => c !== corpse);
  if (!known.length) return;
  playSound("loot");
  showPickups(state, known);
  logEvent(state, `Looted ${known.map(lootLabel).join(", ")}.`, "loot");
}

function lootCorpseAll(state, corpse) {
  takeLoot(state, corpse, corpse.items);
}

const LOOT_PANEL = { x: 210, y: 140, w: 380, h: 320 };
const LOOT_GRID = { key: "lootSlots", x: LOOT_PANEL.x + 19, y: LOOT_PANEL.y + 52, cols: 6, rows: 3, size: 50, gap: 7 };

function openCorpseLoot(state, corpse) {
  const p = state.player;
  if (Math.hypot(p.pixelX + TILE_SIZE / 2 - corpse.x, p.pixelY + TILE_SIZE / 2 - corpse.y) > TILE_SIZE * INTERACT_CLICK_RANGE) {
    flashWorld(state, "Too far away to loot.", 1000);
    return;
  }
  state.mode = "CORPSE_LOOT";
  state.lootTarget = corpse.id;
  state.lootCursor = 0;
  resetGrid(state, LOOT_GRID);
}

function getLootTargetCorpse(state) {
  return state.corpses.find((c) => c.id === state.lootTarget) || null;
}

function closeCorpseLoot(state) {
  state.mode = "OVERWORLD";
  state.lootTarget = null;
}

function updateCorpseLoot(state) {
  const corpse = getLootTargetCorpse(state);
  if (!corpse || Input.cancelPressed() || Input.menuPressed()) {
    closeCorpseLoot(state);
    return;
  }
  if (clickedItemButton(state) === "takeAll" || Input.wasPressed("Space")) {
    lootCorpseAll(state, corpse);
    closeCorpseLoot(state);
    return;
  }
  // Nothing here can be wasted by a stray click, so one is enough.
  const hit = gridSlotAt(state, LOOT_GRID, Input.clickPos);
  Input.clickPos = null;
  const { cursor, act } = updateItemGrid(state, LOOT_GRID, corpse.items, state.lootCursor || 0);
  state.lootCursor = cursor;
  const entry = corpse.items[hit ? hit.idx : act];
  if (entry) takeLoot(state, corpse, [entry]);
  if (!corpse.items.length) closeCorpseLoot(state);
}

function renderCorpseLoot(ctx, state, canvasW, canvasH) {
  const corpse = getLootTargetCorpse(state);
  const { x, y, w, h } = LOOT_PANEL;
  beginItemScreen(state);
  ctx.fillStyle = "rgba(6,10,8,0.94)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#e8c97a";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  drawPixelFrameCorners(ctx, x, y, w, h, 12, "#e8c97a");
  ctx.fillStyle = "#e8c97a";
  drawItemLabel(ctx, corpse ? corpse.label : "Corpse", x + 20, y + 32, w - 40, 16, true);
  if (!corpse) return;

  renderItemGrid(ctx, state, LOOT_GRID, corpse.items, state.lootCursor || 0, {
    slotOptions: () => ({ upgradeFor: state.player }),
  });
  itemButton(ctx, state, "takeAll", "Take All (Space)", x + 20, y + h - 66, w - 40, 32, { px: 14 });
  ctx.fillStyle = "#8a9a8a";
  drawItemLabel(ctx, "Enter or a click takes just that one. Esc leaves the rest.", x + 20, y + h - 14, w - 40, 11);
  drawItemTooltip(ctx, state);
}

// ---------------------------------------------------------------------------
// Right-click a placed object -> "Store <item>?" confirm - accepting removes
// it from the world and returns it to the inventory.
// ---------------------------------------------------------------------------

// Only things the player can carry and put down again. `fixed` marks the
// inn's own furniture, which stays even where a look-alike is placeable.
function canStoreObject(obj) {
  return !obj.fixed && !!ITEMS[obj.type] && ITEMS[obj.type].type === "placeable";
}

function openStorePrompt(state, obj) {
  if (!canStoreObject(obj)) {
    flashWorld(state, "That isn't something you can pack up.", 1200);
    return;
  }
  state.storePrompt = { x: obj.x, y: obj.y, type: obj.type };
}

function getStorePromptObject(state) {
  const sp = state.storePrompt;
  if (!sp) return null;
  return state.placedObjects.find((o) => o.x === sp.x && o.y === sp.y && o.type === sp.type) || null;
}

function overlapsTile(entity, x, y, radius) {
  const cx = entity.pixelX + TILE_SIZE / 2, cy = entity.pixelY + TILE_SIZE / 2;
  const nearX = Math.max(x * TILE_SIZE, Math.min(cx, (x + 1) * TILE_SIZE));
  const nearY = Math.max(y * TILE_SIZE, Math.min(cy, (y + 1) * TILE_SIZE));
  return Math.hypot(cx - nearX, cy - nearY) < radius;
}

// Why an object can't be packed up right now, or null.
function storeRefusal(state, obj) {
  if (obj.contents && obj.contents.length > 0) return `Empty the ${ITEMS[obj.type].name.toLowerCase()} before storing it.`;
  if (obj.type !== "bridge") return null;
  if (overlapsTile(state.player, obj.x, obj.y, PLAYER_RADIUS)) return "Step off the bridge before storing it.";
  const others = [...state.monsters, ...state.animals];
  return others.some((e) => overlapsTile(e, obj.x, obj.y, MONSTER_RADIUS)) ? "Something is standing on the bridge." : null;
}

function confirmStorePrompt(state) {
  const obj = getStorePromptObject(state);
  state.storePrompt = null;
  if (!obj || !canStoreObject(obj)) return;
  const refusal = storeRefusal(state, obj);
  if (refusal) {
    flashWorld(state, refusal, 1500);
    return;
  }
  state.placedObjects = state.placedObjects.filter((o) => o !== obj);
  gainItems(state, [{ item: obj.type, qty: 1 }]);
  let text = `Stored ${ITEMS[obj.type].name}.`;
  if (obj.type === "basic_trap" && obj.loaded) {
    collectTrappedRabbit(state);
    text += " There was a rabbit in it!";
  }
  flashWorld(state, text);
  logEvent(state, text, "info");
}

function updateStorePrompt(state) {
  const { x, y } = state.storePrompt;
  const outOfReach = chebyshevDist(x, y, state.player.tileX, state.player.tileY) > INTERACT_CLICK_RANGE;
  if (Input.cancelPressed() || outOfReach || !getStorePromptObject(state)) {
    state.storePrompt = null;
    return;
  }
  if (Input.clickPos) {
    const hit = (state.uiHitboxes.storePromptButtons || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (hit) {
      if (hit.action === "confirm") confirmStorePrompt(state);
      else state.storePrompt = null;
      Input.clickPos = null;
    }
  }
}

function renderStorePrompt(ctx, state, canvasW, canvasH) {
  const sp = state.storePrompt;
  if (!sp) return;
  const itemName = ITEMS[sp.type] ? ITEMS[sp.type].name : sp.type;
  const w = 300, h = 110;
  const x = (canvasW - w) / 2, y = (canvasH - h) / 2;
  ctx.fillStyle = "rgba(6,10,8,0.96)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#e8c97a";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  drawPixelFrameCorners(ctx, x, y, w, h, 10, "#e8c97a");

  ctx.fillStyle = "#f2f2ec";
  setFont(ctx, 13);
  ctx.textAlign = "center";
  drawItemText(ctx, `Do you want to store the ${itemName}?`, x + w / 2, y + 32, w - 30, 18, 2);
  ctx.textAlign = "left";

  state.uiHitboxes.storePromptButtons = [];
  const btnY = y + h - 40, btnW = (w - 40) / 2, btnH = 28;
  [["confirm", "Yes"], ["cancel", "No"]].forEach(([action, label], i) => {
    const bx = x + 16 + i * (btnW + 8);
    ctx.fillStyle = action === "confirm" ? "rgba(124,214,138,0.2)" : "rgba(200,80,80,0.18)";
    ctx.fillRect(bx, btnY, btnW, btnH);
    ctx.strokeStyle = action === "confirm" ? "#7cd68a" : "#c94f4f";
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, btnY, btnW, btnH);
    ctx.fillStyle = "#f2f2ec";
    ctx.font = "13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, bx + btnW / 2, btnY + btnH / 2 + 4);
    state.uiHitboxes.storePromptButtons.push({ action, x: bx, y: btnY, w: btnW, h: btnH });
  });
  ctx.textAlign = "left";
}

// A pillar of light over a corpse holding something rare or better, so it can
// be spotted from across the screen.
function drawLootBeam(ctx, cx, cy, rarity) {
  const pulse = 0.75 + Math.sin(performance.now() / 260) * 0.25;
  const height = 74 + rarity.rank * 16;
  ctx.save();
  for (const [halfW, alpha] of [[14, 0.25], [9, 0.45], [4, 0.8]]) {
    const beam = ctx.createLinearGradient(0, cy + 6, 0, cy - height);
    beam.addColorStop(0, rarity.color);
    beam.addColorStop(1, `${rarity.color}00`);
    ctx.globalAlpha = alpha * pulse;
    ctx.fillStyle = beam;
    ctx.fillRect(Math.round(cx) - halfW, cy - height, halfW * 2, height + 6);
  }
  ctx.globalAlpha = 0.45 * pulse;
  ctx.fillStyle = rarity.color;
  ctx.fillRect(Math.round(cx) - 20, cy + 2, 40, 8);
  ctx.fillRect(Math.round(cx) - 12, cy - 2, 24, 16);
  // sparks drifting up the light
  for (let i = 0; i < 4; i++) {
    const t = (performance.now() / 1400 + i / 4) % 1;
    ctx.globalAlpha = (1 - t) * 0.9;
    ctx.fillRect(Math.round(cx + Math.sin(i * 2.3 + t * 5) * 8) - 1, Math.round(cy - t * height * 0.8), 3, 3);
  }
  ctx.restore();
}

// Small carcass sprite (crossed bones over a dark patch) drawn at a corpse's
// position, plus its "Loot" popup when the player is close enough.
function drawCorpse(ctx, state, corpse) {
  const cx = corpse.x, cy = corpse.y;
  const prize = corpsePrize(corpse);
  const rarity = rarityOf(prize.item);
  if (rarity.rank >= 2) drawLootBeam(ctx, cx, cy, rarity);
  const age = gameNow() - corpse.spawnedAt;
  const fadeIn = Math.min(1, age / 200);
  ctx.save();
  ctx.globalAlpha = fadeIn;
  ctx.fillStyle = "rgba(20,14,10,0.55)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 6, 14, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#e8dfc9";
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 9, cy - 2);
  ctx.lineTo(cx + 9, cy + 8);
  ctx.moveTo(cx + 9, cy - 2);
  ctx.lineTo(cx - 9, cy + 8);
  ctx.stroke();
  ctx.restore();

  const p = state.player;
  const pcx = p.pixelX + TILE_SIZE / 2, pcy = p.pixelY + TILE_SIZE / 2;
  if (Math.hypot(pcx - cx, pcy - cy) <= CORPSE_LOOT_RANGE) {
    const rect = drawForageStylePrompt(ctx, cx, cy - 22, "Loot (Enter)");
    state.uiHitboxes.lootButtons.push({ corpseId: corpse.id, x: rect.x - Camera.x, y: rect.y - Camera.y, w: rect.w, h: rect.h });
  }
  if (rarity.rank >= 2) {
    drawOverhead(ctx, (c) => drawLabel(c, ITEMS[prize.item].name, cx, cy - 48, rarity.color, "bold 12px 'Segoe UI', sans-serif"));
  }
  state.uiHitboxes.corpseHitboxes.push({ corpseId: corpse.id, x: cx - Camera.x - 16, y: cy - Camera.y - 16, w: 32, h: 32 });
}

registerMode("CORPSE_LOOT", { update: updateCorpseLoot, render: renderCorpseLoot });
