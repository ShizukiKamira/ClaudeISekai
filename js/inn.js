// ---------------------------------------------------------------------------
// The Adventurer's Inn, next door to the guild in Kelowna: a common room, and
// one room upstairs let by the night. Miss the rent for more than
// INN_GRACE_NIGHTS and the room is let to somebody else; what was in it is
// kept at the desk until the missed nights are paid for.
// ---------------------------------------------------------------------------

const INN_RENT = 10; // gold a night
const INN_GRACE_NIGHTS = 2;
const INN_STAYS = [1, 3, 7, 30]; // nights that can be paid for in one go

const INN_COLS = 15;
const INN_ROWS = 9;
const INN_DOOR = { x: 7, y: 8 };
const INN_STAIRS = { x: 12, y: 0 };
const INN_KEEPER = { x: 3, y: 2 };

const INN_FURNITURE = [
  { type: "inn_counter", x: 2, y: 3, part: "bell" },
  { type: "inn_counter", x: 3, y: 3, part: "ledger" },
  { type: "inn_counter", x: 4, y: 3, part: "mugs" },
  { type: "key_rack", x: 3, y: 1 },
  { type: "ale_barrels", x: 1, y: 1 },
  { type: "fireplace", x: 8, y: 1 },
  { type: "bookshelf", x: 10, y: 1 },
  { type: "bench", x: 7, y: 3 },
  { type: "bench", x: 9, y: 3 },
  { type: "table", x: 3, y: 6 },
  { type: "chair", x: 2, y: 6 },
  { type: "chair", x: 4, y: 6 },
  { type: "table", x: 11, y: 5 },
  { type: "chair", x: 10, y: 5 },
  { type: "chair", x: 12, y: 5 },
  { type: "potted_plant", x: 13, y: 7 },
  { type: "potted_plant", x: 1, y: 7 },
];

const INN_WORDS = {
  key_rack: "Six hooks, five keys. The empty one has a little brass bus on it.",
  ale_barrels: "Three barrels. Two are ale. Nobody will say what the third is.",
  fireplace: "A good fire, and somebody's boots drying in front of it.",
  bookshelf: "The guest book goes back thirty-one years. Nobody has ever filled in 'reason for visit'.",
  bench: "Worn smooth by a great many adventurers waiting for the rain to stop.",
  table: "Someone has carved 'I WAS HERE' into the wood. Someone else has carved 'So?'",
  chair: "It creaks in the key of G.",
  potted_plant: "It has been watered with ale, and is doing very well.",
};

function buildInnMap() {
  const grid = Array.from({ length: INN_ROWS }, (_, y) => Array.from({ length: INN_COLS }, (__, x) =>
    x === 0 || y === 0 || x === INN_COLS - 1 || y === INN_ROWS - 1 ? TILE.WALL : TILE.FLOOR));
  grid[INN_DOOR.y][INN_DOOR.x] = TILE.DOOR;
  grid[INN_STAIRS.y][INN_STAIRS.x] = TILE.DOOR;
  for (let y = 2; y <= 3; y++) for (let x = 7; x <= 9; x++) grid[y][x] = TILE.RUG;
  return grid;
}

NPCS.push({
  id: "innkeeper",
  color: "#b0643a",
  name: "Odile",
  title: "Innkeeper",
  where: ", at the Adventurer's Inn",
  look: { hair: "#5a2f22", hat: "none", beard: false },
  x: INN_KEEPER.x,
  y: INN_KEEPER.y,
  home: "inn",
  onTalk: (state, npc) => questConversation(state, npc),
  service: { label: () => (hasRoom(state) ? "About my room" : "I'd like a room"), open: (s, npc) => openInnDesk(s, npc) },
  ambient: {
    0: [
      "\"Fell out of the sky, did you? You'll want a bed, then. Ten gold a night. Falling is thirsty work and the tap's free.\"",
      "\"Everyone who's anyone in the guild has slept here. Some of them on purpose.\"",
    ],
    2: ["\"Boots off on the stairs, please. I can tell a mire by its smell and I'd rather not have to.\"", "\"I had a swordsman once who paid a month ahead and was back in an hour. Very optimistic man.\""],
    3: ["\"They're sleeping better upstairs since you went down that crypt. I've had to start waking people.\""],
    4: ["\"A door to another world, and still nobody shuts mine behind them.\""],
    home: ["\"Welcome back. I kept your pillow. Don't ask me why, I'm not a sentimental person.\""],
    stay: ["\"Staying for good? That'll be ten gold a night, for good.\""],
    night: ["\"Keep it down, there's people asleep. There's people pretending to be asleep, too, and they're worse.\""],
  },
});

registerLocation("inn", {
  name: "Adventurer's Inn",
  buildMap: buildInnMap,
  populate: () => ({ npcs: [questNpc("innkeeper")], placedObjects: INN_FURNITURE.map((f) => ({ ...f, fixed: true })) }),
  portals: [
    { x: INN_DOOR.x, y: INN_DOOR.y, to: "kelowna", toX: INN_EXTERIOR.doorX, toY: INN_EXTERIOR.doorY + 1, toDir: "down", label: "Exit" },
    {
      x: INN_STAIRS.x, y: INN_STAIRS.y, to: "home", toX: HOME_SPAWN_INTERIOR.x, toY: HOME_SPAWN_INTERIOR.y, toDir: HOME_SPAWN_INTERIOR.dir, label: "Your Room",
      canEnter: (state) => hasRoom(state),
      refuse: (state) => Dialogue.show(["The door is locked, and there's a card on it: ROOM TO LET. ASK AT THE DESK."]),
    },
  ],
  lit: true,
});

registerLocation("home", {
  name: "Your Room",
  buildMap: buildHomeMap,
  populate: () => ({ placedObjects: HOME_FURNITURE.map((f) => ({ ...f, fixed: true, ...(STORAGE_OBJECTS.has(f.type) && { contents: [] }) })) }),
  portals: [
    { x: HOME_DOOR.x, y: HOME_DOOR.y, to: "inn", toX: INN_STAIRS.x, toY: INN_STAIRS.y + 1, toDir: "down", label: "Downstairs" },
  ],
  lit: true,
});

LOCATIONS.kelowna.portals.push({ x: INN_EXTERIOR.doorX, y: INN_EXTERIOR.doorY, to: "inn", toX: INN_DOOR.x, toY: INN_DOOR.y - 1, toDir: "up" });

// --- the account -----------------------------------------------------------
// state.inn: { paidUntil: the first day not yet paid for, or null with no
// room; held: null | { since: the first missed day, items: [{ item, qty }] } }

function innAccount(state) {
  if (!state.inn) state.inn = { paidUntil: null, held: null };
  return state.inn;
}

registerSaveSection("inn", {
  save: (state) => innAccount(state),
  load: (state, data) => { state.inn = data ? { paidUntil: data.paidUntil ?? null, held: data.held || null } : null; },
});

GameEvents.on("newGame", (state) => { state.inn = null; });

const hasRoom = (state) => innAccount(state).paidUntil !== null;
const nightsPaid = (state) => Math.max(0, innAccount(state).paidUntil - gameDay(state));

// Nights slept in, or slept through, without paying: today's counts.
function nightsOwed(state) {
  return hasRoom(state) ? Math.max(0, gameDay(state) - innAccount(state).paidUntil + 1) : 0;
}

function storageFee(state) {
  const { held } = innAccount(state);
  return held ? Math.max(1, gameDay(state) - held.since + 1) * INN_RENT : 0;
}

const nightsText = (n) => `${n} night${n === 1 ? "" : "s"}`;

function roomSummary(state) {
  if (hasRoom(state)) return nightsOwed(state) ? `${nightsText(nightsOwed(state))} owed` : `Paid for ${nightsText(nightsPaid(state))}`;
  return innAccount(state).held ? `Lost; your things cost ${storageFee(state)} gold` : "None rented";
}

function payRent(state, nights) {
  const inn = innAccount(state);
  state.player.gold -= nights * INN_RENT;
  inn.paidUntil = (inn.paidUntil ?? gameDay(state)) + nights;
  playSound("gold");
}

// Everything of the player's in the room, as a list of items.
function boxUpRoom(room) {
  const items = [];
  const box = (item, qty) => {
    const have = items.find((e) => e.item === item);
    if (have) have.qty += qty;
    else if (ITEMS[item] && qty > 0) items.push({ item, qty });
  };
  for (const o of room.placedObjects) {
    if (canStoreObject(o)) box(o.type, 1);
    for (const e of o.contents || []) box(e.item, e.qty);
  }
  for (const c of room.corpses) for (const e of c.items) box(e.item, e.qty);
  return items;
}

function loseRoom(state) {
  const inn = innAccount(state);
  const inside = state.location === "home";
  const room = inside ? state : state.locationStore.home;
  const items = room ? boxUpRoom(room) : [];
  const since = inn.paidUntil;
  inn.paidUntil = null;
  if (items.length) {
    if (inn.held) for (const e of items) transferStack(items.slice(), inn.held.items, e.item, e.qty);
    else inn.held = { since, items };
  }
  if (inside) travelTo(state, "inn", INN_STAIRS.x, INN_STAIRS.y + 1, "down");
  delete state.locationStore.home;
  logEvent(state, "Your room at the Adventurer's Inn has been let to somebody else.", "warn");
  Dialogue.show([
    inside ? "There's a knock, and then a key in the lock. Odile is very polite about it." : "A note finds you, the way notes do in Kelowna.",
    `"${nightsText(INN_GRACE_NIGHTS + 1)} unpaid, so I've let your room. No hard feelings."`,
    items.length ? "\"Your things are boxed up behind the desk. Pay for the nights you missed and they're yours again.\"" : "\"It was empty, so there's nothing to collect. Come and rent it again whenever you like.\"",
  ], { speaker: "Odile" });
}

// Runs whenever the day turns over, asleep or awake.
let innDayChecked = null;
registerUpdater((state) => {
  const day = gameDay(state);
  if (innDayChecked && innDayChecked.state === state && innDayChecked.day === day) return;
  const first = !innDayChecked || innDayChecked.state !== state;
  innDayChecked = { state, day };
  const owed = nightsOwed(state);
  if (owed > INN_GRACE_NIGHTS) loseRoom(state);
  else if (owed && !first) {
    const left = INN_GRACE_NIGHTS - owed;
    const text = `Rent is due at the Adventurer's Inn: ${owed * INN_RENT} gold. ${left ? "The room is kept one more night." : "Last day before the room is let."}`;
    flashWorld(state, text, 4200);
    logEvent(state, text, "warn");
  }
});

// --- the desk --------------------------------------------------------------

function innPanel(state) {
  const owed = nightsOwed(state), { held } = innAccount(state);
  const lines = [{ text: `You have ${state.player.gold} gold. A night is ${INN_RENT} gold.`, color: "#f6d97a" }];
  if (!hasRoom(state)) lines.push("A bed, a chest and a cabinet for your things, and a door that locks.");
  else if (owed) lines.push({ text: `${nightsText(owed)} unpaid: ${owed * INN_RENT} gold owed.`, color: "#f08a7a" });
  else lines.push({ text: `Paid for tonight and ${nightsPaid(state) === 1 ? "no further" : `${nightsText(nightsPaid(state) - 1)} after it`}.`, color: "#8fd6a0" });
  lines.push({ text: `Fall more than ${INN_GRACE_NIGHTS} nights behind and the room goes to somebody else. Your things are kept at the desk until the missed nights are paid.`, color: "#9aa89a" });
  if (held) lines.push({ text: `Boxed up behind the desk: ${held.items.reduce((n, e) => n + e.qty, 0)} things of yours. ${storageFee(state)} gold to have them back.`, color: "#f0b070" });
  return { title: hasRoom(state) ? "Your room" : "A room at the inn", lines };
}

function openInnDesk(state, npc, line) {
  const { gold } = state.player, fee = storageFee(state), had = hasRoom(state);
  const choices = INN_STAYS.map((n) => ({
    label: `${had ? "Pay for" : "Rent it for"} ${nightsText(n)} (${n * INN_RENT} gold)`,
    disabled: gold < n * INN_RENT,
    onSelect: () => {
      payRent(state, n);
      logEvent(state, `Paid ${n * INN_RENT} gold for ${nightsText(n)} at the Adventurer's Inn.`, "info");
      if (!had) GameEvents.emit("roomRented", state, {});
      openInnDesk(state, npc, had
        ? "\"Lovely.\" It goes in the ledger, in very small handwriting. \"Anything else?\""
        : "Odile unhooks a key. \"Top of the stairs, that door there. The bed's good and the window sticks.\"");
    },
  }));
  if (innAccount(state).held) {
    choices.unshift({ label: `Have my things back (${fee} gold)`, disabled: gold < fee, onSelect: () => reclaimBelongings(state, npc) });
  }
  choices.push({ label: "That's all, thanks", cancel: true, onSelect: () => {} });
  const greeting = innAccount(state).held && !had
    ? "\"Ah. Yes. Your things are quite safe. The nights you missed still want paying for, mind.\""
    : had ? "\"Your room, yes. Let me find the page.\"" : "\"Ten gold a night, and you can pay as far ahead as you like.\"";
  npcSay(npc, [line || greeting], { choices, panel: innPanel(state), instant: true });
}

function reclaimBelongings(state, npc) {
  const inn = innAccount(state), fee = storageFee(state), { items } = inn.held;
  if (state.player.gold < fee) return;
  state.player.gold -= fee;
  inn.held = null;
  // Not itemGained: these were never found, only given back.
  for (const e of items.slice()) transferStack(items, state.player.inventory, e.item, e.qty);
  playSound("gold");
  logEvent(state, `Paid ${fee} gold and got your belongings back from the inn.`, "loot");
  openInnDesk(state, npc, "A crate comes out from under the desk, with your name on it, spelled nearly right. \"All there. I counted.\"");
}

OBJECT_INTERACTIONS.inn_counter = (state) => talkToNpc(state, questNpc("innkeeper"));

registerWorldLayer("above", (ctx, state) => {
  if (state.location !== "inn") return;
  const { tileX, tileY } = state.player;
  if (tileY === INN_KEEPER.y + 2 && Math.abs(tileX - INN_KEEPER.x) <= 2) drawInteractPrompt(ctx, INN_KEEPER.x, INN_KEEPER.y, "Enter: talk to Odile");
});

// Where a fallen player comes to: their own bed, the common room if they have
// ever been to town, or the clearing they first woke in.
function wakingPlace(state) {
  if (hasRoom(state)) return { loc: "home", x: 2, y: 6, words: "in your room at the inn" };
  if ((state.flags.visitedZones || {}).kelowna) return { loc: "inn", x: 8, y: 4, words: "by the fire at the Adventurer's Inn" };
  return { loc: "outer_forest", ...PLAYER_START, words: "in the clearing where you first woke" };
}
