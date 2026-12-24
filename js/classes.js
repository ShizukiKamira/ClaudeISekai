// ---------------------------------------------------------------------------
// Playable classes: starting stats, weapon, and hotbar. Skills per class are
// in CLASS_SKILLS (skills.js).
// ---------------------------------------------------------------------------

const CLASSES = {
  mage: {
    name: "Mage",
    blurb: "Channel arcane fire from a distance. Starts with a Wooden Staff - F to swing it, or cast Fireball from the hotbar.",
    color: "#8e6fce",
    maxHp: 60, maxMp: 40, atk: 8, def: 3,
    weapon: "wooden_staff",
    weaponUpgrade: "magic_staff_1",
    hotbar: ["fireball"],
  },
  swordsman: {
    name: "Swordsman",
    blurb: "Steel and steady nerves. Starts with a Bronze Sword - press F to swing, with a reflexive Parry.",
    color: "#c9a03a",
    maxHp: 60, maxMp: 20, atk: 8, def: 3,
    weapon: "bronze_sword",
    weaponUpgrade: "iron_sword",
    hotbar: [],
  },
};
