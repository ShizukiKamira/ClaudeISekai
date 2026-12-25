// ---------------------------------------------------------------------------
// Quest content. The engine that runs it is quests.js.
//
// {
//   id, title, type: "main" | "side", giver, turnIn? (defaults to giver),
//   level (what it's pitched at), minLevel? (hidden below this), after?: [ids],
//   available?(state): extra condition,
//   summary, recap? (replaces the summary once done),
//   objectives: [...], rewards: { gold, exp, items: { id: qty }, gear: { rarity, slot? } },
//   offer, progress, ready: lines, or fn(state) -> lines,
//   talk?: { npcId: lines } said once, the first time each is spoken to on this quest,
//   outcomes?: [{ label, lines, onChoose(state) }] a choice made on turning in,
//   onComplete?(state)
// }
//
// Objectives count from the moment the quest is accepted unless `ever` is set,
// which counts everything the player has done since they arrived:
//   { kind: "kill", species?: id | [ids], rank?: "elite", count }
//   { kind: "collect", item, count, consume? }  held right now
//   { kind: "craft", item, count }              { kind: "gather", what: "tree"|"rock"|"forage", count }
//   { kind: "fish", item?, count }              { kind: "talk", npc }
//   { kind: "enter", zone | location }          { kind: "level", level }
//   { kind: "boss", boss }
// Entering, levelling, and beating a boss always count whenever they happened.
// `text` overrides the generated label.
// ---------------------------------------------------------------------------

// A share of the EXP needed to clear the given level.
function questExp(level, share) {
  return Math.round(expNeededFor(level) * share);
}

const QUESTS = [
  // --- main story ----------------------------------------------------------
  {
    id: "main_wake",
    title: "Moss and White Light",
    type: "main",
    giver: "fox_spirit",
    level: 1,
    summary: "You were on a road at night. Now you are in a forest, and a small fox is sitting by the path as though it has been waiting for you.",
    recap: "A fox called Kiri met you where you fell, told you this was the Whispering Wood, and gave you a pouch it said was yours.",
    objectives: [{ kind: "talk", npc: "fox_spirit", text: "Speak with the fox by the path" }],
    rewards: { gold: 10, exp: 10, items: { potion: 2 } },
    ready: [
      "A small fox with fur like autumn flame steps out of the underbrush.",
      "\"Oh! A wanderer from the Far Side. You reek of another world.\"",
      "\"This is the Whispering Wood, between all the worlds that were. You were pulled here when the barrier thinned.\"",
      "\"If you want to go home, seek the Ancient Shrine to the north-east. Follow the path.\"",
      "\"The wood isn't safe, though - slimes and wolves lurk in the tall grass. Grow strong before you go.\"",
      "\"Take this - it fell from your pocket when you landed.\" Kiri nudges a small pouch toward you.",
    ],
    onComplete: (state) => {
      state.flags.metFox = true;
    },
  },
  {
    id: "main_hamlet",
    title: "Smoke Above the Trees",
    type: "main",
    giver: "fox_spirit",
    turnIn: "elder",
    level: 1,
    after: ["main_wake"],
    summary: "Kiri says other people fell into the Wood before you, and built a hamlet along the path. Go north, then east, and ask for Maren.",
    recap: "Maren keeps the hamlet running. She guessed the road, the horn, the moss and the fox before you had said a word.",
    objectives: [{ kind: "talk", npc: "elder", text: "Find Maren in the hamlet" }],
    rewards: { gold: 15, exp: questExp(1, 0.5) },
    offer: [
      "\"Before the shrine, though - people. There's a hamlet along the path, where the smoke is. They fell in too, a while back.\"",
      "\"Ask for Maren. She runs the place, mostly by sighing at it.\"",
      "\"You needn't say who sent you. She'll know.\" The fox looks, briefly, at its own feet.",
    ],
    progress: ["\"North up the path, then east at the bend. Keep going until you smell soup and disapproval.\""],
    ready: [
      "A grey-haired woman looks you over the way a nurse looks at a chart.",
      "\"Maren. I look after things here, since somebody has to. Let me guess - headlights, a horn, moss.\"",
      "\"It's always the road. And always the fox to meet you after, very sorry about something, with a little pouch. Did you get the pouch?\"",
      "\"Hm. You would have.\"",
    ],
  },
  {
    id: "main_keep",
    title: "Earning Your Keep",
    type: "main",
    giver: "elder",
    level: 2,
    after: ["main_hamlet"],
    summary: "The hamlet has a roof, a rota, and too many things living in the long grass. Thin them out, and introduce yourself to the neighbours.",
    recap: "Bram mended buses, Pell ran a pharmacy, and Juno had an exam in the morning. They have all been here a very long time.",
    objectives: [
      { kind: "kill", count: 5, text: "Monsters defeated" },
      { kind: "talk", npc: "smith", ever: true, text: "Meet Bram, the smith" },
      { kind: "talk", npc: "alchemist", ever: true, text: "Meet Pell, the alchemist" },
      { kind: "talk", npc: "hunter", ever: true, text: "Meet Juno, the hunter" },
    ],
    rewards: { gold: 40, exp: questExp(2, 0.8), gear: { rarity: "uncommon", slot: "weapon" } },
    offer: [
      "\"We've a roof and a rota. You'll want to be on the right side of both.\"",
      "\"There are things in the long grass that weren't there last spring. Five fewer would do. I'll take your word on which five.\"",
      "\"And go round and say hello. Bram at the forge, Pell with the bottles, Juno by the trees. The Wood is slower to lose people who've been introduced.\"",
    ],
    progress: ["\"Five of whatever's in the grass, and three hellos. In my experience it's the hellos people put off.\""],
    ready: [
      "\"All of them? Good. Juno says you talk to yourself in a fight. We all did, the first year.\"",
      "\"Here. It was in the lost property. There's a great deal of lost property.\"",
    ],
    talk: {
      smith: [
        "\"Bram. I do metal.\" He shakes your hand as if checking it for play. \"Used to do buses. Same thing, but nobody misses this one and shouts at me.\"",
        "\"You'll want something sharper than that. Everyone does, about a day in.\"",
      ],
      alchemist: [
        "\"Pell. Dispensing chemist, as was.\" Pell holds a flask up to the light, then up to you, comparing. \"You're a better colour than most.\"",
        "\"Bring me glass and things that ooze, and I'll see you right.\"",
      ],
      hunter: [
        "\"Juno.\" She doesn't put the bow down. \"I was nineteen when I fell in. I had an exam in the morning.\"",
        "\"I'm fifty now. Still haven't revised.\"",
      ],
    },
  },
  {
    id: "main_mire",
    title: "The Mire Is Rising",
    type: "main",
    giver: "elder",
    level: 5,
    after: ["main_keep"],
    summary: "Murkmire is spreading. Something large and crowned has settled in the middle of it and is swallowing everything within reach, including, so far, a wheelbarrow.",
    recap: "King Slime was never a king. It had swallowed one's crown: iron, hand-riveted, and known to everybody in the hamlet.",
    objectives: [
      { kind: "enter", zone: "mire" },
      { kind: "boss", boss: "king_slime" },
    ],
    rewards: { gold: 120, exp: questExp(5, 0.9), items: { hi_potion: 2 }, gear: { rarity: "rare" } },
    offer: [
      "\"Now the real trouble. Murkmire. It was a pond when we came. It had a duck on it.\"",
      "\"Something's sat down in the middle and keeps swallowing things. Fence posts. A wheelbarrow. The duck.\"",
      "\"Juno calls it King Slime, on account of the crown. Get rid of it before it starts on the path.\"",
    ],
    progress: ["\"King Slime, in Murkmire. Large, green, crowned. You shouldn't need a portrait.\""],
    ready: [
      "You put the crown down on the table. It is iron, half eaten away, and far too heavy for something that belonged to a slime.",
      "Maren goes very still. \"It wasn't a king at all,\" she says. \"It had just swallowed one's hat.\"",
    ],
  },
  {
    id: "main_crown",
    title: "A Crown Without a Head",
    type: "main",
    giver: "elder",
    level: 5,
    after: ["main_mire"],
    summary: "Maren recognised the crown and wishes she hadn't. Bram will know who made it. Old Wren will know where he last saw it, and will deny it.",
    recap: "The crown was a joke. Bram made it for Halloran, who drove the night bus that brought twelve people here, and who swore he would get every one of them home.",
    objectives: [
      { kind: "talk", npc: "smith", text: "Ask Bram about the crown" },
      { kind: "talk", npc: "merchant", text: "Ask Old Wren about the crown" },
    ],
    rewards: { gold: 60, exp: questExp(5, 0.5) },
    offer: [
      "\"I know whose that was. I'd like to be wrong. Take it to Bram - he'll know his own work.\"",
      "\"Then ask Wren where he saw it last. He'll say he never has. Ask twice.\"",
    ],
    progress: ["\"Bram, then Wren. Whatever they tell you will be true, and they'll be embarrassed about it.\""],
    ready: [
      "\"Halloran,\" says Maren, before you can. \"So it did wash out of the crypt.\"",
      "\"I was on my way home off a night shift. I sat behind him and I told him to watch the road. I've thought about that a fair bit.\"",
    ],
    talk: {
      smith: [
        "Bram turns the crown over once and puts it down. \"That's mine. Bus panel, mostly. You can see where the rivets went.\"",
        "\"It was a joke. He'd been walking us round this wood for weeks, looking for the way home. So I made him a crown. King of the Road.\"",
        "\"He laughed. Then he didn't take it off.\"",
      ],
      merchant: [
        "\"Never seen it before in my life,\" says Old Wren. You wait. \"...Twice, then.\"",
        "\"Halloran. He drove the night bus. Twelve of us aboard, the evening it left the road, and he took every one of us personally.\"",
        "\"He's down in the crypt with them that followed him. Halloran. Hollow 'un. Hollow King. Names wear down in here, same as steps.\"",
      ],
    },
  },
  {
    id: "main_crypt",
    title: "The Hollow King",
    type: "main",
    giver: "elder",
    level: 8,
    after: ["main_crown"],
    summary: "Halloran tried to hold the shrine's door open for all twelve of his passengers at once. What is left of him sits in the Hollow Crypt, still holding on. Let him stop.",
    recap: "The Hollow King was a bus driver who swerved for something small in the road, and spent thirty-one years unable to forgive himself for it.",
    objectives: [
      { kind: "enter", location: "crypt" },
      { kind: "boss", boss: "hollow_king" },
    ],
    rewards: { gold: 220, exp: questExp(8, 0.9), items: { hi_potion: 3 }, gear: { rarity: "epic" } },
    offer: [
      "\"He went up to the shrine to send us home. That door opens for one person, to make one choice. He wanted it to open for twelve.\"",
      "\"So he stood in it and held it. For days. You can't hold a door like that and stay the right shape. By the end there was nothing left of him but the holding on.\"",
      "\"He's in the Hollow Crypt, with the ones who wouldn't leave him. I'd like him to be allowed to stop. Would you do that for me?\"",
    ],
    progress: ["\"He won't know you. If he asks to see your ticket, don't answer.\""],
    ready: [
      "Maren listens to all of it. When you've finished, she straightens a spoon that was already straight.",
      "\"It wasn't his fault, you know. There was something in the road and he swerved. Most people wouldn't have.\"",
      "\"Something small, he said. He told me over and over, that first night. He'd swerved for something small.\"",
      "You remember headlights. A horn. You remember, now, which way you turned the wheel.",
      "\"Kiri will want a word,\" says Maren. \"The fox. Down by the cabin, where you fell in. It's been sitting there all day, pretending it isn't waiting.\"",
    ],
  },
  {
    id: "main_shrine",
    title: "The Shrine Remembers",
    type: "main",
    giver: "fox_spirit",
    level: 10,
    after: ["main_crypt"],
    summary: "The shrine is how you finish landing: in your own world, or in this one. A Guardian stands on the door, to be sure that whoever goes through is still somebody.",
    recap: "There was a fox in the road. You swerved, and so did Halloran. The Wood catches the ones who turn the wheel, and Kiri has been meeting them ever since.",
    objectives: [
      { kind: "enter", zone: "shrine_reach" },
      { kind: "boss", boss: "guardian" },
    ],
    rewards: { gold: 300, exp: questExp(10, 0.8), gear: { rarity: "epic" } },
    offer: [
      "The fox is waiting for you. It doesn't say hello.",
      "\"You've been to see Halloran. So you'll have heard about the road. I'd rather talk about the shrine first, if it's all the same.\"",
      "\"The Wood lies between places. It catches people who've come loose from one and haven't landed in another. The shrine is how you finish landing.\"",
      "\"There's a Guardian on the door. It isn't cruel. It's a lock. All it wants to know is that whoever goes through is still somebody.\"",
      "\"So go up to Shrine Reach and be somebody at it. Loudly, if you can manage.\"",
    ],
    progress: ["\"Shrine Reach, to the north-east, past where the path stops being friendly. I'll be here. I'm always here.\""],
    ready: [
      "\"You did it.\" The fox sits down rather suddenly. \"Then the door's open, and I've run out of reasons not to tell you.\"",
      "\"There was a fox in the road. You could have kept straight on. Nobody would have blamed you.\"",
      "\"Halloran swerved as well, thirty-one years ago. I was younger. I have never been good with roads.\"",
      "\"The Wood pays what it owes. It catches the ones who turn the wheel. I just... meet them. With the pouch.\"",
      "\"It didn't fall out of your pocket, by the way. It was his.\"",
    ],
  },
  {
    id: "main_epilogue",
    title: "The Same Second",
    type: "main",
    giver: "fox_spirit",
    level: 10,
    after: ["main_shrine"],
    summary: "The door opens on the same second you left. Go back and finish it, or stay and let it finish without you. Say what needs saying first.",
    recap: "You made the choice Halloran never could. It turns out a door that nobody is holding stays open.",
    objectives: [
      { kind: "talk", npc: "elder", text: "Say it to Maren" },
      { kind: "talk", npc: "smith", text: "Say it to Bram" },
      { kind: "talk", npc: "alchemist", text: "Say it to Pell" },
      { kind: "talk", npc: "hunter", text: "Say it to Juno" },
      { kind: "talk", npc: "merchant", text: "Say it to Old Wren" },
    ],
    rewards: { gold: 400, exp: questExp(10, 0.8), gear: { rarity: "legendary" } },
    offer: [
      "\"It opens on the same second you left. Wet road, hands on the wheel. You'd most likely walk away from it. I've looked. I've looked a lot.\"",
      "\"Or you stay, and that second gets on without you.\"",
      "\"The one thing you can't do is stand in the doorway. Halloran wanted both, and it wore him through.\"",
      "\"Go and say whatever you'd want to have said. Then come and tell me which.\"",
    ],
    progress: ["\"Take your time. The second isn't going anywhere.\""],
    ready: [
      "The light from the arch reaches even this far now, thin and white along the edges of the leaves.",
      "\"Well?\" says the fox, very casually, to a nearby fern. \"Which?\"",
    ],
    talk: {
      elder: [
        "\"I could have gone, that first year. I kept meaning to. There was always a roof to see to.\"",
        "\"If you go, don't look for a way to do both. If you stay, you're on the rota for Thursdays.\"",
      ],
      smith: [
        "\"The brakes were fine, you know. I'd signed them off that week. Thirty-one years I've wondered.\"",
        "You tell him about the fox. Bram breathes out for what seems like a long time. \"Well,\" he says. \"Good for him.\"",
      ],
      alchemist: [
        "\"I had a prescription in my bag for a Mrs Adeyemi. I've still got it.\" Pell caps a bottle with great care.",
        "\"Go, or don't go. Just don't dither. Dithering is how you end up with a crypt.\"",
      ],
      hunter: [
        "\"Everyone assumes I'd go back. I'd be nineteen again, except I'd know how to gut a boar.\" Juno considers this.",
        "\"Actually, that does sound good. Don't tell Maren.\"",
      ],
      merchant: [
        "\"If you're going, I'll give you a fair price for the boots,\" says Old Wren. \"If you're staying, they're worth double. Funny how that works.\"",
        "Then he won't meet your eye, and rearranges some flasks that were already arranged.",
      ],
    },
    outcomes: [
      {
        label: "Go back to the road",
        onChoose: (state) => {
          state.flags.shrineChoice = "home";
        },
        lines: [
          "Rain. The wheel is cold in your hands. The horn is still sounding, and the lights go by you with the width of a hand to spare.",
          "The car stops on the verge. You don't, quite, for a while. Then you do.",
          "Across the road a small fox looks at you for a long moment. Then, with enormous care, it looks both ways.",
          "There is moss on your sleeve. In the hedge behind you is a door that nobody is holding, left on the latch.",
          "\"You let go of it,\" says Kiri, when you come back that way. \"That's all he ever had to do. Hold a door and it hollows you. Let go, and it just swings.\"",
        ],
      },
      {
        label: "Stay in the Wood",
        onChoose: (state) => {
          state.flags.shrineChoice = "stay";
        },
        lines: [
          "You think about the road one more time, and then you put it down, the way you'd put down a bag you had stopped noticing the weight of.",
          "Somewhere, a second finishes. A car rolls to a stop on a verge with its lights on and nobody hurt, and the rain goes on being rain.",
          "The arch dims to the colour of ordinary stone. It doesn't close. Doors that nobody is holding hardly ever do.",
          "\"You could still change your mind,\" says the fox, in the voice of somebody hoping very hard.",
          "\"That's all he ever had to do, you know. Put it down.\" And it leans, very slightly, against your boot.",
        ],
      },
    ],
  },

  // --- side quests ---------------------------------------------------------
  {
    id: "side_gel",
    title: "For Science, Mostly",
    type: "side",
    giver: "alchemist",
    level: 1,
    summary: "Pell can do remarkable things with Slime Gel, and would like some without having to meet the slime.",
    objectives: [{ kind: "collect", item: "slime_gel", count: 4, consume: true }],
    rewards: { gold: 25, exp: questExp(1, 0.6), items: { potion: 3 } },
    offer: [
      "\"Slimes. Nobody will talk about slimes at dinner, and yet one drop of the gel closes a cut like a zip.\"",
      "\"Four lumps, please. Don't ask me what a fifth would be for.\"",
    ],
    progress: ["\"Four lumps. It falls out of slimes, if you're firm with them.\""],
    ready: ["\"Lovely. Horrible. Lovely.\" Pell is already pouring. \"Here - three of them came out as potions. The rest came out of the window.\""],
  },
  {
    id: "side_fish",
    title: "The One That Got Away",
    type: "side",
    giver: "merchant",
    level: 1,
    summary: "Old Wren lost a ring to a fish some years ago and has taken it badly. Catch him a few to look at. He has rods for sale, by a happy coincidence.",
    objectives: [{ kind: "fish", count: 3 }],
    rewards: { gold: 60, exp: questExp(2, 0.5), items: { ether: 1 } },
    offer: [
      "\"There's a fish out there with my ring in it. Or there was. It's been some years. The fish may have retired.\"",
      "\"Catch me three, any size, and let me look at them. You'll need a rod. By a happy coincidence, I sell rods.\"",
    ],
    progress: ["\"Three fish. Stand by the water with a rod and try to look like you're not thinking about it. They can tell.\""],
    ready: [
      "Old Wren peers down the throat of each fish in turn. \"No. No. ...No.\"",
      "He sighs and pays you anyway. \"Keep them. I can't look at them any more.\"",
    ],
  },
  {
    id: "side_hearth",
    title: "A Fire of Your Own",
    type: "side",
    giver: "smith",
    level: 2,
    summary: "Bram won't have you learning at his forge. Mine some boulders with a pickaxe and build a furnace of your own.",
    objectives: [
      { kind: "gather", what: "rock", count: 2, ever: true },
      { kind: "craft", item: "furnace", count: 1, ever: true },
    ],
    rewards: { gold: 30, exp: questExp(2, 0.6), items: { iron_ingot: 2, log: 1 } },
    offer: [
      "\"I can't teach you at my forge. You'd only learn my mistakes.\"",
      "\"Break a couple of boulders, build a furnace out of what you get, and put it somewhere you won't trip on it. Then we'll talk.\"",
    ],
    progress: ["\"Pickaxe for the boulders. Five stone for the furnace. Wren sells a pickaxe, if your conscience allows it.\""],
    ready: [
      "\"Still got your eyebrows?\" Bram checks. \"Mostly. Good.\"",
      "\"Take these. There's a sword in there if you've a table to hit it on. Come back when you've ruined one - that's when you learn.\"",
    ],
  },
  {
    id: "side_wolves",
    title: "Teeth in the Dark",
    type: "side",
    giver: "hunter",
    level: 3,
    minLevel: 2,
    summary: "Shade Wolves are coming in closer every night. Juno wants four of them gone, and two fangs as proof.",
    objectives: [
      { kind: "kill", species: "wolf", count: 4 },
      { kind: "collect", item: "wolf_fang", count: 2, consume: true },
    ],
    rewards: { gold: 55, exp: questExp(3, 0.7), gear: { rarity: "uncommon", slot: "accessory" } },
    offer: [
      "\"Shade Wolves. They were just wolves when I got here. I think the dark got into them.\"",
      "\"Take down four, and bring me two fangs, so I know you're not rounding up.\"",
    ],
    progress: ["\"Four wolves, two fangs. They come out more after sundown. So do people who want to be bitten.\""],
    ready: ["Juno tests a fang against her thumb, and nods. \"You didn't round up.\" From her, this is a hug."],
  },
  {
    id: "side_brew",
    title: "Field Work",
    type: "side",
    giver: "alchemist",
    level: 3,
    after: ["side_gel"],
    summary: "Pell insists that anyone who drinks a potion ought to have made one. Forage for yourself, then brew a Potion beside a Crafting Table.",
    objectives: [
      { kind: "gather", what: "forage", count: 4, ever: true },
      { kind: "craft", item: "potion", count: 1 },
    ],
    rewards: { gold: 40, exp: questExp(3, 0.6), items: { hi_potion: 2, empty_flask: 2 } },
    offer: [
      "\"A chemist who can't find their own ingredients is just a shopkeeper. No offence to Wren.\"",
      "\"So: get your hands dirty. Bushes, herbs, whatever's growing. Then brew a potion yourself, at a crafting table. Herbs or gel, and a flask.\"",
      "\"If it fizzes, stand back. If it stops fizzing, stand further back.\"",
    ],
    progress: ["\"Forage first, then brew. Three herbs or two lumps of gel, one flask, one crafting table, and some optimism.\""],
    ready: ["Pell sniffs the cork, then takes a sip, then waits. \"...Not dead. That's a pass.\""],
  },
  {
    id: "side_map",
    title: "The Map Is Wrong",
    type: "side",
    giver: "merchant",
    level: 5,
    minLevel: 3,
    summary: "Old Wren sells a map of the Wood. People keep returning it. Stand in the places it gets wrong and tell him what is there now.",
    objectives: [
      { kind: "enter", zone: "mire" },
      { kind: "enter", zone: "thornwild" },
      { kind: "enter", zone: "shrine_reach" },
    ],
    rewards: { gold: 110, exp: questExp(5, 0.6), gear: { rarity: "uncommon" } },
    offer: [
      "\"I sell a map of the Wood. People keep bringing it back, on the grounds that it's wrong.\"",
      "\"It isn't wrong. It's old. Go and stand in Murkmire, the Thornwild and Shrine Reach, and tell me what's there these days.\"",
    ],
    progress: ["\"You needn't fight anything. Just stand there, have a look, and leave with the same number of legs.\""],
    ready: [
      "He draws for a while. \"So the mire's got bigger, and the thorns are... everywhere. And the shrine hasn't moved.\"",
      "He underlines it. \"It never does. That's what worries me about it.\"",
    ],
  },
  {
    id: "side_boars",
    title: "They Only Know One Direction",
    type: "side",
    giver: "hunter",
    level: 6,
    minLevel: 4,
    after: ["side_wolves"],
    summary: "Bristleback Boars have been charging through the Thornwild. Step aside, and hit the end without the tusks.",
    objectives: [{ kind: "kill", species: "boar", count: 5 }],
    rewards: { gold: 95, exp: questExp(6, 0.6), items: { hi_potion: 1 }, gear: { rarity: "uncommon" } },
    offer: [
      "\"Bristlebacks. A boar only knows one direction, and it's you.\"",
      "\"So let it commit, step aside, and have a word with the end that isn't tusks. Five of them should make the point.\"",
    ],
    progress: ["\"Wait for the hooves. Then don't be where you were. Five.\""],
    ready: ["\"Look at that. Both knees.\" Juno sounds almost proud. \"Took me four years to learn that one. And a splint.\""],
  },
  {
    id: "side_wisps",
    title: "Lights Over the Water",
    type: "side",
    giver: "alchemist",
    level: 6,
    minLevel: 4,
    after: ["side_brew"],
    summary: "Will-o'-Wisps lead people off the path after dark. Pell would sleep better with a few of them put out. Pell will not sleep either way.",
    objectives: [{ kind: "kill", species: "wisp", count: 3 }],
    rewards: { gold: 100, exp: questExp(6, 0.6), items: { ether: 2 }, gear: { rarity: "rare", slot: "accessory" } },
    offer: [
      "\"There are lights out there at night. They look like windows. They aren't.\"",
      "\"We lost a man to one the second winter. Lovely fellow. No sense of direction. Put three of them out - after dark, they don't keep shop hours.\"",
    ],
    progress: ["\"Only at night, and never quite where you left them. If one looks like home, hit it.\""],
    ready: ["\"Three fewer. I'll sleep tonight.\" Pell thinks about it. \"I won't. But I'll have one less excuse.\""],
  },
  {
    id: "side_heartwood",
    title: "Heartwood",
    type: "side",
    giver: "smith",
    level: 7,
    minLevel: 5,
    after: ["side_hearth"],
    summary: "Bram wants heartwood for tool handles, and the only heartwood left has taken to walking about. He'd also like something oversized dealt with while you're out.",
    objectives: [
      { kind: "kill", species: "treant", count: 2 },
      { kind: "kill", rank: "elite", count: 1, text: "Any elite defeated" },
    ],
    rewards: { gold: 140, exp: questExp(7, 0.7), gear: { rarity: "rare", slot: "weapon" } },
    offer: [
      "\"Iron's easy. It's handles I can't get. Wants heartwood, and the only heartwood left round here has started walking about.\"",
      "\"Two Rotwood Treants. And an elite, any sort, while you're out. You'll know one when it has to look down at you.\"",
    ],
    progress: ["\"They're slow. Don't let that make you slow.\""],
    ready: ["Bram thumps the timber and listens to it. \"That'll hold,\" he says, which from Bram is a sonnet."],
  },
  {
    id: "side_locket",
    title: "Lost Property",
    type: "side",
    giver: "elder",
    level: 9,
    after: ["main_crypt"],
    summary: "Halloran took off his locket the night he walked up to the shrine, so that it wouldn't get in the way. Maren would like it found.",
    recap: "Inside was a photograph of a petrol station at night, on the bend where every road in this story goes wrong. You had stopped there for coffee.",
    objectives: [{ kind: "collect", item: "old_locket", count: 1, ever: true, text: "Halloran's locket found" }],
    rewards: { gold: 150, exp: questExp(8, 0.5), gear: { rarity: "rare", slot: "accessory" } },
    offer: [
      "\"He wore a locket. He took it off the night he went up to the shrine, so it wouldn't get in the way.\"",
      "\"It'll be near the arch, if the Wood hasn't had it. I'd like it in with the lost property. Where somebody might claim it.\"",
    ],
    progress: ["\"Near the arch. It's only a little thing. It always is.\""],
    ready: (state) => [
      hasItem(state, "old_locket")
        ? "You hold out the locket. Maren finds the catch without looking for it."
        : "\"You sold it?\" Maren puts the locket down on the table. \"Wren brought it round this morning. He charged me double.\" She finds the catch without looking.",
      "Inside is a photograph: a girl outside a petrol station at night, squinting, under the one light that works.",
      "You know that light. You stopped there for coffee, forty minutes before the road.",
      "\"Same bend,\" says Maren. \"It's always that same bend. The world's worn thin there, like the elbow of a coat.\"",
      "She closes it and puts it back in your hand. \"You have it. You're going that way. Or you're not.\"",
    ],
    onComplete: (state) => {
      if (!hasItem(state, "old_locket")) addItem(state, "old_locket", 1);
    },
  },
];

// Said by a quest giver whose job turns out to be done before it was asked for.
const QUEST_ALREADY_DONE = {
  fox_spirit: "\"...Which you've done. Already. I had a whole speech.\"",
  elder: "\"...Ah. You've already seen to it. Well, that saves us both a walk.\"",
  smith: "\"...You've done it already, haven't you. You've got the look.\"",
  alchemist: "\"...Oh, you've brought it with you. How organised. How unlike everyone else.\"",
  hunter: "\"...Hang on. That was you? Huh.\"",
  merchant: "\"...You might have let me finish. I was going to haggle.\"",
};

// What the notice board can ask for, where it lives, and the player levels it's
// offered at.
const BOUNTY_SPECIES = {
  slime: { plural: "Bog Slimes", zone: "glade", from: 1, to: 4, count: 5, notice: "They have got into the laundry again. The laundry has not been the same." },
  goblin: { plural: "Thornback Goblins", zone: "glade", from: 1, to: 6, count: 4, notice: "Taking things from doorsteps. Has now taken a doorstep." },
  wolf: { plural: "Shade Wolves", zone: "glade", from: 2, to: 7, count: 4, notice: "Seen near the path at dusk, looking at people the way people look at soup." },
  spider: { plural: "Webweavers", zone: "mire", from: 3, to: 8, count: 4, notice: "Bites are poisonous. Webs are across the good shortcut. Please and thank you." },
  wisp: { plural: "Will-o'-Wisps", zone: "mire", from: 5, to: 9, count: 3, notice: "After dark only. If a light calls you by name, it has read this notice too." },
  goblin_archer: { plural: "Thornback Archers", zone: "thornwild", from: 5, to: 10, count: 4, notice: "They can now do it from further away. Bring something to hide behind." },
  boar: { plural: "Bristleback Boars", zone: "thornwild", from: 5, to: 10, count: 4, notice: "Went through the fence. Then came back through a different bit of the fence." },
  treant: { plural: "Rotwood Treants", zone: "thornwild", from: 7, to: 12, count: 2, notice: "If the tree you are resting against sighs, move." },
  skeleton: { plural: "Hollow Soldiers", zone: "crypt", from: 7, to: 99, count: 5, notice: "Still standing guard in the crypt. Somebody ought to tell them they can go." },
  skeleton_mage: { plural: "Hollow Acolytes", zone: "crypt", from: 8, to: 99, count: 3, notice: "Chanting in the crypt, at all hours, not in tune." },
};

// Names for creatures and places the world module may describe differently.
const QUEST_NAMES = {
  slime: "Bog Slime", goblin: "Thornback Goblin", wolf: "Shade Wolf", boar: "Bristleback Boar", spider: "Webweaver",
  goblin_archer: "Thornback Archer", wisp: "Will-o'-Wisp", treant: "Rotwood Treant", skeleton: "Hollow Soldier", skeleton_mage: "Hollow Acolyte",
  king_slime: "King Slime", hollow_king: "the Hollow King", guardian: "the Guardian",
  glade: "Mossy Glade", mire: "Murkmire", thornwild: "the Thornwild", shrine_reach: "Shrine Reach", crypt: "the Hollow Crypt",
};
