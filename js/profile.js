// ---------------------------------------------------------------------------
// Status tab: spend attribute points on the left, and read every number they,
// the gear, the talents and the running buffs add up to on the right.
// ---------------------------------------------------------------------------

const PROFILE_ROW_H = 36;

function pctLabel(v, sign = "") {
  const pct = Math.round(v * 1000) / 10;
  return `${pct ? sign : ""}${pct}%`;
}

function updateProfileTab(state) {
  if (Input.wasPressed("ArrowDown")) state.menuCursor = (state.menuCursor + 1) % ATTRIBUTES.length;
  if (Input.wasPressed("ArrowUp")) state.menuCursor = (state.menuCursor - 1 + ATTRIBUTES.length) % ATTRIBUTES.length;
  state.menuCursor = Math.min(state.menuCursor, ATTRIBUTES.length - 1);

  let attribute = Input.confirmPressed() ? ATTRIBUTES[state.menuCursor] : null;
  if (Input.clickPos) {
    const hit = (state.uiHitboxes.profileStatButtons || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (hit) {
      attribute = ATTRIBUTES[hit.idx];
      state.menuCursor = hit.idx;
    }
    Input.clickPos = null;
  }
  if (!attribute) return;
  if (state.player.statPoints <= 0) {
    playSound("error");
    flashMenu(state, "No points left - you earn some each level.");
    return;
  }
  spendStatPoint(state, attribute.id);
  playSound("menu_select");
  logEvent(state, `Spent a point on ${attribute.label}.`, "heal");
}

// Every derived stat in one place: [heading, [label, value, note?]...].
function profileStatGroups(player) {
  const p = player;
  const bow = getWeaponKind(p) === "bow";
  const def = playerDef(p);
  const speed = effectivePlayerSpeed(p) / TILE_SIZE;
  return [
    ["Offence", [
      ["Attack", String(playerAtk(p))],
      ["All damage", pctLabel(playerBonus(p, "damage"), "+")],
      ["Magic power", `${Math.round(magicPower(p) * 100)}%`],
      ["Critical chance", pctLabel(critChance(p))],
      ["Critical damage", `${Math.round(critMultiplier(p) * 100)}%`],
      [bow ? "Shots a second" : "Swings a second", (1000 / attackCooldownMs(p)).toFixed(2)],
      ["Lifesteal", pctLabel(playerBonus(p, "lifesteal"))],
      ["Cooldowns", pctLabel(Math.min(MAX_COOLDOWN_REDUCTION, playerBonus(p, "cooldownReduction")), "-")],
    ]],
    ["Defence", [
      ["Defence", `${def}  (-${Math.round((1 - 40 / (40 + Math.max(0, def))) * 100)}% dmg)`],
      ["Damage taken", pctLabel(Math.min(MAX_DAMAGE_REDUCTION, playerBonus(p, "damageReduction")), "-")],
      ["Dodge", pctLabel(Math.min(MAX_DODGE, playerBonus(p, "dodge")))],
      ...(hasPassive(p, "parry") ? [["Parry", pctLabel(parryChance(p))]] : []),
      ["HP regen", `${hpRegenPerTick(p)} a tick`],
      ["MP regen", `${mpRegenPerTick(p)} a tick`],
    ]],
    ["Other", [
      ["Move speed", `${speed.toFixed(1)} tiles/s`],
      ["Gold found", pctLabel(playerBonus(p, "goldFind"), "+")],
      ["EXP gained", pctLabel(playerBonus(p, "expGain"), "+")],
    ]],
  ];
}

function profileConditions(state) {
  const p = state.player;
  const now = gameNow();
  const lines = [];
  if (p.hunger <= 0 || p.thirst <= 0) lines.push({ text: "Regen stopped: eat and drink", color: "#e88a5a" });
  else if (now < p.regenCooldownUntil) lines.push({ text: `Regen in ${Math.ceil((p.regenCooldownUntil - now) / 1000)}s`, color: "#e88a5a" });
  else lines.push(p.hunger <= SURVIVAL_LOW ? { text: "Hungry: regen halved", color: "#e8c97a" } : { text: "Regen active", color: "#7cd68a" });
  if (p.thirst <= SURVIVAL_LOW) lines.push({ text: `Thirsty: ${Math.round(THIRSTY_SLOW * 100)}% slower`, color: "#e8c97a" });
  lines.push({ text: `Dashes ${p.dashCharges}/${DASH_MAX_CHARGES}`, color: p.dashCharges > 0 ? "#7cd68a" : "#e88a5a" });
  if (hasPassive(p, "parry") && now < p.fatalParryUsedAt + FATAL_PARRY_COOLDOWN_MS) {
    lines.push({ text: `Fatal parry in ${Math.ceil((p.fatalParryUsedAt + FATAL_PARRY_COOLDOWN_MS - now) / 1000)}s`, color: "#e88a5a" });
  }
  if (talentRank(p, "last_stand") && now < p.lastStandAt + LAST_STAND_COOLDOWN_MS) {
    lines.push({ text: `Last Stand in ${Math.ceil((p.lastStandAt + LAST_STAND_COOLDOWN_MS - now) / 1000)}s`, color: "#e88a5a" });
  }
  for (const s of activeStatuses(p)) {
    lines.push({ text: `${STATUS_DEFS[s.id].label} ${Math.ceil((s.until - now) / 1000)}s`, color: STATUS_DEFS[s.id].color });
  }
  return lines;
}

function renderAttributeRow(ctx, state, attribute, idx, x, y, w) {
  const p = state.player;
  const points = attributePoints(p, attribute.id);
  const h = PROFILE_ROW_H - 5;
  const focused = idx === state.menuCursor;
  const hasPoints = p.statPoints > 0;
  ctx.fillStyle = focused ? "rgba(232,201,122,0.14)" : "rgba(20,28,20,0.6)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = focused ? "#e8c97a" : "rgba(199,167,95,0.3)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);

  const textW = w - 48;
  ctx.fillStyle = "#f2f2ec";
  drawFitted(ctx, `${attribute.label}  ${points}${isPrimaryAttribute(p, attribute.id) ? "  (main)" : ""}`, x + 8, y + 13, textW, 12, "bold");
  ctx.fillStyle = points ? "#7cd68a" : "#8a9a8a";
  drawFitted(ctx, points ? describeAttribute(p, attribute.id, points) : `Each point: ${describeAttribute(p, attribute.id, 1)}`, x + 8, y + 26, textW, 11);

  const btn = { idx, x: x + w - 30, y: y + 4, w: 23, h: 23 };
  ctx.fillStyle = hasPoints ? "rgba(124,214,138,0.25)" : "rgba(90,106,90,0.2)";
  ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
  ctx.strokeStyle = hasPoints ? "#7cd68a" : "rgba(138,154,138,0.5)";
  ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);
  ctx.fillStyle = hasPoints ? "#f2f2ec" : "#5a6a5a";
  ctx.fillRect(btn.x + 6, btn.y + 10, 11, 3);
  ctx.fillRect(btn.x + 10, btn.y + 6, 3, 11);
  state.uiHitboxes.profileStatButtons.push(btn);
}

function renderProfileTab(ctx, state, x, y, w, h) {
  const p = state.player;
  const leftW = 340;
  const rightX = x + leftW + 20;
  const rightW = w - leftW - 20;
  const cls = CLASSES[p.class];

  ctx.fillStyle = cls ? cls.color : "#e8c97a";
  drawFitted(ctx, `Level ${p.level} ${cls ? cls.name : "Traveler"}`, x, y + 15, leftW, 17, "bold");
  ctx.fillStyle = "#cfd8cf";
  drawFitted(ctx, `HP ${p.hp}/${p.maxHp}    MP ${p.mp}/${p.maxMp}    EXP ${p.exp}/${p.expToNext}`, x, y + 34, leftW, 12);
  drawBar(ctx, x, y + 40, leftW, 6, p.exp / p.expToNext, "#8e6fce");

  ctx.fillStyle = p.statPoints > 0 ? "#f6d97a" : "#8a9a8a";
  drawFitted(ctx, p.statPoints > 0 ? `${p.statPoints} attribute point${p.statPoints === 1 ? "" : "s"} to spend` : "No attribute points to spend", x, y + 67, leftW, 13, "bold");

  state.uiHitboxes.profileStatButtons = [];
  const rowsY = y + 76;
  ATTRIBUTES.forEach((attribute, i) => renderAttributeRow(ctx, state, attribute, i, x, rowsY + i * PROFILE_ROW_H, leftW));

  let ly = rowsY + ATTRIBUTES.length * PROFILE_ROW_H + 12;
  for (const [label, value] of [["Butchering", butcherSummary(state)], ["Room at the inn", roomSummary(state)]]) {
    ctx.fillStyle = "#e8c97a";
    drawFitted(ctx, label, x, ly, 104, 12, "bold");
    ctx.fillStyle = "#dbe3db";
    drawFitted(ctx, value, x + 108, ly, leftW - 108, 12);
    ly += 17;
  }
  ly += 5;
  ctx.fillStyle = "#e8c97a";
  drawFitted(ctx, "Right now", x, ly, leftW, 13, "bold");
  const colW = leftW / 2;
  const roomFor = Math.floor((y + h - ly - 6) / 15) * 2;
  profileConditions(state).slice(0, roomFor).forEach((line, i) => {
    ctx.fillStyle = line.color;
    drawFitted(ctx, line.text, x + (i % 2) * colW, ly + 17 + Math.floor(i / 2) * 15, colW - 8, 11);
  });

  const groups = profileStatGroups(p);
  const rowCount = groups.reduce((n, [, rows]) => n + rows.length, 0);
  const rowH = Math.min(17, Math.floor((h - 8 - groups.length * 26) / rowCount));
  ctx.fillStyle = "rgba(20,28,20,0.6)";
  ctx.fillRect(rightX, y, rightW, h);
  ctx.strokeStyle = "rgba(232,201,122,0.4)";
  ctx.lineWidth = 1;
  ctx.strokeRect(rightX, y, rightW, h);
  let ry = y;
  for (const [heading, rows] of groups) {
    ry += 20;
    ctx.fillStyle = "#e8c97a";
    drawFitted(ctx, heading, rightX + 12, ry, rightW - 24, 13, "bold");
    ry += 3;
    for (const [label, value] of rows) {
      ry += rowH;
      ctx.fillStyle = "#9aa89a";
      drawFitted(ctx, label, rightX + 12, ry, rightW * 0.5 - 14, 12);
      ctx.textAlign = "right";
      ctx.fillStyle = "#f2f2ec";
      drawFitted(ctx, value, rightX + rightW - 12, ry, rightW * 0.5 - 10, 12);
      ctx.textAlign = "left";
    }
    ry += 3;
  }
}

registerMenuTab({
  id: "status",
  label: "Status",
  order: 40,
  hint: "Click + or press Enter to spend a point",
  update: updateProfileTab,
  render: renderProfileTab,
});
