// ---------------------------------------------------------------------------
// Consumables: what eating, drinking or applying an item does, and the timed
// buffs that food and whetstones grant.
// ---------------------------------------------------------------------------

// Buffs are ordinary statuses on the player whose `power` is the player's
// level when they were applied. food: only one of these is active at a time.
const ITEM_BUFFS = {
  hearty: { label: "Hearty", color: "#e8935a", food: true, stats: (lv) => ({ maxHp: Math.round(8 + 2.5 * lv) }) },
  vigorous: { label: "Vigorous", color: "#d9605a", food: true, stats: (lv) => ({ atk: Math.round(1 + 0.5 * lv) }) },
  nimble: { label: "Nimble", color: "#7fd0c0", food: true, stats: () => ({ moveSpeed: 0.08, dodge: 0.03 }) },
  stalwart: { label: "Stalwart", color: "#a8b8c8", food: true, stats: (lv) => ({ def: Math.round(2 + 0.4 * lv), hpRegen: 1 }) },
  lucid: { label: "Lucid", color: "#8e9cf0", food: true, stats: (lv) => ({ maxMp: 6 + 2 * lv, mpRegen: 1, magic: 0.04 }) },
  feasted: { label: "Well Fed", color: "#f6d97a", food: true, stats: (lv) => ({ maxHp: Math.round(10 + 3 * lv), atk: Math.round(1 + 0.5 * lv), expGain: 0.1 }) },
  honed: { label: "Honed", color: "#cfd8e0", stats: (lv) => ({ atk: Math.round(1 + 0.3 * lv), critChance: 0.02 }) },
  mighty: { label: "Might", color: "#e8705a", stats: () => ({ damage: 0.3 }) },
  ironhide: { label: "Ironhide", color: "#9aa8b8", stats: () => ({ damageReduction: 0.25 }) },
  swiftfoot: { label: "Swiftfoot", color: "#8fe0c0", stats: () => ({ moveSpeed: 0.15, attackSpeed: 0.12 }) },
  hawkeye: { label: "Hawkeye", color: "#f2d15a", stats: () => ({ critChance: 0.12, critDamage: 0.25 }) },
  sagacious: { label: "Sage", color: "#9ab0ff", stats: () => ({ cooldownReduction: 0.15, mpRegen: 3 }) },
  trollblood: { label: "Troll's Blood", color: "#7fbf5a", stats: () => ({ hpRegen: 4 }) },
  fortunate: { label: "Fortune", color: "#f6d97a", stats: () => ({ goldFind: 0.5, expGain: 0.2 }) },
  quickened: { label: "Quickened", color: "#ffb45a", stats: () => ({ attackSpeed: 0.2 }) },
};

for (const [id, buff] of Object.entries(ITEM_BUFFS)) {
  STATUS_DEFS[id] = { label: buff.label, color: buff.color, buff: true };
}

registerStatSource((player) => {
  const total = {};
  for (const s of activeStatuses(player)) {
    if (!ITEM_BUFFS[s.id]) continue;
    for (const [key, value] of Object.entries(ITEM_BUFFS[s.id].stats(s.power))) total[key] = (total[key] || 0) + value;
  }
  return total;
});

// Max HP and MP are only recomputed on request, so a buff starting or wearing
// off has to ask for it.
let syncedBuffs = "";
registerUpdater((state) => {
  const now = activeStatuses(state.player).filter((s) => ITEM_BUFFS[s.id]).map((s) => `${s.id}${s.power}`).join();
  if (now === syncedBuffs) return;
  syncedBuffs = now;
  syncDerivedStats(state.player);
});

function applyItemBuff(state, { id, ms }) {
  const p = state.player;
  if (ITEM_BUFFS[id].food) p.statuses = p.statuses.filter((s) => !(ITEM_BUFFS[s.id] || {}).food || s.id === id);
  applyStatus(state, p, id, { ms, power: p.level });
  syncDerivedStats(p);
  playSound("buff");
}

const CURE_NAMES = { poison: "poisoned" };

// [item field, player field, cap, unit]
function restoreEffects(player) {
  return [
    ["heal", "hp", player.maxHp, "HP"],
    ["restoreMp", "mp", player.maxMp, "MP"],
    ["restoreHunger", "hunger", HUNGER_MAX, "Hunger"],
    ["restoreThirst", "thirst", THIRST_MAX, "Thirst"],
  ];
}

// Why using the item now would waste it, or null if it would do something.
function itemUseBlocked(state, itemId) {
  const p = state.player;
  const data = ITEMS[itemId];
  const fullUnits = [];
  for (const [field, stat, cap, unit] of restoreEffects(p)) {
    if (!data[field]) continue;
    if (Math.floor(p[stat]) < cap) return null;
    fullUnits.push(unit);
  }
  if ((data.cures || []).some((id) => hasStatus(p, id))) return null;
  if (data.buff) {
    const active = findStatus(p, data.buff.id);
    if (!active || active.until - gameNow() < data.buff.ms / 2) return null;
    return `You are still ${ITEM_BUFFS[data.buff.id].label}.`;
  }
  if (data.cures) return `You are not ${CURE_NAMES[data.cures[0]]}.`;
  if (fullUnits.length) return `${fullUnits.join(" and ")} already full.`;
  return `${data.name} can't be used like that.`;
}

// Uses one of an item and returns the message to show. When it would have had
// no effect nothing is consumed: the reason is shown right here and null
// returned, so callers treat it as not used.
function applyItemEffect(state, itemId) {
  if (!hasItem(state, itemId)) return null;
  const restores = ITEMS[itemId].heal || ITEMS[itemId].restoreMp;
  const wait = restores && isInCombat(state) ? itemCooldownLeft(state.player, itemId) : 0;
  const blocked = wait > 0 ? `${ITEMS[itemId].name} is on cooldown for ${Math.ceil(wait / 1000)} s.` : itemUseBlocked(state, itemId);
  if (blocked) {
    if (state.mode === "MENU") flashMenu(state, blocked, 1800);
    else flashWorld(state, blocked, 1200);
    playSound("error");
    return null;
  }

  const p = state.player;
  const data = ITEMS[itemId];
  const mult = wearsLegendary(p, "locket_two_worlds") ? 1.5 : 1;
  const verb = data.verb || (data.restoreHunger ? "eat" : data.buff ? "use" : "drink");

  removeItem(state, itemId, 1);
  if (restores) p.itemCooldowns[itemId] = gameNow() + HOTBAR_ITEM_COOLDOWN_MS;
  if (data.leavesFlask) addItem(state, "empty_flask", 1);
  // First, so a meal that raises max HP counts before anything is topped up.
  if (data.buff) applyItemBuff(state, data.buff);

  const gains = [];
  for (const [field, stat, cap, unit] of restoreEffects(p)) {
    if (!data[field]) continue;
    const before = p[stat];
    p[stat] = Math.min(cap, before + Math.round(data[field] * mult));
    const gained = Math.ceil(p[stat] - before);
    if (gained > 0) gains.push(`+${gained} ${unit}`);
  }
  for (const id of data.cures || []) p.statuses = p.statuses.filter((s) => s.id !== id);

  let message = `You ${verb} the ${data.name}`;
  if (gains.length) message += `: ${gains.join(", ")}`;
  message += ".";
  if (data.cures) message += " The venom fades.";
  if (data.buff) message += ` ${ITEM_BUFFS[data.buff.id].label}!`;
  if (data.poisonChance && Math.random() < data.poisonChance) {
    applyPoison(state);
    message += " It was foul - you feel sick!";
  }
  if (!data.buff || data.restoreHunger || data.restoreThirst) playSound(verb === "eat" ? "eat" : "drink");
  return message;
}

function formatDuration(ms) {
  return ms >= 60000 ? `${Math.round(ms / 60000)} min` : `${Math.round(ms / 1000)}s`;
}

// Plain-language effect lines for tooltips.
function describeConsumable(player, itemId) {
  const data = ITEMS[itemId];
  const lines = [];
  for (const [field, , , unit] of restoreEffects(player)) {
    if (data[field]) lines.push(`Restores ${data[field]} ${unit}`);
  }
  for (const id of data.cures || []) lines.push(`Cures ${id}`);
  if (data.buff) {
    const buff = ITEM_BUFFS[data.buff.id];
    lines.push(`${buff.label} for ${formatDuration(data.buff.ms)}:`);
    for (const [key, value] of Object.entries(buff.stats(player.level))) lines.push(`  ${formatStat(key, value)}`);
  }
  if (data.poisonChance) lines.push(`${Math.round(data.poisonChance * 100)}% chance to poison you`);
  if (data.leavesFlask) lines.push("Leaves an Empty Flask");
  return lines;
}
