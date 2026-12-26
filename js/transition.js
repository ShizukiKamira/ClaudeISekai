// ---------------------------------------------------------------------------
// Going from place to place. Stepping through a gate into another zone fades
// across with the zone's name on it; an ordinary door just opens.
// ---------------------------------------------------------------------------

const TRAVEL_OUT_MS = 320;
const TRAVEL_HOLD_MS = 620; // the name alone on the dark, while the new ground is painted
const TRAVEL_IN_MS = 520;

function enterPortal(state, portal) {
  if (!ZONES[portal.to] || portal.to === state.zoneId) {
    playSound("door");
    travelTo(state, portal.to, portal.toX, portal.toY, portal.toDir);
    noteZone(state);
    return;
  }
  playSound("travel");
  state.mode = "TRAVEL";
  state.travel = { portal, from: performance.now(), arrived: false };
}

function updateTravel(state) {
  const { travel } = state;
  const age = performance.now() - travel.from;
  if (!travel.arrived && age >= TRAVEL_OUT_MS) {
    const { to, toX, toY, toDir } = travel.portal;
    travel.arrived = true;
    travelTo(state, to, toX, toY, toDir);
    noteZone(state);
    travel.from = performance.now() - TRAVEL_OUT_MS;
  }
  // The key that confirmed something on the way here shouldn't act on arrival.
  Input.consumeConfirm();
  if (travel.arrived && age >= TRAVEL_OUT_MS + TRAVEL_HOLD_MS + TRAVEL_IN_MS) {
    state.travel = null;
    state.mode = "OVERWORLD";
  }
}

// Darkness closes in from the edges and opens again from the middle.
function renderTravel(ctx, state) {
  const { travel } = state;
  if (!travel) return;
  const age = performance.now() - travel.from;
  const zone = ZONES[travel.portal.to];
  const shut = age < TRAVEL_OUT_MS ? age / TRAVEL_OUT_MS : 1 - Math.max(0, (age - TRAVEL_OUT_MS - TRAVEL_HOLD_MS) / TRAVEL_IN_MS);
  const dark = Math.max(0, Math.min(1, shut));
  const cx = canvas.width / 2, cy = canvas.height / 2;
  ctx.save();
  if (dark >= 1) {
    ctx.fillStyle = "#060a0c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    const inner = (1 - dark) * 520;
    const veil = ctx.createRadialGradient(cx, cy, inner * 0.6, cx, cy, inner + 90);
    veil.addColorStop(0, `rgba(6,10,12,${Math.max(0, dark * 1.6 - 0.6)})`);
    veil.addColorStop(1, `rgba(6,10,12,${Math.min(1, dark * 1.5)})`);
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const shown = Math.min(1, Math.max(0, (age - TRAVEL_OUT_MS * 0.55) / 240)) * Math.min(1, dark * 1.8);
  if (shown > 0) drawZoneCard(ctx, state, zone, shown, cx, cy);
  ctx.restore();
}

function drawZoneCard(ctx, state, zone, alpha, cx, cy) {
  const scale = fitPixelScale(zone.name, 640, 5);
  ctx.globalAlpha = alpha;
  const half = Math.max(170, pixelTextWidth(zone.name, scale) / 2 + 30);
  ctx.fillStyle = zone.color;
  for (const y of [cy - 34, cy + 32]) {
    for (let i = 0; i < half; i += 4) {
      ctx.globalAlpha = alpha * (1 - i / half) * 0.9;
      ctx.fillRect(Math.round(cx + i), y, 4, 2);
      ctx.fillRect(Math.round(cx - i - 4), y, 4, 2);
    }
    ctx.globalAlpha = alpha;
    ctx.save();
    ctx.translate(cx, y + 1);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-5, -5, 10, 10);
    ctx.fillStyle = "#060a0c";
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
    ctx.fillStyle = zone.color;
  }
  drawPixelText(ctx, zone.name, cx, cy - Math.round(7 * scale / 2) - 1, scale, { align: "center" });
  ctx.textAlign = "center";
  ctx.font = `bold 14px ${UI_FONT}`;
  drawHudText(ctx, zone.note, cx, cy + 56, "#d9d2bd");
  const tooHard = isZoneTooHard(state, zone);
  const range = zone.minLevel ? `Level ${zone.minLevel}-${zone.maxLevel}` : "Safe from monsters";
  ctx.font = `13px ${UI_FONT}`;
  drawHudText(ctx, tooHard ? `${range} - tread carefully` : range, cx, cy + 78, tooHard ? "#e88a5a" : zone.color);
}

function isZoneTooHard(state, zone) {
  return (zone.minLevel || 0) > state.player.level + 2;
}

registerMode("TRAVEL", { update: updateTravel, render: renderTravel });
