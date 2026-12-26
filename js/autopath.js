// ---------------------------------------------------------------------------
// Finding the way: a lit trail along the ground to wherever the player asked to
// go, across as many zones as it takes, and walking it for them.
//
// A target is { loc, x, y, label, reach?, monsterId?, note?, questId? } in
// tiles. `reach` is how many tiles short to stop. One with a questId is worked
// out afresh as the quest moves on.
//
// Entry points: showPathTo, startAutoNavigate, stopAutoNavigate, clearPath,
// isAutoNavigating, navTrail, navTarget, and questPathClicked for the quest log.
// ---------------------------------------------------------------------------

// --- between places --------------------------------------------------------

const hopTables = {}; // location -> { location: { hops, first } }

function hopTable(from) {
  if (hopTables[from]) return hopTables[from];
  const table = (hopTables[from] = { [from]: { hops: 0, first: null } });
  const queue = [from];
  for (const id of queue) {
    for (const { to } of LOCATIONS[id].portals || []) {
      if (table[to]) continue;
      table[to] = { hops: table[id].hops + 1, first: table[id].first || to };
      queue.push(to);
    }
  }
  return table;
}

function hopsBetween(from, to) {
  const leg = hopTable(from)[to];
  return leg ? leg.hops : Infinity;
}

function nextLocationToward(from, to) {
  const leg = hopTable(from)[to];
  return leg ? leg.first : null;
}

// --- the ground ------------------------------------------------------------

const EASY_GROUND = new Set([TILE.PATH, TILE.COBBLE, TILE.PIER, TILE.PALE_STONE, TILE.FLOOR, TILE.RUG, TILE.DOOR, TILE.CRYPT_FLOOR, TILE.CRYPT_STAIRS]);
const HARD_GROUND = { [TILE.MUD]: 3.2, [TILE.WEB]: 3, [TILE.TALLGRASS]: 1.6, [TILE.REEDS]: 1.7, [TILE.WHEAT]: 1.7 };
const OPEN_GROUND = 1.35; // a road is worth a third as far again
const BLOCKED_GROUND = 0;

// What each tile of the map costs to cross; 0 can't be. `open` holds the tiles
// that count as open whatever stands there (the gate being made for).
function navGround(state, target, open) {
  const { map } = state, h = map.length, w = map[0].length;
  const cost = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    const row = map[y];
    for (let x = 0; x < w; x++, i++) {
      const tile = row[x];
      cost[i] = SOLID_TILES.has(tile) ? BLOCKED_GROUND : EASY_GROUND.has(tile) ? 1 : HARD_GROUND[tile] || OPEN_GROUND;
    }
  }
  const at = (x, y) => y * w + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  for (const o of state.placedObjects) {
    if (!inside(o.x, o.y)) continue;
    if (o.type === "bridge") cost[at(o.x, o.y)] = 1;
    else if (!o.passable) cost[at(o.x, o.y)] = BLOCKED_GROUND;
  }
  for (const n of state.npcs) cost[at(n.x, n.y)] = BLOCKED_GROUND;

  // Room to walk is better than brushing along a wall.
  const wide = cost.slice();
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      if (!cost[i]) continue;
      if ((x > 0 && !cost[i - 1]) || (x < w - 1 && !cost[i + 1]) || (y > 0 && !cost[i - w]) || (y < h - 1 && !cost[i + w])) wide[i] += 0.2;
    }
  }

  const shun = (cx, cy, r, weight) => {
    for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(h - 1, cy + r); y++) {
      for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(w - 1, cx + r); x++) {
        const i = at(x, y), near = r - Math.hypot(x - cx, y - cy);
        if (near > 0 && wide[i]) wide[i] += near * weight;
      }
    }
  };
  for (const m of state.monsters) if (m.id !== target.monsterId) shun(m.tileX, m.tileY, m.isBoss ? 9 : 5, m.isBoss ? 2 : 1.1);
  for (const lair of (REGIONS[state.location] || { lairs: [] }).lairs) {
    if (!state.flags[`defeated_${lair.boss}`] && Math.hypot(target.x - lair.x, target.y - lair.y) > lair.r) shun(lair.x, lair.y, lair.r + 2, 1.5);
  }
  for (const k of state.itemPickups) if (!k.collected && !(k.x === target.x && k.y === target.y) && wide[at(k.x, k.y)]) wide[at(k.x, k.y)] += 3;
  for (const p of currentLocation(state).portals || []) if (inside(p.x, p.y)) wide[at(p.x, p.y)] = BLOCKED_GROUND;
  // Setting foot on the shrine wakes its Guardian: that step is the player's to take.
  if (REGIONS[state.location] && !state.flags.bossDefeated) {
    for (let y = 0; y < h; y++) {
      const x = map[y].indexOf(TILE.SHRINE);
      if (x >= 0) wide[at(x, y)] = BLOCKED_GROUND;
    }
  }
  for (const [x, y] of open) if (inside(x, y)) wide[at(x, y)] = 1;
  return { w, h, cost: wide };
}

// --- the search ------------------------------------------------------------

const navHeap = { keys: new Float32Array(1024), items: new Int32Array(1024), size: 0 };

function heapPush(key, item) {
  const heap = navHeap;
  if (heap.size === heap.items.length) {
    const keys = new Float32Array(heap.size * 2), items = new Int32Array(heap.size * 2);
    keys.set(heap.keys);
    items.set(heap.items);
    Object.assign(heap, { keys, items });
  }
  let i = heap.size++;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (heap.keys[up] <= key) break;
    heap.keys[i] = heap.keys[up];
    heap.items[i] = heap.items[up];
    i = up;
  }
  heap.keys[i] = key;
  heap.items[i] = item;
}

function heapPop() {
  const heap = navHeap, top = heap.items[0];
  const key = heap.keys[--heap.size], item = heap.items[heap.size];
  let i = 0;
  for (;;) {
    let child = i * 2 + 1;
    if (child >= heap.size) break;
    if (child + 1 < heap.size && heap.keys[child + 1] < heap.keys[child]) child++;
    if (heap.keys[child] >= key) break;
    heap.keys[i] = heap.keys[child];
    heap.items[i] = heap.items[child];
    i = child;
  }
  heap.keys[i] = key;
  heap.items[i] = item;
  return top;
}

// Cheapest way out from (sx, sy) until isGoal(index) is met; toward, if given,
// is the [x, y] it aims for. Returns { found (-1 if never), dist, from, seen }.
function searchGround({ w, h, cost }, sx, sy, isGoal, toward = null) {
  const dist = new Float32Array(w * h).fill(Infinity), from = new Int32Array(w * h).fill(-1), seen = new Uint8Array(w * h);
  const ahead = (x, y) => (toward ? Math.hypot(x - toward[0], y - toward[1]) : 0);
  const start = sy * w + sx;
  navHeap.size = 0;
  dist[start] = 0;
  heapPush(ahead(sx, sy), start);
  while (navHeap.size) {
    const i = heapPop();
    if (seen[i]) continue;
    seen[i] = 1;
    if (isGoal(i)) return { found: i, dist, from, seen };
    const x = i % w, y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const n = ny * w + nx;
        if (!cost[n] || seen[n]) continue;
        if (dx && dy && (!cost[i + dx] || !cost[i + dy * w])) continue; // no cutting corners
        const d = dist[i] + cost[n] * (dx && dy ? Math.SQRT2 : 1);
        if (d >= dist[n]) continue;
        dist[n] = d;
        from[n] = i;
        heapPush(d + ahead(nx, ny), n);
      }
    }
  }
  return { found: -1, dist, from, seen };
}

const NEAR_MISS = 6; // tiles from an unreachable target that still count as getting there

// Of everywhere that was reached, the spot closest to (x, y).
function closestReached({ w }, { dist, seen }, x, y) {
  let best = -1, bestGap = NEAR_MISS;
  for (let i = 0; i < seen.length; i++) {
    if (!seen[i]) continue;
    const gap = Math.hypot((i % w) - x, Math.floor(i / w) - y);
    if (gap < bestGap - 0.01 || (gap < bestGap + 0.01 && best >= 0 && dist[i] < dist[best])) {
      best = i;
      bestGap = Math.min(bestGap, gap);
    }
  }
  return best;
}

const STALL_COUNTERS = new Set([TILE.STALL_GOODS, TILE.STALL_SMITH, TILE.STALL_ALCHEMIST, TILE.STALL_HUNTER]);

// Someone behind a stall is spoken to across the counter.
function standingSpot(state, x, y) {
  const below = (state.map[y + 1] || [])[x];
  if (STALL_COUNTERS.has(below)) return [x, y + 2];
  return STALL_COUNTERS.has((state.map[y] || [])[x]) ? [x, y + 1] : [x, y];
}

const NAV_BODY = 0.34; // tiles: the player's radius and a hair

// Whether a body can go straight from a to b without crossing ground dearer
// than `limit`.
function clearStride({ w, h, cost }, a, b, limit = Infinity) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.2);
  const costAt = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : cost[Math.floor(y) * w + Math.floor(x)]);
  for (let i = 0; i <= steps; i++) {
    const t = steps ? i / steps : 1, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    if (costAt(x, y) > limit) return false;
    if (i && (!costAt(x, y) || !costAt(x - NAV_BODY, y - NAV_BODY) || !costAt(x + NAV_BODY, y - NAV_BODY) || !costAt(x - NAV_BODY, y + NAV_BODY) || !costAt(x + NAV_BODY, y + NAV_BODY))) return false;
  }
  return true;
}

const STRIDE_MAX = 14; // tiles of road straightened at a time

// Pulls the staircase of tiles taut, then rounds off its corners. The result
// has a point about every half tile.
function smoothRoute(ground, tiles) {
  const { w, cost } = ground;
  const corners = [tiles[0]];
  for (let i = 0; i < tiles.length - 1;) {
    let next = i + 1, dearest = cost[tiles[next].i];
    for (let j = i + 1, worst = 0; j < tiles.length && j <= i + STRIDE_MAX; j++) {
      worst = Math.max(worst, cost[tiles[j].i]);
      if (j > i + 1 && clearStride(ground, tiles[i], tiles[j], Math.max(worst, dearest) + 0.01)) next = j;
    }
    corners.push(tiles[next]);
    i = next;
  }
  let points = [corners[0]];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1], b = corners[i], steps = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 2));
    for (let s = 1; s <= steps; s++) points.push({ x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps });
  }
  for (let pass = 0; pass < 3; pass++) {
    points = points.map((p, i) => {
      if (!i || i === points.length - 1) return p;
      const a = points[i - 1], b = points[i + 1], eased = { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
      return clearStride(ground, eased, eased) && clearStride(ground, a, eased) && cost[Math.floor(eased.y) * w + Math.floor(eased.x)] ? eased : p;
    });
  }
  return points;
}

// The way to a target from where the player stands, as far as this map goes:
// { points, ground, gate } or null.
function planRoute(state, target) {
  const { map, player: p } = state, w = map[0].length, h = map.length;
  let goal, open = [];
  if (target.loc !== state.location) {
    const next = nextLocationToward(state.location, target.loc);
    if (!next) return null;
    open = currentLocation(state).portals.filter((q) => q.to === next && (!q.canEnter || q.canEnter(state))).map((q) => [q.x, q.y]);
    if (!open.length) return null;
    goal = open[open.length >> 1];
  } else {
    goal = target.monsterId ? [target.x, target.y] : standingSpot(state, target.x, target.y);
  }
  const ground = navGround(state, target, open);
  const sx = Math.max(0, Math.min(w - 1, p.tileX)), sy = Math.max(0, Math.min(h - 1, p.tileY));
  const [gx, gy] = goal, goalIndex = gy * w + gx;
  let found;
  let search;
  if (open.length) {
    const gates = new Set(open.map(([x, y]) => y * w + x));
    search = searchGround(ground, sx, sy, (i) => gates.has(i));
    found = search.found;
  } else if (ground.cost[goalIndex]) {
    search = searchGround(ground, sx, sy, (i) => i === goalIndex, goal);
    found = search.found;
  } else {
    // Solid: any side of it that can be stood beside will do.
    const beside = (i) => Math.abs((i % w) - gx) <= 1 && Math.abs(Math.floor(i / w) - gy) <= 1;
    search = searchGround(ground, sx, sy, beside, goal);
    found = search.found;
  }
  if (found < 0 && !open.length) found = closestReached(ground, search, gx, gy);
  if (found < 0) return null;

  const tiles = [];
  for (let i = found; i >= 0; i = search.from[i]) tiles.push({ i, x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5 });
  tiles.reverse();
  const start = { i: tiles[0].i, x: p.pixelX / TILE_SIZE + 0.5, y: p.pixelY / TILE_SIZE + 0.5 };
  // From wherever in the tile the player is, unless that would clip a corner.
  if (tiles.length > 1 && clearStride(ground, start, tiles[1])) tiles[0] = start;
  else tiles.unshift(start);
  return { points: smoothRoute(ground, tiles), ground, gate: open.length > 0 };
}

const NEAREST_MS = 1500;
let nearestMemo = new Map(); // tile set key -> { at, location, x, y, spot }

// The nearest tile of a kind that can be walked up to, or null.
function nearestReachable(state, tiles) {
  const { map, player: p } = state, now = performance.now(), key = [...tiles].join();
  const memo = nearestMemo.get(key);
  if (memo && memo.location === state.location && now - memo.at < NEAREST_MS && chebyshevDist(memo.x, memo.y, p.tileX, p.tileY) < 3) return memo.spot;
  const ground = navGround(state, { x: -1, y: -1 }, []), { w, h } = ground;
  let spot = null;
  searchGround(ground, p.tileX, p.tileY, (i) => {
    const x = i % w, y = Math.floor(i / w);
    for (const [nx, ny] of [[x, y - 1], [x - 1, y], [x + 1, y], [x, y + 1]]) {
      if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1 || !tiles.has(map[ny][nx])) continue;
      spot = { x: nx, y: ny };
      return true;
    }
    return false;
  });
  nearestMemo.set(key, { at: now, location: state.location, x: p.tileX, y: p.tileY, spot });
  return spot;
}

// --- following it ----------------------------------------------------------

const REPLAN_MS = 450; // at most this often
const REFRESH_MS = 900; // how often a quest's goal is worked out afresh
const STRAYED = 2.6; // tiles off the trail before it is drawn again
const ARRIVED = 0.3; // tiles from the end
const STUCK_MS = 600;
const STUCK_TRIES = 5;

// state.nav: { target, points, at, gate, loc, walking, move, ... } or null.
// Only the player's own; never saved.

function setPath(state, target) {
  const plan = hopsBetween(state.location, target.loc) !== Infinity && planRoute(state, target);
  if (!plan) return false;
  const now = gameNow(), old = state.nav;
  state.nav = {
    target, ...plan, at: 0, loc: state.location, walking: false, move: null,
    plannedAt: now, refreshAt: now + REFRESH_MS, stuck: { x: 0, y: 0, at: now, tries: 0 }, shownAt: old && old.target.label === target.label ? old.shownAt : now,
  };
  return true;
}

function replan(state) {
  const { nav } = state, plan = planRoute(state, nav.target);
  nav.plannedAt = gameNow();
  if (!plan) return false;
  Object.assign(nav, plan, { at: 0, loc: state.location });
  return true;
}

function navTarget(state) {
  return state.nav ? state.nav.target : null;
}

function isAutoNavigating(state) {
  return !!state.nav && state.nav.walking;
}

function navTrail(state) {
  const { nav } = state;
  return nav && nav.loc === state.location && nav.at < nav.points.length - 1 ? nav.points.slice(nav.at) : null;
}

function tilesToTarget(state, target) {
  const p = state.player;
  return Math.hypot(p.pixelX / TILE_SIZE - target.x, p.pixelY / TILE_SIZE - target.y);
}

function placeOf(target, state) {
  return target.loc === state.location ? "" : ` in ${(ZONES[target.loc] || LOCATIONS[target.loc]).name}`;
}

function showPathTo(state, target) {
  if (!setPath(state, target)) {
    flashWorld(state, `There is no way to ${target.label} from here.`, 2200);
    playSound("error");
    return false;
  }
  return true;
}

function clearPath(state) {
  state.nav = null;
}

function startAutoNavigate(state, target) {
  if (!showPathTo(state, target)) return false;
  if (hasArrived(state)) {
    arrive(state);
    return true;
  }
  const p = state.player;
  Object.assign(state.nav, { walking: true, keysFree: false, attackAt: p.lastAttackAt, castAt: p.lastCastAt });
  flashWorld(state, `Walking to ${target.label}${placeOf(target, state)}. Move to stop.${target.note ? ` ${target.note}` : ""}`, 2600);
  playSound("menu_select");
  return true;
}

// Stops walking but leaves the trail lit.
function stopAutoNavigate(state, reason = "You stop walking.") {
  if (!isAutoNavigating(state)) return;
  state.nav.walking = false;
  state.nav.move = null;
  if (reason) flashWorld(state, reason, 1600);
}

function hasArrived(state) {
  const { nav } = state, { target } = nav;
  if (target.loc !== state.location) return false;
  if (target.reach && tilesToTarget(state, target) <= target.reach) {
    const p = state.player;
    if (target.reach > 5 || hasLineOfSight(state, p.pixelX + TILE_SIZE / 2, p.pixelY + TILE_SIZE / 2, (target.x + 0.5) * TILE_SIZE, (target.y + 0.5) * TILE_SIZE)) return true;
  }
  const end = nav.points[nav.points.length - 1];
  return Math.hypot(state.player.pixelX / TILE_SIZE + 0.5 - end.x, state.player.pixelY / TILE_SIZE + 0.5 - end.y) < ARRIVED;
}

function arrive(state) {
  const { nav } = state, { target } = nav, p = state.player;
  const dx = target.x * TILE_SIZE - p.pixelX, dy = target.y * TILE_SIZE - p.pixelY;
  if (Math.hypot(dx, dy) > TILE_SIZE * 0.5) {
    p.facingAngle = Math.atan2(dy, dx);
    p.dir = angleToDir8(p.facingAngle);
  }
  flashWorld(state, `${target.monsterId ? `${target.label} - just ahead.` : `You're there: ${target.label}.`}${target.note ? ` ${target.note}` : ""}`, 2400);
  playSound("quest_progress");
  if (target.questId) stopAutoNavigate(state, null);
  else clearPath(state);
}

// Moves `at` along to the part of the trail beside the player, and returns how
// far off it they are.
function followTrail(state, nav) {
  const x = state.player.pixelX / TILE_SIZE + 0.5, y = state.player.pixelY / TILE_SIZE + 0.5;
  let best = nav.at, off = Infinity;
  for (let i = nav.at; i < Math.min(nav.points.length, nav.at + 10); i++) {
    const d = Math.hypot(nav.points[i].x - x, nav.points[i].y - y);
    if (d < off) {
      off = d;
      best = i;
    }
  }
  nav.at = best;
  return off;
}

// Heads for a point a little way along, so corners are taken in a curve.
function strideFrom(state, nav) {
  const here = { x: state.player.pixelX / TILE_SIZE + 0.5, y: state.player.pixelY / TILE_SIZE + 0.5 };
  const last = nav.points.length - 1;
  let aim = nav.points[Math.min(last, nav.at + 1)];
  for (let i = Math.min(last, nav.at + 3); i > nav.at + 1; i--) {
    if (!clearStride(nav.ground, here, nav.points[i])) continue;
    aim = nav.points[i];
    break;
  }
  const dx = aim.x - here.x, dy = aim.y - here.y, d = Math.hypot(dx, dy);
  return d < 0.05 ? null : { x: dx / d, y: dy / d };
}

function autoWalkVector(state) {
  return isAutoNavigating(state) ? state.nav.move : null;
}

// Why the player has taken over, or null.
function takenOver(state, nav) {
  const p = state.player;
  if (!Input.moveVector()) nav.keysFree = true;
  else if (nav.keysFree) return "You stop walking.";
  if (p.lastAttackAt !== nav.attackAt || p.lastCastAt !== nav.castAt || p.dash || Input.wasPressed("KeyQ")) return "You stop walking.";
  return state.fishing.active || state.placingItem ? "" : null;
}

// A quest's goal shifts as it goes: a monster wanders off or falls, a name is
// ticked off the list. While on foot the quarry isn't swapped for another that
// is only a little nearer.
function refreshQuestTarget(state, nav) {
  const quest = questToFollow(state, nav.target.questId);
  const goal = quest && questNextGoal(state, quest);
  if (!goal) return null;
  const { target } = nav;
  const quarry = target.monsterId && state.monsters.find((m) => m.id === target.monsterId);
  if (quarry && goal.monsterId && goal.monsterId !== quarry.id && tilesToTarget(state, goal) > tilesToTarget(state, { x: quarry.tileX, y: quarry.tileY }) * 0.6) {
    return { ...target, x: quarry.tileX, y: quarry.tileY };
  }
  return { ...goal, questId: target.questId };
}

registerUpdater((state, dt) => {
  const { nav } = state;
  if (!nav) return;
  const now = gameNow();

  if (nav.walking) {
    const why = takenOver(state, nav);
    if (why !== null) stopAutoNavigate(state, why);
  }

  let stale = nav.loc !== state.location;
  if (nav.target.questId && (stale || now >= nav.refreshAt)) {
    nav.refreshAt = now + REFRESH_MS;
    const fresh = refreshQuestTarget(state, nav);
    if (!fresh) {
      clearPath(state);
      return;
    }
    const moved = fresh.loc !== nav.target.loc || (fresh.loc === state.location && Math.hypot(fresh.x - nav.target.x, fresh.y - nav.target.y) > 1.5);
    if (moved || fresh.label !== nav.target.label) stale = true;
    nav.target = fresh;
  }
  const quarry = nav.target.monsterId && state.monsters.find((m) => m.id === nav.target.monsterId);
  if (quarry && Math.hypot(quarry.tileX - nav.target.x, quarry.tileY - nav.target.y) > 1.5) {
    Object.assign(nav.target, { x: quarry.tileX, y: quarry.tileY });
    stale = true;
  }

  if (!stale && followTrail(state, nav) > STRAYED) stale = true;
  if (stale && (nav.loc !== state.location || now - nav.plannedAt > REPLAN_MS)) {
    if (!replan(state)) {
      clearPath(state);
      flashWorld(state, `The way to ${nav.target.label} is lost.`, 1800);
      return;
    }
    followTrail(state, nav);
  }

  if (hasArrived(state)) {
    if (nav.walking) arrive(state);
    else if (!nav.target.questId) clearPath(state);
    return;
  }
  if (nav.walking) walkOn(state, nav, now);
});

function walkOn(state, nav, now) {
  const p = state.player, { stuck } = nav;
  nav.move = strideFrom(state, nav);
  if (now - stuck.at < STUCK_MS) return;
  const held = isStunned(p) || hasStatus(p, "root") || p.knockback;
  if (!held && Math.hypot(p.pixelX - stuck.x, p.pixelY - stuck.y) < TILE_SIZE * 0.2) {
    stuck.tries += 1;
    if (stuck.tries > STUCK_TRIES) {
      stopAutoNavigate(state, "Something is in the way.");
      return;
    }
    if (stuck.tries > 1) replan(state);
  } else {
    stuck.tries = 0;
  }
  Object.assign(stuck, { x: p.pixelX, y: p.pixelY, at: now });
}

GameEvents.on("playerHit", (state) => stopAutoNavigate(state, "You're under attack!"));
GameEvents.on("playerDied", clearPath);
GameEvents.on("newGame", clearPath);
GameEvents.on("gameLoaded", clearPath);

// --- from the quest list ---------------------------------------------------

function questToFollow(state, id) {
  const found = findActiveQuest(state, id);
  return found ? found.quest : availableQuests(state).find((q) => q.id === id) || null;
}

function isQuestPathShown(state, id) {
  return !!state.nav && state.nav.target.questId === id;
}

// The first click on a quest lights the way to it, the second offers to walk it.
function questPathClicked(state, quest) {
  if (findActiveQuest(state, quest.id)) trackQuest(state, quest.id);
  if (takeMakingStep(state, questMakingStep(state, quest))) return clearPath(state);
  if (!isQuestPathShown(state, quest.id)) {
    const goal = questNextGoal(state, quest);
    if (!goal) {
      clearPath(state);
      flashWorld(state, "No one place to go for that one.", 1800);
      playSound("error");
    } else if (showPathTo(state, { ...goal, questId: quest.id })) {
      flashWorld(state, `Follow the lights to ${goal.label}${placeOf(goal, state)}.${goal.note ? ` ${goal.note}` : ""} Click the quest again to walk there.`, 3600);
      playSound("quest_accept");
    }
    return;
  }
  const { target } = state.nav, to = `${target.label}${placeOf(target, state)}`;
  if (isAutoNavigating(state)) {
    Dialogue.show([`You are walking to ${to}.`], {
      instant: true,
      choices: [
        { label: "Stop walking", onSelect: () => stopAutoNavigate(state) },
        { label: "Keep going", cancel: true, onSelect: () => {} },
      ],
    });
    return;
  }
  Dialogue.show([`Walk to ${to} automatically?`], {
    instant: true,
    choices: [
      { label: "Yes, walk there", onSelect: () => startAutoNavigate(state, target) },
      { label: "Hide the path", onSelect: () => clearPath(state) },
      { label: "Not now", cancel: true, onSelect: () => {} },
    ],
  });
}

// --- the trail -------------------------------------------------------------

const TRAIL_GAP = 0.62; // tiles between lights
const TRAIL_NEAR = [0.9, 2.2]; // tiles from the player over which they fade in
const TRAIL_FAR = [9, 15];
const TRAIL_WAVE_MS = 1500, TRAIL_WAVE = 6; // a brighter light runs along every so many
const TRAIL_COLORS = { rim: "#a8641c", body: "#ffd76a", core: "#fff6cf" };

// Lights at even steps along the trail: [{ x, y, n }] in px, n counted from its end
// so they stay put as the player eats up the near side.
function trailLights(state) {
  const points = navTrail(state);
  if (!points) return [];
  const p = state.player, px = p.pixelX / TILE_SIZE + 0.5, py = p.pixelY / TILE_SIZE + 0.5;
  const out = [];
  let left = 0;
  for (let i = points.length - 1, n = 0; i > 0; i--) {
    const a = points[i], b = points[i - 1], len = Math.hypot(b.x - a.x, b.y - a.y);
    for (; left < len; left += TRAIL_GAP, n++) {
      const x = a.x + ((b.x - a.x) * left) / len, y = a.y + ((b.y - a.y) * left) / len, d = Math.hypot(x - px, y - py);
      if (d < TRAIL_NEAR[0] || d > TRAIL_FAR[1]) continue;
      const near = Math.min(1, (d - TRAIL_NEAR[0]) / (TRAIL_NEAR[1] - TRAIL_NEAR[0])), far = Math.min(1, (TRAIL_FAR[1] - d) / (TRAIL_FAR[1] - TRAIL_FAR[0]));
      out.push({ x: x * TILE_SIZE, y: y * TILE_SIZE + 8, n, fade: near * far });
    }
    left -= len;
  }
  return out;
}

function drawTrailLight(ctx, x, y, size, color) {
  ctx.fillStyle = color;
  for (let i = -size; i <= size; i++) {
    const half = size - Math.abs(i);
    ctx.fillRect(x - half * ART * 1.5, y + i * ART, (half * 3 + 1) * ART, ART);
  }
}

registerWorldLayer("ground", (ctx, state) => {
  const { nav } = state;
  if (!nav || nav.loc !== state.location) return;
  const now = gameNow(), grow = Math.min(1, (now - nav.shownAt) / 500);
  const glow = currentLocation(state).lit ? 0 : darknessLevel();
  ctx.save();
  for (const { x, y, n, fade } of trailLights(state)) {
    const wave = (((n + (now / TRAIL_WAVE_MS) * TRAIL_WAVE) % TRAIL_WAVE) + TRAIL_WAVE) % TRAIL_WAVE;
    const lit = Math.max(0, 1 - Math.min(wave, TRAIL_WAVE - wave) / 1.6);
    const sx = Math.round(x / ART) * ART, sy = Math.round((y - lit * 2) / ART) * ART;
    ctx.globalAlpha = fade * grow * (0.16 + 0.2 * lit);
    drawTrailLight(ctx, sx, sy, 4, TRAIL_COLORS.body);
    ctx.globalAlpha = fade * grow * (0.6 + 0.4 * lit);
    drawTrailLight(ctx, sx, sy + ART, 2, TRAIL_COLORS.rim);
    drawTrailLight(ctx, sx, sy, 2, TRAIL_COLORS.body);
    drawTrailLight(ctx, sx, sy, lit > 0.4 ? 1 : 0, TRAIL_COLORS.core);
    if (glow > 0.1 && n % 2 === 0) addLight(sx, sy, 46 + 26 * lit, TRAIL_COLORS.body, fade * (0.3 + 0.3 * lit) * glow);
  }
  ctx.restore();
  drawTrailEnd(ctx, state, nav);
});

// Where the trail leads on this map: the gate, the quarry, or the spot itself.
function trailEnd(state, nav) {
  const quarry = nav.target.monsterId && state.monsters.find((m) => m.id === nav.target.monsterId);
  if (quarry) return { x: quarry.pixelX + TILE_SIZE / 2, y: quarry.pixelY + FEET_DY, r: monsterRadius(quarry) + 10, top: quarry.pixelY - 26 - monsterRadius(quarry) };
  if (nav.target.loc === state.location) {
    const { x, y } = nav.target;
    return { x: (x + 0.5) * TILE_SIZE, y: y * TILE_SIZE + FEET_DY, r: 19, top: y * TILE_SIZE - 30 };
  }
  const end = nav.points[nav.points.length - 1];
  return { x: end.x * TILE_SIZE, y: end.y * TILE_SIZE + 12, r: 22, top: end.y * TILE_SIZE - 34 };
}

function drawTrailEnd(ctx, state, nav) {
  const end = trailEnd(state, nav), beat = (gameNow() / 1100) % 1;
  if (Math.hypot(end.x - state.player.pixelX, end.y - state.player.pixelY) > canvas.width) return;
  ctx.save();
  for (const [grow, alpha] of [[0, 0.75], [beat * 9, 0.5 * (1 - beat)]]) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = TRAIL_COLORS.body;
    const r = end.r + grow, steps = Math.ceil(r * 1.4);
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      if (!grow && i % 5 > 2) continue;
      ctx.fillRect(Math.round((end.x + Math.cos(a) * r) / ART) * ART, Math.round((end.y + Math.sin(a) * r * 0.5) / ART) * ART, ART, ART);
    }
  }
  ctx.restore();
}

const TRAIL_ARROW = [".#####.", ".#####.", ".#####.", "#######", ".#####.", "..###..", "...#..."];

registerWorldLayer("above", (ctx, state) => {
  const { nav } = state;
  if (!nav || nav.loc !== state.location) return;
  // People and the board already have their mark over them.
  const { target } = nav;
  if (target.loc === state.location && !target.monsterId && (findNpcAt(state, target.x, target.y) || state.placedObjects.some((o) => o.x === target.x && o.y === target.y))) return;
  const end = trailEnd(state, nav), bob = Math.round(Math.sin(gameNow() / 230) * 2) * ART;
  const x0 = Math.round(end.x / ART) * ART - 7, y0 = Math.round(Math.max(end.top, Camera.y + 30) / ART) * ART - 14 + bob;
  for (const [inset, color] of [[ART, "#1a1206"], [0, TRAIL_COLORS.body]]) {
    ctx.fillStyle = color;
    TRAIL_ARROW.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === "#") ctx.fillRect(x0 + x * ART - inset, y0 + y * ART - inset, ART + inset * 2, ART + inset * 2);
    });
  }
});

// --- on the HUD ------------------------------------------------------------

const NAV_CHIP_H = 24;

// A line above the hotbar while being walked somewhere, or while a trail that
// belongs to no quest is lit. Clicking it calls either off.
registerHudWidget((ctx, state) => {
  const { nav } = state;
  if (!nav || Dialogue.active || (!nav.walking && nav.target.questId)) return;
  const label = nav.target.label;
  const text = nav.walking ? `Walking to ${label}` : `The way to ${label}`;
  const hint = nav.walking ? "move or click here to stop" : "click here to hide";
  ctx.save();
  ctx.font = `bold 12px ${UI_FONT}`;
  const textW = ctx.measureText(text).width;
  ctx.font = `11px ${UI_FONT}`;
  const w = Math.ceil(textW + ctx.measureText(hint).width) + 46, x = Math.round((canvas.width - w) / 2), y = canvas.height - 134, h = NAV_CHIP_H;
  const hover = pointInRect(Input.mousePos.x, Input.mousePos.y, { x, y, w, h });
  drawUiPanel(ctx, x, y, w, h, { corner: 0, fill: hover ? "rgba(34,30,14,0.92)" : "rgba(10,14,12,0.82)" });
  const step = Math.floor(gameNow() / 220) % 3;
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = nav.walking && i === step ? TRAIL_COLORS.core : i === 2 || !nav.walking ? TRAIL_COLORS.body : TRAIL_COLORS.rim;
    ctx.fillRect(x + 10 + i * 6, y + 10, 4, 4);
  }
  ctx.textAlign = "left";
  ctx.font = `bold 12px ${UI_FONT}`;
  drawHudText(ctx, text, x + 32, y + 16, UI_GOLD);
  ctx.font = `11px ${UI_FONT}`;
  drawHudText(ctx, hint, x + 38 + textW, y + 16, "#9aa89a");
  ctx.restore();
  state.uiHitboxes.hudButtons.push({ x, y, w, h, run: (s) => (isAutoNavigating(s) ? stopAutoNavigate(s) : clearPath(s)) });
});
