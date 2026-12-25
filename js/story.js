// ---------------------------------------------------------------------------
// NPCs and story text
// ---------------------------------------------------------------------------

// The hamlet folk hold their conversations through quests.js: quest scenes
// first, then a menu, greeted by an ambient line. `ambient` is keyed by
// storyStage (quests.js) - the highest stage reached so far wins - plus
// `night` lines mixed in after dark and `home`/`stay` ones for each ending.
const NPCS = [
  {
    id: "fox_spirit",
    x: 3,
    y: 44,
    color: "#e8823c",
    name: "Kiri",
    where: ", near your cabin",
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: [
        "\"Still here? The path goes north, then bends east. It's a good path. I've walked it with everybody.\"",
        "\"You stand very straight for someone who's just fallen out of a world.\"",
      ],
      2: ["\"Murkmire used to be a pond. I liked it as a pond.\"", "\"You smell less of the other place every day. I'm not saying that's good. I'm saying I noticed.\""],
      3: [
        "\"So Halloran's stopped.\" The fox watches the path for a while. \"I used to bring him things. He never knew what to do with them.\"",
        "\"Ask me about the shrine. Ask me about anything but the road.\"",
      ],
      4: ["\"I look both ways now. Every time. Even in here, where there's nothing coming.\""],
      home: ["\"You came back! You can do that. I keep forgetting you can do that.\"", "\"How's the road? Dry? Good. I'd heard it was dry.\""],
      stay: ["\"You could have had headlights. You picked moss.\" Its tail thumps once. \"I'd have picked moss.\"", "The fox has brought you a pebble. It appears to be the first of several."],
      night: ["\"Don't mind the dark. Mind what's standing in it.\"", "Two amber eyes blink at you from the ferns. \"Only me,\" says Kiri."],
    },
  },
  {
    id: "merchant",
    ...HAMLET_SPOTS.merchant,
    color: "#4f8dae",
    name: "Old Wren",
    look: { hair: "#d8d4c8", hat: "wide", beard: true },
    shop: "general",
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: ["\"Everything's for sale but the stool. I've tried, mind.\"", "\"New boots, old world. I can always tell. What'll it be?\""],
      2: ["\"Slime in the stock again. I've marked it up as a feature.\"", "\"Buy two. The second one costs the same, but you'll feel better about it.\""],
      3: ["\"Business is up since you quietened the crypt. Nobody buys a lantern when they're too scared to go out.\""],
      4: ["\"A door open to the other side, and not one of them brings me a newspaper.\""],
      home: ["\"Back again? If you're going to come and go, you might bring batteries.\""],
      stay: ["\"Staying, is it? I'll start you an account. You'll regret that.\""],
      night: ["\"Night rates apply. They're the same as the day rates, but I say them quieter.\""],
    },
  },
  {
    id: "elder",
    ...HAMLET_SPOTS.elder,
    color: "#7d5a8c",
    name: "Maren",
    title: "Elder",
    look: { hair: "#b9b4ac", hat: "none", beard: false },
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: [
        "\"You've come straight from the road, haven't you. Go and talk to the fox first. It likes to do the introductions.\"",
        "\"The fox will be back along the path, where you landed. Let it say its piece. It rehearses.\"",
      ],
      1: ["\"Hello to everybody, and five fewer things in the grass. It isn't a long list. I've seen people make it one.\""],
      2: ["\"There's soup. I won't tell you what kind, and I'd thank you to do the same.\"", "\"Twelve of us, once. You set the table by habit for years.\""],
      3: ["\"I slept through last night. First time since I can remember. I woke up annoyed about it.\"", "\"Juno's put flowers at the crypt. She says she was only passing.\""],
      4: ["\"So it's open.\" She looks north-east and then, firmly, at the washing-up. \"Well. It'll keep.\""],
      home: ["\"You look well. It's raining over there, isn't it. I can smell it on your coat. Stand there a minute.\""],
      stay: ["\"Thursday. The rota. Don't think I've forgotten.\"", "\"You've got your own hook by the door now. Wren charged me for the hook.\""],
      night: ["\"Night shift's the best shift. Everyone's kinder, or asleep.\"", "\"Can't sleep either? Sit. I did this for a living once.\""],
    },
  },
  {
    id: "smith",
    ...HAMLET_SPOTS.smith,
    color: "#8a4f3a",
    name: "Bram",
    title: "Smith",
    look: { hair: "#3a2a1c", hat: "none", beard: true },
    shop: "smith",
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: ["\"If it's bent, I'll straighten it. If it's straight, give it a week.\"", "Bram looks at your weapon and says nothing in a very particular way."],
      2: ["\"Mire damp gets in everything. I've got hammers going rusty that I haven't made yet.\"", "\"Metal's honest. It tells you before it breaks. You just have to be listening.\""],
      3: ["\"I melted the crown down. Made a kettle.\" Bram nods at it. \"He'd have liked a kettle.\""],
      4: ["\"There's a draught from the shrine. Good for the fire.\""],
      home: ["\"What are they driving over there now? ...Electric? The whole bus?\" Bram has to sit down."],
      stay: ["\"I'll make you a proper door key. You haven't got a lock. We'll do that next.\""],
      night: ["The forge is banked to a dull red. \"Quiet's when you hear the cracks,\" says Bram."],
    },
  },
  {
    id: "alchemist",
    ...HAMLET_SPOTS.alchemist,
    color: "#4f8a6a",
    name: "Pell",
    title: "Alchemist",
    look: { hair: "#6b4a7a", hat: "hood", beard: false },
    shop: "alchemist",
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: ["\"If you feel faint, do it over there. These are full.\"", "\"No, I can't give you anything for the falling. It's already stopped.\""],
      2: ["\"The green one heals. The other green one doesn't. I've been meaning to do labels.\"", "\"I had a shop with a bell on the door. I miss the bell. I don't miss the forms.\""],
      3: ["\"They're lighter, you know. The bones down there. I checked. Whatever was in them has gone home.\""],
      4: ["\"I've read the light coming off that arch. It's just rain, very far away.\""],
      home: ["\"You brought cough drops? Real ones?\" Pell holds the packet like a relic. \"What do I owe you? Don't say it. Everything.\""],
      stay: ["\"New resident. I'll open a file.\" Pell writes 'swerved' and underlines it."],
      night: ["\"Moonleaf's best picked now. So are arguments, but the leaf's worth more.\""],
    },
  },
  {
    id: "hunter",
    ...HAMLET_SPOTS.hunter,
    color: "#5f7a3a",
    name: "Juno",
    title: "Hunter",
    look: { hair: "#7a4a2a", hat: "cap", beard: false },
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: ["\"You walk loud. Everything between here and the shrine knows your shoe size.\"", "\"Crouch when you want to be missed. Run when you've stopped being missed.\""],
      2: ["\"When something winds up to hit you, don't be there. That's the whole course. I used to charge for it.\"", "\"Tracks by the board this morning. They read it and left. Picky.\""],
      3: ["\"I left him some flowers. I was only passing.\" She wasn't. The crypt isn't on the way to anything."],
      4: ["\"If that door shuts I'm not going to be upset.\" She has been sitting where she can see it all day."],
      home: ["\"Did you look anything up for me? ...They still set that exam?\" She laughs until she has to put the bow down."],
      stay: ["\"Good. I'd only just got you walking quietly.\""],
      night: ["\"Wolves are up. So am I. We've an understanding about it.\"", "\"Stay near the fires tonight. The lights out there aren't fires.\""],
    },
  },
];

const INTRO_TEXT = [
  "You remember headlights. A horn. Something small, standing in the road. Then nothing but white.",
  "Now there is green instead - a canopy of unfamiliar trees, sunlight breaking through in gold spears.",
  "You are lying in soft moss, and the air smells of rain that hasn't fallen yet.",
  "Somewhere above, wind moves through leaves that do not grow anywhere on Earth.",
  "Wherever this is... it is not home.",
  "You get to your feet. The forest waits.",
];

const SHRINE_INTRO_TEXT = [
  "The path opens into a clearing where a moss-covered stone arch hums faintly, like a wet road at night.",
  "Kiri's words echo: \"The Shrine remembers every world it has touched. It will test you before it lets you choose your path.\"",
  "The air thickens. Something ancient stirs at the edge of the clearing.",
];

// The first two are spoken as the Guardian falls; the end screen then shows
// them all, one per row, so each has to fit the width of the canvas.
const VICTORY_TEXT = [
  "The Guardian's light scatters like dust caught in a sunbeam.",
  "The arch of the Shrine opens onto a shape you almost recognize - a doorway shaped like a memory.",
  "Beyond it: rain, a verge, two headlights. The same second you left, still waiting its turn.",
  "You could step through, back to the world of headlights and horns...",
  "...but the Whispering Wood, for the first time since you fell into it, feels a little bit like home.",
  "The door will keep. It's people who don't. And a small fox owes you an explanation.",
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
  "A gold ! over someone's head means they have a quest for you, and a gold ? means you can hand one in. Press J for your quest log.",
  "Hunger and thirst fall as you go; let either run low and you weaken. Drink at a well or in the rain with Enter, or put out flasks, buckets and barrels to catch it.",
  "To farm, craft a Hoe and use it on grass, plant seeds from bushes and earth monsters, and keep the soil wet. Furniture is under Home in the Crafting tab.",
  "If you fall you wake up at home, a little poorer. Find the Ancient Shrine to the north-east to face the Guardian and complete your story.",
];
