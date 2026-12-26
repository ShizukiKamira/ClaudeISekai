// ---------------------------------------------------------------------------
// Pixel icons for equipment and the newer materials, food and potions. Each is
// a 12x12 letter map coloured per item, so one helmet drawing serves every
// helmet: metal from its tier, trim from its rarity.
// ---------------------------------------------------------------------------

// o outline   a/b/c main, light, dark   g/h trim, light   w/v wood, light
// m/n second material, light   s string   . empty
const PIXEL_ICONS = {
  sword: [
    ".........ooo", "........obbo", ".......obbao", "......obbao.", ".....obbao..", ".oo.obbao...",
    ".ogobbao....", "..oggao.....", "..owggo.....", ".owoogo.....", "owo..oo.....", ".o..........",
  ],
  dagger: [
    "............", ".........oo.", "........obo.", ".......obao.", "......obao..", "..oo.obao...",
    "..oggbao....", "...oggo.....", "...owggo....", "..owo.oo....", ".oro........", "..o.........",
  ],
  staff: [
    "......oooo..", ".....oghhgo.", ".....ghhggo.", "....wogggao.", "....owoooo..", ".....owwo...",
    "....ovwo....", "....owo.....", "...ovwo.....", "..ovwo......", "..owo.......", "..oo........",
  ],
  bow: [
    "...oooo.....", "...ovwwoo...", "...soowwo...", "...s..owwo..", "...s...owwo.", "...s...oggo.",
    "...s...oggo.", "...s...owwo.", "...s..owwo..", "...soowwo...", "...ovwwoo...", "...oooo.....",
  ],
  plate_helmet: [
    "............", "....oooo....", "..oobbaaoo..", ".obbbaaaaco.", ".obbaaaaaco.", ".oggggggggo.",
    ".obooooooco.", ".obaoooaaco.", ".obaaoaaaco.", ".oobaoaacoo.", "...oooooo...", "............",
  ],
  leather_helmet: [
    "............", "....oooo....", "...obbaao...", "..obbaaaao..", ".obbaaaaaco.", ".obaaaaaaco.",
    ".oggghggggo.", "ooaaaaaaacoo", "obbaaaaaaaco", ".oooooooooo.", "............", "............",
  ],
  cloth_helmet: [
    ".....oo.....", "....obao....", "...obbaao...", "..obbaaaco..", "..obaooaco..", ".obaooooaco.",
    ".obaooooaco.", ".obbooooaco.", ".oggaooaggo.", ".obagggaaco.", "..oooooooo..", "............",
  ],
  plate_armor: [
    ".ooo....ooo.", "obbao..oaaco", "obbaaooaaaco", "oggabbaaaggo", ".oobbaaacoo.", "..obbaaaco..",
    "..obaaaaco..", "..oggggggo..", "..obaaaaco..", "..obaooaco..", "...oo..oo...", "............",
  ],
  leather_armor: [
    ".ooo....ooo.", "obbaoooobaco", "obaaaggaaaco", "oaooaggaooco", ".o.obggao.o.", "...obggao...",
    "..obaggaco..", "..ommmmmmo..", "..obaggaco..", "..obaooaco..", "...oo..oo...", "............",
  ],
  cloth_armor: [
    "...oo..oo...", "..obaggaco..", ".obbaggaaco.", "obbaaggaaaco", "obaoaggaoaco", ".oooaggaooo.",
    "..obaggaco..", "..obaggaco..", ".obbaggaaco.", ".obaaggaaco.", ".oggggggggo.", "..oooooooo..",
  ],
  plate_boots: [
    "............", ".oooo..oooo.", ".obao..obao.", ".oggo..oggo.", ".obao..obao.", ".obao..obao.",
    ".oggoo.oggoo", "obbaaoobbaao", "obaaacobaaac", "oooooooooooo", "............", "............",
  ],
  leather_boots: [
    "............", ".oooo..oooo.", ".oggo..oggo.", ".obao..obao.", ".obao..obao.", ".obao..obao.",
    ".obaoo.obaoo", ".obbaaoobbaa", ".obaaacobaaa", ".ommmmmommmm", "............", "............",
  ],
  cloth_boots: [
    "............", "............", "..ooo...ooo.", ".oggo..oggo.", ".obao..obao.", ".obaoo.obaoo",
    ".obbaaoobbaa", ".obaaaaobaaa", ".occccoocccc", "..oooo..oooo", "............", "............",
  ],
  ring: [
    "....oooo....", "...oghhgo...", "...oghggo...", "....oggo....", "...obaaco...", "..obooooco..",
    ".oao....oco.", ".oao....oco.", ".oao....oco.", "..oaoooaco..", "...oaacco...", "....oooo....",
  ],
  accessory: [
    ".o........o.", ".ao......oa.", "..ao....oa..", "...ao..oa...", "....aooa....", "....obao....",
    "...obggao...", "..obghhgao..", "..obggggco..", "...oaggco...", "....oaao....", ".....oo.....",
  ],
  carcass: [
    "............", "............", ".oo.........", "obbo........", "obaoooooo...", ".oaabbbbaoo.",
    ".oaaabbbaaco", "..oaaaaaaaco", "..occcccccco", "..oco.oco.oo", "..oo..oo....", "............",
  ],
  vial: [
    "....owwo....", "....owwo....", "....oggo....", "....ohmo....", "...obbaao...", "..obhbaaao..",
    "..obbbaaao..", "..obbaaaco..", "...obaaco...", "....oggo....", "...oggggo...", "....oooo....",
  ],
  fangs: [
    ".o........o.", ".mo......om.", "..mo....om..", "..omo..omo..", "...ommmmo...", "..oooooooo..",
    "..obo.o.obo.", "..obaobaobo.", "...oaobaobo.", "....oobao...", "......oao...", ".......o....",
  ],
  dust: [
    "............", ".....h......", "....hbh.....", ".....h...h..", "..h.....hbh.", "......a..h..",
    "....obao....", "...obbaao...", "..obbaaaco..", ".obbaaaaaco.", ".oaaaaccaco.", "..oooooooo..",
  ],
  hide: [
    "............", ".oo......oo.", "obao.oo.obao", "obbaobaobaao", ".obbbaaaaco.", "..obaaaaco..",
    "..obaccaco..", ".obaaaaaaco.", "obaaoaaoaaco", "oaao.oao.oco", ".oo...o...o.", "............",
  ],
  silk: [
    "............", "...oooooo...", "..obbabbao..", ".obaababaco.", ".obabaababo.", ".oababaabao.",
    ".obaababaco.", ".oababaabco.", "..obaabaco..", "...ooooooa..", "..........a.", ".........a..",
  ],
  bone: [
    "............", ".......oo...", "......obbo..", "......obbboo", ".....obaobbo", "....obao.oo.",
    "...obao.....", ".oobao......", "obbaao......", ".obbao......", "..oao.......", "...o........",
  ],
  heart: [
    ".....oo.....", "....ovo..o..", "..oowwooow..", ".owwggwwwo..", "owvghhgwwwo.", "owwghhgwwwo.",
    "owwwggwwwwo.", ".owwwggwwo..", ".owwwwwwwo..", "..owwwwwo...", "...owwo.o...", "....oo......",
  ],
  horn: [
    "............", ".........oo.", "........obo.", ".......obbo.", "......obbao.", ".....obbaao.",
    "...oobbaaco.", ".oobbbaaco..", "obwwbaaco...", "owwwwaco....", ".owwwoo.....", "..ooo.......",
  ],
  sac: [
    "............", "....oo.oo...", "....owowo...", ".....owo....", "....oawao...", "...oabbaao..",
    "..oabhbaaco.", "..oabbagaco.", "..oaagaaaco.", "...oaaaaco..", "....oooog...", "........g...",
  ],
  bark: [
    "............", "...ooooo....", "..obwaaco...", "..obawacoo..", "..owaawabgo.", "..obawaaoo..",
    "..obaawaco..", ".ogbwaaaco..", "..oobawaco..", "...obaawco..", "....ooooo...", "............",
  ],
  whetstone: [
    "............", "............", ".......h....", "..oooooo.h..", ".obbbbbao...", "obbbbbbaaco.",
    "oaaaaaaacco.", "oaaaaaaacco.", ".occcccccco.", "..oooooooo..", "............", "............",
  ],
  drumstick: [
    "............", ".....oooo...", "...oobbaao..", "..obbbaaaco.", "..obbaaaaco.", "..obaaaaaco.",
    "..oaaaaaco..", "...occccoo..", "..oobooo....", ".obbbo......", ".oobbo......", "...oo.......",
  ],
  steak: [
    "............", "...ooooo....", "..obbaaaoo..", ".obaaaaaaao.", ".oaaahhaaaao", ".oaahoohaaao",
    ".oaaahhaaaco", "..oaaaaaaco.", "..ocaaaacco.", "...ooccco...", ".....ooo....", "............",
  ],
  skewer: [
    "..........w.", ".........w..", "....oooow...", "...obbaao...", "..obobaaao..", ".obbbaaaaco.",
    ".obbaaaaaco.", ".oaaaaaaco..", "..owaaaco.o.", "..w.oooo.oo.", ".w.......ooo", "............",
  ],
  bowl: [
    "............", "...h...h....", "....h...h...", "...h...h....", ".oooooooooo.", "obagbabgabbo",
    "oooooooooooo", ".ovwwwwwwwo.", ".ovwwwwwwwo.", "..owwwwwwo..", "...oooooo...", "............",
  ],
  feast: [
    "............", "....oooo....", "...obbaao.g.", "..obbaaaagg.", "..obaaaaog..", ".ommoaaoomo.",
    "ommnmoommmmo", "obbbbbbbbbbo", ".occcccccco.", "..oooooooo..", "............", "............",
  ],
  cup: [
    "............", "...h..h.....", "....h..h....", "...h..h.....", ".oooooooo...", ".oggggggooo.",
    ".obaaaaao.o.", ".obaaaaao.o.", ".obaaaaaoo..", ".obaaaaco...", "..oooooo....", "............",
  ],
  anvil: [
    "............", "......h..h..", ".....h.hh...", ".oooooooooo.", "obbbbbbbbbco", ".obaaaaaaco.",
    "..ooaaaaoo..", "....oaao....", "....oaao....", "...obaaco...", "..obaaaaco..", "..oooooooo..",
  ],
};

const ICON_TIERS = ["#c98a4a", "#b9c2cc", "#8fb4d8", "#9a86d0"]; // bronze, iron, blued steel, voidsteel
const ICON_CLOTH = ["#8a7a9a", "#5f7fae", "#7a5aa8", "#4a4a78"];
const ICON_LEATHER = ["#a8764a", "#8a5a38", "#6f5a44", "#4f4a52"];

function gearIconColors(itemId) {
  const data = ITEMS[itemId];
  const tier = Math.min(3, Math.floor(((data.ilvl || 1) - 1) / 4));
  const rarity = rarityOf(itemId);
  const trim = rarity.rank === 0 ? "#8a7a5a" : rarity.color;
  let main = ICON_TIERS[tier];
  if (data.style === "cloth") main = ICON_CLOTH[tier];
  if (data.style === "leather") main = ICON_LEATHER[tier];
  if (data.slot === "ring" || data.slot === "accessory") main = tier === 0 ? "#c98a4a" : "#e0bf6a";
  if (data.weaponKind === "staff" || data.weaponKind === "bow") {
    return { main, trim: data.gem || (data.weaponKind === "staff" && rarity.rank === 0 ? "#7aa9c9" : trim), wood: data.tint || ["#8a5a30", "#7a4a34", "#5c4438", "#4a3a58"][tier] };
  }
  return { main: data.tint || main, trim: data.gem || trim };
}

const pixelIconCache = new Map();

// Baked once per colouring and size: a full bag is a few thousand cells.
function pixelIconSprite(shape, cell, { main = "#b9c2cc", trim = "#c7a75f", wood = "#8a5a30", second = "#5a3a24" }) {
  const key = [shape, cell, main, trim, wood, second].join();
  if (pixelIconCache.has(key)) return pixelIconCache.get(key);
  const colors = {
    o: "#17121f", a: main, b: shadeColor(main, 46), c: shadeColor(main, -40), g: trim, h: shadeColor(trim, 60),
    w: wood, v: shadeColor(wood, 36), m: second, n: shadeColor(second, 50), r: shadeColor(wood, -20), s: "#d8d2c0",
  };
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 12 * cell;
  const g = sprite.getContext("2d");
  PIXEL_ICONS[shape].forEach((row, y) => {
    for (let x = 0; x < 12; x++) {
      if (!colors[row[x]]) continue;
      g.fillStyle = colors[row[x]];
      g.fillRect(x * cell, y * cell, cell, cell);
    }
  });
  pixelIconCache.set(key, sprite);
  return sprite;
}

function drawIconMap(ctx, shape, cx, cy, s, colors = {}) {
  const cell = Math.max(1, Math.round(s / 11));
  const sprite = pixelIconSprite(shape, cell, colors);
  ctx.drawImage(sprite, Math.round(cx - sprite.width / 2), Math.round(cy - sprite.height / 2));
}

function gearIconShape(data) {
  if (data.weaponKind) return data.weaponKind;
  return data.style ? `${data.style}_${data.slot}` : data.slot;
}

function drawGearIcon(ctx, itemId, cx, cy, s) {
  drawIconMap(ctx, gearIconShape(ITEMS[itemId]), cx, cy, s, gearIconColors(itemId));
}

function pixelIcon(shape, colors) {
  return (ctx, cx, cy, s) => drawIconMap(ctx, shape, cx, cy, s, colors);
}

function flaskIcon(color, band) {
  return (ctx, cx, cy, s) => {
    drawFlaskIcon(ctx, cx, cy, s, color);
    if (!band) return;
    ctx.fillStyle = band;
    ctx.fillRect(Math.round(cx - s * 0.13), Math.round(cy - s * 0.24), Math.round(s * 0.26), Math.max(2, Math.round(s * 0.07)));
  };
}

// The best brews shine by themselves.
function holyFlaskIcon(color) {
  const flask = flaskIcon(color, "#fff6dc");
  return (ctx, cx, cy, s) => {
    ctx.save();
    ctx.globalAlpha *= 0.3;
    ctx.fillStyle = "#fff2b0";
    ctx.beginPath();
    ctx.arc(cx, cy + s * 0.1, s * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    flask(ctx, cx, cy, s);
    ctx.fillStyle = "#fffbe8";
    for (const [dx, dy] of [[-0.42, -0.3], [0.4, -0.12], [0.3, 0.42]]) {
      const px = Math.max(1, Math.round(s * 0.05));
      ctx.fillRect(Math.round(cx + dx * s) - px, Math.round(cy + dy * s), px * 3, px);
      ctx.fillRect(Math.round(cx + dx * s), Math.round(cy + dy * s) - px, px, px * 3);
    }
  };
}

function draughtIcon(color, trim) {
  return pixelIcon("vial", { main: color, trim, second: color });
}

Object.assign(ITEM_ICONS, {
  potion: flaskIcon("#a8524f"),
  hi_potion: flaskIcon("#d8483f", "#b9c2cc"),
  high_potion: flaskIcon("#f03a4a", "#5fd08a"),
  holy_potion: holyFlaskIcon("#ff7a6a"),
  ether: flaskIcon("#4a6f8e"),
  mid_ether: flaskIcon("#3f7fd0", "#b9c2cc"),
  high_ether: flaskIcon("#4f8ef8", "#5fd08a"),
  holy_ether: holyFlaskIcon("#8ab8ff"),
  might_draught: draughtIcon("#d8483f", "#e8c97a"),
  ironhide_draught: draughtIcon("#7f8c9c", "#d8dee6"),
  swift_draught: draughtIcon("#4fc0a0", "#d0fff0"),
  hawkeye_draught: draughtIcon("#e0b03a", "#fff2b0"),
  sage_draught: draughtIcon("#6a7cf0", "#d0d8ff"),
  troll_draught: draughtIcon("#6aa84a", "#c8f0a0"),
  fortune_draught: draughtIcon("#f0c84a", "#7a5a1c"),
  game_meat: pixelIcon("steak", { main: "#9a3f48", trim: "#e8c8b8" }),
  roast_game: pixelIcon("steak", { main: "#7a4426", trim: "#e0b890" }),
  rusted_scrap: pixelIcon("whetstone", { main: "#9a5a34", trim: "#5a4a40" }),
  traveler_charm: drawCharmIcon,
  fang_necklace: pixelIcon("fangs", { main: "#e8e2d0", second: "#6a4a2c" }),
  waking_locket: (ctx, cx, cy, s) => {
    ctx.save();
    ctx.globalAlpha *= 0.35;
    ctx.fillStyle = "#f6d97a";
    ctx.beginPath();
    ctx.arc(cx, cy + s * 0.12, s * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawLocketIcon(ctx, cx, cy, s);
  },
  arcane_dust: pixelIcon("dust", { main: "#8e6fce", trim: "#d8c4ff" }),
  wisp_dust: pixelIcon("dust", { main: "#8ee0d8", trim: "#e0fffa" }),
  boar_hide: pixelIcon("hide", { main: "#a8764a" }),
  spider_silk: pixelIcon("silk", { main: "#d0d0dc" }),
  bone_shard: pixelIcon("bone", { main: "#d8d0b8" }),
  bear_pelt: pixelIcon("hide", { main: "#6e4a30" }),
  panther_pelt: pixelIcon("hide", { main: "#3c4468" }),
  gore_horn: pixelIcon("horn", { main: "#d8c8a8", wood: "#6a4636" }),
  venom_sac: pixelIcon("sac", { main: "#8a4a6e", trim: "#a8e05a", wood: "#b8889c" }),
  elder_bark: pixelIcon("bark", { main: "#7a5c40", trim: "#8fd05a", wood: "#4a3628" }),
  rotwood_heart: pixelIcon("heart", { wood: "#6f5a34", trim: "#8fd05a" }),
  whetstone: pixelIcon("whetstone", { main: "#8a949e", trim: "#f6e8a0" }),
  forged_weapon: pixelIcon("anvil", { main: "#7a8490", trim: "#ffb45a" }),
  forged_armor: pixelIcon("anvil", { main: "#7a8490", trim: "#5aa9f7" }),
  forged_trinket: pixelIcon("anvil", { main: "#7a8490", trim: "#f6d97a" }),
  venison: pixelIcon("steak", { main: "#b0404a", trim: "#f0d8c8" }),
  roast_venison: pixelIcon("steak", { main: "#8a4a2c", trim: "#f0d8c8" }),
  roast_rabbit: pixelIcon("drumstick", { main: "#c07a3c" }),
  grilled_fish: pixelIcon("skewer", { main: "#c08a5a" }),
  fish_stew: pixelIcon("bowl", { main: "#d08a4a", trim: "#7fbf5a" }),
  hunters_feast: pixelIcon("feast", { main: "#c07a3c", trim: "#7fbf5a", second: "#b03a4a" }),
  berry_tea: pixelIcon("cup", { main: "#d8d0c0", trim: "#b03a5a" }),
  grand_potion: flaskIcon("#ff2f55", "#f6d97a"),
  grand_ether: flaskIcon("#5a7cff", "#f6d97a"),
  antidote: flaskIcon("#7fc04a"),
});
