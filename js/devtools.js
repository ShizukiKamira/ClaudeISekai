// ---------------------------------------------------------------------------
// Dev mode: a tab of testing tools in the menu while the "Dev mode" setting is
// on. Hands out items and gear, sets HP, MP, hunger and thirst, gives levels
// and points, and changes the time, the weather, the place and the monsters.
// ---------------------------------------------------------------------------

const DEV_PAGES = [["items", "Items"], ["player", "Player"], ["world", "World"]];
const DEV_CHEATS = {
  god: "Nothing can hurt me",
  oneHit: "One hit kills",
  freeSkills: "Skills cost nothing and are always ready",
  noNeeds: "No hunger or thirst",
};
const DEV_VITALS = [["hp", "HP", "maxHp", "#4caf50"], ["mp", "MP", "maxMp", "#4f8dae"], ["hunger", "Hunger", null, "#c98a3a"], ["thirst", "Thirst", null, "#4fa3d8"]];
const DEV_TIMES = [["Morning", 0], ["Noon", DAY_LENGTH / 2], ["Dusk", DAY_LENGTH - 12], ["Midnight", DAY_LENGTH + NIGHT_LENGTH / 2]];

const devCheats = {};
const devUi = { page: "items", category: 0, cursor: 0, rarity: "rare", slot: "any", species: "goblin", rank: "normal", drag: null };

function devCheat(name) {
  return GameSettings.devMode && !!devCheats[name];
}

function devItemLayout() {
  return { key: "devItems", x: 90, y: 158, cols: 6, rows: 6, size: 50, gap: 7 };
}

function devItems() {
  const category = ITEM_CATEGORIES[devUi.category].id;
  return Object.keys(ITEMS).filter((id) => !gearSpecs[id] && inCategory(id, category)).map((item) => ({ item, qty: 1 }));
}

function devGive(state, item, qty) {
  addItem(state, item, qty);
  playSound("coin");
  flashMenu(state, `Added ${qty > 1 ? `${qty} ` : ""}${ITEMS[item].name}.`);
}

function devGiveGear(state) {
  const item = createGearItem({ rarity: devUi.rarity, ...(devUi.slot !== "any" && { slot: devUi.slot }) });
  devGive(state, item, 1);
  devUi.made = item;
}

function devLevelUp(state, levels) {
  const p = state.player;
  for (let i = 0; i < levels; i++) {
    p.exp = p.expToNext;
    grantExp(state, 0);
  }
}

function devRefill(state) {
  const p = state.player;
  Object.assign(p, { hp: p.maxHp, mp: p.maxMp, hunger: HUNGER_MAX, thirst: THIRST_MAX, skillCooldowns: {} });
  clearStatuses(p);
}

// Where one arrives in a place, taken from any way that leads there.
function devArrival(id) {
  for (const loc of Object.values(LOCATIONS)) {
    const door = (loc.portals || []).find((d) => d.to === id);
    if (door) return door;
  }
  return null;
}

function devTravel(state, id) {
  const door = devArrival(id);
  if (!door || id === state.location) return;
  state.mode = "OVERWORLD";
  travelTo(state, id, door.toX, door.toY, door.toDir || "up");
}

function devSpawn(state) {
  const p = state.player;
  for (let r = 3; r < 7; r++) {
    for (let i = 0; i < 16; i++) {
      const x = p.tileX + Math.round(Math.cos(i * 0.39) * r), y = p.tileY + Math.round(Math.sin(i * 0.39) * r);
      if (!isWalkable(state.map, x, y) || isBlockedByEntity(state, x, y)) continue;
      spawnFieldMonster(state, x, y, devUi.species, { rank: devUi.rank, level: p.level });
      return flashMenu(state, `A ${devUi.rank === "elite" ? "strong " : ""}${ENEMIES[devUi.species].name} is waiting outside.`);
    }
  }
  flashMenu(state, "No room for one here.");
}

// --- widgets: each notes what a press on it runs ---------------------------

function devButton(ctx, state, label, x, y, w, run, { lit = false, h = 24, tone = "#c7a75f" } = {}) {
  const box = { x, y, w, h, run };
  const over = pointInRect(Input.mousePos.x, Input.mousePos.y, box);
  ctx.fillStyle = lit ? "rgba(124,214,138,0.32)" : over ? "rgba(232,201,122,0.26)" : "rgba(20,28,20,0.9)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = lit ? "#7cd68a" : tone;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = "#f2f2ec";
  ctx.textAlign = "center";
  drawFitted(ctx, label, x + w / 2, y + h / 2 + 4, w - 8, 12);
  ctx.textAlign = "left";
  state.uiHitboxes.devButtons.push(box);
}

function devHeading(ctx, text, x, y) {
  ctx.fillStyle = "#e8c97a";
  drawFitted(ctx, text, x, y, 300, 13, "bold");
}

// A row of buttons, one of them lit.
function devChoice(ctx, state, options, current, x, y, w, pick) {
  const gap = 5, bw = (w - gap * (options.length - 1)) / options.length;
  options.forEach(([id, label]) => {
    devButton(ctx, state, label, x, y, bw, () => pick(id), { lit: id === current });
    x += bw + gap;
  });
}

// "< Goblin >"
function devPicker(ctx, state, ids, current, label, x, y, w, pick) {
  const step = (by) => () => pick(ids[(ids.indexOf(current) + by + ids.length) % ids.length]);
  devButton(ctx, state, "<", x, y, 24, step(-1));
  devButton(ctx, state, ">", x + w - 24, y, 24, step(1));
  ctx.textAlign = "center";
  ctx.fillStyle = "#f2f2ec";
  drawFitted(ctx, label, x + w / 2, y + 16, w - 56, 13, "bold");
  ctx.textAlign = "left";
}

// --- pages -----------------------------------------------------------------

function renderDevItems(ctx, state) {
  const layout = devItemLayout(), items = devItems();
  drawFilterTabs(ctx, state, "devCategoryTabs", ITEM_CATEGORIES.map((c) => c.label), devUi.category, 90, 126, 348, 24);
  renderItemGrid(ctx, state, layout, items, devUi.cursor);
  const x = 456, w = 254, picked = items[Math.min(devUi.cursor, items.length - 1)];
  if (picked) {
    renderItemCard(ctx, state, picked.item, x, 126, w, 206);
    [1, 10, 100].forEach((n, i) => devButton(ctx, state, `Give ${n}`, x + i * 86, 340, 82, () => devGive(state, picked.item, n)));
  }
  devHeading(ctx, "Make a piece of gear", x, 386);
  devPicker(ctx, state, Object.keys(RARITIES), devUi.rarity, RARITIES[devUi.rarity].label, x, 394, w, (id) => { devUi.rarity = id; });
  const slots = ["any", ...EQUIP_SLOTS.map((s) => s.id)];
  devPicker(ctx, state, slots, devUi.slot, devUi.slot === "any" ? "Any slot" : EQUIP_SLOTS.find((s) => s.id === devUi.slot).label, x, 423, w, (id) => { devUi.slot = id; });
  devButton(ctx, state, `Make one (level ${state.player.level})`, x, 453, w, () => devGiveGear(state), { tone: "#7cd68a", h: 27 });
  if (devUi.made && ITEMS[devUi.made]) {
    ctx.fillStyle = rarityOf(devUi.made).color;
    drawFitted(ctx, `Last: ${ITEMS[devUi.made].name}`, x, 498, w, 11);
  }
}

function renderDevPlayer(ctx, state) {
  const p = state.player, x = 90, w = 300;
  devHeading(ctx, "Drag to set", x, 140);
  state.uiHitboxes.devTracks = DEV_VITALS.map(([key, label, max], i) => {
    const y = 150 + i * 32, top = max ? p[max] : 100;
    const track = { key, top, x: x + 58, y, w: 168, h: 24 };
    ctx.fillStyle = "#f2f2ec";
    drawFitted(ctx, label, x, y + 16, 54, 12);
    drawSlider(ctx, track, p[key] / top, devUi.drag === key, false);
    ctx.fillStyle = "#cfd8cf";
    drawFitted(ctx, `${Math.round(p[key])}/${top}`, x + 234, y + 16, 66, 12);
    return track;
  });
  devButton(ctx, state, "Fill everything and cure", x, 284, w, () => devRefill(state), { tone: "#7cd68a" });
  devHeading(ctx, "Cheats", x, 332);
  Object.entries(DEV_CHEATS).forEach(([id, label], i) => {
    devButton(ctx, state, `${label}: ${devCheats[id] ? "on" : "off"}`, x, 342 + i * 29, w, () => { devCheats[id] = !devCheats[id]; }, { lit: devCheats[id] });
  });

  const rx = 412, rw = 298;
  devHeading(ctx, "Give yourself", rx, 140);
  const rows = [
    [`Level ${p.level}`, [["+1", () => devLevelUp(state, 1)], ["+5", () => devLevelUp(state, 5)]]],
    [`Attribute points ${p.statPoints}`, [["+5", () => { p.statPoints += 5; }], ["+25", () => { p.statPoints += 25; }]]],
    [`Talent points ${p.talentPoints}`, [1, 5].map((n) => [`+${n}`, () => { p.bonusTalentPoints = (p.bonusTalentPoints || 0) + n; syncTalentPoints(p); }])],
    [`Gold ${p.gold}`, [["+100", () => addItem(state, "gold", 100)], ["+10,000", () => addItem(state, "gold", 10000)]]],
    [`Butchering ${butcherLevel(state)}`, [["+1", () => { state.butchery = BUTCHER_LEVELS[Math.min(BUTCHER_LEVELS.length - 1, butcherLevel(state) + 1)]; }], ["0", () => { state.butchery = 0; }]]],
    ...ATTRIBUTES.map((a) => [`${a.label} ${attributePoints(p, a.id)}`, [["-1", -1], ["+1", 1], ["+10", 10]].map(([label, n]) => [label, () => {
      p[a.key] = Math.max(0, (p[a.key] || 0) + n);
      syncDerivedStats(p);
    }])]),
  ];
  rows.forEach(([label, buttons], i) => {
    const y = 150 + i * 32;
    ctx.fillStyle = "#f2f2ec";
    drawFitted(ctx, label, rx, y + 16, 136, 12);
    const bw = 152 / buttons.length;
    buttons.forEach(([text, run], b) => devButton(ctx, state, text, rx + 146 + b * bw, y, bw - 5, run));
  });
}

function renderDevWorld(ctx, state) {
  const x = 90, w = 620;
  devHeading(ctx, "Time of day", x, 140);
  devChoice(ctx, state, DEV_TIMES.map(([label, step]) => [step, label]), null, x, 148, w, (step) => { state.turnCount += (CYCLE_LENGTH - (state.turnCount % CYCLE_LENGTH) + step) % CYCLE_LENGTH; });
  devHeading(ctx, "Weather", x, 196);
  devChoice(ctx, state, [["clear", "Clear"], ["rain", "Rain"], ["storm", "Storm"]], weatherOf(state).kind, x, 204, w, (kind) => setWeather(state, kind, 200));
  devHeading(ctx, "Go to", x, 252);
  const places = Object.keys(LOCATIONS).filter(devArrival), bw = (w - 15) / 4;
  places.forEach((id, i) => devButton(ctx, state, LOCATIONS[id].name, x + (i % 4) * (bw + 5), 260 + Math.floor(i / 4) * 29, bw, () => devTravel(state, id), { lit: id === state.location }));

  devHeading(ctx, "Monsters", x, 344);
  const species = Object.keys(ENEMIES).filter((id) => !BOSSES[id]);
  devPicker(ctx, state, species, devUi.species, ENEMIES[devUi.species].name, x, 352, 200, (id) => { devUi.species = id; });
  devChoice(ctx, state, [["normal", "Normal"], ["elite", "Elite"]], devUi.rank, x + 210, 352, 180, (id) => { devUi.rank = id; });
  devButton(ctx, state, "Put one near me", x + 400, 352, 220, () => devSpawn(state), { tone: "#7cd68a" });
  devButton(ctx, state, "Remove every monster here, bosses aside", x, 384, 390, () => { state.monsters = state.monsters.filter((m) => m.isBoss); });

  devHeading(ctx, "Quests", x, 434);
  const tracked = trackedQuest(state);
  devButton(ctx, state, tracked ? `Finish "${tracked.quest.title}" and take the reward` : "No quest is being tracked", x, 442, 390, () => { if (tracked) completeQuest(state, tracked.quest.id, { force: true }); });
}

// --- the tab ---------------------------------------------------------------

function updateDevTab(state) {
  const tracks = state.uiHitboxes.devTracks || [];
  const grabbed = devUi.page === "player" && uiHitAt(tracks, Input.mouseDownPos);
  if (grabbed && Input.mouseIsDown) devUi.drag = grabbed.key;
  if (devUi.drag) {
    const track = tracks.find((t) => t.key === devUi.drag);
    if (track) state.player[track.key] = Math.max(track.key === "hp" ? 1 : 0, Math.round(sliderValueAt({ x: track.x + 8, w: track.w - 16 }, Input.mousePos.x) * track.top));
    if (!Input.mouseIsDown) devUi.drag = null;
    Input.mouseDownPos = null;
    Input.clickPos = null;
    return;
  }

  const button = uiHitAt(state.uiHitboxes.devButtons || [], Input.clickPos);
  if (button) {
    Input.clickPos = null;
    playSound("menu_select");
    button.run();
    return;
  }
  if (devUi.page === "items") {
    const layout = devItemLayout();
    const tab = pickFilterTab(state, "devCategoryTabs", devUi.category, ITEM_CATEGORIES.length);
    if (tab !== null) {
      Object.assign(devUi, { category: tab, cursor: 0 });
      resetGrid(state, layout);
    }
    const items = devItems(), { cursor, act } = updateItemGrid(state, layout, items, devUi.cursor);
    devUi.cursor = cursor;
    if (act >= 0) devGive(state, items[act].item, 1);
  }
  Input.clickPos = null;
}

function renderDevTab(ctx, state) {
  beginItemScreen(state);
  Object.assign(state.uiHitboxes, { devButtons: [], devTracks: [] });
  devChoice(ctx, state, DEV_PAGES, devUi.page, 90, 94, 300, (id) => { devUi.page = id; });
  ({ items: renderDevItems, player: renderDevPlayer, world: renderDevWorld })[devUi.page](ctx, state);
}

registerMenuTab({
  id: "dev",
  label: "Dev",
  order: 90,
  hotkey: "Backquote",
  hidden: () => !GameSettings.devMode,
  hint: "Testing tools",
  update: updateDevTab,
  render: renderDevTab,
});
