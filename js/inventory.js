// ---------------------------------------------------------------------------
// Inventory tab: category filters, scrolling item grid, item actions, hotbar
// assignment - plus the vector icons most items are drawn with.
// ---------------------------------------------------------------------------

function inventoryLayout(x = 90, y = 96) {
  return { key: "invSlots", x, y: y + 32, cols: 6, rows: 5, size: 50, gap: 7 };
}

function currentCategory(state) {
  return ITEM_CATEGORIES[state.menuFilterIndex].id;
}

function getFilteredInventory(state, categoryId) {
  return state.player.inventory.filter((entry) => ITEMS[entry.item] && inCategory(entry.item, categoryId));
}

function updateInventoryTab(state) {
  const layout = inventoryLayout();
  const tab = pickFilterTab(state, "invCategoryTabs", state.menuFilterIndex, ITEM_CATEGORIES.length);
  if (tab !== null) {
    state.menuFilterIndex = tab;
    state.menuCursor = 0;
    resetGrid(state, layout);
  }

  let items = getFilteredInventory(state, currentCategory(state));

  // The browser also reports the end of a drag as a click where it landed.
  const down = Input.mouseDownPos, up = Input.mouseUpPos;
  if (down && up && Math.hypot(up.x - down.x, up.y - down.y) > ITEM_DRAG_PX) Input.clickPos = null;
  updateHotbarDrag(state, items, layout.key, "invHotbarSlots");
  // Released outside the canvas, so no mouse-up ever arrived.
  if (state.dragging && !Input.mouseIsDown && !Input.mouseUpPos) {
    state.dragging = null;
    Input.mouseDownPos = null;
  }

  updateEquipSlots(state);

  if (Input.rightClickPos) {
    const hit = gridSlotAt(state, layout, Input.rightClickPos);
    if (hit && items[hit.idx]) {
      state.menuCursor = hit.idx;
      openInventoryItemContextMenu(state, items[hit.idx].item, Input.rightClickPos.x, Input.rightClickPos.y);
    }
    Input.rightClickPos = null;
  }

  const button = clickedItemButton(state);
  if (button === "sort" || Input.wasPressed("KeyR")) {
    sortInventory(state);
    state.menuCursor = 0;
    resetGrid(state, layout);
    playSound("menu_select");
    items = getFilteredInventory(state, currentCategory(state));
  }

  if (button && button.startsWith("card:")) state.itemCard = button.slice(5);
  const picking = gridSlotAt(state, layout, Input.clickPos);
  const { cursor, act } = updateItemGrid(state, layout, items, state.menuCursor);
  if (picking || cursor !== state.menuCursor) state.itemCard = "item";
  state.menuCursor = cursor;
  const selected = items[cursor];
  if (!selected) return;
  if (act >= 0 || button === "use") useOrEquipItem(state, selected.item);
  else if (button === "lock" || Input.wasPressed("KeyL")) toggleLock(state, selected.item);
  else if (button === "discard" || Input.wasPressed("Delete")) discardItem(state, selected.item);
}

const CATEGORY_SORT = ["weapons", "armor", "accessories", "items", "ingredients", "misc"];

function sortInventory(state) {
  const p = state.player;
  const keyed = p.inventory.map((entry) => {
    const data = ITEMS[entry.item] || {};
    return { entry, worn: isEquipped(p, entry.item) ? 0 : 1, cat: CATEGORY_SORT.indexOf(data.category), rank: rarityOf(entry.item).rank, ilvl: data.ilvl || 0, name: data.name || "" };
  });
  keyed.sort((a, b) => a.cat - b.cat || a.worn - b.worn || b.rank - a.rank || b.ilvl - a.ilvl || a.name.localeCompare(b.name));
  p.inventory = keyed.map((k) => k.entry);
}

// What pressing Enter on an item, or the first toolbar button, would do.
function itemActionLabel(player, itemId) {
  const data = ITEMS[itemId];
  if (equipSlotOf(itemId)) return isEquipped(player, itemId) ? "Unequip" : "Equip";
  if (data.type === "consumable") return data.restoreHunger ? "Eat" : data.buff ? "Use" : "Drink";
  if (AIMED_ITEMS[itemId]) return AIMED_ITEMS[itemId].verb;
  if (CARCASSES[itemId] && isBornButcher(player)) return "Butcher";
  return data.type === "placeable" ? "Place" : null;
}

function useOrEquipItem(state, itemId) {
  const p = state.player;
  const data = ITEMS[itemId];
  const slot = equipSlotOf(itemId);
  if (data.type === "consumable") {
    const message = applyItemEffect(state, itemId);
    if (message) flashMenu(state, message, 1800);
  } else if (slot && isEquipped(p, itemId)) {
    unequipSlot(state, slot);
    flashMenu(state, `Took off ${data.name}.`);
  } else if (slot) {
    equipItem(state, itemId);
    flashMenu(state, `Equipped ${data.name}.`);
  } else if (data.type === "placeable" || AIMED_ITEMS[itemId]) {
    startPlacing(state, itemId);
  } else if (itemActionLabel(p, itemId)) {
    butcherAtHand(state, itemId);
  }
}

// Throws a whole stack away, asking twice unless already confirmed.
function discardItem(state, itemId, confirmed = false) {
  const p = state.player;
  const entry = p.inventory.find((e) => e.item === itemId);
  if (!entry) return;
  if (refuseToPart(state, itemId, "throw away")) return;
  if (isEquipped(p, itemId)) return flashMenu(state, "Take it off first.");
  if (!confirmed && !confirmTwice(state, `discard:${itemId}`)) return;
  const label = `${entry.qty > 1 ? `${entry.qty} ` : ""}${ITEMS[itemId].name}`;
  removeItem(state, itemId, entry.qty);
  flashMenu(state, `Discarded ${label}.`);
}

function getLowestEmptyHotbarSlot(state) {
  for (let i = 0; i < HOTBAR_SIZE; i++) {
    if (!state.player.hotbar[i]) return i;
  }
  return -1;
}

function openInventoryItemContextMenu(state, itemId, x, y) {
  const p = state.player;
  const options = [];
  const action = itemActionLabel(p, itemId);
  if (action) options.push({ label: action, onSelect: () => useOrEquipItem(state, itemId) });
  if (fitsHotbar(itemId)) {
    const slotIdx = getLowestEmptyHotbarSlot(state);
    options.push(
      slotIdx >= 0
        ? { label: `Put in Slot ${slotIdx + 1}`, onSelect: () => assignHotbarSlot(state, slotIdx, itemId) }
        : { label: "Hotbar full", disabled: true }
    );
  }
  const locked = isLocked(p, itemId);
  options.push({ label: locked ? "Unlock" : "Lock (can't be sold or salvaged)", onSelect: () => toggleLock(state, itemId) });
  options.push({
    label: "Discard...",
    disabled: locked || isEquipped(p, itemId) || isQuestItem(itemId),
    onSelect: () => openContextMenu(state, x, y, [
      { label: "Yes, throw it away", onSelect: () => discardItem(state, itemId, true) },
      { label: "Keep it" },
    ]),
  });
  openContextMenu(state, x, y, options);
}

function renderInventoryTab(ctx, state, x, y, w, h) {
  const p = state.player;
  const leftW = Math.round(w * 0.56);
  const rightX = x + leftW + 18;
  const rightW = w - leftW - 18;
  beginItemScreen(state);
  drawFilterTabs(ctx, state, "invCategoryTabs", ITEM_CATEGORIES.map((c) => c.label), state.menuFilterIndex, x, y, leftW, 24);

  const layout = inventoryLayout(x, y);
  const items = getFilteredInventory(state, currentCategory(state));
  renderItemGrid(ctx, state, layout, items, state.menuCursor, {
    emptyText: "Nothing in this category yet",
    slotOptions: () => ({ upgradeFor: p }),
  });

  const selected = items[Math.min(state.menuCursor, items.length - 1)];
  const id = selected && selected.item;
  const barY = layout.y + gridSize(layout).h + 9;
  const btnW = 80, btnGap = 5;
  const discarding = id && awaitingConfirm(state, `discard:${id}`);
  [
    ["use", (id && itemActionLabel(p, id)) || "Use", { disabled: !id || !itemActionLabel(p, id) }],
    ["lock", id && isLocked(p, id) ? "Unlock (L)" : "Lock (L)", { disabled: !id }],
    ["sort", "Sort (R)", {}],
    ["discard", discarding ? "Really?" : "Discard", { disabled: !id, tone: "#e8705a" }],
  ].forEach(([action, label, opts], i) => itemButton(ctx, state, action, label, x + i * (btnW + btnGap), barY, btnW, 22, opts));

  const needsY = barY + 38, halfW = 163;
  [["Hunger", p.hunger, HUNGER_MAX, "#c9a03a"], ["Thirst", p.thirst, THIRST_MAX, "#4f8dae"]].forEach(([label, value, max, color], i) => {
    const bx = x + i * (halfW + 9);
    ctx.fillStyle = value <= 0 ? "#e88a5a" : "#cfd8cf";
    drawItemLabel(ctx, `${label} ${Math.ceil(value)}/${max}`, bx, needsY, halfW, 11);
    drawBar(ctx, bx, needsY + 4, halfW, 6, value / max, color);
  });

  const hotbarY = needsY + 34;
  ctx.fillStyle = "#8a9a8a";
  drawItemLabel(ctx, "Hotbar: drag food and potions here, click one to remove it", x, hotbarY - 7, leftW, 11);
  renderHotbarRow(ctx, state, x, hotbarY, 32, "invHotbarSlots");
  for (const box of state.uiHitboxes.invHotbarSlots) {
    const slotItem = p.hotbar[box.idx];
    if (slotItem && ITEMS[slotItem]) noteItemTip(slotItem, box);
  }

  renderInventorySpot(ctx, state);
  const card = id && state.itemCard === "item";
  renderPlayerPanel(ctx, state, rightX, y, rightW, h, {
    below: (top) => {
      const half = (rightW - 6) / 2;
      itemButton(ctx, state, "card:item", "Item", rightX, top, half, 20, { tone: card ? "#f6d97a" : "#7a8a7a", disabled: !id });
      itemButton(ctx, state, "card:stats", "My stats", rightX + half + 6, top, half, 20, { tone: card ? "#7a8a7a" : "#f6d97a" });
      if (card) renderItemCard(ctx, state, id, rightX, top + 26, rightW, y + h + 48 - (top + 26));
      return card ? null : top + 26;
    },
  });
  renderHotbarDragOverlay(ctx, state, "invHotbarSlots");
}

// Points out the item a pickup was clicked for.
function renderInventorySpot(ctx, state) {
  const spot = state.inventorySpot;
  if (!spot || performance.now() > spot.until) return;
  const box = (state.uiHitboxes.invSlots || []).find((b) => b.item === spot.item);
  if (!box) return;
  const grow = 3 + Math.sin(performance.now() / 110) * 3;
  ctx.save();
  ctx.strokeStyle = "#fff2b0";
  ctx.lineWidth = 3;
  ctx.strokeRect(box.x - grow, box.y - grow, box.w + grow * 2, box.h + grow * 2);
  ctx.restore();
}

// Everything about one item: picture, name, what it does and its story.
function renderItemCard(ctx, state, itemId, x, y, w, h) {
  const rarity = rarityOf(itemId);
  ctx.fillStyle = "rgba(20,28,20,0.72)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = rarity.rank > 0 ? rarity.color : "rgba(232,201,122,0.4)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  const pad = 10, size = 46;
  drawItemSlot(ctx, x + pad, y + pad, size, { item: itemId, qty: 1 }, false, { noTip: true });
  const textX = x + pad + size + 10, textW = w - size - pad * 2 - 10;
  ctx.fillStyle = rarity.color;
  setFont(ctx, 14, true);
  const under = drawItemText(ctx, ITEMS[itemId].name, textX, y + pad + 13, textW, 16, 2);
  ctx.fillStyle = "#9aa89a";
  drawItemLabel(ctx, `${itemTypeLabel(itemId)}${isLocked(state.player, itemId) ? " - Locked" : ""}`, textX, under + 1, textW, 11);

  const lines = itemTooltipLines(state, itemId, { worn: isEquipped(state.player, itemId) }).slice(2);
  const { rows } = layoutTooltip(ctx, lines, w - pad * 2);
  const top = y + pad + size + 6, room = y + h - 6;
  for (const row of rows) {
    if (top + row.y > room) break;
    setFont(ctx, row.px, row.bold);
    ctx.fillStyle = row.color;
    ctx.fillText(row.text, x + pad, top + row.y - 4);
  }
}

// One line of stats, for gear that has no description of its own.
function itemSummary(itemId) {
  return Object.entries(itemStats(itemId)).map(([key, value]) => formatStat(key, value)).join(",  ");
}

registerMenuTab({
  id: "inventory",
  label: "Inventory",
  order: 10,
  hint: "Click for details, again to use   Right-click for more   [ ] category",
  update: updateInventoryTab,
  render: renderInventoryTab,
});

// --- item icons ------------------------------------------------------------

function drawFlaskIcon(ctx, cx, cy, s, liquidColor) {
  const bodyR = s * 0.34;
  const neckW = s * 0.22;
  const neckH = s * 0.2;
  const corkH = Math.max(3, Math.round(s * 0.11));
  cy += s * 0.13; // centres the whole bottle rather than just its body

  ctx.fillStyle = "#8a6a45";
  ctx.fillRect(cx - neckW / 2 - 2, cy - bodyR - neckH - corkH, neckW + 4, corkH);
  ctx.fillStyle = "#d8d8d0";
  ctx.fillRect(cx - neckW / 2, cy - bodyR - neckH, neckW, neckH);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, bodyR - 1, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "rgba(20,20,20,0.15)";
  ctx.fillRect(cx - bodyR, cy - bodyR, bodyR * 2, bodyR * 2);
  ctx.fillStyle = liquidColor;
  ctx.fillRect(cx - bodyR, cy - bodyR * 0.15, bodyR * 2, bodyR * 2);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, bodyR, 0, Math.PI * 2);
  ctx.strokeStyle = "#cfd8cf";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.arc(cx - bodyR * 0.35, cy - bodyR * 0.35, bodyR * 0.16, 0, Math.PI * 2);
  ctx.fill();
}

function drawSwordIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 4);

  ctx.fillStyle = "#d8d8d0";
  ctx.fillRect(-s * 0.06, -s * 0.42, s * 0.12, s * 0.6);
  ctx.beginPath();
  ctx.moveTo(-s * 0.06, -s * 0.42);
  ctx.lineTo(0, -s * 0.54);
  ctx.lineTo(s * 0.06, -s * 0.42);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#c7a75f";
  ctx.fillRect(-s * 0.2, s * 0.16, s * 0.4, s * 0.08);
  ctx.fillStyle = "#6b4a2f";
  ctx.fillRect(-s * 0.05, s * 0.2, s * 0.1, s * 0.2);
  ctx.beginPath();
  ctx.arc(0, s * 0.42, s * 0.06, 0, Math.PI * 2);
  ctx.fillStyle = "#c7a75f";
  ctx.fill();

  ctx.restore();
}

function drawCharmIcon(ctx, cx, cy, s) {
  ctx.strokeStyle = "#c7a75f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.4, s * 0.1, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.2);
  ctx.lineTo(cx + s * 0.26, cy + s * 0.06);
  ctx.lineTo(cx, cy + s * 0.4);
  ctx.lineTo(cx - s * 0.26, cy + s * 0.06);
  ctx.closePath();
  ctx.fillStyle = "#8e6fce";
  ctx.fill();
  ctx.strokeStyle = "#c9b8f0";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.2);
  ctx.lineTo(cx, cy + s * 0.4);
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawDropletIcon(ctx, cx, cy, s, color) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.4);
  ctx.quadraticCurveTo(cx + s * 0.32, cy + s * 0.06, cx, cy + s * 0.4);
  ctx.quadraticCurveTo(cx - s * 0.32, cy + s * 0.06, cx, cy - s * 0.4);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.beginPath();
  ctx.arc(cx - s * 0.08, cy - s * 0.04, s * 0.08, 0, Math.PI * 2);
  ctx.fill();
}

function drawFangIcon(ctx, cx, cy, s) {
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.16, cy - s * 0.36);
  ctx.quadraticCurveTo(cx + s * 0.08, cy, cx + s * 0.02, cy + s * 0.4);
  ctx.quadraticCurveTo(cx - s * 0.12, cy + s * 0.05, cx - s * 0.16, cy - s * 0.36);
  ctx.closePath();
  ctx.fillStyle = "#e8e2d0";
  ctx.fill();
  ctx.strokeStyle = "#9a9488";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawLocketIcon(ctx, cx, cy, s) {
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.42, s * 0.09, 0, Math.PI * 2);
  ctx.strokeStyle = "#c7a75f";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(cx, cy, s * 0.3, s * 0.36, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#8a7a4a";
  ctx.fill();
  ctx.strokeStyle = "#c7a75f";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - s * 0.3, cy);
  ctx.lineTo(cx + s * 0.3, cy);
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.08, 0, Math.PI * 2);
  ctx.fillStyle = "#c94f4f";
  ctx.fill();
}

function drawGenericIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#555";
  ctx.fillRect(cx - s * 0.3, cy - s * 0.3, s * 0.6, s * 0.6);
  ctx.strokeStyle = "#999";
  ctx.strokeRect(cx - s * 0.3, cy - s * 0.3, s * 0.6, s * 0.6);
}

function drawStickIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 6);
  ctx.fillStyle = "#8a6a45";
  ctx.fillRect(-s * 0.4, -s * 0.07, s * 0.8, s * 0.14);
  ctx.strokeStyle = "#5c4326";
  ctx.lineWidth = 1;
  ctx.strokeRect(-s * 0.4, -s * 0.07, s * 0.8, s * 0.14);
  ctx.restore();
}

function drawFlintIcon(ctx, cx, cy, s) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.4);
  ctx.lineTo(cx + s * 0.24, cy - s * 0.05);
  ctx.lineTo(cx + s * 0.1, cy + s * 0.38);
  ctx.lineTo(cx - s * 0.14, cy + s * 0.1);
  ctx.lineTo(cx - s * 0.2, cy - s * 0.12);
  ctx.closePath();
  ctx.fillStyle = "#5c6773";
  ctx.fill();
  ctx.strokeStyle = "#2f363d";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.3);
  ctx.lineTo(cx - s * 0.02, cy + s * 0.2);
  ctx.stroke();
}

function drawCampfireIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy + s * 0.15);
  ctx.rotate(-Math.PI / 8);
  ctx.fillStyle = "#6b4a2f";
  ctx.fillRect(-s * 0.32, -s * 0.05, s * 0.64, s * 0.1);
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy + s * 0.15);
  ctx.rotate(Math.PI / 8);
  ctx.fillStyle = "#7a5636";
  ctx.fillRect(-s * 0.32, -s * 0.05, s * 0.64, s * 0.1);
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.42);
  ctx.quadraticCurveTo(cx + s * 0.22, cy - s * 0.05, cx + s * 0.1, cy + s * 0.2);
  ctx.quadraticCurveTo(cx, cy + s * 0.08, cx - s * 0.1, cy + s * 0.2);
  ctx.quadraticCurveTo(cx - s * 0.22, cy - s * 0.05, cx, cy - s * 0.42);
  ctx.closePath();
  ctx.fillStyle = "#e8935a";
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.22);
  ctx.quadraticCurveTo(cx + s * 0.1, cy - s * 0.02, cx + s * 0.04, cy + s * 0.12);
  ctx.quadraticCurveTo(cx, cy + s * 0.04, cx - s * 0.04, cy + s * 0.12);
  ctx.quadraticCurveTo(cx - s * 0.1, cy - s * 0.02, cx, cy - s * 0.22);
  ctx.closePath();
  ctx.fillStyle = "#f6d97a";
  ctx.fill();
}

function drawLogIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 10);
  ctx.fillStyle = "#8a6a45";
  ctx.fillRect(-s * 0.38, -s * 0.16, s * 0.76, s * 0.32);
  ctx.strokeStyle = "#5c4326";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-s * 0.38, -s * 0.16, s * 0.76, s * 0.32);
  [-0.38, 0.38].forEach((ox) => {
    ctx.beginPath();
    ctx.ellipse(s * ox, 0, s * 0.05, s * 0.16, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#c9a97a";
    ctx.fill();
    ctx.strokeStyle = "#5c4326";
    ctx.stroke();
  });
  ctx.restore();
}

function drawSandIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#d8c58a";
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.1, s * 0.34, s * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#a9822f";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#c9b06a";
  [[-0.12, 0.06], [0.1, 0.12], [0.02, -0.02]].forEach(([dx, dy]) => {
    ctx.beginPath();
    ctx.arc(cx + s * dx, cy + s * dy, s * 0.03, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawStoneIcon(ctx, cx, cy, s) {
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.3, cy + s * 0.1);
  ctx.lineTo(cx - s * 0.16, cy - s * 0.28);
  ctx.lineTo(cx + s * 0.14, cy - s * 0.3);
  ctx.lineTo(cx + s * 0.32, cy + s * 0.02);
  ctx.lineTo(cx + s * 0.1, cy + s * 0.32);
  ctx.lineTo(cx - s * 0.18, cy + s * 0.3);
  ctx.closePath();
  ctx.fillStyle = "#8a8a80";
  ctx.fill();
  ctx.strokeStyle = "#5c5c54";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawOreIcon(ctx, cx, cy, s, speckColor) {
  drawStoneIcon(ctx, cx, cy, s);
  ctx.fillStyle = speckColor;
  [[-0.08, -0.05], [0.1, 0.05], [-0.02, 0.15], [0.15, -0.1]].forEach(([ox, oy]) => {
    ctx.beginPath();
    ctx.arc(cx + ox * s, cy + oy * s, s * 0.06, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawAxeIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = "#8a6a45";
  ctx.fillRect(-s * 0.06, -s * 0.42, s * 0.12, s * 0.78);
  ctx.beginPath();
  ctx.moveTo(-s * 0.06, -s * 0.42);
  ctx.lineTo(-s * 0.34, -s * 0.3);
  ctx.lineTo(-s * 0.3, -s * 0.02);
  ctx.lineTo(-s * 0.06, -s * 0.12);
  ctx.closePath();
  ctx.fillStyle = "#9aa4ab";
  ctx.fill();
  ctx.strokeStyle = "#4a5158";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawPickaxeIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = "#8a6a45";
  ctx.fillRect(-s * 0.06, -s * 0.42, s * 0.12, s * 0.78);
  ctx.strokeStyle = "#4a5158";
  ctx.lineWidth = s * 0.1;
  ctx.beginPath();
  ctx.moveTo(-s * 0.36, -s * 0.4);
  ctx.quadraticCurveTo(0, -s * 0.62, s * 0.36, -s * 0.4);
  ctx.stroke();
  ctx.restore();
}

function drawBridgeIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#a68a5c";
  ctx.fillRect(cx - s * 0.4, cy - s * 0.12, s * 0.8, s * 0.24);
  ctx.strokeStyle = "#6b4a2f";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - s * 0.4, cy - s * 0.12, s * 0.8, s * 0.24);
  for (let i = 0; i < 3; i++) {
    const lx = cx - s * 0.26 + i * s * 0.26;
    ctx.beginPath();
    ctx.moveTo(lx, cy - s * 0.12);
    ctx.lineTo(lx, cy + s * 0.12);
    ctx.stroke();
  }
}

function drawFurnaceIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#6b6b63";
  ctx.fillRect(cx - s * 0.36, cy - s * 0.42, s * 0.72, s * 0.84);
  ctx.strokeStyle = "#3a3a34";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - s * 0.36, cy - s * 0.42, s * 0.72, s * 0.84);
  ctx.fillStyle = "#e8935a";
  ctx.fillRect(cx - s * 0.16, cy + s * 0.06, s * 0.32, s * 0.18);
  ctx.strokeStyle = "#2a2a26";
  ctx.strokeRect(cx - s * 0.16, cy + s * 0.06, s * 0.32, s * 0.18);
}

function drawIngotIcon(ctx, cx, cy, s, color) {
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.32, cy + s * 0.18);
  ctx.lineTo(cx - s * 0.2, cy - s * 0.16);
  ctx.lineTo(cx + s * 0.2, cy - s * 0.16);
  ctx.lineTo(cx + s * 0.32, cy + s * 0.18);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.14, cy - s * 0.1);
  ctx.lineTo(cx + s * 0.14, cy - s * 0.1);
  ctx.lineTo(cx + s * 0.08, cy + s * 0.06);
  ctx.lineTo(cx - s * 0.2, cy + s * 0.06);
  ctx.closePath();
  ctx.fill();
}

function drawCraftingTableIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#8a6a45";
  ctx.fillRect(cx - s * 0.4, cy - s * 0.3, s * 0.8, s * 0.16);
  ctx.strokeStyle = "#5c4326";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - s * 0.4, cy - s * 0.3, s * 0.8, s * 0.16);
  ctx.fillStyle = "#6b4a2f";
  ctx.fillRect(cx - s * 0.32, cy - s * 0.14, s * 0.08, s * 0.44);
  ctx.fillRect(cx + s * 0.24, cy - s * 0.14, s * 0.08, s * 0.44);
}

function drawGoldIcon(ctx, cx, cy, s) {
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = "#e8c97a";
  ctx.fill();
  ctx.strokeStyle = "#a9822f";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.beginPath();
  ctx.arc(cx - s * 0.1, cy - s * 0.1, s * 0.08, 0, Math.PI * 2);
  ctx.fill();
}

function drawHerbIcon(ctx, cx, cy, s) {
  ctx.strokeStyle = "#3a5c2a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.38);
  ctx.lineTo(cx, cy - s * 0.1);
  ctx.stroke();
  ctx.fillStyle = "#4d9a4d";
  for (const [dx, dy] of [[-0.22, -0.1], [0.22, -0.02], [0, -0.34], [-0.14, -0.24]]) {
    ctx.beginPath();
    ctx.ellipse(cx + s * dx, cy + s * dy, s * 0.16, s * 0.08, dx * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#c9534f";
  ctx.beginPath();
  ctx.arc(cx + s * 0.12, cy + s * 0.16, s * 0.06, 0, Math.PI * 2);
  ctx.fill();
}

function drawMoonleafIcon(ctx, cx, cy, s) {
  ctx.strokeStyle = "#3a5c4a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.38);
  ctx.lineTo(cx, cy - s * 0.05);
  ctx.stroke();
  const glow = ctx.createRadialGradient(cx, cy - s * 0.12, 1, cx, cy - s * 0.12, s * 0.36);
  glow.addColorStop(0, "rgba(207,232,224,0.9)");
  glow.addColorStop(1, "rgba(207,232,224,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.12, s * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#cfe8e0";
  ctx.beginPath();
  ctx.ellipse(cx, cy - s * 0.12, s * 0.14, s * 0.28, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#eaf6f2";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawBedIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#6b4a2f";
  ctx.fillRect(cx - s * 0.42, cy - s * 0.42, s * 0.84, s * 0.84);
  ctx.fillStyle = "#8e3f3f";
  ctx.fillRect(cx - s * 0.36, cy - s * 0.36, s * 0.72, s * 0.72);
  ctx.fillStyle = "#e8dfc9";
  ctx.fillRect(cx - s * 0.3, cy - s * 0.3, s * 0.6, s * 0.2);
  ctx.strokeStyle = "#5c3520";
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - s * 0.3, cy - s * 0.3, s * 0.6, s * 0.2);
  ctx.fillStyle = "#a8524f";
  ctx.fillRect(cx - s * 0.3, cy + s * 0.02, s * 0.6, s * 0.3);
}

function drawTableIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#8a6a45";
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#5c4326";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#7a5636";
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.26, 0, Math.PI * 2);
  ctx.fill();
}

function drawChairIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#6b4a2f";
  ctx.fillRect(cx - s * 0.28, cy - s * 0.12, s * 0.56, s * 0.4);
  ctx.strokeStyle = "#3a2a1a";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - s * 0.28, cy - s * 0.12, s * 0.56, s * 0.4);
  ctx.fillStyle = "#8a6a45";
  ctx.fillRect(cx - s * 0.28, cy - s * 0.36, s * 0.56, s * 0.14);
}

function drawBookshelfIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#5c4326";
  ctx.fillRect(cx - s * 0.36, cy - s * 0.42, s * 0.72, s * 0.84);
  ctx.strokeStyle = "#3a2a1a";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - s * 0.36, cy - s * 0.42, s * 0.72, s * 0.84);
  const colors = ["#8e3f3f", "#4f8dae", "#59c46b", "#c9a03a", "#8e6fce"];
  for (let row = 0; row < 2; row++) {
    let x = cx - s * 0.3;
    for (let i = 0; i < 5; i++) {
      const w = s * 0.1;
      ctx.fillStyle = colors[(i + row * 2) % colors.length];
      ctx.fillRect(x, cy - s * 0.32 + row * s * 0.4, w, s * 0.3);
      x += w + 1;
    }
  }
}

function drawChestIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#7a5636";
  ctx.fillRect(cx - s * 0.38, cy - s * 0.08, s * 0.76, s * 0.4);
  ctx.strokeStyle = "#3a2a1a";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - s * 0.38, cy - s * 0.08, s * 0.76, s * 0.4);
  ctx.fillStyle = "#5c4326";
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.38, cy - s * 0.08);
  ctx.quadraticCurveTo(cx, cy - s * 0.34, cx + s * 0.38, cy - s * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#e8c97a";
  ctx.fillRect(cx - s * 0.05, cy + s * 0.04, s * 0.1, s * 0.14);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(cx - s * 0.38, cy - s * 0.08, s * 0.76, 2);
}

function drawCabinetIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#6b4a2f";
  ctx.fillRect(cx - s * 0.36, cy - s * 0.42, s * 0.72, s * 0.84);
  ctx.strokeStyle = "#3a2a1a";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - s * 0.36, cy - s * 0.42, s * 0.72, s * 0.84);
  ctx.strokeStyle = "#3a2a1a";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.42);
  ctx.lineTo(cx, cy + s * 0.42);
  ctx.stroke();
  ctx.fillStyle = "#e8c97a";
  ctx.beginPath();
  ctx.arc(cx - s * 0.08, cy, s * 0.03, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + s * 0.08, cy, s * 0.03, 0, Math.PI * 2);
  ctx.fill();
}

function drawWeaponRackIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#5c4326";
  ctx.fillRect(cx - s * 0.36, cy + s * 0.24, s * 0.72, s * 0.1);
  ctx.save();
  ctx.translate(cx - s * 0.12, cy);
  ctx.rotate(-Math.PI / 10);
  drawSwordIcon(ctx, 0, 0, s * 0.85);
  ctx.restore();
  ctx.save();
  ctx.translate(cx + s * 0.16, cy);
  ctx.rotate(Math.PI / 8);
  drawAxeIcon(ctx, 0, 0, s * 0.75);
  ctx.restore();
}

function drawFireplaceIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#5f5f58";
  ctx.fillRect(cx - s * 0.4, cy - s * 0.4, s * 0.8, s * 0.8);
  ctx.strokeStyle = "#3a3a34";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - s * 0.4, cy - s * 0.4, s * 0.8, s * 0.8);
  ctx.fillStyle = "#1a1a16";
  ctx.fillRect(cx - s * 0.26, cy - s * 0.2, s * 0.52, s * 0.5);
  const flicker = 0.85 + Math.sin(performance.now() / 150) * 0.15;
  ctx.fillStyle = `rgba(246,169,74,${flicker})`;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.1);
  ctx.quadraticCurveTo(cx + s * 0.14, cy + s * 0.06, cx, cy + s * 0.26);
  ctx.quadraticCurveTo(cx - s * 0.14, cy + s * 0.06, cx, cy - s * 0.1);
  ctx.fill();
  ctx.fillStyle = "#f6d97a";
  ctx.beginPath();
  ctx.arc(cx, cy + s * 0.1, s * 0.06, 0, Math.PI * 2);
  ctx.fill();
}

function drawTrapIcon(ctx, cx, cy, s) {
  ctx.strokeStyle = "#8a8a80";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, s * 0.36, s * 0.24, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#5c5c54";
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const jx = cx + Math.cos(angle) * s * 0.36;
    const jy = cy + Math.sin(angle) * s * 0.24;
    ctx.save();
    ctx.translate(jx, jy);
    ctx.rotate(angle);
    ctx.fillRect(-s * 0.02, -s * 0.09, s * 0.04, s * 0.18);
    ctx.restore();
  }
  ctx.strokeStyle = "#3a2a1a";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.2, cy - s * 0.14);
  ctx.lineTo(cx + s * 0.2, cy + s * 0.14);
  ctx.stroke();
}

function drawRabbitMeatIcon(ctx, cx, cy, s) {
  ctx.fillStyle = "#c9534f";
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.3, cy + s * 0.1);
  ctx.quadraticCurveTo(cx - s * 0.32, cy - s * 0.28, cx, cy - s * 0.3);
  ctx.quadraticCurveTo(cx + s * 0.32, cy - s * 0.24, cx + s * 0.22, cy + s * 0.2);
  ctx.quadraticCurveTo(cx + s * 0.1, cy + s * 0.36, cx - s * 0.12, cy + s * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#7a2a28";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#e8dfc9";
  ctx.beginPath();
  ctx.ellipse(cx + s * 0.16, cy + s * 0.22, s * 0.1, s * 0.06, -0.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawFishingRodIcon(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 5);
  ctx.strokeStyle = "#8a6a45";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-s * 0.4, s * 0.42);
  ctx.lineTo(s * 0.42, -s * 0.42);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = "rgba(230,230,225,0.8)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  const tipX = cx + Math.cos(-Math.PI / 5) * s * 0.42;
  const tipY = cy + Math.sin(-Math.PI / 5) * s * 0.42;
  ctx.moveTo(tipX, tipY);
  ctx.quadraticCurveTo(tipX - s * 0.1, tipY + s * 0.5, cx - s * 0.05, cy + s * 0.4);
  ctx.stroke();
  ctx.fillStyle = "#e8c97a";
  ctx.beginPath();
  ctx.arc(cx - s * 0.05, cy + s * 0.4, s * 0.05, 0, Math.PI * 2);
  ctx.fill();
}

function drawFishIcon(ctx, cx, cy, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(cx - s * 0.05, cy, s * 0.34, s * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.26, cy);
  ctx.lineTo(cx + s * 0.42, cy - s * 0.16);
  ctx.lineTo(cx + s * 0.42, cy + s * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#1a1a16";
  ctx.beginPath();
  ctx.arc(cx - s * 0.28, cy - s * 0.04, s * 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.15, cy - s * 0.12);
  ctx.lineTo(cx + s * 0.15, cy - s * 0.06);
  ctx.stroke();
}

function drawBerryIcon(ctx, cx, cy, s) {
  ctx.strokeStyle = "#3a5c2a";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.4);
  ctx.lineTo(cx, cy - s * 0.18);
  ctx.stroke();
  ctx.fillStyle = "#4d9a4d";
  ctx.beginPath();
  ctx.ellipse(cx - s * 0.14, cy - s * 0.28, s * 0.12, s * 0.07, -0.4, 0, Math.PI * 2);
  ctx.fill();
  const berryColors = ["#8e3f6e", "#a8524f", "#7a2a6a"];
  const spots = [[-0.14, 0.02], [0.12, -0.04], [0, 0.24], [-0.05, 0.26]];
  spots.forEach(([dx, dy], i) => {
    ctx.fillStyle = berryColors[i % berryColors.length];
    ctx.beginPath();
    ctx.arc(cx + s * dx, cy + s * dy, s * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.arc(cx + s * dx - s * 0.04, cy + s * dy - s * 0.04, s * 0.04, 0, Math.PI * 2);
    ctx.fill();
  });
}

// itemId -> fn(ctx, cx, cy, size), for items whose module draws its own icon.
const ITEM_ICONS = {};

// Shown in the bag as they look in the world.
const SPRITE_ICONS = new Set([
  "chair", "bench", "table", "bed", "cabinet", "bookshelf", "weapon_rack", "lantern_post", "woven_rug", "potted_plant", "wood_fence",
  "wooden_bucket", "rain_barrel",
]);

function drawItemIcon(ctx, itemId, cx, cy, s) {
  if (ITEM_ICONS[itemId]) {
    ITEM_ICONS[itemId](ctx, cx, cy, s);
    return;
  }
  if (equipSlotOf(itemId)) {
    drawGearIcon(ctx, itemId, cx, cy, s);
    return;
  }
  if (SPRITE_ICONS.has(itemId)) {
    const frame = objectFrame({ type: itemId, x: -9, y: -9 });
    const k = s / Math.max(frame.w, frame.h), w = frame.w * k, h = frame.h * k;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(frame.cv, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
    return;
  }
  ctx.save();
  switch (itemId) {
    case "slime_gel":
      drawDropletIcon(ctx, cx, cy, s, "#59c46b");
      break;
    case "wolf_fang":
      drawFangIcon(ctx, cx, cy, s);
      break;
    case "old_locket":
      drawLocketIcon(ctx, cx, cy, s);
      break;
    case "stick":
      drawStickIcon(ctx, cx, cy, s);
      break;
    case "flint":
      drawFlintIcon(ctx, cx, cy, s);
      break;
    case "campfire":
      drawCampfireIcon(ctx, cx, cy, s);
      break;
    case "log":
      drawLogIcon(ctx, cx, cy, s);
      break;
    case "stone":
      drawStoneIcon(ctx, cx, cy, s);
      break;
    case "sand":
      drawSandIcon(ctx, cx, cy, s);
      break;
    case "iron_ore":
      drawOreIcon(ctx, cx, cy, s, "#cfd8cf");
      break;
    case "copper_ore":
      drawOreIcon(ctx, cx, cy, s, "#e0895a");
      break;
    case "axe":
      drawAxeIcon(ctx, cx, cy, s);
      break;
    case "pickaxe":
      drawPickaxeIcon(ctx, cx, cy, s);
      break;
    case "bridge":
      drawBridgeIcon(ctx, cx, cy, s);
      break;
    case "furnace":
      drawFurnaceIcon(ctx, cx, cy, s);
      break;
    case "iron_ingot":
      drawIngotIcon(ctx, cx, cy, s, "#c7cdd4");
      break;
    case "copper_ingot":
      drawIngotIcon(ctx, cx, cy, s, "#c97a4a");
      break;
    case "crafting_table":
      drawCraftingTableIcon(ctx, cx, cy, s);
      break;
    case "gold":
      drawGoldIcon(ctx, cx, cy, s);
      break;
    case "healing_herb":
      drawHerbIcon(ctx, cx, cy, s);
      break;
    case "moonleaf":
      drawMoonleafIcon(ctx, cx, cy, s);
      break;
    case "bed":
      drawBedIcon(ctx, cx, cy, s);
      break;
    case "table":
      drawTableIcon(ctx, cx, cy, s);
      break;
    case "chair":
      drawChairIcon(ctx, cx, cy, s);
      break;
    case "bookshelf":
      drawBookshelfIcon(ctx, cx, cy, s);
      break;
    case "chest":
      drawChestIcon(ctx, cx, cy, s);
      break;
    case "cabinet":
      drawCabinetIcon(ctx, cx, cy, s);
      break;
    case "weapon_rack":
      drawWeaponRackIcon(ctx, cx, cy, s);
      break;
    case "fireplace":
      drawFireplaceIcon(ctx, cx, cy, s);
      break;
    case "basic_trap":
      drawTrapIcon(ctx, cx, cy, s);
      break;
    case "rabbit_meat":
      drawRabbitMeatIcon(ctx, cx, cy, s);
      break;
    case "fishing_rod":
      drawFishingRodIcon(ctx, cx, cy, s);
      break;
    case "fish_small":
      drawFishIcon(ctx, cx, cy, s * 0.6, "#7aa9c9");
      break;
    case "fish_medium":
      drawFishIcon(ctx, cx, cy, s * 0.8, "#5c8fae");
      break;
    case "fish_large":
      drawFishIcon(ctx, cx, cy, s, "#4a7a9a");
      break;
    case "fish_extra_large":
      drawFishIcon(ctx, cx, cy, s * 1.15, "#3a6a8a");
      break;
    case "fish_golden":
      drawFishIcon(ctx, cx, cy, s * 0.9, "#e8c97a");
      break;
    case "berry":
      drawBerryIcon(ctx, cx, cy, s);
      break;
    case "empty_flask":
      drawFlaskIcon(ctx, cx, cy, s, "rgba(255,255,255,0.1)");
      break;
    case "dirty_water":
      drawFlaskIcon(ctx, cx, cy, s, "#6b5a3a");
      break;
    case "purified_water":
      drawFlaskIcon(ctx, cx, cy, s, "#bfe0f0");
      break;
    default:
      drawGenericIcon(ctx, cx, cy, s);
      break;
  }
  ctx.restore();
}
