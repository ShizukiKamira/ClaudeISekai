// ---------------------------------------------------------------------------
// Pickups: whatever just went into the bag, shown as pictures over the hotbar
// ("2x" and the icon). Hovering one names it, and a click opens the inventory
// at that item. Also the pop-up that explains why an item can't be parted with.
// ---------------------------------------------------------------------------

const PICKUP_MS = 5200, PICKUP_FADE_MS = 350, PICKUP_MAX = 8;
const PICKUP_H = 40, PICKUP_ICON = 28;

ATTACK_HOLD_BLOCKERS.push("pickups");

// entries: [{ item, qty }]. More of something still on show adds to its count.
function showPickups(state, entries) {
  const list = (state.pickups || []).filter((e) => hudNow() - e.at < PICKUP_MS);
  for (const { item, qty } of entries) {
    if (!ITEMS[item] || !(qty > 0)) continue;
    const same = list.find((e) => e.item === item);
    if (same) Object.assign(same, { qty: same.qty + qty, at: hudNow(), bumpedAt: hudNow() });
    else list.push({ item, qty, at: hudNow(), bumpedAt: hudNow() });
  }
  state.pickups = list.slice(-PICKUP_MAX);
}

function gainItems(state, entries) {
  for (const { item, qty } of entries) addItem(state, item, qty);
  showPickups(state, entries);
}

registerHudWidget((ctx, state) => {
  state.uiHitboxes.pickups = [];
  if (Dialogue.active || state.placingItem) return;
  const now = hudNow();
  const { x: mx, y: my } = Input.mousePos;
  const list = state.pickups = (state.pickups || []).filter((e) => ITEMS[e.item] && now - e.at < PICKUP_MS);
  if (!list.length) return;

  ctx.save();
  const pad = 9, gap = 5;
  setFont(ctx, 15, true);
  const widths = list.map((e) => Math.ceil(ctx.measureText(`${e.qty}x`).width) + PICKUP_ICON + 4 + pad * 2);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (list.length - 1);
  let x = Math.round((canvas.width - total) / 2);
  const y = canvas.height - 156;
  let named = null;
  list.forEach((e, i) => {
    const box = { x, y, w: widths[i], h: PICKUP_H, item: e.item };
    const over = pointInRect(mx, my, box);
    if (over) {
      e.at = now - PICKUP_FADE_MS; // stays put while it is being looked at
      named = box;
    }
    const age = now - e.at, bump = Math.max(0, 1 - (now - e.bumpedAt) / 220);
    ctx.globalAlpha = Math.max(0, Math.min(1, (PICKUP_MS - age) / PICKUP_FADE_MS, over ? 1 : (now - e.bumpedAt) / 90 + 0.2));
    const rarity = rarityOf(e.item);
    const top = y - Math.round(bump * 7);
    ctx.fillStyle = over ? "rgba(34,42,32,0.96)" : "rgba(10,14,12,0.86)";
    ctx.fillRect(x, top, box.w, PICKUP_H);
    ctx.strokeStyle = over ? "#f6d97a" : rarity.rank > 0 ? rarity.color : "rgba(232,201,122,0.55)";
    ctx.lineWidth = over || rarity.rank > 1 ? 2 : 1;
    ctx.strokeRect(x + 0.5, top + 0.5, box.w - 1, PICKUP_H - 1);
    setFont(ctx, 15, true);
    ctx.textAlign = "left";
    drawHudText(ctx, `${e.qty}x`, x + pad, top + 26, "#f2f2ec");
    drawItemIcon(ctx, e.item, x + box.w - pad - PICKUP_ICON / 2, top + PICKUP_H / 2, PICKUP_ICON);
    state.uiHitboxes.pickups.push(box);
    x += box.w + gap;
  });
  ctx.restore();
  if (named) {
    const lines = [{ text: ITEMS[named.item].name, color: rarityOf(named.item).color, px: 14, bold: true, wrap: true }];
    if (named.item !== "gold") lines.push({ text: "Click to find it in your bag", color: "#9aa89a", px: 11 });
    drawTooltipAt(ctx, { ...named, x: named.x + named.w / 2 - 8, w: 0, y: named.y - 48 }, lines);
  }
});

registerUpdater((state) => {
  if (!Input.clickPos || state.placingItem || state.fishing.active || state.storePrompt || state.contextMenu) return;
  const hit = uiHitAt(state.uiHitboxes.pickups || [], Input.clickPos);
  if (!hit) return;
  Input.clickPos = null;
  showInInventory(state, hit.item);
});

const INVENTORY_SPOT_MS = 2600;

// Opens the bag with one item picked out.
function showInInventory(state, itemId) {
  openMenuTab(state, "inventory");
  playSound("menu_select");
  state.menuFilterIndex = 0;
  resetGrid(state, inventoryLayout());
  const at = getFilteredInventory(state, "all").findIndex((e) => e.item === itemId);
  if (at < 0) return;
  state.menuCursor = at;
  state.itemCard = "item";
  state.inventorySpot = { item: itemId, until: performance.now() + INVENTORY_SPOT_MS };
}

// --- "you can't part with that" --------------------------------------------

// Shows why `itemId` can't be sold, salvaged or thrown away, with the way
// around it as a button. Returns false when nothing stands in the way.
function refuseToPart(state, itemId, verb) {
  const p = state.player, { name } = ITEMS[itemId];
  const entry = p.inventory.find((e) => e.item === itemId);
  const doIt = verb === "throw away" ? "throw it away" : `${verb} it`;
  let notice = null;
  if (isQuestItem(itemId)) {
    notice = { title: "Quest item", lines: [`${name} belongs to a quest, and there isn't another one. You can't ${doIt}.`], options: [{ label: "Keep it" }] };
  } else if (isLocked(p, itemId)) {
    notice = {
      title: "Item locked", lines: [`${name} is locked, so you can't ${doIt}. Unlock it first if you mean to.`],
      options: [{ label: "Unlock it", onSelect: () => toggleLock(state, itemId) }, { label: "Leave it locked" }],
    };
  } else if (isEquipped(p, itemId) && entry && entry.qty < 2) {
    notice = {
      title: "Item equipped", lines: [`${name} is equipped, so you can't ${doIt}. Take it off first if you mean to.`],
      options: [{ label: "Take it off", onSelect: () => unequipSlot(state, equipSlotOf(itemId)) }, { label: "Keep wearing it" }],
    };
  }
  if (!notice) return false;
  playSound("error");
  state.notice = { ...notice, cursor: notice.options.length - 1 };
  return true;
}

// True while the pop-up has the player's attention.
function updateNotice(state) {
  const { notice } = state;
  if (!notice) return false;
  const chosen = updateUiPrompt(state, notice);
  Input.clickPos = null;
  if (chosen >= 0) {
    state.notice = null;
    if (notice.options[chosen].onSelect) notice.options[chosen].onSelect();
  }
  return true;
}

function renderNotice(ctx, state) {
  if (state.notice) renderUiPrompt(ctx, state, state.notice);
}
