# The Whispering Wood

A browser-based isekai action RPG. You play as someone pulled from their own
world into a forest between worlds, with no idea how to get home.

Built with plain HTML5 Canvas and vanilla JavaScript: no build step, no
dependencies.

## How to play

Open `index.html` in a browser, or serve the folder with any static file
server, e.g.:

```
python3 -m http.server 8000
```

then visit `http://localhost:8000`.

| Key | What it does |
|---|---|
| WASD / Arrows | Move, in any of 8 directions |
| F / Click | Attack toward the mouse; cast a line at water |
| 1 - 9 | Use the skill or item in that hotbar slot |
| Q | Dash (3 charges) |
| C | Crafting |
| V | Crouch: slower, but harder to spot |
| Enter / Space | Talk, open, gather, loot, confirm; Space takes everything from an open loot window |
| Right-click | Water, item and placed-object options; on the map, Auto navigate |
| I / Tab | Menu (Q next tab, S save) |
| J, K | Quest log, skills and talents |
| M | Map of the zone you are in |
| Esc | Pause; back out of anything open |

### Finding your way

- Click a quest in the list under "Quests (J)" and a trail shows the way: to the
  person, the place, or wherever the monsters it wants are. Click it again and
  the game offers to walk you there by itself. Any movement key takes over.
- Press M for the painted map of the zone you are in. Right-click a name on it
  and choose Auto navigate: the map closes and you walk there, through other
  zones if need be.
- A quest that needs a tool you lack says how to make it first, and clicking it
  leads to what the tool is made of.

### Testing tools

Settings, in the menu or the pause screen, has a Dev mode switch. It adds a Dev
tab (the backquote key) that gives any item or a made-to-order piece of gear, sets HP,
MP, hunger and thirst, hands out levels, points and gold, and changes the time,
weather, place, monsters and quests.

## The world

Each zone is a map of its own, joined by gates. Going through one fades across
with the name of the zone you are entering.

| Zone | Level | What is there |
|---|---|---|
| Kelowna | - | The first town, behind a wall no monster crosses. The Guild Hall and its notice board, and a Merchant District where the shopkeepers have their stalls. The Adventurer's Inn rents rooms by the night |
| North Kelowna | 1-2 | Fields and farms outside the gate: slimes, rabbits and deer, a few wolves after dark |
| Outer Forest (Kelowna) | 1-4 | Where you wake. Slimes, goblins, boars and wolves |
| Kelowna's Dense Forest | 4-8 | The townsfolk call it Kelish's Forest, and would rather not say why. Murkmire, and King Slime, are in its west |
| Chaos Forest | 8-13 | A jungle of bears, horned beasts, giant spiders and worse, with the Hollow Crypt and the Ancient Shrine somewhere inside |
| The Hollow Crypt | 7-10 | The restless dead, and their king |

Monsters go where they please inside their zone. Outrun one for long enough and
it loses interest, but it stays where the chase left it.

## The story

You wake in the Outer Forest. Kiri, a fox spirit, explains what happened and
points you toward the Ancient Shrine, as far north as there is, where the
Guardian of the Between waits. What the people of Kelowna remember, a tree they
only talk about indoors, and a crypt full of the restless dead lie between you
and an answer.

## Features

- Real-time combat with wind-ups to dodge, critical hits, status effects and a
  dash that slips through blows
- Three classes (Mage, Swordsman, Ranger), each with six active skills, two
  passives and three talent branches, all on one tree to pan and zoom
- A town, a stretch of farmland, three forests and the Hollow Crypt, with more
  than a dozen monster species, elites and four bosses
- A nine-part main story, thirteen side quests and daily bounties
- Six equipment slots, five rarities, nine named legendaries, upgrades and
  salvage; a Loot rarity setting makes good drops more likely and shows the odds
- A room at the Adventurer's Inn, with a bed and storage, for as long as the rent
  is paid; two days late and your things are held for a fee
- Drops that suit what dropped them: hides, fangs and the odd piece a goblin was
  wearing
- Game to butcher, by a hunter for a fee or by your own hand, which gets better
  with use
- Potions in five qualities, and draughts that strengthen you for a while
- Items can be locked against selling, salvaging and discarding
- Hunger and thirst that weaken you when they run low, and rain and storms to
  drink from or catch in flasks, buckets and barrels
- Farming: till grass with a hoe, plant seeds from bushes and earth monsters,
  keep the soil wet, and cook what grows
- Furniture and fences to build and place, indoors or out
- Crafting, cooking, fishing, gathering and a day/night cycle
- Shadows that follow the sun, moon and lamps, water that mirrors the sky,
  sunsets, mist, bloom and a colour mood for each zone; a Visual effects setting
  turns the costly ones off
- A painted map for every zone, quest trails, automatic walking, event log and synthesised sound and music
- A manual save, an autosave and the autosave of the run before it, all in `localStorage`

## Project structure

Every file in `js/` is a plain script sharing one global scope, loaded in the
order listed in `index.html`.

| Area | Files |
|---|---|
| Core | `core.js` (clock, events, registries), `main.js` (loop, modes), `input.js`, `save.js` |
| Data | `data.js`, `items.js`, `classes.js`, `story.js`, `questdata.js` |
| World | `zones.js` (zone rules and map tools), `worldmaps.js` (the zones themselves), `locations.js`, `transition.js`, `world.js`, `terrain.js`, `dungeon.js`, `wildlife.js`, `survival.js`, `weather.js`, `farming.js` |
| Combat | `player.js`, `combat.js`, `status.js`, `monsters.js`, `beasts.js`, `bosses.js`, `kelish.js`, `telegraph.js`, `skills.js`, `classskills.js`, `talents.js` |
| Items | `gear.js`, `consumables.js`, `inventory.js`, `shop.js`, `crafting.js`, `furnace.js`, `chest.js`, `loot.js`, `gathering.js`, `fishing.js`, `butcher.js`, `inn.js`, `pickups.js` (what you just got) |
| Quests | `quests.js`, `questui.js`, `autopath.js`, `dialogue.js`, `making.js` (how to make what a quest needs) |
| Screens | `ui.js`, `hud.js`, `minimap.js`, `parchment.js` (the painted maps), `screens.js`, `settings.js`, `profile.js` (the Status tab), `skilltree.js`, `itemui.js`, `devtools.js` |
| Art and sound | `pixelart.js`, `tiles.js`, `scenery.js`, `sprites.js`, `monstersprites.js`, `lighting.js`, `atmosphere.js`, `fx.js`, `skillfx.js`, `skillicons.js`, `gearicons.js`, `audio.js` |
