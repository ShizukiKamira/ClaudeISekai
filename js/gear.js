// ---------------------------------------------------------------------------
// Gear: rarities, equipment slots, random item generation, legendary effects,
// and the smith's upgrading, salvaging and rotating stock.
//
// A generated item is a small plain-JSON spec in gearSpecs plus the full
// ITEMS entry derived from it, so ITEMS[id] works for it like any other item.
// Events: itemEquipped {item, slot}   itemUpgraded {item, plus}
// ---------------------------------------------------------------------------

// power scales base stats, affixes is how many random bonuses it rolls, dust
// is what salvaging one is worth.
const RARITIES = {
  common: { label: "Common", color: "#cfd8cf", rank: 0, power: 1, affixes: 0, price: 1, dust: 0 },
  uncommon: { label: "Uncommon", color: "#5fcf6a", rank: 1, power: 1.15, affixes: 1, price: 1.8, dust: 1 },
  rare: { label: "Rare", color: "#5aa9f7", rank: 2, power: 1.3, affixes: 2, price: 3.5, dust: 3 },
  epic: { label: "Epic", color: "#bb86f7", rank: 3, power: 1.5, affixes: 3, price: 7, dust: 6 },
  legendary: { label: "Legendary", color: "#ff9a3c", rank: 4, power: 1.6, affixes: 4, price: 14, dust: 12 },
};

function rarityOf(itemId) {
  return RARITIES[ITEMS[itemId] && ITEMS[itemId].rarity] || RARITIES.common;
}

// Each slot's id is also the player field holding the equipped item's id.
const EQUIP_SLOTS = [
  { id: "weapon", label: "Weapon", dropWeight: 26, price: 1.3 },
  { id: "helmet", label: "Helmet", dropWeight: 16, price: 0.9 },
  { id: "armor", label: "Armour", dropWeight: 18, price: 1.1 },
  { id: "boots", label: "Boots", dropWeight: 15, price: 0.9 },
  { id: "ring", label: "Ring", dropWeight: 13, price: 0.9 },
  { id: "accessory", label: "Accessory", dropWeight: 12, price: 0.9 },
];

// The slot an item goes in, or null if it can't be worn.
function equipSlotOf(itemId) {
  const data = ITEMS[itemId];
  if (!data) return null;
  if (data.slot) return data.slot;
  return data.type === "weapon" || data.type === "accessory" ? data.type : null;
}

function isEquipped(player, itemId) {
  const slot = equipSlotOf(itemId);
  return !!slot && player[slot] === itemId;
}

// score: how much one point is worth when comparing two items at a glance.
const STAT_INFO = {
  atk: { label: "Attack", flat: true, score: 1 },
  def: { label: "Defence", flat: true, score: 1.4 },
  maxHp: { label: "Max HP", flat: true, score: 0.2 },
  maxMp: { label: "Max MP", flat: true, score: 0.15 },
  hpRegen: { label: "HP Regen", flat: true, score: 1.5 },
  mpRegen: { label: "MP Regen", flat: true, score: 1.5 },
  magic: { label: "Magic Power", score: 45 },
  critChance: { label: "Crit Chance", score: 60 },
  critDamage: { label: "Crit Damage", score: 20 },
  dodge: { label: "Dodge", score: 60 },
  lifesteal: { label: "Life Steal", score: 80 },
  moveSpeed: { label: "Move Speed", score: 35 },
  attackSpeed: { label: "Attack Speed", score: 45 },
  cooldownReduction: { label: "Cooldown", score: 45 },
  damage: { label: "All Damage", score: 60 },
  damageReduction: { label: "Damage Reduction", score: 60 },
  parry: { label: "Parry Chance", score: 60 },
  goldFind: { label: "Gold Find", score: 8 },
  expGain: { label: "EXP Gain", score: 12 },
};

// "+12 Attack", "-2.5% Dodge". Cooldown reduction reads as a reduction.
function formatStat(key, value) {
  const info = STAT_INFO[key] || { label: key, flat: true };
  const shown = info.flat ? Math.round(Math.abs(value)) : Math.round(Math.abs(value) * 1000) / 10;
  const positive = key === "cooldownReduction" ? value < 0 : value >= 0;
  return `${positive ? "+" : "-"}${shown}${info.flat ? "" : "%"} ${info.label}`;
}

// --- what can be generated -------------------------------------------------

// [value at level 0, per level]
const WEAPON_NAMES = {
  sword: ["Shortsword", "Arming Sword", "Longsword", "Broadsword", "Greatsword"],
  dagger: ["Knife", "Dirk", "Stiletto", "Kris", "Fangblade"],
  staff: ["Rod", "Gnarled Staff", "Quarterstaff", "War Staff", "Archstaff"],
  bow: ["Shortbow", "Hunting Bow", "Recurve", "Longbow", "Greatbow"],
};

const GEAR_KINDS = {
  sword: { slot: "weapon", atk: [2.4, 0.75], names: WEAPON_NAMES.sword },
  dagger: { slot: "weapon", atk: [2, 0.65], implicit: { attackSpeed: [0.05, 0], critChance: [0.02, 0] }, names: WEAPON_NAMES.dagger },
  staff: { slot: "weapon", atk: [2, 0.65], implicit: { magic: [0.03, 0.002] }, names: WEAPON_NAMES.staff },
  bow: { slot: "weapon", atk: [2.2, 0.7], implicit: { critDamage: [0.05, 0.004] }, names: WEAPON_NAMES.bow },

  cloth_helmet: { slot: "helmet", style: "cloth", def: [0.3, 0.1], implicit: { maxMp: [2, 0.4] }, names: ["Hood", "Circlet", "Mage's Hood"] },
  leather_helmet: { slot: "helmet", style: "leather", def: [0.5, 0.11], implicit: { critChance: [0.01, 0] }, names: ["Cap", "Hunter's Hood", "Mask"] },
  plate_helmet: { slot: "helmet", style: "plate", def: [0.6, 0.17], names: ["Helm", "Sallet", "Greathelm"] },
  cloth_armor: { slot: "armor", style: "cloth", def: [0.7, 0.2], implicit: { maxMp: [4, 0.8] }, names: ["Robe", "Vestment", "Raiment"] },
  leather_armor: { slot: "armor", style: "leather", def: [0.9, 0.2], implicit: { maxHp: [2, 0.3], dodge: [0.01, 0] }, names: ["Jerkin", "Brigandine", "Stalker's Coat"] },
  plate_armor: { slot: "armor", style: "plate", def: [1.1, 0.25], implicit: { maxHp: [2, 0.5] }, names: ["Hauberk", "Breastplate", "Warplate"] },
  cloth_boots: { slot: "boots", style: "cloth", def: [0.3, 0.08], implicit: { moveSpeed: [0.03, 0], maxMp: [2, 0.3] }, names: ["Slippers", "Sandals", "Silk Steps"] },
  leather_boots: { slot: "boots", style: "leather", def: [0.4, 0.1], implicit: { moveSpeed: [0.04, 0] }, names: ["Boots", "Striders", "Wayfarers"] },
  plate_boots: { slot: "boots", style: "plate", def: [0.6, 0.12], implicit: { moveSpeed: [0.02, 0] }, names: ["Greaves", "Sabatons", "War Boots"] },

  ring: { slot: "ring", atk: [0.6, 0.1], names: ["Band", "Ring", "Signet"] },
  accessory: { slot: "accessory", implicit: { maxHp: [2, 0.5] }, names: ["Charm", "Talisman", "Amulet"] },
};

const SLOT_CATEGORY = { weapon: "weapons", helmet: "armor", armor: "armor", boots: "armor", ring: "accessories", accessory: "accessories" };
const SLOT_TYPE = { weapon: "weapon", helmet: "armor", armor: "armor", boots: "armor", ring: "ring", accessory: "accessory" };

// Drops lean heavily toward what the class can use.
const CLASS_GEAR = {
  mage: {
    weapon: { staff: 82, dagger: 10, sword: 4, bow: 4 },
    style: { cloth: 78, leather: 17, plate: 5 },
    affixes: { magic: 5, maxMp: 3, mpRegen: 2, cooldownReduction: 3, critChance: 2, parry: 0 },
  },
  swordsman: {
    weapon: { sword: 72, dagger: 20, staff: 3, bow: 5 },
    style: { plate: 78, leather: 17, cloth: 5 },
    affixes: { atk: 3, def: 3, maxHp: 3, lifesteal: 2, critChance: 2, attackSpeed: 2, parry: 2, magic: 0.1, mpRegen: 0.3 },
  },
  ranger: {
    weapon: { bow: 80, dagger: 14, sword: 4, staff: 2 },
    style: { leather: 78, cloth: 11, plate: 11 },
    affixes: { critChance: 4, critDamage: 3, attackSpeed: 3, dodge: 2, moveSpeed: 2, atk: 2, magic: 0.1, mpRegen: 0.3, parry: 0 },
  },
};
const ANY_CLASS_GEAR = {
  weapon: { sword: 1, dagger: 1, staff: 1, bow: 1 },
  style: { cloth: 1, leather: 1, plate: 1 },
  affixes: { parry: 0 },
};

const GEAR_AFFIXES = {
  atk: { prefix: "Brutal", suffix: "of Might", value: [0.6, 0.12], slots: ["weapon", "ring", "accessory", "helmet"] },
  def: { prefix: "Sturdy", suffix: "of the Tortoise", value: [0.6, 0.09], slots: ["helmet", "armor", "boots", "accessory"] },
  maxHp: { prefix: "Vital", suffix: "of the Bear", value: [3, 0.45], slots: ["helmet", "armor", "boots", "ring", "accessory"] },
  maxMp: { prefix: "Runed", suffix: "of the Deep Well", value: [3, 0.8], slots: ["weapon", "helmet", "armor", "ring", "accessory"] },
  hpRegen: { prefix: "Mending", suffix: "of Renewal", value: [1, 0.05], slots: ["armor", "ring", "accessory"] },
  mpRegen: { prefix: "Flowing", suffix: "of the Spring", value: [1, 0.05], slots: ["helmet", "ring", "accessory"] },
  magic: { prefix: "Arcane", suffix: "of Sorcery", value: [0.012, 0.0011], slots: ["weapon", "helmet", "armor", "ring", "accessory"] },
  critChance: { prefix: "Keen", suffix: "of the Hawk", value: [0.012, 0.0008], slots: ["weapon", "helmet", "ring", "accessory"] },
  critDamage: { prefix: "Savage", suffix: "of Ruin", value: [0.04, 0.003], slots: ["weapon", "ring", "accessory"] },
  dodge: { prefix: "Elusive", suffix: "of the Fox", value: [0.01, 0.0006], slots: ["armor", "boots", "accessory"] },
  lifesteal: { prefix: "Thirsting", suffix: "of the Leech", value: [0.01, 0.0006], slots: ["weapon", "ring"] },
  moveSpeed: { prefix: "Fleet", suffix: "of the Hare", value: [0.02, 0.001], slots: ["boots"] },
  attackSpeed: { prefix: "Swift", suffix: "of Haste", value: [0.015, 0.001], slots: ["weapon", "ring", "boots"] },
  cooldownReduction: { prefix: "Focused", suffix: "of Clarity", value: [0.02, 0.001], slots: ["weapon", "helmet", "accessory"] },
  goldFind: { prefix: "Gilded", suffix: "of Greed", value: [0.08, 0.008], slots: ["ring", "accessory", "boots"] },
  expGain: { prefix: "Learned", suffix: "of the Scholar", value: [0.04, 0.004], slots: ["helmet", "accessory"] },
  // Read by combat.js and classskills.js; only a swordsman can parry.
  damage: { prefix: "Fierce", suffix: "of Wrath", value: [0.012, 0.0008], slots: ["weapon", "ring"] },
  damageReduction: { prefix: "Warded", suffix: "of the Bulwark", value: [0.01, 0.0006], slots: ["helmet", "armor"] },
  parry: { prefix: "Vigilant", suffix: "of Parrying", value: [0.012, 0.0008], slots: ["weapon", "accessory"] },
};

const EPIC_FIRST = ["Dusk", "Bramble", "Hollow", "Moon", "Ash", "Gloom", "Star", "Storm", "Thorn", "Raven"];
const EPIC_SECOND = {
  weapon: ["brand", "fang", "song", "reaver"],
  helmet: ["crown", "gaze", "brow"],
  armor: ["ward", "shroud", "guard"],
  boots: ["stride", "tread", "step"],
  ring: ["coil", "loop", "seal"],
  accessory: ["heart", "eye", "whisper"],
};

// --- legendaries -----------------------------------------------------------
// on: GameEvents handlers that only run while the item is worn.
// stats(player): extra bonuses that depend on the moment.

const LEGENDARIES = {
  emberfall: {
    kind: "staff", name: "Emberfall", tint: "#e8632a", affixes: ["magic", "critChance", "maxMp", "cooldownReduction"],
    desc: "The wood still remembers the night it burned.",
    effect: "Critical hits set the target ablaze for 4 seconds.",
    on: {
      monsterHit: (state, { monster, crit, periodic }) => {
        if (crit && !periodic) applyStatus(state, monster, "burn", { ms: 4000, power: Math.max(2, Math.round(playerAtk(state.player) * 0.2)) });
      },
    },
  },
  winters_regret: {
    kind: "sword", name: "Winter's Regret", tint: "#8ec9e8", affixes: ["atk", "critDamage", "lifesteal", "attackSpeed"],
    desc: "It has never once been warm to the touch.",
    effect: "Hits have a 25% chance to chill the target, slowing it for 3 seconds.",
    on: {
      monsterHit: (state, { monster, periodic }) => {
        if (!periodic && Math.random() < 0.25) applyCrowdControl(state, monster, "slow", 3000);
      },
    },
  },
  packfang: {
    kind: "dagger", name: "Packfang", tint: "#9aa8b8", affixes: ["atk", "critChance", "lifesteal", "critDamage"],
    desc: "One wolf is a warning. The blade remembers the rest.",
    effect: "Kills quicken you: +20% attack speed for 6 seconds.",
    on: {
      monsterKilled: (state) => applyStatus(state, state.player, "quickened", { ms: 6000, power: 1 }),
    },
  },
  thornsong: {
    kind: "bow", name: "Thornsong", tint: "#6fbf5a", affixes: ["atk", "critChance", "critDamage", "attackSpeed"],
    desc: "Strung with a living vine. It hums before it bites.",
    effect: "Hits have a 30% chance to send a thorn into another foe nearby for half damage.",
    on: {
      monsterHit: (state, { monster, dmg, periodic }) => {
        if (periodic || Math.random() >= 0.3) return;
        const reach = TILE_SIZE * 4;
        const next = state.monsters.find((m) => m !== monster && m.currentHp > 0 && Math.hypot(m.pixelX - monster.pixelX, m.pixelY - monster.pixelY) <= reach);
        if (next) damageMonster(state, next, Math.max(1, Math.round(dmg / 2)), { periodic: true });
      },
    },
  },
  hollow_crown: {
    kind: "plate_helmet", name: "The Hollow Crown", tint: "#c7a75f", affixes: ["maxHp", "def", "atk", "critChance"],
    desc: "Whoever wore it last did not take it off willingly.",
    effect: "While below 35% HP you gain +50% Defence from this and your other gear.",
    stats: (player) => (player.hp < player.maxHp * 0.35 ? { def: Math.round(wornStat(player, "def") * 0.5) } : null),
  },
  oakheart: {
    kind: "plate_armor", name: "Oakheart Plate", tint: "#7a9a4a", affixes: ["maxHp", "def", "hpRegen", "dodge"],
    desc: "Bark over iron. In spring it still puts out leaves.",
    effect: "Attackers take 40% of the damage they deal to you.",
    on: {
      playerHit: (state, { dmg, source }) => {
        if (source && source.enemy && state.monsters.includes(source)) damageMonster(state, source, Math.max(1, Math.round(dmg * 0.4)), { periodic: true });
      },
    },
  },
  lastlight_boots: {
    kind: "leather_boots", name: "Lastlight Striders", tint: "#f6d97a", affixes: ["moveSpeed", "dodge", "maxHp", "attackSpeed"],
    desc: "Made for someone who had to be home before dark.",
    effect: "Each kill restores one dash charge.",
    on: {
      monsterKilled: (state) => {
        state.player.dashCharges = Math.min(DASH_MAX_CHARGES, state.player.dashCharges + 1);
      },
    },
  },
  second_breath: {
    kind: "ring", name: "Second Breath", tint: "#e8c97a", gem: "#f2f2ec", affixes: ["maxHp", "lifesteal", "critChance", "atk"],
    desc: "Warm, as if someone had only just taken it off.",
    effect: "Once every 90 seconds, a blow that would kill you leaves you at 25% HP instead.",
    on: {
      playerDying: (state) => {
        const p = state.player;
        if (gameNow() < p.secondBreathReadyAt) return;
        p.secondBreathReadyAt = gameNow() + 90000;
        p.hp = Math.ceil(p.maxHp * 0.25);
        p.hpFloatText = { text: "Second Breath!", until: gameNow() + 700 };
        logEvent(state, "Second Breath pulls you back from the edge.", "heal");
        playSound("heal");
      },
    },
  },
  locket_two_worlds: {
    kind: "accessory", name: "Locket of Two Worlds", tint: "#8e6fce", gem: "#8ec9e8", affixes: ["maxHp", "maxMp", "magic", "expGain"],
    desc: "Two portraits, one of each home. Neither of them is finished.",
    effect: "Potions and food restore 50% more.",
  },
};

function wearsLegendary(player, legendaryId) {
  return EQUIP_SLOTS.some((s) => player[s.id] && ITEMS[player[s.id]] && ITEMS[player[s.id]].legendary === legendaryId);
}

for (const [id, def] of Object.entries(LEGENDARIES)) {
  for (const [event, fn] of Object.entries(def.on || {})) {
    GameEvents.on(event, (state, payload) => {
      if (wearsLegendary(state.player, id)) fn(state, payload);
    });
  }
}

// --- generation ------------------------------------------------------------

function rollWeighted(weights) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  let roll = Math.random() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [key, w] of entries) {
    roll -= w;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1][0];
}

function rollOne(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// Whole numbers for flat stats, half-percent steps for fractions.
function roundStat(key, value) {
  if (STAT_INFO[key].flat) return Math.max(1, Math.round(value));
  return Math.max(0.005, Math.round(value * 200) / 200);
}

function rollAffixes(keys, level, rarity, minRoll = 0.75) {
  return keys.map((key) => {
    const [base, perLevel] = GEAR_AFFIXES[key].value;
    const roll = minRoll + Math.random() * (1 - minRoll);
    return [key, roundStat(key, (base + perLevel * level) * RARITIES[rarity].power * roll)];
  });
}

function pickAffixKeys(slot, count, classGear) {
  const weights = {};
  for (const [key, def] of Object.entries(GEAR_AFFIXES)) {
    if (def.slots.includes(slot)) weights[key] = classGear.affixes[key] ?? 1;
  }
  const keys = [];
  while (keys.length < count && Object.keys(weights).length) {
    const key = rollWeighted(weights);
    delete weights[key];
    keys.push(key);
  }
  return keys;
}

function nameGear(slot, kind, level, rarity, affixes) {
  const names = GEAR_KINDS[kind].names;
  const base = names[Math.min(names.length - 1, Math.floor(((level - 1) * names.length) / 15))];
  if (!affixes.length) return base;
  const first = GEAR_AFFIXES[affixes[0][0]];
  if (rarity === "epic") return `${rollOne(EPIC_FIRST)}${rollOne(EPIC_SECOND[slot])} ${first.suffix}`;
  if (affixes.length === 1) return Math.random() < 0.5 ? `${first.prefix} ${base}` : `${base} ${first.suffix}`;
  return `${first.prefix} ${base} ${GEAR_AFFIXES[affixes[1][0]].suffix}`;
}

// Makes a random piece of equipment and registers it in ITEMS, returning its
// id; the caller hands it out with addItem(state, id, 1). Everything is
// optional. A legendary is always one of the hand-made LEGENDARIES. `worn` is
// a creature's own piece, { kind, name, desc, tint? }, and keeps its name.
function createGearItem({ level, rarity, slot, classId, crafted, worn } = {}) {
  const p = state.player;
  level = Math.max(1, Math.round(level || p.level));
  const classGear = CLASS_GEAR[classId || p.class] || ANY_CLASS_GEAR;
  rarity = RARITIES[rarity] ? rarity : rollWeighted({ common: 55, uncommon: 32, rare: 10, epic: 3 });
  if (worn) slot = GEAR_KINDS[worn.kind].slot;
  slot = SLOT_TYPE[slot] ? slot : rollWeighted(Object.fromEntries(EQUIP_SLOTS.map((s) => [s.id, s.dropWeight])));

  if (rarity === "legendary" && !worn) {
    const options = Object.keys(LEGENDARIES).filter((id) => GEAR_KINDS[LEGENDARIES[id].kind].slot === slot);
    const legendary = rollWeighted(Object.fromEntries(options.map((id) => [id, slot === "weapon" ? classGear.weapon[LEGENDARIES[id].kind] : 1])));
    const def = LEGENDARIES[legendary];
    return registerGear({ kind: def.kind, level, rarity, legendary, affixes: rollAffixes(def.affixes, level, rarity, 0.9) });
  }

  let kind = slot; // rings and accessories have just the one
  if (worn) kind = worn.kind;
  else if (slot === "weapon") kind = rollWeighted(classGear.weapon);
  else if (!GEAR_KINDS[slot]) kind = `${rollWeighted(classGear.style)}_${slot}`;
  const affixes = rollAffixes(pickAffixKeys(slot, RARITIES[rarity].affixes, classGear), level, rarity);
  const spec = { kind, level, rarity, name: nameGear(slot, kind, level, rarity, affixes), affixes };
  if (crafted) spec.crafted = true;
  if (worn) Object.assign(spec, { name: worn.name, desc: worn.desc, tint: worn.tint });
  return registerGear(spec);
}

// --- registry and saving ---------------------------------------------------

// id -> { kind, level, rarity, name?, affixes: [[statKey, value]], plus?,
//         desc?, tint?, legendary?, crafted?, base?: static item id it was
//         upgraded from }
const gearSpecs = {};
const gearBornAt = {}; // id -> performance.now(), so a just-made item survives until it is handed out
const GEAR_ORPHAN_GRACE_MS = 120000;
let gearSeq = 0;

function registerGear(spec) {
  gearSeq += 1;
  const id = `gear_${gearSeq}`;
  ITEMS[id] = gearItemFromSpec(spec);
  gearSpecs[id] = spec;
  gearBornAt[id] = performance.now();
  return id;
}

function forgetGear(id) {
  delete ITEMS[id];
  delete gearSpecs[id];
  delete gearBornAt[id];
}

const UPGRADE_MAX = 5;

const UPGRADE_HP = 1; // per +n on anything but a weapon

function upgradedStat(key, value, plus, rate) {
  const scaled = value * (1 + rate * plus);
  return STAT_INFO[key].flat ? Math.round(scaled) : Math.round(scaled * 1000) / 1000;
}

function gearItemFromSpec(spec) {
  const plus = spec.plus || 0;
  let item;
  if (spec.base) {
    item = { ...ITEMS[spec.base], stats: { ...ITEMS[spec.base].stats }, affixes: [], base: spec.base };
  } else {
    const kind = GEAR_KINDS[spec.kind];
    const rarity = RARITIES[spec.rarity];
    const legendary = LEGENDARIES[spec.legendary];
    const slot = EQUIP_SLOTS.find((s) => s.id === kind.slot);
    const at = (key, [base, perLevel]) => roundStat(key, (base + perLevel * (spec.level + 1)) * rarity.power);
    item = {
      name: legendary ? legendary.name : spec.name,
      desc: legendary ? legendary.desc : spec.desc || "",
      tint: spec.tint,
      type: SLOT_TYPE[kind.slot],
      category: SLOT_CATEGORY[kind.slot],
      slot: kind.slot,
      style: kind.style,
      weaponKind: kind.slot === "weapon" ? spec.kind : undefined,
      rarity: spec.rarity,
      ilvl: spec.level,
      atkBonus: kind.atk ? at("atk", kind.atk) : 0,
      defBonus: kind.def ? at("def", kind.def) : 0,
      stats: {},
      affixes: spec.affixes,
      value: spec.crafted ? 40 : Math.round((12 + 10 * spec.level) * slot.price * rarity.price),
      crafted: !!spec.crafted,
    };
    for (const [key, range] of Object.entries(kind.implicit || {})) item.stats[key] = at(key, range);
    if (legendary) Object.assign(item, { legendary: spec.legendary, effect: legendary.effect, tint: legendary.tint, gem: legendary.gem });
  }
  item.generated = true;
  item.plus = plus;
  if (plus) {
    item.name += ` +${plus}`;
    // A percentage of an early item's small numbers often rounds to nothing,
    // so every level is also guaranteed one gain: Attack, or a little HP.
    const weapon = item.type === "weapon";
    if (item.atkBonus) item.atkBonus = Math.max(upgradedStat("atk", item.atkBonus, plus, 0.12), item.atkBonus + (weapon ? plus : Math.ceil(plus / 2)));
    if (item.defBonus) item.defBonus = Math.max(upgradedStat("def", item.defBonus, plus, 0.12), item.defBonus + Math.ceil(plus / 2));
    for (const key of Object.keys(item.stats)) item.stats[key] = upgradedStat(key, item.stats[key], plus, 0.12);
    if (!weapon) item.stats.maxHp = (item.stats.maxHp || 0) + UPGRADE_HP * plus;
    item.affixes = item.affixes.map(([key, value]) => [key, upgradedStat(key, value, plus, 0.05)]);
    item.value = Math.round(item.value * (1 + 0.08 * plus));
  }
  return item;
}

// Every generated item id mentioned anywhere that outlives this moment.
function referencedGear(state) {
  const seen = new Set();
  const scan = (value) => {
    // Whole ids only: a counter keyed "gain:gear_12" isn't holding the item.
    for (const [, id] of (JSON.stringify(value) || "").matchAll(/"(gear_\d+)"/g)) seen.add(id);
  };
  scan({ ...state.player, lockedItems: null });
  scan(state.flags);
  for (const bundle of [state, ...Object.values(state.locationStore)]) {
    scan([bundle.placedObjects, bundle.corpses, bundle.itemPickups]);
    for (const m of bundle.monsters || []) scan(m.enemy.drops);
  }
  for (const [key, def] of Object.entries(SAVE_SECTIONS)) {
    if (key !== "gear") scan(def.save(state));
  }
  if (smithStock) scan(smithStock.items);
  return seen;
}

registerSaveSection("gear", {
  save(state) {
    const live = referencedGear(state);
    const items = {};
    for (const id of Object.keys(gearSpecs)) {
      if (live.has(id)) items[id] = gearSpecs[id];
      else if (performance.now() - gearBornAt[id] > GEAR_ORPHAN_GRACE_MS) forgetGear(id);
    }
    const p = state.player;
    p.lockedItems = p.lockedItems.filter((id) => ITEMS[id]);
    return { seq: gearSeq, items, smith: smithStock };
  },

  load(state, data) {
    for (const id of Object.keys(gearSpecs)) forgetGear(id);
    smithStock = (data && data.smith) || null;
    for (const [id, spec] of Object.entries((data && data.items) || {})) {
      if (spec.base ? !ITEMS[spec.base] : !GEAR_KINDS[spec.kind]) continue;
      ITEMS[id] = gearItemFromSpec(spec);
      gearSpecs[id] = spec;
      gearBornAt[id] = performance.now();
    }
    // Never hand out an id again, whichever of the save or this session has
    // counted further.
    gearSeq = Math.max(gearSeq, (data && data.seq) || 0, ...Object.keys(gearSpecs).map((id) => Number(id.slice(5))));
    const p = state.player;
    p.lockedItems = p.lockedItems.filter((id) => ITEMS[id]);
    for (const slot of EQUIP_SLOTS) {
      const id = p[slot.id];
      if (id && (equipSlotOf(id) !== slot.id || !p.inventory.some((e) => e.item === id))) p[slot.id] = null;
    }
  },
});

GameEvents.on("newGame", (state) => {
  smithStock = null;
  const live = referencedGear(state);
  for (const id of Object.keys(gearSpecs)) if (!live.has(id)) forgetGear(id);
});

// --- worn stats ------------------------------------------------------------

const itemStatCache = new WeakMap();

// Everything an item grants, as { statKey: total }. Takes the ITEMS entry
// itself; itemStats looks one up by id.
function itemStatsOf(data) {
  if (itemStatCache.has(data)) return itemStatCache.get(data);
  const total = { ...data.stats };
  const add = (key, value) => {
    if (value) total[key] = (total[key] || 0) + value;
  };
  add("atk", data.atkBonus);
  add("def", data.defBonus);
  for (const [key, value] of data.affixes || []) add(key, value);
  itemStatCache.set(data, total);
  return total;
}

function itemStats(itemId) {
  return ITEMS[itemId] ? itemStatsOf(ITEMS[itemId]) : {};
}

function wornStat(player, key) {
  let total = 0;
  for (const slot of EQUIP_SLOTS) {
    if (player[slot.id]) total += itemStats(player[slot.id])[key] || 0;
  }
  return total;
}

registerStatSource((player) => {
  const total = {};
  for (const slot of EQUIP_SLOTS) {
    const id = player[slot.id];
    if (!id || !ITEMS[id]) continue;
    for (const [key, value] of Object.entries(itemStats(id))) total[key] = (total[key] || 0) + value;
    const legendary = LEGENDARIES[ITEMS[id].legendary];
    const extra = legendary && legendary.stats && legendary.stats(player);
    for (const [key, value] of Object.entries(extra || {})) total[key] = (total[key] || 0) + value;
  }
  return total;
});

function gearScore(itemId, classId) {
  let score = 0;
  for (const [key, value] of Object.entries(itemStats(itemId))) {
    const useless = key === "magic" && classId !== "mage";
    score += value * (useless ? 0 : (STAT_INFO[key] || { score: 0 }).score);
  }
  return score + (ITEMS[itemId].effect ? 10 : 0);
}

// Worth pointing out to the player: better on paper than what they wear, and
// for a weapon, one their class actually fights with.
function isGearUpgrade(player, itemId) {
  const slot = equipSlotOf(itemId);
  if (!slot || player[slot] === itemId) return false;
  const classGear = CLASS_GEAR[player.class];
  if (slot === "weapon" && classGear && (classGear.weapon[ITEMS[itemId].weaponKind] || 0) < 20) return false;
  return !player[slot] || gearScore(itemId, player.class) > gearScore(player[slot], player.class) + 0.01;
}

function equipItem(state, itemId) {
  const slot = equipSlotOf(itemId);
  if (!slot || !hasItem(state, itemId)) return false;
  state.player[slot] = itemId;
  syncDerivedStats(state.player);
  playSound("equip");
  GameEvents.emit("itemEquipped", state, { item: itemId, slot });
  return true;
}

function unequipSlot(state, slotId) {
  if (!state.player[slotId]) return;
  state.player[slotId] = null;
  syncDerivedStats(state.player);
  playSound("equip");
}

function isLocked(player, itemId) {
  return player.lockedItems.includes(itemId);
}

function toggleLock(state, itemId) {
  const p = state.player;
  if (isLocked(p, itemId)) p.lockedItems = p.lockedItems.filter((id) => id !== itemId);
  else p.lockedItems.push(itemId);
}

// How many of a stack may leave the bag for good: never the worn one, and
// none at all while locked.
function spareQty(player, entry) {
  if (isLocked(player, entry.item)) return 0;
  return entry.qty - (isEquipped(player, entry.item) ? 1 : 0);
}

// --- smith: upgrading and salvaging ----------------------------------------

function canUpgrade(itemId) {
  return !!equipSlotOf(itemId) && (ITEMS[itemId].plus || 0) < UPGRADE_MAX;
}

// What going from the item's current +n to the next one costs.
function upgradeCost(itemId) {
  const data = ITEMS[itemId];
  const n = data.plus || 0;
  const ilvl = data.ilvl || 1;
  const slot = EQUIP_SLOTS.find((s) => s.id === equipSlotOf(itemId));
  const worth = (12 + 10 * ilvl) * slot.price * rarityOf(itemId).price;
  const materials = [{ item: ilvl >= 5 || rarityOf(itemId).rank >= 2 ? "iron_ingot" : "copper_ingot", qty: n + 1 }];
  if (n >= 2) materials.push({ item: "arcane_dust", qty: (n - 1) * 2 - 1 });
  return { gold: Math.round(10 + worth * [0.2, 0.35, 0.5, 0.75, 1.1][n]), materials };
}

// The item as it would be one level higher, without registering anything.
function previewUpgrade(itemId) {
  return gearItemFromSpec({ ...(gearSpecs[itemId] || { base: itemId }), plus: (ITEMS[itemId].plus || 0) + 1 });
}

function countItem(state, itemId) {
  const entry = state.player.inventory.find((e) => e.item === itemId);
  return entry ? entry.qty : 0;
}

// Returns the upgraded item's id (a shop-bought item becomes its own unique
// one), or null with the reason flashed.
function upgradeItem(state, itemId) {
  const p = state.player;
  const { gold, materials } = upgradeCost(itemId);
  if (p.gold < gold) return shopFlash(state, "Not enough gold.", true);
  const short = materials.find((m) => countItem(state, m.item) < m.qty);
  if (short) return shopFlash(state, `Needs ${short.qty} ${ITEMS[short.item].name}.`, true);

  p.gold -= gold;
  for (const m of materials) removeItem(state, m.item, m.qty);
  const plus = (ITEMS[itemId].plus || 0) + 1;
  let id = itemId;
  if (gearSpecs[itemId]) {
    gearSpecs[itemId].plus = plus;
    ITEMS[itemId] = gearItemFromSpec(gearSpecs[itemId]);
  } else {
    id = registerGear({ base: itemId, plus });
    const worn = isEquipped(p, itemId);
    const at = p.inventory.findIndex((e) => e.item === itemId);
    removeItem(state, itemId, 1);
    p.inventory.splice(at, 0, { item: id, qty: 1 });
    if (worn) p[equipSlotOf(id)] = id;
    if (isLocked(p, itemId)) p.lockedItems.push(id);
  }
  syncDerivedStats(p);
  playSound("craft");
  shopFlash(state, `${ITEMS[id].name}!`);
  logEvent(state, `The smith finished ${ITEMS[id].name}.`, "loot");
  GameEvents.emit("itemUpgraded", state, { item: id, plus });
  return id;
}

// Materials recovered by breaking an item down. Always worth less than what
// the item sells for in a shop or cost to craft.
function salvageYield(itemId) {
  const data = ITEMS[itemId];
  const ilvl = data.ilvl || 1;
  const rarity = rarityOf(itemId);
  const made = !data.generated || data.crafted || data.base;
  let material = ilvl >= 5 || rarity.rank >= 2 ? "iron_ingot" : "copper_ingot";
  if (data.style === "leather") material = "boar_hide";
  if (data.style === "cloth") material = "spider_silk";
  if (data.weaponKind === "staff" || data.weaponKind === "bow") material = "log";
  const out = [{ item: material, qty: made ? 1 : 1 + Math.min(2, Math.floor(ilvl / 5)) }];
  const dust = (made ? Math.floor((rarity.dust + 1) / 2) : rarity.dust) + Math.floor((data.plus || 0) / 2);
  if (dust > 0) out.push({ item: "arcane_dust", qty: dust });
  return out;
}

function salvageItem(state, itemId) {
  const out = salvageYield(itemId);
  if (removeItem(state, itemId, 1) === 0) return [];
  for (const m of out) addItem(state, m.item, m.qty);
  playSound("break");
  return out;
}

function describeMaterials(list) {
  return list.map((m) => `${m.qty} ${ITEMS[m.item].name}`).join(", ");
}

// --- smith: rotating stock -------------------------------------------------

const SMITH_ROTATION_SIZE = 6;
let smithStock = null; // { day, items: [gear ids] }

function gameDay(state) {
  return Math.floor(state.turnCount / CYCLE_LENGTH);
}

// A fresh batch each in-game day, made for the player's level and class. The
// first is always a weapon.
function smithRotation(state) {
  const day = gameDay(state);
  if (!smithStock || smithStock.day !== day) {
    const slots = ["weapon", ...EQUIP_SLOTS.map((s) => s.id).sort(() => Math.random() - 0.5)];
    smithStock = {
      day,
      items: slots.slice(0, SMITH_ROTATION_SIZE).map((slot) =>
        createGearItem({
          slot,
          level: state.player.level + Math.floor(Math.random() * 2),
          rarity: rollWeighted({ uncommon: 62, rare: 31, epic: 7 }),
        })
      ),
    };
  }
  return smithStock.items.filter((id) => ITEMS[id]);
}

function takeFromSmithRotation(itemId) {
  if (smithStock) smithStock.items = smithStock.items.filter((id) => id !== itemId);
}
