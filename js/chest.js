// ---------------------------------------------------------------------------
// Chest storage: a placed chest holds its own item list. The Chest screen
// shows the player's inventory and the chest's contents side by side - click
// a stack to select it and again to move it across, drag it over to the other
// side, or right-click for a half/all/custom-amount prompt.
// ---------------------------------------------------------------------------

const CHEST_SIDES = {
  inv: { key: "chestInvSlots", x: 90, y: 116, cols: 5, rows: 6, size: 52, gap: 6 },
  box: { key: "chestBoxSlots", x: 415, y: 116, cols: 5, rows: 6, size: 52, gap: 6 },
};

const STORAGE_OBJECTS = new Set(["chest", "cabinet"]);

function getChestObject(state) {
  if (!state.chestTarget) return null;
  return state.placedObjects.find(
    (o) => o.x === state.chestTarget.x && o.y === state.chestTarget.y && o.contents
  ) || null;
}

function removeZeroEntries(arr) {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i].qty <= 0) arr.splice(i, 1);
  }
}

// Moves up to `qty` of itemId from fromArr to toArr (merging into an
// existing stack there, if any). Returns the amount actually moved.
function transferStack(fromArr, toArr, itemId, qty) {
  const fromEntry = fromArr.find((e) => e.item === itemId);
  if (!fromEntry) return 0;
  const moveQty = Math.min(qty, fromEntry.qty);
  if (moveQty <= 0) return 0;
  fromEntry.qty -= moveQty;
  const toEntry = toArr.find((e) => e.item === itemId);
  if (toEntry) toEntry.qty += moveQty;
  else toArr.push({ item: itemId, qty: moveQty });
  removeZeroEntries(fromArr);
  if (fromArr === state.player.inventory && !hasItem(state, itemId)) onItemDepleted(state, itemId);
  return moveQty;
}

function chestSideArray(state, side) {
  const chestObj = getChestObject(state);
  if (side === "inv") return state.player.inventory;
  return chestObj ? chestObj.contents : null;
}

function closeChest(state) {
  state.mode = "OVERWORLD";
  state.chestTarget = null;
  state.chestSelected = null;
  state.chestPrompt = null;
}

function otherSide(side) {
  return side === "inv" ? "box" : "inv";
}

function findSlotAt(state, x, y) {
  for (const side of ["inv", "box"]) {
    const hit = gridSlotAt(state, CHEST_SIDES[side], { x, y });
    if (hit) return { side, idx: hit.idx, item: hit.item, qty: hit.qty };
  }
  return null;
}

// Which half of the panel a point is over - the whole half takes a drop, so
// an empty chest has somewhere to drop things.
function chestSideAt(x, y) {
  if (!pointInRect(x, y, ITEM_PANEL)) return null;
  return x < canvas.width / 2 ? "inv" : "box";
}

function moveChestStack(state, side, itemId, qty = Infinity) {
  const from = chestSideArray(state, side), to = chestSideArray(state, otherSide(side));
  if (from && to && transferStack(from, to, itemId, qty) > 0) playSound("menu_select");
}

function openAmountPrompt(state, slot) {
  state.chestPrompt = {
    side: slot.side,
    itemId: slot.item,
    maxQty: slot.qty,
    customInput: "",
  };
}

function applyPromptTransfer(state, qty) {
  const p = state.chestPrompt;
  if (!p) return;
  const chestObj = getChestObject(state);
  if (!chestObj) return;
  const fromArr = p.side === "inv" ? state.player.inventory : chestObj.contents;
  const toArr = p.side === "inv" ? chestObj.contents : state.player.inventory;
  transferStack(fromArr, toArr, p.itemId, Math.max(0, Math.floor(qty)));
  state.chestPrompt = null;
}

function updateChestPrompt(state) {
  const p = state.chestPrompt;
  if (Input.cancelPressed()) {
    state.chestPrompt = null;
    return;
  }
  if (Input.wasPressed("Backspace")) {
    p.customInput = p.customInput.slice(0, -1);
  }
  for (let d = 0; d <= 9; d++) {
    if (Input.wasPressed(`Digit${d}`) || Input.wasPressed(`Numpad${d}`)) {
      if (p.customInput.length < 5) p.customInput += String(d);
    }
  }
  if (Input.confirmPressed() && p.customInput) {
    applyPromptTransfer(state, parseInt(p.customInput, 10));
    return;
  }
  if (Input.clickPos) {
    const half = (state.uiHitboxes.chestPromptButtons || []).find(
      (b) => b.action === "half" && pointInRect(Input.clickPos.x, Input.clickPos.y, b)
    );
    const all = (state.uiHitboxes.chestPromptButtons || []).find(
      (b) => b.action === "all" && pointInRect(Input.clickPos.x, Input.clickPos.y, b)
    );
    const cancel = (state.uiHitboxes.chestPromptButtons || []).find(
      (b) => b.action === "cancel" && pointInRect(Input.clickPos.x, Input.clickPos.y, b)
    );
    if (half) applyPromptTransfer(state, Math.ceil(p.maxQty / 2));
    else if (all) applyPromptTransfer(state, p.maxQty);
    else if (cancel) state.chestPrompt = null;
    Input.clickPos = null;
  }
}

function updateChest(state) {
  const chestObj = getChestObject(state);
  if (!chestObj) {
    closeChest(state);
    return;
  }
  if (state.chestPrompt) {
    updateChestPrompt(state);
    return;
  }
  if (Input.cancelPressed() || Input.menuPressed()) {
    closeChest(state);
    return;
  }

  if (Input.rightClickPos) {
    const slot = findSlotAt(state, Input.rightClickPos.x, Input.rightClickPos.y);
    if (slot && slot.qty > 1) openAmountPrompt(state, slot);
    else if (slot) moveChestStack(state, slot.side, slot.item);
    Input.rightClickPos = null;
    return;
  }

  const down = Input.mouseDownPos, up = Input.mouseUpPos;
  if (down && up) {
    const slot = findSlotAt(state, down.x, down.y);
    if (slot && chestSideAt(up.x, up.y) === otherSide(slot.side)) moveChestStack(state, slot.side, slot.item);
    // The browser also reports the end of a drag as a click where it landed.
    if (Math.hypot(up.x - down.x, up.y - down.y) > ITEM_DRAG_PX) Input.clickPos = null;
    Input.mouseDownPos = null;
  }

  const button = clickedItemButton(state);
  if (button === "storeMaterials") {
    for (const e of [...state.player.inventory]) {
      if (ITEMS[e.item] && ITEMS[e.item].category === "ingredients") moveChestStack(state, "inv", e.item);
    }
  } else if (button === "takeAll") {
    for (const e of [...chestObj.contents]) moveChestStack(state, "box", e.item);
  }

  if (!state.chestSelected) state.chestSelected = { side: "inv", idx: 0 };
  const sel = state.chestSelected;
  const clicked = Input.clickPos && findSlotAt(state, Input.clickPos.x, Input.clickPos.y);
  if (clicked && clicked.side !== sel.side) Object.assign(sel, { side: clicked.side, idx: clicked.idx });
  if (Input.wasPressed("KeyQ")) Object.assign(sel, { side: otherSide(sel.side), idx: 0 });

  const hover = chestSideAt(Input.mousePos.x, Input.mousePos.y) || sel.side;
  scrollGridByWheel(state, CHEST_SIDES[hover], chestSideArray(state, hover).length);
  const entries = chestSideArray(state, sel.side);
  const { cursor, act } = updateItemGrid(state, CHEST_SIDES[sel.side], entries, sel.idx, { wheel: false });
  sel.idx = cursor;
  if (act >= 0) moveChestStack(state, sel.side, entries[act].item);
}

function renderChestGrid(ctx, state, side, title) {
  const layout = CHEST_SIDES[side];
  const entries = chestSideArray(state, side);
  const sel = state.chestSelected;
  ctx.fillStyle = sel && sel.side === side ? "#e8c97a" : "#9aa89a";
  drawItemLabel(ctx, `${title} (${entries.length})`, layout.x, layout.y - 10, gridSize(layout).w, 14, true);
  renderItemGrid(ctx, state, layout, entries, sel && sel.side === side ? sel.idx : -1, {
    emptyText: side === "inv" ? "Your bag is empty" : "Empty - drop things here",
  });
}

function renderChestPrompt(ctx, state, canvasW, canvasH) {
  const p = state.chestPrompt;
  const w = 260, h = 150;
  const x = (canvasW - w) / 2, y = (canvasH - h) / 2;
  ctx.fillStyle = "rgba(6,10,8,0.96)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#e8c97a";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  drawPixelFrameCorners(ctx, x, y, w, h, 10, "#e8c97a");

  const verb = p.side === "inv" ? "Store" : "Take";
  ctx.fillStyle = "#e8c97a";
  ctx.textAlign = "center";
  drawItemLabel(ctx, `${verb} ${ITEMS[p.itemId].name} (max ${p.maxQty})`, x + w / 2, y + 26, w - 30, 14, true);
  ctx.textAlign = "left";

  state.uiHitboxes.chestPromptButtons = [];
  const btnY = y + 42, btnH = 28, btnGap = 8;
  const btnW = (w - 24 - btnGap) / 2;
  [["half", "Half"], ["all", "All"]].forEach(([action, label], i) => {
    const bx = x + 12 + i * (btnW + btnGap);
    ctx.fillStyle = "rgba(232,201,122,0.15)";
    ctx.fillRect(bx, btnY, btnW, btnH);
    ctx.strokeStyle = "#e8c97a";
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, btnY, btnW, btnH);
    ctx.fillStyle = "#f2f2ec";
    ctx.font = "13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, bx + btnW / 2, btnY + btnH / 2 + 4);
    state.uiHitboxes.chestPromptButtons.push({ action, x: bx, y: btnY, w: btnW, h: btnH });
  });
  ctx.textAlign = "left";

  const fieldY = btnY + btnH + 14;
  ctx.fillStyle = "#cfd8cf";
  drawItemLabel(ctx, "Custom amount (type, Enter to confirm):", x + 12, fieldY, w - 24, 12);
  ctx.fillStyle = "rgba(20,28,20,0.8)";
  ctx.fillRect(x + 12, fieldY + 6, w - 24, 24);
  ctx.strokeStyle = "#e8c97a";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 12, fieldY + 6, w - 24, 24);
  ctx.fillStyle = "#f2f2ec";
  ctx.font = "bold 13px 'Segoe UI', sans-serif";
  ctx.fillText(p.customInput || "0", x + 18, fieldY + 23);

  const cancelY = fieldY + 40;
  ctx.fillStyle = "rgba(200,80,80,0.18)";
  ctx.fillRect(x + 12, cancelY, w - 24, 20);
  ctx.strokeStyle = "#c94f4f";
  ctx.strokeRect(x + 12, cancelY, w - 24, 20);
  ctx.fillStyle = "#e88a5a";
  ctx.font = "11px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Cancel (Esc)", x + w / 2, cancelY + 14);
  ctx.textAlign = "left";
  state.uiHitboxes.chestPromptButtons.push({ action: "cancel", x: x + 12, y: cancelY, w: w - 24, h: 20 });
}

function renderChest(ctx, state, canvasW, canvasH) {
  beginItemScreen(state);
  drawItemPanel(ctx, state, "Chest");
  const chestObj = getChestObject(state);
  if (!chestObj) {
    ctx.fillStyle = "#e88a5a";
    drawItemLabel(ctx, "This chest is no longer here.", 90, 110, 600, 13);
    return;
  }
  renderChestGrid(ctx, state, "inv", "Your bag");
  renderChestGrid(ctx, state, "box", "In the chest");

  const { inv, box } = CHEST_SIDES;
  const btnY = inv.y + gridSize(inv).h + 10;
  const hasMaterials = state.player.inventory.some((e) => ITEMS[e.item] && ITEMS[e.item].category === "ingredients");
  itemButton(ctx, state, "storeMaterials", "Store all materials", inv.x, btnY, 160, 24, { disabled: !hasMaterials });
  itemButton(ctx, state, "takeAll", "Take everything", box.x, btnY, 160, 24, { disabled: !chestObj.contents.length });
  drawItemHint(ctx, "Click twice, or drag across, to move a stack   Right-click for part of one   Esc leave");

  const from = Input.mouseIsDown && Input.mouseDownPos;
  const held = from && !state.chestPrompt && findSlotAt(state, from.x, from.y);
  if (held && Math.hypot(Input.mousePos.x - from.x, Input.mousePos.y - from.y) > ITEM_DRAG_PX) {
    const target = chestSideAt(Input.mousePos.x, Input.mousePos.y);
    if (target === otherSide(held.side)) {
      const { x, y } = CHEST_SIDES[target];
      const size = gridSize(CHEST_SIDES[target]);
      ctx.strokeStyle = "#f6d97a";
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 5, y - 5, size.w + 10, size.h + 10);
    }
    drawItemSlot(ctx, Input.mousePos.x - 24, Input.mousePos.y - 24, 48, { item: held.item, qty: held.qty }, false, { noTip: true });
  } else {
    drawItemTooltip(ctx, state);
  }
  if (state.chestPrompt) renderChestPrompt(ctx, state, canvasW, canvasH);
}

registerMode("CHEST", { update: updateChest, render: renderChest });
