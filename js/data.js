// ---------------------------------------------------------------------------
// Static game data: tile map, items, enemies, dialogue text, NPC/pickup layout
// ---------------------------------------------------------------------------

const TILE_SIZE = 40;
const VIEWPORT_COLS = 20;
const VIEWPORT_ROWS = 15;

const TILE = {
  GRASS: 0,
  TREE: 1,
  TALLGRASS: 2,
  WATER: 3,
  PATH: 4,
  SHRINE: 5,
  ROCK: 6,
  FLOWER: 7,
  HERB: 8,
  MOONLEAF: 9,
  ROOF: 10,
  WALL: 11,
  DOOR: 12,
  FLOOR: 13,
  RUG: 14,
  BUSH: 15,
  SAND: 16,
  MUD: 17,
  DEAD_TREE: 18,
  REEDS: 19,
  THICKET: 20,
  GLOWCAP: 21,
  PALE_STONE: 22,
  RUIN: 23,
  GRAVE: 24,
  FENCE: 25,
  WELL: 26,
  HOUSE_DOOR: 27, // a townsfolk's front door: solid, unlike DOOR, which is a portal
  CRYPT_FLOOR: 28,
  CRYPT_WALL: 29,
  CRYPT_GATE: 30,
  CRYPT_STAIRS: 31,
  BRAZIER: 32,
  // Town, farm and deep-forest scenery (scenery.js).
  COBBLE: 33,
  RAMPART: 34,
  WHEAT: 35,
  FRUIT_TREE: 36,
  PLANTER: 37,
  FOUNTAIN: 38,
  LAMP_POST: 39,
  CRATES: 40,
  BARRELS: 41,
  CART: 42,
  HAY: 43,
  SCARECROW: 44,
  SIGNPOST: 45,
  WINDMILL: 46,
  TENT: 47,
  STALL_GOODS: 48,
  STALL_SMITH: 49,
  STALL_ALCHEMIST: 50,
  STALL_HUNTER: 51,
  BLOCKED: 52, // solid ground under scenery drawn from another tile
  GREAT_TREE: 53,
  GIANT_SHROOM: 54,
  WEB: 55,
  BONES: 56,
  GATEHOUSE: 57,
  WATCHTOWER: 58,
  IDOL: 59,
  PIER: 60,
  GIANT_FLOWER: 61,
  ROWBOAT: 62,
  STUMP: 63,
  FORGE: 64,
};

const CHOPPABLE_TILES = new Set([TILE.TREE, TILE.DEAD_TREE]);
const SOLID_TILES = new Set([
  TILE.TREE, TILE.WATER, TILE.ROCK, TILE.WALL, TILE.ROOF, TILE.BUSH, TILE.DEAD_TREE, TILE.THICKET, TILE.RUIN,
  TILE.GRAVE, TILE.FENCE, TILE.WELL, TILE.HOUSE_DOOR, TILE.CRYPT_WALL, TILE.CRYPT_GATE, TILE.BRAZIER,
  TILE.RAMPART, TILE.FRUIT_TREE, TILE.PLANTER, TILE.FOUNTAIN, TILE.LAMP_POST, TILE.CRATES, TILE.BARRELS, TILE.CART, TILE.HAY, TILE.SCARECROW,
  TILE.SIGNPOST, TILE.WINDMILL, TILE.TENT, TILE.STALL_GOODS, TILE.STALL_SMITH, TILE.STALL_ALCHEMIST, TILE.STALL_HUNTER, TILE.BLOCKED,
  TILE.GREAT_TREE, TILE.GIANT_SHROOM, TILE.GATEHOUSE, TILE.WATCHTOWER, TILE.IDOL, TILE.GIANT_FLOWER, TILE.ROWBOAT, TILE.STUMP, TILE.FORGE,
]);

// Deterministic PRNG (mulberry32) so the procedurally-scattered map is
// identical on every load while still looking hand-varied.
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Player's home: a small cabin in the Outer Forest (worldmaps.js) and its own
// tiny interior map.
// ---------------------------------------------------------------------------

const HOME_COLS = 11;
const HOME_ROWS = 8;
const HOME_DOOR = { x: 5, y: 7 };
const HOME_SPAWN_INTERIOR = { x: 5, y: 6, dir: "up" };

function buildHomeMap() {
  const grid = [];
  for (let y = 0; y < HOME_ROWS; y++) {
    const row = [];
    for (let x = 0; x < HOME_COLS; x++) {
      const border = x === 0 || y === 0 || x === HOME_COLS - 1 || y === HOME_ROWS - 1;
      row.push(border ? TILE.WALL : TILE.FLOOR);
    }
    grid.push(row);
  }
  grid[HOME_DOOR.y][HOME_DOOR.x] = TILE.DOOR;
  for (let y = 2; y <= 4; y++) {
    for (let x = 4; x <= 6; x++) grid[y][x] = TILE.RUG;
  }
  return grid;
}


const HOME_FURNITURE = [
  { type: "fireplace", x: 5, y: 1 },
  { type: "bookshelf", x: 1, y: 1 },
  { type: "weapon_rack", x: 9, y: 1 },
  { type: "table", x: 5, y: 3 },
  { type: "chair", x: 4, y: 3 },
  { type: "chair", x: 6, y: 3 },
  { type: "bed", x: 1, y: 5 },
  { type: "chest", x: 2, y: 5 },
  { type: "cabinet", x: 9, y: 5 },
];

// Flavor text for a facing-and-confirm interaction with home furniture that
// isn't otherwise functional (the bed is handled separately, for sleep).
// Furniture the player builds that is there to be looked at.
const HOMEMADE = new Set(["chair", "bench", "table", "bookshelf", "weapon_rack", "lantern_post", "potted_plant"]);

const HOME_FLAVOR_TEXT = {
  bookshelf: "Dust-covered books on the flora and fauna of the Whispering Wood.",
  weapon_rack: "A rack for your weapons and gear, though it's still mostly bare.",
  table: "A sturdy wooden table, its surface scarred from years of use.",
  chair: "A simple wooden chair, pulled up to the table.",
  chest: "An old traveling chest. Empty, for now.",
  cabinet: "A cabinet stocked with odds and ends from another world.",
  fireplace: "The hearth crackles softly, keeping the cabin warm.",
};

// Stats are written relative to a reference player of the monster's own level
// (see referencePlayer), so a species keeps its feel from level 1 to 12:
//   hits: how many of that player's basic attacks it survives
//   dmg:  share of that player's HP one of its normal hits takes
//   armour: scales its DEF; exp, gold: multiples of a normal kill's reward
// role picks the behaviour in MONSTER_ROLES (monsters.js); speed is px/s and
// vision is in tiles.
const ENEMIES = {
  slime: {
    name: "Bog Slime", color: "#59c46b", role: "melee",
    hits: 3.2, dmg: 0.075, armour: 0.5, exp: 0.9, gold: 0.8, speed: 72, vision: 4, windup: 520, verb: "slaps at you!",
    drops: [{ item: "slime_gel", chance: 0.5 }], seeds: 0.25,
  },
  goblin: {
    name: "Thornback Goblin", color: "#9c7a4a", role: "melee",
    hits: 3.8, dmg: 0.09, armour: 1, exp: 1, gold: 1.3, speed: 98, vision: 5, windup: 440, verb: "slashes!",
    drops: [{ item: "flint", chance: 0.2 }],
  },
  wolf: {
    name: "Shade Wolf", color: "#5c6773", role: "lunge",
    hits: 3.6, dmg: 0.09, armour: 0.8, exp: 1.1, gold: 0.9, speed: 116, vision: 6, windup: 400, verb: "bites!",
    drops: [{ item: "wolf_fang", chance: 0.45 }],
  },
  boar: {
    name: "Bristleback Boar", color: "#8a5a3c", role: "charge",
    hits: 5, dmg: 0.1, armour: 1.6, exp: 1.3, gold: 0.8, speed: 84, vision: 4, windup: 460, verb: "gores you!",
    drops: [{ item: "boar_hide", chance: 0.5 }, { item: "venison", chance: 0.3 }], seeds: 0.35,
  },
  spider: {
    name: "Webweaver", color: "#6a4a7a", role: "venom",
    hits: 3.4, dmg: 0.065, armour: 0.7, exp: 1.1, gold: 0.8, speed: 104, vision: 5, windup: 420, verb: "sinks its fangs in!",
    drops: [{ item: "spider_silk", chance: 0.5 }],
  },
  goblin_archer: {
    name: "Thornback Archer", color: "#7f8a4a", role: "archer",
    hits: 2.8, dmg: 0.08, armour: 0.6, exp: 1.1, gold: 1.4, speed: 92, vision: 7, windup: 620, verb: "looses an arrow!",
    drops: [{ item: "stick", chance: 0.4 }],
  },
  wisp: {
    name: "Will-o'-Wisp", color: "#8ee0d8", role: "caster", flying: true,
    hits: 2.7, dmg: 0.085, armour: 0.3, exp: 1.2, gold: 0.6, speed: 74, vision: 6, windup: 640, verb: "looses a pale flame!",
    bolt: "wisp_orb", drops: [{ item: "wisp_dust", chance: 0.5 }],
  },
  treant: {
    name: "Rotwood Treant", color: "#5f4a2c", role: "slam",
    hits: 8, dmg: 0.17, armour: 2, exp: 2, gold: 1.6, speed: 46, vision: 4, windup: 900, verb: "brings its limbs down!", radius: 17,
    drops: [{ item: "log", chance: 0.8, min: 1, max: 2 }, { item: "rotwood_heart", chance: 0.35 }], seeds: 0.8,
  },
  skeleton: {
    name: "Hollow Soldier", color: "#cfc8b0", role: "melee",
    hits: 4.2, dmg: 0.095, armour: 1.2, exp: 1.1, gold: 1.1, speed: 88, vision: 5, windup: 480, verb: "swings a rusted blade!",
    drops: [{ item: "bone_shard", chance: 0.4 }],
  },
  skeleton_mage: {
    name: "Hollow Acolyte", color: "#a88fd0", role: "caster",
    hits: 3, dmg: 0.095, armour: 0.5, exp: 1.2, gold: 1.3, speed: 70, vision: 6, windup: 680, verb: "hurls a shadow bolt!",
    bolt: "shadow_bolt", drops: [{ item: "bone_shard", chance: 0.3 }, { item: "ether", chance: 0.08 }],
  },
  bear: {
    name: "Chaos Bear", color: "#6e4a30", role: "maul",
    hits: 7, dmg: 0.13, armour: 1.6, exp: 1.9, gold: 1.1, speed: 92, vision: 5, windup: 560, verb: "mauls you!", radius: 18,
    drops: [{ item: "bear_pelt", chance: 0.55 }, { item: "venison", chance: 0.6, min: 1, max: 2 }], seeds: 0.3,
  },
  horned_beast: {
    name: "Gorehorn", color: "#8c5a44", role: "charge",
    hits: 6.2, dmg: 0.12, armour: 1.9, exp: 1.7, gold: 1, speed: 88, vision: 5, windup: 500, verb: "gores you!", radius: 17,
    drops: [{ item: "gore_horn", chance: 0.5 }, { item: "venison", chance: 0.4 }], seeds: 0.4,
  },
  giant_spider: {
    name: "Dread Weaver", color: "#7a3f58", role: "brood",
    hits: 6, dmg: 0.085, armour: 1, exp: 1.7, gold: 1.2, speed: 106, vision: 6, windup: 460, verb: "sinks its fangs in!", radius: 17,
    drops: [{ item: "venom_sac", chance: 0.5 }, { item: "spider_silk", chance: 0.8, min: 1, max: 3 }],
  },
  panther: {
    name: "Night Panther", color: "#3c4468", role: "stalk",
    hits: 4, dmg: 0.12, armour: 0.8, exp: 1.4, gold: 1, speed: 134, vision: 6, windup: 380, verb: "rakes you!",
    drops: [{ item: "wolf_fang", chance: 0.4 }, { item: "panther_pelt", chance: 0.4 }],
  },
  // Kelish's own; nothing else calls them.
  sapling: {
    name: "Kelish Sapling", color: "#8fb05a", role: "melee",
    hits: 1.7, dmg: 0.055, armour: 0.5, exp: 0.25, gold: 0.2, speed: 98, vision: 5, windup: 420, verb: "whips you!", radius: 10,
    drops: [{ item: "stick", chance: 0.5 }],
  },
  great_ape: {
    name: "Stonefist Ape", color: "#5a6a68", role: "hurl",
    hits: 6.6, dmg: 0.125, armour: 1.4, exp: 1.8, gold: 1.2, speed: 84, vision: 7, windup: 620, verb: "pounds you!", radius: 18,
    drops: [{ item: "stone", chance: 0.7, min: 1, max: 3 }, { item: "iron_ore", chance: 0.35 }], seeds: 0.5,
  },
};

// Same scale as ENEMIES. `dmg` is one unit of boss damage; each attack in
// bosses.js multiplies it. A boss wakes when the player comes within `wake` px
// of its spot and resets once they are more than `leash` px from it. One with a
// `maxLevel` rises with the player from `level` up to that.
const BOSSES = {
  king_slime: {
    name: "King Slime", color: "#3fae6a", level: 6, radius: 30, speed: 62, role: "boss",
    hits: 140, dmg: 0.095, armour: 1.2, exp: 9, gold: 16, wake: 230, leash: 1300,
    drops: [{ item: "slime_gel", chance: 1, min: 4, max: 7 }, { item: "hi_potion", chance: 1 }], seeds: 1,
  },
  kelish: {
    name: "Kelish, the Elder Wood", color: "#7fae5a", level: 8, radius: 27, speed: 56, role: "boss",
    hits: 150, dmg: 0.14, armour: 1.5, exp: 9.5, gold: 18, wake: 220, leash: 1400,
    drops: [{ item: "elder_bark", chance: 1, min: 2, max: 3 }, { item: "rotwood_heart", chance: 1, min: 2, max: 3 }, { item: "hi_potion", chance: 1, min: 1, max: 2 }], seeds: 1,
  },
  hollow_king: {
    name: "The Hollow King", color: "#b9a7e0", level: 10, radius: 21, speed: 84, role: "boss",
    hits: 160, dmg: 0.17, armour: 1.4, exp: 10, gold: 20, wake: 250, leash: 1100,
    drops: [{ item: "bone_shard", chance: 1, min: 3, max: 6 }, { item: "hi_potion", chance: 1, min: 1, max: 2 }],
  },
  guardian: {
    name: "Guardian of the Between", color: "#8e6fce", level: 11, maxLevel: 15, radius: 21, speed: 88, role: "boss", finalBoss: true,
    hits: 210, dmg: 0.14, armour: 1.4, exp: 12, gold: 26, wake: 900, leash: 1400,
    drops: [{ item: "moonleaf", chance: 1, min: 2, max: 4 }],
  },
};

const RANK_SCALING = {
  normal: { hp: 1, atk: 1, exp: 1, gold: 1 },
  elite: { hp: 3, atk: 1.4, exp: 3, gold: 4 },
  boss: { hp: 1, atk: 1, exp: 1, gold: 1 },
};

function referencePlayer(level) {
  return { atk: 12 + 8 * (level - 1), def: 4 + 3 * (level - 1), hp: 60 + 19 * (level - 1) };
}

function instantiateEnemy(id, level = 1, rank = "normal") {
  const template = ENEMIES[id] || BOSSES[id];
  const ref = referencePlayer(level);
  const scale = RANK_SCALING[rank];
  const def = Math.round(template.armour * (1 + (level - 1) * 1.6));
  return {
    ...template,
    id,
    level,
    rank,
    def,
    hp: Math.round(template.hits * mitigateDamage(ref.atk, def) * scale.hp),
    // The raw attack whose mitigated result against the reference DEF is `dmg`.
    atk: Math.round(((template.dmg * ref.hp * (40 + ref.def)) / 40) * scale.atk),
    exp: Math.round(((25 + 20 * level) / 8) * template.exp * scale.exp),
    gold: Math.round((4 + 3 * level) * template.gold * scale.gold),
  };
}

// ---------------------------------------------------------------------------
// Game clock: everything that used to advance "once per tile walked" (day/
// night, hunger/thirst, out-of-combat regen, monster/rabbit spawn rolls, trap
// checks) now advances once per TICK_INTERVAL_MS of real elapsed time
// instead, via accumulateGameTicks() in player.js - so the clock keeps
// moving, monsters keep roaming, and a stationary player still regenerates,
// whether they're walking, standing still, fighting, or reading a textbox.
// ---------------------------------------------------------------------------

const TICK_INTERVAL_MS = 300;
const TICKS_PER_CLOCK_STEP = 3; // a full day and night lasts about 6 min 45 s

// ---------------------------------------------------------------------------
// Day/night cycle
// ---------------------------------------------------------------------------

const DAY_LENGTH = 300;
const NIGHT_LENGTH = 150;
const CYCLE_LENGTH = DAY_LENGTH + NIGHT_LENGTH;

function getDaylightFactor(turnCount) {
  const phase = turnCount % CYCLE_LENGTH;
  if (phase < DAY_LENGTH) return 1;
  const nightPhase = phase - DAY_LENGTH; // 0..NIGHT_LENGTH-1
  const third = NIGHT_LENGTH / 3;
  if (nightPhase < third) return 1 - nightPhase / third; // dusk: 1 -> 0
  if (nightPhase < third * 2) return 0; // midnight
  return (nightPhase - third * 2) / third; // dawn: 0 -> 1
}

function isNightTime(turnCount) {
  return turnCount % CYCLE_LENGTH >= DAY_LENGTH;
}

// ---------------------------------------------------------------------------
// Live combat tuning - real-time swings/casts/monster attacks, not menus
// ---------------------------------------------------------------------------

const PLAYER_MOVE_SPEED = 150; // px/s, was 220 - slower for reaction time
const ATTACK_COOLDOWN_MS = 500;

// ---------------------------------------------------------------------------
// Free (non-tile) movement: player/monsters move continuously in any of 8
// directions and collide with the map as a circle rather than snapping
// between tile centers. tileX/tileY are still derived every frame (floor of
// the entity's center point) so range/lookup code elsewhere keeps working.
// ---------------------------------------------------------------------------

const PLAYER_RADIUS = TILE_SIZE * 0.32;
const MONSTER_RADIUS = TILE_SIZE * 0.3;
const COMBAT_CONTACT_GAP = 4; // extra px of buffer added to radius-sum contact checks

// ---------------------------------------------------------------------------
// Combat "juice": a landed hit briefly knocks its target back (wall-aware,
// decaying), freezes gameplay for a couple frames for weight, and jolts the
// camera - screenToTile/effect helpers live in player.js and main.js.
// ---------------------------------------------------------------------------

const KNOCKBACK_DURATION_MS = 200;
const KNOCKBACK_FORCE_MONSTER = 260; // px/s initial push, decaying to 0
const KNOCKBACK_FORCE_RABBIT = 220;
const KNOCKBACK_FORCE_PLAYER = 180;
const HITSTOP_MS_HIT = 45; // landing a normal hit
const HITSTOP_MS_KILL = 90; // a kill blow - a little more weight
const SHAKE_MS_HIT = 120;
const SHAKE_MAG_HIT = 2.5; // px
const SHAKE_MS_KILL = 220;
const SHAKE_MAG_KILL = 5;
const SHAKE_MS_PLAYER_HIT = 160;
const SHAKE_MAG_PLAYER_HIT = 4;
const HITSTOP_DT_SCALE = 0.08; // gameplay dt is multiplied by this during hit-stop - a near-freeze, not a hard stop
const CAMERA_LERP_SPEED = 10; // higher = camera catches up to the player faster

// Melee/ranged attacks aim along a continuous angle (toward the mouse)
// instead of snapping to 4 cardinal directions, so swings/fireballs can fire
// diagonally. MELEE_HALF_ANGLE spans the same 120-degree cone the old 3-tile
// hitbox covered.
const MELEE_RANGE = TILE_SIZE * 1.55;
const MELEE_HALF_ANGLE = Math.PI / 3;

// ---------------------------------------------------------------------------
// Dash: up to DASH_MAX_CHARGES uses, each charge recharging independently
// over DASH_RECHARGE_MS. Travels DASH_DISTANCE, animated (not instant) over
// DASH_DURATION_MS, in whichever movement direction is held alongside Q (or
// the player's current facing if none is held).
// ---------------------------------------------------------------------------

const DASH_MAX_CHARGES = 3;
const DASH_RECHARGE_MS = 15000;
const DASH_DISTANCE = TILE_SIZE * 3;
const DASH_DURATION_MS = 160;

// ---------------------------------------------------------------------------
// Monster corpses: a defeated monster/rabbit drops its item loot as a corpse
// in the world instead of straight into the inventory. A "Loot" popup near
// it loots everything at once; clicking the corpse directly opens a panel to
// choose individual items. Unlooted corpses fade away after a while.
// ---------------------------------------------------------------------------

const CORPSE_LOOT_RANGE = TILE_SIZE * 1.4;
const CORPSE_DESPAWN_MS = 90000;
const SWING_ANIM_MS = 220; // how long the melee swing arc animates for
const STAFF_SWING_ANIM_MS = 260; // how long a staff bonk/thrust animates for
const FIST_SWING_ANIM_MS = 160; // how long a barehanded jab animates for
const CAST_ANIM_MS = 380; // how long the fireball cast glow (staff/hands) animates for
const TOOL_SWING_ANIM_MS = 250; // how long the axe/pickaxe lunge animates for
const RESOURCE_HITS_REQUIRED = 3; // hits needed to fell a tree or break a boulder
const MONSTER_ATTACK_INTERVAL_MS = 900; // from one attack landing to the next wind-up starting
const FATAL_PARRY_COOLDOWN_MS = 15000;
const FURNACE_LONG_PRESS_MS = 700;
const CROUCH_SPEED_MULT = 0.6; // crouching slows the player further
const REGEN_COOLDOWN_MS = 8000; // ms after last taking damage or landing a hit before HP/MP regen can resume
const HP_REGEN_PER_TILE = 3;
const MP_REGEN_PER_TILE = 1;
const HOTBAR_SIZE = 9;
const HOTBAR_ITEM_COOLDOWN_MS = 10000; // per-slot cooldown for a dragged-on consumable

// ---------------------------------------------------------------------------
// Slow: a mage bolt that, on hitting a monster, halves its move speed for a
// while - travels and is aimed exactly like Fireball, but debuffs instead of
// damaging.
// ---------------------------------------------------------------------------

const SLOW_COOLDOWN_MS = 12000; // on top of the shared attack cooldown
const SLOW_SPEED_MULT = 0.5; // the hit monster's move speed while slowed

// ---------------------------------------------------------------------------
// Character attributes: 3 points to distribute per level-up (on top of the
// automatic per-level growth every class already gets), spent from the
// Profile tab. Strength adds flat ATK, Defence adds flat DEF, Mind adds both
// max MP and a magic-damage multiplier for spells (Fireball, Slow).
// ---------------------------------------------------------------------------

const STAT_POINTS_PER_LEVEL = 3;
const STR_ATK_PER_POINT = 2;
const DEF_PER_POINT = 1;
const MIND_MP_PER_POINT = 5;
const MIND_MAGIC_DMG_PER_POINT = 0.02; // +2% magic damage per point

// ---------------------------------------------------------------------------
// Placement: choosing where to put a crafted item with the mouse, within a
// short range of the player rather than only the tile directly ahead.
// ---------------------------------------------------------------------------

const PLACEMENT_RANGE = 2; // tiles, Chebyshev distance from the player

// ---------------------------------------------------------------------------
// Poisoning: a chance from drinking Dirty Water. Ticks HP damage once a
// second while active, but never pushes HP below the floor.
// ---------------------------------------------------------------------------

const POISON_DURATION_MS = 5000;
const POISON_DAMAGE_PER_TICK = 5;
const POISON_HP_FLOOR = 10;

// ---------------------------------------------------------------------------
// Survival: hunger/thirst drain slowly over time, restored by eating/
// drinking. Empty of either starts chipping away at HP.
// ---------------------------------------------------------------------------

const HUNGER_MAX = 100;
const THIRST_MAX = 100;
const HUNGER_DECAY_PER_TILE = 0.02;
const THIRST_DECAY_PER_TILE = 0.03;
const STARVATION_DAMAGE = 1;
const STARVATION_INTERVAL_TILES = 4; // hunger/thirst at 0 costs 1 HP every N ticks

// ---------------------------------------------------------------------------
// Rabbits: harmless critters that wander tall grass, caught with a placed
// Basic Trap rather than fought - capped per-map like field monsters.
// ---------------------------------------------------------------------------

const RABBIT_SPAWN_CHANCE = 0.08;
const RABBIT_MOVE_SPEED = 110; // px/s
const TRAP_CATCH_CHANCE = 0.2; // per monster-turn tick, while a rabbit is adjacent to an unloaded trap
const RABBIT_NOTICE_RADIUS = 3; // tiles - a rabbit within this of the player flees instead of wandering
const RABBIT_MAX_HP = 14; // low HP so it still dies fast, but takes real hits like a monster instead of one melee swing

// ---------------------------------------------------------------------------
// Interacting at range: clicking directly on an NPC or a placed object
// (crafting table, chest, furnace, trap, bed) opens it without needing to
// walk up and face it, as long as it's within this many tiles.
// ---------------------------------------------------------------------------

const INTERACT_CLICK_RANGE = 4;

// ---------------------------------------------------------------------------
// Foraging: standing near a bush, herb patch, moonleaf patch, or sand patch
// offers a clickable "Forage" popup. Each source has its own loot table and
// roll range; every forage also has a separate chance of a bonus Stick
// and/or Flint on top of its normal drops.
// ---------------------------------------------------------------------------

const FORAGE_SOURCES = {
  [TILE.BUSH]: { table: ["stick", "stone", "healing_herb", "berry"], minRolls: 1, maxRolls: 2 },
  [TILE.HERB]: { table: ["healing_herb"], minRolls: 1, maxRolls: 1 },
  [TILE.MOONLEAF]: { table: ["moonleaf"], minRolls: 1, maxRolls: 1 },
  [TILE.SAND]: { table: ["sand"], minRolls: 1, maxRolls: 2 },
};
const FORAGE_BONUS_CHANCE = 0.35; // independent chance of a bonus Stick, and again for a bonus Flint

// ---------------------------------------------------------------------------
// Fishing: standing near water with a Fishing Rod shows a "Press F to fish"
// prompt. F casts and, after a short wait, starts a minigame - hold Up/Down
// (or W/S) to move a green catch-box and keep the fish inside it. The fish
// drifts on its own, more erratically for a bigger/rarer catch; staying on
// it fills a progress meter, drifting off it drains that meter.
// ---------------------------------------------------------------------------

const FISH_CAST_MS = 500; // line-toss animation before the bobber settles
const FISH_WAIT_MIN_MS = 900;
const FISH_WAIT_MAX_MS = 2200;

const FISH_RARITY_TABLE = [
  { id: "fish_small", weight: 50 },
  { id: "fish_medium", weight: 25 },
  { id: "fish_large", weight: 10 },
  { id: "fish_extra_large", weight: 9 },
  { id: "fish_golden", weight: 6 },
];

// Difficulty 0..1 - how fast/erratically the fish drifts in the minigame bar.
const FISH_DIFFICULTY = {
  fish_small: 0.28,
  fish_medium: 0.48,
  fish_large: 0.68,
  fish_extra_large: 0.85,
  fish_golden: 1,
};

const FISH_MINIGAME_BAR_HEIGHT = 240; // px, screen space
const FISH_MINIGAME_BOX_HEIGHT_FRAC = 0.28; // fraction of the bar the catch-box covers
const FISH_MINIGAME_BOX_SPEED = 1.5; // fraction of the bar per second while held
const FISH_MINIGAME_FILL_RATE = 0.5; // progress per second while the fish is inside the box
const FISH_MINIGAME_DRAIN_RATE = 0.28; // progress per second while the fish is outside the box

function rollFishCatch() {
  const roll = Math.random() * 100;
  let acc = 0;
  for (const entry of FISH_RARITY_TABLE) {
    acc += entry.weight;
    if (roll < acc) return entry.id;
  }
  return FISH_RARITY_TABLE[0].id;
}
