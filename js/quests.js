// ---------------------------------------------------------------------------
// Quest engine: progress tracking, accepting and handing in, the conversations
// around both, and the notice board's bounties. Content is in questdata.js,
// drawing in questui.js.
//
// Nothing listens for "progress on quest X". Everything the player does is
// counted once in a lifetime tally, a quest remembers the tallies it was
// accepted at, and progress is the difference - so doing things out of order,
// before the quest or while it sits unread, can never strand one.
//
// Emits "questAccepted" { quest } and "questCompleted" { quest }.
// ---------------------------------------------------------------------------

const QUESTS_BY_ID = Object.fromEntries(QUESTS.map((q) => [q.id, q]));
const QUEST_BOARD_ID = "quest_board";
const QUEST_TICK_MS = 250;
const FINAL_BOSS_ID = "guardian";
const MAX_BOUNTIES = 2; // pinned up and taken, together

// The saved state, on player.quests:
// {
//   active: { id: { base, seen, ready, heard, def? } }, base = tallies at
//     acceptance, seen = progress last announced, def = the quest itself for a
//     generated bounty
//   done: { id: when }, tracked: id | null, tally: { key: n },
//   board: { offers, day, level, seq, done }
// }
// Filled in on demand, so a save from before quests existed needs no migration.
function questLog(state) {
  const p = state.player;
  const isObject = (v) => v && typeof v === "object" && !Array.isArray(v);
  const fresh = !isObject(p.quests);
  if (fresh) p.quests = {};
  const log = p.quests;
  for (const key of ["active", "done", "tally", "board"]) {
    if (!isObject(log[key])) log[key] = {};
  }
  if (!Array.isArray(log.board.offers)) log.board = { offers: [], day: -1, level: 0, seq: 0, done: 0 };
  if (log.tracked === undefined) log.tracked = null;
  if (fresh) {
    if (state.flags.metFox) log.done.main_wake = 0;
    else startQuest(state, QUESTS_BY_ID.main_wake);
  }
  return log;
}

// --- tallies ---------------------------------------------------------------

function bumpQuestTally(state, keys, by = 1) {
  const tally = questLog(state).tally;
  for (const key of keys) tally[key] = (tally[key] || 0) + by;
}

function questTally(state, key) {
  return questLog(state).tally[key] || 0;
}

function objectiveTallyKeys(o) {
  switch (o.kind) {
    case "kill":
      return [].concat(o.species || "*").map((s) => `kill:${s}${o.rank ? `:${o.rank}` : ""}`);
    case "craft":
      return [`craft:${o.item}`];
    case "gather":
      return [`gather:${o.what}`];
    case "fish":
      return [`fish:${o.item || "*"}`];
    case "talk":
      return [`talk:${o.npc}`];
    default:
      return [];
  }
}

function objectiveTally(state, o) {
  return objectiveTallyKeys(o).reduce((n, key) => n + questTally(state, key), 0);
}

function currentZoneId(state) {
  if (typeof zoneAt !== "function") return null;
  const zone = zoneAt(state, state.player.tileX, state.player.tileY);
  return zone ? zone.id : null;
}

function hasVisited(state, { zone, location }) {
  if (zone) return questTally(state, `zone:${zone}`) > 0;
  return questTally(state, `location:${location}`) > 0 || state.location === location || !!state.locationStore[location];
}

function hasBeatenBoss(state, id) {
  return !!state.flags[`defeated_${id}`] || questTally(state, `boss:${id}`) > 0 || (id === FINAL_BOSS_ID && !!state.flags.bossDefeated);
}

function questItemQty(state, itemId) {
  return state.player.inventory.reduce((n, e) => n + (e && e.item === itemId ? e.qty : 0), 0);
}

// Whether the player has ever had one, for a find that may since have been
// sold - including one picked up before the tallies existed.
function hasEverHeld(state, itemId) {
  const picked = (bundle) => ((bundle && bundle.itemPickups) || []).some((k) => k.item === itemId && k.collected);
  return hasItem(state, itemId) || questTally(state, `gain:${itemId}`) > 0 || picked(state) || Object.values(state.locationStore).some(picked);
}

// --- objectives ------------------------------------------------------------

function objectiveNeed(o) {
  return o.kind === "level" ? o.level : o.count || 1;
}

function objectiveProgress(state, quest, rec, i) {
  const o = quest.objectives[i];
  const need = objectiveNeed(o);
  let n;
  switch (o.kind) {
    case "collect":
      n = o.ever && hasEverHeld(state, o.item) ? need : questItemQty(state, o.item);
      break;
    case "level":
      n = state.player.level;
      break;
    case "boss":
      n = hasBeatenBoss(state, o.boss) ? 1 : 0;
      break;
    case "enter":
      n = hasVisited(state, o) ? 1 : 0;
      break;
    default:
      n = objectiveTally(state, o) - (o.ever ? 0 : (rec.base && rec.base[i]) || 0);
  }
  return Math.max(0, Math.min(need, n));
}

function isObjectiveDone(state, quest, rec, i) {
  return objectiveProgress(state, quest, rec, i) >= objectiveNeed(quest.objectives[i]);
}

function isQuestReady(state, quest, rec) {
  return quest.objectives.every((o, i) => isObjectiveDone(state, quest, rec, i));
}

function questSpeciesName(id) {
  return typeof ENEMIES !== "undefined" && ENEMIES[id] ? ENEMIES[id].name : QUEST_NAMES[id] || id;
}

function questNpc(id) {
  return NPCS.find((n) => n.id === id) || null;
}

function questGiverName(id) {
  if (id === QUEST_BOARD_ID) return "the notice board";
  const npc = questNpc(id);
  return npc ? npc.name : id;
}

function objectiveLabel(o) {
  if (o.text) return o.text;
  const itemName = (id) => (ITEMS[id] ? ITEMS[id].name : id);
  switch (o.kind) {
    case "kill": {
      const name = o.species ? [].concat(o.species).map(questSpeciesName).join(" / ") : "Monsters";
      return `${o.rank === "elite" ? "Elite " : ""}${name} defeated`;
    }
    case "collect":
      return itemName(o.item);
    case "craft":
      return `${itemName(o.item)} crafted`;
    case "gather":
      return { tree: "Trees felled", rock: "Boulders mined", forage: "Patches foraged" }[o.what];
    case "fish":
      return o.item ? `${itemName(o.item)} caught` : "Fish caught";
    case "talk":
      return `Speak with ${questGiverName(o.npc)}`;
    case "enter":
      return `Reach ${QUEST_NAMES[o.zone || o.location] || (LOCATIONS[o.location] || {}).name || o.zone || o.location}`;
    case "level":
      return `Reach level ${o.level}`;
    case "boss":
      return `Defeat ${QUEST_NAMES[o.boss] || o.boss}`;
    default:
      return "";
  }
}

// --- finding quests --------------------------------------------------------

function questTurnIn(quest) {
  return quest.turnIn || quest.giver;
}

// Everything in progress, main story first. Ids this version doesn't know (a
// save from another build) are skipped rather than dropped.
function activeQuests(state) {
  const out = [];
  for (const [id, rec] of Object.entries(questLog(state).active)) {
    if (!rec || typeof rec !== "object") continue;
    const quest = QUESTS_BY_ID[id] || rec.def;
    if (quest && Array.isArray(quest.objectives)) out.push({ quest, rec });
  }
  const rank = { main: 0, side: 1, bounty: 2 };
  return out.sort((a, b) => rank[a.quest.type] - rank[b.quest.type]);
}

function findActiveQuest(state, id) {
  return activeQuests(state).find((a) => a.quest.id === id) || null;
}

function trackedQuest(state) {
  const active = activeQuests(state);
  return active.find((a) => a.quest.id === questLog(state).tracked) || active[0] || null;
}

// The next main quest while nobody has been asked for it yet, so that the story
// always says where it goes next.
function storyLead(state) {
  if (activeQuests(state).some((a) => a.quest.type === "main")) return null;
  return availableQuests(state).find((q) => q.type === "main") || null;
}

function trackQuest(state, id) {
  questLog(state).tracked = id;
}

function isQuestDone(state, id) {
  return questLog(state).done[id] !== undefined;
}

// The main story is always offered; a side quest only once everything it needs
// is in the world and it's within reach.
function isQuestAvailable(state, quest) {
  const log = questLog(state);
  if (isQuestDone(state, quest.id) || log.active[quest.id]) return false;
  if (!(quest.after || []).every((id) => isQuestDone(state, id))) return false;
  if (quest.available && !quest.available(state)) return false;
  if (quest.type === "main") return true;
  if (state.player.level < (quest.minLevel || 1)) return false;
  return quest.objectives.every((o) => {
    if (o.kind === "kill" && o.species) return [].concat(o.species).every((s) => ENEMIES[s]);
    if (o.kind === "enter" && o.zone) return typeof zoneAt === "function";
    return true;
  });
}

function availableQuests(state, giverId = null) {
  return QUESTS.filter((q) => (!giverId || q.giver === giverId) && isQuestAvailable(state, q));
}

// --- accepting and completing ----------------------------------------------

function startQuest(state, quest) {
  const log = questLog(state);
  const rec = { base: quest.objectives.map((o) => objectiveTally(state, o)), seen: [], ready: false, heard: [] };
  if (quest.type === "bounty") rec.def = quest;
  log.active[quest.id] = rec;
  rec.seen = quest.objectives.map((o, i) => objectiveProgress(state, quest, rec, i));
  rec.ready = isQuestReady(state, quest, rec);
  if (quest.type === "main" || !log.active[log.tracked]) log.tracked = quest.id;
  return rec;
}

function acceptQuest(state, quest) {
  const log = questLog(state);
  if (log.active[quest.id]) return false;
  if (quest.type === "bounty") {
    if (!log.board.offers.some((o) => o.id === quest.id)) return false;
    log.board.offers = log.board.offers.filter((o) => o.id !== quest.id);
  } else if (!isQuestAvailable(state, quest)) {
    return false;
  }
  startQuest(state, quest);
  playSound("quest_accept");
  logEvent(state, `Quest accepted: ${quest.title}.`, "quest");
  questToast(state, { kind: "accept", questId: quest.id, title: "New quest", text: quest.title });
  GameEvents.emit("questAccepted", state, { quest });
  return true;
}

function abandonQuest(state, id) {
  const log = questLog(state);
  const found = findActiveQuest(state, id);
  if (!found || found.quest.type === "main") return false;
  delete log.active[id];
  if (log.tracked === id) log.tracked = null;
  dropQuestToasts(state, id);
  logEvent(state, `Quest abandoned: ${found.quest.title}.`, "info");
  refreshBounties(state);
  return true;
}

// Takes the hand-in items, marks the quest done, and only then pays out, so
// nothing a reward sets off can hand it in twice.
function completeQuest(state, id, { force = false } = {}) {
  const log = questLog(state);
  const found = findActiveQuest(state, id);
  if (!found || !(force || isQuestReady(state, found.quest, found.rec))) return false;
  const { quest } = found;
  delete log.active[id];
  if (log.tracked === id) log.tracked = null;
  if (quest.type === "bounty") log.board.done += 1;
  else log.done[id] = gameNow();
  for (const o of quest.objectives) {
    if (o.kind === "collect" && o.consume) removeItem(state, o.item, objectiveNeed(o));
  }

  const gains = grantQuestRewards(state, quest);
  if (quest.onComplete) quest.onComplete(state);
  playSound("quest_complete");
  logEvent(state, `Quest complete: ${quest.title}.${gains.length ? ` ${gains.join(", ")}.` : ""}`, "quest");
  dropQuestToasts(state, id);
  questToast(state, { kind: "complete", title: "Quest complete", text: quest.title });
  GameEvents.emit("questCompleted", state, { quest });
  refreshBounties(state);
  return true;
}

function grantQuestRewards(state, quest) {
  const { gold = 0, exp = 0, items = {}, gear = null } = quest.rewards || {};
  const gains = [];
  if (gold) {
    addItem(state, "gold", gold);
    gains.push(`+${gold} gold`);
  }
  for (const [id, qty] of Object.entries(items)) {
    if (!ITEMS[id]) continue;
    addItem(state, id, qty);
    gains.push(`${qty}x ${ITEMS[id].name}`);
  }
  let gearId = null;
  if (gear) {
    gearId = createGearItem({ level: Math.max(quest.level, state.player.level), rarity: gear.rarity, slot: gear.slot, classId: state.player.class });
    addItem(state, gearId, 1);
    gains.push(ITEMS[gearId].name);
  }
  const shown = Object.entries(items).map(([item, qty]) => ({ item, qty }));
  if (gold) shown.unshift({ item: "gold", qty: gold });
  if (gearId) shown.push({ item: gearId, qty: 1 });
  showPickups(state, shown);
  if (exp) {
    gains.push(`+${exp} EXP`);
    const levelMsgs = grantExp(state, exp);
    if (levelMsgs.length) flashWorld(state, levelMsgs[levelMsgs.length - 1], 2600);
  }
  return gains;
}

function questRewardText(quest) {
  const { gold = 0, exp = 0, items = {}, gear = null } = quest.rewards || {};
  const parts = [];
  if (gold) parts.push(`${gold} gold`);
  if (exp) parts.push(`${exp} EXP`);
  for (const [id, qty] of Object.entries(items)) if (ITEMS[id]) parts.push(qty > 1 ? `${qty}x ${ITEMS[id].name}` : ITEMS[id].name);
  if (gear) parts.push(`${questRarity(gear.rarity).label} ${gear.slot || "gear"}`);
  return parts.join(", ");
}

function questRarity(id) {
  const fallback = { uncommon: "#6fcf7a", rare: "#5aa9e8", epic: "#b57ae8", legendary: "#e8a23c" };
  const def = typeof RARITIES !== "undefined" ? RARITIES[id] : null;
  return { label: (def && def.label) || id[0].toUpperCase() + id.slice(1), color: (def && def.color) || fallback[id] || "#f2f2ec" };
}

// --- progress --------------------------------------------------------------

// Compares every active quest with what was last announced. `talkingTo` is the
// NPC being spoken to, whose own hand-in needs no "ready" fanfare.
function refreshQuests(state, talkingTo = null) {
  for (const { quest, rec } of activeQuests(state)) {
    const seen = quest.objectives.map((o, i) => objectiveProgress(state, quest, rec, i));
    const ready = isQuestReady(state, quest, rec);
    if (!(talkingTo && ready && questTurnIn(quest) === talkingTo)) {
      const before = rec.seen || [];
      const nowReady = ready && !rec.ready;
      seen.forEach((n, i) => {
        if (n > (before[i] || 0)) announceProgress(state, quest, i, n, !nowReady);
      });
      if (nowReady) announceReady(state, quest);
    }
    rec.seen = seen;
    rec.ready = ready;
  }
}

function announceProgress(state, quest, i, n, toast) {
  const o = quest.objectives[i];
  const need = objectiveNeed(o);
  const text = need > 1 ? `${objectiveLabel(o)} ${n}/${need}` : `${objectiveLabel(o)} - done`;
  logEvent(state, `${text}.`, "quest");
  if (toast) questToast(state, { kind: "progress", questId: quest.id, key: `${quest.id}:${i}`, text });
  (state.questPulses = state.questPulses || {})[`${quest.id}:${i}`] = gameNow();
  if (n >= need) playSound("quest_progress");
}

function announceReady(state, quest) {
  const text = `Return to ${questGiverName(questTurnIn(quest))}`;
  logEvent(state, `${quest.title}: ready to hand in. ${text}.`, "quest");
  questToast(state, { kind: "ready", questId: quest.id, title: quest.title, text });
}

// Queued on state rather than the player: a notice is only worth showing once.
// A progress notice replaces an earlier one for the same objective.
function questToast(state, toast) {
  const list = (state.questToasts = state.questToasts || []);
  const same = toast.key ? list.findIndex((t) => t.key === toast.key) : -1;
  if (same >= 0) list.splice(same, 1, { ...toast, shownAt: list[same].shownAt === null ? null : gameNow() });
  else list.push({ ...toast, shownAt: null });
}

// Notices still waiting to be shown for a quest that's over are out of date.
function dropQuestToasts(state, id) {
  state.questToasts = (state.questToasts || []).filter((t) => t.questId !== id);
}

// --- events ----------------------------------------------------------------

function onQuestEvent(name, keysOf, amountOf = () => 1) {
  GameEvents.on(name, (state, payload) => {
    bumpQuestTally(state, keysOf(payload), amountOf(payload));
    refreshQuests(state, name === "npcTalked" ? payload.npc.id : null);
  });
}

onQuestEvent("monsterKilled", ({ monster, enemy }) => {
  const rank = enemy.rank || (monster.isBoss ? "boss" : "normal");
  const keys = [`kill:${enemy.id}`, "kill:*"];
  return rank === "normal" ? keys : keys.concat(`kill:${enemy.id}:${rank}`, `kill:*:${rank}`);
});
onQuestEvent("bossDefeated", ({ enemy }) => [`boss:${enemy.id}`]);
onQuestEvent("animalKilled", ({ animal }) => [`kill:${animal.kind}`]);
onQuestEvent("itemCrafted", ({ item }) => [`craft:${item}`], ({ qty }) => qty);
// Rolled gear has a one-off id each, which no quest can ask for.
onQuestEvent("itemGained", ({ item }) => (ITEMS[item].generated ? [] : [`gain:${item}`]), ({ qty }) => qty);
onQuestEvent("resourceGathered", ({ kind }) => [`gather:${kind}`]);
onQuestEvent("fishCaught", ({ item }) => [`fish:${item}`, "fish:*"]);
onQuestEvent("npcTalked", ({ npc }) => [`talk:${npc.id}`]);
onQuestEvent("locationEntered", ({ id }) => [`location:${id}`]);
onQuestEvent("zoneEntered", ({ zone }) => [`zone:${typeof zone === "string" ? zone : zone.id}`]);
GameEvents.on("levelUp", (state) => refreshQuests(state));
GameEvents.on("newGame", (state) => {
  questLog(state);
  refreshBounties(state);
});
GameEvents.on("gameLoaded", (state) => {
  questLog(state);
  refreshBounties(state);
});

// Catches what no event reports: standing in a zone the player loaded into,
// and collected items that left the pack or came back out of a chest.
registerUpdater((state) => {
  if (gameNow() < (state.questTickAt || 0)) return;
  state.questTickAt = gameNow() + QUEST_TICK_MS;
  const zone = currentZoneId(state);
  if (zone && !hasVisited(state, { zone })) bumpQuestTally(state, [`zone:${zone}`]);
  refreshQuests(state);
  refreshBounties(state);
});

// --- conversations ---------------------------------------------------------

const QUEST_MARKS = {
  ready: { text: "?", color: "#f6c945" },
  offer: { text: "!", color: "#f6c945" },
  progress: { text: "?", color: "#8a9a8a" },
};

// What an NPC (or the board) has to say about quests, most pressing first.
function questTopics(state, giverId) {
  const active = activeQuests(state);
  const ready = active.filter((a) => questTurnIn(a.quest) === giverId && isQuestReady(state, a.quest, a.rec));
  const offers = giverId === QUEST_BOARD_ID ? questLog(state).board.offers : availableQuests(state, giverId);
  const progress = active.filter((a) => !isQuestReady(state, a.quest, a.rec) && (a.quest.giver === giverId || questTurnIn(a.quest) === giverId));
  return [
    ...ready.map((a) => ({ kind: "ready", quest: a.quest })),
    ...offers.map((quest) => ({ kind: "offer", quest })),
    ...progress.map((a) => ({ kind: "progress", quest: a.quest })),
  ];
}

// "ready" | "offer" | "progress" | null, for the marker over a head.
function questMarkFor(state, giverId) {
  const topic = questTopics(state, giverId).find((t) => t.kind !== "progress" || questTurnIn(t.quest) === giverId);
  return topic ? topic.kind : null;
}

// How far along the story is, for ambient lines: 0 just arrived, 1 met Maren,
// 2 settled in, 3 the Hollow King is gone, 4 the shrine is open.
function storyStage(state) {
  if (hasBeatenBoss(state, FINAL_BOSS_ID)) return 4;
  if (hasBeatenBoss(state, "hollow_king")) return 3;
  if (isQuestDone(state, "main_keep")) return 2;
  return isQuestDone(state, "main_hamlet") ? 1 : 0;
}

function ambientLine(state, npc) {
  const sets = npc.ambient || {};
  let stage = storyStage(state);
  while (stage > 0 && !sets[stage]) stage--;
  const freshNews = storyStage(state) < 3 && hasBeatenBoss(state, "kelish") && sets.kelish;
  let lines = sets[state.flags.shrineChoice] || freshNews || sets[stage] || ["..."];
  if (isNightTime(state.turnCount) && sets.night) lines = [...sets.night, ...lines];
  return lines[questTally(state, `talk:${npc.id}`) % lines.length];
}

function questLines(state, lines) {
  return typeof lines === "function" ? lines(state) : lines;
}

function npcSay(npc, lines, opts = {}) {
  Dialogue.show(lines, { speaker: npc.name, ...opts });
}

// The whole of talking to somebody: anything a quest wants said first,
// then straight into the only thing worth raising, or a menu when there's a
// choice. `followUp` continues a conversation, which ends once nothing new is
// left rather than starting over.
function questConversation(state, npc, { followUp = false } = {}) {
  const scene = activeQuests(state).find(({ quest, rec }) => quest.talk && quest.talk[npc.id] && !(rec.heard || []).includes(npc.id));
  if (scene) {
    npcSay(npc, scene.quest.talk[npc.id], {
      onComplete: () => {
        scene.rec.heard = (scene.rec.heard || []).concat(npc.id);
        questConversation(state, npc, { followUp: true });
      },
    });
    return;
  }
  const topics = questTopics(state, npc.id);
  if (followUp && !topics.some((t) => t.kind !== "progress")) return;
  const trades = npc.shop || npc.service;
  if (topics.length === 1 && topics[0].kind !== "progress" && !trades) {
    openQuestTopic(state, npc, topics[0]);
    return;
  }
  if (!topics.length && !trades) {
    npcSay(npc, [ambientLine(state, npc)]);
    return;
  }

  const choices = topics.map((topic) => ({
    label: topic.kind === "progress" ? `${topic.quest.title} (in progress)` : topic.quest.title,
    mark: QUEST_MARKS[topic.kind],
    onSelect: () => openQuestTopic(state, npc, topic),
  }));
  if (npc.shop) {
    choices.push({
      label: "Show me your wares",
      onSelect: () => openShop(state, SHOP_STOCKS[npc.shop] ? npc.shop : "general", npc.name),
    });
  }
  if (npc.service) choices.push({ label: npc.service.label(state), onSelect: () => npc.service.open(state, npc) });
  choices.push({ label: "Goodbye", cancel: true, onSelect: () => {} });
  npcSay(npc, [followUp ? "\"Anything else?\"" : ambientLine(state, npc)], { choices, instant: true });
}

function openQuestTopic(state, npc, { kind, quest }) {
  if (kind === "ready") handInQuest(state, npc, quest);
  else if (kind === "offer") offerQuest(state, npc, quest);
  else if (quest.type === "bounty") reviewBounty(state, npc, quest);
  else npcSay(npc, questLines(state, quest.progress));
}

function offerQuest(state, npc, quest) {
  const objectives = quest.objectives.map((o) => `- ${objectiveLabel(o)}${objectiveNeed(o) > 1 && o.kind !== "level" ? ` x${objectiveNeed(o)}` : ""}`);
  const danger = Math.max(quest.level, ...quest.objectives.map((o) => (o.kind === "boss" ? BOSSES[o.boss].level : 0)));
  const tooHard = danger > state.player.level + 1;
  npcSay(npc, questLines(state, quest.offer), {
    panel: {
      title: quest.title,
      lines: [
        { text: `Level ${danger}${tooHard ? " - you may want to grow stronger first" : ""}`, color: tooHard ? "#e88a5a" : "#9aa89a" },
        ...objectives,
        { text: `Reward: ${questRewardText(quest)}`, color: "#e8c97a" },
      ],
    },
    choices: [
      { label: quest.type === "bounty" ? "Take the notice" : "I'll do it", onSelect: () => onOfferAccepted(state, npc, quest) },
      { label: "Not right now", cancel: true, onSelect: () => {} },
    ],
  });
}

function onOfferAccepted(state, npc, quest) {
  if (!acceptQuest(state, quest)) return;
  const { rec } = findActiveQuest(state, quest.id);
  if (rec.ready && questTurnIn(quest) === npc.id) {
    npcSay(npc, [QUEST_ALREADY_DONE[npc.id]], { onComplete: () => handInQuest(state, npc, quest) });
  } else {
    continueConversation(state, npc);
  }
}

function handInQuest(state, npc, quest) {
  const lines = questLines(state, quest.ready);
  if (!quest.outcomes) {
    npcSay(npc, lines, { onComplete: () => finishQuest(state, npc, quest) });
    return;
  }
  const choices = quest.outcomes.map((outcome) => ({
    label: outcome.label,
    onSelect: () => npcSay(npc, outcome.lines, {
      onComplete: () => {
        outcome.onChoose(state);
        finishQuest(state, npc, quest);
      },
    }),
  }));
  choices.push({ label: "Not yet", cancel: true, onSelect: () => {} });
  npcSay(npc, lines, { choices });
}

// The next chapter, if this NPC has it, follows on without another greeting.
function finishQuest(state, npc, quest) {
  if (!completeQuest(state, quest.id)) return;
  const next = availableQuests(state, npc.id).find((q) => (q.after || []).includes(quest.id));
  if (next) offerQuest(state, npc, next);
  else continueConversation(state, npc);
}

function continueConversation(state, npc) {
  if (npc !== QUEST_BOARD_NPC) questConversation(state, npc, { followUp: true });
  else if (questMarkFor(state, npc.id) === "ready") interactQuestBoard(state);
}

// --- the notice board ------------------------------------------------------

const QUEST_BOARD_NPC = { id: QUEST_BOARD_ID, name: "Notice Board" };

function interactQuestBoard(state) {
  refreshBounties(state);
  const topics = questTopics(state, QUEST_BOARD_ID);
  if (!topics.length) {
    npcSay(QUEST_BOARD_NPC, ["Nothing today but a poster for a lost duck. It has been here some time."]);
    return;
  }
  npcSay(QUEST_BOARD_NPC, ["Notices, nailed up at every angle but straight. A poster for a lost duck has been given the middle."], {
    instant: true,
    choices: [
      ...topics.map((topic) => ({
        label: topic.kind === "progress" ? `${topic.quest.title} (in progress)` : topic.quest.title,
        mark: QUEST_MARKS[topic.kind],
        onSelect: () => openQuestTopic(state, QUEST_BOARD_NPC, topic),
      })),
      { label: "Leave it", cancel: true, onSelect: () => {} },
    ],
  });
}

function reviewBounty(state, npc, quest) {
  npcSay(npc, questLines(state, quest.offer), {
    choices: [
      { label: "Keep at it", cancel: true, onSelect: () => {} },
      { label: "Pin the notice back up", onSelect: () => abandonQuest(state, quest.id) },
    ],
  });
}

// Species worth putting on a notice: ones that exist, live somewhere the
// player can handle, and aren't already asked for. Failing all of those, the
// toughest thing within their reach, so a high level never empties the board.
function bountySpecies(state) {
  const level = state.player.level;
  const taken = new Set(
    [...questLog(state).board.offers, ...activeQuests(state).map((a) => a.quest).filter((q) => q.type === "bounty")].map((q) => q.objectives[0].species)
  );
  const reachable = Object.keys(BOUNTY_SPECIES).filter((id) => ENEMIES[id] && !taken.has(id) && level >= BOUNTY_SPECIES[id].from && (BOUNTY_SPECIES[id].zone !== "crypt" || LOCATIONS.crypt));
  const fitting = reachable.filter((id) => level <= BOUNTY_SPECIES[id].to);
  if (fitting.length) return fitting[Math.floor(Math.random() * fitting.length)];
  return reachable.sort((a, b) => BOUNTY_SPECIES[b].from - BOUNTY_SPECIES[a].from)[0] || null;
}

function createBounty(state) {
  const species = bountySpecies(state);
  if (!species) return null;
  const board = questLog(state).board;
  const spec = BOUNTY_SPECIES[species];
  const count = spec.count + Math.floor(Math.random() * 3);
  const level = Math.max(spec.from, Math.min(spec.to, state.player.level));
  board.seq += 1;
  const rewards = { gold: Math.round((14 + level * 8) * (count / spec.count)), exp: questExp(level, 0.35) };
  if (board.seq % 3 === 0) rewards.gear = { rarity: Math.random() < 0.25 ? "rare" : "uncommon" };
  return {
    id: `bounty_${board.seq}`,
    title: `Wanted: ${spec.plural}`,
    type: "bounty",
    giver: QUEST_BOARD_ID,
    level,
    summary: spec.notice,
    objectives: [{ kind: "kill", species, count }],
    rewards,
    offer: [`${spec.plural}, ${count} of them. ${spec.notice}`],
    ready: ["You strike the notice through and pin it back up. Somebody has already left the reward in the box underneath."],
  };
}

// Keeps the board stocked. Untaken notices are replaced each morning and when
// the player levels up; a notice already taken stays until done or given up.
function refreshBounties(state) {
  const board = questLog(state).board;
  const day = Math.floor(state.turnCount / CYCLE_LENGTH);
  if (board.day !== day || board.level !== state.player.level) {
    board.offers = [];
    board.day = day;
    board.level = state.player.level;
  }
  const taken = activeQuests(state).filter((a) => a.quest.type === "bounty").length;
  while (board.offers.length + taken < MAX_BOUNTIES) {
    const bounty = createBounty(state);
    if (!bounty) return;
    board.offers.push(bounty);
  }
}

OBJECT_INTERACTIONS[QUEST_BOARD_ID] = interactQuestBoard;

// --- where to go next ------------------------------------------------------
// A goal is somewhere a quest wants the player: { loc, x, y, label, reach?,
// monsterId?, note? } in tiles. In a place other than the one they are in, the
// spot is only where they come in; it is worked out properly once they arrive.

const HUNT_REACH = 4.5; // tiles short of its quarry that a guided walk ends
const BOSS_REACH = 8; // outside the distance at which one wakes

// Location ids, nearest to the player first.
function locationsByDistance(state) {
  return Object.keys(LOCATIONS)
    .map((id) => ({ id, hops: hopsBetween(state.location, id) }))
    .filter((l) => l.hops !== Infinity)
    .sort((a, b) => a.hops - b.hops)
    .map((l) => l.id);
}

function entryGoal(state, loc, label) {
  const { start } = REGIONS[loc] || {};
  const portal = Object.values(LOCATIONS).flatMap((l) => l.portals || []).find((p) => p.to === loc);
  return { loc, x: start ? start.x : portal.toX, y: start ? start.y : portal.toY, label };
}

function questNpcGoal(state, id) {
  const label = questGiverName(id);
  if (id === QUEST_BOARD_ID) {
    for (const loc of REGION_ORDER) {
      const board = REGIONS[loc].fixtures.find((f) => f.type === QUEST_BOARD_ID);
      if (board) return { loc, x: board.x, y: board.y, label };
    }
    return null;
  }
  const npc = questNpc(id);
  return npc && npc.home ? { loc: npc.home, x: npc.x, y: npc.y, label } : null;
}

function questBossGoal(state, id) {
  const label = BOSSES[id].name;
  const awake = state.monsters.find((m) => m.enemy.id === id);
  if (awake) return { loc: state.location, x: awake.tileX, y: awake.tileY, label, reach: BOSS_REACH, monsterId: awake.id };
  if (id === FINAL_BOSS_ID) return { loc: "chaos_forest", ...SHRINE_SPOT, label: "the Ancient Shrine", reach: 2.5 };
  const loc = REGION_ORDER.find((r) => REGIONS[r].lairs.some((l) => l.boss === id));
  if (!loc) return entryGoal(state, "crypt", label);
  const lair = REGIONS[loc].lairs.find((l) => l.boss === id);
  return { loc, x: lair.x, y: lair.y, label, reach: BOSS_REACH };
}

function spawnsOf(entry) {
  return [entry.id].concat(entry.with || []);
}

// Where in a region a species comes out, by kind of land: [{ theme, minDepth, night }]
function haunts(loc, species) {
  return Object.entries((REGIONS[loc] || {}).spawns || {}).flatMap(([theme, table]) => {
    const at = (list) => list.filter((e) => !species || spawnsOf(e).some((id) => species.includes(id))).map((e) => e.minDepth || 0);
    const day = at(table.day), night = at(table.night);
    if (!day.length && !night.length) return [];
    return [{ theme, minDepth: Math.min(...(day.length ? day : night)), night: !day.length }];
  });
}

// The stretch of cover last pointed at, kept until the player has been there.
const huntSpot = { key: null, x: 0, y: 0 };
const HUNT_SPOT_SEEN = 6; // tiles

function huntSpotIn(state, haunt) {
  const p = state.player, key = `${state.location}:${haunt.theme}:${haunt.minDepth}`;
  const been = huntSpot.key === key && dist2D(huntSpot.x, huntSpot.y, p.tileX, p.tileY) < HUNT_SPOT_SEEN;
  if (huntSpot.key === key && !been) return huntSpot;
  const { depth } = REGIONS[state.location];
  const away = been ? 14 : 5;
  let best = null;
  for (const spot of coverSpots(state.location, haunt.theme)) {
    if (depth(spot.x, spot.y) < haunt.minDepth + 0.03) continue;
    const d = dist2D(spot.x, spot.y, p.tileX, p.tileY);
    if (d >= away && (!best || d < best.d)) best = { ...spot, d };
  }
  if (!best) return null;
  Object.assign(huntSpot, { key, x: best.x, y: best.y });
  return huntSpot;
}

function monsterGoal(state, monster) {
  return { loc: state.location, x: monster.tileX, y: monster.tileY, label: monster.enemy.name, reach: HUNT_REACH, monsterId: monster.id };
}

// The nearest of the wanted monsters, else the land they come out on.
function questHuntGoals(state, { species, rank, level = 0 }) {
  const wanted = species ? [].concat(species) : null;
  const p = state.player;
  const safeLevel = Math.max(p.level, level) + 2;
  const alive = state.monsters
    .filter((m) => !m.isBoss && m.enemy.level <= safeLevel && (!wanted || wanted.includes(m.enemy.id)) && (!rank || m.enemy.rank === rank))
    .sort((a, b) => dist2D(a.tileX, a.tileY, p.tileX, p.tileY) - dist2D(b.tileX, b.tileY, p.tileX, p.tileY))
    .slice(0, 3)
    .map((m) => monsterGoal(state, m));
  if (alive.length) return alive;

  const label = wanted ? questSpeciesName(wanted[0]) : rank === "elite" ? "an elite" : "monsters";
  const dark = isNightTime(state.turnCount);
  const grounds = REGION_ORDER.flatMap((loc) => haunts(loc, wanted).map((haunt) => ({
    loc, haunt, cost: hopsBetween(state.location, loc) + Math.max(0, ZONES[loc].minLevel - safeLevel) * 3 + (haunt.night && !dark ? 1.5 : 0),
  })));
  const den = wanted && (BOUNTY_SPECIES[wanted[0]] || {}).zone;
  if (den && !REGIONS[den] && LOCATIONS[den]) grounds.push({ loc: den, haunt: {}, cost: hopsBetween(state.location, den) });
  if (!grounds.length) return [];
  const { loc, haunt } = grounds.reduce((best, g) => (g.cost < best.cost ? g : best));
  const note = haunt.night && !dark ? "They only come out after dark." : undefined;
  if (loc !== state.location) return [{ ...entryGoal(state, loc, label), note }];
  const spot = haunt.theme && huntSpotIn(state, haunt);
  return spot ? [{ loc, x: spot.x, y: spot.y, label, reach: 2, note }] : [];
}

const GATHER_TILES = {
  tree: { tiles: CHOPPABLE_TILES, label: "a tree to fell", tool: "axe" },
  rock: { tiles: new Set([TILE.ROCK]), label: "a boulder to mine", tool: "pickaxe" },
  forage: { tiles: new Set([TILE.BUSH, TILE.HERB, TILE.MOONLEAF]), label: "something to forage" },
  fish: { tiles: new Set([TILE.WATER]), label: "water to fish in", tool: "fishing_rod" },
};

// The nearest reachable tile of a kind, here or in the next place that has any.
function questTileGoals(state, { tiles, label }) {
  const near = nearestReachable(state, tiles);
  if (near) return [{ loc: state.location, ...near, label }];
  const loc = locationsByDistance(state).find((id) => id !== state.location && REGIONS[id] && !ZONES[id].safe);
  return loc ? [entryGoal(state, loc, label)] : [];
}

// Where an item still lies in the open.
function questPickupGoals(state, item) {
  return REGION_ORDER.flatMap((loc) => {
    const bundle = loc === state.location ? state : state.locationStore[loc];
    const pickups = bundle ? bundle.itemPickups.filter((i) => !i.collected) : REGIONS[loc].pickups;
    return pickups.filter((i) => i.item === item).map((i) => ({ loc, x: i.x, y: i.y, label: ITEMS[item].name }));
  });
}

function questCollectGoals(state, item) {
  const lying = questPickupGoals(state, item);
  if (lying.length) return lying;
  const carriers = Object.keys(ENEMIES).filter((id) => (ENEMIES[id].drops || []).some((d) => d.item === item));
  if (carriers.length) return questHuntGoals(state, { species: carriers });
  const growing = Object.keys(FORAGE_SOURCES).map(Number).filter((tile) => FORAGE_SOURCES[tile].table.includes(item));
  return growing.length ? questTileGoals(state, { tiles: new Set(growing), label: ITEMS[item].name }) : [];
}

function questCraftGoals(state) {
  for (const loc of locationsByDistance(state)) {
    if (loc === "home" && !hasRoom(state)) continue;
    const bundle = loc === state.location ? state : state.locationStore[loc];
    const table = bundle && bundle.placedObjects.find((o) => o.type === "crafting_table");
    if (table) return [{ loc, x: table.x, y: table.y, label: "your Crafting Table" }];
  }
  return [];
}

function questObjectiveGoals(state, o) {
  const making = objectiveMaking(state, o);
  const step = making && nextMakingStep(state, making);
  if (step) {
    const note = step.item === o.item ? stepText(state, step) : `First make ${withArticle(ITEMS[step.item].name)}. ${stepText(state, step)}`;
    return step.goals.map((g) => ({ ...g, note: `${note}.` }));
  }
  switch (o.kind) {
    case "talk":
      return [questNpcGoal(state, o.npc)];
    case "enter": {
      const loc = o.location || o.zone;
      return LOCATIONS[loc] ? [entryGoal(state, loc, (ZONES[loc] || LOCATIONS[loc]).name)] : [];
    }
    case "boss":
      return [questBossGoal(state, o.boss)];
    case "kill":
      return questHuntGoals(state, o);
    case "level":
      return questHuntGoals(state, {});
    case "collect":
      return questCollectGoals(state, o.item);
    case "gather":
      return questTileGoals(state, GATHER_TILES[o.what]);
    case "fish":
      return questTileGoals(state, GATHER_TILES.fish);
    case "craft":
      return questCraftGoals(state);
    default:
      return [];
  }
}

// Everywhere one quest wants the player, wherever that is. One not yet taken on
// leads to whoever offers it.
function questGoals(state, quest) {
  const found = findActiveQuest(state, quest.id);
  if (!found) return [questNpcGoal(state, quest.giver)].filter(Boolean);
  const { rec } = found;
  if (isQuestReady(state, quest, rec)) return [questNpcGoal(state, questTurnIn(quest))].filter(Boolean);
  return quest.objectives.flatMap((o, i) => (isObjectiveDone(state, quest, rec, i) ? [] : questObjectiveGoals(state, o))).filter(Boolean);
}

// The one to head for next: the closest, by way of the gates between.
function questNextGoal(state, quest) {
  const p = state.player;
  const cost = (g) => hopsBetween(state.location, g.loc) * 1000 + (g.loc === state.location ? dist2D(g.x, g.y, p.tileX, p.tileY) : 0);
  const goals = questGoals(state, quest).filter((g) => cost(g) !== Infinity);
  return goals.length ? goals.reduce((best, g) => (cost(g) < cost(best) ? g : best)) : null;
}

// Somewhere in another place is reached through whichever gate leads there.
function goalFromHere(state, goal) {
  if (goal.loc === state.location) return { x: goal.x, y: goal.y, locationId: goal.loc };
  const next = nextLocationToward(state.location, goal.loc);
  const gate = next && (currentLocation(state).portals || []).filter((p) => p.to === next);
  if (!gate || !gate.length) return null;
  const { x, y } = gate[gate.length >> 1];
  return { x, y, locationId: state.location };
}

const QUEST_TARGETS_MS = 250;
let questTargets = { owner: null, key: "", at: 0, list: [] };

// Every place on this map an active quest wants the player to go, the tracked
// quest's first: [{ x, y, locationId, questId }] in tiles. The HUD asks every
// frame, so an answer is good for a moment.
function getActiveQuestTargets(state) {
  const now = performance.now(), log = questLog(state);
  const key = [state.location, log.tracked, ...Object.keys(log.active)].join();
  if (questTargets.owner === state && questTargets.key === key && now - questTargets.at < QUEST_TARGETS_MS) return questTargets.list;
  const tracked = trackedQuest(state);
  const active = activeQuests(state).sort((a, b) => (b.quest === tracked.quest) - (a.quest === tracked.quest));
  const lead = storyLead(state);
  const list = [];
  for (const quest of [...active.map((a) => a.quest), ...(lead ? [lead] : [])]) {
    for (const goal of questGoals(state, quest)) {
      const spot = goalFromHere(state, goal);
      if (spot) list.push({ ...spot, questId: quest.id });
    }
  }
  questTargets = { owner: state, key, at: now, list };
  return list;
}
