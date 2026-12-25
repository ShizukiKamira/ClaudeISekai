// ---------------------------------------------------------------------------
// In-world HUD: status box, status effects, boss bar and banners, hotbar
// bars, screen-edge warnings, context menu, event log
// ---------------------------------------------------------------------------

const HUD_PANEL = "rgba(10,14,12,0.82)";
const STATUS_BOX = { x: 8, y: 8, w: 222, h: 110 };

// Time as the HUD sees it. The game clock stops while a textbox is up, which
// would freeze a banner on screen; this one keeps going, but holds while some
// other screen covers the HUD, so nothing announced there goes by unseen.
let hudClock = 0;
let hudFrameAt = 0;
const hudNow = () => hudClock;

function renderHud() {
  const frameAt = performance.now();
  hudClock += Math.min(100, frameAt - hudFrameAt);
  hudFrameAt = frameAt;

  renderDangerEdges(ctx, state);
  renderStatusBox(ctx, state);
  renderEventLog(ctx, state);
  renderStatusEffects(ctx, state); // its tooltip lies over the log

  const boss = activeBoss(state);
  if (boss) renderBossBar(ctx, boss);
  renderBanners(ctx, state, !!boss);
  renderWorldFlash(ctx, state);

  // The hotbar cluster sits low enough on screen to overlap the dialogue
  // textbox (e.g. a forage result) - hide it while text is up so there's
  // nothing to read through.
  if (!Dialogue.active) {
    renderHotbar(ctx, state);
    if (state.placingItem) renderPlacingBar(ctx, state);
    else {
      renderStarterHint(ctx, state);
      renderExpBar(ctx, state);
    }
  }
  renderStorePrompt(ctx, state, canvas.width, canvas.height);
  for (const fn of HUD_WIDGETS) fn(ctx, state);
  renderContextMenu(ctx, state);
}

// ---------------------------------------------------------------------------
// Meters that ease toward their value, leaving a pale "just lost" segment
// behind for a moment before it drains too
// ---------------------------------------------------------------------------

const METER_LAG_HOLD_MS = 420;
const hudMeters = new Map(); // key -> { owner, target, shown, lag, holdUntil }

function easeMeter(key, owner, target) {
  const now = performance.now();
  let m = hudMeters.get(key);
  if (!m || m.owner !== owner) {
    m = { owner, target, shown: target, lag: target, holdUntil: 0 };
    hudMeters.set(key, m);
  }
  // Only a fresh loss waits: poison ticking faster than the hold would
  // otherwise keep renewing it, and the trail would never drain.
  if (target < m.target && m.lag - m.target < 0.01) m.holdUntil = now + METER_LAG_HOLD_MS;
  m.target = target;
  m.shown += (target - m.shown) * Math.min(1, frameDt * 14);
  if (Math.abs(target - m.shown) < 0.002) m.shown = target;
  if (now > m.holdUntil) m.lag += (m.shown - m.lag) * Math.min(1, frameDt * 6);
  m.lag = Math.max(m.lag, m.shown);
  return m;
}

function drawMeter(ctx, x, y, w, h, meter, color, lagColor = "#f6e0a0") {
  const px = (ratio) => Math.round((w - 2) * uiClamp(ratio, 0, 1));
  ctx.fillStyle = "#0a0d0b";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#2a302b";
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  if (lagColor) {
    ctx.fillStyle = lagColor;
    ctx.fillRect(x + 1, y + 1, px(meter.lag), h - 2);
  }
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, y + 1, px(meter.shown), h - 2);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(x + 1, y + 1, px(meter.shown), Math.max(1, Math.floor(h / 4)));
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(x + 1, y + h - 1 - Math.max(1, Math.floor(h / 5)), px(meter.shown), Math.max(1, Math.floor(h / 5)));
}

// Small text over busy ground or a bar: a dark offset copy under the light one.
function drawHudText(ctx, text, x, y, color = UI_TEXT) {
  ctx.fillStyle = "rgba(0,0,0,0.85)";
  ctx.fillText(text, x + 1, y + 1);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

// ---------------------------------------------------------------------------
// Status box: portrait, level, HP/MP, gold, dash charges, unspent points
// ---------------------------------------------------------------------------

function shortNumber(n) {
  return n >= 100000 ? `${Math.floor(n / 1000)}k` : String(n);
}

// Points waiting to be spent, and the menu tab that spends them.
function unspentPointsHint(player) {
  if (player.statPoints > 0) return { text: `+${player.statPoints} stats`, tab: "profile" };
  if (player.talentPoints > 0) return { text: `+${player.talentPoints} talent${player.talentPoints > 1 ? "s" : ""}`, tab: "talents" };
  return null;
}

// Hunger and thirst. `effect` is what a low bar costs, `empty` an empty one.
const NEEDS = [
  {
    key: "hunger", label: "Hunger", max: HUNGER_MAX, color: "#c9853a", sprite: "meat", palette: { c: "#b5643a", l: "#e8a878", d: "#7a3f24", w: "#f2ead8" },
    effect: "HP and MP recover at half speed", empty: "you are starving and losing HP",
  },
  {
    key: "thirst", label: "Thirst", max: THIRST_MAX, color: "#4f9dc8", sprite: "drop", palette: { c: "#4f9dc8", l: "#d8f0fa", d: "#2f6a94" },
    effect: "you move more slowly", empty: "you are dehydrated and losing HP",
  },
];
let needsTip = null; // drawn with the status effects, over the log

function renderNeeds(ctx, state, x, y, w) {
  needsTip = null;
  NEEDS.forEach((need, i) => {
    const value = state.player[need.key], ry = y + i * 16;
    const low = value <= SURVIVAL_LOW, beat = low && Math.floor(performance.now() / 320) % 2 === 0;
    drawPixelSprite(ctx, UI_SPRITES[need.sprite], need.palette, x, ry - 2 - (beat ? 1 : 0), 2);
    ctx.textAlign = "left";
    ctx.font = `bold 10px ${UI_FONT}`;
    drawHudText(ctx, need.label, x + 21, ry + 10, low ? "#ffb39a" : "#cfd8cf");
    const bx = x + 60, bw = w - 60;
    drawMeter(ctx, bx, ry, bw, 13, easeMeter(need.key, state, value / need.max), beat ? "#d9483a" : need.color, null);
    if (low) {
      ctx.strokeStyle = beat ? "#ff8a70" : "#8a3a30";
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, ry + 0.5, bw - 1, 12);
    }
    ctx.textAlign = "center";
    drawHudText(ctx, `${Math.ceil(value)} / ${need.max}`, bx + bw / 2, ry + 10);
    if (pointInRect(Input.mousePos.x, Input.mousePos.y, { x, y: ry - 1, w, h: 15 })) {
      needsTip = value <= 0 ? `${need.label}: ${need.empty}` : low ? `${need.label} is low: ${need.effect}` : `${need.label}: below ${SURVIVAL_LOW}, ${need.effect}`;
    }
  });
}

function renderStatusBox(ctx, state) {
  const p = state.player;
  const { x, y, w, h } = STATUS_BOX;
  const cls = CLASSES[p.class];
  const hint = unspentPointsHint(p);
  state.uiHitboxes.hudButtons = [{ ...STATUS_BOX, run: (s) => openMenuTab(s, hint ? hint.tab : "profile") }];

  ctx.save();
  drawUiPanel(ctx, x, y, w, h, { fill: HUD_PANEL, corner: 8 });
  renderPortrait(ctx, x + 6, y + 6, 46, cls ? cls.color : "#4a5a4a");
  ctx.fillStyle = "#1a1208";
  ctx.fillRect(x + 9, y + 53, 40, 15);
  ctx.strokeStyle = UI_GOLD;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 9.5, y + 53.5, 39, 14);
  ctx.textAlign = "center";
  ctx.font = `bold 11px ${UI_FONT}`;
  ctx.fillStyle = "#f6d97a";
  ctx.fillText(`Lv ${p.level}`, x + 29, y + 65);

  const bx = x + 60, bw = w - 68;
  ctx.font = `bold 12px ${UI_FONT}`;
  const gold = shortNumber(p.gold);
  const goldW = ctx.measureText(gold).width;
  ctx.textAlign = "right";
  drawHudText(ctx, gold, x + w - 8, y + 16);
  drawGoldIcon(ctx, x + w - 17 - goldW, y + 12, 15);
  ctx.textAlign = "left";
  drawHudText(ctx, uiFitText(ctx, cls ? cls.name : "Traveler", bw - goldW - 26), bx, y + 16, cls ? shadeColor(cls.color, 60) : UI_GOLD);

  const hpRatio = p.hp / p.maxHp;
  const hpColor = hpRatio <= LOW_HP_RATIO ? "#c8433a" : hpRatio <= 0.55 ? "#b9a03a" : "#4fae5a";
  drawMeter(ctx, bx, y + 22, bw, 15, easeMeter("hp", state, hpRatio), hpColor);
  drawMeter(ctx, bx, y + 40, bw, 12, easeMeter("mp", state, p.maxMp ? p.mp / p.maxMp : 0), "#4f8dae", "#a8d0e8");
  ctx.textAlign = "center";
  ctx.font = `bold 11px ${UI_FONT}`;
  drawHudText(ctx, `${p.hp} / ${p.maxHp}`, bx + bw / 2, y + 33.5);
  ctx.font = `bold 10px ${UI_FONT}`;
  drawHudText(ctx, `${p.mp} / ${p.maxMp}`, bx + bw / 2, y + 49.5);

  renderDashPips(ctx, p, bx, y + 57);
  renderNeeds(ctx, state, x + 8, y + 74, w - 16);
  if (hint) {
    const pulse = 0.55 + Math.sin(performance.now() / 260) * 0.25;
    ctx.font = `bold 11px ${UI_FONT}`;
    const tw = Math.ceil(ctx.measureText(hint.text).width) + 10;
    ctx.fillStyle = `rgba(232,201,122,${(pulse * 0.45).toFixed(2)})`;
    ctx.fillRect(x + w - 8 - tw, y + 55, tw, 14);
    ctx.textAlign = "right";
    drawHudText(ctx, hint.text, x + w - 13, y + 66, "#fbe9ae");
  }
  ctx.restore();
}

// Head and shoulders of the player's own sprite on their class colour.
function renderPortrait(ctx, x, y, size, color) {
  ctx.save();
  ctx.fillStyle = shadeColor(color, -95);
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = shadeColor(color, -70);
  for (let i = 0; i < 4; i++) ctx.fillRect(x + 4 + i * 4, y + size - 6 - i * 6, size - 8 - i * 8, 6);
  ctx.beginPath();
  ctx.rect(x, y, size, size);
  ctx.clip();
  drawCharacterPortrait(ctx, x, y, size, "#f2d9a0");
  ctx.restore();
  ctx.strokeStyle = "#1a1208";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, size, size);
  ctx.strokeStyle = "rgba(232,201,122,0.7)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 1.5, y + 1.5, size - 3, size - 3);
}

function renderDashPips(ctx, player, x, y) {
  ctx.font = `10px ${UI_FONT}`;
  ctx.textAlign = "left";
  drawHudText(ctx, "Dash", x, y + 9, "#cfd8cf");
  const px = x + 29, pw = 15, ph = 8;
  for (let i = 0; i < DASH_MAX_CHARGES; i++) {
    const bx = px + i * (pw + 3), by = y + 1;
    ctx.fillStyle = "#0a0d0b";
    ctx.fillRect(bx, by, pw, ph);
    ctx.fillStyle = "#2a302b";
    ctx.fillRect(bx + 1, by + 1, pw - 2, ph - 2);
    // Charges come back one at a time, so only the next one shows progress.
    const fill = i < player.dashCharges ? 1 : i === player.dashCharges ? 1 - uiClamp((player.dashChargeRegenAt - gameNow()) / DASH_RECHARGE_MS, 0, 1) : 0;
    ctx.fillStyle = fill === 1 ? UI_GOLD : "#8a7446";
    ctx.fillRect(bx + 1, by + 1, Math.round((pw - 2) * fill), ph - 2);
  }
}

// ---------------------------------------------------------------------------
// Status effects: one framed icon each, with seconds left and a shade that
// drops over the icon as it runs out
// ---------------------------------------------------------------------------

const STATUS_ICON_SIZE = 22;

// 8x8, c = the status colour, l = lighter.
const STATUS_ICONS = {
  poison: ["...c....", "..ccc..c", "..clc...", ".cllccc.", ".clccccc", ".ccccccc", "..ccccc.", "...ccc.."],
  burn: ["...c....", "...cc...", "..cccc.c", ".ccccccc", ".cclcccc", ".clllccc", ".cclllc.", "..cccc.."],
  bleed: ["..c.....", ".ccc....", "cclcc...", "ccccc.c.", ".ccc.ccc", ".....clc", "..c..ccc", ".ccc...."],
  slow: ["c..cc..c", ".c.cc.c.", "..cccc..", "cccllccc", "cccllccc", "..cccc..", ".c.cc.c.", "c..cc..c"],
  stun: ["...cc...", "...cc...", "cccllccc", ".clllll.", "..clll..", ".cllllc.", ".cc..cc.", "cc....cc"],
};
const STATUS_ICON_BUFF = ["...cc...", "..cccc..", ".cccccc.", "ccc..ccc", "...cc...", "..cccc..", ".cccccc.", "ccc..ccc"];
const STATUS_ICON_DEBUFF = [...STATUS_ICON_BUFF].reverse();
const CROUCH_ICON = ["........", "...cc...", "...cc...", "..ccc...", ".ccccc..", ".c.ccc..", "..cc.cc.", ".cc...cc"];

// Longest remaining time seen for each status, so the shade knows what a
// full icon is (a status only stores when it ends).
const statusFullMs = new Map();

function statusTimeLabel(ms) {
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m` : `${s}s`;
}

function drawStatusIcon(ctx, id, def, x, y, size) {
  const px = Math.floor((size - 4) / 8);
  const inset = Math.floor((size - px * 8) / 2);
  if (STATUS_ICONS[id] || !SKILL_ICON_DRAWERS[id]) {
    const rows = STATUS_ICONS[id] || (def.buff ? STATUS_ICON_BUFF : STATUS_ICON_DEBUFF);
    drawPixelSprite(ctx, rows, { c: def.color, l: "#fff6dc" }, x + inset, y + inset, px);
  } else {
    SKILL_ICON_DRAWERS[id](ctx, x + size / 2, y + size / 2, size * 0.75);
  }
}

function renderStatusEffects(ctx, state) {
  const p = state.player;
  const now = gameNow();
  const active = activeStatuses(p);
  for (const id of statusFullMs.keys()) if (!active.some((s) => s.id === id)) statusFullMs.delete(id);
  const icons = active
    .map((s) => ({ id: s.id, def: STATUS_DEFS[s.id], left: s.until - now }))
    .sort((a, b) => (b.def.buff ? 1 : 0) - (a.def.buff ? 1 : 0));
  if (p.crouching) icons.unshift({ id: "crouch", def: { label: "Crouching (C to stand)", color: "#7cd68a", buff: true }, left: null });

  const size = STATUS_ICON_SIZE, y = STATUS_BOX.y + STATUS_BOX.h + 6;
  let hovered = null;
  ctx.save();
  icons.slice(0, 8).forEach((icon, i) => {
    const x = STATUS_BOX.x + i * (size + 6);
    const { id, def, left } = icon;
    ctx.fillStyle = HUD_PANEL;
    ctx.fillRect(x, y, size, size);
    if (id === "crouch") drawPixelSprite(ctx, CROUCH_ICON, { c: def.color }, x + 3, y + 2, 2);
    else drawStatusIcon(ctx, id, def, x, y, size);
    if (left !== null) {
      const full = Math.max(statusFullMs.get(id) || 0, left);
      statusFullMs.set(id, full);
      ctx.fillStyle = "rgba(4,8,6,0.55)";
      ctx.fillRect(x, y, size, Math.round(size * (1 - left / full)));
    }
    // Buffs are framed in gold, harmful effects in red, and either one
    // blinks as it is about to run out.
    const ending = left !== null && left < 2000 && Math.floor(performance.now() / 180) % 2;
    ctx.strokeStyle = ending ? "#ffffff" : def.buff ? UI_GOLD : "#c94f4f";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    if (left !== null) {
      ctx.font = `bold 10px ${UI_FONT}`;
      ctx.textAlign = "center";
      drawHudText(ctx, statusTimeLabel(left), x + size / 2, y + size + 10);
    }
    if (pointInRect(Input.mousePos.x, Input.mousePos.y, { x, y, w: size, h: size })) hovered = { x, def, left };
  });
  if (needsTip) drawHudTooltip(ctx, needsTip, STATUS_BOX.x, y);
  if (hovered) {
    const text = hovered.left === null ? hovered.def.label : `${hovered.def.label} - ${statusTimeLabel(hovered.left)} left`;
    drawHudTooltip(ctx, text, hovered.x, y + size + 14);
  }
  ctx.restore();
}

function drawHudTooltip(ctx, text, x, y) {
  ctx.save();
  ctx.font = `12px ${UI_FONT}`;
  ctx.textAlign = "left";
  const w = Math.ceil(ctx.measureText(text).width) + 14;
  const tx = uiClamp(x, 4, canvas.width - w - 4);
  drawUiPanel(ctx, tx, y, w, 21, { corner: 0, fill: "rgba(6,10,8,0.96)" });
  ctx.fillStyle = UI_TEXT;
  ctx.fillText(text, tx + 7, y + 15);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Boss bar (top centre) and the zone / level-up banners
// ---------------------------------------------------------------------------

const BOSS_BAR = { w: 280, h: 16, y: 62 };

function isBossMonster(monster) {
  return !!monster.isBoss || monster.enemy.rank === "boss";
}

// The boss currently fighting the player - the nearest, if there are several.
function activeBoss(state) {
  const p = state.player;
  const dist = (m) => dist2D(m.pixelX, m.pixelY, p.pixelX, p.pixelY);
  return state.monsters
    .filter((m) => m.alert && m.currentHp > 0 && isBossMonster(m))
    .reduce((best, m) => (!best || dist(m) < dist(best) ? m : best), null);
}

function renderBossBar(ctx, boss) {
  const { w, h, y } = BOSS_BAR;
  const x = Math.round((canvas.width - w) / 2);
  const ratio = boss.currentHp / boss.enemy.hp;
  // Each third of the bar has its own colour; the last is when it gets angry.
  const color = ratio > 0.66 ? "#b8433a" : ratio > 0.33 ? "#c9652f" : "#d92f4a";
  const angry = ratio <= 0.33;

  ctx.save();
  drawPixelText(ctx, boss.enemy.name, canvas.width / 2, y - 20, fitPixelScale(boss.enemy.name, w, 2), {
    align: "center", top: angry ? "#ffc2b0" : "#fbe9ae", bottom: angry ? "#d9543f" : "#d0a04a",
  });
  ctx.fillStyle = "#1a1208";
  ctx.fillRect(x - 4, y - 3, w + 8, h + 6);
  ctx.strokeStyle = angry && Math.floor(performance.now() / 300) % 2 ? "#ff8a70" : "#a9822f";
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 3, y - 2, w + 6, h + 4);
  drawMeter(ctx, x, y, w, h, easeMeter("boss", boss, ratio), color, "#f2c9a0");
  // Phase notches at two thirds and one third.
  for (const at of [1 / 3, 2 / 3]) {
    const nx = Math.round(x + w * at);
    ctx.fillStyle = "#1a1208";
    ctx.fillRect(nx - 1, y, 3, h);
    ctx.fillStyle = "#c9a03a";
    ctx.fillRect(nx, y - 2, 1, h + 4);
  }
  for (const sx of [x - 26, x + w + 8]) {
    drawPixelSprite(ctx, UI_SPRITES.skull, { c: angry ? "#ffb8a0" : "#e8dcc0", d: "#1a1208" }, sx, y, 2);
  }
  ctx.font = `bold 11px ${UI_FONT}`;
  ctx.textAlign = "center";
  drawHudText(ctx, `${Math.ceil(boss.currentHp)} / ${boss.enemy.hp}`, canvas.width / 2, y + 12);

  activeStatuses(boss).slice(0, 6).forEach((s, i) => {
    const sx = x + i * 20, sy = y + h + 5;
    ctx.fillStyle = HUD_PANEL;
    ctx.fillRect(sx, sy, 16, 16);
    drawPixelSprite(ctx, STATUS_ICONS[s.id] || STATUS_ICON_DEBUFF, { c: STATUS_DEFS[s.id].color, l: "#fff6dc" }, sx + 4, sy + 4, 1);
    ctx.strokeStyle = STATUS_DEFS[s.id].color;
    ctx.lineWidth = 1;
    ctx.strokeRect(sx + 0.5, sy + 0.5, 15, 15);
  });
  ctx.restore();
}

const ZONE_BANNER_MS = 3400;
const LEVEL_BANNER_MS = 2800;
const hudBanners = { place: null, level: null }; // { owner, title, note, color, at }

function announcePlace(state, title, note = "", color = UI_GOLD) {
  const current = hudBanners.place;
  // Arriving somewhere can announce both the location and the zone it is in.
  if (current && current.owner === state && current.title === title && hudNow() - current.at < ZONE_BANNER_MS) {
    if (note) Object.assign(current, { note, color });
    return;
  }
  hudBanners.place = { owner: state, title, note, color, at: hudNow() };
}

GameEvents.on("locationEntered", (state, { id }) => announcePlace(state, LOCATIONS[id].name));
GameEvents.on("newGame", (state) => announcePlace(state, currentLocation(state).name, "Between all the worlds that were"));
GameEvents.on("gameLoaded", (state) => announcePlace(state, currentLocation(state).name));
GameEvents.on("zoneEntered", (state, { zone }) => {
  if (!zone) return;
  const range = zone.minLevel ? `Level ${zone.minLevel}-${zone.maxLevel}` : "";
  const tooHard = zone.minLevel > state.player.level + 2;
  announcePlace(state, zone.name, tooHard ? `${range} - tread carefully` : range, tooHard ? "#e88a5a" : zone.color);
});
GameEvents.on("levelUp", (state, { level }) => {
  hudBanners.level = { owner: state, title: `Level ${level}`, note: "", at: hudNow() };
});

// 0..1 over a banner's life: quick in, hold, slow out.
function bannerFade(banner, lifeMs) {
  const age = hudNow() - banner.at;
  if (age < 0 || age > lifeMs) return 0;
  return Math.min(1, age / 250, (lifeMs - age) / 700);
}

function renderBanners(ctx, state, bossUp) {
  const { place, level } = hudBanners;
  if (place && place.owner === state && !bossUp) {
    const a = bannerFade(place, ZONE_BANNER_MS);
    if (a > 0) renderPlaceBanner(ctx, place, a);
  }
  if (level && level.owner === state && bossUp) level.at = hudNow(); // held back until the fight is over
  else if (level && level.owner === state) {
    const a = bannerFade(level, LEVEL_BANNER_MS);
    if (a > 0) renderLevelBanner(ctx, state, level, a);
  }
}

function drawBannerBand(ctx, cy, h, halfW, rgb, alpha) {
  const cx = canvas.width / 2;
  const grad = ctx.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
  grad.addColorStop(0, `rgba(${rgb},0)`);
  grad.addColorStop(0.25, `rgba(${rgb},${alpha})`);
  grad.addColorStop(0.75, `rgba(${rgb},${alpha})`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(cx - halfW, cy - h / 2, halfW * 2, h);
}

function renderPlaceBanner(ctx, banner, alpha) {
  const cx = canvas.width / 2;
  const scale = fitPixelScale(banner.title, 324, 3);
  ctx.save();
  ctx.globalAlpha = alpha;
  drawBannerBand(ctx, 65, 46, 164, "6,10,8", 0.72);
  drawBannerBand(ctx, 42, 1, 150, "232,201,122", 0.9);
  drawBannerBand(ctx, 88, 1, 150, "232,201,122", 0.9);
  const textH = 7 * scale;
  drawPixelText(ctx, banner.title, cx, banner.note ? 48 + (21 - textH) / 2 : 65 - textH / 2, scale, { align: "center" });
  if (banner.note) {
    ctx.textAlign = "center";
    ctx.font = `bold 11px ${UI_FONT}`;
    drawHudText(ctx, banner.note, cx, 83, banner.color || UI_GOLD);
  }
  ctx.restore();
}

function renderLevelBanner(ctx, state, banner, alpha) {
  const cx = canvas.width / 2, cy = 142;
  const age = hudNow() - banner.at;
  ctx.save();
  ctx.globalAlpha = alpha;
  drawBannerBand(ctx, cy, 74, 170, "20,16,6", 0.75);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 + age / 2600;
    const r = 90 + (i % 3) * 25 + Math.min(1, age / 500) * 30;
    ctx.fillStyle = i % 2 ? "#fbe9ae" : UI_GOLD;
    const s = 3 + (i % 3);
    ctx.fillRect(Math.round(cx + Math.cos(angle) * r), Math.round(cy + Math.sin(angle) * 34), s, s);
  }
  drawPixelText(ctx, banner.title, cx, cy - 25, 5, { align: "center" });
  const hint = unspentPointsHint(state.player);
  ctx.textAlign = "center";
  ctx.font = `bold 12px ${UI_FONT}`;
  drawHudText(ctx, hint ? "New points to spend - press I" : "HP and MP restored", cx, cy + 27, "#fbe9ae");
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Screen edges, message line, and the bars around the hotbar
// ---------------------------------------------------------------------------

const LOW_HP_RATIO = 0.3;
const hudHurt = { at: -1e9, strength: 0 };

GameEvents.on("playerHit", (state, { dmg }) => {
  hudHurt.at = performance.now();
  hudHurt.strength = uiClamp(dmg / state.player.maxHp * 3, 0.25, 0.8);
});

let dangerVignette = null;

// Small and scaled up with no smoothing, so the glow steps in chunky blocks.
function buildDangerVignette() {
  const c = document.createElement("canvas");
  c.width = 100;
  c.height = 75;
  const g = c.getContext("2d");
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const dx = Math.abs(x - 49.5) / 50, dy = Math.abs(y - 37) / 37.5;
      const edge = Math.max(0, (Math.max(dx, dy) * 0.6 + Math.hypot(dx, dy) * 0.4 - 0.72) / 0.42);
      const a = Math.min(1, edge * edge + pixelHash(x, y, 7) * 0.06 * (edge > 0 ? 1 : 0));
      if (a <= 0.01) continue;
      g.fillStyle = `rgba(190,24,24,${a.toFixed(2)})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

// A pulse at the screen edges while HP is low, and a flash on every hit.
function renderDangerEdges(ctx, state) {
  const p = state.player;
  const ratio = p.hp / p.maxHp;
  const now = performance.now();
  let alpha = hudHurt.strength * Math.max(0, 1 - (now - hudHurt.at) / 350);
  if (ratio > 0 && ratio <= LOW_HP_RATIO) {
    const urgency = 1 - ratio / LOW_HP_RATIO;
    alpha = Math.max(alpha, 0.35 + urgency * 0.3 + Math.sin(now / (320 - urgency * 140)) * 0.15);
  }
  if (alpha <= 0.01) return;
  dangerVignette = dangerVignette || buildDangerVignette();
  ctx.save();
  ctx.globalAlpha = Math.min(0.9, alpha);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(dangerVignette, 0, 0, canvas.width, canvas.height);
  ctx.restore();
}

// The message line's end, on the HUD's clock.
const hudFlash = { owner: null, gameUntil: 0, until: 0 };

// Widest a centred message can be and still clear the status box.
const FLASH_TEXT_W = 300;

function renderWorldFlash(ctx, state) {
  if (gameNow() >= state.worldFlashUntil || !state.worldFlashMessage) return;
  if (hudFlash.owner !== state || hudFlash.gameUntil !== state.worldFlashUntil) {
    Object.assign(hudFlash, { owner: state, gameUntil: state.worldFlashUntil, until: hudNow() + state.worldFlashUntil - gameNow() });
  }
  const left = hudFlash.until - hudNow();
  if (left <= 0) return;
  ctx.save();
  ctx.font = `bold 13px ${UI_FONT}`;
  let lines = uiWrapLines(ctx, state.worldFlashMessage, FLASH_TEXT_W);
  if (lines.length > 2) {
    ctx.font = `bold 11px ${UI_FONT}`;
    lines = uiWrapLines(ctx, state.worldFlashMessage, FLASH_TEXT_W).slice(0, 3);
  }
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 24;
  const top = lines.length > 1 ? 4 : 14;
  ctx.globalAlpha = Math.min(1, left / 250);
  ctx.fillStyle = "rgba(10,14,12,0.72)";
  ctx.fillRect((canvas.width - w) / 2, top, w, lines.length * 15 + 7);
  ctx.textAlign = "center";
  lines.forEach((line, i) => drawHudText(ctx, line, canvas.width / 2, top + 15 + i * 15, "#f0a070"));
  ctx.restore();
}

function renderPlacingBar(ctx, state) {
  ctx.save();
  ctx.fillStyle = "rgba(10,14,12,0.82)";
  ctx.fillRect(0, canvas.height - 30, canvas.width, 30);
  ctx.fillStyle = UI_GOLD;
  ctx.font = `bold 13px ${UI_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(
    AIMED_ITEMS[state.placingItem]
      ? `${AIMED_ITEMS[state.placingItem].doing(state)} - click near you (hold for several) or press Enter, Esc to stop`
      : `Placing ${ITEMS[state.placingItem].name} - click (within ${PLACEMENT_RANGE} tiles) or Enter to place, Esc to cancel`,
    canvas.width / 2,
    canvas.height - 10
  );
  ctx.restore();
}

function renderExpBar(ctx, state) {
  const p = state.player;
  const x = 8, w = canvas.width - 16, h = 11, y = canvas.height - h - 2;
  ctx.save();
  drawMeter(ctx, x, y, w, h, easeMeter("exp", `${p.level}|${state.player.class}`, p.exp / p.expToNext), "#8e6fce", "#c9b4f0");
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  for (let i = 1; i < 10; i++) ctx.fillRect(Math.round(x + (w * i) / 10), y + 1, 1, h - 2);
  ctx.font = `bold 10px ${UI_FONT}`;
  ctx.textAlign = "center";
  drawHudText(ctx, `EXP ${p.exp} / ${p.expToNext}`, canvas.width / 2, y + 9);
  ctx.restore();
}

// The keys a new player needs, for the first stretch of a new game.
const STARTER_HINT_MS = 26000;
const STARTER_HINT = [["WASD", "move"], ["F", "attack"], ["Q", "dash"], ["Enter", "interact"], ["I", "menu"], ["Esc", "all controls"]];
let starterHint = null; // { owner, until }

GameEvents.on("newGame", (state) => {
  starterHint = { owner: state, until: hudNow() + STARTER_HINT_MS };
});

function renderStarterHint(ctx, state) {
  if (!starterHint || starterHint.owner !== state) return;
  const left = starterHint.until - hudNow();
  if (left <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, left / 1500);
  const y = canvas.height - 104;
  const widths = STARTER_HINT.map(([key, text]) => {
    ctx.font = `bold 12px ${UI_FONT}`;
    const kw = Math.max(20, Math.ceil(ctx.measureText(key).width) + 12);
    ctx.font = `12px ${UI_FONT}`;
    return kw + 5 + Math.ceil(ctx.measureText(text).width) + 14;
  });
  const total = widths.reduce((a, b) => a + b, 0) - 14;
  let x = Math.round((canvas.width - total) / 2);
  ctx.fillStyle = "rgba(10,14,12,0.7)";
  ctx.fillRect(x - 10, y - 4, total + 20, 28);
  STARTER_HINT.forEach(([key, text], i) => {
    const kw = drawKeyCap(ctx, key, x, y);
    ctx.font = `12px ${UI_FONT}`;
    ctx.textAlign = "left";
    drawHudText(ctx, text, x + kw + 5, y + 14, "#cfd8cf");
    x += widths[i];
  });
  ctx.restore();
}

// Clicks on the HUD's own buttons (status box, minimap) are taken here, ahead
// of the world click handling, so they never also swing a weapon.
registerUpdater((state) => {
  if (!Input.clickPos || state.placingItem || state.fishing.active || state.storePrompt || state.contextMenu) return;
  const hit = uiHitAt([...(state.uiHitboxes.hudButtons || []), ...(state.uiHitboxes.minimapButton || [])], Input.clickPos);
  if (!hit) return;
  Input.clickPos = null;
  hit.run(state);
});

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
    Input.consume("Escape"); // so the same press doesn't also open the pause menu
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

// ---------------------------------------------------------------------------
// Event log: a running record of "everything that's happened" (loot, damage
// taken/dealt, kills, forage/fishing/crafting results, ...). It fades out
// once nothing has happened for a while, leaving a faint header to hover.
// Its position and size (state.eventLogRect) are player-adjustable: drag the
// header to move it, drag the bottom-right grip to resize it, and "-"/"+"
// minimizes it - see updateEventLogPanel. The layout is saved with the game.
// ---------------------------------------------------------------------------

const EVENT_LOG_MAX = 60;
const EVENT_LOG_HEADER_H = 16;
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
  state.eventLog.push({ text, kind, at: hudNow() });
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

  // A stray click anywhere else on the panel shouldn't fall through to
  // whatever's underneath it either - unless its text has faded out.
  const panelHit = (state.uiHitboxes.eventLogPanel || [])[0];
  if (Input.clickPos && panelHit && pointInRect(Input.clickPos.x, Input.clickPos.y, panelHit)) {
    Input.clickPos = null;
    return true;
  }
  return false;
}

const EVENT_LOG_IDLE_MS = 7000;
const EVENT_LOG_FADE_MS = 1200;
let eventLogHoverAt = -1e9;

registerSaveSection("eventLog", {
  save: (state) => ({ rect: state.eventLogRect, minimized: state.eventLogMinimized }),
  load: (state, data) => {
    if (!data) return;
    state.eventLogRect = { ...state.eventLogRect, ...data.rect };
    // Where the log used to start, now under the taller status box.
    if (state.eventLogRect.x === 8 && state.eventLogRect.y === 128) state.eventLogRect.y = 160;
    state.eventLogMinimized = !!data.minimized;
  },
});

// 1 while there is something new to read or the mouse is on the panel, easing
// to 0 when it goes quiet. Only the header wakes a faded log, so aiming
// through where its text was doesn't bring it back mid-fight.
function eventLogOpacity(state, minimized) {
  const now = performance.now();
  const { x, y, w, h } = state.eventLogRect;
  const last = state.eventLog[state.eventLog.length - 1];
  const age = last ? hudNow() - last.at : Infinity;
  const fresh = uiClamp(1 - (age - EVENT_LOG_IDLE_MS) / EVENT_LOG_FADE_MS, 0, 1);
  const awake = Math.max(fresh, uiClamp(1 - (now - eventLogHoverAt - 600) / EVENT_LOG_FADE_MS, 0, 1));
  const reach = awake > 0.2 && !minimized ? h : EVENT_LOG_HEADER_H;
  if (state.eventLogDrag || state.eventLogResize || pointInRect(Input.mousePos.x, Input.mousePos.y, { x, y, w, h: reach })) {
    eventLogHoverAt = now;
    return 1;
  }
  return awake;
}

// How solid a panel at `box` should be: it turns see-through while the player,
// someone to talk to or a hunting monster stands behind it.
const panelCover = {};
function hudPanelCover(state, id, box) {
  const behind = (px, py) => {
    const x = px - Camera.x, y = py - Camera.y;
    return x + TILE_SIZE > box.x && x < box.x + box.w && y + TILE_SIZE > box.y && y - TILE_SIZE * 0.8 < box.y + box.h;
  };
  const p = state.player;
  const hiding = !pointInRect(Input.mousePos.x, Input.mousePos.y, box) && (behind(p.pixelX, p.pixelY)
    || state.npcs.some((n) => behind(n.x * TILE_SIZE, n.y * TILE_SIZE))
    || state.monsters.some((m) => m.alert && behind(m.pixelX, m.pixelY)));
  const now = performance.now(), last = panelCover[id] || { solid: 1, at: now };
  const step = Math.min(0.1, (now - last.at) / 300);
  const solid = uiClamp(last.solid + (hiding ? -step : step), 0.25, 1);
  panelCover[id] = { solid, at: now };
  return solid;
}

function renderEventLog(ctx, state) {
  const { x, y, w, h } = state.eventLogRect;
  const headerH = EVENT_LOG_HEADER_H;
  const minimized = state.eventLogMinimized;
  const opacity = eventLogOpacity(state, minimized) * hudPanelCover(state, "log", { x, y, w, h: minimized ? headerH : h });
  const hovered = performance.now() - eventLogHoverAt < 60;
  const open = !minimized && opacity > 0.05;

  state.uiHitboxes.eventLogPanel = [{ x, y, w, h: open ? h : headerH }];
  state.uiHitboxes.eventLogToggle = [];
  state.uiHitboxes.eventLogHeaderDrag = [];
  state.uiHitboxes.eventLogResizeHandle = [];

  ctx.save();
  ctx.lineWidth = 1;
  ctx.textAlign = "left";

  ctx.globalAlpha = 0.35 + opacity * 0.65;
  ctx.fillStyle = "rgba(10,14,12,0.75)";
  ctx.fillRect(x, y, w, headerH);
  if (hovered) {
    ctx.strokeStyle = "rgba(232,201,122,0.7)";
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, headerH - 1);
  }
  ctx.fillStyle = UI_GOLD;
  ctx.font = `bold 10px ${UI_FONT}`;
  ctx.fillText(hovered ? "Log - drag to move" : "Log", x + 7, y + 12);

  const btnSize = 12;
  const btnX = x + w - btnSize - 2, btnY = y + 2;
  ctx.fillStyle = "rgba(232,201,122,0.18)";
  ctx.fillRect(btnX, btnY, btnSize, btnSize);
  ctx.fillStyle = UI_TEXT;
  ctx.fillRect(btnX + 3, btnY + 5, 6, 2);
  if (minimized) ctx.fillRect(btnX + 5, btnY + 3, 2, 6);
  state.uiHitboxes.eventLogToggle.push({ x: btnX - 2, y, w: btnSize + 4, h: headerH });
  // The header is draggable everywhere except over the toggle button itself.
  state.uiHitboxes.eventLogHeaderDrag.push({ x, y, w: btnX - 2 - x, h: headerH });

  if (!open) {
    ctx.restore();
    return;
  }

  ctx.globalAlpha = opacity;
  const lineH = EVENT_LOG_LINE_H;
  const bodyY = y + headerH, bodyH = h - headerH;
  ctx.fillStyle = "rgba(10,14,12,0.55)";
  ctx.fillRect(x, bodyY, w, bodyH);

  ctx.font = `11px ${UI_FONT}`;
  const visibleLines = Math.max(1, Math.floor((bodyH - 6) / lineH));
  state.eventLog.slice(-visibleLines).forEach((entry, i) => {
    drawHudText(ctx, uiFitText(ctx, entry.text, w - 14), x + 7, bodyY + 12 + i * lineH, EVENT_LOG_COLORS[entry.kind] || EVENT_LOG_COLORS.info);
  });

  // Resize grip: a few diagonal ticks in the bottom-right corner.
  const gx = x + w, gy = y + h;
  if (hovered) {
    ctx.strokeStyle = "rgba(232,201,122,0.45)";
    ctx.strokeRect(x + 0.5, bodyY + 0.5, w - 1, bodyH - 1);
    ctx.fillStyle = "rgba(232,201,122,0.8)";
    for (let i = 1; i <= 4; i++) ctx.fillRect(gx - 2 - i * 2, gy - 12 + i * 2, i * 2, 1);
  }
  state.uiHitboxes.eventLogResizeHandle.push({
    x: gx - EVENT_LOG_RESIZE_GRIP, y: gy - EVENT_LOG_RESIZE_GRIP, w: EVENT_LOG_RESIZE_GRIP, h: EVENT_LOG_RESIZE_GRIP,
  });
  ctx.restore();
}
