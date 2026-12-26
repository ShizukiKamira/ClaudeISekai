// ---------------------------------------------------------------------------
// Shared item screens furniture: slots, scrolling grids, filter tabs, buttons,
// the character panel and item tooltips. Used by the inventory, shop,
// crafting, furnace, chest and corpse screens.
// ---------------------------------------------------------------------------

const ITEM_FONT = "'Segoe UI', sans-serif";

function setFont(ctx, px, bold = false) {
  ctx.font = `${bold ? "bold " : ""}${px}px ${ITEM_FONT}`;
}

function clipLabel(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  while (text.length > 1 && ctx.measureText(`${text}...`).width > maxW) text = text.slice(0, -1);
  return `${text.trimEnd()}...`;
}

function splitLines(ctx, text, maxW) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const test = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(test).width > maxW) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// Draws at most maxLines of wrapped text; returns the y below the last one.
function drawItemText(ctx, text, x, y, maxW, lineH, maxLines = 99) {
  const lines = splitLines(ctx, text, maxW);
  lines.slice(0, maxLines).forEach((line, i) => {
    const last = i === maxLines - 1 && lines.length > maxLines;
    ctx.fillText(last ? clipLabel(ctx, `${line} ${lines[i + 1]}`, maxW) : line, x, y + i * lineH);
  });
  return y + Math.min(lines.length, maxLines) * lineH;
}

// Shrinks the font until the text fits, so a wider fallback font never spills.
function drawItemLabel(ctx, text, x, y, maxW, px, bold = false) {
  do {
    setFont(ctx, px, bold);
    px -= 1;
  } while (ctx.measureText(text).width > maxW && px >= 8);
  ctx.fillText(clipLabel(ctx, text, maxW), x, y);
}

// --- frame, buttons, tabs --------------------------------------------------

const ITEM_DRAG_PX = 6; // a press that travels further than this is a drag, not a click
const ITEM_PANEL = { x: 60, y: 40, w: 680, h: 520 };

function beginItemScreen(state) {
  state.uiHitboxes.itemButtons = [];
  itemTips = [];
}

function drawItemPanel(ctx, state, title) {
  const { x, y, w, h } = ITEM_PANEL;
  ctx.fillStyle = "rgba(6,10,8,0.94)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#e8c97a";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  drawPixelFrameCorners(ctx, x, y, w, h, 16, "#e8c97a");
  if (title) {
    ctx.fillStyle = "#e8c97a";
    drawItemLabel(ctx, title, x + 30, y + 36, 240, 20, true);
  }
}

// A message above the panel, clear of every screen's own content.
function drawItemToast(ctx, text, color = "#7cd68a") {
  setFont(ctx, 14, true);
  const w = Math.min(680, ctx.measureText(text).width + 32);
  const x = Math.round((canvas.width - w) / 2);
  ctx.fillStyle = "rgba(6,10,8,0.95)";
  ctx.fillRect(x, 7, w, 27);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 0.5, 7.5, w - 1, 26);
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  drawItemLabel(ctx, text, canvas.width / 2, 25, w - 16, 14, true);
  ctx.textAlign = "left";
}

function drawItemHint(ctx, text) {
  ctx.fillStyle = "#8a9a8a";
  drawItemLabel(ctx, text, 90, 548, 620, 12);
}

function itemButton(ctx, state, action, label, x, y, w, h, { disabled = false, tone = "#e8c97a", px = 12 } = {}) {
  const hovered = !disabled && pointInRect(Input.mousePos.x, Input.mousePos.y, { x, y, w, h });
  ctx.save();
  if (disabled) ctx.globalAlpha *= 0.4;
  ctx.fillStyle = "rgba(20,28,20,0.85)";
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha *= hovered ? 0.35 : 0.16;
  ctx.fillStyle = tone;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.save();
  if (disabled) ctx.globalAlpha *= 0.4;
  ctx.strokeStyle = tone;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = "#f2f2ec";
  ctx.textAlign = "center";
  drawItemLabel(ctx, label, x + w / 2, y + h / 2 + 4, w - 8, px);
  ctx.textAlign = "left";
  ctx.restore();
  if (!disabled) state.uiHitboxes.itemButtons.push({ action, x, y, w, h });
}

// The action of the itemButton clicked this frame, if any.
function clickedItemButton(state) {
  if (!Input.clickPos) return null;
  const hit = (state.uiHitboxes.itemButtons || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
  if (!hit) return null;
  Input.clickPos = null;
  return hit.action;
}

// Tabs share the width in proportion to their labels, and shrink together if
// the font runs wide.
function drawFilterTabs(ctx, state, key, labels, activeIndex, x, y, w, h) {
  const gap = 4;
  const room = w - gap * (labels.length - 1);
  let px = 12, widths, total;
  do {
    setFont(ctx, px);
    widths = labels.map((l) => ctx.measureText(l).width + 8);
    total = widths.reduce((a, b) => a + b, 0);
    px -= 1;
  } while (total > room && px >= 8);
  const extra = Math.max(0, room - total) / labels.length;
  const squeeze = Math.min(1, room / total);
  state.uiHitboxes[key] = [];
  let tx = x;
  ctx.textAlign = "center";
  labels.forEach((label, i) => {
    const tw = widths[i] * squeeze + extra;
    const active = i === activeIndex;
    ctx.fillStyle = active ? "#e8c97a" : "rgba(232,201,122,0.12)";
    ctx.fillRect(tx, y, tw, h);
    ctx.strokeStyle = "rgba(232,201,122,0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(tx, y, tw, h);
    ctx.fillStyle = active ? "#1a1206" : "#cfd8cf";
    ctx.fillText(clipLabel(ctx, label, tw - 4), tx + tw / 2, y + h / 2 + 4);
    state.uiHitboxes[key].push({ index: i, x: tx, y, w: tw, h });
    tx += tw + gap;
  });
  ctx.textAlign = "left";
}

// The new tab index chosen with [ ] or a click, or null.
function pickFilterTab(state, key, activeIndex, count) {
  if (Input.wasPressed("BracketLeft")) return (activeIndex - 1 + count) % count;
  if (Input.wasPressed("BracketRight")) return (activeIndex + 1) % count;
  if (!Input.clickPos) return null;
  const hit = (state.uiHitboxes[key] || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
  if (!hit) return null;
  Input.clickPos = null;
  return hit.index;
}

// A destructive bulk action only runs on a second press while its button asks
// for confirmation.
const CONFIRM_WINDOW_MS = 2500;

function confirmTwice(state, action) {
  const pending = state.confirmAction;
  if (pending && pending.action === action && performance.now() < pending.until) {
    state.confirmAction = null;
    return true;
  }
  state.confirmAction = { action, until: performance.now() + CONFIRM_WINDOW_MS };
  return false;
}

function awaitingConfirm(state, action) {
  const pending = state.confirmAction;
  return !!pending && pending.action === action && performance.now() < pending.until;
}

// --- slots -----------------------------------------------------------------

// options: dim, badge (small text, top left), noTip, tip (extra tooltip data,
// see drawItemTooltip), upgradeFor (player: mark gear better than theirs)
function drawItemSlot(ctx, x, y, size, entry, selected, options = {}) {
  const data = entry && ITEMS[entry.item];
  const rarity = data ? rarityOf(entry.item) : null;
  const special = rarity && rarity.rank > 0;
  ctx.fillStyle = selected ? "rgba(232,201,122,0.18)" : "rgba(20,28,20,0.75)";
  ctx.fillRect(x, y, size, size);
  if (special) {
    ctx.save();
    ctx.globalAlpha *= 0.13;
    ctx.fillStyle = rarity.color;
    ctx.fillRect(x, y, size, size);
    ctx.restore();
  }
  ctx.strokeStyle = special ? rarity.color : "rgba(199,167,95,0.35)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
  if (selected) {
    ctx.strokeStyle = "#f6d97a";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
  }
  if (!data) return;

  ctx.save();
  if (options.dim) ctx.globalAlpha *= 0.4;
  drawItemIcon(ctx, entry.item, x + size / 2, y + size / 2 - (entry.qty > 1 ? 2 : 0), size * 0.62);
  ctx.restore();

  const p = state.player;
  if (options.badge) {
    setFont(ctx, 10, true);
    const bw = ctx.measureText(options.badge).width + 6;
    ctx.fillStyle = "rgba(10,14,12,0.85)";
    ctx.fillRect(x + 2, y + 2, bw, 13);
    ctx.fillStyle = "#9adf7a";
    ctx.fillText(options.badge, x + 5, y + 12);
  } else if (isEquipped(p, entry.item) && !options.noTip) {
    ctx.fillStyle = "#7cd68a";
    ctx.fillRect(x + 4, y + 4, 11, 11);
    ctx.fillStyle = "#10180f";
    setFont(ctx, 9, true);
    ctx.fillText("E", x + 7, y + 13);
  }
  if (isLocked(p, entry.item)) drawLockMark(ctx, x + size - 13, y + 4);
  else if (options.upgradeFor && isGearUpgrade(options.upgradeFor, entry.item)) drawUpgradeMark(ctx, x + size - 14, y + 4);

  if (data.plus) {
    setFont(ctx, 10, true);
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(10,14,12,0.85)";
    ctx.fillRect(x + size - 19, y + size - 15, 17, 13);
    ctx.fillStyle = "#f6d97a";
    ctx.fillText(`+${data.plus}`, x + size - 4, y + size - 5);
    ctx.textAlign = "left";
  } else if (entry.qty > 1) {
    const label = String(entry.qty);
    setFont(ctx, 11, true);
    const bw = Math.max(16, ctx.measureText(label).width + 8);
    ctx.fillStyle = "rgba(10,14,12,0.9)";
    ctx.fillRect(x + size - bw - 2, y + size - 17, bw, 15);
    ctx.strokeStyle = "rgba(232,201,122,0.7)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + size - bw - 1.5, y + size - 16.5, bw - 1, 14);
    ctx.fillStyle = "#f2f2ec";
    ctx.textAlign = "center";
    ctx.fillText(label, x + size - bw / 2 - 2, y + size - 5);
    ctx.textAlign = "left";
  }
  if (!options.noTip) itemTips.push({ item: entry.item, x, y, w: size, h: size, ...options.tip });
}

function drawLockMark(ctx, x, y) {
  ctx.fillStyle = "#17121f";
  ctx.fillRect(x - 1, y - 1, 11, 13);
  ctx.fillStyle = "#e8c97a";
  ctx.fillRect(x + 2, y, 5, 1);
  ctx.fillRect(x + 1, y + 1, 2, 4);
  ctx.fillRect(x + 6, y + 1, 2, 4);
  ctx.fillRect(x, y + 5, 9, 6);
  ctx.fillStyle = "#17121f";
  ctx.fillRect(x + 4, y + 7, 1, 2);
}

function drawUpgradeMark(ctx, x, y) {
  ctx.fillStyle = "#17121f";
  ctx.fillRect(x - 1, y - 1, 12, 12);
  ctx.fillStyle = "#7cd68a";
  ctx.fillRect(x + 4, y, 2, 1);
  ctx.fillRect(x + 3, y + 1, 4, 1);
  ctx.fillRect(x + 2, y + 2, 6, 1);
  ctx.fillRect(x + 1, y + 3, 8, 2);
  ctx.fillRect(x + 3, y + 5, 4, 5);
}

// --- scrolling grid --------------------------------------------------------
// layout: { key, x, y, cols, rows, size, gap }. Slots land in
// uiHitboxes[key] as { idx, item, qty, x, y, w, h }; entries whose item no
// longer exists are skipped.

function gridView(state, layout, count) {
  const totalRows = Math.max(1, Math.ceil(count / layout.cols));
  const maxScroll = Math.max(0, totalRows - layout.rows);
  state.gridScroll = state.gridScroll || {};
  const scroll = Math.max(0, Math.min(state.gridScroll[layout.key] || 0, maxScroll));
  state.gridScroll[layout.key] = scroll;
  return { totalRows, maxScroll, scroll };
}

function gridSize(layout) {
  const pitch = layout.size + layout.gap;
  return { w: layout.cols * pitch - layout.gap, h: layout.rows * pitch - layout.gap };
}

function renderItemGrid(ctx, state, layout, entries, cursor, { emptyText = "", slotOptions = () => ({}) } = {}) {
  const { totalRows, maxScroll, scroll } = gridView(state, layout, entries.length);
  const { key, x, y, cols, rows, size, gap } = layout;
  const { w, h } = gridSize(layout);
  state.uiHitboxes[key] = [];
  for (let i = 0; i < rows * cols; i++) {
    const idx = scroll * cols + i;
    const entry = entries[idx];
    const sx = x + (i % cols) * (size + gap), sy = y + Math.floor(i / cols) * (size + gap);
    const known = entry && ITEMS[entry.item];
    drawItemSlot(ctx, sx, sy, size, known ? entry : null, !!known && idx === cursor, known ? slotOptions(entry, idx) : {});
    if (known) state.uiHitboxes[key].push({ idx, item: entry.item, qty: entry.qty, x: sx, y: sy, w: size, h: size });
  }
  if (!entries.length && emptyText) {
    ctx.fillStyle = "rgba(8,12,10,0.85)";
    ctx.fillRect(x + 8, y + h / 2 - 16, w - 16, 30);
    ctx.fillStyle = "#9aa89a";
    ctx.textAlign = "center";
    drawItemLabel(ctx, emptyText, x + w / 2, y + h / 2 + 4, w - 28, 13);
    ctx.textAlign = "left";
  }
  if (maxScroll > 0) {
    const barX = x + w + 3;
    ctx.fillStyle = "rgba(232,201,122,0.15)";
    ctx.fillRect(barX, y, 4, h);
    const thumbH = Math.max(16, (h * rows) / totalRows);
    ctx.fillStyle = "#e8c97a";
    ctx.fillRect(barX, y + ((h - thumbH) * scroll) / maxScroll, 4, thumbH);
  }
}

function scrollGridByWheel(state, layout, count) {
  if (!Input.wheelDelta) return;
  const { scroll, maxScroll } = gridView(state, layout, count);
  state.gridScroll[layout.key] = Math.max(0, Math.min(maxScroll, scroll + Math.sign(Input.wheelDelta)));
  Input.wheelDelta = 0;
}

// Arrow keys, wheel and clicks for a grid. Returns { cursor, act }: act is the
// index to use, trade or craft - Enter on the selection, or a click on a slot
// that a previous click already selected.
function updateItemGrid(state, layout, entries, cursor, { wheel = true } = {}) {
  const now = performance.now();
  // A click selection left over from the last time this screen was open must
  // not turn the first click into an action.
  if (state.gridArmed && (state.gridArmed.key !== layout.key || now - state.gridArmed.seenAt > 400)) state.gridArmed = null;

  const { cols, rows } = layout;
  const last = entries.length - 1;
  state.gridSeen = state.gridSeen || {};
  const justOpened = !(now - state.gridSeen[layout.key] < 400);
  state.gridSeen[layout.key] = now;
  const from = cursor;
  cursor = Math.max(0, Math.min(cursor, last));
  if (last >= 0) {
    if (Input.wasPressed("ArrowRight")) cursor = Math.min(cursor + 1, last);
    if (Input.wasPressed("ArrowLeft")) cursor = Math.max(cursor - 1, 0);
    if (Input.wasPressed("ArrowDown")) cursor = Math.min(cursor + cols, last);
    if (Input.wasPressed("ArrowUp") && cursor - cols >= 0) cursor -= cols;
  }
  const view = gridView(state, layout, entries.length);
  if (cursor !== from || justOpened) {
    const row = Math.floor(cursor / cols);
    state.gridScroll[layout.key] = Math.max(0, row - rows + 1, Math.min(view.scroll, row));
  }
  if (cursor !== from) playSound("menu_move");
  if (wheel) scrollGridByWheel(state, layout, entries.length);

  let act = -1;
  if (last >= 0 && Input.confirmPressed()) act = cursor;
  if (Input.clickPos) {
    const hit = (state.uiHitboxes[layout.key] || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (hit && hit.idx <= last) {
      const armed = state.gridArmed;
      if (armed && armed.idx === hit.idx && armed.item === entries[hit.idx].item) act = hit.idx;
      else playSound("menu_move");
      cursor = hit.idx;
      state.gridArmed = { key: layout.key, idx: hit.idx, item: entries[hit.idx].item, seenAt: now };
      Input.clickPos = null;
    } else {
      state.gridArmed = null;
    }
  }
  if (state.gridArmed) state.gridArmed.seenAt = now;
  return { cursor, act };
}

function gridSlotAt(state, layout, pos) {
  return (pos && (state.uiHitboxes[layout.key] || []).find((b) => pointInRect(pos.x, pos.y, b))) || null;
}

function resetGrid(state, layout) {
  state.gridArmed = null;
  if (state.gridScroll) state.gridScroll[layout.key] = 0;
}

// --- character panel -------------------------------------------------------

const PAPER_DOLL_SLOTS = [["weapon", "ring", "accessory"], ["helmet", "armor", "boots"]];

// `below(top)` may draw its own thing under the worn gear: it returns where
// the stats should start instead, or null to leave them out.
function renderPlayerPanel(ctx, state, x, y, w, h, { below } = {}) {
  const p = state.player;
  const size = 50, gap = 7, pad = 8;
  const dollH = size * 3 + gap * 2 + pad * 2;
  ctx.fillStyle = "rgba(20,28,20,0.5)";
  ctx.fillRect(x, y, w, dollH);
  ctx.strokeStyle = "rgba(232,201,122,0.4)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, dollH);
  drawPaperDoll(ctx, p, x + w / 2, y + dollH / 2);

  state.uiHitboxes.equipSlots = [];
  PAPER_DOLL_SLOTS.forEach((column, side) => {
    const sx = side === 0 ? x + pad : x + w - pad - size;
    column.forEach((slotId, row) => {
      const sy = y + pad + row * (size + gap);
      const id = p[slotId];
      drawItemSlot(ctx, sx, sy, size, id ? { item: id, qty: 1 } : null, false, { tip: { worn: true } });
      if (!id) {
        ctx.fillStyle = "#6f7f6f";
        ctx.textAlign = "center";
        drawItemLabel(ctx, EQUIP_SLOTS.find((s) => s.id === slotId).label, sx + size / 2, sy + size / 2 + 3, size - 6, 10);
        ctx.textAlign = "left";
      }
      state.uiHitboxes.equipSlots.push({ slot: slotId, x: sx, y: sy, w: size, h: size });
    });
  });

  const statsTop = below ? below(y + dollH + 6) : y + dollH;
  if (statsTop === null) return;
  let sy = statsTop + 20;
  ctx.fillStyle = "#e8c97a";
  drawItemLabel(ctx, `Lv.${p.level} ${CLASSES[p.class] ? CLASSES[p.class].name : "Traveler"}`, x, sy, w * 0.6, 14, true);
  ctx.textAlign = "right";
  drawItemLabel(ctx, `${p.gold} gold`, x + w, sy, w * 0.38, 13, true);
  ctx.textAlign = "left";

  const bars = [
    ["EXP", p.exp, p.expToNext, "#8e6fce"],
    ["HP", Math.ceil(p.hp), p.maxHp, "#4fae5a"],
    ["MP", Math.floor(p.mp), p.maxMp, "#4f8dae"],
  ];
  for (const [label, value, max, color] of bars) {
    sy += 20;
    ctx.fillStyle = "#cfd8cf";
    drawItemLabel(ctx, label, x, sy, 28, 11);
    ctx.textAlign = "right";
    drawItemLabel(ctx, `${value}/${max}`, x + w, sy, 64, 11);
    ctx.textAlign = "left";
    drawBar(ctx, x + 30, sy - 8, w - 100, 9, value / max, color);
  }

  const pct = (key, base = 0) => `${Math.round((base + playerBonus(p, key)) * 100)}%`;
  const stats = [
    ["Attack", playerAtk(p)], ["Defence", playerDef(p)],
    ["Crit", pct("critChance", BASE_CRIT_CHANCE)], ["Dodge", pct("dodge")],
    ["Magic", `+${Math.round((magicPower(p) - 1) * 100)}%`], ["Atk Speed", `+${pct("attackSpeed")}`],
    ["Move", `+${pct("moveSpeed")}`], ["Life Steal", pct("lifesteal")],
  ];
  sy += 24;
  const colW = w / 2;
  stats.forEach(([label, value], i) => {
    const cx = x + (i % 2) * colW, cy = sy + Math.floor(i / 2) * 18;
    ctx.fillStyle = "#8a9a8a";
    drawItemLabel(ctx, label, cx, cy, colW - 54, 12);
    ctx.fillStyle = "#f2f2ec";
    ctx.textAlign = "right";
    drawItemLabel(ctx, String(value), cx + colW - (i % 2 ? 0 : 12), cy, 42, 12, true);
    ctx.textAlign = "left";
  });
}

function drawPaperDoll(ctx, p, cx, cy) {
  const scale = 2; // leaves room for a wizard's hat
  ctx.save();
  ctx.translate(cx - (TILE_SIZE * scale) / 2, cy + 72 - FEET_DY * scale);
  ctx.scale(scale, scale);
  drawCharacter(ctx, 0, 0, "#f2d9a0", "down", true, false);
  drawWeaponInHand(ctx, { ...p, pixelX: 0, pixelY: 0, dir: "down", facingAngle: Math.PI / 2 });
  ctx.restore();
}

// Clicking a worn item on the character panel takes it off.
function updateEquipSlots(state) {
  if (!Input.clickPos) return;
  const hit = (state.uiHitboxes.equipSlots || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
  if (!hit) return;
  Input.clickPos = null;
  const id = state.player[hit.slot];
  if (!id) return;
  unequipSlot(state, hit.slot);
  flashMenu(state, `Took off ${ITEMS[id].name}.`);
}

// --- tooltips --------------------------------------------------------------
// drawItemSlot notes each slot it draws; the screen calls drawItemTooltip last
// so the tooltip for the hovered one lands on top.
// tip fields: price (what the shop charges), worn (skip the comparison)

let itemTips = [];

function noteItemTip(itemId, box) {
  itemTips.push({ item: itemId, x: box.x, y: box.y, w: box.w, h: box.h });
}

function itemTypeLabel(itemId) {
  const data = ITEMS[itemId];
  const slot = equipSlotOf(itemId);
  if (slot) {
    const kind = data.weaponKind ? data.weaponKind[0].toUpperCase() + data.weaponKind.slice(1) : EQUIP_SLOTS.find((s) => s.id === slot).label;
    const style = data.style && data.style !== "plate" ? `${data.style[0].toUpperCase()}${data.style.slice(1)} ` : "";
    return `${rarityOf(itemId).label} ${style}${kind}`;
  }
  const names = { carcass: "Carcass", consumable: data.restoreHunger ? "Food" : data.draught ? "Draught" : data.buff ? "Supply" : "Drink", placeable: "Placeable", tool: "Tool", seed: "Seeds", material: "Material", currency: "Currency", forge: "Random gear" };
  const base = names[data.type] || "Keepsake";
  return rarityOf(itemId).rank > 0 ? `${rarityOf(itemId).label} ${base}` : base;
}

function itemRecipeUses(itemId) {
  const uses = [];
  for (const r of [...CRAFTING_RECIPES, ...STATION_RECIPES]) {
    if (getIngredientSets(r).some((set) => set.some((ing) => ing.item === itemId)) && !uses.includes(r.name)) uses.push(r.name);
  }
  return uses;
}

// { text, color, px?, bold?, gap? (space above), wrap? }
function itemTooltipLines(state, itemId, tip = {}) {
  const p = state.player;
  const data = ITEMS[itemId];
  const rarity = rarityOf(itemId);
  const slot = equipSlotOf(itemId);
  const lines = [{ text: data.name, color: rarity.color, px: 14, bold: true, wrap: true }];
  lines.push({ text: itemTypeLabel(itemId), color: "#9aa89a", px: 11 });
  if (slot) lines.push({ text: `Item level ${data.ilvl || 1}`, color: "#e8c97a", px: 11 });

  if (slot) {
    const base = [];
    if (data.atkBonus) base.push(["atk", data.atkBonus]);
    if (data.defBonus) base.push(["def", data.defBonus]);
    base.push(...Object.entries(data.stats || {}));
    base.forEach(([key, value], i) => lines.push({ text: formatStat(key, value), color: "#f2f2ec", px: 12, gap: i === 0 ? 6 : 0 }));
    (data.affixes || []).forEach(([key, value], i) => lines.push({ text: formatStat(key, value), color: "#8fc7ff", px: 12, gap: i === 0 ? 4 : 0 }));
    if (data.effect) lines.push({ text: data.effect, color: RARITIES.legendary.color, px: 12, gap: 5, wrap: true });
  }
  if (data.type === "consumable") {
    describeConsumable(p, itemId).forEach((text, i) => lines.push({ text, color: "#8fe0a0", px: 12, gap: i === 0 ? 6 : 0 }));
  }
  if (CARCASSES[itemId]) describeCarcass(state, itemId).forEach((text, i) => lines.push({ text, color: "#8fe0a0", px: 12, gap: i === 0 ? 6 : 0, wrap: true }));
  const farming = farmItemLine(state, itemId);
  if (farming) lines.push({ text: farming, color: "#8fe0a0", px: 12, gap: 6 });
  if (data.desc) lines.push({ text: data.desc, color: "#a8b4a8", px: 11, gap: 6, wrap: true });
  if (data.type === "material" || CROPS[itemId] || itemId === "empty_flask" || itemId === "old_locket") {
    const uses = itemRecipeUses(itemId);
    if (uses.length) lines.push({ text: `Used in: ${uses.slice(0, 5).join(", ")}${uses.length > 5 ? "..." : ""}`, color: "#c8b27a", px: 11, gap: 5, wrap: true });
  }

  if (slot && !tip.worn && data.type !== "forge") {
    const worn = p[slot];
    if (worn === itemId) {
      lines.push({ text: "Equipped", color: "#7cd68a", px: 11, gap: 6 });
    } else {
      lines.push({ text: worn ? `Compared with ${ITEMS[worn].name}` : "Nothing worn in this slot", color: "#9aa89a", px: 11, gap: 6, wrap: true });
      for (const [key, diff] of statDifferences(itemId, worn)) {
        lines.push({ text: formatStat(key, diff), color: diff > 0 ? "#7cd68a" : "#e8705a", px: 12 });
      }
    }
  }

  const foot = [];
  if (tip.price !== undefined) foot.push(`Price ${tip.price}g`);
  foot.push(isQuestItem(itemId) ? "Quest item: can't be sold" : canSell(itemId) ? `Sells for ${sellPrice(itemId)}g` : "Can't be sold");
  if (isLocked(p, itemId)) foot.push("Locked");
  lines.push({ text: foot.join("  -  "), color: tip.price !== undefined && p.gold < tip.price ? "#e88a5a" : "#e8c97a", px: 11, gap: 6 });
  return lines;
}

// [statKey, change] for swapping `worn` (or nothing) for `itemId`.
function statDifferences(itemId, worn) {
  const next = itemStats(itemId), now = worn ? itemStats(worn) : {};
  return Object.keys(STAT_INFO)
    .map((key) => [key, (next[key] || 0) - (now[key] || 0)])
    .filter(([, diff]) => Math.abs(diff) > 0.0004);
}

function layoutTooltip(ctx, lines, maxTextW) {
  const rows = [];
  let w = 0, h = 0;
  for (const line of lines) {
    setFont(ctx, line.px, line.bold);
    const texts = line.wrap ? splitLines(ctx, line.text, maxTextW) : [clipLabel(ctx, line.text, maxTextW)];
    texts.forEach((text, i) => {
      if (i === 0) h += line.gap || 0;
      h += line.px + 4;
      rows.push({ ...line, text, y: h });
      w = Math.max(w, ctx.measureText(text).width);
    });
  }
  return { rows, w: Math.ceil(w), h };
}

function drawTooltipAt(ctx, box, lines) {
  const pad = 10;
  const { rows, w: textW, h: textH } = layoutTooltip(ctx, lines, 226);
  const w = textW + pad * 2, h = textH + pad * 2 - 2;
  let x = box.x + box.w + 8;
  if (x + w > canvas.width - 4) x = box.x - w - 8;
  x = Math.max(4, Math.min(x, canvas.width - w - 4));
  const y = Math.max(4, Math.min(box.y - 4, canvas.height - h - 4));
  ctx.fillStyle = "rgba(8,11,14,0.97)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = lines[0].color;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  for (const row of rows) {
    setFont(ctx, row.px, row.bold);
    ctx.fillStyle = row.color;
    ctx.fillText(row.text, x + pad, y + pad + row.y - 4);
  }
  return { x, y, w, h };
}

function drawItemTooltip(ctx, state) {
  const tips = itemTips;
  itemTips = [];
  state.uiHitboxes.itemTooltip = null;
  if (state.contextMenu || state.dragging || state.chestPrompt) return;
  const { x, y } = Input.mousePos;
  const tip = tips.find((t) => ITEMS[t.item] && pointInRect(x, y, t));
  if (!tip) return;
  state.uiHitboxes.itemTooltip = { item: tip.item, ...drawTooltipAt(ctx, tip, itemTooltipLines(state, tip.item, tip)) };
}
