// ---------------------------------------------------------------------------
// NPCs and story text
// ---------------------------------------------------------------------------

const NPCS = [
  {
    id: "fox_spirit",
    x: 3,
    y: 44,
    color: "#e8823c",
    name: "Kiri",
    dialogue: [
      "A small fox with fur like autumn flame steps out of the underbrush.",
      "\"Oh! A wanderer from the Far Side. You reek of another world.\"",
      "\"This is the Whispering Wood, between all the worlds that were. You were pulled here when the barrier thinned.\"",
      "\"If you want to go home, seek the Ancient Shrine to the north-east. Follow the path.\"",
      "\"The wood isn't safe, though - slimes and wolves lurk in the tall grass. Grow strong before you go.\"",
      "\"Take this - it fell from your pocket when you landed.\" Kiri nudges a small pouch toward you.",
    ],
    onComplete: (state) => {
      if (!state.flags.metFox) {
        state.flags.metFox = true;
        addItem(state, "potion", 2);
        addItem(state, "gold", 10);
      }
    },
  },
  {
    id: "merchant",
    x: 15,
    y: 34,
    color: "#4f8dae",
    name: "Old Wren",
    shop: "general",
  },
];

const INTRO_TEXT = [
  "You remember headlights. A horn. Then nothing but white.",
  "Now there is green instead - a canopy of unfamiliar trees, sunlight breaking through in gold spears.",
  "You are lying in soft moss, and the air smells of rain that hasn't fallen yet.",
  "Somewhere above, wind moves through leaves that do not grow anywhere on Earth.",
  "Wherever this is... it is not home.",
  "You get to your feet. The forest waits.",
];

const SHRINE_INTRO_TEXT = [
  "The path opens into a clearing where a moss-covered stone arch hums faintly.",
  "Kiri's words echo: \"The Shrine remembers every world it has touched. It will test you before it lets you choose your path.\"",
  "The air thickens. Something ancient stirs at the edge of the clearing.",
];

const VICTORY_TEXT = [
  "The Guardian's light scatters like dust caught in a sunbeam.",
  "The arch of the Shrine opens onto a shape you almost recognize - a doorway shaped like a memory.",
  "You could step through, back to the world of headlights and horns...",
  "...but the Whispering Wood, for the first time since you fell into it, feels a little bit like home.",
  "You have proven yourself. Your isekai story is only just beginning.",
  "- THE END (for now) -",
];

const GAMEOVER_TEXT = [
  "Your vision fades to black at the edges.",
  "Somewhere, distantly, you feel moss beneath you again.",
  "The forest is patient. It will let you try again.",
];

const HOW_TO_PLAY_TEXT = [
  "Arrow keys / WASD to move. Enter / Space / Z to confirm or talk. Q dashes, C crouches.",
  "Press I to open your menu (Q to switch tabs, S to save). The game also autosaves as you go.",
  "Monsters roam the forest in real time - press F or click to attack toward the mouse (hold to keep going), or move away to flee.",
  "Skills are cast from the hotbar - assign one to a number key (1-9) from the Skills tab, then press that key to cast it at the mouse. Each level also gives a talent point: press N.",
  "If you fall you wake up at home, a little poorer. Find the Ancient Shrine to the north-east to face the Guardian and complete your story.",
];
