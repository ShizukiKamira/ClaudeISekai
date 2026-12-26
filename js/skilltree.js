// ---------------------------------------------------------------------------
// Skills tab: one big tree to look around in. The three talent branches grow
// out of the middle and the class's own skills run down from it as its roots,
// in the order levels unlock them. Beside it is the list of skills the player
// has, and below it the hotbar to put them on. The rules are in talents.js and
// skills.js.
// ---------------------------------------------------------------------------

const TREE_NODE = 42, TREE_SKILL_NODE = 48;
const TREE_ZOOM = { min: 0.5, max: 1.4, start: 0.92 };
const TREE_BRANCH_DIRS = [[-0.94, -0.34], [0, -1], [0.94, -0.34]];
const TREE_ROOT_SPOTS = [[0, 128], [-132, 226], [0, 248], [132, 226], [132, 342], [0, 364], [-132, 342], [0, 470], [-132, 470], [132, 470]];
const TREE_LIST_W = 172, TREE_ROW_H = 36;
const RESPEC_CONFIRM_MS = 3000;

let respecArmedUntil = 0; // performance.now() time the second, confirming click still counts
const treeView = { owner: null, x: 0, y: 0, toX: 0, toY: 0, zoom: TREE_ZOOM.start, focus: null, pan: null, scroll: 0, at: 0 };
const treeLayouts = {}; // class id -> { nodes, links, bounds }

function treeLayout(player) {
  const cls = player.class;
  if (treeLayouts[cls] || !talentTrees(player).length) return treeLayouts[cls];
  const nodes = [{ id: "root", kind: "root", x: 0, y: 0 }], links = [];
  talentTrees(player).forEach((branch, b) => {
    const [dx, dy] = TREE_BRANCH_DIRS[b];
    const tiers = TALENT_TIER_POINTS.map((_, tier) => branch.talents.filter((t) => t.tier === tier).map((talent, i, mates) => {
      const along = 178 + tier * 110, aside = (i - (mates.length - 1) / 2) * 118;
      return { id: talent.id, kind: "talent", talent, branch, x: Math.round(dx * along - dy * aside), y: Math.round(dy * along + dx * aside) };
    }));
    tiers.forEach((tier, i) => {
      nodes.push(...tier);
      for (const to of tier) for (const from of i ? tiers[i - 1] : [nodes[0]]) links.push({ from, to });
    });
  });
  let from = nodes[0];
  classSkillList(cls).forEach((skill, i) => {
    const [x, y] = TREE_ROOT_SPOTS[i];
    const to = { id: skill.id, kind: "skill", skill, x, y };
    nodes.push(to);
    links.push({ from, to });
    from = to;
  });
  const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
  return treeLayouts[cls] = { nodes, links, bounds: { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) } };
}

function treeNode(player, id) {
  const layout = treeLayout(player);
  return (layout && layout.nodes.find((n) => n.id === id)) || null;
}

function lookAtNode(node, { jump = false } = {}) {
  Object.assign(treeView, { toX: node.x, toY: node.y });
  if (jump) Object.assign(treeView, { x: node.x, y: node.y });
}

// The places of the tab, from the box the menu gives it.
function treePlaces(x = 90, y = 96, w = 620) {
  const bottom = y + 432;
  const view = { x: x + TREE_LIST_W + 12, y: y + 26, w: w - TREE_LIST_W - 12, h: bottom - 44 - y - 26 };
  return { view, list: { x, y: y + 26, w: TREE_LIST_W, h: view.h }, bar: { x, y: bottom - 34 }, top: y };
}

function syncTreeView(state) {
  const v = treeView, p = state.player, { bounds } = treeLayout(p);
  if (v.owner !== p) Object.assign(v, { owner: p, x: 0, y: -40, toX: 0, toY: -40, zoom: TREE_ZOOM.start, focus: null, pan: null, scroll: 0 });
  const now = performance.now(), ease = 1 - Math.exp(-Math.min(100, now - v.at) / 90);
  v.at = now;
  v.toX = uiClamp(v.toX, bounds.left - 60, bounds.right + 60);
  v.toY = uiClamp(v.toY, bounds.top - 60, bounds.bottom + 60);
  if (v.pan) Object.assign(v, { x: v.toX, y: v.toY });
  v.x += (v.toX - v.x) * ease;
  v.y += (v.toY - v.y) * ease;
}

function unlockedSkills(player) {
  return classSkillList(player.class).filter((s) => isSkillUnlocked(player, s));
}

function skillHasKey(player, skill) {
  return skill.type === "active" && isSkillUnlocked(player, skill);
}

// The nearest node in the direction of an arrow key.
function treeNeighbour(player, from, dx, dy) {
  let best = null, bestCost = Infinity;
  for (const n of treeLayout(player).nodes) {
    const ahead = (n.x - from.x) * dx + (n.y - from.y) * dy;
    const aside = Math.abs((n.x - from.x) * dy) + Math.abs((n.y - from.y) * dx);
    const cost = ahead + aside * 2;
    if (n !== from && ahead > 8 && cost < bestCost) [best, bestCost] = [n, cost];
  }
  return best;
}

function hoveredTreeNode(state) {
  if (state.dragging || treeView.pan || state.contextMenu) return null;
  const { x, y } = Input.mousePos;
  const hit = uiHitAt(state.uiHitboxes.skillCards || [], { x, y }) || (!uiHitAt(state.uiHitboxes.treeCard || [], { x, y }) && uiHitAt(state.uiHitboxes.treeNodes || [], { x, y }));
  return hit ? treeNode(state.player, hit.id) : null;
}

function panTree(state) {
  const v = treeView, { view } = treePlaces();
  const { mouseDownPos: down, mousePos: at } = Input;
  if (!v.pan && down && Input.mouseIsDown && !state.dragging && !hotbarPress && pointInRect(down.x, down.y, view)
    && !uiHitAt([...(state.uiHitboxes.treeCard || []), ...(state.uiHitboxes.treeButtons || [])], down)) {
    v.pan = { x: down.x, y: down.y, fromX: v.x, fromY: v.y, moved: false };
    Input.mouseDownPos = null;
  }
  if (!v.pan) return;
  const to = Input.mouseUpPos || at;
  if (Math.hypot(to.x - v.pan.x, to.y - v.pan.y) > DRAG_THRESHOLD) v.pan.moved = true;
  if (v.pan.moved) Object.assign(v, { toX: v.pan.fromX - (to.x - v.pan.x) / v.zoom, toY: v.pan.fromY - (to.y - v.pan.y) / v.zoom });
  if (Input.mouseIsDown) return;
  if (v.pan.moved) Input.clickPos = null; // the end of a drag is not a click on what is below
  v.pan = null;
}

function zoomTree(steps) {
  const v = treeView, { view } = treePlaces();
  const mx = Input.mousePos.x - view.x - view.w / 2, my = Input.mousePos.y - view.y - view.h / 2;
  const zoom = uiClamp(v.zoom * 1.12 ** steps, TREE_ZOOM.min, TREE_ZOOM.max);
  // What is under the mouse stays under it.
  v.x += mx / v.zoom - mx / zoom;
  v.y += my / v.zoom - my / zoom;
  Object.assign(v, { zoom, toX: v.x, toY: v.y });
}

function useTreeNode(state, node, at) {
  if (node.kind === "talent") learnTalent(state, node.talent.id);
  else if (node.kind === "skill" && skillHasKey(state.player, node.skill)) openSkillHotbarMenu(state, node.skill, at.x, at.y);
}

function treeNodeOnScreen(node) {
  const { view } = treePlaces(), v = treeView;
  return { x: view.x + view.w / 2 + (node.x - v.x) * v.zoom, y: view.y + view.h / 2 + (node.y - v.y) * v.zoom };
}

function clickTreeButton(state, action) {
  const p = state.player;
  if (action === "respec") {
    const sure = performance.now() < respecArmedUntil;
    respecArmedUntil = sure ? 0 : performance.now() + RESPEC_CONFIRM_MS;
    if (sure) respecTalents(state);
  } else if (action === "use") {
    const node = treeNode(p, treeView.focus);
    if (node) useTreeNode(state, node, Input.mousePos);
  } else {
    const branch = talentTrees(p).find((b) => b.id === action);
    lookAtNode(branch ? treeNode(p, branch.talents.find((t) => t.tier === 1).id) : { x: 0, y: 270 });
    playSound("menu_move");
  }
}

function updateSkillsTab(state) {
  const p = state.player, v = treeView;
  if (!treeLayout(p)) return;
  syncTreeView(state);
  const boxes = state.uiHitboxes;
  const inCard = (pos) => uiHitAt(boxes.treeCard || [], pos);
  const cards = [...(boxes.skillCards || []), ...(boxes.treeNodes || [])]
    .map((box) => ({ box, node: treeNode(p, box.id) }))
    .filter(({ node, box }) => node.kind === "skill" && skillHasKey(p, node.skill) && !(Input.mouseDownPos && box.tree && inCard(Input.mouseDownPos)))
    .map(({ box, node }) => ({ from: "skill", idx: 0, itemId: node.id, box }));
  trackHotbarDrag(state, cards, "skillHotbarSlots");
  panTree(state);

  const { list, view } = treePlaces();
  if (Input.wheelDelta) {
    const { x, y } = Input.mousePos;
    if (pointInRect(x, y, list)) v.scroll = uiClamp(v.scroll + Math.sign(Input.wheelDelta), 0, Math.max(0, unlockedSkills(p).length - Math.floor(list.h / TREE_ROW_H)));
    else if (pointInRect(x, y, view)) zoomTree(-Math.sign(Input.wheelDelta));
  }

  for (const [key, dx, dy] of [["ArrowRight", 1, 0], ["ArrowLeft", -1, 0], ["ArrowDown", 0, 1], ["ArrowUp", 0, -1]]) {
    if (!Input.wasPressed(key)) continue;
    const next = treeNeighbour(p, treeNode(p, v.focus) || treeNode(p, "root"), dx, dy);
    if (!next) continue;
    v.focus = next.id;
    lookAtNode(next);
    playSound("menu_move");
  }
  const focused = treeNode(p, v.focus);
  if (focused && Input.confirmPressed()) useTreeNode(state, focused, treeNodeOnScreen(focused));

  const under = hoveredTreeNode(state) || focused;
  for (let i = 0; i < HOTBAR_SIZE; i++) {
    if (!Input.wasPressed(`Digit${i + 1}`) || !under || under.kind !== "skill" || under.skill.type !== "active") continue;
    if (isSkillUnlocked(p, under.skill)) assignSkillToSlot(state, under.skill, i);
    else flashMenu(state, `${under.skill.name} unlocks at level ${under.skill.level}.`);
  }

  if (Input.rightClickPos) {
    const hit = uiHitAt(boxes.skillCards || [], Input.rightClickPos) || (!inCard(Input.rightClickPos) && uiHitAt(boxes.treeNodes || [], Input.rightClickPos));
    const node = hit && treeNode(p, hit.id);
    if (node && node.kind === "skill") useTreeNode(state, node, Input.rightClickPos);
    Input.rightClickPos = null;
  }

  const click = Input.clickPos;
  if (!click) return;
  Input.clickPos = null;
  const button = uiHitAt(boxes.treeButtons || [], click), row = uiHitAt(boxes.skillCards || [], click);
  if (button) return clickTreeButton(state, button.action);
  if (row) {
    v.focus = row.id;
    lookAtNode(treeNode(p, row.id));
    playSound("menu_move");
    return;
  }
  if (inCard(click) || !pointInRect(click.x, click.y, view)) return;
  const hit = uiHitAt(boxes.treeNodes || [], click);
  const node = hit && treeNode(p, hit.id);
  if (node && node.kind === "talent" && node.id === v.focus) useTreeNode(state, node, click);
  else if (node ? node.id !== v.focus : v.focus) playSound("menu_move");
  v.focus = node && node.kind !== "root" ? node.id : null;
}

// --- drawing ---------------------------------------------------------------

function treeLinkColor(player, { from, to }) {
  if (to.kind === "skill") return isSkillUnlocked(player, to.skill) ? "#c99a45" : null;
  const open = branchPoints(player, to.branch) >= TALENT_TIER_POINTS[to.talent.tier];
  return open && (from.kind === "root" || talentRank(player, from.talent.id)) && talentRank(player, to.talent.id) ? to.branch.color : null;
}

function drawTreeLinks(ctx, player, links) {
  ctx.lineCap = "round";
  for (const link of links) {
    const { from, to } = link, lit = treeLinkColor(player, link);
    const bend = to.kind === "skill" ? 0 : 0.12;
    const mx = (from.x + to.x) / 2 + (to.y - from.y) * bend, my = (from.y + to.y) / 2 - (to.x - from.x) * bend;
    for (const [width, color] of [[9, "#0a0f0c"], [5, lit || "#3a4438"]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(mx, my, to.x, to.y);
      ctx.stroke();
    }
  }
}

// The talents that change a skill, and the skill a talent changes.
function relatedNodes(player, node) {
  if (!node || node.kind === "root") return [];
  if (node.kind === "skill") return talentsForSkill(player, node.id).map((t) => treeNode(player, t.id));
  return node.talent.skill ? [treeNode(player, node.talent.skill)].filter(Boolean) : [];
}

function drawTreeRelations(ctx, node, related) {
  ctx.save();
  ctx.strokeStyle = "rgba(255,242,176,0.75)";
  ctx.lineWidth = 2;
  ctx.setLineDash([3, 8]);
  ctx.lineDashOffset = -performance.now() / 60;
  for (const other of related) {
    ctx.beginPath();
    ctx.moveTo(node.x, node.y);
    ctx.lineTo(other.x, other.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTreeLabel(ctx, text, x, y, color, size = 11) {
  ctx.font = `bold ${size}px ${UI_FONT}`;
  ctx.textAlign = "center";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#0a0f0c";
  ctx.lineJoin = "round";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.textAlign = "left";
}

function drawTreeTalent(ctx, player, node, { focused, related }) {
  const { talent, branch, x, y } = node;
  const rank = talentRank(player, talent.id), full = rank >= talent.max;
  const open = branchPoints(player, branch) >= TALENT_TIER_POINTS[talent.tier];
  const ready = !talentBlocker(player, talent.id);
  const s = TREE_NODE, left = x - s / 2, top = y - s / 2;
  if (ready || focused || related) {
    ctx.fillStyle = focused ? "rgba(255,255,255,0.28)" : related ? "rgba(255,242,176,0.3)" : `rgba(246,217,122,${(0.16 + 0.1 * Math.sin(performance.now() / 300)).toFixed(3)})`;
    ctx.fillRect(left - 6, top - 6, s + 12, s + 12);
  }
  ctx.fillStyle = rank ? "#2c3a2a" : "#141b15";
  ctx.fillRect(left, top, s, s);
  ctx.save();
  if (!rank) ctx.globalAlpha = ready ? 0.85 : open ? 0.55 : 0.28;
  drawTalentIcon(ctx, talent.icon, x, y, 28);
  ctx.restore();
  ctx.strokeStyle = focused ? "#ffffff" : full ? "#e8c97a" : rank || ready ? branch.color : "#4a564a";
  ctx.lineWidth = full || focused ? 3 : 2;
  ctx.strokeRect(left, top, s, s);
  const badge = `${rank}/${talent.max}`;
  ctx.font = `bold 10px ${UI_FONT}`;
  const bw = Math.ceil(ctx.measureText(badge).width) + 8;
  ctx.fillStyle = "#0b100c";
  ctx.fillRect(x + s / 2 - bw + 6, y + s / 2 - 8, bw, 14);
  ctx.fillStyle = full ? "#e8c97a" : rank ? "#7cd68a" : "#9aa89a";
  ctx.fillText(badge, x + s / 2 - bw + 10, y + s / 2 + 3);
  drawTreeLabel(ctx, talent.name, x, y + s / 2 + 17, open ? "#e4e9e0" : "#7f8c7f");
}

function drawTreeSkill(ctx, player, node, { focused, related }) {
  const { skill, x, y } = node;
  const unlocked = isSkillUnlocked(player, skill), r = TREE_SKILL_NODE / 2;
  const disc = (radius, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  if (focused || related) disc(r + 7, focused ? "rgba(255,255,255,0.28)" : "rgba(255,242,176,0.3)");
  disc(r + 2, focused ? "#ffffff" : unlocked ? (skill.type === "passive" ? "#8ec9e8" : "#e8c97a") : "#4a564a");
  disc(r - 1, unlocked ? "#2a2f26" : "#141b15");
  ctx.save();
  if (!unlocked) ctx.globalAlpha = 0.3;
  SKILL_ICON_DRAWERS[skill.id](ctx, x, y, 30);
  ctx.restore();
  drawTreeLabel(ctx, skill.name, x, y + r + 16, unlocked ? "#f2f2ec" : "#7f8c7f");
  drawTreeLabel(ctx, unlocked ? (skill.type === "passive" ? "Passive" : "") : `Level ${skill.level}`, x, y + r + 29, unlocked ? "#8ec9e8" : "#e88a5a", 10);
  const key = player.hotbar.indexOf(skill.id);
  if (key < 0) return;
  ctx.fillStyle = "#1f3a24";
  ctx.fillRect(x + r - 9, y - r - 3, 17, 17);
  ctx.strokeStyle = "#7cd68a";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + r - 8.5, y - r - 2.5, 16, 16);
  ctx.font = `bold 12px ${UI_FONT}`;
  ctx.textAlign = "center";
  ctx.fillStyle = "#d8f5dc";
  ctx.fillText(String(key + 1), x + r - 0.5, y - r + 10);
  ctx.textAlign = "left";
}

function drawTreeRoot(ctx, player) {
  const cls = CLASSES[player.class];
  for (const [r, color] of [[36, "#0a0f0c"], [33, cls.color], [28, "#1a231b"]]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
  drawTreeLabel(ctx, `Lv ${player.level}`, 0, 5, "#f6d97a", 16);
}

// Specks in the dark that slide slower than the tree, so moving about reads.
function drawTreeBackdrop(ctx, view) {
  ctx.fillStyle = "#0c120e";
  ctx.fillRect(view.x, view.y, view.w, view.h);
  for (const [depth, count, size, color] of [[0.25, 46, 2, "#1d2a20"], [0.55, 34, 3, "#26382a"]]) {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const sx = (i * 197 + 31) % 611 - treeView.x * depth * treeView.zoom, sy = (i * 131 + 17) % 467 - treeView.y * depth * treeView.zoom;
      ctx.fillRect(view.x + ((sx % view.w) + view.w) % view.w, view.y + ((sy % view.h) + view.h) % view.h, size, size);
    }
  }
}

function drawTreeBranchNames(ctx, player) {
  talentTrees(player).forEach((branch, b) => {
    const [dx, dy] = TREE_BRANCH_DIRS[b], along = 340;
    const x = dx * along + (dx ? 0 : 104), y = dy * along - (dx ? 84 : 0);
    drawTreeLabel(ctx, branch.name, x, y, branch.color, 26);
    const spent = branchPoints(player, branch), next = TALENT_TIER_POINTS.find((n) => n > spent);
    drawTreeLabel(ctx, next ? `${spent} spent, next at ${next}` : `${spent} spent`, x, y + 17, "#9aa89a", 11);
  });
  drawTreeLabel(ctx, `${CLASSES[player.class].name} skills`, 128, 132, "#e8c97a", 22);
  drawTreeLabel(ctx, "New ones come with levels", 128, 149, "#9aa89a", 11);
}

function clippedBox(box, view) {
  const x = Math.max(box.x, view.x), y = Math.max(box.y, view.y);
  const w = Math.min(box.x + box.w, view.x + view.w) - x, h = Math.min(box.y + box.h, view.y + view.h) - y;
  return w > 0 && h > 0 ? { ...box, x, y, w, h } : null;
}

function renderTree(ctx, state, view, shown) {
  const p = state.player, v = treeView, { nodes, links } = treeLayout(p);
  const related = relatedNodes(p, shown);
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.x, view.y, view.w, view.h);
  ctx.clip();
  drawTreeBackdrop(ctx, view);
  ctx.translate(view.x + view.w / 2, view.y + view.h / 2);
  ctx.scale(v.zoom, v.zoom);
  ctx.translate(-v.x, -v.y);
  drawTreeBranchNames(ctx, p);
  drawTreeLinks(ctx, p, links);
  if (related.length) drawTreeRelations(ctx, shown, related);
  for (const node of nodes) {
    const look = { focused: node === shown, related: related.includes(node) };
    if (node.kind === "talent") drawTreeTalent(ctx, p, node, look);
    else if (node.kind === "skill") drawTreeSkill(ctx, p, node, look);
    else drawTreeRoot(ctx, p);
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(232,201,122,0.45)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(view.x, view.y, view.w, view.h);

  state.uiHitboxes.treeNodes = nodes.filter((n) => n.kind !== "root").map((n) => {
    const at = treeNodeOnScreen(n), half = ((n.kind === "skill" ? TREE_SKILL_NODE : TREE_NODE) / 2 + 3) * v.zoom;
    return clippedBox({ id: n.id, tree: true, x: at.x - half, y: at.y - half, w: half * 2, h: half * 2 + 14 * v.zoom }, view);
  }).filter(Boolean);
}

function treeButton(ctx, state, action, label, x, y, w, h, { tone = "#c7a75f", lit = false } = {}) {
  const over = pointInRect(Input.mousePos.x, Input.mousePos.y, { x, y, w, h });
  ctx.fillStyle = lit || over ? "rgba(232,201,122,0.26)" : "rgba(20,28,20,0.92)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = tone;
  ctx.lineWidth = 1.25;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = "#f2f2ec";
  ctx.textAlign = "center";
  drawFitted(ctx, label, x + w / 2, y + h / 2 + 4, w - 10, 12);
  ctx.textAlign = "left";
  state.uiHitboxes.treeButtons.push({ action, x, y, w, h });
}

// Everything about the node picked out, over the bottom of the tree.
function treeCardText(player, node) {
  if (node.kind === "talent") {
    const { talent, branch } = node, rank = talentRank(player, talent.id);
    const blocker = talentBlocker(player, talent.id), skill = talent.skill && findClassSkillById(player.class, talent.skill);
    return {
      title: talent.name, sub: `${branch.name} talent  ${rank}/${talent.max}${skill ? `   Changes ${skill.name}` : ""}`,
      body: [
        ...(rank ? [{ text: talent.describe(rank), color: "#dbe3db" }] : []),
        ...(rank < talent.max ? [{ text: `${rank ? "Next: " : ""}${talent.describe(rank + 1)}`, color: rank ? "#9ac8a2" : "#dbe3db" }] : []),
        ...(blocker ? [{ text: blocker, color: rank >= talent.max ? "#e8c97a" : "#e88a5a" }] : []),
      ],
      button: blocker ? null : "Learn it",
    };
  }
  const { skill } = node, unlocked = isSkillUnlocked(player, skill), key = player.hotbar.indexOf(skill.id);
  const changers = talentsForSkill(player, skill.id).map((t) => `${t.name} ${talentRank(player, t.id)}/${t.max}`);
  return {
    title: skill.name,
    sub: skill.type === "passive" ? "Passive skill, always on" : `${skillMpCost(player, skill)} MP   ${secsText(skillCooldownMs(player, skill))} cooldown   ${key >= 0 ? `On key ${key + 1}` : unlocked ? "Not on the hotbar" : ""}`,
    body: [
      { text: describeSkill(player, skill), color: "#dbe3db" },
      ...(changers.length ? [{ text: `Changed by ${changers.join(", ")}`, color: "#e8c97a" }] : []),
      ...(unlocked ? [] : [{ text: `Unlocks at level ${skill.level}.`, color: "#e88a5a" }]),
    ],
    button: skillHasKey(player, skill) ? "Choose its key" : null,
  };
}

function renderTreeCard(ctx, state, node, view) {
  const { title, sub, body, button } = treeCardText(state.player, node);
  const pad = 12, w = view.w - 16, x = view.x + 8;
  ctx.font = `12px ${UI_FONT}`;
  const lines = body.flatMap(({ text, color }) => wrapLines(ctx, text, w - pad * 2).map((line) => ({ line, color })));
  const h = 46 + lines.length * 15 + 4, y = view.y + view.h - h - 8;
  ctx.fillStyle = "rgba(8,12,9,0.94)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = node.kind === "talent" ? node.branch.color : "#e8c97a";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  const textW = w - pad * 2 - (button ? 116 : 0);
  ctx.fillStyle = "#f6d97a";
  drawFitted(ctx, title, x + pad, y + 18, textW, 15, "bold");
  ctx.fillStyle = "#9aa89a";
  drawFitted(ctx, sub, x + pad, y + 33, textW, 11);
  ctx.font = `12px ${UI_FONT}`;
  lines.forEach(({ line, color }, i) => {
    ctx.fillStyle = color;
    ctx.fillText(line, x + pad, y + 51 + i * 15);
  });
  // Only what was clicked keeps its card, so only that one can be pressed.
  if (node.id !== treeView.focus) return;
  state.uiHitboxes.treeCard.push({ x, y, w, h });
  if (button) treeButton(ctx, state, "use", button, x + w - pad - 108, y + 9, 108, 24, { tone: "#7cd68a" });
}

function renderSkillList(ctx, state, list, shown) {
  const p = state.player, skills = unlockedSkills(p);
  const room = Math.floor(list.h / TREE_ROW_H), v = treeView;
  v.scroll = uiClamp(v.scroll, 0, Math.max(0, skills.length - room));
  skills.slice(v.scroll, v.scroll + room).forEach((skill, i) => {
    const y = list.y + i * TREE_ROW_H, h = TREE_ROW_H - 4, lit = shown && shown.id === skill.id;
    ctx.fillStyle = lit ? "rgba(232,201,122,0.18)" : "rgba(20,28,20,0.75)";
    ctx.fillRect(list.x, y, list.w, h);
    ctx.strokeStyle = lit ? "#e8c97a" : "rgba(199,167,95,0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(list.x + 0.5, y + 0.5, list.w - 1, h - 1);
    SKILL_ICON_DRAWERS[skill.id](ctx, list.x + 17, y + h / 2, 22);
    const key = p.hotbar.indexOf(skill.id), textW = list.w - 38 - (key >= 0 ? 28 : 6);
    ctx.fillStyle = "#f2f2ec";
    drawFitted(ctx, skill.name, list.x + 34, y + 14, textW, 12, "bold");
    ctx.fillStyle = skill.type === "passive" ? "#8ec9e8" : key >= 0 ? "#7cd68a" : "#e8b07a";
    drawFitted(ctx, skill.type === "passive" ? "Passive" : key >= 0 ? `On key ${key + 1}` : "Drag onto a key", list.x + 34, y + 27, textW, 10);
    if (key >= 0) drawKeyCap(ctx, String(key + 1), list.x + list.w - 26, y + 6);
    state.uiHitboxes.skillCards.push({ id: skill.id, skill, x: list.x, y, w: list.w, h });
  });
  const next = classSkillList(p.class).find((s) => !isSkillUnlocked(p, s));
  const used = Math.min(room, skills.length) * TREE_ROW_H;
  if (next && used + 34 < list.h) {
    ctx.fillStyle = "#8a9a8a";
    drawFitted(ctx, `Next: ${next.name}`, list.x + 4, list.y + used + 14, list.w - 8, 11);
    drawFitted(ctx, `at level ${next.level}`, list.x + 4, list.y + used + 28, list.w - 8, 11);
  }
}

function renderSkillsTab(ctx, state, x, y, w) {
  const p = state.player;
  const hovered = hoveredTreeNode(state); // by last frame's boxes, before they go
  Object.assign(state.uiHitboxes, { skillCards: [], treeNodes: [], treeButtons: [], treeCard: [] });
  if (!treeLayout(p)) return;
  if (treeView.owner !== p) syncTreeView(state);
  const { view, list, bar, top } = treePlaces(x, y, w);

  ctx.fillStyle = "#e8c97a";
  drawFitted(ctx, "Your skills", list.x, top + 15, list.w, 13, "bold");
  const jumps = [...talentTrees(p).map((b) => ({ action: b.id, label: b.name, tone: b.color })), { action: "roots", label: "Skills", tone: "#e8c97a" }];
  jumps.forEach((j, i) => treeButton(ctx, state, j.action, j.label, view.x + i * 74, top, 69, 21, { tone: j.tone }));
  const left = p.talentPoints;
  ctx.textAlign = "right";
  ctx.fillStyle = left > 0 ? "#f6d97a" : "#8a9a8a";
  drawFitted(ctx, left > 0 ? `${left} point${left === 1 ? "" : "s"} to spend` : "No points to spend", view.x + view.w, top + 15, view.w - jumps.length * 74 - 6, 13, "bold");
  ctx.textAlign = "left";

  const shown = hovered || treeNode(p, treeView.focus);
  renderSkillList(ctx, state, list, shown);
  renderTree(ctx, state, view, shown);
  if (shown && shown.kind !== "root") renderTreeCard(ctx, state, shown, view);

  renderHotbarRow(ctx, state, bar.x, bar.y, 34, "skillHotbarSlots");
  const sideX = bar.x + HOTBAR_SIZE * 40 + 10, sideW = x + w - sideX;
  ctx.fillStyle = "#9aa89a";
  drawFitted(ctx, "Drag a skill onto a key,", sideX, bar.y + 13, sideW - 122, 11);
  drawFitted(ctx, "or point and press 1-9.", sideX, bar.y + 27, sideW - 122, 11);
  if (Object.keys(p.talents).length) {
    const armed = performance.now() < respecArmedUntil;
    treeButton(ctx, state, "respec", armed ? "Click again to reset" : `Reset talents (${respecCost(p)}g)`, x + w - 116, bar.y + 4, 116, 26, { tone: armed ? "#e84f4f" : p.gold >= respecCost(p) ? "#c7a75f" : "#5a6a5a" });
  }
  renderHotbarDragOverlay(ctx, state, "skillHotbarSlots");
}

registerMenuTab({
  id: "skills",
  label: "Skills",
  order: 20,
  hotkey: ["KeyK", "KeyN"],
  hint: "Drag to look around   Wheel zooms   Click a talent, then again to learn it",
  update: updateSkillsTab,
  render: renderSkillsTab,
});
