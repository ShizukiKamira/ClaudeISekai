// ---------------------------------------------------------------------------
// Playable classes: starting stats, growth per level, weapon, and hotbar.
// Their skills are in CLASS_SKILLS (classskills.js), talents in talents.js.
// ---------------------------------------------------------------------------

// growth: added to the base stats on every level-up.
// primary: the attribute that feeds ATK on top of its usual effect. Strength
//   feeds everyone's ATK already, so for the swordsman it needs no extra.
// innate: permanent stat bonuses (playerBonus keys) that set the class's feel.
const CLASSES = {
  mage: {
    name: "Mage",
    blurb: "A fragile elemental caster. Hurls fire, freezes packs and calls down meteors. Striking with the staff draws mana back.",
    color: "#8e6fce",
    maxHp: 60, maxMp: 40, atk: 9, def: 3,
    growth: { hp: 12, mp: 6, atk: 3, def: 1 },
    primary: "mnd",
    innate: {},
    weapon: "wooden_staff",
    weaponUpgrade: "magic_staff_1",
    hotbar: ["fireball"],
  },
  swordsman: {
    name: "Swordsman",
    blurb: "A front-line bruiser. Every third blade swing lands harder, blows can be parried, and the skills reward standing in the thick of it.",
    color: "#c9a03a",
    maxHp: 68, maxMp: 24, atk: 8, def: 4,
    growth: { hp: 17, mp: 3, atk: 3, def: 2 },
    primary: "str",
    innate: {},
    weapon: "bronze_sword",
    weaponUpgrade: "iron_sword",
    hotbar: ["cleave"],
  },
  ranger: {
    name: "Ranger",
    blurb: "Quick and hard to pin down. The bow strikes from afar, with poison, snares and rolls to keep every foe at arm's length. Skins and butchers game on the spot.",
    color: "#5fa65a",
    maxHp: 56, maxMp: 30, atk: 9, def: 2,
    growth: { hp: 13, mp: 4, atk: 3, def: 1 },
    primary: "agi",
    innate: { critChance: 0.04, moveSpeed: 0.06 },
    weapon: "short_bow",
    weaponUpgrade: "hunter_bow",
    hotbar: ["multi_shot"],
  },
};

const DEFAULT_GROWTH = { hp: 14, mp: 4, atk: 3, def: 1 };

function classGrowth(player) {
  const def = CLASSES[player.class];
  return def ? def.growth : DEFAULT_GROWTH;
}

registerStatSource((player) => CLASSES[player.class] && CLASSES[player.class].innate);

// ---------------------------------------------------------------------------
// Attributes: the points earned on each level-up, spent on the Profile tab.
// Strength's ATK, Defence's DEF and Mind's max MP and magic are applied where
// those stats are worked out (player.js); everything else comes from here.
// ---------------------------------------------------------------------------

const PRIMARY_ATK_PER_POINT = 2;
const STR_CRIT_DAMAGE_PER_POINT = 0.01;
const VIT_HP_PER_POINT = 6;
const AGI_CRIT_PER_POINT = 0.005;
const AGI_ATTACK_SPEED_PER_POINT = 0.006;
const AGI_DODGE_PER_POINT = 0.003;
const MIND_POINTS_PER_MP_REGEN = 6;

const ATTRIBUTES = [
  { id: "str", key: "allocStr", label: "Strength" },
  { id: "mnd", key: "allocMnd", label: "Mind" },
  { id: "agi", key: "allocAgi", label: "Agility" },
  { id: "vit", key: "allocVit", label: "Vitality" },
  { id: "def", key: "allocDef", label: "Defence" },
];

function attributePoints(player, id) {
  return player[ATTRIBUTES.find((a) => a.id === id).key] || 0;
}

function isPrimaryAttribute(player, id) {
  return !!CLASSES[player.class] && CLASSES[player.class].primary === id;
}

registerStatSource((player) => {
  const primary = CLASSES[player.class] ? CLASSES[player.class].primary : "str";
  const agi = player.allocAgi || 0;
  return {
    atk: primary === "str" ? 0 : attributePoints(player, primary) * PRIMARY_ATK_PER_POINT,
    critDamage: (player.allocStr || 0) * STR_CRIT_DAMAGE_PER_POINT,
    mpRegen: Math.floor((player.allocMnd || 0) / MIND_POINTS_PER_MP_REGEN),
    maxHp: (player.allocVit || 0) * VIT_HP_PER_POINT,
    critChance: agi * AGI_CRIT_PER_POINT,
    attackSpeed: agi * AGI_ATTACK_SPEED_PER_POINT,
    dodge: agi * AGI_DODGE_PER_POINT,
  };
});

// What `points` points of an attribute add up to for this player's class.
function describeAttribute(player, id, points) {
  const pct = (v) => `${Math.round(v * 1000) / 10}%`;
  const atk = isPrimaryAttribute(player, id) && id !== "str" ? [`+${points * PRIMARY_ATK_PER_POINT} ATK`] : [];
  switch (id) {
    case "str":
      return [`+${points * STR_ATK_PER_POINT} ATK`, `+${pct(points * STR_CRIT_DAMAGE_PER_POINT)} crit damage`].join(", ");
    case "mnd":
      return [...atk, `+${points * MIND_MP_PER_POINT} MP`, `+${pct(points * MIND_MAGIC_DMG_PER_POINT)} magic`].join(", ");
    case "agi":
      return [...atk, `+${pct(points * AGI_CRIT_PER_POINT)} crit`, `+${pct(points * AGI_ATTACK_SPEED_PER_POINT)} speed`, `+${pct(points * AGI_DODGE_PER_POINT)} dodge`].join(", ");
    case "vit":
      return `+${points * VIT_HP_PER_POINT} max HP`;
    default:
      return `+${points * DEF_PER_POINT} DEF`;
  }
}
