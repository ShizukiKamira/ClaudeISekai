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
| C | Crouch: slower, but harder to spot |
| Enter / Space | Talk, open, gather, loot, confirm |
| Right-click | Water, item and placed-object options |
| I / Tab | Menu (Q next tab, S save) |
| J, K, N | Quest log, skills, talents |
| M | Map |
| Esc | Pause; back out of anything open |

## The story

You wake in the Whispering Wood. Kiri, a fox spirit, explains what happened
and points you toward the Ancient Shrine to the north-east, where the Guardian
of the Between waits. What the townsfolk remember, and a crypt full of the
restless dead, lie between you and an answer.

## Features

- Real-time combat with wind-ups to dodge, critical hits, status effects and a
  dash that slips through blows
- Three classes (Mage, Swordsman, Ranger), each with six active skills, two
  passives and three talent branches
- Four overworld zones and the Hollow Crypt, with ten monster species, elites
  and three bosses
- An eight-part main story, ten side quests and daily bounties
- Six equipment slots, five rarities, nine named legendaries, upgrades and
  salvage; a Loot rarity setting makes good drops more likely and shows the odds
- Hunger and thirst that weaken you when they run low, and rain and storms to
  drink from or catch in flasks, buckets and barrels
- Farming: till grass with a hoe, plant seeds from bushes and earth monsters,
  keep the soil wet, and cook what grows
- Furniture and fences to build and place, indoors or out
- Crafting, cooking, fishing, gathering and a day/night cycle
- Shadows that follow the sun, moon and lamps, water that mirrors the sky,
  sunsets, mist, bloom and a colour mood for each zone; a Visual effects setting
  turns the costly ones off
- Fog-of-war map, quest tracker, event log and synthesised sound and music
- A manual save, an autosave and the autosave of the run before it, all in `localStorage`

## Project structure

Every file in `js/` is a plain script sharing one global scope, loaded in the
order listed in `index.html`.

| Area | Files |
|---|---|
| Core | `core.js` (clock, events, registries), `main.js` (loop, modes), `input.js`, `save.js` |
| Data | `data.js`, `items.js`, `classes.js`, `story.js`, `questdata.js` |
| World | `world.js`, `locations.js`, `zones.js`, `terrain.js`, `dungeon.js`, `wildlife.js`, `survival.js`, `weather.js`, `farming.js` |
| Combat | `player.js`, `combat.js`, `status.js`, `monsters.js`, `bosses.js`, `telegraph.js`, `skills.js`, `classskills.js`, `talents.js` |
| Items | `gear.js`, `consumables.js`, `inventory.js`, `shop.js`, `crafting.js`, `furnace.js`, `chest.js`, `loot.js`, `gathering.js`, `fishing.js` |
| Quests | `quests.js`, `questui.js`, `dialogue.js` |
| Screens | `ui.js`, `hud.js`, `minimap.js`, `screens.js`, `settings.js`, `profile.js`, `itemui.js` |
| Art and sound | `pixelart.js`, `tiles.js`, `sprites.js`, `monstersprites.js`, `lighting.js`, `atmosphere.js`, `fx.js`, `skillfx.js`, `skillicons.js`, `gearicons.js`, `audio.js` |
