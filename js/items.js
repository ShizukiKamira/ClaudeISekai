// ---------------------------------------------------------------------------
// Items, recipes, shop stock, and inventory add/remove. Randomly generated
// gear is registered into ITEMS too - see gear.js.
// ---------------------------------------------------------------------------

// Fields shared by every item: name, desc, type, category, value (what a shop
// charges), sell? (what it pays, when that isn't half the value), rarity?.
// Equipment adds slot, ilvl, atkBonus/defBonus, stats { statKey: amount } and,
// for weapons, weaponKind. No recipe may turn shop goods into a profit.

const ITEMS = {
  potion: {
    name: "Low Quality Healing Potion",
    desc: "Cloudy, with bits in. It stops the bleeding.",
    type: "consumable",
    category: "items",
    heal: 30,
    value: 15,
    leavesFlask: true,
  },
  hi_potion: {
    name: "Mid Quality Healing Potion",
    desc: "Strained twice, with a peppery kick.",
    type: "consumable",
    category: "items",
    heal: 80,
    value: 45,
    leavesFlask: true,
  },
  ether: {
    name: "Low Quality Mana Potion",
    desc: "Cold and faintly luminous. It hums on the tongue.",
    type: "consumable",
    category: "items",
    restoreMp: 20,
    value: 20,
    leavesFlask: true,
  },
  gold: { name: "Gold", desc: "Currency of no world in particular.", type: "currency", category: "misc" },
  iron_sword: {
    name: "Iron Sword",
    desc: "A well-balanced blade.",
    type: "weapon",
    category: "weapons",
    atkBonus: 6,
    value: 60,
    weaponKind: "sword",
    slot: "weapon",
    ilvl: 2,
  },
  wooden_staff: {
    name: "Wooden Staff",
    desc: "A simple staff, humming faintly with latent magic.",
    type: "weapon",
    category: "weapons",
    atkBonus: 2,
    value: 25,
    weaponKind: "staff",
    slot: "weapon",
    ilvl: 1,
  },
  bronze_sword: {
    name: "Bronze Sword",
    desc: "A well-worn bronze blade, dependable in a fight.",
    type: "weapon",
    category: "weapons",
    atkBonus: 4,
    value: 40,
    weaponKind: "sword",
    slot: "weapon",
    ilvl: 1,
  },
  magic_staff_1: {
    name: "Magic Staff I",
    desc: "A staff inscribed with novice glyphs.",
    type: "weapon",
    category: "weapons",
    atkBonus: 6,
    value: 70,
    weaponKind: "staff",
    slot: "weapon",
    ilvl: 2,
    stats: { magic: 0.03 },
  },
  short_bow: {
    name: "Short Bow",
    desc: "A light hunting bow that fires as fast as you can draw.",
    type: "weapon",
    category: "weapons",
    atkBonus: 3,
    value: 35,
    weaponKind: "bow",
    slot: "weapon",
    ilvl: 1,
  },
  hunter_bow: {
    name: "Hunter's Bow",
    desc: "A recurve bow with a heavy draw.",
    type: "weapon",
    category: "weapons",
    atkBonus: 6,
    value: 65,
    weaponKind: "bow",
    slot: "weapon",
    ilvl: 2,
  },
  traveler_charm: {
    name: "Traveler's Charm",
    desc: "A charm worn smooth by travelers before you.",
    type: "accessory",
    category: "accessories",
    defBonus: 3,
    value: 50,
    slot: "accessory",
    ilvl: 2,
  },
  wolf_dagger: {
    name: "Wolf Fang Dagger",
    desc: "A quick blade carved around a Shade Wolf's fang.",
    type: "weapon",
    category: "weapons",
    atkBonus: 5,
    value: 55,
    weaponKind: "dagger",
    slot: "weapon",
    ilvl: 3,
    stats: { critChance: 0.03 },
    rarity: "uncommon",
  },
  slime_gel: {
    name: "Slime Gel",
    desc: "Cool, faintly glowing residue. Alchemists swear by it.",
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
    desc: "Tarnished, and warm to the touch. It isn't yours, and yet it feels familiar. A jeweller's hand could wake it.",
    rarity: "rare",
    type: "misc",
    category: "misc",
    value: 20,
    quest: true,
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
    desc: "Place it to cook meals, and to sleep beside it until morning.",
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
    desc: "Carrying one lets you chop down trees for logs and sticks.",
    type: "tool",
    category: "misc",
    value: 35,
    sell: 8,
  },
  pickaxe: {
    name: "Pickaxe",
    desc: "Carrying one lets you mine boulders for stone and ore.",
    type: "tool",
    category: "misc",
    value: 45,
    sell: 11,
  },
  bridge: {
    name: "Bridge",
    desc: "Planks and rope. Place it on water to lay a crossing.",
    type: "placeable",
    category: "misc",
    value: 20,
  },
  furnace: {
    name: "Furnace",
    desc: "Place it to smelt ore, boil water and cook. Hold Enter beside it with a Pickaxe to pick it back up.",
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
    desc: "Place it and stand beside it to craft gear and brew potions.",
    type: "placeable",
    category: "misc",
    value: 10,
    sell: 3,
  },
  healing_herb: {
    name: "Healing Herb",
    desc: "A fragrant, mildly restorative herb that grows all over the forest.",
    type: "material",
    category: "ingredients",
    value: 6,
  },
  moonleaf: {
    name: "Moonleaf",
    desc: "A pale, faintly luminous leaf from the shaded corners of the wood.",
    rarity: "uncommon",
    type: "material",
    category: "ingredients",
    value: 14,
  },
  basic_trap: {
    name: "Basic Trap",
    desc: "A simple snare. Place it in tall grass, then check back for a rabbit.",
    type: "placeable",
    category: "misc",
    value: 18,
  },
  rabbit_meat: {
    name: "Rabbit Meat",
    desc: "A lean cut of rabbit. Better roasted over a fire.",
    type: "consumable",
    category: "items",
    restoreHunger: 35,
    value: 12,
  },
  fishing_rod: {
    name: "Fishing Rod",
    desc: "Carrying one lets you fish any lake or pond. Face the water and press F.",
    type: "tool",
    category: "misc",
    value: 40,
    sell: 14,
  },
  fish_small: {
    name: "Small Fish",
    desc: "A modest catch. Better grilled over a fire.",
    type: "consumable",
    category: "items",
    restoreHunger: 15,
    value: 15,
  },
  fish_medium: {
    name: "Medium Fish",
    desc: "A decent-sized catch. Better grilled over a fire.",
    type: "consumable",
    category: "items",
    restoreHunger: 25,
    value: 35,
  },
  fish_large: {
    name: "Large Fish",
    desc: "A hefty catch, big enough for a stew.",
    type: "consumable",
    category: "items",
    restoreHunger: 35,
    value: 70,
  },
  fish_extra_large: {
    name: "Extra Large Fish",
    desc: "An impressive catch, fit for the centre of a feast.",
    type: "consumable",
    category: "items",
    restoreHunger: 45,
    value: 150,
  },
  fish_golden: {
    name: "Golden Fish",
    desc: "A shimmering, legendary catch. Far too precious to eat - merchants pay dearly for one.",
    rarity: "legendary",
    type: "misc",
    category: "misc",
    // The shop sells items back at half their `value`, so this is set to
    // 2000 to land on the requested 1000-gold sell price.
    value: 2000,
  },
  chest: {
    name: "Chest",
    desc: "Place it to store your spare items.",
    type: "placeable",
    category: "misc",
    value: 20,
  },
  berry: {
    name: "Berries",
    desc: "A handful of wild berries, sharp and sweet.",
    type: "consumable",
    category: "items",
    restoreHunger: 10,
    restoreThirst: 5,
    value: 5,
  },
  empty_flask: {
    name: "Empty Flask",
    desc: "Fill it at a well or a lake, stand it out in the rain, or brew a potion into it at a Crafting Table.",
    type: "placeable",
    category: "misc",
    value: 10,
  },
  sand: {
    name: "Sand",
    desc: "Fine, pale sand. Three scoops fired in a furnace make a new flask.",
    type: "material",
    category: "ingredients",
    value: 2,
  },
  dirty_water: {
    name: "Dirty Water",
    desc: "Unfiltered water scooped from a lake. It may well make you sick; boil it first.",
    type: "consumable",
    category: "items",
    restoreThirst: 30,
    poisonChance: 0.3,
    leavesFlask: true,
    value: 11,
  },
  purified_water: {
    name: "Purified Water",
    desc: "Lake water boiled clean over a fire.",
    type: "consumable",
    category: "items",
    restoreThirst: 50,
    leavesFlask: true,
    value: 16,
  },
  fresh_water: {
    name: "Fresh Water", desc: "Rain or well water. Safe to drink as it is.",
    type: "consumable", category: "items", restoreThirst: 50, leavesFlask: true, value: 14,
  },
  wooden_bucket: {
    name: "Wooden Bucket", desc: "Place it under the open sky. It holds 4 drinks of rainwater.",
    type: "placeable", category: "misc", value: 12,
  },
  rain_barrel: {
    name: "Rain Barrel", desc: "Place it under the open sky. It holds 12 drinks of rainwater, about one good shower.",
    type: "placeable", category: "misc", value: 32,
  },

  // --- farming ---
  hoe: {
    name: "Hoe", desc: "Turns grass into soil you can plant in. Use it, then click the ground near you.",
    type: "tool", category: "misc", value: 14,
  },
  watering_can: {
    name: "Watering Can", desc: "Waters 8 plots. Fill it at a well, a lake or a barrel, or hold it out in the rain.",
    type: "tool", category: "misc", value: 30,
  },
  carrot_seeds: {
    name: "Carrot Seeds", desc: "Quick to grow. Found in bushes, and on monsters of the earth.",
    type: "seed", category: "ingredients", value: 4,
  },
  wheat_seeds: {
    name: "Wheat Seeds", desc: "Three sheaves make a loaf. Found in bushes, and on monsters of the earth.",
    type: "seed", category: "ingredients", value: 4,
  },
  potato_seeds: {
    name: "Seed Potatoes", desc: "Slow, dull and filling. Found in bushes, and on monsters of the earth.",
    type: "seed", category: "ingredients", value: 5,
  },
  pumpkin_seeds: {
    name: "Pumpkin Seeds", desc: "They take their time. Rare in bushes, less so on monsters of the earth.",
    type: "seed", category: "ingredients", rarity: "uncommon", value: 14,
  },
  carrot: {
    name: "Carrot", desc: "Pulled this morning, still muddy.",
    type: "consumable", category: "items", restoreHunger: 18, restoreThirst: 4, value: 8,
  },
  wheat: {
    name: "Wheat", desc: "A golden sheaf. Three of them bake into a loaf of bread.",
    type: "material", category: "ingredients", value: 6,
  },
  potato: {
    name: "Potato", desc: "Edible raw, if nobody is looking. Better baked.",
    type: "consumable", category: "items", restoreHunger: 12, value: 9,
  },
  pumpkin: {
    name: "Pumpkin", desc: "Heavier than it looks, and it looks heavy.",
    type: "consumable", category: "items", restoreHunger: 30, restoreThirst: 10, value: 28,
  },

  // --- furniture ---
  chair: { name: "Chair", desc: "Somewhere to sit that isn't the floor.", type: "placeable", category: "misc", value: 10 },
  bench: { name: "Bench", desc: "Room for two, or for one with a long day behind them.", type: "placeable", category: "misc", value: 14 },
  table: { name: "Table", desc: "Comes with a candle. Lights up the room a little.", type: "placeable", category: "misc", value: 18 },
  bed: { name: "Bed", desc: "Sleep in it at night, wherever you put it, and wake in the morning.", type: "placeable", category: "misc", value: 44 },
  cabinet: { name: "Cabinet", desc: "Stores items, like a chest with better manners.", type: "placeable", category: "misc", value: 36 },
  bookshelf: { name: "Bookshelf", desc: "Mostly field guides. One of them is upside down.", type: "placeable", category: "misc", value: 26 },
  weapon_rack: { name: "Weapon Rack", desc: "For the ones you can't bear to sell.", type: "placeable", category: "misc", value: 26 },
  lantern_post: { name: "Lantern Post", desc: "Burns all night, indoors or out.", type: "placeable", category: "misc", value: 26 },
  woven_rug: { name: "Woven Rug", desc: "Lies flat, so you can walk over it.", type: "placeable", category: "misc", passable: true, placeMany: true, value: 20 },
  potted_plant: { name: "Potted Plant", desc: "It leans toward the light, and a little toward you.", type: "placeable", category: "misc", value: 14 },
  wood_fence: { name: "Wooden Fence", desc: "Joins up with its neighbours. Keeps things in, or out.", type: "placeable", category: "misc", placeMany: true, value: 4 },

  // --- crafted equipment ---
  leather_cap: {
    name: "Hide Cap", desc: "Stitched from rough hide. It smells like its last owner.",
    type: "armor", category: "armor", slot: "helmet", style: "leather", ilvl: 1, defBonus: 1, value: 24,
  },
  copper_helm: {
    name: "Copper Helm", desc: "Beaten from a single copper sheet.",
    type: "armor", category: "armor", slot: "helmet", style: "plate", tint: "#c97a4a", ilvl: 2, defBonus: 2, value: 40,
  },
  iron_helm: {
    name: "Iron Helm", desc: "Heavy, plain and hard to argue with.",
    type: "armor", category: "armor", slot: "helmet", style: "plate", ilvl: 4, defBonus: 3, stats: { maxHp: 4 }, value: 84,
  },
  leather_vest: {
    name: "Hide Vest", desc: "Layered hide that turns a glancing claw.",
    type: "armor", category: "armor", slot: "armor", style: "leather", ilvl: 2, defBonus: 2, stats: { maxHp: 5 }, value: 46,
  },
  iron_mail: {
    name: "Iron Mail", desc: "Linked rings over a hide backing.",
    type: "armor", category: "armor", slot: "armor", style: "plate", ilvl: 5, defBonus: 4, stats: { maxHp: 9 }, rarity: "uncommon", value: 150,
  },
  silk_robe: {
    name: "Moonsilk Robe", desc: "Webweaver silk dyed in moonleaf. Spells slide along the weave.",
    type: "armor", category: "armor", slot: "armor", style: "cloth", tint: "#9fb8e0", ilvl: 4, defBonus: 2, stats: { maxMp: 14, magic: 0.03 }, rarity: "uncommon", value: 130,
  },
  leather_boots: {
    name: "Hide Boots", desc: "Soft-soled and quiet.",
    type: "armor", category: "armor", slot: "boots", style: "leather", ilvl: 1, defBonus: 1, stats: { moveSpeed: 0.03 }, value: 30,
  },
  iron_greaves: {
    name: "Iron Greaves", desc: "Every step lands like a promise.",
    type: "armor", category: "armor", slot: "boots", style: "plate", ilvl: 4, defBonus: 2, stats: { moveSpeed: 0.03 }, value: 70,
  },
  copper_ring: {
    name: "Gel-Set Ring", desc: "A copper band holding a bead of hardened slime.",
    type: "ring", category: "accessories", slot: "ring", tint: "#c97a4a", gem: "#59c46b", ilvl: 1, atkBonus: 1, stats: { maxHp: 4 }, value: 28,
  },
  moonleaf_ring: {
    name: "Moonleaf Ring", desc: "A leaf pressed in glass, still glowing.",
    type: "ring", category: "accessories", slot: "ring", tint: "#c97a4a", gem: "#cfe8e0", ilvl: 4, stats: { maxMp: 10, magic: 0.02, mpRegen: 1 }, rarity: "uncommon", value: 90,
  },
  fang_necklace: {
    name: "Fang Necklace", desc: "Proof that you were the better hunter.",
    type: "accessory", category: "accessories", slot: "accessory", gem: "#e8e2d0", ilvl: 3, atkBonus: 1, stats: { critChance: 0.02 }, rarity: "uncommon", value: 62,
  },
  bone_charm: {
    name: "Bone Charm", desc: "Carved from something that refused to stay buried.",
    type: "accessory", category: "accessories", slot: "accessory", gem: "#d8d2c0", ilvl: 6, defBonus: 2, stats: { maxHp: 11 }, rarity: "uncommon", value: 84,
  },
  waking_locket: {
    name: "Waking Locket", desc: "The old locket, mended. When you hold it you can almost remember a voice.",
    type: "accessory", category: "accessories", slot: "accessory", gem: "#c94f4f", ilvl: 6, defBonus: 2,
    stats: { maxHp: 12, maxMp: 10, expGain: 0.08 }, rarity: "rare", value: 90,
  },
  bearhide_coat: {
    name: "Bearhide Coat", desc: "Claw marks included. They were there first.",
    type: "armor", category: "armor", slot: "armor", style: "leather", ilvl: 9, defBonus: 5, stats: { maxHp: 22, hpRegen: 1 }, rarity: "rare", value: 260,
  },
  gorehorn_helm: {
    name: "Gorehorn Helm", desc: "People step aside for it. So do some trees.",
    type: "armor", category: "armor", slot: "helmet", style: "plate", tint: "#a08a72", ilvl: 9, defBonus: 5, atkBonus: 2, stats: { critDamage: 0.08 }, rarity: "rare", value: 250,
  },
  nightstalker_boots: {
    name: "Nightstalker Boots", desc: "The panther never heard itself coming either.",
    type: "armor", category: "armor", slot: "boots", style: "leather", tint: "#3c4468", ilvl: 9, defBonus: 3, stats: { moveSpeed: 0.07, dodge: 0.03 }, rarity: "rare", value: 230,
  },
  weavers_signet: {
    name: "Weaver's Signet", desc: "A drop of venom set in copper. Don't lick it.",
    type: "ring", category: "accessories", slot: "ring", tint: "#c97a4a", gem: "#a8e05a", ilvl: 9, atkBonus: 4, stats: { critChance: 0.04, attackSpeed: 0.04 }, rarity: "rare", value: 240,
  },
  elderwood_talisman: {
    name: "Elderwood Talisman", desc: "Kelish's bark, bent into a ring by nobody at all. It creaks when it rains.",
    type: "accessory", category: "accessories", slot: "accessory", gem: "#8fd05a", ilvl: 9, atkBonus: 3, defBonus: 3, stats: { maxHp: 20, hpRegen: 2 }, rarity: "epic", value: 420,
  },
  heartwood_staff: {
    name: "Heartwood Staff", desc: "It takes root if you stand still too long.",
    type: "weapon", category: "weapons", slot: "weapon", weaponKind: "staff", tint: "#6f8a3c", gem: "#a8e07a", ilvl: 6,
    atkBonus: 10, stats: { magic: 0.06, hpRegen: 1 }, rarity: "rare", value: 130,
  },
  heartwood_bow: {
    name: "Heartwood Bow", desc: "The string is a root, and the root is still growing.",
    type: "weapon", category: "weapons", slot: "weapon", weaponKind: "bow", tint: "#6f8a3c", ilvl: 6,
    atkBonus: 11, stats: { critDamage: 0.1, hpRegen: 1 }, rarity: "rare", value: 130,
  },
  // --- smithing and monster materials ---
  arcane_dust: {
    name: "Arcane Dust", desc: "What is left when an enchantment is ground out of steel.",
    type: "material", category: "ingredients", rarity: "uncommon", value: 12,
  },
  boar_hide: {
    name: "Rough Hide", desc: "A thick pelt. Stitches into sturdy, simple armour.",
    type: "material", category: "ingredients", value: 10,
  },
  spider_silk: {
    name: "Spider Silk", desc: "A coil of webweaver thread, stronger than it looks.",
    type: "material", category: "ingredients", value: 9,
  },
  bone_shard: {
    name: "Bone Shard", desc: "A splinter of old bone that hums when the wind drops.",
    type: "material", category: "ingredients", value: 8,
  },
  wisp_dust: {
    name: "Wisp Dust", desc: "It drifts upward if you open your hand.",
    type: "material", category: "ingredients", value: 14,
  },
  rotwood_heart: {
    name: "Rotwood Heart", desc: "A knot of living wood, still slowly beating.",
    type: "material", category: "ingredients", rarity: "uncommon", value: 24,
  },
  bear_pelt: {
    name: "Bear Pelt", desc: "As heavy as a wet coat, and warmer than the bear deserved.",
    type: "material", category: "ingredients", value: 26,
  },
  panther_pelt: {
    name: "Panther Pelt", desc: "Black until the light moves, and then not quite.",
    type: "material", category: "ingredients", value: 24,
  },
  gore_horn: {
    name: "Gore Horn", desc: "Chipped at the tip. Whatever it hit, it kept going.",
    type: "material", category: "ingredients", value: 28,
  },
  venom_sac: {
    name: "Venom Sac", desc: "Hold it by the dry end.",
    type: "material", category: "ingredients", value: 22,
  },
  elder_bark: {
    name: "Elder Bark", desc: "A strip of Kelish. It is still trying to grow.",
    type: "material", category: "ingredients", rarity: "rare", value: 90,
  },
  // Stand-ins for the forge recipes: crafting one makes a random piece of gear
  // (see `forge` on the recipe) instead of the item itself.
  forged_weapon: {
    name: "Forged Weapon", desc: "A weapon suited to your class, forged at your level. Uncommon or better, with random bonuses.",
    type: "forge", category: "weapons", rarity: "uncommon",
  },
  forged_armor: {
    name: "Forged Armour", desc: "A helmet, body armour or boots, forged at your level. Uncommon or better, with random bonuses.",
    type: "forge", category: "armor", rarity: "uncommon",
  },
  forged_trinket: {
    name: "Forged Trinket", desc: "A ring or accessory, forged at your level. Uncommon or better, with random bonuses.",
    type: "forge", category: "accessories", rarity: "uncommon",
  },
  venison: {
    name: "Venison", desc: "A dark, heavy cut. Better roasted over a fire.",
    type: "consumable", category: "items", restoreHunger: 40, value: 16,
  },
  game_meat: {
    name: "Game Meat", desc: "Wolf, boar or bear. It all roasts the same.",
    type: "consumable", category: "items", restoreHunger: 30, poisonChance: 0.15, value: 10,
  },
  rusted_scrap: {
    name: "Rusted Scrap", desc: "Flakes of old armour. It still smelts.",
    type: "material", category: "ingredients", value: 12,
  },
  // --- alchemy ---
  high_potion: {
    name: "High Quality Healing Potion", desc: "Clear as glass and red all the way down.",
    type: "consumable", category: "items", heal: 140, value: 80, leavesFlask: true, rarity: "uncommon",
  },
  grand_potion: {
    name: "Grand Quality Healing Potion", desc: "The sort of brew alchemists sell to people with better armour.",
    type: "consumable", category: "items", heal: 220, value: 130, leavesFlask: true, rarity: "rare",
  },
  holy_potion: {
    name: "Holy Quality Healing Potion", desc: "It gives off its own light. Nobody sells these. They are brewed once, or taken from something that had no right to it.",
    type: "consumable", category: "items", heal: 400, cures: ["poison"], value: 320, leavesFlask: true, rarity: "epic",
  },
  mid_ether: {
    name: "Mid Quality Mana Potion", desc: "The hum has settled into a note.",
    type: "consumable", category: "items", restoreMp: 35, value: 40, leavesFlask: true,
  },
  high_ether: {
    name: "High Quality Mana Potion", desc: "Hold it up and you can read by it.",
    type: "consumable", category: "items", restoreMp: 60, value: 75, leavesFlask: true, rarity: "uncommon",
  },
  grand_ether: {
    name: "Grand Quality Mana Potion", desc: "Distilled moonlight, or near enough.",
    type: "consumable", category: "items", restoreMp: 95, value: 120, leavesFlask: true, rarity: "rare",
  },
  holy_ether: {
    name: "Holy Quality Mana Potion", desc: "It is very quiet around this bottle. Nobody sells these.",
    type: "consumable", category: "items", restoreMp: 180, value: 280, leavesFlask: true, rarity: "epic",
  },
  // Draughts change what the drinker can do rather than what they have left.
  might_draught: {
    name: "Draught of Might", desc: "Ground horn in strong spirits. Your knuckles itch.",
    type: "consumable", category: "items", draught: true, verb: "drink", buff: { id: "mighty", ms: 180000 }, value: 90, leavesFlask: true, rarity: "uncommon",
  },
  ironhide_draught: {
    name: "Ironhide Draught", desc: "It sets like plaster on the way down, and then your skin does too.",
    type: "consumable", category: "items", draught: true, verb: "drink", buff: { id: "ironhide", ms: 180000 }, value: 85, leavesFlask: true, rarity: "uncommon",
  },
  swift_draught: {
    name: "Swiftfoot Draught", desc: "Pell recommends not standing near furniture.",
    type: "consumable", category: "items", draught: true, verb: "drink", buff: { id: "swiftfoot", ms: 180000 }, value: 70, leavesFlask: true, rarity: "uncommon",
  },
  hawkeye_draught: {
    name: "Hawkeye Draught", desc: "Everything gets sharp edges. So do you.",
    type: "consumable", category: "items", draught: true, verb: "drink", buff: { id: "hawkeye", ms: 180000 }, value: 80, leavesFlask: true, rarity: "uncommon",
  },
  sage_draught: {
    name: "Sage's Draught", desc: "Your thoughts arrive before you do.",
    type: "consumable", category: "items", draught: true, verb: "drink", buff: { id: "sagacious", ms: 180000 }, value: 80, leavesFlask: true, rarity: "uncommon",
  },
  troll_draught: {
    name: "Troll's Blood Draught", desc: "No troll was involved. Pell says the name sells better than \"rotwood sap\".",
    type: "consumable", category: "items", draught: true, verb: "drink", buff: { id: "trollblood", ms: 180000 }, value: 75, leavesFlask: true, rarity: "uncommon",
  },
  fortune_draught: {
    name: "Fortune Draught", desc: "Tastes of coins. It is mostly the way you look at things afterwards.",
    type: "consumable", category: "items", draught: true, verb: "drink", buff: { id: "fortunate", ms: 300000 }, value: 95, leavesFlask: true, rarity: "uncommon",
  },
  antidote: {
    name: "Antidote", desc: "Bitter enough to frighten the venom out.",
    type: "consumable", category: "items", cures: ["poison"], value: 24, leavesFlask: true,
  },
  whetstone: {
    name: "Whetstone", desc: "A few good strokes before the fight.",
    type: "consumable", category: "items", buff: { id: "honed", ms: 240000 }, value: 16,
  },
  // --- cooking ---
  roast_rabbit: {
    name: "Roast Rabbit", desc: "Crisp at the edges. Sits warm in the belly.",
    type: "consumable", category: "items", restoreHunger: 60, buff: { id: "hearty", ms: 300000 }, value: 26,
  },
  roast_venison: {
    name: "Roast Venison", desc: "Rich and bloody. Your sword arm feels heavier, in a good way.",
    type: "consumable", category: "items", restoreHunger: 70, buff: { id: "vigorous", ms: 300000 }, value: 34,
  },
  roast_game: {
    name: "Roast Game", desc: "Smoke, fat and salt. You could walk all night on it.",
    type: "consumable", category: "items", restoreHunger: 60, buff: { id: "hearty", ms: 300000 }, value: 24,
  },
  grilled_fish: {
    name: "Grilled Fish", desc: "Smoky and light. You feel quick on your feet.",
    type: "consumable", category: "items", restoreHunger: 45, buff: { id: "nimble", ms: 300000 }, value: 40,
  },
  fish_stew: {
    name: "Fish Stew", desc: "Thick with herbs. It would stop an arrow.",
    type: "consumable", category: "items", restoreHunger: 70, restoreThirst: 30, buff: { id: "stalwart", ms: 300000 }, value: 80,
  },
  hunters_feast: {
    name: "Hunter's Feast", desc: "Fish, rabbit and berries on one plate. A meal worth fighting for.",
    type: "consumable", category: "items", restoreHunger: 100, restoreThirst: 20, buff: { id: "feasted", ms: 420000 }, rarity: "rare", value: 190,
  },
  bread: {
    name: "Bread", desc: "Your own wheat, your own fire. It tastes like it.",
    type: "consumable", category: "items", restoreHunger: 55, value: 24,
  },
  baked_potato: {
    name: "Baked Potato", desc: "Too hot to hold, too good to put down.",
    type: "consumable", category: "items", restoreHunger: 45, buff: { id: "hearty", ms: 300000 }, value: 18,
  },
  vegetable_stew: {
    name: "Vegetable Stew", desc: "Everything the garden had, in one pot.",
    type: "consumable", category: "items", restoreHunger: 80, restoreThirst: 40, leavesFlask: true, buff: { id: "stalwart", ms: 300000 }, value: 60,
  },
  pumpkin_soup: {
    name: "Pumpkin Soup", desc: "Thick, orange and worth the wait.",
    type: "consumable", category: "items", restoreHunger: 90, restoreThirst: 50, leavesFlask: true, buff: { id: "feasted", ms: 420000 }, rarity: "uncommon", value: 80,
  },
  berry_tea: {
    name: "Berry Tea", desc: "Tart and bright. The mind settles as it cools.",
    type: "consumable", category: "items", restoreHunger: 10, restoreThirst: 60, leavesFlask: true, verb: "drink", buff: { id: "lucid", ms: 300000 }, value: 46,
  },
};

// Tab order in the inventory, shop and crafting grids. "all" matches anything,
// `also` folds a second item category into the tab.
const ITEM_CATEGORIES = [
  { id: "all", label: "All" },
  { id: "weapons", label: "Weapons" },
  { id: "armor", label: "Armour", also: "accessories" },
  { id: "items", label: "Items" },
  { id: "ingredients", label: "Materials" },
  { id: "misc", label: "Misc" },
];

function inCategory(itemId, categoryId) {
  if (categoryId === "all") return true;
  const cat = ITEMS[itemId].category;
  return cat === categoryId || ITEM_CATEGORIES.some((c) => c.id === categoryId && c.also === cat);
}

// group: which filter tab the crafting screen lists it under. `forge` recipes
// yield random gear from one of the listed slots.
const CRAFTING_RECIPES = [
  // --- tools ---
  { id: "campfire", group: "tools", name: "Campfire", result: "campfire", resultQty: 1, ingredients: [{ item: "stick", qty: 3 }, { item: "flint", qty: 1 }] },
  { id: "axe", group: "tools", name: "Axe", result: "axe", resultQty: 1, ingredients: [{ item: "stick", qty: 2 }, { item: "flint", qty: 1 }] },
  { id: "pickaxe", group: "tools", name: "Pickaxe", result: "pickaxe", resultQty: 1, ingredients: [{ item: "stick", qty: 2 }, { item: "flint", qty: 2 }] },
  {
    id: "crafting_table", group: "tools", name: "Crafting Table", result: "crafting_table", resultQty: 1,
    altIngredients: [[{ item: "log", qty: 1 }], [{ item: "stick", qty: 2 }]],
  },
  { id: "furnace", group: "tools", name: "Furnace", result: "furnace", resultQty: 1, ingredients: [{ item: "stone", qty: 5 }] },
  { id: "chest_crafted", group: "tools", name: "Chest", result: "chest", resultQty: 1, ingredients: [{ item: "log", qty: 2 }] },
  { id: "bridge", group: "tools", name: "Bridge", result: "bridge", resultQty: 1, ingredients: [{ item: "log", qty: 2 }] },
  { id: "hoe", group: "tools", name: "Hoe", result: "hoe", resultQty: 1, ingredients: [{ item: "stick", qty: 2 }, { item: "stone", qty: 1 }] },
  { id: "wooden_bucket", group: "tools", name: "Wooden Bucket", result: "wooden_bucket", resultQty: 1, ingredients: [{ item: "log", qty: 1 }, { item: "stick", qty: 1 }] },
  { id: "rain_barrel", group: "tools", name: "Rain Barrel", result: "rain_barrel", resultQty: 1, requiresTable: true, ingredients: [{ item: "log", qty: 3 }, { item: "copper_ingot", qty: 1 }] },
  { id: "watering_can", group: "tools", name: "Watering Can", result: "watering_can", resultQty: 1, requiresTable: true, ingredients: [{ item: "copper_ingot", qty: 2 }] },
  { id: "whetstone", group: "tools", name: "Whetstone", result: "whetstone", resultQty: 1, ingredients: [{ item: "stone", qty: 3 }, { item: "flint", qty: 1 }] },
  { id: "basic_trap_crafted", group: "tools", name: "Basic Trap", result: "basic_trap", resultQty: 1, requiresTable: true, ingredients: [{ item: "stick", qty: 4 }, { item: "log", qty: 1 }] },
  {
    id: "fishing_rod_crafted", group: "tools", name: "Fishing Rod", result: "fishing_rod", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "stick", qty: 3 }, { item: "log", qty: 1 }, { item: "flint", qty: 1 }],
  },

  // --- furniture ---
  { id: "chair", group: "home", name: "Chair", result: "chair", resultQty: 1, ingredients: [{ item: "log", qty: 1 }, { item: "stick", qty: 2 }] },
  { id: "bench", group: "home", name: "Bench", result: "bench", resultQty: 1, ingredients: [{ item: "log", qty: 2 }] },
  { id: "table", group: "home", name: "Table", result: "table", resultQty: 1, ingredients: [{ item: "log", qty: 2 }, { item: "stick", qty: 2 }] },
  { id: "wood_fence", group: "home", name: "Wooden Fence", result: "wood_fence", resultQty: 3, ingredients: [{ item: "log", qty: 1 }, { item: "stick", qty: 1 }] },
  { id: "potted_plant", group: "home", name: "Potted Plant", result: "potted_plant", resultQty: 1, ingredients: [{ item: "stone", qty: 2 }, { item: "healing_herb", qty: 1 }] },
  { id: "bed", group: "home", name: "Bed", result: "bed", resultQty: 1, requiresTable: true, ingredients: [{ item: "log", qty: 3 }, { item: "boar_hide", qty: 2 }] },
  { id: "cabinet", group: "home", name: "Cabinet", result: "cabinet", resultQty: 1, requiresTable: true, ingredients: [{ item: "log", qty: 3 }, { item: "copper_ingot", qty: 1 }] },
  { id: "bookshelf", group: "home", name: "Bookshelf", result: "bookshelf", resultQty: 1, requiresTable: true, ingredients: [{ item: "log", qty: 4 }] },
  { id: "weapon_rack", group: "home", name: "Weapon Rack", result: "weapon_rack", resultQty: 1, requiresTable: true, ingredients: [{ item: "log", qty: 2 }, { item: "iron_ingot", qty: 1 }] },
  { id: "lantern_post", group: "home", name: "Lantern Post", result: "lantern_post", resultQty: 1, requiresTable: true, ingredients: [{ item: "log", qty: 1 }, { item: "copper_ingot", qty: 1 }, { item: "flint", qty: 1 }] },
  { id: "woven_rug", group: "home", name: "Woven Rug", result: "woven_rug", resultQty: 1, requiresTable: true, altIngredients: [[{ item: "boar_hide", qty: 1 }], [{ item: "spider_silk", qty: 2 }]] },

  // --- gear ---
  { id: "bronze_sword_crafted", group: "gear", name: "Bronze Sword", result: "bronze_sword", resultQty: 1, requiresTable: true, ingredients: [{ item: "copper_ingot", qty: 2 }, { item: "log", qty: 1 }] },
  { id: "iron_sword_crafted", group: "gear", name: "Iron Sword", result: "iron_sword", resultQty: 1, requiresTable: true, ingredients: [{ item: "iron_ingot", qty: 2 }, { item: "log", qty: 1 }] },
  { id: "wolf_dagger_crafted", group: "gear", name: "Wolf Fang Dagger", result: "wolf_dagger", resultQty: 1, requiresTable: true, ingredients: [{ item: "wolf_fang", qty: 3 }, { item: "stick", qty: 2 }] },
  {
    id: "short_bow_crafted", group: "gear", name: "Short Bow", result: "short_bow", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "log", qty: 1 }, { item: "stick", qty: 3 }, { item: "boar_hide", qty: 1 }],
  },
  {
    id: "hunter_bow_crafted", group: "gear", name: "Hunter's Bow", result: "hunter_bow", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "log", qty: 2 }, { item: "spider_silk", qty: 2 }, { item: "flint", qty: 1 }],
  },
  {
    id: "magic_staff_crafted", group: "gear", name: "Magic Staff I", result: "magic_staff_1", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "log", qty: 2 }, { item: "moonleaf", qty: 1 }, { item: "arcane_dust", qty: 1 }],
  },
  {
    id: "heartwood_staff", group: "gear", name: "Heartwood Staff", result: "heartwood_staff", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "rotwood_heart", qty: 2 }, { item: "log", qty: 2 }, { item: "wisp_dust", qty: 2 }],
  },
  {
    id: "heartwood_bow", group: "gear", name: "Heartwood Bow", result: "heartwood_bow", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "rotwood_heart", qty: 2 }, { item: "log", qty: 2 }, { item: "spider_silk", qty: 3 }],
  },
  { id: "leather_cap", group: "gear", name: "Hide Cap", result: "leather_cap", resultQty: 1, requiresTable: true, ingredients: [{ item: "boar_hide", qty: 2 }] },
  { id: "leather_vest", group: "gear", name: "Hide Vest", result: "leather_vest", resultQty: 1, requiresTable: true, ingredients: [{ item: "boar_hide", qty: 4 }] },
  { id: "leather_boots", group: "gear", name: "Hide Boots", result: "leather_boots", resultQty: 1, requiresTable: true, ingredients: [{ item: "boar_hide", qty: 3 }] },
  { id: "copper_helm", group: "gear", name: "Copper Helm", result: "copper_helm", resultQty: 1, requiresTable: true, ingredients: [{ item: "copper_ingot", qty: 3 }] },
  { id: "iron_helm", group: "gear", name: "Iron Helm", result: "iron_helm", resultQty: 1, requiresTable: true, ingredients: [{ item: "iron_ingot", qty: 3 }, { item: "boar_hide", qty: 1 }] },
  { id: "iron_mail", group: "gear", name: "Iron Mail", result: "iron_mail", resultQty: 1, requiresTable: true, ingredients: [{ item: "iron_ingot", qty: 5 }, { item: "boar_hide", qty: 2 }] },
  { id: "iron_greaves", group: "gear", name: "Iron Greaves", result: "iron_greaves", resultQty: 1, requiresTable: true, ingredients: [{ item: "iron_ingot", qty: 2 }, { item: "boar_hide", qty: 1 }] },
  { id: "silk_robe", group: "gear", name: "Moonsilk Robe", result: "silk_robe", resultQty: 1, requiresTable: true, ingredients: [{ item: "spider_silk", qty: 5 }, { item: "moonleaf", qty: 2 }] },
  { id: "copper_ring", group: "gear", name: "Gel-Set Ring", result: "copper_ring", resultQty: 1, requiresTable: true, ingredients: [{ item: "copper_ingot", qty: 1 }, { item: "slime_gel", qty: 2 }] },
  {
    id: "moonleaf_ring", group: "gear", name: "Moonleaf Ring", result: "moonleaf_ring", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "copper_ingot", qty: 2 }, { item: "moonleaf", qty: 2 }, { item: "wisp_dust", qty: 1 }],
  },
  { id: "fang_necklace", group: "gear", name: "Fang Necklace", result: "fang_necklace", resultQty: 1, requiresTable: true, ingredients: [{ item: "wolf_fang", qty: 4 }, { item: "boar_hide", qty: 1 }] },
  { id: "bone_charm", group: "gear", name: "Bone Charm", result: "bone_charm", resultQty: 1, requiresTable: true, ingredients: [{ item: "bone_shard", qty: 5 }, { item: "arcane_dust", qty: 1 }] },
  {
    id: "waking_locket", group: "gear", name: "Waking Locket", result: "waking_locket", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "old_locket", qty: 1 }, { item: "copper_ingot", qty: 2 }, { item: "arcane_dust", qty: 3 }],
  },
  {
    id: "bearhide_coat", group: "gear", name: "Bearhide Coat", result: "bearhide_coat", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "bear_pelt", qty: 4 }, { item: "boar_hide", qty: 2 }],
  },
  {
    id: "gorehorn_helm", group: "gear", name: "Gorehorn Helm", result: "gorehorn_helm", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "gore_horn", qty: 2 }, { item: "iron_ingot", qty: 3 }],
  },
  {
    id: "nightstalker_boots", group: "gear", name: "Nightstalker Boots", result: "nightstalker_boots", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "panther_pelt", qty: 3 }, { item: "spider_silk", qty: 2 }],
  },
  {
    id: "weavers_signet", group: "gear", name: "Weaver's Signet", result: "weavers_signet", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "venom_sac", qty: 2 }, { item: "copper_ingot", qty: 2 }, { item: "arcane_dust", qty: 2 }],
  },
  {
    id: "elderwood_talisman", group: "gear", name: "Elderwood Talisman", result: "elderwood_talisman", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "elder_bark", qty: 2 }, { item: "rotwood_heart", qty: 2 }, { item: "arcane_dust", qty: 3 }],
  },
  {
    id: "forged_weapon", group: "gear", name: "Forged Weapon", result: "forged_weapon", resultQty: 1, requiresTable: true, forge: ["weapon"],
    ingredients: [{ item: "iron_ingot", qty: 4 }, { item: "log", qty: 1 }, { item: "arcane_dust", qty: 3 }],
  },
  {
    id: "forged_armor", group: "gear", name: "Forged Armour", result: "forged_armor", resultQty: 1, requiresTable: true, forge: ["helmet", "armor", "boots"],
    ingredients: [{ item: "iron_ingot", qty: 3 }, { item: "boar_hide", qty: 2 }, { item: "arcane_dust", qty: 3 }],
  },
  {
    id: "forged_trinket", group: "gear", name: "Forged Trinket", result: "forged_trinket", resultQty: 1, requiresTable: true, forge: ["ring", "accessory"],
    ingredients: [{ item: "copper_ingot", qty: 3 }, { item: "moonleaf", qty: 1 }, { item: "arcane_dust", qty: 3 }],
  },

  // --- alchemy ---
  {
    id: "potion_brew", group: "alchemy", name: "Low Quality Healing Potion", result: "potion", resultQty: 1, requiresTable: true,
    altIngredients: [
      [{ item: "slime_gel", qty: 2 }, { item: "empty_flask", qty: 1 }],
      [{ item: "healing_herb", qty: 3 }, { item: "empty_flask", qty: 1 }],
    ],
  },
  {
    id: "hi_potion_brew", group: "alchemy", name: "Mid Quality Healing Potion", result: "hi_potion", resultQty: 1, requiresTable: true,
    altIngredients: [
      [{ item: "slime_gel", qty: 2 }, { item: "wolf_fang", qty: 1 }, { item: "empty_flask", qty: 1 }],
      [{ item: "healing_herb", qty: 2 }, { item: "moonleaf", qty: 1 }, { item: "empty_flask", qty: 1 }],
    ],
  },
  {
    id: "high_potion_brew", group: "alchemy", name: "High Quality Healing Potion", result: "high_potion", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "healing_herb", qty: 3 }, { item: "moonleaf", qty: 1 }, { item: "slime_gel", qty: 2 }, { item: "empty_flask", qty: 1 }],
  },
  {
    id: "grand_potion_brew", group: "alchemy", name: "Grand Quality Healing Potion", result: "grand_potion", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "healing_herb", qty: 5 }, { item: "moonleaf", qty: 2 }, { item: "slime_gel", qty: 3 }, { item: "empty_flask", qty: 1 }],
  },
  {
    id: "holy_potion_brew", group: "alchemy", name: "Holy Quality Healing Potion", result: "holy_potion", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "grand_potion", qty: 1 }, { item: "wisp_dust", qty: 3 }, { item: "arcane_dust", qty: 3 }, { item: "elder_bark", qty: 1 }],
  },
  { id: "ether_brew", group: "alchemy", name: "Low Quality Mana Potion", result: "ether", resultQty: 1, requiresTable: true, ingredients: [{ item: "moonleaf", qty: 2 }, { item: "empty_flask", qty: 1 }] },
  { id: "mid_ether_brew", group: "alchemy", name: "Mid Quality Mana Potion", result: "mid_ether", resultQty: 1, requiresTable: true, ingredients: [{ item: "moonleaf", qty: 3 }, { item: "empty_flask", qty: 1 }] },
  {
    id: "high_ether_brew", group: "alchemy", name: "High Quality Mana Potion", result: "high_ether", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "moonleaf", qty: 2 }, { item: "wisp_dust", qty: 1 }, { item: "empty_flask", qty: 1 }],
  },
  {
    id: "grand_ether_brew", group: "alchemy", name: "Grand Quality Mana Potion", result: "grand_ether", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "moonleaf", qty: 3 }, { item: "wisp_dust", qty: 2 }, { item: "empty_flask", qty: 1 }],
  },
  {
    id: "holy_ether_brew", group: "alchemy", name: "Holy Quality Mana Potion", result: "holy_ether", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "grand_ether", qty: 1 }, { item: "wisp_dust", qty: 3 }, { item: "arcane_dust", qty: 3 }, { item: "elder_bark", qty: 1 }],
  },
  {
    id: "antidote_brew", group: "alchemy", name: "Antidote", result: "antidote", resultQty: 1, requiresTable: true,
    altIngredients: [
      [{ item: "healing_herb", qty: 2 }, { item: "slime_gel", qty: 1 }, { item: "empty_flask", qty: 1 }],
      [{ item: "venom_sac", qty: 1 }, { item: "empty_flask", qty: 1 }],
    ],
  },
  {
    id: "might_draught_brew", group: "alchemy", name: "Draught of Might", result: "might_draught", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "gore_horn", qty: 1 }, { item: "healing_herb", qty: 2 }, { item: "empty_flask", qty: 1 }],
  },
  {
    id: "ironhide_draught_brew", group: "alchemy", name: "Ironhide Draught", result: "ironhide_draught", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "bone_shard", qty: 3 }, { item: "stone", qty: 3 }, { item: "empty_flask", qty: 1 }],
  },
  {
    id: "swift_draught_brew", group: "alchemy", name: "Swiftfoot Draught", result: "swift_draught", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "wolf_fang", qty: 2 }, { item: "moonleaf", qty: 1 }, { item: "empty_flask", qty: 1 }],
  },
  {
    id: "hawkeye_draught_brew", group: "alchemy", name: "Hawkeye Draught", result: "hawkeye_draught", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "venom_sac", qty: 1 }, { item: "moonleaf", qty: 1 }, { item: "empty_flask", qty: 1 }],
  },
  {
    id: "sage_draught_brew", group: "alchemy", name: "Sage's Draught", result: "sage_draught", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "wisp_dust", qty: 1 }, { item: "moonleaf", qty: 1 }, { item: "berry", qty: 2 }, { item: "empty_flask", qty: 1 }],
  },
  {
    id: "troll_draught_brew", group: "alchemy", name: "Troll's Blood Draught", result: "troll_draught", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "rotwood_heart", qty: 1 }, { item: "healing_herb", qty: 2 }, { item: "empty_flask", qty: 1 }],
  },
  {
    id: "fortune_draught_brew", group: "alchemy", name: "Fortune Draught", result: "fortune_draught", resultQty: 1, requiresTable: true,
    ingredients: [{ item: "arcane_dust", qty: 2 }, { item: "berry", qty: 4 }, { item: "empty_flask", qty: 1 }],
  },
];

// Named merchant inventories; an NPC opens one with `shop: "<id>"`. Each keeps
// to their own trade: the store has tools, food and supplies, the smith metal
// and gear, the alchemist everything that comes in a bottle. The smith also
// rotates generated gear through his - see smithRotation in gear.js.
const SHOP_STOCKS = {
  general: [
    "axe", "pickaxe", "hoe", "fishing_rod", "basic_trap", "crafting_table", "furnace", "campfire", "chest", "bridge",
    "berry", "bread", "baked_potato", "roast_venison", "purified_water", "empty_flask", "wooden_bucket", "watering_can", "rain_barrel",
    "stick", "log", "stone", "flint", "traveler_charm",
  ],
  smith: [
    "bronze_sword", "iron_sword", "short_bow", "hunter_bow", "wooden_staff", "magic_staff_1",
    "copper_helm", "iron_helm", "leather_vest", "iron_mail", "leather_boots", "iron_greaves",
    "iron_ore", "copper_ore", "iron_ingot", "copper_ingot", "boar_hide", "whetstone", "pickaxe",
  ],
  alchemist: [
    "potion", "hi_potion", "high_potion", "grand_potion", "ether", "mid_ether", "high_ether", "grand_ether", "antidote",
    "might_draught", "ironhide_draught", "swift_draught", "hawkeye_draught", "sage_draught", "troll_draught", "fortune_draught",
    "healing_herb", "moonleaf", "slime_gel", "sand", "empty_flask",
  ],
};

// --- prices ----------------------------------------------------------------

function buyPrice(itemId) {
  return ITEMS[itemId].value || 0;
}

// Something a story needs and the world holds only one of. It can't be sold,
// salvaged or thrown away.
function isQuestItem(itemId) {
  const data = ITEMS[itemId];
  return !!data && (data.type === "quest" || !!data.quest);
}

function canSell(itemId) {
  const data = ITEMS[itemId];
  return !!data && data.type !== "currency" && !isQuestItem(itemId) && (data.value > 0 || data.sell > 0);
}

function sellPrice(itemId) {
  const data = ITEMS[itemId];
  return data.sell ?? Math.max(1, Math.floor((data.value || 0) / 2));
}

// --- inventory add/remove --------------------------------------------------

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

// Takes up to qty of an item from the inventory, clearing any equipment slot
// that pointed at the last one. Returns how many were removed.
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
  const slot = equipSlotOf(itemId);
  if (slot && state.player[slot] === itemId) {
    state.player[slot] = null;
    syncDerivedStats(state.player);
  }
}
