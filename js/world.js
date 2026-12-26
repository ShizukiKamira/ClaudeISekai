// ---------------------------------------------------------------------------
// World rendering: puts the ground, everything standing on it, and whatever
// floats above together in the right order. The art itself is in tiles.js,
// sprites.js and monstersprites.js; light is laid over it in lighting.js.
// ---------------------------------------------------------------------------

const PX_UNIT = TILE_SIZE / 10;

// Pixel-fantasy corner brackets, dropped onto any UI panel rect to give it a
// carved-frame look without touching that panel's own layout code.
function drawPixelFrameCorners(ctx, x, y, w, h, size, color) {
  ctx.fillStyle = color;
  const s = size, t = Math.max(2, Math.round(size / 3));
  ctx.fillRect(x, y, s, t);
  ctx.fillRect(x, y, t, s);
  ctx.fillRect(x + w - s, y, s, t);
  ctx.fillRect(x + w - t, y, t, s);
  ctx.fillRect(x, y + h - t, s, t);
  ctx.fillRect(x, y + h - s, t, s);
  ctx.fillRect(x + w - s, y + h - t, s, t);
  ctx.fillRect(x + w - t, y + h - s, t, s);
}

// --- standing things -------------------------------------------------------

const TREE_REACH_ROWS = 3; // rows below the view whose trees reach up into it
const LIGHT_REACH = 5; // tiles outside the view whose light still falls inside
const SPREAD_ROWS = 7; // rows below the view that the tallest scenery rises from
let lampsLit = false;

// Everything with feet, collected each frame as { base, draw } and drawn from
// the back of the scene to the front.
let standing = [];

function stand(base, draw) {
  standing.push({ base, draw });
}

function drawStanding() {
  standing.sort((a, b) => a.base - b.base);
  for (const s of standing) s.draw();
  standing = [];
}

// Index of a three-step sway cycle, as if gusts crossed the map.
function windStep(phase) {
  const t = gameNow() / 1000;
  const w = Math.sin(t * 1.25 - phase) + Math.sin(t * 2.9 - phase * 1.7) * 0.45;
  return w < -0.6 ? 0 : w > 0.6 ? 2 : 1;
}

// Blades lean away from whoever is wading through them.
function grassBend(prop, movers) {
  let push = 0;
  for (const m of movers) {
    const dx = prop.x - m.x, dy = prop.y - m.y;
    if (Math.abs(dx) > 34 || Math.abs(dy) > 22) continue;
    const near = 1 - Math.hypot(dx / 34, dy / 22);
    if (near > Math.abs(push)) push = near * (dx < 0 ? -1 : 1);
  }
  if (Math.abs(push) < 0.12) return 2 + windStep(prop.phase);
  return push < 0 ? (push < -0.45 ? 0 : 1) : push > 0.45 ? 6 : 5;
}

// Eases a canopy or roof toward see-through while the player is behind it.
function coverOpacity(env, key, covering) {
  const now = env.fades.get(key) ?? 1, target = covering ? 0.42 : 1;
  if (now === target) return now;
  const next = Math.abs(target - now) < 0.04 ? target : now + (target - now) * 0.16;
  if (next === 1) env.fades.delete(key);
  else env.fades.set(key, next);
  return next;
}

function hidesPlayer(prop, feet) {
  if (prop.base <= feet.y) return false;
  const c = prop.canopy;
  return feet.x + 10 > prop.x + c.x && feet.x - 10 < prop.x + c.x + c.w && feet.y > prop.y + c.y && feet.y - 44 < prop.y + c.y + c.h;
}

// The frame a rigid or swaying prop shows right now.
function propFrame({ frames, kind, phase, frameMs }) {
  if (frameMs) return frames[Math.floor(gameNow() / frameMs + phase) % frames.length];
  if (kind === "lit") return frames[lampsLit ? 1 : 0];
  if (kind === "shrine" || kind === "flame") return frames[Math.floor(gameNow() / (kind === "flame" ? 120 : 150)) % frames.length];
  return frames[frames.length === 3 ? windStep(phase) : 0];
}

function drawProp(ctx, env, prop, feet, movers, night, caster) {
  const { frames, kind } = prop;
  let x = prop.x;
  if (kind === "grass") {
    drawFrame(ctx, frames[grassBend(prop, movers)], x, prop.y);
  } else if (kind === "tree" || kind === "rock") {
    if (resourceShakes.size) x += resourceShake(prop.tile % env.cols, Math.floor(prop.tile / env.cols));
    if (prop.canopy) ctx.globalAlpha = coverOpacity(env, prop.tile, hidesPlayer(prop, feet));
    drawFrame(ctx, propFrame(prop), x, prop.y);
    if (caster) caster.x = x;
    drawEdgeLight(ctx, caster);
    ctx.globalAlpha = 1;
  } else if (kind === "house") {
    drawHouse(ctx, env, prop, feet, night);
  } else if (kind === "moonleaf") {
    drawFrame(ctx, frames[0], x, prop.y);
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(gameNow() / 620 + prop.phase * 9);
    drawFrame(ctx, frames[1], x, prop.y);
    ctx.globalAlpha = 1;
  } else if (kind === "shrine" || kind === "flame") {
    drawFrame(ctx, propFrame(prop), x, prop.y);
    if (kind === "flame") drawEmbers(ctx, x, prop.y - 44, prop.phase);
  } else {
    if (prop.canopy) ctx.globalAlpha = coverOpacity(env, prop.tile, hidesPlayer(prop, feet));
    drawFrame(ctx, propFrame(prop), x, prop.y);
    drawEdgeLight(ctx, caster);
    ctx.globalAlpha = 1;
    if (prop.smoke) drawSmoke(ctx, x + prop.smoke.x, prop.y + prop.smoke.y);
  }
}

function drawHouse(ctx, env, prop, feet, night) {
  const lit = night > 0.3 && prop.frames.length > 1;
  const top = prop.y - prop.frames[0].ay * ART;
  const behind = feet.y <= prop.base && feet.y - 30 > top && feet.x + 8 > prop.x && feet.x - 8 < prop.x + prop.width;
  ctx.globalAlpha = coverOpacity(env, `house:${prop.x},${prop.y}`, behind);
  drawFrame(ctx, prop.frames[lit ? 1 : 0], prop.x, prop.y);
  if (!behind) drawGlass(ctx, prop.windows, night);
  ctx.globalAlpha = 1;
  if (prop.chimney) drawSmoke(ctx, prop.chimney.x, prop.chimney.y);
}

function propLights(prop, night) {
  if (prop.light) {
    const l = prop.light;
    addLight(prop.x, prop.y + l.dy, l.radius, l.color, l.power, l.flicker, prop.y);
  }
  for (const l of prop.lights || []) {
    if (l.night && !lampsLit) continue;
    addLight(prop.x + (l.dx || 0), prop.y + l.dy, l.radius, l.color, l.power * (l.night ? Math.min(1, night * 1.4) : 1), l.flicker, prop.y);
  }
  if (!prop.windows || night <= 0.3) return;
  for (const w of prop.windows) {
    addLight(w.x, w.y + 16, w.ground ? 96 : 54, "#ffb45c", 0.85 * Math.min(1, night * 1.4), false, w.ground || w.y + 60);
    frameWindows.push(w);
  }
  if (prop.lantern) addLight(prop.lantern.x, prop.lantern.y, 74, "#ffc46e", 0.8 * Math.min(1, night * 1.4), true, prop.lantern.y + 30);
}

function collectProps(ctx, env, view, feet, movers, night) {
  const life = { leaves: [], flowers: [] };
  const x0 = Math.max(0, view.x0 - LIGHT_REACH), x1 = Math.min(env.cols - 1, view.x1 + LIGHT_REACH);
  const y0 = Math.max(0, view.y0 - LIGHT_REACH), y1 = Math.min(env.drawRows - 1, view.y1 + SPREAD_ROWS);
  lampsLit = night > 0.3;
  for (let ty = y0; ty <= y1; ty++) {
    const rowSeen = ty >= view.y0 - 1 && ty <= view.y1 + TREE_REACH_ROWS;
    for (let tx = x0; tx <= x1; tx++) {
      const seen = (rowSeen && tx >= view.x0 - 1 && tx <= view.x1 + 1) || SPREADING_TILES.has(env.tile(tx, ty));
      if (!seen && !GLOWING_TILES.has(env.tile(tx, ty))) continue;
      const prop = env.prop(tx, ty);
      if (!prop || prop.kind === "house") continue;
      if (prop.light || prop.lights) propLights(prop, night);
      if (!seen) continue;
      for (let p = prop; p; p = p.next) {
        const caster = p.kind === "grass" || p.noShadow ? null : addCaster(p.frameMs ? p.frames[0] : propFrame(p), p.x, p.y);
        stand(p.base, () => drawProp(ctx, env, p, feet, movers, night, caster));
      }
      if (prop.leaf) life.leaves.push(prop);
      else if (prop.kind === "flower") life.flowers.push(prop);
    }
  }
  // Houses hang off one tile but span many, so they are found by their bounds.
  for (const b of findBuildings(env)) {
    if (b.x1 < x0 || b.x0 > x1 || b.y1 < y0 || b.y0 - 2 > y1) continue;
    const prop = env.prop(b.x0, b.y1);
    if (!prop) continue;
    propLights(prop, night);
    addCaster(null, prop.x, prop.y, { box: { x: prop.x, y: b.y0 * TILE_SIZE, w: prop.width, h: b.h * TILE_SIZE, tall: b.tomb ? 30 : 42 } });
    stand(prop.base, () => drawProp(ctx, env, prop, feet, movers, night));
  }
  return life;
}

// --- the frame -------------------------------------------------------------

function renderMap(ctx, state) {
  const map = state.map, p = state.player;
  const env = terrainEnv(state);
  // Only the tiles on screen - the rest of the map costs nothing.
  const view = {
    x0: Math.max(0, Math.floor(Camera.x / TILE_SIZE)),
    y0: Math.max(0, Math.floor(Camera.y / TILE_SIZE)),
    x1: Math.min(env.cols - 1, Math.floor((Camera.x + canvas.width - 1) / TILE_SIZE)),
    y1: Math.min(env.drawRows - 1, Math.floor((Camera.y + canvas.height - 1) / TILE_SIZE)),
  };
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  matchLabelDetail(ctx);
  beginAtmosphere(state);
  beginLighting();
  platesDrawn = [];
  env.sync(view.x0 - LIGHT_REACH, view.y0 - LIGHT_REACH, view.x1 + LIGHT_REACH, view.y1 + LIGHT_REACH);
  drawGround(ctx, env, view.x0, view.y0, view.x1, view.y1);
  prebakeGround(env, view.x0, view.y0, view.x1, view.y1);
  if (state.mode !== "OVERWORLD" || Dialogue.active) bakeGroundWhileIdle(env, state.player.tileX, state.player.tileY);

  drawWorldLayer(ctx, state, "ground");
  drawFx(ctx, "ground");
  watchResourceHits(state);
  collectFloatTexts(state);

  const night = currentLocation(state).lit ? 0 : darknessLevel();
  const [playerX, playerY] = snapToCamera(p.pixelX, p.pixelY);
  const feet = { x: p.pixelX + TILE_SIZE / 2, y: p.pixelY + FEET_DY };
  // By dusk a faint glow, by night a lantern's worth.
  addLight(feet.x, feet.y - 20, 250, "#ffdfb4", 0.25 + 0.67 * night, false, feet.y);

  const inView = (e, margin) => {
    const x = e.pixelX + TILE_SIZE / 2 - Camera.x, y = e.pixelY + TILE_SIZE / 2 - Camera.y;
    return x > -margin && x < canvas.width + margin && y > -margin && y < canvas.height + margin;
  };
  const monsters = state.monsters.filter((m) => inView(m, 130));
  const animals = state.animals.filter((a) => inView(a, 60));
  const movers = [p, ...monsters, ...animals].map((e) => ({ x: e.pixelX + TILE_SIZE / 2, y: e.pixelY + FEET_DY }));

  const life = collectProps(ctx, env, view, feet, movers, night);
  for (const pickup of state.itemPickups) if (!pickup.collected) stand(pickup.y * TILE_SIZE + FEET_DY, () => drawItemPickup(ctx, state, pickup));
  for (const obj of state.placedObjects) collectPlacedObject(ctx, state, obj);
  for (const npc of state.npcs) {
    const y = npcDrawY(state, npc);
    const caster = characterCaster(npc.x * TILE_SIZE, y, npc.color, npcFacing(state, npc), false, false, npcOpts(npc));
    stand(y + FEET_DY, () => {
      drawNpc(ctx, state, npc);
      drawEdgeLight(ctx, caster);
    });
  }
  for (const monster of monsters) {
    const caster = monsterCaster(monster);
    stand(monster.pixelY + FEET_DY, () => drawFieldMonster(ctx, state, monster, caster));
  }
  for (const animal of animals) {
    const caster = animalCaster(animal);
    stand(animal.pixelY + FEET_DY, () => {
      drawAnimal(ctx, animal);
      drawEdgeLight(ctx, caster);
    });
  }

  // Monster/rabbit corpses - hold their item drops until looted
  state.uiHitboxes.lootButtons = [];
  state.uiHitboxes.corpseHitboxes = [];
  for (const corpse of state.corpses) {
    const prize = rarityOf(corpsePrize(corpse).item);
    if (prize.rank >= 2) addLight(corpse.x, corpse.y - 20, 80 + prize.rank * 10, prize.color, 0.7);
    stand(corpse.y + 8, () => drawCorpse(ctx, state, corpse));
  }
  const playerCaster = characterCaster(playerX, playerY, "#f2d9a0", dir8To4(p.dir), true, p.moving || !!p.dash, { crouch: p.crouching });
  stand(playerY + FEET_DY, () => {
    drawPlayer(ctx, state, playerX, playerY);
    drawEdgeLight(ctx, playerCaster);
  });
  lightCasters(night);
  drawMirrors(ctx, env, view);
  drawCastShadows(ctx, night);
  drawStanding();
  drawSmallLife(ctx, state, life);

  drawForagePrompts(ctx, state);
  // Door labels are persistent, like the crafting table's, so they read
  // clearly from a distance rather than only next to the door.
  for (const portal of currentLocation(state).portals || []) if (portal.label && !REGIONS[portal.to]) drawDoorLabel(ctx, portal.x, portal.y, portal.label);
  drawPlaceSigns(ctx, state);
  if (state.placingItem) drawPlacementGhost(ctx, state);
  drawForageBursts(ctx, state);

  drawAttackMotion(ctx, state, playerX, playerY);
  for (const proj of state.projectiles) {
    const light = PROJECTILE_LIGHTS[proj.kind] || PROJECTILE_LIGHTS.other;
    addLight(proj.x, proj.y, light.radius, light.color, light.power);
    ctx.save();
    (PROJECTILE_DRAWERS[proj.kind] || drawFireball)(ctx, proj);
    ctx.restore();
  }

  drawFx(ctx, "world");
  renderParticles(ctx, state);
  drawDrift(ctx, state);
  drawRain(ctx, state);
  if (Camera.y + canvas.height > env.rows * TILE_SIZE && env.drawRows > env.rows) drawForestEdge(ctx, env);
  // Spell effects and marks shine through the dark.
  drawOverhead(ctx, (c) => drawWorldLayer(c, state, "above"));

  if (state.fishing.active && state.fishing.phase !== "minigame") drawFishingLine(ctx, state);
  // "Press F to fish" prompt while facing water with a Fishing Rod and not
  // already fishing.
  if (!state.fishing.active && hasItem(state, "fishing_rod")) {
    const target = facingTile(p);
    if (map[target.y] && map[target.y][target.x] === TILE.WATER) drawInteractPrompt(ctx, target.x, target.y, "Press F to fish");
  }
  ctx.restore();
}

// Past the last row the woods close in: the same trees, sinking into shade.
function drawForestEdge(ctx, env) {
  const top = env.rows * TILE_SIZE - 26, bottom = env.drawRows * TILE_SIZE;
  ctx.fillStyle = "#070b16";
  ctx.globalAlpha = 0.085;
  for (let y = top; y < bottom; y += 8) ctx.fillRect(0, y, env.cols * TILE_SIZE, bottom - y);
  ctx.globalAlpha = 1;
}

// --- objects, items and townsfolk -----------------------------------------

function drawItemPickup(ctx, state, pickup) {
  const x = pickup.x * TILE_SIZE + TILE_SIZE / 2, y = pickup.y * TILE_SIZE;
  const bob = Math.round(Math.sin(gameNow() / 300 + pickup.x) * 3);
  drawGroundShadow(ctx, x, y + FEET_DY - 3, 7);
  ctx.globalAlpha = 0.35 + 0.15 * Math.sin(gameNow() / 260);
  pixelRing(ctx, x, y + FEET_DY - 3, 16, 6, "#fff6c9", 2);
  ctx.globalAlpha = 1;
  addLight(x, y + 18, 60, "#fff0b8", 0.5);
  const iconId = pickup.item === "class_weapon_upgrade" ? CLASSES[state.player.class].weaponUpgrade : pickup.item;
  drawItemIcon(ctx, iconId, x, y + 16 + bob, TILE_SIZE * 0.7);
}

function collectPlacedObject(ctx, state, obj) {
  const px = obj.x * TILE_SIZE - Camera.x, py = obj.y * TILE_SIZE - Camera.y;
  if (px < -240 || py < -240 || px > canvas.width + 200 || py > canvas.height + 200) return;
  if (OBJECT_DRAWERS[obj.type]) {
    OBJECT_DRAWERS[obj.type](ctx, state, obj);
    return;
  }
  const def = OBJECT_SPRITES[obj.type], base = obj.y * TILE_SIZE + FEET_DY;
  const caster = def && !def.flat ? addCaster(objectFrame(obj), obj.x * TILE_SIZE + TILE_SIZE / 2, base) : null;
  stand(def && def.flat ? -1e9 : base, () => {
    drawPlacedObject(ctx, obj);
    if (!def || !def.light) drawEdgeLight(ctx, caster);
  });
  if (def && def.light) {
    const l = def.light;
    addLight(obj.x * TILE_SIZE + TILE_SIZE / 2, base + l.dy, l.radius, l.color, l.power, l.flicker, base);
  }
  if (obj.type === "campfire") drawOverhead(ctx, (c) => drawEmbers(c, obj.x * TILE_SIZE + TILE_SIZE / 2, base - 30, obj.x * 0.37));
  if (obj.type === "campfire" || obj.type === "furnace") {
    const smokeY = base - (obj.type === "campfire" ? 40 : 66);
    stand(base + 1, () => drawSmoke(ctx, obj.x * TILE_SIZE + TILE_SIZE / 2, smokeY));
  }
  if (obj.type === "crafting_table") drawDoorLabel(ctx, obj.x, obj.y, "Crafting Table");
  if (obj.type === "basic_trap" && obj.loaded) {
    drawOverhead(ctx, (c) => drawLabel(c, "!", obj.x * TILE_SIZE + TILE_SIZE / 2, obj.y * TILE_SIZE + 4 + Math.round(Math.sin(gameNow() / 200) * 2), "#ff6a5a", "bold 20px 'Segoe UI', sans-serif"));
  }
  if (!isNearPlayer(state, obj.x, obj.y)) return;
  if (obj.type === "campfire") drawInteractPrompt(ctx, obj.x, obj.y, "Enter: cook or rest");
  else if (obj.type === "furnace") drawInteractPrompt(ctx, obj.x, obj.y, "Enter: smelt   Hold: pick up");
  else if (obj.type === "crafting_table") drawInteractPrompt(ctx, obj.x, obj.y, "Enter: open recipes");
  else if (obj.type === "basic_trap") drawInteractPrompt(ctx, obj.x, obj.y, obj.loaded ? "Enter: collect catch" : "Enter: check trap");
  else if (obj.contents) drawInteractPrompt(ctx, obj.x, obj.y, `Enter: open ${ITEMS[obj.type].name.toLowerCase()}`);
  else if (obj.type === "bed" && isNightTime(state.turnCount)) drawInteractPrompt(ctx, obj.x, obj.y, "Enter: sleep");
}

// Townsfolk turn to whoever comes up to them. Only shopkeepers are named
// here; the quest markers name everyone else.
function npcFacing(state, npc) {
  const dx = state.player.pixelX - npc.x * TILE_SIZE, dy = state.player.pixelY - npc.y * TILE_SIZE;
  if (Math.hypot(dx, dy) >= TILE_SIZE * 2.4) return "down";
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}

function npcOpts(npc) {
  return { npcId: npc.id, look: npc.look, seed: npc.x * 3 + npc.y };
}

// Stallkeepers lean up to their counter.
function npcDrawY(state, npc) {
  return npc.y * TILE_SIZE + (stallOf(state, npc) ? STALL_KEEPER_DROP : 0);
}

function drawNpc(ctx, state, npc) {
  drawCharacter(ctx, npc.x * TILE_SIZE, npcDrawY(state, npc), npc.color, npcFacing(state, npc), false, false, 12, npcOpts(npc));
  if (npc.id === "fox_spirit") addLight(npc.x * TILE_SIZE + TILE_SIZE / 2, npc.y * TILE_SIZE + 14, 90, "#8fd0ff", 0.55);
  const stall = stallOf(state, npc);
  if (stall) {
    if (isAtCounterOf(state, npc)) drawInteractPrompt(ctx, npc.x, npc.y, `Enter: ${npc.shop ? "trade" : "talk"} with ${npc.name}`);
    return;
  }
  if (!npc.shop) return;
  drawDoorLabel(ctx, npc.x, npc.y, `${npc.name} (${npc.title || "Merchant"})`);
  if (isNearPlayer(state, npc.x, npc.y)) drawInteractPrompt(ctx, npc.x, npc.y);
}

function findNpcAt(state, x, y) {
  return state.npcs.find((n) => n.x === x && n.y === y);
}

// Preview of the item being placed. It follows the mouse rather than only the
// facing tile, tinted by whether the hovered tile is a legal spot.
function drawPlacementGhost(ctx, state) {
  const target = state.placeHoverTile || facingTile(state.player);
  const valid = inPlacingRange(state, target) && !placingRefusal(state, target.x, target.y);
  const x = target.x * TILE_SIZE, y = target.y * TILE_SIZE, color = valid ? "#7cd68a" : "#e84f4f";
  ctx.save();
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
  ctx.globalAlpha = 0.6;
  if (AIMED_ITEMS[state.placingItem]) drawItemIcon(ctx, state.placingItem, x + TILE_SIZE / 2, y - 4, 22);
  else drawPlacedObject(ctx, { type: state.placingItem, x: target.x, y: target.y });
  ctx.restore();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
}

// --- the player ------------------------------------------------------------

const DASH_TINTS = { mage: "#cbb6ff", swordsman: "#ffb49c", ranger: "#dcffb0" };

function drawPlayer(ctx, state, px, py) {
  const p = state.player, now = gameNow(), dir = dir8To4(p.dir);
  const opts = { crouch: p.crouching, ...playerHeldPose(state) };
  const hurtFor = now - playerHurtAt;
  if (hurtFor >= 0 && hurtFor < 170) opts.hurt = hurtFor < 90 ? "#ffffff" : "#e8434a";

  if (p.dash) {
    // Fading copies along the dash, so the fast motion reads clearly.
    const d = p.dash, t = Math.min(1, (now - d.startedAt) / d.durationMs);
    for (let i = 4; i >= 1; i--) {
      const spot = dashSpot(d, Math.max(0, t - i * 0.13));
      drawCharacter(ctx, spot.x, spot.y, "#f2d9a0", dir, true, true, 12, { tint: DASH_TINTS[p.class] || "#e8c97a", alpha: 0.6 - i * 0.11, shadow: false });
    }
  }
  drawCharacter(ctx, px, py, "#f2d9a0", dir, true, p.moving || !!p.dash, 12, opts);
}

// What the player holds and how: at rest, mid-swing, casting, working or
// fishing. Returns drawCharacter options.
function playerHeldPose(state) {
  const p = state.player, now = gameNow(), a = p.facingAngle;
  if (state.fishing.active) {
    const f = state.fishing;
    const aim = Math.atan2(f.targetY * TILE_SIZE - p.pixelY, f.targetX * TILE_SIZE - p.pixelX);
    const cast = f.phase === "casting" ? Math.max(0, 1 - (now - f.phaseStartedAt) / FISH_CAST_MS) : 0;
    return { weapon: "fishing_rod", weaponAngle: aim - 0.35 - cast * 1.4, weaponReach: 10 };
  }
  if (p.toolSwingType && now - p.lastToolSwingAt < TOOL_SWING_ANIM_MS) {
    const t = Math.min(1, (now - p.lastToolSwingAt) / TOOL_SWING_ANIM_MS), side = Math.cos(a) < -0.1 ? -1 : 1;
    return { weapon: p.toolSwingType, weaponAngle: a - side * (1.9 - easeOutCubic(Math.min(1, t * 1.7)) * 2.2), weaponReach: 12 };
  }
  const kind = getWeaponKind(p);
  if (!kind) return {};
  const t = (now - p.lastAttackAt) / meleeAnimDuration(p.meleeAnimKind);
  if (t >= 0 && t < 1) {
    if (kind === "bow") return { weapon: p.weapon, weaponAngle: a, weaponReach: 11 - Math.sin(t * Math.PI) * 3, drawn: t < 0.3 };
    if (p.meleeAnimKind === "staff") return { weapon: p.weapon, weaponAngle: a, weaponReach: 6 + Math.sin(easeOutCubic(t) * Math.PI) * 24 };
    if (p.meleeAnimKind !== "fists") return { weapon: p.weapon, weaponAngle: a - SWING_HALF_SPREAD + easeOutCubic(t) * SWING_HALF_SPREAD * 2, weaponReach: kind === "dagger" ? 22 : 14 };
  }
  if (now - p.lastCastAt < CAST_ANIM_MS) {
    // A blade is put away for a spell: both hands are busy.
    return p.castAnimKind === "staff" ? { weapon: p.weapon, weaponAngle: -Math.PI / 2 + Math.cos(a) * 0.5, weaponReach: 14 } : {};
  }
  return { weapon: p.weapon };
}

// --- attack motion ---------------------------------------------------------

const SWING_HALF_SPREAD = Math.PI / 3; // 60 degrees either side of facing, spanning the melee cone

// Fast start, gentle settle - reused across every combat animation below so
// swings/thrusts/casts all share the same "snappy but not linear" feel.
function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function meleeAnimDuration(kind) {
  if (kind === "staff") return STAFF_SWING_ANIM_MS;
  if (kind === "fists") return FIST_SWING_ANIM_MS;
  return SWING_ANIM_MS;
}

function drawAttackMotion(ctx, state, px, py) {
  const p = state.player, now = gameNow();
  const x = px + TILE_SIZE / 2, y = py + TILE_SIZE / 2;
  const swingT = (now - p.lastAttackAt) / meleeAnimDuration(p.meleeAnimKind);
  if (swingT >= 0 && swingT < 1 && getWeaponKind(p) !== "bow") {
    if (p.meleeAnimKind === "staff") drawThrustTrail(ctx, x, y, p, swingT);
    else if (p.meleeAnimKind === "fists") drawFistSwing(ctx, x, y, p, swingT);
    else drawBladeTrail(ctx, x, y, p, swingT);
  }
  const castT = (now - p.lastCastAt) / CAST_ANIM_MS;
  if (castT >= 0 && castT < 1) drawCastGlow(ctx, x, y, p, castT);
}

// Fills a block with its corner on the art grid, centred near (x, y).
function artBlock(ctx, x, y, w, h = w) {
  ctx.fillRect(Math.round((x - w / 2) / ART) * ART, Math.round((y - h / 2) / ART) * ART, w, h);
}

// Edge, body and tail colours of a weapon's trail.
function trailColors(player) {
  const look = weaponLook(player.weapon), r = rampFrom(look.glow || look.tint, 5);
  return look.glow ? ["#ffffff", look.glow, cssOf(r[1])] : ["#ffffff", cssOf(r[4]), cssOf(r[2])];
}

// A crescent chasing the blade: thin at the tail, full behind the edge.
function drawBladeTrail(ctx, x, y, player, t) {
  const head = -SWING_HALF_SPREAD + easeOutCubic(t) * SWING_HALF_SPREAD * 2;
  const tail = Math.max(-SWING_HALF_SPREAD - 0.15, head - SWING_HALF_SPREAD * (1.7 - t));
  const [edge, body, dim] = trailColors(player);
  const outer = TILE_SIZE * 1.36, steps = 26;
  ctx.globalAlpha = t < 0.5 ? 1 : (1 - t) * 2;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps, a = player.facingAngle + tail + (head - tail) * k;
    const depth = 4 + 18 * k * k;
    for (let d = 0; d < depth; d += PX_UNIT) {
      ctx.fillStyle = d < 4 ? edge : d < depth * 0.55 ? body : dim;
      artBlock(ctx, x + Math.cos(a) * (outer - d), y + Math.sin(a) * (outer - d), PX_UNIT);
    }
  }
  ctx.globalAlpha = 1;
}

// A staff is thrust, not slashed: streaks run along it to a pop at the tip.
function drawThrustTrail(ctx, x, y, player, t) {
  const c = Math.cos(player.facingAngle), s = Math.sin(player.facingAngle);
  const reach = 20 + Math.sin(easeOutCubic(t) * Math.PI) * 34;
  const { gem } = weaponLook(player.weapon);
  ctx.globalAlpha = 0.8 * (1 - t);
  for (const off of [-8, 8]) {
    for (let d = 0; d < 7; d++) {
      ctx.fillStyle = d < 2 ? "#ffffff" : gem;
      artBlock(ctx, x + c * (reach - d * 5) - s * off, y + s * (reach - d * 5) + c * off, PX_UNIT);
    }
  }
  if (t > 0.35) {
    const k = (t - 0.35) / 0.65;
    ctx.globalAlpha = 1 - k;
    pixelRing(ctx, x + c * 58, y + s * 58, 4 + k * 14, 4 + k * 14, gem);
  }
  ctx.globalAlpha = 1;
}

// Barehanded: a quick, small jab with no weapon - fast and unarmed.
function drawFistSwing(ctx, x, y, player, t) {
  const c = Math.cos(player.facingAngle), s = Math.sin(player.facingAngle);
  const reach = TILE_SIZE * (0.35 + Math.sin(easeOutCubic(t) * Math.PI) * 0.45);
  const fx = x + c * reach, fy = y + s * reach;
  ctx.fillStyle = "#5a3426";
  artBlock(ctx, fx, fy, 10);
  ctx.fillStyle = "#eebb8c";
  artBlock(ctx, fx, fy, 6);
  ctx.globalAlpha = 0.7 * (1 - t);
  ctx.fillStyle = "#ffffff";
  for (const off of [-6, 0, 6]) artBlock(ctx, fx - c * 14 - s * off, fy - s * 14 + c * off, 4, 2);
  ctx.globalAlpha = 1;
}

// Light gathering at the staff's head, or between two open hands.
function drawCastGlow(ctx, x, y, player, t) {
  const staff = player.castAnimKind === "staff";
  const c = Math.cos(player.facingAngle), s = Math.sin(player.facingAngle);
  const gx = Math.round(staff ? x + c * 14 : x + c * 20), gy = Math.round(staff ? y - 38 : y + s * 16 - 2);
  const swell = Math.sin(t * Math.PI), color = staff ? weaponLook(player.weapon).gem : "#ffb45a";
  if (!staff) {
    ctx.fillStyle = "#eebb8c";
    for (const off of [-1, 1]) artBlock(ctx, gx - s * off * (12 - t * 5), gy + c * off * (12 - t * 5), 6);
  }
  addLight(gx, gy, 110, color, swell);
  drawOverhead(ctx, (c2) => {
    const r = Math.round((6 + swell * 10) / 2) * 2;
    c2.fillStyle = color;
    c2.globalAlpha = 0.35 * swell;
    artBlock(c2, gx, gy, r * 2, r * 2 - 8);
    artBlock(c2, gx, gy, r * 2 - 8, r * 2);
    c2.globalAlpha = 0.4 + 0.6 * swell;
    artBlock(c2, gx, gy, r);
    c2.fillStyle = "#ffffff";
    artBlock(c2, gx, gy, r / 2);
    c2.globalAlpha = 1;
  });
}

// --- projectiles -----------------------------------------------------------

// projectile kind -> the light it carries; `other` covers unlisted kinds.
const FAINT_LIGHT = { radius: 34, color: "#ffffff", power: 0.3 };
const PROJECTILE_LIGHTS = {
  fireball: { radius: 130, color: "#ff9a4a", power: 1 },
  slow: { radius: 110, color: "#8ed0ff", power: 0.85 },
  player_arrow: FAINT_LIGHT,
  thorn_arrow: FAINT_LIGHT,
  web: FAINT_LIGHT,
  poison_arrow: { radius: 60, color: "#a8f06a", power: 0.5 },
  slime_glob: { radius: 50, color: "#8ce07a", power: 0.5 },
  wisp_orb: { radius: 100, color: "#8ef0e4", power: 0.9 },
  shadow_bolt: { radius: 100, color: "#b48cff", power: 0.9 },
  rift_orb: { radius: 120, color: "#c9a2ff", power: 1 },
  other: { radius: 100, color: "#ffd9a0", power: 0.8 },
};

function orbFrame(id, colors, n) {
  return cachedFrame(`orb:${id}:${n}`, () => {
    const g = new PixelGrid(18, 18), r = ramp(...colors);
    g.ball(9, 9, 6 + (n & 1) * 0.6, 6 + (n & 1) * 0.6, r, 0.35, n);
    g.ball(9 + (n % 2 ? 0.6 : -0.4), 9, 3, 3, [r[2], r[3], WHITE]);
    return bakeFrame(g, 9, 9);
  });
}

// A burning (or freezing) ball with its tail strung out behind it.
function drawOrb(ctx, proj, id, colors) {
  const now = gameNow(), speed = Math.hypot(proj.vx || 0, proj.vy || 0) || 1;
  const ux = (proj.vx || 0) / speed, uy = (proj.vy || 0) / speed;
  for (let i = 8; i >= 1; i--) {
    const wob = Math.sin(now / 45 + i * 1.7) * i * 0.5;
    ctx.globalAlpha = 0.85 * (1 - i / 9);
    ctx.fillStyle = colors[i < 3 ? 2 : i < 6 ? 1 : 0];
    artBlock(ctx, proj.x - ux * i * 5 - uy * wob, proj.y - uy * i * 5 + ux * wob, i < 3 ? 8 : i < 6 ? 6 : 4);
  }
  ctx.globalAlpha = 1;
  drawFrame(ctx, orbFrame(id, colors, Math.floor(now / 70) % 4), Math.round(proj.x), Math.round(proj.y));
}

function drawFireball(ctx, proj) {
  drawOrb(ctx, proj, "fire", ["#b8342a", "#ee7d2c", "#ffc14d", "#fff3c0"]);
}

// projectile kind -> fn(ctx, proj), in world space
const PROJECTILE_DRAWERS = {
  fireball: drawFireball,
};

// --- fishing ---------------------------------------------------------------

// The line arcs out from the player toward the water tile during "casting",
// then holds still with a floating bobber; during "bite" the bobber dips
// and a red "!" appears, the player's cue to click or press F.
function drawFishingLine(ctx, state) {
  const f = state.fishing;
  const now = gameNow();
  const player = state.player;
  const rodX = player.pixelX + TILE_SIZE / 2;
  const rodY = player.pixelY + TILE_SIZE / 2 - 6;
  const waterX = f.targetX * TILE_SIZE + TILE_SIZE / 2;
  const waterY = f.targetY * TILE_SIZE + TILE_SIZE / 2;

  let bobberX, bobberY;
  if (f.phase === "casting") {
    const t = Math.min(1, (now - f.phaseStartedAt) / FISH_CAST_MS);
    bobberX = rodX + (waterX - rodX) * t;
    bobberY = rodY + (waterY - rodY) * t - Math.sin(t * Math.PI) * 18; // little arc
  } else {
    bobberX = waterX;
    bobberY = waterY + Math.sin(now / 260) * 2;
  }

  ctx.strokeStyle = "rgba(240,240,235,0.7)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rodX, rodY);
  ctx.lineTo(bobberX, bobberY);
  ctx.stroke();

  ctx.fillStyle = "#e84f4f";
  ctx.beginPath();
  ctx.arc(bobberX, bobberY - 4, 4, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#f2f2ec";
  ctx.beginPath();
  ctx.arc(bobberX, bobberY, 4, 0, Math.PI);
  ctx.fill();
}

// The minigame overlay: hold Up/Down (or W/S) to move the green catch-box
// and keep the drifting fish icon inside it - drawn as a fixed HUD panel
// (called from main.js's render(), outside the world's camera translate)
// rather than anchored to the water tile, so it stays legible and fixed on
// screen regardless of where the player is standing.
function drawFishingMinigame(ctx, state) {
  const f = state.fishing;
  const barH = FISH_MINIGAME_BAR_HEIGHT, barW = 46;
  const x = canvas.width - 90, y = (canvas.height - barH) / 2;

  ctx.fillStyle = "rgba(10,14,12,0.85)";
  ctx.fillRect(x, y, barW, barH);
  ctx.strokeStyle = "#e8c97a";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, barW, barH);

  const boxH = FISH_MINIGAME_BOX_HEIGHT_FRAC * barH;
  const boxY = y + f.boxPos * barH - boxH / 2;
  ctx.fillStyle = "rgba(124,214,138,0.35)";
  ctx.fillRect(x + 2, boxY, barW - 4, boxH);
  ctx.strokeStyle = "#7cd68a";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, boxY, barW - 4, boxH);

  const fishY = y + f.fishPos * barH;
  drawFishIcon(ctx, x + barW / 2, fishY, 18, "#4a7a9a");

  const meterX = x - 16;
  ctx.fillStyle = "#222";
  ctx.fillRect(meterX, y, 8, barH);
  ctx.fillStyle = "#e8c97a";
  const fillH = barH * f.progress;
  ctx.fillRect(meterX, y + barH - fillH, 8, fillH);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1;
  ctx.strokeRect(meterX, y, 8, barH);

  ctx.fillStyle = "#f2f2ec";
  ctx.font = "bold 11px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Up/Down:", x + barW / 2, y - 22);
  ctx.fillText("move box", x + barW / 2, y - 10);
  ctx.fillText("Keep the fish", x + barW / 2, y + barH + 16);
  ctx.fillText("inside! (Esc: reel in)", x + barW / 2, y + barH + 30);
  ctx.textAlign = "left";
}

// --- labels and prompts ----------------------------------------------------
// Drawn over the darkness (see drawOverhead), so they read just as well at
// night, and lifted clear of whoever stands on the tile.

// px above a tile's top edge at which its label sits.
function labelLift(tileX, tileY) {
  const npc = findNpcAt(state, tileX, tileY);
  if (npc) return stallOf(state, npc) ? STALL_LABEL_LIFT + 9 : npc.id === "fox_spirit" ? 26 : 22;
  const obj = state.placedObjects.find((o) => o.x === tileX && o.y === tileY);
  const def = obj && OBJECT_SPRITES[obj.type];
  return def ? Math.max(4, def.ay * ART - FEET_DY + 4) : 4;
}

function drawDoorLabel(ctx, tileX, tileY, text) {
  let y = tileY * TILE_SIZE - labelLift(tileX, tileY);
  // On the map's first rows there is no room above.
  if (tileY * TILE_SIZE + TILE_SIZE > Camera.y) y = Math.max(y, Camera.y + 18);
  drawOverhead(ctx, (c) => drawLabel(c, text, tileX * TILE_SIZE + TILE_SIZE / 2, y, "#f2d58c"));
}

const SIGN_FONT = "bold 13px 'Segoe UI', sans-serif";

function signFrame(text) {
  const w = Math.ceil((labelSprite(text, "#ffe9b0", SIGN_FONT).w + 16) / ART);
  return cachedFrame(`sign:${text}:${w}`, () => {
    const g = new PixelGrid(w, 13);
    plankFace(g, 1, 1, w - 2, 11, rampFrom("#5e3d29", 5));
    g.rect(0, 0, w, 1, GOLD[1]);
    g.rect(0, 12, w, 1, GOLD[0]);
    for (const x of [0, w - 1]) g.rect(x, 0, 1, 13, GOLD[1]);
    for (const x of [2, w - 3]) for (const y of [2, 10]) g.px(x, y, GOLD[3]);
    return bakeFrame(g.outline(), w / 2, 13);
  });
}

// A painted board, for the places people look for from across the square.
function drawSignboard(ctx, text, x, bottom) {
  drawOverhead(ctx, (c) => {
    drawFrame(c, signFrame(text), x, bottom);
    drawLabel(c, text, x, bottom - 9, "#ffe9b0", SIGN_FONT);
  });
}

function drawPlaceSigns(ctx, state) {
  const region = REGIONS[state.location];
  for (const p of currentLocation(state).portals || []) {
    // On the map's first rows there is no room above for the board.
    if (p.label && REGIONS[p.to] && (p.y + 1) * TILE_SIZE > Camera.y) drawSignboard(ctx, p.label, p.x * TILE_SIZE + TILE_SIZE / 2, Math.max(p.y * TILE_SIZE - 2, Camera.y + 34));
  }
  if (!region) return;
  for (const l of region.landmarks) {
    const x = l.x * TILE_SIZE + TILE_SIZE / 2, y = l.y * TILE_SIZE;
    if (x < Camera.x - 200 || x > Camera.x + canvas.width + 200 || y < Camera.y - 200 || y > Camera.y + canvas.height + 300) continue;
    if (HOUSE_TRADES[l.kind]) drawSignboard(ctx, l.label, x, y + HOUSE_TRADES[l.kind].signDy);
    else if (STALLS[state.map[l.y][l.x]]) drawSignboard(ctx, l.label, x, y - TILE_SIZE - STALL_LABEL_LIFT + 6);
  }
}

function isNearPlayer(state, x, y) {
  return chebyshevDist(state.player.tileX, state.player.tileY, x, y) <= 1;
}

const PROMPT_H = 18;

function promptWidth(text) {
  return labelSprite(text, "#f2f2ec").w + 6;
}

function drawPromptBox(ctx, text, cx, bottom, fill, edge) {
  const w = promptWidth(text), x = Math.round(cx - w / 2), y = bottom - PROMPT_H;
  ctx.fillStyle = edge;
  ctx.fillRect(x + 2, y, w - 4, PROMPT_H);
  ctx.fillRect(x, y + 2, w, PROMPT_H - 4);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 2, y + 2, w - 4, PROMPT_H - 4);
  drawLabel(ctx, text, cx, y + 13, "#f2f2ec");
}

function drawInteractPrompt(ctx, tileX, tileY, text = "Press Enter to interact") {
  const cx = tileX * TILE_SIZE + TILE_SIZE / 2, bottom = tileY * TILE_SIZE - labelLift(tileX, tileY) - 15;
  drawOverhead(ctx, (c) => drawPromptBox(c, text, cx, bottom, "#12121e", "#c9a45a"));
}

// Like drawInteractPrompt, but returns its own rect (in the same world-space
// coordinates it drew in) so renderMap can convert it to a clickable hitbox.
function drawForagePrompt(ctx, tileX, tileY) {
  const text = "Forage", w = promptWidth(text);
  const cx = tileX * TILE_SIZE + TILE_SIZE / 2, bottom = tileY * TILE_SIZE - 8;
  drawOverhead(ctx, (c) => drawPromptBox(c, text, cx, bottom, "#22522c", "#9adf7a"));
  return { x: Math.round(cx - w / 2), y: bottom - PROMPT_H, w, h: PROMPT_H };
}

// Forage popup for any bush/herb/moonleaf/sand tile within reach of the
// player - clickable, and identical in effect to the facing+Enter gather.
function drawForagePrompts(ctx, state) {
  const { map, player } = state;
  state.uiHitboxes.forageButtons = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tileX = player.tileX + dx, tileY = player.tileY + dy;
      if (!map[tileY] || !FORAGE_SOURCES[map[tileY][tileX]]) continue;
      const rect = drawForagePrompt(ctx, tileX, tileY);
      // The rect is in world space; Input.clickPos is on screen.
      state.uiHitboxes.forageButtons.push({ tileX, tileY, x: rect.x - Camera.x, y: rect.y - Camera.y, w: rect.w, h: rect.h });
    }
  }
}

// A brief sparkle where a bush/herb/sand patch just gave up its loot
function drawForageBursts(ctx, state) {
  const now = gameNow();
  state.forageEffects = state.forageEffects.filter((fx) => now - fx.startedAt < FORAGE_BURST_MS);
  for (const fx of state.forageEffects) {
    const t = (now - fx.startedAt) / FORAGE_BURST_MS;
    ctx.globalAlpha = 1 - t;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, r = 6 + easeOutCubic(t) * (i % 2 ? 26 : 18);
      ctx.fillStyle = i % 2 ? "#ffffff" : "#c8f08a";
      artBlock(ctx, fx.x + Math.cos(a) * r, fx.y + Math.sin(a) * r - t * 10, i % 2 ? 2 : 4);
    }
    ctx.globalAlpha = 1;
  }
}

// --- monsters --------------------------------------------------------------

const PLATE_CALM_RANGE = TILE_SIZE * 7; // calm monsters further off go unnamed
const ALERT_MARK_MS = 1100;
const PLATE_BAR_COLORS = { normal: ["#e06a50", "#b83a3a"], elite: ["#ffcf6a", "#e0922e"], boss: ["#ff7a6a", "#c4303e"] };
const plateMemory = new WeakMap(); // monster -> { hp (eased), alert, alertAt }
let platesDrawn = []; // [x0, y0, x1, y1] of this frame's plates

// Lifts a plate of the given size clear of those already up, so a pack's
// names stack instead of printing over each other.
function clearPlateBottom(cx, bottom, w, h) {
  const x0 = cx - w / 2, x1 = cx + w / 2;
  for (let tries = 0; tries < 4; tries++) {
    const hit = platesDrawn.find((r) => x0 < r[2] && x1 > r[0] && bottom - h < r[3] && bottom > r[1]);
    if (!hit) break;
    bottom = hit[1] - 1;
  }
  platesDrawn.push([x0, bottom - h, x1, bottom]);
  return bottom;
}

function drawFieldMonster(ctx, state, monster, caster) {
  const head = drawMonsterBody(ctx, monster);
  drawEdgeLight(ctx, caster);
  drawOverhead(ctx, (c) => drawMonsterPlate(c, state, monster, head));
}

function drawMonsterPlate(ctx, state, monster, head) {
  // An engaged boss has the bar across the top; Kelish asleep passes for a tree.
  if (monster.isBoss && (monster.engaged || MONSTER_SPRITES[monster.enemy.id]?.sleeps)) return;
  const { enemy } = monster, rank = rankOf(monster), now = gameNow(), p = state.player;
  const cx = Math.round(monster.pixelX + TILE_SIZE / 2);
  let mem = plateMemory.get(monster);
  if (!mem) plateMemory.set(monster, (mem = { hp: monster.currentHp, alert: !!monster.alert, alertAt: -1e9 }));
  if (monster.alert && !mem.alert) mem.alertAt = now;
  mem.alert = !!monster.alert;
  mem.hp = Math.max(monster.currentHp, mem.hp + (monster.currentHp - mem.hp) * 0.08);

  const hurt = monster.currentHp < enemy.hp;
  const far = Math.hypot(p.pixelX - monster.pixelX, p.pixelY - monster.pixelY) > PLATE_CALM_RANGE;
  if (rank === "normal" && !hurt && !monster.alert && far) return;

  const barred = hurt || monster.alert;
  const label = rank === "boss" ? enemy.name : `${enemy.name} Lv.${enemy.level}`;
  const font = `bold ${rank === "boss" ? 12 : 10}px 'Segoe UI', sans-serif`;
  let y = clearPlateBottom(cx, Math.round(monster.pixelY + FEET_DY - head - 4), labelSprite(label, RANK_COLORS[rank], font).w - 6, barred ? 22 : 12);
  if (barred) {
    const w = rank === "boss" ? 64 : rank === "elite" ? 42 : 34;
    drawPlateBar(ctx, cx - w / 2, y - 6, w, monster.currentHp / enemy.hp, mem.hp / enemy.hp, rank);
    y -= 10;
  }
  const width = drawLabel(ctx, label, cx, y - 1, RANK_COLORS[rank], font);
  if (enemy.seeds) drawPlateSprout(ctx, cx - Math.ceil(width / 2) - (rank === "elite" ? 27 : 12), y - 9);
  if (rank === "elite") drawPlateCrown(ctx, cx - Math.ceil(width / 2) - 14, y - 9);
  activeStatuses(monster).forEach((s, i) => {
    const x = cx + Math.ceil(width / 2) + 5 + i * 9;
    ctx.fillStyle = "#17121f";
    ctx.fillRect(x, y - 9, 8, 8);
    ctx.fillStyle = STATUS_DEFS[s.id].color;
    ctx.fillRect(x + 1, y - 8, 6, 6);
  });
  if (now - mem.alertAt < ALERT_MARK_MS && rank !== "boss") {
    const t = (now - mem.alertAt) / ALERT_MARK_MS, hop = t < 0.15 ? Math.sin((t / 0.15) * Math.PI) * 6 : 0;
    drawLabel(ctx, "!", cx, y - 14 - Math.round(hop), "#ff6a5a", "bold 20px 'Segoe UI', sans-serif");
  }
}

// The mark of an elite, beside its name.
// Marks a monster of the earth, which may be carrying seeds.
function drawPlateSprout(ctx, x, y) {
  drawPixelSprite(ctx, ["ooooo..", "ogoogoo", "oggoggo", ".ogggo.", "..ogo..", "..ogo..", "..ooo.."], { o: "#17121f", g: "#86d45a" }, x, y, 1.25);
}

function drawPlateCrown(ctx, x, y) {
  ctx.fillStyle = "#17121f";
  ctx.fillRect(x - 1, y - 1, 14, 10);
  ctx.fillStyle = "#f6c945";
  ctx.fillRect(x + 1, y + 4, 10, 3);
  for (const dx of [1, 5, 9]) ctx.fillRect(x + dx, y + 1, 2, 4);
  ctx.fillStyle = "#fff0b0";
  ctx.fillRect(x + 1, y + 1, 2, 1);
  ctx.fillRect(x + 5, y + 1, 2, 1);
  ctx.fillRect(x + 9, y + 1, 2, 1);
}

// `ghost` is the fraction the pale chip still shows while it drains.
function drawPlateBar(ctx, x, y, w, frac, ghost, rank) {
  const inner = w - 4, [light, dark] = PLATE_BAR_COLORS[rank];
  const fill = Math.max(frac > 0 ? 1 : 0, Math.round(inner * Math.min(1, frac)));
  ctx.fillStyle = "#17121f";
  ctx.fillRect(x, y, w, 7);
  ctx.fillStyle = "#3a2a34";
  ctx.fillRect(x + 2, y + 2, inner, 3);
  ctx.fillStyle = "#f4e6c4";
  ctx.fillRect(x + 2, y + 2, Math.round(inner * Math.min(1, ghost)), 3);
  ctx.fillStyle = light;
  ctx.fillRect(x + 2, y + 2, fill, 1);
  ctx.fillStyle = dark;
  ctx.fillRect(x + 2, y + 3, fill, 2);
}

// Game has no level, name or alert mark, since it never fights back.
function animalFrame(animal) {
  const kind = animal.kind || "rabbit", id = MONSTER_SPRITES[kind] ? kind : "rabbit", def = MONSTER_SPRITES[id], anim = animal.moving ? "move" : "idle";
  const n = Math.floor((gameNow() + entitySeed(animal)) / (animal.moving ? def.moveMs : def.idleMs || 420)) % MONSTER_FRAMES[anim];
  return { id, def, frame: speciesFrame(id, dir8To4(animal.dir || "down"), anim, n) };
}

function animalCaster(animal) {
  const kind = animal.kind || "rabbit";
  if (!MONSTER_SPRITES[kind] && ANIMAL_DRAWERS[kind]) return null;
  return addCaster(animalFrame(animal).frame, Math.round(animal.pixelX + TILE_SIZE / 2), Math.round(animal.pixelY + FEET_DY));
}

function monsterCaster(monster) {
  const pose = monsterFrame(monster);
  if (!pose || (monster.leap && monster.leap.height)) return null;
  return addCaster(pose.frame, Math.round(monster.pixelX + TILE_SIZE / 2), Math.round(monster.pixelY + FEET_DY), { scale: pose.scale, lift: Math.round(pose.lift) });
}

function characterCaster(px, py, color, dir, isPlayer, moving, opts) {
  const { frame } = characterFrame(color, dir, isPlayer, moving, opts);
  return addCaster(frame, Math.round(px + TILE_SIZE / 2), Math.round(py + FEET_DY));
}

function drawAnimal(ctx, animal) {
  const kind = animal.kind || "rabbit";
  if (!MONSTER_SPRITES[kind] && ANIMAL_DRAWERS[kind]) return ANIMAL_DRAWERS[kind](ctx, animal);
  const { id, def, frame } = animalFrame(animal);
  const maxHp = typeof ANIMAL_DEFS !== "undefined" && ANIMAL_DEFS[kind] ? ANIMAL_DEFS[kind].hp : RABBIT_MAX_HP;
  const x = Math.round(animal.pixelX + TILE_SIZE / 2), y = Math.round(animal.pixelY + FEET_DY);
  drawGroundShadow(ctx, x, y, def.shadow);
  const flash = animal.hitFlashUntil && gameNow() < animal.hitFlashUntil;
  drawFrame(ctx, frame, x, y, flash ? { image: tintedFrame(frame, "#ffffff") } : undefined);
  if (animal.currentHp != null && animal.currentHp < maxHp) {
    drawOverhead(ctx, (c) => drawPlateBar(c, x - 12, y - headHeight(id) - 10, 24, animal.currentHp / maxHp, 0, "normal"));
  }
}
