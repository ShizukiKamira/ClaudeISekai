// ---------------------------------------------------------------------------
// Shops: buy from a merchant's stock and sell to them. The smith also
// upgrades and salvages equipment - the rules for both are in gear.js.
// ---------------------------------------------------------------------------

const SHOP_MODES = [
  { id: "buy", label: "Buy", hint: "Click twice to buy   Right-click for more" },
  { id: "sell", label: "Sell", hint: "Click twice to sell one   Right-click for more" },
  { id: "upgrade", label: "Upgrade", smith: true, hint: "Pick something to improve, then press Upgrade" },
  { id: "salvage", label: "Salvage", smith: true, hint: "Pick something to break down, then press Salvage" },
];

function shopLayout(x = 90, y = 96) {
  return { key: "shopSlots", x, y: y + 32, cols: 6, rows: 5, size: 50, gap: 7 };
}

function openShop(state, stockId, title) {
  state.mode = "SHOP";
  state.shop = { mode: "buy", filterIndex: 0, cursor: 0, stockId, title };
  state.gridArmed = null;
  playSound("open");
}

function closeShop(state) {
  state.mode = "OVERWORLD";
  closeContextMenu(state);
}

function shopModes(state) {
  return SHOP_MODES.filter((m) => !m.smith || state.shop.stockId === "smith");
}

// Returns null so a failed action can `return shopFlash(...)`.
function shopFlash(state, text, bad = false) {
  state.shopFlashMessage = text;
  state.shopFlashBad = bad;
  state.shopFlashUntil = performance.now() + 1800;
  if (bad) playSound("error");
  return null;
}

function shopStockIds(state) {
  const { stockId } = state.shop;
  const stock = (SHOP_STOCKS[stockId] || []).filter((id) => ITEMS[id]);
  return stockId === "smith" ? [...smithRotation(state), ...stock] : stock;
}

// { item, qty, price, blocked? } for the current mode and filter tab. blocked
// entries are shown dimmed.
function getShopListing(state) {
  const { mode, filterIndex } = state.shop;
  const p = state.player;
  const shown = (id) => ITEMS[id] && inCategory(id, ITEM_CATEGORIES[filterIndex].id);
  if (mode === "buy") {
    return shopStockIds(state).filter(shown).map((id) => ({ item: id, qty: 1, price: buyPrice(id), blocked: p.gold < buyPrice(id) }));
  }
  const bag = p.inventory.filter((e) => shown(e.item));
  if (mode === "sell") {
    return bag
      .filter((e) => ITEMS[e.item].type !== "currency")
      .map((e) => ({ item: e.item, qty: e.qty, price: canSell(e.item) ? sellPrice(e.item) : 0, blocked: !canSell(e.item) || spareQty(p, e) <= 0 }));
  }
  const gear = bag.filter((e) => equipSlotOf(e.item)).map((e) => ({
    item: e.item,
    qty: e.qty,
    blocked: mode === "upgrade" ? !canUpgrade(e.item) : spareQty(p, e) <= 0,
  }));
  return gear.sort((a, b) => isEquipped(p, b.item) - isEquipped(p, a.item));
}

function setShopMode(state, mode) {
  state.shop.mode = mode;
  state.shop.cursor = 0;
  resetGrid(state, shopLayout());
}

function updateShop(state) {
  if (updateNotice(state)) return;
  if (state.contextMenu) {
    updateContextMenu(state);
    return;
  }
  if (Input.cancelPressed() || Input.menuPressed()) {
    closeShop(state);
    return;
  }
  const layout = shopLayout();
  const modes = shopModes(state);
  if (Input.wasPressed("KeyQ")) {
    const i = modes.findIndex((m) => m.id === state.shop.mode);
    setShopMode(state, modes[(i + 1) % modes.length].id);
  }
  if (Input.clickPos) {
    const hit = (state.uiHitboxes.shopModeToggle || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (hit) {
      setShopMode(state, hit.mode);
      Input.clickPos = null;
    }
  }
  const tab = pickFilterTab(state, "shopCategoryTabs", state.shop.filterIndex, ITEM_CATEGORIES.length);
  if (tab !== null) {
    state.shop.filterIndex = tab;
    state.shop.cursor = 0;
    resetGrid(state, layout);
  }

  let listing = getShopListing(state);
  if (Input.rightClickPos) {
    const hit = gridSlotAt(state, layout, Input.rightClickPos);
    if (hit && listing[hit.idx]) {
      state.shop.cursor = hit.idx;
      openShopContextMenu(state, listing[hit.idx], Input.rightClickPos.x, Input.rightClickPos.y);
    }
    Input.rightClickPos = null;
    return;
  }

  const button = clickedItemButton(state);
  if (button && button.startsWith("bulk:")) {
    bulkGearAction(state, button.slice(5));
    listing = getShopListing(state);
  }

  const { cursor, act: picked } = updateItemGrid(state, layout, listing, state.shop.cursor);
  state.shop.cursor = cursor;
  const selected = listing[cursor];
  // The smith's work can't be undone, so there a click only ever selects.
  const smithing = state.shop.mode === "upgrade" || state.shop.mode === "salvage";
  const act = smithing ? Input.confirmPressed() : picked >= 0;
  if (selected && (act || button === "act")) actOnShopItem(state, selected);
}

function actOnShopItem(state, entry) {
  if (state.shop.mode === "upgrade") {
    if (!canUpgrade(entry.item)) shopFlash(state, `${ITEMS[entry.item].name} can't be improved any further.`, true);
    else upgradeItem(state, entry.item);
  } else if (state.shop.mode === "salvage") {
    salvageFromShop(state, entry.item);
  } else {
    tradeShopItem(state, entry);
  }
}

function openShopContextMenu(state, entry, x, y) {
  const p = state.player;
  const options = [];
  if (state.shop.mode === "buy") {
    const single = !!equipSlotOf(entry.item) && ITEMS[entry.item].generated;
    for (const n of single ? [1] : [1, 5, 10]) {
      options.push({ label: `Buy ${n} for ${n * entry.price}g`, disabled: p.gold < n * entry.price, onSelect: () => tradeShopItem(state, entry, n) });
    }
  } else {
    const spare = spareQty(p, entry);
    if (state.shop.mode === "sell" && canSell(entry.item)) {
      options.push({ label: `Sell 1 for ${entry.price}g`, disabled: spare < 1, onSelect: () => tradeShopItem(state, entry, 1) });
      if (spare > 1) options.push({ label: `Sell all ${spare} for ${spare * entry.price}g`, onSelect: () => tradeShopItem(state, entry, spare) });
    }
    options.push({ label: isLocked(p, entry.item) ? "Unlock" : "Lock (can't be sold or salvaged)", onSelect: () => toggleLock(state, entry.item) });
  }
  openContextMenu(state, x, y, options);
}

function tradeShopItem(state, entry, qty = 1) {
  const p = state.player;
  const { item } = entry;
  const { name } = ITEMS[item];
  const label = qty > 1 ? `${qty} ${name}` : name;
  if (state.shop.mode === "buy") {
    const cost = buyPrice(item) * qty;
    if (p.gold < cost) return shopFlash(state, "Not enough gold.", true);
    p.gold -= cost;
    if (gearSpecs[item]) takeFromSmithRotation(item);
    addItem(state, item, qty);
    playSound("coin");
    logEvent(state, `Bought ${label} for ${cost} gold.`, "loot");
    return shopFlash(state, `Bought ${label}.`);
  }

  const held = p.inventory.find((e) => e.item === item);
  if (!held || (spareQty(p, held) < qty && refuseToPart(state, item, "sell")) || (isQuestItem(item) && refuseToPart(state, item, "sell"))) return null;
  if (!canSell(item)) return shopFlash(state, `Nobody here will buy ${name}.`, true);
  const gain = sellPrice(item) * qty;
  p.gold += gain;
  removeItem(state, item, qty);
  playSound("coin");
  logEvent(state, `Sold ${label} for ${gain} gold.`, "info");
  return shopFlash(state, `Sold ${label} for ${gain}g.`);
}

function salvageFromShop(state, itemId) {
  const p = state.player;
  const held = p.inventory.find((e) => e.item === itemId);
  if (!held) return;
  if (refuseToPart(state, itemId, "salvage")) return;
  const { name } = ITEMS[itemId];
  // Anything above common asks first; there is no getting it back.
  if (rarityOf(itemId).rank > 0 && !confirmTwice(state, `salvage:${itemId}`)) return;
  const text = `Salvaged ${name}: ${describeMaterials(salvageItem(state, itemId))}.`;
  shopFlash(state, text);
  logEvent(state, text, "loot");
}

// Spare, unlocked, never-upgraded gear of one rarity.
function spareGear(state, rarityId) {
  const p = state.player;
  return p.inventory.filter((e) => ITEMS[e.item] && equipSlotOf(e.item) && rarityOf(e.item) === RARITIES[rarityId] && !ITEMS[e.item].plus && spareQty(p, e) > 0);
}

function bulkGearAction(state, rarityId) {
  const p = state.player;
  const { mode } = state.shop;
  const gear = spareGear(state, rarityId);
  if (!gear.length || !confirmTwice(state, `bulk:${mode}:${rarityId}`)) return;
  let count = 0, gold = 0;
  const recovered = {};
  for (const e of gear) {
    const n = spareQty(p, e);
    count += n;
    if (mode === "sell") {
      gold += n * sellPrice(e.item);
      removeItem(state, e.item, n);
    } else {
      for (let i = 0; i < n; i++) {
        for (const m of salvageItem(state, e.item)) recovered[m.item] = (recovered[m.item] || 0) + m.qty;
      }
    }
  }
  p.gold += gold;
  if (mode === "sell") playSound("coin");
  const result = mode === "sell" ? `${gold} gold` : describeMaterials(Object.entries(recovered).map(([item, qty]) => ({ item, qty })));
  const text = `${mode === "sell" ? "Sold" : "Salvaged"} ${count} item${count > 1 ? "s" : ""}: ${result}.`;
  shopFlash(state, text);
  logEvent(state, text, "loot");
}

// --- drawing ---------------------------------------------------------------

function renderShop(ctx, state, canvasW, canvasH) {
  beginItemScreen(state);
  drawItemPanel(ctx, state);
  const { mode, filterIndex, cursor, title } = state.shop;
  const x = 90, y = 96, w = 620, leftW = 347;
  const rightX = x + leftW + 18, rightW = w - leftW - 18;

  state.uiHitboxes.shopModeToggle = [];
  let modeX = x;
  for (const m of shopModes(state)) {
    setFont(ctx, 18, true);
    const active = m.id === mode;
    const text = active ? `> ${m.label} <` : m.label;
    const textW = ctx.measureText(text).width;
    ctx.fillStyle = active ? "#e8c97a" : "#cfd8cf";
    ctx.fillText(text, modeX, 76);
    state.uiHitboxes.shopModeToggle.push({ mode: m.id, x: modeX - 8, y: 54, w: textW + 16, h: 30 });
    modeX += textW + 20;
  }
  ctx.fillStyle = "#e8c97a";
  ctx.textAlign = "right";
  drawItemLabel(ctx, title || "Shop", x + w, 76, x + w - modeX - 6, 16, true);
  ctx.textAlign = "left";

  drawFilterTabs(ctx, state, "shopCategoryTabs", ITEM_CATEGORIES.map((c) => c.label), filterIndex, x, y, leftW, 24);

  const layout = shopLayout(x, y);
  const listing = getShopListing(state);
  renderItemGrid(ctx, state, layout, listing, cursor, {
    emptyText: { buy: "Nothing in stock", sell: "Nothing to sell", upgrade: "No equipment to upgrade", salvage: "No equipment to salvage" }[mode],
    slotOptions: (entry) => {
      const owned = mode === "buy" ? countItem(state, entry.item) : 0;
      return {
        dim: entry.blocked,
        badge: owned > 0 ? `(${owned})` : "",
        upgradeFor: mode === "buy" ? state.player : null,
        tip: mode === "buy" ? { price: entry.price } : {},
      };
    },
  });

  const selected = listing[Math.min(cursor, listing.length - 1)];
  const barY = layout.y + gridSize(layout).h + 10;
  if (mode === "sell" || mode === "salvage") renderBulkButtons(ctx, state, x, barY, leftW);
  else if (mode === "buy") {
    itemButton(ctx, state, "act", selected ? `Buy for ${selected.price}g` : "Buy", x, barY, 150, 24, { disabled: !selected || selected.blocked });
    if (state.shop.stockId === "smith") {
      ctx.fillStyle = "#8a9a8a";
      drawItemLabel(ctx, "New pieces are forged every morning.", x + 160, barY + 16, leftW - 160, 11);
    }
  }

  if (selected) {
    const { name, desc, effect } = ITEMS[selected.item];
    const price = mode === "buy" || (mode === "sell" && canSell(selected.item)) ? ` - ${selected.price}g` : "";
    ctx.fillStyle = rarityOf(selected.item).color;
    drawItemLabel(ctx, `${name}${price}`, x, 474, w, 13, true);
    ctx.fillStyle = "#cfd8cf";
    setFont(ctx, 12);
    const does = ITEMS[selected.item].type === "consumable" ? `${describeConsumable(state.player, selected.item).map((l) => l.trim()).join(", ")}. ` : "";
    drawItemText(ctx, does + (effect || desc || itemSummary(selected.item)), x, 491, leftW, 15, 3);
  } else {
    ctx.fillStyle = "#9aa89a";
    drawItemLabel(ctx, "Select an item.", x, 474, w, 13);
  }

  if (mode === "upgrade" || mode === "salvage") renderSmithPanel(ctx, state, selected, rightX, y, rightW, 400);
  else renderPlayerPanel(ctx, state, rightX, y, rightW, 380);

  drawItemHint(ctx, `${SHOP_MODES.find((m) => m.id === mode).hint}   Q mode   [ ] category   Esc leave`);
  if (performance.now() < state.shopFlashUntil) drawItemToast(ctx, state.shopFlashMessage, state.shopFlashBad ? "#e88a5a" : "#7cd68a");
  drawItemTooltip(ctx, state);
  renderContextMenu(ctx, state);
  renderNotice(ctx, state);
}

function renderBulkButtons(ctx, state, x, y, w) {
  const { mode } = state.shop;
  const verb = mode === "sell" ? "Sell" : "Salvage";
  const btnW = (w - 7) / 2;
  ["common", "uncommon"].forEach((rarityId, i) => {
    const gear = spareGear(state, rarityId);
    const count = gear.reduce((n, e) => n + spareQty(state.player, e), 0);
    const gold = gear.reduce((n, e) => n + spareQty(state.player, e) * sellPrice(e.item), 0);
    const label = awaitingConfirm(state, `bulk:${mode}:${rarityId}`)
      ? `Really ${verb.toLowerCase()} ${count}${mode === "sell" ? ` for ${gold}g` : ""}?`
      : `${verb} all ${rarityId} gear (${count})`;
    itemButton(ctx, state, `bulk:${rarityId}`, label, x + i * (btnW + 7), y, btnW, 24, { disabled: !count, tone: RARITIES[rarityId].color });
  });
}

// The anvil side of the smith's screen: what the selected piece would become,
// or what it would leave behind.
function renderSmithPanel(ctx, state, selected, x, y, w, h) {
  const upgrading = state.shop.mode === "upgrade";
  ctx.fillStyle = "rgba(20,28,20,0.5)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(232,201,122,0.4)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);
  const pad = 14, innerW = w - pad * 2, left = x + pad;
  if (!selected) {
    ctx.fillStyle = "#9aa89a";
    setFont(ctx, 13);
    drawItemText(ctx, upgrading ? "Pick a piece of equipment to improve it, up to +5." : "Pick a piece of equipment to break it down for materials.", left, y + 30, innerW, 18);
    return;
  }

  const id = selected.item;
  const p = state.player;
  drawItemSlot(ctx, x + w / 2 - 30, y + 12, 60, { item: id, qty: 1 }, false, { noTip: true });
  ctx.textAlign = "center";
  ctx.fillStyle = rarityOf(id).color;
  const canGo = upgrading && canUpgrade(id);
  const next = canGo ? previewUpgrade(id) : null;
  setFont(ctx, 13, true);
  let ly = drawItemText(ctx, next ? next.name : ITEMS[id].name, x + w / 2, y + 92, innerW, 17, 2) + 6;
  ctx.textAlign = "left";

  const row = (label, value, color) => {
    ctx.fillStyle = "#cfd8cf";
    drawItemLabel(ctx, label, left, ly, innerW - 96, 12);
    ctx.fillStyle = color;
    ctx.textAlign = "right";
    drawItemLabel(ctx, value, left + innerW, ly, 94, 12, true);
    ctx.textAlign = "left";
    ly += 17;
  };
  const heading = (text) => {
    ly += 6;
    ctx.fillStyle = "#e8c97a";
    drawItemLabel(ctx, text, left, ly, innerW, 12, true);
    ly += 18;
  };

  if (!upgrading) {
    heading("Leaves behind");
    for (const m of salvageYield(id)) row(ITEMS[m.item].name, `x${m.qty}`, "#7cd68a");
    if (canSell(id)) {
      ly += 6;
      row("Would sell for", `${sellPrice(id)}g`, "#e8c97a");
    }
    const asking = awaitingConfirm(state, `salvage:${id}`);
    itemButton(ctx, state, "act", asking ? "Really break it down?" : "Salvage", left, y + h - 42, innerW, 30, { tone: "#e8705a", px: 14 });
    if (selected.blocked) {
      ctx.fillStyle = "#e88a5a";
      drawItemLabel(ctx, isLocked(p, id) ? "Locked" : isEquipped(p, id) ? "You are wearing this" : "Quest item", left, y + h - 52, innerW, 12, true);
    }
    return;
  }

  if (!canGo) {
    ctx.fillStyle = "#9aa89a";
    setFont(ctx, 12);
    drawItemText(ctx, "This is as good as it will ever be.", left, ly + 10, innerW, 16);
    return;
  }
  const now = itemStats(id), then = itemStatsOf(next);
  heading("Improves");
  for (const key of Object.keys(STAT_INFO).filter((k) => then[k])) {
    const show = (v) => (STAT_INFO[key].flat ? String(Math.round(v)) : `${Math.round(v * 1000) / 10}%`);
    const better = then[key] > (now[key] || 0) + 0.0004;
    row(STAT_INFO[key].label, better ? `${show(now[key] || 0)} > ${show(then[key])}` : show(then[key]), better ? "#7cd68a" : "#9aa89a");
  }
  const cost = upgradeCost(id);
  heading("Costs");
  row("Gold", `${cost.gold}`, p.gold >= cost.gold ? "#7cd68a" : "#e88a5a");
  for (const m of cost.materials) {
    const have = countItem(state, m.item);
    row(ITEMS[m.item].name, `${have}/${m.qty}`, have >= m.qty ? "#7cd68a" : "#e88a5a");
  }
  itemButton(ctx, state, "act", `Upgrade to +${next.plus}`, left, y + h - 42, innerW, 30, { px: 14 });
}

registerMode("SHOP", { update: updateShop, render: renderShop });
