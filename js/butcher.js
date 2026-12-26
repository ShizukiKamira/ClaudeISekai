// ---------------------------------------------------------------------------
// Butchering: beasts leave a carcass, and what it is worth depends on who
// takes the knife to it. A ranger does it on the spot and gets the most there
// is to get. Everybody else carries it to Juno's stall in Kelowna, and either
// pays her or practises on her block. The skill only grows with use.
// ---------------------------------------------------------------------------

// parts: what the whole animal yields at 100%, as [item, average amount].
// practice: how much one teaches.
const CARCASSES = {
  rabbit_carcass: { name: "Rabbit Carcass", of: "rabbit", color: "#c9a878", practice: 1, parts: [["rabbit_meat", 2], ["boar_hide", 0.5]] },
  deer_carcass: { name: "Deer Carcass", of: "deer", many: "deer", color: "#a9764a", practice: 2, parts: [["venison", 4], ["boar_hide", 2]] },
  wolf_carcass: { name: "Wolf Carcass", of: "wolf", many: "wolves", color: "#5c6773", practice: 2, parts: [["game_meat", 2], ["boar_hide", 2]] },
  boar_carcass: { name: "Boar Carcass", of: "boar", color: "#8a5a3c", practice: 2, parts: [["game_meat", 3], ["boar_hide", 2]] },
  bear_carcass: { name: "Bear Carcass", of: "bear", color: "#6e4a30", practice: 3, parts: [["game_meat", 4], ["bear_pelt", 1]] },
  gorehorn_carcass: { name: "Gorehorn Carcass", of: "gorehorn", color: "#8c5a44", practice: 3, parts: [["game_meat", 4], ["boar_hide", 2]] },
  panther_carcass: { name: "Panther Carcass", of: "panther", color: "#3c4468", practice: 3, parts: [["game_meat", 2], ["panther_pelt", 1]] },
};

for (const [id, c] of Object.entries(CARCASSES)) {
  c.worth = c.parts.reduce((sum, [item, n]) => sum + n * sellPrice(item), 0);
  ITEMS[id] = {
    name: c.name, desc: "Whole, and heavy. The meat and hide are inside it until somebody butchers it.",
    type: "carcass", category: "ingredients", value: Math.max(2, Math.round(c.worth * 0.8)),
  };
  ITEM_ICONS[id] = pixelIcon("carcass", { main: c.color });
}

const BUTCHER_WORST = 0.5, BUTCHER_BEST = 1.5;
const BUTCHER_FEE = 0.2; // of what the parts sell for, or of the parts themselves
// Practice needed in all to reach each level; the last one is mastery.
const BUTCHER_LEVELS = [0, 3, 7, 12, 18, 25, 33, 42, 52, 63, 75];

registerSaveSection("butchery", {
  save: (state) => state.butchery || 0,
  load: (state, saved) => { state.butchery = Number(saved) || 0; },
});

function isBornButcher(player) {
  return player.class === "ranger";
}

function butcherLevel(state) {
  if (isBornButcher(state.player)) return BUTCHER_LEVELS.length - 1;
  return BUTCHER_LEVELS.filter((need) => (state.butchery || 0) >= need).length - 1;
}

function butcherYield(state) {
  return BUTCHER_WORST + ((BUTCHER_BEST - BUTCHER_WORST) * butcherLevel(state)) / (BUTCHER_LEVELS.length - 1);
}

function percent(share) {
  return `${Math.round(share * 100)}%`;
}

// "level 3, 80% of the animal", for the Status tab and Juno's table.
function butcherSummary(state) {
  if (isBornButcher(state.player)) return `Master (innate), ${percent(BUTCHER_BEST)} of the animal`;
  const level = butcherLevel(state);
  return `Level ${level} of ${BUTCHER_LEVELS.length - 1}, ${percent(butcherYield(state))} of the animal`;
}

function carriedGame(state) {
  return state.player.inventory.filter((e) => CARCASSES[e.item]).map((e) => ({ ...e }));
}

// The parts of a pile of carcasses. A share of a piece is a chance of a whole one.
function cutUp(pile, share) {
  const total = {};
  for (const { item, qty } of pile) {
    for (const [part, n] of CARCASSES[item].parts) total[part] = (total[part] || 0) + n * qty * share;
  }
  return Object.entries(total)
    .map(([item, n]) => ({ item, qty: Math.floor(n + Math.random()) }))
    .filter((e) => e.qty > 0);
}

function averageParts(pile, share) {
  const total = {};
  for (const { item, qty } of pile) {
    for (const [part, n] of CARCASSES[item].parts) total[part] = (total[part] || 0) + n * qty * share;
  }
  return Object.entries(total).map(([item, n]) => `${Math.round(n * 10) / 10} ${ITEMS[item].name}`).join(", ");
}

function butcherFee(pile) {
  return Math.max(1, Math.round(pile.reduce((sum, e) => sum + CARCASSES[e.item].worth * e.qty, 0) * BUTCHER_FEE));
}

function practiseButchering(state, pile) {
  if (isBornButcher(state.player)) return;
  const before = butcherLevel(state);
  state.butchery = (state.butchery || 0) + pile.reduce((sum, e) => sum + CARCASSES[e.item].practice * e.qty, 0);
  const level = butcherLevel(state);
  if (level === before) return;
  const text = `Butchering is now level ${level}: you get ${percent(butcherYield(state))} of the animal.`;
  flashWorld(state, text, 3000);
  logEvent(state, text, "info");
  playSound("buff");
}

// What a kill or a trap puts in the bag: a ranger's is already cut up.
function dressGame(state, entries) {
  if (!isBornButcher(state.player)) return entries;
  const game = entries.filter((e) => CARCASSES[e.item]);
  if (!game.length) return entries;
  logEvent(state, `Skinned and butchered ${game.map((e) => (e.qty > 1 ? `${e.qty} ${CARCASSES[e.item].many || `${CARCASSES[e.item].of}s`}` : `the ${CARCASSES[e.item].of}`)).join(", ")}.`, "info");
  return [...entries.filter((e) => !CARCASSES[e.item]), ...cutUp(game, BUTCHER_BEST)];
}

function butcherPile(state, pile, share, { own = false, fee = 0 } = {}) {
  for (const e of pile) removeItem(state, e.item, e.qty);
  state.player.gold -= fee;
  const parts = cutUp(pile, share);
  gainItems(state, parts);
  playSound("forage");
  logEvent(state, `Butchered at ${percent(share)}: ${describeMaterials(parts) || "nothing worth keeping"}.`, "loot");
  if (own) practiseButchering(state, pile);
  return parts;
}

function butcherAtHand(state, itemId) {
  const entry = state.player.inventory.find((e) => e.item === itemId);
  if (entry) butcherPile(state, [{ ...entry }], butcherYield(state), { own: true });
}

function openButcherTable(state, npc) {
  const pile = carriedGame(state);
  const born = isBornButcher(state.player);
  if (!pile.length) {
    npcSay(npc, born
      ? ["\"You've got your own knife, and you hold it properly. You don't need my block.\""]
      : ["\"Bring it to me whole. Rabbit, deer, wolf, boar, bear, anything you'd eat if you were hungry enough.\"",
        "\"I'll butcher it for a fee and you get all of it. Or use my block yourself. You'll waste half of the first one. Everybody does.\""]);
    return;
  }
  const many = pile.length > 1 || pile[0].qty > 1;
  const fee = butcherFee(pile), mine = butcherYield(state);
  const poor = state.player.gold < fee;
  const level = butcherLevel(state), next = BUTCHER_LEVELS[level + 1];
  const toGo = next && !born ? `, ${next - (state.butchery || 0)} more practice to level ${level + 1}` : "";
  const choices = [];
  if (!born && !poor) {
    choices.push({
      label: `Butcher ${many ? "them" : "it"} for me: ${fee} gold, 100%`,
      onSelect: () => {
        butcherPile(state, pile, 1, { fee });
        npcSay(npc, ["Juno's knife hardly seems to touch it. \"All of it. Nothing wasted.\""]);
      },
    });
  }
  if (!born && poor) {
    choices.push({
      label: "I can't pay. Keep a fifth of it.",
      onSelect: () => {
        butcherPile(state, pile, 1 - BUTCHER_FEE);
        npcSay(npc, ["\"Then I'll have my supper out of it.\" Juno sets a fifth aside and pushes the rest across the block."]);
      },
    });
  }
  choices.push({
    label: `Use the block myself: free, ${percent(mine)}`,
    onSelect: () => {
      butcherPile(state, pile, mine, { own: true });
      npcSay(npc, [mine < 0.75 ? "\"That's a hole. That's another hole.\" Juno moves your thumb. \"With the grain. Again tomorrow.\""
        : mine < 1.15 ? "\"Better. You're letting the knife do it.\""
        : "Juno watches to the end and says nothing at all, which is the best thing she says."]);
    },
  });
  choices.push({ label: "Not now", cancel: true, onSelect: () => {} });
  npcSay(npc, ["\"Put it on the block.\""], {
    instant: true,
    choices,
    panel: {
      title: "Juno's block",
      lines: [
        pile.map((e) => `${e.qty} ${ITEMS[e.item].name}`).join(", "),
        `In all of it: about ${averageParts(pile, 1)}`,
        { text: `Fee: ${fee} gold. You have ${state.player.gold}.`, color: poor ? "#e88a5a" : "#e8c97a" },
        { text: `Your butchering: ${butcherSummary(state)}${toGo}`, color: "#9adf7a" },
      ],
    },
  });
}

NPCS.find((n) => n.id === "hunter").service = {
  label: (state) => {
    const count = carriedGame(state).reduce((n, e) => n + e.qty, 0);
    return count ? `Butcher my game (${count})` : "About butchering";
  },
  open: openButcherTable,
};

// Tooltip lines for a carcass.
function describeCarcass(state, itemId) {
  const pile = [{ item: itemId, qty: 1 }];
  const share = butcherYield(state);
  return isBornButcher(state.player)
    ? [`You get about ${averageParts(pile, share)}`]
    : [`Holds about ${averageParts(pile, 1)}`, "Take it to Juno's stall in Kelowna", `Butchering it yourself: ${percent(share)} of that`];
}
