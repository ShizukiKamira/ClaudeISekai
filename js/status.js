// ---------------------------------------------------------------------------
// Status effects, shared by the player and monsters. Each target carries a
// `statuses` list of { id, until, power, nextTickAt }; re-applying one
// refreshes it rather than stacking.
// ---------------------------------------------------------------------------

const STATUS_TICK_MS = 1000;

// tick: deals `power` damage every STATUS_TICK_MS. speedMult: movement while
// active. stun: can't move or act. hpFloor: a tick never drops the target's HP
// below this. buff: beneficial. An applied status may carry its own speedMult
// (replacing the default) and `stats` (playerBonus keys it grants).
const STATUS_DEFS = {
  poison: { label: "Poisoned", color: "#8fd05a", tick: true, hpFloor: POISON_HP_FLOOR },
  burn: { label: "Burning", color: "#ff9a4a", tick: true },
  bleed: { label: "Bleeding", color: "#e05a5a", tick: true },
  slow: { label: "Slowed", color: "#8ec9e8", speedMult: SLOW_SPEED_MULT },
  root: { label: "Rooted", color: "#c79a5a", speedMult: 0 },
  freeze: { label: "Frozen", color: "#bfe8ff", speedMult: 0, stun: true },
  stun: { label: "Stunned", color: "#f6d97a", speedMult: 0, stun: true },

  haste: { label: "Haste", color: "#8ff0c0", speedMult: 1.25, buff: true },
  frenzy: { label: "Frenzy", color: "#ffb04a", buff: true },
  battle_shout: { label: "Battle Shout", color: "#e8a04a", buff: true },
  shield_wall: { label: "Shield Wall", color: "#c7cdd4", buff: true },
  barrier: { label: "Ice Barrier", color: "#8ec9e8", buff: true },
  whirlwind: { label: "Whirlwind", color: "#f2f2ec", speedMult: 0.85, buff: true },
  rapid_fire: { label: "Rapid Fire", color: "#e8c97a", speedMult: 0.55, buff: true },
  spell_weaver: { label: "Spell Weaver", color: "#c9b8f0", buff: true },
  overload: { label: "Overload", color: "#ffe45a", buff: true },
  sure_shot: { label: "Sure Shot", color: "#f6d97a", buff: true }, // power = shots left
};

function findStatus(target, id) {
  const now = gameNow();
  return (target.statuses || []).find((s) => s.id === id && now < s.until) || null;
}

function hasStatus(target, id) {
  return findStatus(target, id) !== null;
}

function activeStatuses(target) {
  const now = gameNow();
  return (target.statuses || []).filter((s) => now < s.until);
}

function isStunned(target) {
  return activeStatuses(target).some((s) => STATUS_DEFS[s.id].stun);
}

function statusSpeedMult(target) {
  return activeStatuses(target).reduce((mult, s) => mult * (s.speedMult ?? STATUS_DEFS[s.id].speedMult ?? 1), 1);
}

function applyStatus(state, target, id, { ms, power = 0, speedMult, stats }) {
  const now = gameNow();
  target.statuses = target.statuses || [];
  const existing = findStatus(target, id);
  if (existing) {
    existing.until = Math.max(existing.until, now + ms);
    existing.power = Math.max(existing.power, power);
    if (speedMult !== undefined) existing.speedMult = speedMult;
    if (stats) existing.stats = stats;
    return;
  }
  target.statuses = target.statuses.filter((s) => s.id !== id);
  const status = { id, until: now + ms, power, nextTickAt: now + STATUS_TICK_MS };
  if (speedMult !== undefined) status.speedMult = speedMult;
  if (stats) status.stats = stats;
  target.statuses.push(status);
}

// Ends a status early. Returns whether it was active.
function consumeStatus(target, id) {
  const active = hasStatus(target, id);
  if (active) target.statuses = target.statuses.filter((s) => s.id !== id);
  return active;
}

function clearStatuses(target) {
  target.statuses = [];
}

registerStatSource((player) => {
  const total = {};
  for (const s of activeStatuses(player)) {
    for (const [key, value] of Object.entries(s.stats || {})) total[key] = (total[key] || 0) + value;
  }
  return total;
});

// ---------------------------------------------------------------------------
// Crowd control from the player's skills. Bosses can't be stunned, frozen or
// rooted at all - they are slowed instead, and only mildly - and on anything
// else each control landed in quick succession lasts half as long as the last,
// so nothing can be held in place indefinitely.
// ---------------------------------------------------------------------------

const HARD_CONTROL = new Set(["stun", "freeze", "root"]);
const BOSS_SLOW_MULT = 0.75;
const CONTROL_FATIGUE_MS = 9000;
const CONTROL_FATIGUE_LIMIT = 3; // immune from this many until the fatigue wears off

// Returns whether the monster ended up held by `id`.
function applyCrowdControl(state, monster, id, ms) {
  if (monster.currentHp <= 0) return false;
  const [cx, cy] = entityCenter(monster);
  if (combatRank(monster) === "boss") {
    applyStatus(state, monster, "slow", { ms: Math.min(ms, 3000), speedMult: BOSS_SLOW_MULT });
    if (HARD_CONTROL.has(id)) combatText(cx, cy - 44, "Resisted", { color: "#c7cdd4", size: 12 });
    return false;
  }
  if (HARD_CONTROL.has(id)) {
    const now = gameNow();
    const fatigue = now < (monster.controlFatigueUntil || 0) ? monster.controlFatigue : 0;
    if (fatigue >= CONTROL_FATIGUE_LIMIT) {
      combatText(cx, cy - 44, "Immune", { color: "#c7cdd4", size: 12 });
      return false;
    }
    ms /= 2 ** fatigue;
    monster.controlFatigue = fatigue + 1;
    monster.controlFatigueUntil = now + CONTROL_FATIGUE_MS;
  }
  applyStatus(state, monster, id, { ms });
  alertMonster(monster);
  combatText(cx, cy - 44, STATUS_DEFS[id].label, { color: STATUS_DEFS[id].color, size: 12 });
  return true;
}

function updateStatuses(state) {
  tickStatuses(state, state.player);
  for (const m of [...state.monsters]) tickStatuses(state, m);
}

function tickStatuses(state, target) {
  if (!target.statuses || target.statuses.length === 0) return;
  const now = gameNow();
  for (const s of target.statuses) {
    const def = STATUS_DEFS[s.id];
    if (!def.tick || now < s.nextTickAt || s.nextTickAt > s.until) continue;
    // Ticks missed while a textbox was open are skipped, not dealt all at once.
    s.nextTickAt = Math.max(s.nextTickAt, now - STATUS_TICK_MS) + STATUS_TICK_MS;
    if (target === state.player) tickPlayerStatus(state, s, def);
    else damageMonster(state, target, s.power, { periodic: true, statusId: s.id });
  }
  target.statuses = target.statuses.filter((s) => now < s.until);
}

function tickPlayerStatus(state, status, def) {
  const p = state.player;
  let dmg = Math.min(status.power, p.hp - (def.hpFloor || 0));
  if (dmg <= 0 || devCheat("god")) return;
  dmg = surviveKillingBlow(state, dmg);
  resetOutOfCombat(state);
  p.hp -= dmg;
  flashWorld(state, `${def.label}! -${dmg} HP`, 900);
  if (p.hp <= 0) killPlayer(state, null);
}
