// ---------------------------------------------------------------------------
// Quest display: the markers over quest givers, the on-screen tracker and its
// notices, and the Quests menu tab.
// ---------------------------------------------------------------------------

EVENT_LOG_COLORS.quest = "#8ec9e8";

const QUEST_KINDS = {
  main: { label: "Main story", color: "#f6c945" },
  side: { label: "Side quest", color: "#8ec9e8" },
  bounty: { label: "Bounty", color: "#e8935a" },
};

// Trims text to maxW in the current font.
function fitQuestText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  while (text.length > 1 && ctx.measureText(`${text}…`).width > maxW) text = text.slice(0, -1);
  return `${text.trimEnd()}…`;
}

// --- markers in the world --------------------------------------------------

const QUEST_GLYPHS = {
  "!": [".##.", ".##.", ".##.", ".##.", ".##.", "....", ".##.", ".##."],
  "?": [".###.", "##.##", "...##", "..##.", ".##..", ".....", ".##..", ".##.."],
};

function drawQuestGlyph(ctx, glyph, cx, bottom, color, unit = 3) {
  const rows = QUEST_GLYPHS[glyph];
  const x0 = Math.round(cx - (rows[0].length * unit) / 2), y0 = Math.round(bottom - rows.length * unit);
  const cells = (inset, dy = 0) => rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      if (row[rx] === "#") ctx.fillRect(x0 + rx * unit - inset, y0 + ry * unit - inset + dy, unit + inset * 2, unit + inset * 2);
    }
  });
  ctx.fillStyle = "#1a1206";
  cells(2);
  ctx.fillStyle = color;
  cells(0);
}

// Above the name, or beside the "press Enter" prompt while that's up.
function drawQuestMark(ctx, state, giverId, tileX, tileY, prompt) {
  const mark = QUEST_MARKS[questMarkFor(state, giverId)];
  if (!mark) return;
  let cx = tileX * TILE_SIZE + TILE_SIZE / 2;
  const npc = findNpcAt(state, tileX, tileY);
  if (isNearPlayer(state, tileX, tileY) || (npc && isAtCounterOf(state, npc))) {
    ctx.font = "bold 11px 'Segoe UI', sans-serif";
    cx -= ctx.measureText(prompt).width / 2 + 20;
  }
  const bob = Math.round(Math.sin(performance.now() / 260) * 2);
  drawQuestGlyph(ctx, mark.text, cx, tileY * TILE_SIZE - labelLift(tileX, tileY) - 15 + bob, mark.color);
}

function drawQuestNameplate(ctx, state, tileX, tileY, name, prompt) {
  drawDoorLabel(ctx, tileX, tileY, name);
  if (isNearPlayer(state, tileX, tileY)) drawInteractPrompt(ctx, tileX, tileY, prompt);
}

registerWorldLayer("above", (ctx, state) => {
  for (const npc of state.npcs) {
    // Shopkeepers and stallkeepers are named by renderMap.
    const prompt = npc.shop ? "Press Enter to interact" : "Press Enter to talk";
    if (!npc.shop && !stallOf(state, npc)) drawQuestNameplate(ctx, state, npc.x, npc.y, npc.title ? `${npc.name} (${npc.title})` : npc.name, prompt);
    drawQuestMark(ctx, state, npc.id, npc.x, npc.y, prompt);
  }
  const board = state.placedObjects.find((o) => o.type === QUEST_BOARD_ID);
  if (board) {
    const prompt = "Press Enter to read";
    drawQuestNameplate(ctx, state, board.x, board.y, "Notice Board", prompt);
    drawQuestMark(ctx, state, QUEST_BOARD_ID, board.x, board.y, prompt);
  }
});

// Two posts, a little roof, and more paper than there ought to be.
ITEM_ICONS[QUEST_BOARD_ID] = (ctx, cx, cy, s) => {
  const u = s / 10;
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(cx + x * u), Math.round(cy + y * u), Math.round(w * u), Math.round(h * u));
  };
  rect(-5, 4.6, 10, 1, "rgba(0,0,0,0.32)");
  rect(-4.6, -4, 1.2, 9, "#5a3f27");
  rect(3.4, -4, 1.2, 9, "#5a3f27");
  rect(-5, -3.4, 10, 6, "#6b4a2f");
  rect(-4.4, -2.8, 8.8, 4.8, "#a68a5c");
  rect(-5.8, -5, 11.6, 1.6, "#4a3320");
  rect(-5, -5.8, 10, 1, "#7a5636");
  rect(-3.8, -2.4, 2.6, 3, "#f2ead2");
  rect(-0.6, -2, 2, 2.4, "#e8d9ae");
  rect(1.8, -2.6, 2.2, 3.4, "#f2ead2");
  rect(-3.3, -1.7, 1.6, 0.4, "#6b5a3a");
  rect(-3.3, -0.9, 1.6, 0.4, "#6b5a3a");
  rect(2.2, -1.8, 1.4, 0.4, "#6b5a3a");
  rect(2.2, -1, 1.4, 0.4, "#6b5a3a");
  rect(-2.8, -2.6, 0.6, 0.6, "#c94f4f");
  rect(2.6, -2.8, 0.6, 0.6, "#c94f4f");
  rect(0.1, -2.2, 0.6, 0.6, "#4f8dae");
};

// --- tracker and notices ---------------------------------------------------
// Both live in one column on the right of the screen: notices slide in at the
// top and push the tracker down.

const QUEST_COLUMN = { x: 600, y: 140, w: 192, h: 190 };
const QUEST_TOAST_MS = { progress: 1800, ready: 3200, accept: 2600, complete: 3600 };
const QUEST_TOAST_SLIDE_MS = 180;
const QUEST_PULSE_MS = 900;
const QUEST_TOAST_COLORS = { progress: "#cfd8cf", ready: "#f6c945", accept: "#8ec9e8", complete: "#7cd68a" };

function questToastHeight(toast) {
  return toast.kind === "progress" ? 22 : 38;
}

// Draws whichever notices are due and returns the height they took. The rest
// wait their turn, their timers not yet started.
function renderQuestToasts(ctx, state) {
  const now = gameNow();
  state.questToasts = (state.questToasts || []).filter((t) => t.shownAt === null || now - t.shownAt < QUEST_TOAST_MS[t.kind]);
  const { x, y, w } = QUEST_COLUMN;
  let used = 0;
  for (const toast of state.questToasts) {
    const h = questToastHeight(toast);
    if (used + h > 84) break;
    if (toast.shownAt === null) toast.shownAt = now;
    const age = now - toast.shownAt, left = QUEST_TOAST_MS[toast.kind] - age;
    const shown = Math.min(1, age / QUEST_TOAST_SLIDE_MS, left / QUEST_TOAST_SLIDE_MS);
    const color = QUEST_TOAST_COLORS[toast.kind];
    ctx.save();
    ctx.globalAlpha = Math.max(0, shown);
    const tx = x + (1 - shown) * 40, ty = y + used;
    ctx.fillStyle = "rgba(10,14,12,0.9)";
    ctx.fillRect(tx, ty, w - (tx - x), h);
    ctx.fillStyle = color;
    ctx.fillRect(tx, ty, 4, h);
    if (toast.kind === "progress") {
      ctx.fillStyle = "#f2f2ec";
      ctx.font = "11px 'Segoe UI', sans-serif";
      ctx.fillText(fitQuestText(ctx, toast.text, w - 18), tx + 11, ty + 15);
    } else {
      ctx.fillStyle = color;
      ctx.font = "bold 12px 'Segoe UI', sans-serif";
      ctx.fillText(fitQuestText(ctx, toast.title, w - 18), tx + 11, ty + 15);
      ctx.fillStyle = "#f2f2ec";
      ctx.font = "11px 'Segoe UI', sans-serif";
      ctx.fillText(fitQuestText(ctx, toast.text, w - 18), tx + 11, ty + 30);
    }
    ctx.restore();
    used += h + 4;
  }
  return used;
}

// The rows the tracker would like to show: the tracked quest in full, then as
// many of the others as there is room for.
function questTrackerRows(state, room) {
  const tracked = trackedQuest(state), lead = storyLead(state);
  const rows = [];
  let hidden = 0;
  if (lead) {
    room -= 2;
    rows.push({ title: lead.title, quest: lead }, { quest: lead, text: `Speak with ${questGiverName(lead.giver)}`, ready: true });
  }
  if (!tracked) return { rows, hidden };
  const leadRows = rows.splice(0);
  const others = activeQuests(state).filter((a) => a.quest !== tracked.quest);
  for (const { quest, rec } of [tracked, ...others]) {
    const block = [{ title: quest.title, quest }];
    if (isQuestReady(state, quest, rec)) {
      block.push({ quest, text: `Return to ${questGiverName(questTurnIn(quest))}`, ready: true });
    } else {
      quest.objectives.forEach((o, i) => {
        const need = objectiveNeed(o), n = objectiveProgress(state, quest, rec, i);
        const done = n >= need;
        if (done && quest !== tracked.quest) return;
        block.push({ quest, text: objectiveLabel(o), count: need > 1 ? `${n}/${need}` : "", done, pulse: `${quest.id}:${i}` });
        if (!done && quest === tracked.quest) block.push(...makingLines(state, o).map((text) => ({ quest, text, step: true })));
      });
    }
    if (rows.length && rows.length + block.length > room) hidden++;
    else rows.push(...block);
  }
  return { rows: [...rows.slice(0, room), ...leadRows], hidden };
}

const TRACKER_AWAKE_MS = 3500, TRACKER_IDLE = 0.5;
const trackerView = { text: "", awakeAt: -1e9, solid: 1, at: 0 };

// Sinks into the background unless the mouse is on it or something in it has
// just changed.
function trackerFade(rows, box) {
  const now = performance.now(), v = trackerView;
  const text = rows.map((r) => `${r.title || r.text}${r.count || ""}`).join();
  if (text !== v.text || pointInRect(Input.mousePos.x, Input.mousePos.y, box)) Object.assign(v, { text, awakeAt: now });
  const step = Math.min(0.1, (now - v.at) / 400);
  v.solid = uiClamp(v.solid + (now - v.awakeAt < TRACKER_AWAKE_MS ? step : -step), TRACKER_IDLE, 1);
  v.at = now;
  return v.solid;
}

registerSaveSection("questTracker", {
  save: (state) => ({ closed: !!state.questTrackerClosed }),
  load: (state, data) => { state.questTrackerClosed = !!(data && data.closed); },
});

function renderQuestTracker(ctx, state, top) {
  const { x, w } = QUEST_COLUMN;
  const headH = 18, rowH = 15;
  const room = Math.floor((QUEST_COLUMN.y + QUEST_COLUMN.h - top - headH - 4) / rowH);
  const closed = state.questTrackerClosed;
  const { rows, hidden } = closed ? { rows: [], hidden: activeQuests(state).length } : questTrackerRows(state, room);
  const h = closed ? headH : headH + rows.length * rowH + 6;

  ctx.save();
  ctx.globalAlpha = hudPanelCover(state, "quests", { x, y: top, w, h }) * trackerFade(rows, { x, y: top, w, h });
  ctx.fillStyle = "rgba(10,14,12,0.6)";
  ctx.fillRect(x, top, w, h);
  ctx.fillStyle = "rgba(10,14,12,0.6)";
  ctx.fillRect(x, top, w, headH);
  ctx.fillStyle = "rgba(232,201,122,0.5)";
  ctx.fillRect(x, top + headH - 1, w, 1);
  state.uiHitboxes.questTracker = [{ x: x + w - 20, y: top, w: 20, h: headH, toggle: true }, { x, y: top, w: w - 20, h: headH }];

  ctx.fillStyle = "#e8c97a";
  ctx.font = "bold 11px 'Segoe UI', sans-serif";
  ctx.fillText("Quests (J)", x + 8, top + 13);
  if (hidden) {
    ctx.fillStyle = "#9aa89a";
    ctx.font = "11px 'Segoe UI', sans-serif";
    ctx.fillText(closed ? `${hidden} active` : `+${hidden} more`, x + 76, top + 13);
  }
  drawQuestCompass(ctx, state, x + w - 24, top + 9);
  const overToggle = pointInRect(Input.mousePos.x, Input.mousePos.y, state.uiHitboxes.questTracker[0]);
  ctx.fillStyle = overToggle ? "rgba(232,201,122,0.5)" : "rgba(232,201,122,0.18)";
  ctx.fillRect(x + w - 17, top + 2, 14, 13);
  ctx.fillStyle = "#f2f2ec";
  ctx.fillRect(x + w - 14, top + 8, 8, 2);
  if (closed) ctx.fillRect(x + w - 11, top + 5, 2, 8);

  let y = top + headH + 12;
  const now = gameNow();
  let under = null; // the quest the mouse is on
  rows.forEach((row, i) => {
    const box = { x, y: top + headH + i * rowH, w, h: rowH, quest: row.quest };
    state.uiHitboxes.questTracker.push(box);
    if (pointInRect(Input.mousePos.x, Input.mousePos.y, box)) under = row.quest;
  });
  for (const row of rows) {
    if (row.quest === under) {
      ctx.fillStyle = "rgba(232,201,122,0.14)";
      ctx.fillRect(x, y - 12, w, rowH);
    }
    if (row.title) {
      const lit = isQuestPathShown(state, row.quest.id);
      ctx.fillStyle = QUEST_KINDS[row.quest.type].color;
      ctx.font = "bold 11px 'Segoe UI', sans-serif";
      ctx.fillText(fitQuestText(ctx, row.title, w - (lit ? 38 : 16)), x + 8, y);
      if (lit) drawPathLights(ctx, x + w - 26, y - 6, isAutoNavigating(state));
    } else {
      const pulse = 1 - (now - ((state.questPulses || {})[row.pulse] ?? -1e9)) / QUEST_PULSE_MS;
      if (pulse > 0) {
        ctx.fillStyle = `rgba(246,201,69,${(pulse * 0.45).toFixed(2)})`;
        ctx.fillRect(x + 2, y - 11, w - 4, rowH);
      }
      ctx.font = "11px 'Segoe UI', sans-serif";
      ctx.fillStyle = row.ready ? "#f6c945" : row.done ? "#7cd68a" : row.step ? "#8ec9e8" : "#dfe5dc";
      const countW = row.count ? ctx.measureText(row.count).width + 8 : 0;
      const indent = row.step ? 10 : 0;
      ctx.fillRect(x + 10 + indent, y - (row.step ? 5 : 6), row.step ? 3 : 4, row.step ? 3 : 4);
      ctx.fillText(fitQuestText(ctx, row.text, w - 30 - countW - indent), x + 20 + indent, y);
      if (row.count) {
        ctx.textAlign = "right";
        ctx.fillText(row.count, x + w - 8, y);
        ctx.textAlign = "left";
      }
    }
    y += rowH;
  }
  ctx.restore();
  if (under) questPathTip(ctx, state, under, top + h + 4);
}

// Three lights in a row: this quest's path is lit. They run while walking it.
function drawPathLights(ctx, x, y, walking) {
  const step = Math.floor(gameNow() / 220) % 3;
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = walking && i !== step ? "#a8641c" : "#ffd76a";
    ctx.fillRect(x + i * 6, y, 4, 4);
  }
}

function questPathTip(ctx, state, quest, y) {
  const text = !isQuestPathShown(state, quest.id) ? "Click to light the way" : isAutoNavigating(state) ? "Click to stop walking" : "Click again to walk there";
  drawHudTooltip(ctx, text, QUEST_COLUMN.x, y);
}

// Which way the tracked quest lies, and how many tiles off.
function drawQuestCompass(ctx, state, right, cy) {
  const tracked = trackedQuest(state), lead = storyLead(state);
  const p = state.player;
  const here = getActiveQuestTargets(state).filter((t) => t.locationId === state.location);
  const own = tracked ? here.filter((t) => t.questId === tracked.quest.id) : [];
  const spots = (own.length || !lead ? own : here.filter((t) => t.questId === lead.id))
    .map((t) => ({ ...t, dist: dist2D(t.x, t.y, p.tileX, p.tileY) }))
    .sort((a, b) => a.dist - b.dist);
  if (!spots.length) return;
  const spot = spots[0];
  ctx.textAlign = "right";
  ctx.fillStyle = "#cfd8cf";
  ctx.font = "11px 'Segoe UI', sans-serif";
  ctx.fillText(spot.dist < 2 ? "here" : `${Math.round(spot.dist)}`, right, cy + 4);
  const textW = ctx.measureText(spot.dist < 2 ? "here" : `${Math.round(spot.dist)}`).width;
  ctx.textAlign = "left";
  if (spot.dist < 2) return;
  ctx.save();
  ctx.translate(right - textW - 11, cy);
  ctx.rotate(Math.atan2(spot.y - p.tileY, spot.x - p.tileX));
  ctx.fillStyle = "#f6c945";
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -5);
  ctx.lineTo(-1, 0);
  ctx.lineTo(-4, 5);
  ctx.fill();
  ctx.restore();
}

registerHudWidget((ctx, state) => {
  state.uiHitboxes.questTracker = [];
  // A textbox stops the clock the notices run on, and its choices use this
  // side of the screen.
  if (Dialogue.active) return;
  const used = renderQuestToasts(ctx, state);
  if (activeQuests(state).length || storyLead(state)) renderQuestTracker(ctx, state, QUEST_COLUMN.y + used);
});

// The heading opens the log; a quest shows the way to it.
registerUpdater((state) => {
  if (!Input.clickPos || state.placingItem || state.fishing.active || state.storePrompt || state.contextMenu) return;
  const hit = uiHitAt(state.uiHitboxes.questTracker || [], Input.clickPos);
  if (!hit) return;
  Input.clickPos = null;
  if (hit.toggle) {
    state.questTrackerClosed = !state.questTrackerClosed;
    playSound("menu_move");
  } else if (hit.quest) questPathClicked(state, hit.quest);
  else openMenuTab(state, "quests");
});

// --- the Quests tab --------------------------------------------------------

const QUEST_LIST_ROW_H = 21;
const QUEST_LIST_W = 252;

// Section headings and quests, flattened. Only quests can be selected.
function questListRows(state) {
  const tracked = trackedQuest(state);
  const active = activeQuests(state).sort((a, b) => (tracked && b.quest === tracked.quest) - (tracked && a.quest === tracked.quest));
  const available = availableQuests(state).map((quest) => ({ quest }))
    .concat(questLog(state).board.offers.map((quest) => ({ quest })));
  const done = QUESTS.filter((q) => isQuestDone(state, q.id)).map((quest) => ({ quest }));
  const bounties = questLog(state).board.done;
  const section = (label, status, list, empty) => [
    { heading: `${label} (${list.length})` },
    ...(list.length ? list.map((entry) => ({ ...entry, status })) : [{ note: empty }]),
  ];
  return [
    ...section("Active", "active", active, "Nothing in hand."),
    ...section("Available", "available", available, "Nobody needs anything. Suspicious."),
    ...section("Completed", "done", done, "Nothing yet."),
    ...(bounties ? [{ note: `Bounties fulfilled: ${bounties}` }] : []),
  ];
}

function questListRoom(h) {
  return Math.floor(h / QUEST_LIST_ROW_H);
}

function updateQuestTab(state) {
  const rows = questListRows(state);
  const picks = rows.filter((r) => r.quest);
  const room = questListRoom(canvas.height - 220); // mirrors renderMenu's call
  const maxScroll = Math.max(0, rows.length - room);
  let scroll = state.questScroll || 0;
  state.menuCursor = Math.max(0, Math.min(state.menuCursor, picks.length - 1));
  if (Input.wasPressed("ArrowDown")) state.menuCursor = Math.min(state.menuCursor + 1, picks.length - 1);
  if (Input.wasPressed("ArrowUp")) state.menuCursor = Math.max(state.menuCursor - 1, 0);
  const selected = picks[state.menuCursor];
  // Follows the cursor when it moves (including the reset on opening the tab),
  // so a wheel scroll isn't snapped straight back.
  if (state.menuCursor !== state.questLastCursor) {
    state.questLastCursor = state.menuCursor;
    const at = rows.indexOf(selected);
    if (state.menuCursor === 0) scroll = 0;
    else if (at < scroll) scroll = at;
    else if (at >= scroll + room) scroll = at - room + 1;
    state.questAbandonArmed = null;
  }
  if (Input.wheelDelta) {
    scroll += Input.wheelDelta > 0 ? 1 : -1;
    Input.wheelDelta = 0;
  }
  state.questScroll = Math.max(0, Math.min(scroll, maxScroll));

  const hit = (key) => Input.clickPos && (state.uiHitboxes[key] || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
  const rowHit = hit("questRows");
  if (rowHit) {
    state.menuCursor = rowHit.idx;
    state.questAbandonArmed = null;
  }
  const active = selected && selected.status === "active";
  if (active && (Input.confirmPressed() || hit("questTrack"))) {
    trackQuest(state, selected.quest.id);
    state.menuCursor = 0; // the tracked quest is listed first
    playSound("menu_select");
  }
  if (selected && selected.status !== "done" && (Input.wasPressed("KeyG") || hit("questPath"))) {
    Input.clickPos = null;
    state.mode = "OVERWORLD";
    questPathClicked(state, selected.quest);
    return;
  }
  if (active && selected.quest.type !== "main" && (Input.wasPressed("Backspace") || Input.wasPressed("Delete") || hit("questAbandon"))) {
    if (state.questAbandonArmed === selected.quest.id) {
      abandonQuest(state, selected.quest.id);
      state.questAbandonArmed = null;
    } else {
      state.questAbandonArmed = selected.quest.id;
    }
  }
  Input.clickPos = null;
}

function renderQuestTab(ctx, state, x, y, w, h) {
  const rows = questListRows(state);
  const picks = rows.filter((r) => r.quest);
  const room = questListRoom(h);
  const scroll = Math.max(0, Math.min(state.questScroll || 0, rows.length - room));
  const tracked = trackedQuest(state);
  state.uiHitboxes.questRows = [];

  rows.slice(scroll, scroll + room).forEach((row, i) => {
    const ry = y + i * QUEST_LIST_ROW_H;
    if (row.heading) {
      ctx.fillStyle = "#e8c97a";
      ctx.font = "bold 13px 'Segoe UI', sans-serif";
      ctx.fillText(row.heading, x, ry + 15);
      ctx.fillStyle = "rgba(232,201,122,0.3)";
      ctx.fillRect(x, ry + 19, QUEST_LIST_W, 1);
      return;
    }
    if (row.note) {
      ctx.fillStyle = "#8a9a8a";
      ctx.font = "12px 'Segoe UI', sans-serif";
      ctx.fillText(row.note, x + 8, ry + 15);
      return;
    }
    const idx = picks.indexOf(row);
    const selected = idx === state.menuCursor;
    if (selected) {
      ctx.fillStyle = "rgba(232,201,122,0.16)";
      ctx.fillRect(x, ry + 1, QUEST_LIST_W, QUEST_LIST_ROW_H - 2);
      ctx.fillStyle = "#e8c97a";
      ctx.fillRect(x, ry + 1, 3, QUEST_LIST_ROW_H - 2);
    }
    const ready = row.status === "active" && isQuestReady(state, row.quest, row.rec);
    const glyph = row.status === "available" ? "!" : row.status === "active" ? "?" : null;
    if (glyph) {
      drawQuestGlyph(ctx, glyph, x + 15, ry + 18, row.status === "available" || ready ? "#f6c945" : "#8a9a8a", 2);
    } else {
      ctx.fillStyle = "#7cd68a";
      for (const [dx, dy] of [[8, 9], [10, 11], [12, 13], [14, 11], [16, 9], [18, 7]]) ctx.fillRect(x + dx, ry + dy, 3, 3);
    }
    const isTracked = row.status === "active" && row.quest === tracked.quest;
    ctx.fillStyle = selected ? "#f6d97a" : row.status === "done" ? "#9aa89a" : QUEST_KINDS[row.quest.type].color;
    ctx.font = "13px 'Segoe UI', sans-serif";
    ctx.fillText(fitQuestText(ctx, row.quest.title, QUEST_LIST_W - 28 - (isTracked ? 56 : 4)), x + 27, ry + 15);
    if (isTracked) {
      ctx.fillStyle = "#7cd68a";
      ctx.font = "10px 'Segoe UI', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText("tracked", x + QUEST_LIST_W - 4, ry + 14);
      ctx.textAlign = "left";
    }
    state.uiHitboxes.questRows.push({ idx, x, y: ry, w: QUEST_LIST_W, h: QUEST_LIST_ROW_H });
  });

  const barX = x + QUEST_LIST_W + 5;
  if (rows.length > room) {
    ctx.fillStyle = "rgba(232,201,122,0.15)";
    ctx.fillRect(barX, y, 3, h);
    ctx.fillStyle = "rgba(232,201,122,0.7)";
    ctx.fillRect(barX, y + (h * scroll) / rows.length, 3, (h * room) / rows.length);
  }

  renderQuestDetails(ctx, state, picks[state.menuCursor], x + QUEST_LIST_W + 20, y, w - QUEST_LIST_W - 20, h);
}

function renderQuestDetails(ctx, state, row, x, y, w, h) {
  state.uiHitboxes.questTrack = [];
  state.uiHitboxes.questPath = [];
  state.uiHitboxes.questAbandon = [];
  ctx.fillStyle = "rgba(20,28,20,0.5)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(232,201,122,0.4)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);
  if (!row) return;
  const { quest, rec, status } = row;
  const px = x + 16, pw = w - 32;
  let ty = y + 28;

  ctx.fillStyle = "#e8c97a";
  ctx.font = "bold 17px 'Segoe UI', sans-serif";
  ctx.fillText(fitQuestText(ctx, quest.title, pw), px, ty);
  ty += 18;
  const kind = QUEST_KINDS[quest.type];
  ctx.fillStyle = kind.color;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(kind.label, px, ty);
  const kindW = ctx.measureText(kind.label).width;
  ctx.fillStyle = status !== "done" && quest.level > state.player.level + 2 ? "#e88a5a" : "#9aa89a";
  ctx.fillText(`Level ${quest.level}`, px + kindW + 14, ty);
  ty += 24;

  ctx.fillStyle = "#dfe5dc";
  ctx.font = "13px 'Segoe UI', sans-serif";
  ty += wrapText(ctx, status === "done" && quest.recap ? quest.recap : quest.summary, px, ty, pw, 18) * 18 + 10;

  ctx.fillStyle = "#e8c97a";
  ctx.font = "bold 13px 'Segoe UI', sans-serif";
  ctx.fillText("Objectives", px, ty);
  ty += 20;
  ctx.font = "13px 'Segoe UI', sans-serif";
  let stepRoom = 2;
  quest.objectives.forEach((o, i) => {
    const need = objectiveNeed(o);
    const n = status === "done" ? need : status === "active" ? objectiveProgress(state, quest, rec, i) : 0;
    const done = n >= need;
    ctx.strokeStyle = done ? "#7cd68a" : "#8a9a8a";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 1, ty - 10, 10, 10);
    if (done) {
      ctx.fillStyle = "#7cd68a";
      ctx.fillRect(px + 4, ty - 7, 4, 4);
    }
    ctx.fillStyle = done ? "#7cd68a" : "#f2f2ec";
    ctx.fillText(fitQuestText(ctx, objectiveLabel(o), pw - 70), px + 20, ty);
    if (need > 1) {
      ctx.textAlign = "right";
      ctx.fillText(status === "available" ? `x${need}` : `${n}/${need}`, px + pw, ty);
      ctx.textAlign = "left";
    }
    ty += 18;
    if (done || status !== "active") return;
    ctx.fillStyle = "#8ec9e8";
    for (const line of makingLines(state, o).slice(0, stepRoom)) {
      stepRoom -= 1;
      ctx.fillText(fitQuestText(ctx, line, pw - 32), px + 32, ty - 1);
      ty += 17;
    }
  });
  ty += 4;

  const where = status === "available"
    ? `Offered by ${questGiverName(quest.giver)}${(questNpc(quest.giver) || {}).where || ""}.`
    : status === "active"
    ? `${isQuestReady(state, quest, rec) ? "Return to" : "Hand in to"} ${questGiverName(questTurnIn(quest))}.`
    : "";
  if (where) {
    ctx.fillStyle = status === "active" && isQuestReady(state, quest, rec) ? "#f6c945" : "#9aa89a";
    ctx.fillText(where, px, ty);
    ty += 22;
  }

  renderQuestRewards(ctx, quest, px, ty, pw, status === "done");
  if (status !== "done") renderQuestButtons(ctx, state, quest, status, px, y + h - 40, pw);
}

function renderQuestRewards(ctx, quest, x, y, w, given) {
  ctx.fillStyle = "#e8c97a";
  ctx.font = "bold 13px 'Segoe UI', sans-serif";
  ctx.fillText(given ? "Rewarded" : "Rewards", x, y);
  const { gold = 0, exp = 0, items = {}, gear = null } = quest.rewards || {};
  const tiles = [];
  if (gold) tiles.push({ label: `${gold}`, draw: (cx, cy) => drawItemIcon(ctx, "gold", cx, cy, 24) });
  if (exp) tiles.push({ label: `${exp}`, draw: (cx, cy) => {
    ctx.fillStyle = "#b79be8";
    ctx.font = "bold 12px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("EXP", cx, cy + 4);
    ctx.textAlign = "left";
  } });
  for (const [id, qty] of Object.entries(items)) {
    if (ITEMS[id]) tiles.push({ label: `x${qty}`, draw: (cx, cy) => drawItemIcon(ctx, id, cx, cy, 24) });
  }
  if (gear) {
    const rarity = questRarity(gear.rarity);
    tiles.push({ label: rarity.label, color: rarity.color, draw: (cx, cy) => drawQuestGlyph(ctx, "?", cx, cy + 9, rarity.color, 2) });
  }
  const size = 38, step = Math.min(56, w / tiles.length);
  tiles.forEach((tile, i) => {
    const tx = x + i * step, ty = y + 10;
    ctx.fillStyle = "rgba(10,14,12,0.7)";
    ctx.fillRect(tx, ty, size, size);
    ctx.strokeStyle = tile.color || "rgba(199,167,95,0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tx, ty, size, size);
    tile.draw(tx + size / 2, ty + size / 2);
    ctx.fillStyle = tile.color || "#f2f2ec";
    ctx.font = "11px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(tile.label, tx + size / 2, ty + size + 14);
    ctx.textAlign = "left";
  });
}

function renderQuestButtons(ctx, state, quest, status, x, y, w) {
  const button = (key, bx, bw, label, color) => {
    ctx.fillStyle = "rgba(10,14,12,0.7)";
    ctx.fillRect(bx, y, bw, 28);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, y, bw, 28);
    ctx.fillStyle = color;
    ctx.font = "12px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, bx + bw / 2, y + 18);
    ctx.textAlign = "left";
    state.uiHitboxes[key].push({ x: bx, y, w: bw, h: 28 });
  };
  const bw = (w - 16) / 3;
  const path = !isQuestPathShown(state, quest.id) ? "Show path (G)" : isAutoNavigating(state) ? "Stop walking (G)" : "Walk there (G)";
  button("questPath", x, bw, path, "#ffd76a");
  if (status !== "active") return;
  const isTracked = trackedQuest(state).quest === quest;
  button("questTrack", x + bw + 8, bw, isTracked ? "Tracked" : "Track (Enter)", isTracked ? "#7cd68a" : "#e8c97a");
  if (quest.type !== "main") {
    const armed = state.questAbandonArmed === quest.id;
    button("questAbandon", x + (bw + 8) * 2, bw, armed ? "Sure? Again" : "Abandon", armed ? "#e88a5a" : "#9aa89a");
  }
}

registerMenuTab({
  id: "quests",
  label: "Quests",
  order: 25,
  hotkey: "KeyJ",
  hint: "Up / Down browse   G show path   Enter track   Del abandon",
  update: updateQuestTab,
  render: renderQuestTab,
});
