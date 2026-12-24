// ---------------------------------------------------------------------------
// Talents: one point per level from level 2, spent in three branches per
// class. Plain numbers are fed to playerBonus through `stats`; talents that
// change a skill are read by that skill's params (classskills.js) through
// talentRank, and the reactive ones are handled further down.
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
        { id: "ignite", name: "Ignite", max: 3, tier: 0, icon: "flame", skill: "fireball", describe: (r) => `Fireball sets its victims ablaze, burning for ${[15, 25, 35][r - 1]}% of your attack every second for 4s.` },
        { id: "searing_heat", name: "Searing Heat", max: 3, tier: 0, icon: "fireball", skill: "fireball", describe: (r) => `Fireball and Meteor deal ${4 * r}% more damage.` },
        { id: "quick_kindling", name: "Quick Kindling", max: 2, tier: 1, icon: "hourglass", skill: "fireball", describe: (r) => `Fireball costs ${r} less MP and is ready ${15 * r}% sooner.` },
        { id: "blast_wave", name: "Blast Wave", max: 2, tier: 2, icon: "blast", skill: "fireball", describe: (r) => `Fireball's burst reaches ${35 * r}% further and does ${50 + 15 * r}% of the main hit instead of 50%.` },
        { id: "cataclysm", name: "Cataclysm", max: 1, tier: 3, icon: "meteor", skill: "meteor", describe: () => "Two smaller rocks follow every Meteor, and each Fireball that hits brings Meteor back 1s sooner." },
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

// Worked out from the level rather than stored, so a save from before talents
// existed simply has all of its points waiting.
function talentPointsLeft(player) {
  return player.level - 1 - talentTrees(player).reduce((sum, b) => sum + branchPoints(player, b), 0);
}

// Why a talent can't take another point, or null if it can.
function talentBlocker(player, id) {
  const { talent, branch } = TALENT_INDEX[id];
  if (talentRank(player, id) >= talent.max) return "Fully learned.";
  const needed = TALENT_TIER_POINTS[talent.tier];
  if (branchPoints(player, branch) < needed) return `Needs ${needed} points in ${branch.name}.`;
  if (talentPointsLeft(player) <= 0) return "No talent points left - you earn one each level.";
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

// ---------------------------------------------------------------------------
// Talents tab
// ---------------------------------------------------------------------------

const TALENT_CELL = 36;
const TALENT_TIER_H = 56;
const RESPEC_CONFIRM_MS = 3000;

let talentHover = null; // the cell under the cursor as of the last frame
let respecArmedUntil = 0; // performance.now() time the second, confirming click still counts

function flatTalents(player) {
  return talentTrees(player).flatMap((branch) => branch.talents);
}

function updateTalentsTab(state) {
  const p = state.player;
  const talents = flatTalents(p);
  if (!talents.length) return;
  const perBranch = talentTrees(p)[0].talents.length;
  const row = state.menuCursor % perBranch;
  if (Input.wasPressed("ArrowRight")) state.menuCursor = (state.menuCursor + perBranch) % talents.length;
  if (Input.wasPressed("ArrowLeft")) state.menuCursor = (state.menuCursor - perBranch + talents.length) % talents.length;
  if (Input.wasPressed("ArrowDown") && row < perBranch - 1) state.menuCursor += 1;
  if (Input.wasPressed("ArrowUp") && row > 0) state.menuCursor -= 1;
  state.menuCursor = Math.min(state.menuCursor, talents.length - 1);
  if (Input.confirmPressed()) learnTalent(state, talents[state.menuCursor].id);

  if (!Input.clickPos) return;
  const { x, y } = Input.clickPos;
  const cell = (state.uiHitboxes.talentCells || []).find((b) => pointInRect(x, y, b));
  const respec = (state.uiHitboxes.talentRespec || []).find((b) => pointInRect(x, y, b));
  if (cell) {
    state.menuCursor = cell.idx;
    learnTalent(state, cell.talent.id);
  } else if (respec) {
    if (performance.now() < respecArmedUntil) {
      respecArmedUntil = 0;
      respecTalents(state);
    } else {
      respecArmedUntil = performance.now() + RESPEC_CONFIRM_MS;
    }
  }
  Input.clickPos = null;
}

function renderTalentCell(ctx, state, talent, branch, idx, cx, y, focused) {
  const p = state.player;
  const rank = talentRank(p, talent.id);
  const open = branchPoints(p, branch) >= TALENT_TIER_POINTS[talent.tier];
  const learnable = !talentBlocker(p, talent.id);
  const x = cx - TALENT_CELL / 2;

  ctx.fillStyle = rank ? "rgba(40,52,38,0.95)" : "rgba(14,20,15,0.95)";
  ctx.fillRect(x, y, TALENT_CELL, TALENT_CELL);
  ctx.save();
  if (!open) ctx.globalAlpha = 0.25;
  else if (!rank) ctx.globalAlpha = learnable ? 0.75 : 0.45;
  drawTalentIcon(ctx, talent.icon, cx, y + TALENT_CELL / 2, 24);
  ctx.restore();
  ctx.strokeStyle = focused ? "#ffffff" : rank >= talent.max ? "#e8c97a" : rank || learnable ? branch.color : "rgba(138,154,138,0.45)";
  ctx.lineWidth = focused || rank >= talent.max ? 2 : 1.25;
  ctx.strokeRect(x, y, TALENT_CELL, TALENT_CELL);

  const badge = `${rank}/${talent.max}`;
  ctx.font = "bold 9px 'Segoe UI', sans-serif";
  const bw = Math.ceil(ctx.measureText(badge).width) + 6;
  ctx.fillStyle = "#0b100c";
  ctx.fillRect(x + TALENT_CELL - bw + 5, y + TALENT_CELL - 9, bw, 12);
  ctx.fillStyle = rank >= talent.max ? "#e8c97a" : rank ? "#7cd68a" : "#9aa89a";
  ctx.fillText(badge, x + TALENT_CELL - bw + 8, y + TALENT_CELL);

  ctx.textAlign = "center";
  ctx.fillStyle = open ? "#cfd8cf" : "#6d7a6d";
  drawFitted(ctx, talent.name, cx, y + TALENT_CELL + 12, 94, 10);
  ctx.textAlign = "left";
  // Generous enough to catch the name as well as the icon.
  state.uiHitboxes.talentCells.push({ talent, branch, idx, x: cx - 47, y: y - 2, w: 94, h: TALENT_CELL + 17 });
}

function renderTalentBranch(ctx, state, branch, firstIdx, focusIdx, x, y, w, h) {
  const p = state.player;
  const spent = branchPoints(p, branch);
  ctx.fillStyle = "rgba(20,28,20,0.6)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(232,201,122,0.3)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = branch.color;
  ctx.fillRect(x, y, w, 3);
  drawFitted(ctx, branch.name, x + 10, y + 20, w - 60, 14, "bold");
  ctx.fillStyle = "#cfd8cf";
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(String(spent), x + w - 10, y + 20);
  ctx.textAlign = "left";

  const top = y + 32;
  const cx = x + w / 2;
  for (let tier = 1; tier < TALENT_TIER_POINTS.length; tier++) {
    const open = spent >= TALENT_TIER_POINTS[tier];
    ctx.fillStyle = open ? branch.color : "rgba(138,154,138,0.4)";
    ctx.fillRect(cx - 1, top + tier * TALENT_TIER_H - 5, 3, 5);
    if (open) continue;
    ctx.font = "10px 'Segoe UI', sans-serif";
    ctx.fillStyle = "#8a9a8a";
    ctx.fillText(`${TALENT_TIER_POINTS[tier]} pts`, x + 10, top + tier * TALENT_TIER_H + 22);
  }
  branch.talents.forEach((talent, i) => {
    const mates = branch.talents.filter((t) => t.tier === talent.tier);
    const offset = (mates.indexOf(talent) - (mates.length - 1) / 2) * 96;
    renderTalentCell(ctx, state, talent, branch, firstIdx + i, cx + offset, top + talent.tier * TALENT_TIER_H, firstIdx + i === focusIdx);
  });
}

function renderTalentDetail(ctx, state, talent, x, y, w, h) {
  const p = state.player;
  const rank = talentRank(p, talent.id);
  ctx.fillStyle = "rgba(10,14,12,0.85)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(232,201,122,0.4)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = "#e8c97a";
  drawFitted(ctx, `${talent.name}  ${rank}/${talent.max}`, x + 12, y + 18, w / 2 - 20, 13, "bold");

  const blocker = talentBlocker(p, talent.id);
  ctx.textAlign = "right";
  ctx.fillStyle = blocker ? (rank >= talent.max ? "#e8c97a" : "#e88a5a") : "#7cd68a";
  drawFitted(ctx, blocker || "Click or press Enter to learn", x + w - 12, y + 18, w / 2 - 12, 12);
  ctx.textAlign = "left";

  ctx.font = "12px 'Segoe UI', sans-serif";
  let ty = y + 36;
  if (rank) {
    ctx.fillStyle = "#dbe3db";
    ty = drawWrapped(ctx, talent.describe(rank), x + 12, ty, w - 24, 15);
  }
  if (rank < talent.max) {
    ctx.fillStyle = rank ? "#9ac8a2" : "#dbe3db";
    drawWrapped(ctx, `${rank ? "Next: " : ""}${talent.describe(rank + 1)}`, x + 12, ty, w - 24, 15);
  }
}

function renderTalentsTab(ctx, state, x, y, w, h) {
  const p = state.player;
  const trees = talentTrees(p);
  state.uiHitboxes.talentCells = [];
  state.uiHitboxes.talentRespec = [];
  if (!trees.length) return;

  const left = talentPointsLeft(p);
  ctx.fillStyle = left > 0 ? "#f6d97a" : "#8a9a8a";
  drawFitted(ctx, left > 0 ? `${left} talent point${left === 1 ? "" : "s"} to spend` : "No talent points to spend", x, y + 15, w - 220, 14, "bold");

  if (Object.keys(p.talents).length) {
    const armed = performance.now() < respecArmedUntil;
    const box = { x: x + w - 190, y: y - 2, w: 190, h: 24 };
    ctx.fillStyle = armed ? "rgba(232,79,79,0.25)" : "rgba(232,201,122,0.12)";
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.strokeStyle = armed ? "#e84f4f" : "rgba(232,201,122,0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    ctx.textAlign = "center";
    ctx.fillStyle = p.gold >= respecCost(p) ? "#f2f2ec" : "#8a9a8a";
    drawFitted(ctx, armed ? "Click again to reset" : `Reset talents (${respecCost(p)} gold)`, box.x + box.w / 2, box.y + 16, box.w - 12, 12);
    ctx.textAlign = "left";
    state.uiHitboxes.talentRespec.push(box);
  }

  const gap = 14, colW = (w - gap * (trees.length - 1)) / trees.length;
  const perBranch = trees[0].talents.length;
  const top = y + 30, treeH = 32 + TALENT_TIER_H * TALENT_TIER_POINTS.length + 2;
  const talents = flatTalents(p);
  // Last frame's cells decide the hover, so the highlight and the text agree.
  const hovered = talentHover && pointInRect(Input.mousePos.x, Input.mousePos.y, talentHover) ? talentHover.idx : -1;
  const focus = hovered >= 0 ? hovered : Math.min(state.menuCursor, talents.length - 1);
  trees.forEach((branch, i) => renderTalentBranch(ctx, state, branch, i * perBranch, focus, x + i * (colW + gap), top, colW, treeH));
  talentHover = state.uiHitboxes.talentCells.find((b) => pointInRect(Input.mousePos.x, Input.mousePos.y, b)) || null;

  renderTalentDetail(ctx, state, talents[focus], x, top + treeH + 8, w, h - (top - y) - treeH - 8);
}

registerMenuTab({
  id: "talents",
  label: "Talents",
  order: 25,
  hotkey: "KeyN",
  hint: "Arrows and Enter, or click a talent",
  update: updateTalentsTab,
  render: renderTalentsTab,
});

// ---------------------------------------------------------------------------
// A reminder beside the hotbar while talent points are waiting
// ---------------------------------------------------------------------------

ATTACK_HOLD_BLOCKERS.push("talentBadge");

registerHudWidget((ctx, state) => {
  state.uiHitboxes.talentBadge = [];
  const left = talentPointsLeft(state.player);
  if (left <= 0 || Dialogue.active || !talentTrees(state.player).length) return;
  const box = { x: 586, y: canvas.height - 70, w: 58, h: 34 };
  ctx.fillStyle = "rgba(10,14,12,0.78)";
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.strokeStyle = Math.sin(performance.now() / 300) > 0 ? "#f6d97a" : "#8a7a4a";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(box.x, box.y, box.w, box.h);
  ctx.textAlign = "center";
  ctx.fillStyle = "#f6d97a";
  drawFitted(ctx, "Talents", box.x + box.w / 2, box.y + 14, box.w - 6, 10, "bold");
  ctx.fillStyle = "#f2f2ec";
  drawFitted(ctx, `N: +${left}`, box.x + box.w / 2, box.y + 28, box.w - 6, 11);
  ctx.textAlign = "left";
  state.uiHitboxes.talentBadge.push(box);
});

registerUpdater((state) => {
  if (!Input.clickPos) return;
  const hit = (state.uiHitboxes.talentBadge || []).some((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
  if (!hit) return;
  Input.clickPos = null;
  openMenuTab(state, "talents");
});
