// ---------------------------------------------------------------------------
// Status effects, shared by the player and monsters. Each target carries a
// `statuses` list of { id, until, power, nextTickAt }; re-applying one
// refreshes it rather than stacking.
// ---------------------------------------------------------------------------

const STATUS_TICK_MS = 1000;

// tick: deals `power` damage every STATUS_TICK_MS. speedMult: movement while
// active. stun: can't move or act. hpFloor: a tick never drops the target's HP
// below this.
const STATUS_DEFS = {
  poison: { label: "Poisoned", color: "#8e6fce", tick: true, hpFloor: POISON_HP_FLOOR },
  burn: { label: "Burning", color: "#e8935a", tick: true },
  bleed: { label: "Bleeding", color: "#c94f4f", tick: true },
  slow: { label: "Slowed", color: "#8ec9e8", speedMult: SLOW_SPEED_MULT },
  stun: { label: "Stunned", color: "#f6d97a", speedMult: 0, stun: true },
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
  return activeStatuses(target).reduce((mult, s) => mult * (STATUS_DEFS[s.id].speedMult ?? 1), 1);
}

function applyStatus(state, target, id, { ms, power = 0 }) {
  const now = gameNow();
  target.statuses = target.statuses || [];
  const existing = findStatus(target, id);
  if (existing) {
    existing.until = Math.max(existing.until, now + ms);
    existing.power = Math.max(existing.power, power);
    return;
  }
  target.statuses = target.statuses.filter((s) => s.id !== id);
  target.statuses.push({ id, until: now + ms, power, nextTickAt: now + STATUS_TICK_MS });
}

function clearStatuses(target) {
  target.statuses = [];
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
    else damageMonster(state, target, s.power, { periodic: true });
  }
  target.statuses = target.statuses.filter((s) => now < s.until);
}

function tickPlayerStatus(state, status, def) {
  const p = state.player;
  const dmg = Math.min(status.power, p.hp - (def.hpFloor || 0));
  if (dmg <= 0) return;
  resetOutOfCombat(state);
  p.hp -= dmg;
  flashWorld(state, `${def.label}! -${dmg} HP`, 900);
  if (p.hp <= 0) killPlayer(state, null);
}
