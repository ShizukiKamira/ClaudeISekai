// ---------------------------------------------------------------------------
// Talents: one point per level from level 2, spent in three branches per
// class. Plain numbers are fed to playerBonus through `stats`; talents that
// change a skill are read by that skill's params (classskills.js) through
// talentRank, and the reactive ones are handled further down. They are spent in
// the Skills tab (skilltree.js).
// ---------------------------------------------------------------------------

// Points already spent in a branch before each of its tiers opens.
const TALENT_TIER_POINTS = [0, 2, 4, 6];
const RESPEC_GOLD_PER_LEVEL = 20;
const OVERLOAD_MULT = 1.5;
const OVERLOAD_EVERY = 4; // the fourth spell is the free one
const LAST_STAND_COOLDOWN_MS = 60000;
const LONG_SHOT_PX = TILE_SIZE * 4;

// { id, name, max, tier (0-based), icon, skill?: the skill it changes,
//   describe(rank), stats?(rank, player) -> playerBonus keys }
const TALENT_TREES = {
  mage: [
    {
      id: "fire", name: "Fire", color: "#e8935a",
      talents: [
        { id: "ignite", name: "Ignite", max: 3, tier: 0, icon: "flame", skill: "fireball", describe: (r) => `Fireball sets its victims ablaze, burning for ${10 * r}% of your attack every second for 4s.` },
        { id: "searing_heat", name: "Searing Heat", max: 3, tier: 0, icon: "fireball", skill: "fireball", describe: (r) => `Fireball and Meteor deal ${4 * r}% more damage.` },
        { id: "quick_kindling", name: "Quick Kindling", max: 2, tier: 1, icon: "hourglass", skill: "fireball", describe: (r) => `Fireball costs ${r} less MP and is ready ${10 * r}% sooner.` },
        { id: "blast_wave", name: "Blast Wave", max: 2, tier: 2, icon: "blast", skill: "fireball", describe: (r) => `Fireball's burst reaches ${35 * r}% further and does ${50 + 15 * r}% of the main hit instead of 50%.` },
        { id: "cataclysm", name: "Cataclysm", max: 1, tier: 3, icon: "meteor", skill: "meteor", describe: () => "Two smaller rocks follow every Meteor, and each Fireball that hits brings Meteor back 0.75s sooner." },
      ],
    },
    {
      id: "frost", name: "Frost", color: "#8ec9e8",
      talents: [
        { id: "deep_chill", name: "Deep Chill", max: 3, tier: 0, icon: "slow", skill: "slow", describe: (r) => `Frost Bolt slows for ${r}s longer. Slowed and frozen enemies take ${4 * r}% more damage from you.` },
        { id: "clear_mind", name: "Clear Mind", max: 3, tier: 0, icon: "mana_siphon", describe: (r) => `+${8 * r} max MP, and MP comes back faster out of combat (+${r} a tick).`, stats: (r) => ({ maxMp: 8 * r, mpRegen: r }) },
        { id: "shatter", name: "Shatter", max: 2, tier: 1, icon: "crosshair", describe: (r) => `+${12 * r}% critical chance against slowed or frozen enemies.` },
        { id: "permafrost", name: "Permafrost", max: 2, tier: 2, icon: "frost_nova", skill: "frost_nova", describe: (r) => `Frost Nova reaches ${15 * r}% further and freezes for ${0.5 * r}s longer.` },
        { id: "ice_barrier", name: "Ice Barrier", max: 1, tier: 3, icon: "shield_wall", skill: "frost_nova", describe: () => "Frost Nova also wraps you in ice that absorbs damage worth 25% of your max HP for 6s." },
      ],
    },
    {
      id: "arcane", name: "Arcane", color: "#b79af0",
      talents: [
        { id: "deep_siphon", name: "Deep Siphon", max: 3, tier: 0, icon: "spell_weaver", skill: "mana_siphon", describe: (r) => `Staff swings that land restore ${r} more MP.` },
        { id: "quick_study", name: "Quick Study", max: 3, tier: 0, icon: "hourglass", describe: (r) => `All your skills recover ${4 * r}% faster.`, stats: (r) => ({ cooldownReduction: 0.04 * r }) },
        { id: "phase_shift", name: "Phase Shift", max: 2, tier: 1, icon: "blink", skill: "blink", describe: (r) => `Blink recovers ${1.5 * r}s sooner and leaves you ${[20, 35][r - 1]}% faster for 3s.` },
        { id: "forked_lightning", name: "Forked Lightning", max: 2, tier: 2, icon: "chain_lightning", skill: "chain_lightning", describe: (r) => `Chain Lightning leaps to ${r} more ${r === 1 ? "enemy" : "enemies"}.` },
        { id: "overload", name: "Overload", max: 1, tier: 3, icon: "phoenix", describe: () => "Every fourth spell costs no MP and hits 50% harder." },
      ],
    },
  ],

  swordsman: [
    {
      id: "arms", name: "Arms", color: "#e8c97a",
      talents: [
        { id: "keen_edge", name: "Keen Edge", max: 3, tier: 0, icon: "crosshair", describe: (r) => `+${3 * r}% critical chance.`, stats: (r) => ({ critChance: 0.03 * r }) },
        { id: "heavy_hands", name: "Heavy Hands", max: 3, tier: 0, icon: "fist", skill: "battle_rhythm", describe: (r) => `The last hit of a blade combo deals ${150 + 20 * r}% damage instead of 150%.` },
        { id: "open_wounds", name: "Open Wounds", max: 2, tier: 1, icon: "blood", describe: (r) => `Critical hits leave the target bleeding for ${20 * r}% of your attack every second for 4s.` },
        { id: "deep_cleave", name: "Deep Cleave", max: 2, tier: 2, icon: "cleave", skill: "cleave", describe: (r) => `Cleave deals ${15 * r}% more damage and recovers ${0.4 * r}s sooner for each enemy it hits.` },
        { id: "executioner", name: "Executioner", max: 1, tier: 3, icon: "execute", skill: "execute", describe: () => "Execute's finishing blow works from 45% health, and its kills raise your attack speed by 30% for 5s." },
      ],
    },
    {
      id: "guard", name: "Guard", color: "#c7cdd4",
      talents: [
        { id: "toughness", name: "Toughness", max: 3, tier: 0, icon: "heart", describe: (r) => `+${5 * r}% max HP.`, stats: (r, p) => ({ maxHp: Math.round(p.baseMaxHp * 0.05 * r) }) },
        { id: "deflection", name: "Deflection", max: 3, tier: 0, icon: "parry", skill: "parry", describe: (r) => `+${3 * r}% chance to parry.` },
        { id: "riposte", name: "Riposte", max: 2, tier: 1, icon: "dagger_spark", skill: "parry", describe: (r) => `Parrying a nearby enemy strikes back at once for ${60 * r}% damage.` },
        { id: "bulwark", name: "Bulwark", max: 2, tier: 2, icon: "shield_wall", skill: "shield_wall", describe: (r) => `Shield Wall lasts ${r}s longer and recovers ${4 * r}s sooner.` },
        { id: "last_stand", name: "Last Stand", max: 1, tier: 3, icon: "phoenix", describe: () => "A blow that would kill you leaves you on 30% HP instead, untouchable for 1.5s. Once every 60s." },
      ],
    },
    {
      id: "fury", name: "Fury", color: "#e07a5a",
      talents: [
        { id: "bloodthirst", name: "Bloodthirst", max: 3, tier: 0, icon: "blood", describe: (r) => `${2 * r}% of the damage you deal comes back as HP.`, stats: (r) => ({ lifesteal: 0.02 * r }) },
        { id: "adrenaline", name: "Adrenaline", max: 3, tier: 0, icon: "battle_rhythm", skill: "battle_rhythm", describe: (r) => `Battle Rhythm restores ${r} more MP with every swing that lands.` },
        { id: "bloody_whirl", name: "Bloody Whirl", max: 2, tier: 1, icon: "whirlwind", skill: "whirlwind", describe: (r) => `Whirlwind heals you for ${10 * r}% of the damage it deals.` },
        { id: "rallying_cry", name: "Rallying Cry", max: 2, tier: 2, icon: "battle_shout", skill: "battle_shout", describe: (r) => `Battle Shout lasts ${2.5 * r}s longer and also raises attack speed by ${10 * r}%.` },
        { id: "berserker", name: "Berserker", max: 1, tier: 3, icon: "execute", describe: () => "The closer you are to death the harder you hit, up to 35% more damage.", stats: (r, p) => ({ damage: 0.35 * Math.max(0, 1 - p.hp / p.maxHp) }) },
      ],
    },
  ],

  ranger: [
    {
      id: "marksman", name: "Marksman", color: "#f6d97a",
      talents: [
        { id: "sharpshooter", name: "Sharpshooter", max: 3, tier: 0, icon: "eagle_eye", describe: (r) => `Arrows deal ${5 * r}% more damage to enemies more than 4 tiles away.` },
        { id: "lethality", name: "Lethality", max: 3, tier: 0, icon: "crosshair", describe: (r) => `+${10 * r}% critical damage.`, stats: (r) => ({ critDamage: 0.1 * r }) },
        { id: "piercing_arrows", name: "Piercing Arrows", max: 2, tier: 1, icon: "rapid_fire", describe: (r) => `Basic arrows pass through ${r === 1 ? "one enemy" : "two enemies"} and keep going.` },
        { id: "split_volley", name: "Split Volley", max: 2, tier: 2, icon: "multi_shot", skill: "multi_shot", describe: (r) => `Multi-Shot looses ${2 * r} more arrows.` },
        { id: "barrage", name: "Barrage", max: 1, tier: 3, icon: "arrow_storm", skill: "rapid_fire", describe: () => "Rapid Fire looses 15 arrows instead of 10, and you move at full speed while firing." },
      ],
    },
    {
      id: "wilds", name: "Wilds", color: "#7cd65a",
      talents: [
        { id: "potent_toxins", name: "Potent Toxins", max: 3, tier: 0, icon: "poison_arrow", skill: "poison_arrow", describe: (r) => `Your poison deals ${15 * r}% more damage.` },
        { id: "thick_hide", name: "Thick Hide", max: 3, tier: 0, icon: "heart", describe: (r) => `+${5 * r}% max HP and +${r} DEF.`, stats: (r, p) => ({ maxHp: Math.round(p.baseMaxHp * 0.05 * r), def: r }) },
        { id: "spreading_venom", name: "Spreading Venom", max: 2, tier: 1, icon: "skull_cloud", skill: "poison_arrow", describe: (r) => `Poison Arrow bursts on impact, poisoning everyone within ${["1.4", "2.1"][r - 1]} tiles.` },
        { id: "barbed_snares", name: "Barbed Snares", max: 2, tier: 2, icon: "snare_trap", skill: "snare_trap", describe: (r) => `You can set ${r} more ${r === 1 ? "trap" : "traps"}, and victims bleed for ${25 * r}% of your attack every second for 4s.` },
        { id: "noxious_end", name: "Noxious End", max: 1, tier: 3, icon: "skull_cloud", describe: () => "Enemies that die poisoned burst, dealing 90% damage around them and spreading the poison." },
      ],
    },
    {
      id: "skirmish", name: "Skirmish", color: "#8ff0c0",
      talents: [
        { id: "fleet_foot", name: "Fleet Foot", max: 3, tier: 0, icon: "boot", describe: (r) => `+${3 * r}% movement speed.`, stats: (r) => ({ moveSpeed: 0.03 * r }) },
        { id: "slippery", name: "Slippery", max: 3, tier: 0, icon: "evasive_roll", describe: (r) => `+${3 * r}% chance to dodge.`, stats: (r) => ({ dodge: 0.03 * r }) },
        { id: "tumble", name: "Tumble", max: 2, tier: 1, icon: "evasive_roll", skill: "evasive_roll", describe: (r) => `Evasive Roll recovers ${r}s sooner, and your next ${r === 1 ? "arrow is a sure critical hit" : "two arrows are sure critical hits"}.` },
        { id: "quickdraw", name: "Quickdraw", max: 2, tier: 2, icon: "hunters_focus", describe: (r) => `+${7 * r}% attack speed.`, stats: (r) => ({ attackSpeed: 0.07 * r }) },
        { id: "adrenaline_rush", name: "Adrenaline Rush", max: 1, tier: 3, icon: "boot", skill: "evasive_roll", describe: () => "Evasive Roll raises your attack speed by 40% for 4s." },
      ],
    },
  ],
};

const TALENT_INDEX = {}; // talent id -> { talent, branch }
for (const trees of Object.values(TALENT_TREES)) {
  for (const branch of trees) for (const talent of branch.talents) TALENT_INDEX[talent.id] = { talent, branch };
}

function talentTrees(player) {
  return TALENT_TREES[player.class] || [];
}

function talentRank(player, id) {
  return (player.talents && player.talents[id]) || 0;
}

function talentsForSkill(player, skillId) {
  return talentTrees(player).flatMap((b) => b.talents).filter((t) => t.skill === skillId);
}

function branchPoints(player, branch) {
  return branch.talents.reduce((sum, t) => sum + talentRank(player, t.id), 0);
}

// player.talentPoints holds the unspent points. It is always worked out from
// the level, so a save from before talents existed gets every point it would
// have earned.
function syncTalentPoints(player) {
  player.talentPoints = player.level - 1 + (player.bonusTalentPoints || 0) - talentTrees(player).reduce((sum, b) => sum + branchPoints(player, b), 0);
}

GameEvents.on("levelUp", (state) => syncTalentPoints(state.player));
GameEvents.on("gameLoaded", (state) => syncTalentPoints(state.player));

// Why a talent can't take another point, or null if it can.
function talentBlocker(player, id) {
  const { talent, branch } = TALENT_INDEX[id];
  if (talentRank(player, id) >= talent.max) return "Fully learned.";
  const needed = TALENT_TIER_POINTS[talent.tier];
  if (branchPoints(player, branch) < needed) return `Needs ${needed} points in ${branch.name}.`;
  if (player.talentPoints <= 0) return "No talent points left - you earn one each level.";
  return null;
}

function learnTalent(state, id) {
  const p = state.player;
  const blocker = talentBlocker(p, id);
  if (blocker) {
    playSound("error");
    flashMenu(state, blocker);
    return false;
  }
  p.talents[id] = talentRank(p, id) + 1;
  syncTalentPoints(p);
  syncDerivedStats(p);
  playSound("buff");
  logEvent(state, `Learned ${TALENT_INDEX[id].talent.name} (${p.talents[id]}/${TALENT_INDEX[id].talent.max}).`, "heal");
  return true;
}

function respecCost(player) {
  return player.level * RESPEC_GOLD_PER_LEVEL;
}

function respecTalents(state) {
  const p = state.player;
  if (p.gold < respecCost(p)) {
    playSound("error");
    flashMenu(state, `Respec costs ${respecCost(p)} gold.`);
    return false;
  }
  p.gold -= respecCost(p);
  p.talents = {};
  syncTalentPoints(p);
  syncDerivedStats(p);
  playSound("coin");
  flashMenu(state, "Talents reset.");
  return true;
}

registerStatSource((player) => {
  const total = {};
  for (const [id, rank] of Object.entries(player.talents || {})) {
    const entry = TALENT_INDEX[id];
    if (!entry || !entry.talent.stats) continue;
    for (const [key, value] of Object.entries(entry.talent.stats(rank, player))) total[key] = (total[key] || 0) + value;
  }
  return total;
});

// ---------------------------------------------------------------------------
// Talents that react to what happens in a fight
// ---------------------------------------------------------------------------

// Extra damage and crit chance that depend on who is being hit.
function talentHitBonus(player, monster, { arrow }) {
  const chilled = hasStatus(monster, "slow") || hasStatus(monster, "freeze");
  const bonus = { damage: 0, crit: 0 };
  if (chilled) {
    bonus.damage += 0.04 * talentRank(player, "deep_chill");
    bonus.crit += 0.12 * talentRank(player, "shatter");
  }
  if (arrow && dist2D(player.pixelX, player.pixelY, monster.pixelX, monster.pixelY) > LONG_SHOT_PX) {
    bonus.damage += 0.05 * talentRank(player, "sharpshooter");
  }
  return bonus;
}

// Uses up one of Tumble's guaranteed critical hits, if any are left.
function spendSureShot(player) {
  const status = findStatus(player, "sure_shot");
  if (!status) return false;
  status.power -= 1;
  if (status.power <= 0) consumeStatus(player, "sure_shot");
  return true;
}

function onSkillCast(state, skill, empowered) {
  const p = state.player;
  if (empowered) {
    consumeStatus(p, "overload");
    p.overloadCount = 0;
  } else if (skill.spell && talentRank(p, "overload")) {
    p.overloadCount = (p.overloadCount || 0) + 1;
    if (p.overloadCount >= OVERLOAD_EVERY - 1) applyStatus(state, p, "overload", { ms: 20000 });
  }
}

function riposte(state, attacker) {
  const p = state.player;
  const rank = talentRank(p, "riposte");
  if (!rank || !attacker.enemy || attacker.currentHp <= 0) return;
  const [cx, cy] = entityCenter(p), [ax, ay] = entityCenter(attacker);
  if (Math.hypot(ax - cx, ay - cy) > MELEE_RANGE + monsterRadius(attacker)) return;
  sweepFx(state, { angle: Math.atan2(ay - cy, ax - cx), half: 0.9, ms: 220, blocks: [{ r: 52, size: 8, color: "#f6d97a" }, { r: 44, size: 6, color: "#ffffff" }] });
  strikeMonster(state, attacker, { mult: 0.6 * rank });
}

// Last Stand: tops HP up so that a killing blow of `dmg` leaves 30%.
function surviveKillingBlow(state, dmg) {
  const p = state.player;
  const now = gameNow();
  if (dmg < p.hp || !talentRank(p, "last_stand") || now - p.lastStandAt < LAST_STAND_COOLDOWN_MS) return dmg;
  p.lastStandAt = now;
  p.hp = dmg + Math.round(p.maxHp * 0.3);
  p.invulnerableUntil = Math.max(p.invulnerableUntil, now + 1500);
  const [cx, cy] = entityCenter(p);
  combatText(cx, cy - 44, "Last Stand!", { color: "#f6d97a", size: 18, ms: 1400 });
  fxRing(cx, cy, 10, 70, "#f6d97a", { ms: 600, size: 8, layer: "above" });
  playSound("cast_holy");
  return dmg;
}

GameEvents.on("monsterHit", (state, { monster, crit, periodic }) => {
  const rank = talentRank(state.player, "open_wounds");
  if (!crit || periodic || !rank) return;
  applyStatus(state, monster, "bleed", { ms: BLEED_MS, power: dotPower(state.player, 0.2 * rank) });
});

GameEvents.on("monsterKilled", (state, { monster }) => {
  const p = state.player;
  if (!talentRank(p, "noxious_end") || !hasStatus(monster, "poison")) return;
  const [x, y] = entityCenter(monster);
  fxPoisonCloud(state, x, y, 80);
  for (const m of monstersInRadius(state, x, y, 80)) {
    strikeMonster(state, m, { mult: 0.9, light: true, knockback: 0.3, from: { x, y } });
    applyPlayerPoison(state, p, m, skillParams(p, findClassSkillById("ranger", "poison_arrow")).poison);
  }
});
