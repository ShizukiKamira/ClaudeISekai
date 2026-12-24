// ---------------------------------------------------------------------------
// In-world HUD: status box, hotbar bars, context menu, event log, night light
// ---------------------------------------------------------------------------

// A soft "torch-light" bubble follows the player through the dark instead
// of a flat screen-wide tint - lit near them, easing out to full night
// darkness toward the edges of the view, Core Keeper/Terraria-style.
function renderNightOverlay(state) {
  const loc = currentLocation(state);
  if (loc.lit) return;
  const darkness = loc.dark ? 1 : 1 - getDaylightFactor(state.turnCount);
  if (darkness <= 0) return;

  const px = state.player.pixelX + TILE_SIZE / 2 - Camera.x;
  const py = state.player.pixelY + TILE_SIZE / 2 - Camera.y;
  const litRadius = TILE_SIZE * 3.2;
  const fadeRadius = TILE_SIZE * 6.5;
  const alpha = darkness * 0.82;

  const grad = ctx.createRadialGradient(px, py, 0, px, py, fadeRadius);
  grad.addColorStop(0, "rgba(6,10,30,0)");
  grad.addColorStop(Math.min(0.95, litRadius / fadeRadius), `rgba(6,10,30,${(alpha * 0.15).toFixed(3)})`);
  grad.addColorStop(1, `rgba(6,10,30,${alpha.toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function renderHud() {
  const p = state.player;
  const boxX = 8, boxY = 8, boxW = 210, boxH = 88;
  ctx.fillStyle = "rgba(10,14,12,0.78)";
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = "#e8c97a";
  ctx.strokeRect(boxX, boxY, boxW, boxH);
  drawPixelFrameCorners(ctx, boxX, boxY, boxW, boxH, 10, "#e8c97a");

  const innerX = boxX + 10;
  const barW = boxW - 20;
  let sy = boxY + 18;

  ctx.fillStyle = "#e8c97a";
  ctx.font = "bold 13px 'Segoe UI', sans-serif";
  const lvText = `Lv.${p.level}`;
  ctx.fillText(lvText, innerX, sy);
  if (p.statPoints > 0) {
    const lvW = ctx.measureText(lvText).width;
    ctx.fillStyle = "#f6d97a";
    ctx.font = "bold 11px 'Segoe UI', sans-serif";
    ctx.fillText(`+${p.statPoints} pts!`, innerX + lvW + 8, sy);
  }
  ctx.fillStyle = "#f2f2ec";
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`Gold ${p.gold}`, boxX + boxW - 10, sy);
  ctx.textAlign = "left";
  sy += 18;

  ctx.font = "11px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#f2f2ec";
  ctx.fillText(`HP ${p.hp}/${p.maxHp}`, innerX, sy);
  drawBar(ctx, innerX, sy + 3, barW, 9, p.hp / p.maxHp, "#4fae5a");
  sy += 24;

  ctx.fillText(`MP ${p.mp}/${p.maxMp}`, innerX, sy);
  drawBar(ctx, innerX, sy + 3, barW, 9, p.mp / p.maxMp, "#4f8dae");

  ctx.fillStyle = "#cfd8cf";
  ctx.font = "11px 'Segoe UI', sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("I: menu   F: attack   1-9: skills", canvas.width - 10, 20);
  ctx.textAlign = "left";

  if (p.crouching) {
    ctx.fillStyle = "#7cd68a";
    ctx.font = "bold 12px 'Segoe UI', sans-serif";
    ctx.fillText("Crouching (C)", canvas.width - 130, 64);
  }
  activeStatuses(p).forEach((status, i) => {
    ctx.fillStyle = STATUS_DEFS[status.id].color;
    ctx.font = "bold 12px 'Segoe UI', sans-serif";
    ctx.fillText(STATUS_DEFS[status.id].label, canvas.width - 130, (p.crouching ? 80 : 64) + i * 16);
  });

  const night = isNightTime(state.turnCount);
  ctx.fillStyle = night ? "#c9d6f0" : "#f6d97a";
  ctx.beginPath();
  ctx.arc(canvas.width - 122, 42, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#cfd8cf";
  ctx.font = "11px 'Segoe UI', sans-serif";
  ctx.fillText(night ? "Night" : "Day", canvas.width - 108, 46);

  if (gameNow() < state.worldFlashUntil) {
    ctx.fillStyle = "#e88a5a";
    ctx.font = "bold 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(state.worldFlashMessage, canvas.width / 2, 30);
    ctx.textAlign = "left";
  }

  if (state.placingItem) {
    ctx.fillStyle = "rgba(10,14,12,0.82)";
    ctx.fillRect(0, canvas.height - 30, canvas.width, 30);
    ctx.fillStyle = "#e8c97a";
    ctx.font = "bold 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      `Placing ${ITEMS[state.placingItem].name} - click (within ${PLACEMENT_RANGE} tiles) or Enter to place, Esc to cancel`,
      canvas.width / 2,
      canvas.height - 10
    );
    ctx.textAlign = "left";
  }

  // The hotbar/stat-bar cluster sits low enough on screen to overlap the
  // dialogue textbox (e.g. a forage result) - hide it while text is up so
  // there's nothing to read through.
  if (!Dialogue.active) {
    renderStatBarsAboveHotbar(ctx, state);
    renderHotbar(ctx, state);
  }
  renderStorePrompt(ctx, state, canvas.width, canvas.height);
  renderDashHud(ctx, state);
  renderEventLog(ctx, state);
  for (const fn of HUD_WIDGETS) fn(ctx, state);
  renderContextMenu(ctx, state);
}

// ---------------------------------------------------------------------------
// Context menu: a small right-click popup used for water-tile actions,
// inventory item actions, and hotbar-skill assignment. Each option carries
// its own onSelect callback, so callers just describe what to show; a menu
// can optionally chain into a second "submenu" level (e.g. picking a hotbar
// slot) by having an option's onSelect call openContextMenu again.
// ---------------------------------------------------------------------------

function openContextMenu(state, x, y, options) {
  const w = 190, rowH = 22, pad = 6;
  const h = options.length * rowH + pad * 2;
  state.contextMenu = {
    x: Math.max(4, Math.min(x, canvas.width - w - 4)),
    y: Math.max(4, Math.min(y, canvas.height - h - 4)),
    w,
    rowH,
    pad,
    options,
  };
}

function closeContextMenu(state) {
  state.contextMenu = null;
  state.uiHitboxes.contextMenuOptions = [];
}

// Called early (before world/menu click dispatch) whenever a context menu
// might be open, so a click aimed at it never falls through to whatever's
// underneath. Returns true if it claimed this frame's input.
function updateContextMenu(state) {
  if (!state.contextMenu) return false;
  if (Input.cancelPressed()) {
    closeContextMenu(state);
    return true;
  }
  if (Input.rightClickPos) {
    // A second right-click anywhere just dismisses the menu rather than
    // also opening a new one on the same frame.
    Input.rightClickPos = null;
    closeContextMenu(state);
    return true;
  }
  if (Input.clickPos) {
    const hit = (state.uiHitboxes.contextMenuOptions || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    Input.clickPos = null;
    if (hit && !hit.disabled) {
      const cb = hit.onSelect;
      closeContextMenu(state);
      if (cb) cb(state);
    } else if (!hit) {
      closeContextMenu(state);
    }
    return true;
  }
  return true; // swallow the rest of this frame's click dispatch while open
}

function renderContextMenu(ctx, state) {
  const menu = state.contextMenu;
  if (!menu) return;
  const h = menu.options.length * menu.rowH + menu.pad * 2;
  ctx.fillStyle = "rgba(6,10,8,0.97)";
  ctx.fillRect(menu.x, menu.y, menu.w, h);
  ctx.strokeStyle = "#e8c97a";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(menu.x, menu.y, menu.w, h);
  drawPixelFrameCorners(ctx, menu.x, menu.y, menu.w, h, 8, "#e8c97a");

  state.uiHitboxes.contextMenuOptions = [];
  const mx = Input.mousePos.x, my = Input.mousePos.y;
  menu.options.forEach((opt, i) => {
    const oy = menu.y + menu.pad + i * menu.rowH;
    const box = { x: menu.x + 2, y: oy, w: menu.w - 4, h: menu.rowH, disabled: opt.disabled, onSelect: opt.onSelect };
    const hovered = !opt.disabled && pointInRect(mx, my, box);
    if (hovered) {
      ctx.fillStyle = "rgba(232,201,122,0.16)";
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    ctx.fillStyle = opt.disabled ? "#5a6a5a" : hovered ? "#f6d97a" : "#f2f2ec";
    ctx.font = "12px 'Segoe UI', sans-serif";
    ctx.fillText(opt.label, menu.x + 10, oy + 15);
    state.uiHitboxes.contextMenuOptions.push(box);
  });
}

// Dash charge pips, drawn just under the top-left HUD box - filled gold for
// a ready charge, a hollow ring with a countdown ring for one recharging.
function renderDashHud(ctx, state) {
  const p = state.player;
  const boxX = 8, y = 112;
  const r = 6, gap = 16;
  ctx.font = "10px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#cfd8cf";
  ctx.fillText("Dash (Q)", boxX, y);
  for (let i = 0; i < DASH_MAX_CHARGES; i++) {
    const cx = boxX + 46 + i * gap, cy = y - 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    if (i < p.dashCharges) {
      ctx.fillStyle = "#e8c97a";
      ctx.fill();
    } else {
      ctx.strokeStyle = "#8a9a8a";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------------------
// Event log: a running record of "everything that's happened" (loot, damage
// taken/dealt, kills, forage/fishing/crafting results, ...), shown as a
// small scrollable panel with a "-"/"+" minimize toggle. Its position and
// size (state.eventLogRect) are player-adjustable: drag the header to move
// it, drag the bottom-right grip to resize it - see updateEventLogPanel.
// ---------------------------------------------------------------------------

const EVENT_LOG_MAX = 60;
const EVENT_LOG_HEADER_H = 20;
const EVENT_LOG_LINE_H = 13;
const EVENT_LOG_MIN_W = 140;
const EVENT_LOG_MAX_W = 420;
const EVENT_LOG_MIN_H = EVENT_LOG_HEADER_H + EVENT_LOG_LINE_H + 8; // header + at least 1 line
const EVENT_LOG_MAX_H = 420;
const EVENT_LOG_RESIZE_GRIP = 14;
const EVENT_LOG_COLORS = {
  info: "#f2f2ec",
  loot: "#e8c97a",
  damage: "#e88a5a",
  heal: "#7cd68a",
  kill: "#c9a03a",
};

function logEvent(state, text, kind = "info") {
  state.eventLog.push({ text, kind, at: gameNow() });
  if (state.eventLog.length > EVENT_LOG_MAX) state.eventLog.shift();
}

// Handles dragging the panel by its header and resizing it by its
// bottom-right grip, called early in updateOverworld (before any other
// click/interact handling) so a drag that starts on the panel never leaks
// through to world clicks underneath it. Returns true if input this frame
// was claimed by the panel.
function updateEventLogPanel(state) {
  const rect = state.eventLogRect;

  if (state.eventLogDrag) {
    const d = state.eventLogDrag;
    rect.x = Math.max(0, Math.min(canvas.width - rect.w, Input.mousePos.x - d.offsetX));
    rect.y = Math.max(0, Math.min(canvas.height - EVENT_LOG_HEADER_H, Input.mousePos.y - d.offsetY));
    if (!Input.mouseIsDown) {
      state.eventLogDrag = null;
      Input.clickPos = null; // suppress the click the mouseup also generates
    }
    return true;
  }

  if (state.eventLogResize) {
    const r = state.eventLogResize;
    rect.w = Math.max(EVENT_LOG_MIN_W, Math.min(EVENT_LOG_MAX_W, r.startW + (Input.mousePos.x - r.startMouseX)));
    rect.h = Math.max(EVENT_LOG_MIN_H, Math.min(EVENT_LOG_MAX_H, r.startH + (Input.mousePos.y - r.startMouseY)));
    if (!Input.mouseIsDown) {
      state.eventLogResize = null;
      Input.clickPos = null;
    }
    return true;
  }

  if (Input.mouseDownPos) {
    const resizeHit = (state.uiHitboxes.eventLogResizeHandle || []).find((b) => pointInRect(Input.mouseDownPos.x, Input.mouseDownPos.y, b));
    if (resizeHit) {
      state.eventLogResize = { startW: rect.w, startH: rect.h, startMouseX: Input.mouseDownPos.x, startMouseY: Input.mouseDownPos.y };
      Input.mouseDownPos = null;
      return true;
    }
    const toggleHit = (state.uiHitboxes.eventLogToggle || []).find((b) => pointInRect(Input.mouseDownPos.x, Input.mouseDownPos.y, b));
    if (toggleHit) {
      state.eventLogMinimized = !state.eventLogMinimized;
      Input.mouseDownPos = null;
      Input.clickPos = null;
      return true;
    }
    const headerHit = (state.uiHitboxes.eventLogHeaderDrag || []).find((b) => pointInRect(Input.mouseDownPos.x, Input.mouseDownPos.y, b));
    if (headerHit) {
      state.eventLogDrag = { offsetX: Input.mouseDownPos.x - rect.x, offsetY: Input.mouseDownPos.y - rect.y };
      Input.mouseDownPos = null;
      return true;
    }
  }

  // A stray click anywhere else on the panel's body shouldn't fall through
  // to whatever's underneath it either.
  const panelHit = (state.uiHitboxes.eventLogPanel || [])[0];
  if (Input.clickPos && panelHit && pointInRect(Input.clickPos.x, Input.clickPos.y, panelHit)) {
    Input.clickPos = null;
    return true;
  }
  return false;
}

function renderEventLog(ctx, state) {
  const rect = state.eventLogRect;
  const { x, y, w } = rect;
  const headerH = EVENT_LOG_HEADER_H;
  const minimized = state.eventLogMinimized;
  const panelH = minimized ? headerH : rect.h;

  state.uiHitboxes.eventLogPanel = [{ x, y, w, h: panelH }];
  state.uiHitboxes.eventLogToggle = [];
  state.uiHitboxes.eventLogHeaderDrag = [];
  state.uiHitboxes.eventLogResizeHandle = [];

  ctx.fillStyle = "rgba(10,14,12,0.85)";
  ctx.fillRect(x, y, w, headerH);
  ctx.strokeStyle = "#e8c97a";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, headerH);
  ctx.fillStyle = "#e8c97a";
  ctx.font = "bold 11px 'Segoe UI', sans-serif";
  ctx.fillText("Log (drag to move)", x + 8, y + 14);

  const btnSize = 16;
  const btnX = x + w - btnSize - 2, btnY = y + 2;
  ctx.fillStyle = "rgba(232,201,122,0.18)";
  ctx.fillRect(btnX, btnY, btnSize, btnSize);
  ctx.strokeStyle = "#e8c97a";
  ctx.strokeRect(btnX, btnY, btnSize, btnSize);
  ctx.fillStyle = "#f2f2ec";
  ctx.font = "bold 13px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(minimized ? "+" : "-", btnX + btnSize / 2, btnY + 12);
  ctx.textAlign = "left";
  state.uiHitboxes.eventLogToggle.push({ x: btnX, y: btnY, w: btnSize, h: btnSize });
  // The header is draggable everywhere except over the toggle button itself.
  state.uiHitboxes.eventLogHeaderDrag.push({ x, y, w: btnX - x, h: headerH });

  if (minimized) return;

  const lineH = EVENT_LOG_LINE_H;
  const bodyY = y + headerH;
  const bodyH = rect.h - headerH;
  ctx.fillStyle = "rgba(10,14,12,0.72)";
  ctx.fillRect(x, bodyY, w, bodyH);
  ctx.strokeStyle = "rgba(232,201,122,0.4)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, bodyY, w, bodyH);

  ctx.font = "10px 'Segoe UI', sans-serif";
  const visibleLines = Math.max(1, Math.floor((bodyH - 8) / lineH));
  const entries = state.eventLog.slice(-visibleLines);
  let ly = bodyY + 12;
  for (const entry of entries) {
    ctx.fillStyle = EVENT_LOG_COLORS[entry.kind] || EVENT_LOG_COLORS.info;
    let text = entry.text;
    while (ctx.measureText(text).width > w - 16 && text.length > 3) {
      text = text.slice(0, -2);
    }
    if (text !== entry.text) text += "…";
    ctx.fillText(text, x + 8, ly);
    ly += lineH;
  }

  // Resize grip: a few diagonal ticks in the bottom-right corner.
  const gx = x + w, gy = bodyY + bodyH;
  ctx.strokeStyle = "rgba(232,201,122,0.7)";
  ctx.lineWidth = 1.5;
  for (const off of [4, 8, 12]) {
    ctx.beginPath();
    ctx.moveTo(gx - off, gy - 2);
    ctx.lineTo(gx - 2, gy - off);
    ctx.stroke();
  }
  state.uiHitboxes.eventLogResizeHandle.push({
    x: gx - EVENT_LOG_RESIZE_GRIP, y: gy - EVENT_LOG_RESIZE_GRIP, w: EVENT_LOG_RESIZE_GRIP, h: EVENT_LOG_RESIZE_GRIP,
  });
}

// EXP, Hunger, and Thirst live here instead of the top-left HUD box, stacked
// directly above the hotbar (EXP on top) and aligned to its same width so
// the whole cluster reads as one unit.
function renderStatBarsAboveHotbar(ctx, state) {
  const p = state.player;
  const hotbarSlotSize = 34, hotbarGap = 6;
  const totalW = HOTBAR_SIZE * hotbarSlotSize + (HOTBAR_SIZE - 1) * hotbarGap;
  const startX = (canvas.width - totalW) / 2;
  const hotbarY = canvas.height - hotbarSlotSize - 36;

  const rowH = 17;
  const barH = 6;
  let sy = hotbarY - 8 - rowH * 3 + 10;

  ctx.font = "10px 'Segoe UI', sans-serif";

  ctx.fillStyle = "#cfd8cf";
  ctx.fillText(`EXP ${p.exp}/${p.expToNext}`, startX, sy);
  drawBar(ctx, startX, sy + 3, totalW, barH, p.exp / p.expToNext, "#8e6fce");
  sy += rowH;

  ctx.fillStyle = p.hunger <= 0 ? "#e88a5a" : "#f2f2ec";
  ctx.fillText(`Hunger ${Math.ceil(p.hunger)}/${HUNGER_MAX}`, startX, sy);
  drawBar(ctx, startX, sy + 3, totalW, barH, p.hunger / HUNGER_MAX, "#c9a03a");
  sy += rowH;

  ctx.fillStyle = p.thirst <= 0 ? "#e88a5a" : "#f2f2ec";
  ctx.fillText(`Thirst ${Math.ceil(p.thirst)}/${THIRST_MAX}`, startX, sy);
  drawBar(ctx, startX, sy + 3, totalW, barH, p.thirst / THIRST_MAX, "#4f8dae");
}

