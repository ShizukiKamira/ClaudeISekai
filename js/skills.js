// ---------------------------------------------------------------------------
// Skill rules: what is unlocked, casting, cooldowns and MP, the hotbar row and
// its drag-and-drop, and the Skills tab. The skills themselves are in
// CLASS_SKILLS (classskills.js), their icons in skillicons.js.
// ---------------------------------------------------------------------------

const GLOBAL_COOLDOWN_MS = 400; // casting or attacking again has to wait at least this long
const SKILL_QUEUE_MS = 300; // a key pressed this shortly before a skill is ready still counts
const MAX_COOLDOWN_REDUCTION = 0.4;
const CAST_FAIL_REPEAT_MS = 1200;

function classSkillList(playerClass) {
  return CLASS_SKILLS[playerClass] || [];
}

function findClassSkillById(playerClass, skillId) {
  return classSkillList(playerClass).find((s) => s.id === skillId) || null;
}

function isSkillUnlocked(player, skill) {
  return player.level >= skill.level || player.earlySkills.includes(skill.id);
}

function hasPassive(player, skillId) {
  const skill = findClassSkillById(player.class, skillId);
  return !!skill && isSkillUnlocked(player, skill);
}

function resolveSkillNumber(value, player) {
  return typeof value === "function" ? value(player) : value;
}

function skillMpCost(player, skill) {
  return Math.max(0, Math.round(resolveSkillNumber(skill.mp, player)));
}

function skillCooldownMs(player, skill) {
  return resolveSkillNumber(skill.cooldown, player) * (1 - Math.min(MAX_COOLDOWN_REDUCTION, playerBonus(player, "cooldownReduction")));
}

function skillParams(player, skill) {
  return skill.params ? skill.params(player) : {};
}

function describeSkill(player, skill) {
  return skill.describe(player, skillParams(player, skill));
}

function skillCooldownLeft(player, skillId) {
  return Math.max(0, (player.skillCooldowns[skillId] || 0) - gameNow());
}

function reduceCooldown(player, skillId, ms) {
  if (player.skillCooldowns[skillId]) player.skillCooldowns[skillId] -= ms;
}

function resetCooldown(player, skillId) {
  delete player.skillCooldowns[skillId];
}

// ---------------------------------------------------------------------------
// Casting
// ---------------------------------------------------------------------------

let queuedCast = null; // { slotIndex, until } - a press waiting out the last moment of a cooldown
let lastCastFail = { text: "", at: -Infinity };
let hotbarFail = { slotIndex: -1, until: 0 };

// Says why nothing happened, without repeating itself while a key is mashed.
function reportCastFail(state, slotIndex, text) {
  const now = performance.now();
  hotbarFail = { slotIndex, until: now + 220 };
  if (text === lastCastFail.text && now - lastCastFail.at < CAST_FAIL_REPEAT_MS) return;
  lastCastFail = { text, at: now };
  playSound("error");
  flashWorld(state, text, 1000);
}

// Dispatches a hotbar slot press or click to whatever it holds: a class skill
// or a consumable.
function activateHotbarSlot(state, slotIndex) {
  const p = state.player;
  const val = p.hotbar[slotIndex];
  if (!val) return;
  const skill = findClassSkillById(p.class, val);
  if (skill && skill.type === "active") {
    castSkill(state, skill, slotIndex);
  } else if (ITEMS[val] && ITEMS[val].type === "consumable") {
    useHotbarItem(state, slotIndex);
  } else if (fitsHotbar(val)) {
    if (hasItem(state, val)) startPlacing(state, val);
    else reportCastFail(state, slotIndex, `Out of ${ITEMS[val].name}.`);
  }
}

// Things to eat, drink, place or use on the ground.
function fitsHotbar(itemId) {
  return !!ITEMS[itemId] && (["consumable", "placeable"].includes(ITEMS[itemId].type) || !!AIMED_ITEMS[itemId]);
}

function castSkill(state, skill, slotIndex) {
  const p = state.player;
  const now = gameNow();
  if (!isSkillUnlocked(p, skill)) return reportCastFail(state, slotIndex, `${skill.name} unlocks at level ${skill.level}.`);
  if (isStunned(p)) return reportCastFail(state, slotIndex, "You can't act right now.");

  const cooldownLeft = skillCooldownLeft(p, skill.id);
  const busyLeft = skill.offGcd ? 0 : Math.max(p.globalCooldownUntil - now, p.channelUntil - now, 0);
  const wait = Math.max(cooldownLeft, busyLeft);
  if (wait > 0) {
    if (wait <= Math.max(SKILL_QUEUE_MS, cooldownLeft > 0 ? 0 : GLOBAL_COOLDOWN_MS)) queuedCast = { slotIndex, until: now + wait + 100 };
    else if (cooldownLeft > 0) reportCastFail(state, slotIndex, `${skill.name} is on cooldown.`);
    return;
  }

  const empowered = hasStatus(p, "overload") && skill.type === "active";
  const mpCost = empowered ? 0 : skillMpCost(p, skill);
  if (p.mp < mpCost) return reportCastFail(state, slotIndex, getWeaponKind(p) === "staff" ? "Not enough MP! Staff hits restore it." : "Not enough MP!");

  aimTowardMouse(state);
  const v = skillParams(p, skill);
  if (empowered && v.mult) v.mult *= OVERLOAD_MULT;
  // Set before casting so a skill can shorten or reset its own cooldown.
  p.skillCooldowns[skill.id] = now + skillCooldownMs(p, skill);
  if (skill.cast(state, p, v) === false) {
    resetCooldown(p, skill.id);
    reportCastFail(state, slotIndex, skill.noTarget);
    return;
  }

  p.mp -= mpCost;
  if (!skill.offGcd) p.globalCooldownUntil = now + GLOBAL_COOLDOWN_MS;
  if (skill.spell) {
    // Only a staff channels magic; anything else falls back to the bare-handed
    // gesture.
    p.castAnimKind = getWeaponKind(p) === "staff" ? "staff" : "hands";
    p.lastCastAt = now;
    if (hasPassive(p, "spell_weaver")) applyStatus(state, p, "spell_weaver", { ms: SPELL_WEAVER_MS });
  }
  if (!p.dash) lockAim(p, SWING_ANIM_MS);
  if (state.fishing.active) cancelFishing(state, "You drop your line.");
  onSkillCast(state, skill, empowered);
}

registerUpdater(function castQueuedSkill(state) {
  if (!queuedCast) return;
  const { slotIndex, until } = queuedCast;
  const p = state.player;
  const skill = findClassSkillById(p.class, p.hotbar[slotIndex]);
  const now = gameNow();
  if (!skill || now > until || isStunned(p)) {
    queuedCast = null;
    return;
  }
  if (skillCooldownLeft(p, skill.id) > 0 || (!skill.offGcd && now < Math.max(p.globalCooldownUntil, p.channelUntil))) return;
  queuedCast = null;
  castSkill(state, skill, slotIndex);
});

function itemCooldownLeft(player, itemId) {
  return Math.max(0, (player.itemCooldowns[itemId] || 0) - gameNow());
}

function useHotbarItem(state, slotIndex) {
  const p = state.player;
  const itemId = p.hotbar[slotIndex];
  const data = ITEMS[itemId];
  if (!hasItem(state, itemId)) return reportCastFail(state, slotIndex, `Out of ${data.name}.`);
  if (itemCooldownLeft(p, itemId) > 0) return reportCastFail(state, slotIndex, `${data.name} is on cooldown.`);
  const message = applyItemEffect(state, itemId);
  if (!message) return;
  p.itemCooldowns[itemId] = gameNow() + HOTBAR_ITEM_COOLDOWN_MS;
  flashWorld(state, message, 1400);
}

// ---------------------------------------------------------------------------
// Unlocking
// ---------------------------------------------------------------------------

// Puts every newly unlocked active skill in the first empty hotbar slot, once.
// Returns [{ skill, slotIndex }] for whatever is new, slotIndex -1 if it is a
// passive or the hotbar is full.
function learnUnlockedSkills(state) {
  const p = state.player;
  const learned = [];
  for (const skill of classSkillList(p.class)) {
    if (!isSkillUnlocked(p, skill) || p.skillsSeen.includes(skill.id)) continue;
    p.skillsSeen.push(skill.id);
    let slotIndex = -1;
    if (skill.type === "active") {
      if (p.hotbar.includes(skill.id)) continue;
      slotIndex = getLowestEmptyHotbarSlot(state);
      if (slotIndex >= 0) p.hotbar[slotIndex] = skill.id;
    }
    learned.push({ skill, slotIndex });
  }
  return learned;
}

function logLearnedSkills(state, learned) {
  for (const { skill, slotIndex } of learned) {
    const where = skill.type === "passive" ? "(passive)" : slotIndex >= 0 ? `- key ${slotIndex + 1}` : "- assign it in the Skills tab";
    logEvent(state, `New skill: ${skill.name} ${where}`, "loot");
  }
}

// Called by grantExp for each level gained. Returns the line to flash.
function announceLevelUp(state) {
  const p = state.player;
  const learned = learnUnlockedSkills(state);
  logEvent(state, `Level ${p.level}! +${STAT_POINTS_PER_LEVEL} stat points, +1 talent point (N).`, "heal");
  logLearnedSkills(state, learned);
  const [cx, cy] = entityCenter(p);
  if (p.exp < p.expToNext) { // the last of several levels at once speaks for them all
    fxLevelUp(state);
    combatText(cx, cy - 46, `Level ${p.level}!`, { color: "#f6d97a", size: 20, ms: 1800 });
  }
  if (!learned.length) return `Level ${p.level}! +${STAT_POINTS_PER_LEVEL} stat points, +1 talent point.`;
  const { skill, slotIndex } = learned.find((l) => l.skill.type === "active") || learned[0];
  combatText(cx, cy - 26, skill.name, { color: "#8ff0c0", size: 14, ms: 2200 });
  return `Level ${p.level}! New skill: ${skill.name}${slotIndex >= 0 ? ` (key ${slotIndex + 1})` : ""}`;
}

GameEvents.on("newGame", (state) => learnUnlockedSkills(state));

GameEvents.on("gameLoaded", (state) => {
  const p = state.player;
  const now = gameNow();
  // Older saves could hold a skill that now unlocks later; it stays theirs.
  for (const id of p.hotbar) {
    const skill = id && findClassSkillById(p.class, id);
    if (skill && !isSkillUnlocked(p, skill)) p.earlySkills.push(id);
  }
  // ...and tracked cooldowns per hotbar slot, and Slow's on its own.
  (p.hotbarCooldownUntil || []).forEach((until, i) => {
    if (until > now && ITEMS[p.hotbar[i]]) p.itemCooldowns[p.hotbar[i]] = Math.min(until, now + HOTBAR_ITEM_COOLDOWN_MS);
  });
  if (p.slowCooldownUntil > now) p.skillCooldowns.slow = Math.min(p.slowCooldownUntil, now + SLOW_COOLDOWN_MS);
  delete p.hotbarCooldownUntil;
  delete p.slowCooldownUntil;
  logLearnedSkills(state, learnUnlockedSkills(state));
});

// ---------------------------------------------------------------------------
// Hotbar row: shared by the HUD (during OVERWORLD) and the menu tabs that let
// you rearrange it.
// ---------------------------------------------------------------------------

function drawCooldownSweep(ctx, x, y, size, fraction) {
  const cx = x + size / 2, cy = y + size / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, size, size);
  ctx.clip();
  ctx.fillStyle = "rgba(4,8,6,0.72)";
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, size, -Math.PI / 2 + (1 - fraction) * Math.PI * 2, Math.PI * 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHotbarContents(ctx, id, player, cx, cy, size) {
  if (findClassSkillById(player.class, id)) SKILL_ICON_DRAWERS[id](ctx, cx, cy, size);
  else if (ITEMS[id]) drawItemIcon(ctx, id, cx, cy, size);
}

function renderHotbarRow(ctx, state, x, y, slotSize, hitboxKey) {
  const p = state.player;
  const gap = Math.max(3, Math.round(slotSize * 0.18));
  const now = gameNow();

  state.uiHitboxes[hitboxKey] = [];
  for (let i = 0; i < HOTBAR_SIZE; i++) {
    const sx = x + i * (slotSize + gap);
    const val = p.hotbar[i];
    const skill = val ? findClassSkillById(p.class, val) : null;
    const item = !skill && val ? ITEMS[val] : null;
    const owned = item ? (p.inventory.find((e) => e.item === val) || { qty: 0 }).qty : 0;

    let left = 0, total = 1, usable = true;
    if (skill) {
      left = skillCooldownLeft(p, skill.id);
      total = skillCooldownMs(p, skill);
      const busy = skill.offGcd ? 0 : Math.max(p.globalCooldownUntil - now, p.channelUntil - now);
      if (busy > left) {
        left = busy;
        total = Math.max(GLOBAL_COOLDOWN_MS, busy);
      }
      usable = isSkillUnlocked(p, skill) && (p.mp >= skillMpCost(p, skill) || hasStatus(p, "overload"));
    } else if (item) {
      left = itemCooldownLeft(p, val);
      total = HOTBAR_ITEM_COOLDOWN_MS;
      usable = owned > 0;
    }

    ctx.fillStyle = "rgba(10,14,12,0.78)";
    ctx.fillRect(sx, y, slotSize, slotSize);
    if (val) {
      ctx.save();
      if (!usable) ctx.globalAlpha = 0.32;
      drawHotbarContents(ctx, val, p, sx + slotSize / 2, y + slotSize / 2, slotSize * 0.7);
      ctx.restore();
      if (left > 0) drawCooldownSweep(ctx, sx, y, slotSize, Math.min(1, left / total));
    }

    const failed = hotbarFail.slotIndex === i && performance.now() < hotbarFail.until && hitboxKey === "hotbar";
    ctx.strokeStyle = failed ? "#e84f4f" : skill && !usable ? "#4f8dae" : "#e8c97a";
    ctx.lineWidth = failed ? 2 : 1;
    ctx.strokeRect(sx, y, slotSize, slotSize);

    ctx.textAlign = "center";
    if (left >= 1000 || (left > 0 && total >= 2000)) {
      const label = left >= 1000 ? String(Math.ceil(left / 1000)) : (left / 1000).toFixed(1);
      ctx.font = `bold ${Math.floor(slotSize * 0.42)}px 'Segoe UI', sans-serif`;
      ctx.fillStyle = "#10140f";
      ctx.fillText(label, sx + slotSize / 2 + 1, y + slotSize * 0.65 + 1);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, sx + slotSize / 2, y + slotSize * 0.65);
    }

    ctx.textAlign = "left";
    ctx.font = "9px 'Segoe UI', sans-serif";
    ctx.fillStyle = "#cfd8cf";
    ctx.fillText(String(i + 1), sx + 2, y + 10);
    if (item) {
      ctx.textAlign = "right";
      ctx.font = "bold 10px 'Segoe UI', sans-serif";
      ctx.fillStyle = owned > 0 ? "#f2f2ec" : "#e88a5a";
      ctx.fillText(String(owned), sx + slotSize - 3, y + slotSize - 3);
      ctx.textAlign = "left";
    }
    state.uiHitboxes[hitboxKey].push({ idx: i, x: sx, y, w: slotSize, h: slotSize });
  }
  ctx.lineWidth = 1;
}

function renderHotbar(ctx, state) {
  const slotSize = 34;
  const gap = 6;
  const totalW = HOTBAR_SIZE * slotSize + (HOTBAR_SIZE - 1) * gap;
  const startX = (VIEWPORT_COLS * TILE_SIZE - totalW) / 2;
  const y = VIEWPORT_ROWS * TILE_SIZE - slotSize - 36; // clears the "placing item" bottom bar
  renderHotbarRow(ctx, state, startX, y, slotSize, "hotbar");
}

// ---------------------------------------------------------------------------
// Hotbar drag-and-drop, for any menu tab that shows the row. A consumable from
// the inventory grid or a skill card can be dropped on a slot, and a slot can
// be dragged onto another to swap the two. A plain click on a filled slot
// empties it. Nothing ever sits in two slots at once.
// ---------------------------------------------------------------------------

const DRAG_THRESHOLD = 6; // px the cursor has to travel before a press becomes a drag

// The press that may turn into a drag: { from: "inv"|"skill"|"hotbar", idx,
// itemId, x, y, tab }. state.dragging holds the same thing once it has.
let hotbarPress = null;

function hotbarSlotAt(hitboxList, x, y) {
  return (hitboxList || []).find((b) => pointInRect(x, y, b)) || null;
}

function clearHotbarDuplicates(player, itemId, exceptIdx) {
  for (let i = 0; i < HOTBAR_SIZE; i++) {
    if (i !== exceptIdx && player.hotbar[i] === itemId) player.hotbar[i] = null;
  }
}

function assignHotbarSlot(state, slotIdx, itemId) {
  clearHotbarDuplicates(state.player, itemId, slotIdx);
  state.player.hotbar[slotIdx] = itemId;
}

// The first Potion and the first Ether find their own slot; after that the bar
// is the player's to arrange.
const AUTO_SLOT_ITEMS = ["potion", "ether"];
GameEvents.on("itemGained", (state, { item }) => {
  const p = state.player;
  if (!AUTO_SLOT_ITEMS.includes(item) || (p.autoSlotted || []).includes(item)) return;
  p.autoSlotted = [...(p.autoSlotted || []), item];
  const free = p.hotbar.indexOf(null);
  if (free < 0 || p.hotbar.includes(item)) return;
  p.hotbar[free] = item;
  logEvent(state, `${ITEMS[item].name} is on your hotbar: press ${free + 1} to drink it.`, "info");
});

function swapHotbarSlots(state, a, b) {
  const bar = state.player.hotbar;
  [bar[a], bar[b]] = [bar[b], bar[a]];
}

// `cards` are extra sources beside the hotbar itself: [{ from, idx, itemId, box }].
function pressedHotbarSource(state, pos, cards, hotbarHitboxKey) {
  const card = cards.find((c) => pointInRect(pos.x, pos.y, c.box));
  if (card) return { from: card.from, idx: card.idx, itemId: card.itemId };
  const slot = hotbarSlotAt(state.uiHitboxes[hotbarHitboxKey], pos.x, pos.y);
  const itemId = slot && state.player.hotbar[slot.idx];
  return itemId ? { from: "hotbar", idx: slot.idx, itemId } : null;
}

function cancelHotbarDrag(state) {
  hotbarPress = null;
  state.dragging = null;
}

function trackHotbarDrag(state, cards, hotbarHitboxKey) {
  const up = Input.mouseUpPos;
  if (hotbarPress && (hotbarPress.tab !== state.menuTab || (!Input.mouseIsDown && !up))) cancelHotbarDrag(state);

  // Requires the button to be down right now: a remembered press that a
  // context menu, another screen or the world already dealt with is stale.
  if (!hotbarPress && Input.mouseDownPos && Input.mouseIsDown) {
    const source = pressedHotbarSource(state, Input.mouseDownPos, cards, hotbarHitboxKey);
    if (source) hotbarPress = { ...source, x: Input.mouseDownPos.x, y: Input.mouseDownPos.y, tab: state.menuTab };
  }

  if (hotbarPress) {
    const at = up || Input.mousePos;
    if (!state.dragging && Math.hypot(at.x - hotbarPress.x, at.y - hotbarPress.y) > DRAG_THRESHOLD) state.dragging = hotbarPress;
    if (up) {
      if (state.dragging) {
        const target = hotbarSlotAt(state.uiHitboxes[hotbarHitboxKey], up.x, up.y);
        if (target && hotbarPress.from === "hotbar") swapHotbarSlots(state, hotbarPress.idx, target.idx);
        else if (target) assignHotbarSlot(state, target.idx, hotbarPress.itemId);
        Input.clickPos = null; // letting go of a drag is not also a click on what is below
      }
      cancelHotbarDrag(state);
    }
  }
  if (up) Input.mouseDownPos = null;

  if (Input.clickPos) {
    const slot = hotbarSlotAt(state.uiHitboxes[hotbarHitboxKey], Input.clickPos.x, Input.clickPos.y);
    if (slot) {
      state.player.hotbar[slot.idx] = null;
      Input.clickPos = null;
    }
  }
}

function updateHotbarDrag(state, invItems, invHitboxKey, hotbarHitboxKey) {
  const cards = (state.uiHitboxes[invHitboxKey] || [])
    .filter((box) => invItems[box.idx] && fitsHotbar(invItems[box.idx].item))
    .map((box) => ({ from: "inv", idx: box.idx, itemId: invItems[box.idx].item, box }));
  trackHotbarDrag(state, cards, hotbarHitboxKey);
}

registerUpdater((state) => {
  if (hotbarPress || state.dragging) cancelHotbarDrag(state);
});

// Drawn on top of a tab: the dragged icon follows the cursor, and the slot it
// is over glows yellow (a hotbar slot) or red (an equipment slot, never a
// valid drop).
function renderHotbarDragOverlay(ctx, state, hotbarHitboxKey) {
  const d = state.dragging;
  if (!d) return;
  const mx = Input.mousePos.x, my = Input.mousePos.y;

  const hotHit = hotbarSlotAt(state.uiHitboxes[hotbarHitboxKey], mx, my);
  const equipHit = !hotHit && d.from !== "skill" && hotbarSlotAt(state.uiHitboxes.equipSlots, mx, my);
  const target = hotHit || equipHit;
  if (target) {
    ctx.save();
    ctx.strokeStyle = hotHit ? "#f6d97a" : "#e84f4f";
    ctx.lineWidth = 3;
    ctx.shadowColor = hotHit ? "rgba(246,217,122,0.9)" : "rgba(232,79,79,0.9)";
    ctx.shadowBlur = 10;
    ctx.strokeRect(target.x - 1, target.y - 1, target.w + 2, target.h + 2);
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha = 0.9;
  drawItemSlot(ctx, mx - 22, my - 22, 44, null, true);
  drawHotbarContents(ctx, d.itemId, state.player, mx, my, 30);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Skills tab: every skill of the class on the left, the highlighted one in
// full on the right, and the hotbar below to drop it on.
// ---------------------------------------------------------------------------

const SKILL_ROW_H = 40;
const SKILL_LIST_H = 320;

let skillScroll = 0;

function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const test = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(test).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  return line ? [...lines, line] : lines;
}

// Draws wrapped text and returns the y just below it.
function drawWrapped(ctx, text, x, y, maxWidth, lineHeight) {
  for (const line of wrapLines(ctx, text, maxWidth)) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

// Shrinks the font a little if a wider fallback typeface would push the text
// past maxWidth, then lets the canvas squeeze whatever is left.
function drawFitted(ctx, text, x, y, maxWidth, size, weight = "") {
  do {
    ctx.font = `${weight} ${size}px 'Segoe UI', sans-serif`.trim();
    size -= 1;
  } while (size > 9 && ctx.measureText(text).width > maxWidth);
  ctx.fillText(text, x, y, maxWidth);
}

function hoveredSkillRow(state) {
  return (state.uiHitboxes.skillCards || []).find((b) => pointInRect(Input.mousePos.x, Input.mousePos.y, b)) || null;
}

function assignSkillToSlot(state, skill, slotIndex) {
  if (state.player.hotbar[slotIndex] === skill.id) state.player.hotbar[slotIndex] = null;
  else assignHotbarSlot(state, slotIndex, skill.id);
}

function updateSkillsTab(state) {
  const p = state.player;
  const skills = classSkillList(p.class);
  if (!skills.length) return;

  const cards = (state.uiHitboxes.skillCards || [])
    .filter((box) => box.skill.type === "active" && isSkillUnlocked(p, box.skill))
    .map((box) => ({ from: "skill", idx: box.idx, itemId: box.skill.id, box }));
  trackHotbarDrag(state, cards, "skillHotbarSlots");

  if (Input.wasPressed("ArrowDown")) state.menuCursor = (state.menuCursor + 1) % skills.length;
  if (Input.wasPressed("ArrowUp")) state.menuCursor = (state.menuCursor - 1 + skills.length) % skills.length;
  state.menuCursor = Math.min(state.menuCursor, skills.length - 1);

  const visible = Math.floor(SKILL_LIST_H / SKILL_ROW_H);
  const maxScroll = Math.max(0, skills.length - visible);
  if (Input.wheelDelta) skillScroll += Math.sign(Input.wheelDelta);
  else if (Input.wasPressed("ArrowDown") || Input.wasPressed("ArrowUp")) {
    skillScroll = Math.max(state.menuCursor - visible + 1, Math.min(state.menuCursor, skillScroll));
  }
  skillScroll = Math.max(0, Math.min(maxScroll, skillScroll));

  const hovered = hoveredSkillRow(state);
  if (Input.clickPos && hovered) state.menuCursor = hovered.idx;
  const focused = hovered ? hovered.skill : skills[state.menuCursor];
  for (let i = 0; i < HOTBAR_SIZE; i++) {
    if (!Input.wasPressed(`Digit${i + 1}`) || focused.type !== "active") continue;
    if (isSkillUnlocked(p, focused)) assignSkillToSlot(state, focused, i);
    else flashMenu(state, `${focused.name} unlocks at level ${focused.level}.`);
  }

  if (Input.rightClickPos) {
    const hit = (state.uiHitboxes.skillCards || []).find((b) => pointInRect(Input.rightClickPos.x, Input.rightClickPos.y, b));
    if (hit && hit.skill.type === "active" && isSkillUnlocked(p, hit.skill)) {
      openSkillHotbarMenu(state, hit.skill, Input.rightClickPos.x, Input.rightClickPos.y);
    }
    Input.rightClickPos = null;
  }
}

function openSkillHotbarMenu(state, skill, x, y) {
  const currentSlot = state.player.hotbar.indexOf(skill.id);
  const options = [];
  if (currentSlot >= 0) options.push({ label: `Take off slot ${currentSlot + 1}`, onSelect: () => assignSkillToSlot(state, skill, currentSlot) });
  for (let i = 0; i < HOTBAR_SIZE; i++) {
    if (i === currentSlot) continue;
    const held = state.player.hotbar[i];
    const heldSkill = held && findClassSkillById(state.player.class, held);
    const name = heldSkill ? heldSkill.name : held && ITEMS[held] ? ITEMS[held].name : "empty";
    options.push({ label: `Slot ${i + 1} (${name})`, onSelect: () => assignHotbarSlot(state, i, skill.id) });
  }
  openContextMenu(state, x, y, options);
}

function renderSkillRow(ctx, state, skill, idx, x, y, w, focused) {
  const p = state.player;
  const h = SKILL_ROW_H - 5;
  const unlocked = isSkillUnlocked(p, skill);
  ctx.fillStyle = focused ? "rgba(232,201,122,0.16)" : "rgba(20,28,20,0.75)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = focused ? "#e8c97a" : "rgba(199,167,95,0.35)";
  ctx.lineWidth = focused ? 1.5 : 1;
  ctx.strokeRect(x, y, w, h);
  state.uiHitboxes.skillCards.push({ skill, idx, x, y, w, h });

  ctx.save();
  if (!unlocked) ctx.globalAlpha = 0.3;
  SKILL_ICON_DRAWERS[skill.id](ctx, x + 19, y + h / 2, 24);
  ctx.restore();

  const slotIdx = p.hotbar.indexOf(skill.id);
  const textW = w - 42 - (slotIdx >= 0 ? 34 : 8);
  ctx.fillStyle = unlocked ? "#f2f2ec" : "#7f8c7f";
  drawFitted(ctx, skill.name, x + 40, y + 15, textW, 13, "bold");
  ctx.fillStyle = unlocked ? (skill.type === "passive" ? "#8ec9e8" : "#e8b07a") : "#7f8c7f";
  const summary = !unlocked
    ? `Unlocks at level ${skill.level}`
    : skill.type === "passive"
    ? "Passive"
    : `${skillMpCost(p, skill)} MP, ${secsText(skillCooldownMs(p, skill))} cooldown`;
  drawFitted(ctx, summary, x + 40, y + 29, textW, 11);

  if (slotIdx >= 0) {
    ctx.fillStyle = "rgba(124,214,138,0.18)";
    ctx.fillRect(x + w - 28, y + 8, 20, 20);
    ctx.strokeStyle = "#7cd68a";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + w - 28, y + 8, 20, 20);
    ctx.fillStyle = "#c9f0cf";
    ctx.font = "bold 12px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(slotIdx + 1), x + w - 18, y + 22);
    ctx.textAlign = "left";
  }
}

function renderSkillDetail(ctx, state, skill, x, y, w, h) {
  const p = state.player;
  const unlocked = isSkillUnlocked(p, skill);
  ctx.fillStyle = "rgba(20,28,20,0.6)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(232,201,122,0.4)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);

  const pad = 16;
  ctx.fillStyle = "rgba(10,14,12,0.8)";
  ctx.fillRect(x + pad, y + pad, 58, 58);
  ctx.save();
  if (!unlocked) ctx.globalAlpha = 0.45;
  SKILL_ICON_DRAWERS[skill.id](ctx, x + pad + 29, y + pad + 29, 48);
  ctx.restore();

  const headX = x + pad + 70, headW = w - pad * 2 - 70;
  ctx.fillStyle = "#e8c97a";
  drawFitted(ctx, skill.name, headX, y + pad + 16, headW, 18, "bold");
  ctx.fillStyle = skill.type === "passive" ? "#8ec9e8" : "#e8b07a";
  drawFitted(ctx, skill.type === "passive" ? "Passive - always on" : `${skillMpCost(p, skill)} MP   ${secsText(skillCooldownMs(p, skill))} cooldown`, headX, y + pad + 36, headW, 12);
  ctx.fillStyle = unlocked ? "#8a9a8a" : "#e88a5a";
  drawFitted(ctx, unlocked ? `Learned at level ${skill.level}` : `Unlocks at level ${skill.level}`, headX, y + pad + 54, headW, 12);

  ctx.fillStyle = "#dbe3db";
  ctx.font = "13px 'Segoe UI', sans-serif";
  let ty = drawWrapped(ctx, describeSkill(p, skill), x + pad, y + 98, w - pad * 2 - 4, 18);

  const talents = talentsForSkill(p, skill.id);
  if (talents.length) {
    ty += 10;
    ctx.fillStyle = "#e8c97a";
    ctx.font = "bold 12px 'Segoe UI', sans-serif";
    ctx.fillText("Talents that change it", x + pad, ty);
    ty += 18;
    for (const talent of talents) {
      const rank = talentRank(p, talent.id);
      ctx.fillStyle = rank ? "#7cd68a" : "#8a9a8a";
      drawFitted(ctx, `${talent.name} ${rank}/${talent.max}`, x + pad, ty, w - pad * 2, 12);
      ty += 16;
    }
  }

  if (skill.type === "active" && unlocked) {
    const slotIdx = p.hotbar.indexOf(skill.id);
    ctx.fillStyle = slotIdx >= 0 ? "#7cd68a" : "#e88a5a";
    drawFitted(ctx, slotIdx >= 0 ? `On hotbar key ${slotIdx + 1}` : "Not on the hotbar", x + pad, y + h - 14, w - pad * 2, 12);
  }
}

function renderSkillsTab(ctx, state, x, y, w, h) {
  const p = state.player;
  const skills = classSkillList(p.class);
  state.uiHitboxes.skillCards = [];
  if (!skills.length) {
    ctx.fillStyle = "#9aa89a";
    ctx.font = "14px 'Segoe UI', sans-serif";
    ctx.fillText("No class selected.", x + 20, y + 40);
    return;
  }

  const listW = 284;
  const visible = Math.floor(SKILL_LIST_H / SKILL_ROW_H);
  const hovered = !state.dragging && !state.contextMenu
    ? skills.findIndex((_, i) => i >= skillScroll && i < skillScroll + visible
      && pointInRect(Input.mousePos.x, Input.mousePos.y, { x, y: y + (i - skillScroll) * SKILL_ROW_H, w: listW, h: SKILL_ROW_H - 5 }))
    : -1;
  const focus = hovered >= 0 ? hovered : Math.min(state.menuCursor, skills.length - 1);
  skills.slice(skillScroll, skillScroll + visible).forEach((skill, i) => {
    renderSkillRow(ctx, state, skill, i + skillScroll, x, y + i * SKILL_ROW_H, listW, i + skillScroll === focus);
  });
  if (skills.length > visible) {
    const trackH = SKILL_LIST_H - 5, thumbH = (trackH * visible) / skills.length;
    ctx.fillStyle = "rgba(232,201,122,0.15)";
    ctx.fillRect(x + listW + 4, y, 4, trackH);
    ctx.fillStyle = "#e8c97a";
    ctx.fillRect(x + listW + 4, y + (trackH - thumbH) * (skillScroll / (skills.length - visible)), 4, thumbH);
  }

  renderSkillDetail(ctx, state, skills[focus], x + listW + 16, y, w - listW - 16, SKILL_LIST_H - 5);

  const barY = y + SKILL_LIST_H + 12;
  renderHotbarRow(ctx, state, x, barY, 34, "skillHotbarSlots");
  const barW = HOTBAR_SIZE * 40 - 6;
  ctx.fillStyle = "#9aa89a";
  drawFitted(ctx, "Drag a skill onto a slot, right-click it,", x + barW + 18, barY + 14, w - barW - 18, 12);
  drawFitted(ctx, "or hover it and press 1-9.", x + barW + 18, barY + 30, w - barW - 18, 12);
  renderHotbarDragOverlay(ctx, state, "skillHotbarSlots");
}

registerMenuTab({
  id: "skills",
  label: "Skills",
  order: 20,
  hotkey: "KeyK",
  hint: "Click a hotbar slot to empty it",
  update: updateSkillsTab,
  render: renderSkillsTab,
});
