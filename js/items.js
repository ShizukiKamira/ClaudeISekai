// ---------------------------------------------------------------------------
// Items, recipes, shop stock, and inventory add/remove
// ---------------------------------------------------------------------------

const ITEMS = {
  potion: {
    name: "Potion",
    desc: "Restores 30 HP. Leaves behind an Empty Flask you can refill with water.",
    type: "consumable",
    category: "items",
    heal: 30,
    value: 15,
    leavesFlask: true,
  },
  hi_potion: {
    name: "Hi-Potion",
    desc: "Restores 80 HP. Leaves behind an Empty Flask you can refill with water.",
    type: "consumable",
    category: "items",
    heal: 80,
    value: 45,
    leavesFlask: true,
  },
  ether: {
    name: "Ether",
    desc: "Restores 20 MP. Leaves behind an Empty Flask you can refill with water.",
    type: "consumable",
    category: "items",
    restoreMp: 20,
    value: 20,
    leavesFlask: true,
  },
  gold: { name: "Gold", desc: "Currency of no world in particular.", type: "currency", category: "misc" },
  iron_sword: {
    name: "Iron Sword",
    desc: "A well-balanced blade. +6 ATK.",
    type: "weapon",
    category: "weapons",
    atkBonus: 6,
    value: 60,
    weaponKind: "sword",
  },
  wooden_staff: {
    name: "Wooden Staff",
    desc: "A simple staff, humming faintly with latent magic. +2 ATK.",
    type: "weapon",
    category: "weapons",
    atkBonus: 2,
    value: 25,
    weaponKind: "staff",
  },
  bronze_sword: {
    name: "Bronze Sword",
    desc: "A well-worn bronze blade, dependable in a fight. +4 ATK.",
    type: "weapon",
    category: "weapons",
    atkBonus: 4,
    value: 40,
    weaponKind: "sword",
  },
  magic_staff_1: {
    name: "Magic Staff I",
    desc: "A staff inscribed with novice glyphs. +6 ATK.",
    type: "weapon",
    category: "weapons",
    atkBonus: 6,
    value: 70,
    weaponKind: "staff",
  },
  short_bow: {
    name: "Short Bow",
    desc: "A light hunting bow that fires as fast as you can draw. +3 ATK.",
    type: "weapon",
    category: "weapons",
    atkBonus: 3,
    value: 35,
    weaponKind: "bow",
  },
  hunter_bow: {
    name: "Hunter's Bow",
    desc: "A recurve bow with a heavy draw. +6 ATK.",
    type: "weapon",
    category: "weapons",
    atkBonus: 6,
    value: 65,
    weaponKind: "bow",
  },
  traveler_charm: {
    name: "Traveler's Charm",
    desc: "A charm worn smooth by travelers before you. +3 DEF.",
    type: "accessory",
    category: "accessories",
    defBonus: 3,
    value: 50,
  },
  wolf_dagger: {
    name: "Wolf Fang Dagger",
    desc: "A quick blade carved around a Shade Wolf's fang. +7 ATK. Crafting Table only.",
    type: "weapon",
    category: "weapons",
    atkBonus: 7,
    value: 55,
    weaponKind: "dagger",
  },
  slime_gel: {
    name: "Slime Gel",
    desc: "Cool, faintly glowing residue. Useful to alchemists, apparently.",
    type: "material",
    category: "ingredients",
    value: 5,
  },
  wolf_fang: {
    name: "Wolf Fang",
    desc: "A sharp fang from a Shade Wolf. Still faintly warm.",
    type: "material",
    category: "ingredients",
    value: 8,
  },
  old_locket: {
    name: "Old Locket",
    desc: "A tarnished locket, warm to the touch. It isn't yours, and yet it feels familiar.",
    type: "misc",
    category: "misc",
    value: 20,
  },
  stick: {
    name: "Stick",
    desc: "A dry branch. Useful for crafting.",
    type: "material",
    category: "ingredients",
    value: 2,
  },
  flint: {
    name: "Flint",
    desc: "A sharp shard of flint, good for striking a spark.",
    type: "material",
    category: "ingredients",
    value: 4,
  },
  campfire: {
    name: "Campfire",
    desc: "A portable campfire kit. Select it here to place it on the ground in front of you. Rest at a lit campfire at night to skip to morning.",
    type: "placeable",
    category: "misc",
    value: 15,
  },
  log: {
    name: "Log",
    desc: "A sturdy length of timber, chopped from a tree.",
    type: "material",
    category: "ingredients",
    value: 6,
  },
  stone: {
    name: "Stone",
    desc: "A chunk of solid rock, mined from a boulder.",
    type: "material",
    category: "ingredients",
    value: 4,
  },
  iron_ore: {
    name: "Iron Ore",
    desc: "Raw ore veined with iron. Needs smelting to be of much use.",
    type: "material",
    category: "ingredients",
    value: 12,
  },
  copper_ore: {
    name: "Copper Ore",
    desc: "Raw ore veined with copper. Needs smelting to be of much use.",
    type: "material",
    category: "ingredients",
    value: 9,
  },
  axe: {
    name: "Axe",
    desc: "A sturdy axe. Carrying one lets you chop down trees for logs and sticks.",
    type: "tool",
    category: "misc",
    value: 35,
  },
  pickaxe: {
    name: "Pickaxe",
    desc: "A sturdy pickaxe. Carrying one lets you mine boulders for stone and ore.",
    type: "tool",
    category: "misc",
    value: 45,
  },
  bridge: {
    name: "Bridge",
    desc: "A set of planks and rope. Select it here, then face a water tile to lay a crossing.",
    type: "placeable",
    category: "misc",
    value: 20,
  },
  furnace: {
    name: "Furnace",
    desc: "A makeshift stone furnace. Press Enter to smelt ore into ingots. Hold Enter with a Pickaxe to break it back down.",
    type: "placeable",
    category: "misc",
    value: 30,
  },
  iron_ingot: {
    name: "Iron Ingot",
    desc: "A refined bar of iron, smelted from ore.",
    type: "material",
    category: "ingredients",
    value: 20,
  },
  copper_ingot: {
    name: "Copper Ingot",
    desc: "A refined bar of copper, smelted from ore.",
    type: "material",
    category: "ingredients",
    value: 16,
  },
  crafting_table: {
    name: "Crafting Table",
    desc: "A sturdy workbench. Being near one unlocks more advanced recipes.",
    type: "placeable",
    category: "misc",
    value: 10,
  },
  healing_herb: {
    name: "Healing Herb",
    desc: "A fragrant herb with mild restorative properties. Grows in patches throughout the forest.",
    type: "material",
    category: "ingredients",
    value: 6,
  },
  moonleaf: {
    name: "Moonleaf",
    desc: "A pale, faintly luminous leaf that only grows in shaded corners of the wood. Potent in alchemy.",
    type: "material",
    category: "ingredients",
    value: 14,
  },
  basic_trap: {
    name: "Basic Trap",
    desc: "A simple snare. Select it here to place it in tall grass - a rabbit that wanders close may get caught. Press Enter to check it.",
    type: "placeable",
    category: "misc",
    value: 18,
  },
  rabbit_meat: {
    name: "Rabbit Meat",
    desc: "A cut of rabbit meat from a trap. Restores 35 Hunger.",
    type: "consumable",
    category: "items",
    restoreHunger: 35,
    value: 12,
  },
  fishing_rod: {
    name: "Fishing Rod",
    desc: "A simple rod and line. Carrying one lets you fish any lake or pond - click the water in front of you to cast.",
    type: "tool",
    category: "misc",
    value: 40,
  },
  fish_small: {
    name: "Small Fish",
    desc: "A modest catch. Restores 15 Hunger.",
    type: "consumable",
    category: "items",
    restoreHunger: 15,
    value: 15,
  },
  fish_medium: {
    name: "Medium Fish",
    desc: "A decent-sized catch. Restores 25 Hunger.",
    type: "consumable",
    category: "items",
    restoreHunger: 25,
    value: 35,
  },
  fish_large: {
    name: "Large Fish",
    desc: "A hefty catch. Restores 35 Hunger.",
    type: "consumable",
    category: "items",
    restoreHunger: 35,
    value: 70,
  },
  fish_extra_large: {
    name: "Extra Large Fish",
    desc: "An impressive catch, worth showing off. Restores 45 Hunger.",
    type: "consumable",
    category: "items",
    restoreHunger: 45,
    value: 150,
  },
  fish_golden: {
    name: "Golden Fish",
    desc: "A shimmering, legendary catch. Far too precious to eat - sells for 1000 gold.",
    type: "misc",
    category: "misc",
    // The shop sells items back at half their `value`, so this is set to
    // 2000 to land on the requested 1000-gold sell price.
    value: 2000,
  },
  chest: {
    name: "Chest",
    desc: "A sturdy wooden chest. Select it here to place it, then press Enter to store and retrieve items.",
    type: "placeable",
    category: "misc",
    value: 20,
  },
  berry: {
    name: "Berries",
    desc: "A handful of wild berries. Restores 10 Hunger and 5 Thirst.",
    type: "consumable",
    category: "items",
    restoreHunger: 10,
    restoreThirst: 5,
    value: 5,
  },
  empty_flask: {
    name: "Empty Flask",
    desc: "A glass flask, empty after you drank the potion inside. Face a lake or pond and interact to fill it with water, or hand it over as the bottle a Crafting Table potion recipe needs.",
    type: "tool",
    category: "misc",
    value: 10,
  },
  sand: {
    name: "Sand",
    desc: "Fine, pale sand. Fired in a furnace, three scoops make a new Empty Flask.",
    type: "material",
    category: "ingredients",
    value: 2,
  },
  dirty_water: {
    name: "Dirty Water",
    desc: "Unfiltered water scooped from a lake. Restores 30 Thirst, but has a chance of poisoning you.",
    type: "consumable",
    category: "items",
    restoreThirst: 30,
    poisonChance: 0.3,
    value: 4,
  },
  purified_water: {
    name: "Purified Water",
    desc: "Water boiled clean over a furnace. Restores 50 Thirst with no risk.",
    type: "consumable",
    category: "items",
    restoreThirst: 50,
    value: 10,
  },
};

const CRAFTING_RECIPES = [
  {
    id: "campfire",
    name: "Campfire",
    result: "campfire",
    resultQty: 1,
    ingredients: [
      { item: "stick", qty: 3 },
      { item: "flint", qty: 1 },
    ],
  },
  {
    id: "axe",
    name: "Axe",
    result: "axe",
    resultQty: 1,
    ingredients: [
      { item: "stick", qty: 2 },
      { item: "flint", qty: 1 },
    ],
  },
  {
    id: "pickaxe",
    name: "Pickaxe",
    result: "pickaxe",
    resultQty: 1,
    ingredients: [
      { item: "stick", qty: 2 },
      { item: "flint", qty: 2 },
    ],
  },
  {
    id: "bridge",
    name: "Bridge",
    result: "bridge",
    resultQty: 1,
    ingredients: [
      { item: "log", qty: 2 },
    ],
  },
  {
    id: "furnace",
    name: "Furnace",
    result: "furnace",
    resultQty: 1,
    ingredients: [
      { item: "stone", qty: 5 },
    ],
  },
  {
    id: "crafting_table",
    name: "Crafting Table",
    result: "crafting_table",
    resultQty: 1,
    altIngredients: [
      [{ item: "log", qty: 1 }],
      [{ item: "stick", qty: 2 }],
    ],
  },
  {
    id: "iron_sword_crafted",
    name: "Iron Sword",
    result: "iron_sword",
    resultQty: 1,
    requiresTable: true,
    ingredients: [
      { item: "iron_ingot", qty: 2 },
      { item: "log", qty: 1 },
    ],
  },
  {
    id: "potion_brew",
    name: "Potion",
    result: "potion",
    resultQty: 1,
    requiresTable: true,
    altIngredients: [
      [{ item: "slime_gel", qty: 2 }, { item: "empty_flask", qty: 1 }],
      [{ item: "healing_herb", qty: 3 }, { item: "empty_flask", qty: 1 }],
    ],
  },
  {
    id: "hi_potion_brew",
    name: "Hi-Potion",
    result: "hi_potion",
    resultQty: 1,
    requiresTable: true,
    altIngredients: [
      [{ item: "slime_gel", qty: 2 }, { item: "wolf_fang", qty: 1 }, { item: "empty_flask", qty: 1 }],
      [{ item: "healing_herb", qty: 2 }, { item: "moonleaf", qty: 1 }, { item: "empty_flask", qty: 1 }],
    ],
  },
  {
    id: "ether_brew",
    name: "Ether",
    result: "ether",
    resultQty: 1,
    requiresTable: true,
    ingredients: [
      { item: "moonleaf", qty: 2 },
      { item: "empty_flask", qty: 1 },
    ],
  },
  {
    id: "wolf_dagger_crafted",
    name: "Wolf Fang Dagger",
    result: "wolf_dagger",
    resultQty: 1,
    requiresTable: true,
    ingredients: [
      { item: "wolf_fang", qty: 2 },
      { item: "stick", qty: 1 },
    ],
  },
  {
    id: "basic_trap_crafted",
    name: "Basic Trap",
    result: "basic_trap",
    resultQty: 1,
    requiresTable: true,
    ingredients: [
      { item: "stick", qty: 4 },
      { item: "log", qty: 1 },
    ],
  },
  {
    id: "fishing_rod_crafted",
    name: "Fishing Rod",
    result: "fishing_rod",
    resultQty: 1,
    requiresTable: true,
    ingredients: [
      { item: "stick", qty: 3 },
      { item: "log", qty: 1 },
      { item: "flint", qty: 1 },
    ],
  },
  {
    id: "chest_crafted",
    name: "Chest",
    result: "chest",
    resultQty: 1,
    ingredients: [
      { item: "log", qty: 2 },
    ],
  },
];

const MERCHANT_STOCK = [
  "potion", "hi_potion", "ether", "iron_sword", "bronze_sword", "wooden_staff", "magic_staff_1", "traveler_charm",
  "stick", "flint", "log", "stone", "iron_ore", "copper_ore", "axe", "pickaxe", "bridge",
  "furnace", "iron_ingot", "copper_ingot", "crafting_table", "basic_trap", "fishing_rod", "chest", "empty_flask",
];

// Named merchant inventories; an NPC opens one with `shop: "<id>"`.
const SHOP_STOCKS = {
  general: MERCHANT_STOCK,
};

const ITEM_CATEGORIES = [
  { id: "weapons", label: "Weapons" },
  { id: "items", label: "Items" },
  { id: "accessories", label: "Accessories" },
  { id: "ingredients", label: "Ingredients" },
  { id: "misc", label: "Misc" },
];

function addItem(state, itemId, qty) {
  if (qty <= 0) return;
  if (itemId === "gold") {
    state.player.gold += qty;
    GameEvents.emit("goldGained", state, { amount: qty });
    return;
  }
  const inv = state.player.inventory;
  const existing = inv.find((i) => i.item === itemId);
  if (existing) existing.qty += qty;
  else inv.push({ item: itemId, qty });
  GameEvents.emit("itemGained", state, { item: itemId, qty });
}

// Takes up to qty of an item from the inventory, clearing any equipment or
// hotbar slot that pointed at the last one. Returns how many were removed.
function removeItem(state, itemId, qty = 1) {
  const p = state.player;
  const entry = p.inventory.find((i) => i.item === itemId);
  if (!entry) return 0;
  const removed = Math.min(qty, entry.qty);
  entry.qty -= removed;
  if (entry.qty <= 0) {
    p.inventory = p.inventory.filter((i) => i !== entry);
    onItemDepleted(state, itemId);
  }
  return removed;
}

// Runs whenever the player no longer carries any of an item, however it left.
function onItemDepleted(state, itemId) {
  const p = state.player;
  if (p.weapon === itemId) p.weapon = null;
  if (p.accessory === itemId) p.accessory = null;
}
