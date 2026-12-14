// Ashfall Banner — static game data: terrain, classes, heroes, missions.
// Everything the rules need lives here; engine files never hard-code stats.
"use strict";

var TILE = 64, COLS = 12, ROWS = 9;

// Terrain: move cost to enter, defense (flat damage soaked), avoid (hit% removed).
var TERRAIN = {
  ".": { name: "Plains",  cost: 1, def: 0, avoid: 0,  pass: true  },
  "f": { name: "Forest",  cost: 2, def: 1, avoid: 15, pass: true  },
  "h": { name: "Hill",    cost: 2, def: 1, avoid: 10, pass: true, high: true },
  "~": { name: "River",   cost: 3, def: 0, avoid: -10, pass: true },
  "=": { name: "Bridge",  cost: 1, def: 0, avoid: 0,  pass: true  },
  "F": { name: "Fort",    cost: 1, def: 2, avoid: 15, pass: true, heal: 4 },
  "r": { name: "Ruins",   cost: 1, def: 1, avoid: 10, pass: true  },
  "#": { name: "Cliff",   cost: 99, def: 0, avoid: 0, pass: false },
  "S": { name: "Seize",   cost: 1, def: 1, avoid: 10, pass: true  }
};

// Classes: silhouette glyph, weapon reach, two skills and an ultimate.
// skill kinds: strike (bonus dmg), area (splash), heal, buff, drain, pierce.
var CLASSES = {
  knight: { label: "Knight", glyph: "♞", color: "#8fb7d9", move: 4, range: [1, 1],
    hp: 46, atk: 11, def: 6, spd: 6, hit: 90, crit: 8,
    note: "Anvil of the banner. Holds ground, taunts lines, breaks lines.",
    skills: [
      { id: "shieldbash", name: "Shield Bash", icon: "🛡", kind: "strike", mult: 0.8, stun: 45, cd: 2,
        desc: "0.8× damage, 45% to stun the foe for a turn." },
      { id: "bannerwall", name: "Banner Wall", icon: "⚑", kind: "buff", cd: 3,
        desc: "+3 DEF to adjacent allies until your next turn." } ],
    ult: { id: "oathbreaker", name: "Oathbreaker Charge", icon: "★", kind: "strike", mult: 1.9,
      desc: "1.9× damage and shove the foe one tile." } },
  archer: { label: "Archer", glyph: "➶", color: "#a8d97a", move: 5, range: [2, 3],
    hp: 32, atk: 10, def: 3, spd: 9, hit: 92, crit: 14,
    note: "Counts arrows the way misers count coins. Never wastes either.",
    skills: [
      { id: "aimed", name: "Aimed Shot", icon: "◎", kind: "strike", mult: 1.35, hitBonus: 25, range: [2, 5], cd: 2,
        desc: "1.35× damage, +25 hit, range 5." },
      { id: "embervolley", name: "Ember Volley", icon: "☄", kind: "area", mult: 0.8, range: [2, 4], cd: 3,
        desc: "Rain fire arrows: 0.8× in an area, sets burning." } ],
    ult: { id: "arrowstorm", name: "Arrow Storm", icon: "★", kind: "area", mult: 1.25, range: [2, 4],
      desc: "1.25× damage to a whole 3×3 patch of sky." } },
  mage: { label: "Ember Mage", glyph: "✦", color: "#e08fd0", move: 4, range: [1, 2],
    hp: 28, atk: 13, def: 2, spd: 7, hit: 88, crit: 12,
    note: "Carries the last coal of the old hearth. It whispers tactics.",
    skills: [
      { id: "cinderlance", name: "Cinder Lance", icon: "♨", kind: "pierce", mult: 1.15, cd: 2,
        desc: "1.15× damage that ignores terrain defense." },
      { id: "ashveil", name: "Ash Veil", icon: "☁", kind: "buff", cd: 3,
        desc: "+25 avoid to adjacent allies until your next turn." } ],
    ult: { id: "pyre", name: "Walking Pyre", icon: "★", kind: "area", mult: 1.4, range: [1, 3],
      desc: "1.4× fire damage in an area, leaves burning ground." } },
  cleric: { label: "Cleric", glyph: "✚", color: "#f2e3a1", move: 4, range: [1, 2],
    hp: 34, atk: 8, def: 4, spd: 7, hit: 90, crit: 5,
    note: "Prays with one eye open. The other eye is for triage.",
    skills: [
      { id: "mend", name: "Mend", icon: "✚", kind: "heal", amount: 16, range: [0, 2], cd: 0,
        desc: "Restore 16 HP to an ally (or yourself)." },
      { id: "sanctuary", name: "Sanctuary", icon: "☀", kind: "heal", amount: 9, area: true, range: [0, 0], cd: 3,
        desc: "Restore 9 HP to every adjacent ally." } ],
    ult: { id: "dawn", name: "Second Dawn", icon: "★", kind: "heal", amount: 26, area: true, range: [0, 0],
      desc: "Restore 26 HP to adjacent allies and cleanse burns." } },
  rogue: { label: "Rogue", glyph: "†", color: "#9ad6c8", move: 6, range: [1, 1],
    hp: 33, atk: 10, def: 3, spd: 11, hit: 94, crit: 22,
    note: "Was never here. The knife, however, has an alibi problem.",
    skills: [
      { id: "backstab", name: "Backstab", icon: "🗡", kind: "strike", mult: 1.2, flankBonus: 0.6, cd: 2,
        desc: "1.2× damage; +60% more when flanking." },
      { id: "smoke", name: "Smoke Step", icon: "≋", kind: "buff", cd: 3,
        desc: "+35 avoid to yourself until your next turn." } ],
    ult: { id: "thousandcuts", name: "Thousand Cuts", icon: "★", kind: "strike", mult: 1.7, hits: 2,
      desc: "Strike twice at 0.85× each." } },
  lancer: { label: "Lancer", glyph: "♜", color: "#d9a05b", move: 6, range: [1, 1],
    hp: 40, atk: 12, def: 5, spd: 8, hit: 89, crit: 10,
    note: "Momentum is a kind of armour. She wears it well.",
    skills: [
      { id: "gallop", name: "Gallop Strike", icon: "»", kind: "strike", mult: 1.1, chargeBonus: 0.12, cd: 2,
        desc: "1.1× damage, +12% per tile moved this turn." },
      { id: "sweep", name: "Lance Sweep", icon: "⌒", kind: "area", mult: 0.75, range: [1, 1], cd: 3,
        desc: "0.75× damage to every adjacent foe." } ],
    ult: { id: "comet", name: "Comet Fall", icon: "★", kind: "strike", mult: 2.0,
      desc: "2.0× damage. The ground remembers." } }
};

// Enemy archetypes reuse class stats with their own names and tints.
var FOES = {
  raider:   { label: "Raider",   glyph: "⚔", color: "#c96f5a", move: 5, range: [1, 1], hp: 30, atk: 9,  def: 3, spd: 7,  hit: 86, crit: 8 },
  crossbow: { label: "Crossbow", glyph: "⌖", color: "#b08a5a", move: 4, range: [2, 3], hp: 26, atk: 10, def: 2, spd: 6,  hit: 88, crit: 10 },
  brute:    { label: "Brute",    glyph: "♟", color: "#a85a6b", move: 4, range: [1, 1], hp: 48, atk: 13, def: 5, spd: 4,  hit: 82, crit: 6 },
  hexer:    { label: "Hexer",    glyph: "☽", color: "#8a6bb0", move: 4, range: [1, 2], hp: 27, atk: 12, def: 2, spd: 7,  hit: 87, crit: 10 },
  wolf:     { label: "Ash Wolf", glyph: "🐺", color: "#7a7f8a", move: 7, range: [1, 1], hp: 24, atk: 9,  def: 2, spd: 12, hit: 90, crit: 15 },
  warden:   { label: "Warden",   glyph: "♜", color: "#6b7a8a", move: 4, range: [1, 1], hp: 44, atk: 11, def: 7, spd: 5,  hit: 87, crit: 8 }
};

var HEROES = [
  { name: "Bram", cls: "knight" },
  { name: "Sella", cls: "archer" },
  { name: "Ivo", cls: "mage" },
  { name: "Mira", cls: "cleric" },
  { name: "Wren", cls: "rogue" },
  { name: "Corin", cls: "lancer" }
];

// Three missions: rout at the ford, seize the gatehouse, break the boss.
// Map legend: . plains  f forest  h hill  ~ river  = bridge  F fort
//             r ruins   # cliff   S seize tile
var MISSIONS = [
  {
    id: "ford", title: "I. The Ford of Cinders",
    objective: "Rout the raiders holding the far bank",
    kind: "rout", weather: "Clear skies · Dawn",
    intro: "Raiders hold the far bank of the Ember Ford. Cross the bridge, use the forest for cover, and rout them all.",
    map: [
      "....f~~f....",
      "..f...~~..f.",
      "....h.~~.h..",
      ".f....==..f.",
      "....r.==.r..",
      "..f...~~....",
      "....h.~~.F..",
      ".f....~~..f.",
      "....f.~~...."
    ],
    heroes: [[1, 4], [1, 2], [2, 6], [0, 4], [1, 7], [2, 3]],
    foes: [
      ["raider", "Goblin Ash", 8, 3], ["raider", "Goblin Rook", 8, 5],
      ["crossbow", "Crossbow Nix", 9, 4], ["hexer", "Hexer Vess", 10, 2],
      ["wolf", "Ash Wolf", 7, 6], ["brute", "Brute Ogda", 9, 6],
      ["raider", "Raider Pell", 10, 5]
    ]
  },
  {
    id: "gate", title: "II. The Gatehouse of Bells",
    objective: "Seize the gatehouse (gold tile) across the river",
    kind: "seize", weather: "Rain · Dusk",
    intro: "The bell-gate is the only road north. Put a hero on the gold seize tile and hold the crossing against the wardens.",
    map: [
      "..f..~~..fS.",
      "....f~~.FF..",
      ".h...~~..r..",
      ".....==..f..",
      "..r..==.....",
      "....f~~..h..",
      ".f...~~.....",
      "....h~~..f..",
      "..f..~~....."
    ],
    heroes: [[1, 4], [1, 2], [2, 6], [0, 5], [2, 3], [1, 7]],
    foes: [
      ["warden", "Warden Hale", 10, 0], ["warden", "Warden Moss", 8, 3],
      ["crossbow", "Crossbow Ila", 10, 3], ["hexer", "Hexer Rue", 9, 5],
      ["wolf", "Ash Wolf", 7, 4], ["raider", "Raider Tam", 8, 6],
      ["brute", "Brute Sorn", 10, 6], ["crossbow", "Crossbow Fen", 11, 1]
    ]
  },
  {
    id: "pyre", title: "III. The Walking Pyre",
    objective: "Defeat Cindermaw, the Walking Pyre",
    kind: "boss", weather: "Ashfall · Night",
    intro: "Cindermaw burns whatever it touches and shrugs off the first blow each round. Surround it, flank it, end it.",
    map: [
      "..f..r..f...",
      ".h...##...h.",
      "....f##f....",
      "..r..FF..r..",
      ".....FF.....",
      "..f..rr..f..",
      "....h..h....",
      ".f...rr...f.",
      "....f..f...."
    ],
    heroes: [[2, 7], [1, 5], [3, 8], [2, 8], [4, 7], [1, 7]],
    foes: [
      ["boss", "Cindermaw", 6, 3],
      ["hexer", "Hexer Vess", 4, 2], ["hexer", "Hexer Rue", 8, 2],
      ["wolf", "Ash Wolf", 3, 4], ["wolf", "Ash Wolf", 9, 4],
      ["brute", "Brute Ogda", 5, 1], ["crossbow", "Crossbow Nix", 7, 1]
    ]
  }
];

var BOSS = { label: "Walking Pyre", glyph: "♛", color: "#ff8a3c", move: 4, range: [1, 2],
  hp: 92, atk: 15, def: 6, spd: 8, hit: 90, crit: 12 };
