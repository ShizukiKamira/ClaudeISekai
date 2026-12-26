// ---------------------------------------------------------------------------
// NPCs and story text
// ---------------------------------------------------------------------------

// Everyone holds their conversations through quests.js: quest scenes first,
// then a menu, greeted by an ambient line. Where each of them stands is in
// worldmaps.js. `ambient` is keyed by storyStage (quests.js) - the highest
// stage reached so far wins - plus `kelish` lines from its fall to the next
// stage, `night` ones mixed in after dark and `home`/`stay` for each ending.
const NPCS = [
  {
    id: "fox_spirit",
    color: "#e8823c",
    name: "Kiri",
    where: ", in the clearing where you woke",
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: [
        "\"Still here? The path goes east, then the road goes south, and then there's a town. It's a good path. I've walked it with everybody.\"",
        "\"You stand very straight for someone who's just fallen out of a world.\"",
      ],
      2: [
        "\"Murkmire used to be a pond. I liked it as a pond.\"",
        "\"If you go up through the Dense, be polite to the big trees. No reason. I'm always polite to the big trees.\"",
        "\"You smell less of the other place every day. I'm not saying that's good. I'm saying I noticed.\"",
      ],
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
    color: "#4f8dae",
    name: "Old Wren",
    where: ", in the Merchant District",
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
    color: "#7d5a8c",
    name: "Maren",
    title: "Elder",
    where: ", by the Guild Hall",
    look: { hair: "#b9b4ac", hat: "none", beard: false },
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: [
        "\"You've come straight from the road, haven't you. Go and talk to the fox first. It likes to do the introductions.\"",
        "\"The fox will be out in the clearing where you landed. Let it say its piece. It rehearses.\"",
      ],
      1: ["\"Hello at every stall, and five fewer things in the grass. It isn't a long list. I've seen people make it one.\""],
      2: ["\"There's soup. I won't tell you what kind, and I'd thank you to do the same.\"", "\"Twelve of us came in on the one night. You set the table by habit for years.\""],
      3: ["\"I slept through last night. First time since I can remember. I woke up annoyed about it.\"", "\"Juno's put flowers at the crypt. She says she was only passing.\""],
      4: ["\"So it's open.\" She looks north and then, firmly, at the washing-up. \"Well. It'll keep.\""],
      home: ["\"You look well. It's raining over there, isn't it. I can smell it on your coat. Stand there a minute.\""],
      stay: ["\"Thursday. The rota. Don't think I've forgotten.\"", "\"You've got your own hook by the door now. Wren charged me for the hook.\""],
      night: ["\"Night shift's the best shift. Everyone's kinder, or asleep.\"", "\"Can't sleep either? Sit. I did this for a living once.\""],
    },
  },
  {
    id: "smith",
    color: "#8a4f3a",
    name: "Bram",
    title: "Smith",
    where: ", in the Merchant District",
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
    color: "#4f8a6a",
    name: "Pell",
    title: "Alchemist",
    where: ", in the Merchant District",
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
    color: "#5f7a3a",
    name: "Juno",
    title: "Hunter",
    where: ", in the Merchant District",
    look: { hair: "#7a4a2a", hat: "cap", beard: false },
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: ["\"You walk loud. Everything between here and the shrine knows your shoe size.\"", "\"Crouch when you want to be missed. Run when you've stopped being missed.\""],
      2: ["\"When something winds up to hit you, don't be there. That's the whole course. I used to charge for it.\"", "\"Tracks outside the gate this morning. They got as far as the arch, read the sign, and left. Picky.\""],
      3: ["\"I left him some flowers. I was only passing.\" She wasn't. The crypt isn't on the way to anything."],
      4: ["\"If that door shuts I'm not going to be upset.\" She has been sitting where she can see it all day."],
      home: ["\"Did you look anything up for me? ...They still set that exam?\" She laughs until she has to put the bow down."],
      stay: ["\"Good. I'd only just got you walking quietly.\""],
      night: ["\"Wolves are up. So am I. We've an understanding about it.\"", "\"Stay inside the wall tonight. The lights out there aren't fires.\""],
    },
  },
  {
    id: "guard",
    color: "#5a6e8a",
    name: "Tamsin",
    title: "Gate Warden",
    where: ", at the North Gate",
    look: { hair: "#4a3426", hat: "cap", beard: false },
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: [
        "\"Inside the wall, nothing bites. Outside it, things do. That's the whole of the job, I just say it slowly.\"",
        "\"Fields first, then the Outer Forest, then the Dense. It gets worse in that order. People keep hoping I'll list it another way.\"",
      ],
      2: ["\"Nothing's come through this gate since I took the post. A goose, once. We don't count the goose.\"", "\"If something's chasing you, bring it as far as the arch and no further. It loses interest. I don't know why. I've never asked it.\""],
      kelish: ["\"Road's open, I'm told. I've had to change the sign. It said 'don't'.\"", "\"Nothing's come through this gate since I took the post. A goose, once. We don't count the goose.\""],
      3: ["\"Quiet up north. I used to hear him some nights, all the way down here. Counting heads.\""],
      4: ["\"They tell me there's a door open. I've checked our one. Our one's fine.\""],
      home: ["\"Name? ...I know your name. I just like to ask somebody.\""],
      stay: ["\"You'll be wanting a turn on the gate, then. Everyone does. Everyone does it once.\""],
      night: ["\"Gate stays open. It's the dark that's shut.\"", "\"Wolves in the wheat after sundown. They don't eat it. They just stand in it, being tall.\""],
    },
  },
  {
    id: "storyteller",
    color: "#a8763a",
    name: "Old Hesper",
    title: "Storyteller",
    where: ", by the fountain",
    look: { hair: "#cfc7b8", hat: "hood", beard: false },
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: [
        "\"The maps say Kelowna's Dense Forest. Nobody here says that. We say Kelish's Forest, and we say it indoors.\"",
        "\"Kelish was the first tree, they say. Then the others came up round it, and it didn't care for the company.\"",
      ],
      2: [
        "\"My gran's gran put it this way: you don't go looking for Kelish. You stop for a rest, and the tree you've leaned on asks what you want.\"",
        "\"It's a story, dear. Every town by a wood has one. Ours just happens to have moved a bit since last spring.\"",
        "\"Never cut the biggest tree in a forest. Not out of respect. In case it's the one that's awake.\"",
      ],
      kelish: [
        "\"So it moved over. Thirty-one years, and it moved over.\" Hesper wipes her eyes, crossly. \"I've told that wrong all my life.\"",
        "\"There's a shoot, they tell me. Well. All trees are short stories to begin with.\"",
      ],
      3: ["\"So there was a man at the bottom of that story after all. There usually is. I'll have to change the ending. I hate that.\""],
      4: ["\"A door in a wood, and a fox. I've told that one for years. I thought I'd made it up.\""],
      home: ["\"You're in one now, you know. I've made you taller.\""],
      stay: ["\"And they lived there ever after. See, I can never sell that ending. People want to know about the rent.\""],
      night: ["\"Listen. Wind in the leaves.\" Hesper lets it go on for a while. \"There isn't any wind.\"", "\"Best told after dark, Kelish. It's when it would be listening.\""],
    },
  },
  {
    id: "child",
    color: "#d0894a",
    name: "Pip",
    where: ", by the fountain",
    look: { hair: "#8a4a22", hat: "none", beard: false },
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: [
        "\"Kelish, Kelish, roots and bark, don't go in the wood when it's dark! You have to run on the last bit or it doesn't count.\"",
        "\"Are you from the road? Everybody good is from the road. I'm from here. It's not fair.\"",
      ],
      2: [
        "\"Hesper says Kelish is just a story. Then why does she lock the shutters on that side?\"",
        "\"I'm going to fight Kelish when I'm big. You can go first if you want. To see how it goes.\"",
      ],
      kelish: [
        "\"You FOUGHT KELISH? Did you say sorry after? Hesper says you have to say sorry after.\"",
        "\"I'm going to visit the baby one. When I'm big. I'm going to tell it about buses.\"",
      ],
      3: ["\"Is it true you saw a king? Did he have a crown? Did he let you hold it?\""],
      4: ["\"Can you go through the door and bring me something? Anything. A bus.\""],
      home: ["\"You came back! What's a bus like? Is it big? Is it bigger than Kelish?\""],
      stay: ["\"Maren says you live here now, so you have to be on my team. I've already told the other team. It's Tamsin.\""],
      night: ["\"I'm not up. If anybody asks. You're not up either.\"", "\"I counted the trees out there before bed and I counted them again. It's a different number.\""],
    },
  },
  {
    id: "fisher",
    color: "#4a7f8c",
    name: "Dunstan",
    title: "Angler",
    where: ", on the lake pier",
    look: { hair: "#8d7a5c", hat: "wide", beard: true },
    onTalk: (state, npc) => questConversation(state, npc),
    ambient: {
      0: [
        "\"Shh.\" A long time goes by. \"No, it's gone. It was never there. But you see how I was ready.\"",
        "\"Cast at the water, wait for the pull, then argue with it. That's the lot. The rest is hats.\"",
      ],
      2: ["\"Golden one in the deep water. I've seen it twice. It's seen me every day for nine years.\"", "\"The mill creek runs down out of the Dense. Bark comes with it, some mornings. Big pieces. Still warm.\""],
      kelish: ["\"No bark in the creek this morning. First time in years.\" Dunstan considers the water. \"Quite miss it.\""],
      3: ["\"Water's come up clearer since you went down that crypt. The fish can see me now. It's set me back years.\""],
      4: ["\"Rain on the far side of that arch, I heard. Rain's good. Brings them up.\""],
      home: ["\"Any fishing over there? ...They put them back? On purpose?\""],
      stay: ["\"There's room on the pier. There's always been room on the pier. I never know how to say it.\""],
      night: ["\"They bite better at night. Everything does.\""],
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
  "The jungle stops short of a clearing where a moss-covered stone arch hums faintly, like a wet road at night.",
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

// One page of the Controls panel (settings.js), which has room for 17 rows in 9 notes.
const HOW_TO_PLAY_TEXT = [
  "WASD to move, Q to dash, V to crouch, I for your menu (S there saves). Enter talks, gathers and opens loot; Space then takes it all.",
  "No monster enters Kelowna. Outside they roam freely, and each forest further north is worse. Press F or click to attack toward the mouse.",
  "K opens your skills and the talent tree. Drag a skill onto a key, then cast it at the mouse with 1-9. Each level gives a talent point.",
  "A gold ! over someone's head is a quest, and a gold ? is one to hand in.",
  "Click a quest under Quests (J) to see the way there, and again to walk there by yourself. Any movement key takes over.",
  "Press M for the map. Right-click a name on it, then Auto navigate, to walk there.",
  "Hunger and thirst weaken you when they run low. Drink at a well or in the rain. For meat, take what you hunt to Juno in Kelowna to butcher.",
  "C is Crafting. Old Wren sells food and goods, Pell potions and draughts. To farm, till grass with a Hoe, plant seeds and water them.",
  "If you fall you wake up somewhere safe, a little poorer. Rent a room at the Adventurer's Inn in Kelowna for a bed and storage. The Ancient Shrine, and the end of your story, is at the far north of the Chaos Forest.",
];
