// ---------------------------------------------------------------------------
// Full-screen views outside the world: title, class select, intro, endings
// ---------------------------------------------------------------------------

function titleOptions() {
  const saves = listSaves();
  return [
    ...saves.map((save, i) => ({ label: `${i === 0 ? "Continue" : "Load"} - ${describeSave(save)}`, save })),
    { label: "New Game", action: "new" },
    { label: "How to Play", action: "help" },
  ];
}

function updateTitle() {
  const options = titleOptions();
  state.titleCursor = Math.min(state.titleCursor, options.length - 1);
  if (Input.wasPressed("ArrowUp") || Input.wasPressed("KeyW")) {
    state.titleCursor = (state.titleCursor - 1 + options.length) % options.length;
  }
  if (Input.wasPressed("ArrowDown") || Input.wasPressed("KeyS")) {
    state.titleCursor = (state.titleCursor + 1) % options.length;
  }
  let chosen = Input.confirmPressed() ? options[state.titleCursor] : null;
  if (Input.clickPos) {
    const hit = (state.uiHitboxes.titleOptions || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (hit) chosen = options[hit.idx];
  }
  if (!chosen) return;
  if (chosen.save) {
    resetRun();
    const loaded = loadGame(chosen.save);
    if (loaded) {
      state = loaded;
      state.mode = "OVERWORLD";
    }
  } else if (chosen.action === "new") {
    resetRun();
    state = createInitialState();
    state.mode = "CLASS_SELECT";
  } else {
    state.mode = "INTRO";
    Dialogue.show(HOW_TO_PLAY_TEXT, { onComplete: () => { state.mode = "TITLE"; } });
  }
}

function updateClassSelect() {
  const ids = Object.keys(CLASSES);
  if (Input.cancelPressed()) {
    state.mode = "TITLE";
    return;
  }
  if (Input.wasPressed("ArrowUp") || Input.wasPressed("KeyW") || Input.wasPressed("ArrowLeft") || Input.wasPressed("KeyA")) {
    state.classCursor = (state.classCursor - 1 + ids.length) % ids.length;
  }
  if (Input.wasPressed("ArrowDown") || Input.wasPressed("KeyS") || Input.wasPressed("ArrowRight") || Input.wasPressed("KeyD")) {
    state.classCursor = (state.classCursor + 1) % ids.length;
  }
  let chosen = Input.confirmPressed() ? ids[state.classCursor] : null;
  if (Input.clickPos) {
    const hit = (state.uiHitboxes.classOptions || []).find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
    if (hit) chosen = ids[hit.idx];
  }
  if (chosen) beginAdventure(chosen);
}

function beginAdventure(classId) {
  applyClass(state, classId);
  GameEvents.emit("newGame", state);
  state.mode = "INTRO";
  Dialogue.show(INTRO_TEXT, { onComplete: () => { state.mode = "OVERWORLD"; } });
}

function applyClass(state, classId) {
  const def = CLASSES[classId];
  const p = state.player;
  p.class = classId;
  p.baseMaxHp = def.maxHp;
  p.baseMaxMp = def.maxMp;
  p.baseAtk = def.atk;
  p.baseDef = def.def;
  syncDerivedStats(p);
  p.hp = p.maxHp;
  p.mp = p.maxMp;
  addItem(state, def.weapon, 1);
  p.weapon = def.weapon;
  def.hotbar.forEach((skillId, i) => { p.hotbar[i] = skillId; });
}

// Dying costs a tenth of the gold on hand and wakes the player at home (or at
// the current location's own respawn point) - progress is never lost.
const DEATH_GOLD_LOSS = 0.1;

function updateGameOver() {
  if (Input.confirmPressed() || Input.clickPos) respawnPlayer(state);
}

function respawnPlayer(state) {
  const p = state.player;
  p.gold -= Math.floor(p.gold * DEATH_GOLD_LOSS);
  p.hp = Math.ceil(p.maxHp * 0.6);
  p.mp = Math.ceil(p.maxMp * 0.6);
  p.hunger = Math.max(p.hunger, 40);
  p.thirst = Math.max(p.thirst, 40);
  clearStatuses(p);
  p.crouching = false;
  state.mode = "OVERWORLD";
  for (const m of state.monsters) {
    m.alert = false;
    if (!m.isBoss) continue;
    m.currentHp = m.enemy.hp;
  }
  state.monsters = state.monsters.filter((m) => !m.summoned);
  const spot = currentLocation(state).respawn;
  if (spot) travelTo(state, state.location, spot.x, spot.y, "down");
  else travelTo(state, "home", 2, 6, "down");
  flashWorld(state, "You wake with a start, lighter in the purse but alive.", 2600);
}

function renderIntroBackdrop() {
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, "#1f3d2a");
  grad.addColorStop(1, "#0e1510");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function renderTitle() {
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, "#0e1a12");
  grad.addColorStop(1, "#1f3d2a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.textAlign = "center";
  ctx.fillStyle = "#e8c97a";
  ctx.font = "bold 40px 'Segoe UI', sans-serif";
  ctx.fillText("The Whispering Wood", canvas.width / 2, 160);

  ctx.fillStyle = "#cfd8cf";
  ctx.font = "16px 'Segoe UI', sans-serif";
  ctx.fillText("You didn't choose this world. It chose you.", canvas.width / 2, 200);

  state.uiHitboxes.titleOptions = [];
  titleOptions().forEach((opt, i) => {
    const y = 290 + i * 38;
    ctx.fillStyle = i === state.titleCursor ? "#e8c97a" : "#f2f2ec";
    ctx.font = "20px 'Segoe UI', sans-serif";
    const text = (i === state.titleCursor ? "> " : "") + opt.label;
    ctx.fillText(text, canvas.width / 2, y);
    const w = ctx.measureText(text).width;
    state.uiHitboxes.titleOptions.push({ idx: i, x: canvas.width / 2 - w / 2 - 12, y: y - 24, w: w + 24, h: 34 });
  });

  ctx.fillStyle = "#8a9a8a";
  ctx.font = "13px 'Segoe UI', sans-serif";
  ctx.fillText("Arrow keys to choose - Enter / Space to select", canvas.width / 2, canvas.height - 30);
  ctx.textAlign = "left";
}

function renderClassSelect() {
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, "#0e1a12");
  grad.addColorStop(1, "#1f3d2a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.textAlign = "center";
  ctx.fillStyle = "#e8c97a";
  ctx.font = "bold 30px 'Segoe UI', sans-serif";
  ctx.fillText("Choose Your Path", canvas.width / 2, 130);

  const defs = Object.values(CLASSES);
  const rowH = Math.min(110, 340 / defs.length);
  state.uiHitboxes.classOptions = [];
  defs.forEach((opt, i) => {
    const y = 210 + i * rowH;
    ctx.fillStyle = i === state.classCursor ? "#e8c97a" : "#f2f2ec";
    ctx.font = "24px 'Segoe UI', sans-serif";
    ctx.fillText((i === state.classCursor ? "> " : "") + opt.name, canvas.width / 2, y);
    ctx.fillStyle = "#cfd8cf";
    ctx.font = "14px 'Segoe UI', sans-serif";
    wrapText(ctx, opt.blurb, canvas.width / 2, y + 28, 440, 18);
    state.uiHitboxes.classOptions.push({ idx: i, x: 160, y: y - 28, w: 480, h: rowH - 8 });
  });

  ctx.fillStyle = "#8a9a8a";
  ctx.font = "13px 'Segoe UI', sans-serif";
  ctx.fillText("Arrow keys to choose - Enter / Space to confirm", canvas.width / 2, canvas.height - 30);
  ctx.textAlign = "left";
}

function renderGameOver() {
  const lost = Math.floor(state.player.gold * DEATH_GOLD_LOSS);
  const lines = lost > 0 ? [...GAMEOVER_TEXT, "", `You will drop ${lost} gold.`] : GAMEOVER_TEXT;
  renderEndScreen("You Perished", lines, "#3d1414", "#c94f4f", "Press Enter / Space to wake up");
}

function renderEndScreen(title, lines, bg, accent, prompt) {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.fillStyle = accent;
  ctx.font = "bold 36px 'Segoe UI', sans-serif";
  ctx.fillText(title, canvas.width / 2, 140);

  ctx.fillStyle = "#f2f2ec";
  ctx.font = "16px 'Segoe UI', sans-serif";
  lines.forEach((line, i) => ctx.fillText(line, canvas.width / 2, 210 + i * 28));

  ctx.fillStyle = "#cfd8cf";
  ctx.font = "14px 'Segoe UI', sans-serif";
  ctx.fillText(prompt, canvas.width / 2, canvas.height - 40);
  ctx.textAlign = "left";
}

