"use strict";
/* ============================================================
   THE NINTH COVENANT — data definitions
   Classes, abilities, enemies, bosses, items, missions.
   Everything here is plain data; engine.js interprets it.
   ============================================================ */

var DATA = {};

/* ---------- seeded RNG (deterministic helpers) ---------- */
DATA.makeRng = function (seed) {
  var s = (seed >>> 0) || 1;
  return function () {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return (s >>> 0) / 4294967296;
  };
};
DATA.hashStr = function (str) {
  var h = 2166136261;
  for (var i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
DATA.clamp = function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
DATA.dist = function (a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); };

/* ---------- terrain ----------
   move: movement cost to enter (99 = impassable)
   cover: hit-chance penalty for attackers shooting into the tile
   def: flat damage reduction for a unit standing there
   height: elevation tier (high ground grants accuracy + damage)
   avoid: extra dodge %                                  */
DATA.terrain = {
  ".": { name: "Plains",       move: 1,  cover: 0,  def: 0, height: 0, avoid: 0,  color: "#7a9a52", dark: "#648243" },
  "R": { name: "Road",         move: 1,  cover: 0,  def: 0, height: 0, avoid: 0,  color: "#b39b6d", dark: "#9a8358" },
  "F": { name: "Forest",       move: 2,  cover: 20, def: 1, height: 0, avoid: 10, color: "#3f6b35", dark: "#2f5227" },
  "T": { name: "Pinewood",     move: 2,  cover: 25, def: 1, height: 0, avoid: 12, color: "#33583f", dark: "#26432f" },
  "H": { name: "High Ground",  move: 2,  cover: 10, def: 1, height: 1, avoid: 5,  color: "#a08b5a", dark: "#857146" },
  "M": { name: "Mountain",     move: 99, cover: 0,  def: 0, height: 2, avoid: 0,  color: "#7d7d8c", dark: "#5d5d6c" },
  "~": { name: "River",        move: 99, cover: 0,  def: 0, height: -1, avoid: 0, color: "#2e6da8", dark: "#22567f" },
  "=": { name: "Bridge",       move: 1,  cover: 0,  def: 0, height: 0, avoid: 0,  color: "#9a7648", dark: "#7d5f38" },
  "C": { name: "Fortress",     move: 1,  cover: 30, def: 3, height: 1, avoid: 15, color: "#8c8fa3", dark: "#6d7085" },
  "S": { name: "Swamp",        move: 3,  cover: 5,  def: 0, height: -1, avoid: 0, color: "#5c6b3c", dark: "#475430" },
  "*": { name: "Snowfield",    move: 2,  cover: 0,  def: 0, height: 0, avoid: 0,  color: "#dfe8f2", dark: "#bcccdc" },
  "d": { name: "Dunes",        move: 2,  cover: 5,  def: 0, height: 0, avoid: 5,  color: "#d9bc7a", dark: "#c2a35f" },
  "a": { name: "Ashland",      move: 1,  cover: 0,  def: 0, height: 0, avoid: 0,  color: "#6e6259", dark: "#554b43" },
  "l": { name: "Lava Crack",   move: 99, cover: 0,  def: 0, height: -1, avoid: 0, color: "#c1440e", dark: "#8f2f08" },
  "^": { name: "Spike Trap",   move: 1,  cover: 0,  def: 0, height: 0, avoid: 0,  color: "#8a7f63", dark: "#6f654e", trap: 6 },
  "B": { name: "Powder Barrel", move: 99, cover: 0, def: 0, height: 0, avoid: 0,  color: "#7a9a52", dark: "#648243", barrel: true },
  "G": { name: "Gate / Seize", move: 1,  cover: 20, def: 2, height: 1, avoid: 10, color: "#a33b3b", dark: "#7f2c2c", seize: true },
  "V": { name: "Village",      move: 1,  cover: 15, def: 1, height: 0, avoid: 5,  color: "#b8a06a", dark: "#9a8552" },
  "o": { name: "Ruins",        move: 2,  cover: 20, def: 2, height: 0, avoid: 10, color: "#9a958a", dark: "#7b766c" },
  "i": { name: "Ice",          move: 1,  cover: 0,  def: 0, height: 0, avoid: 0,  color: "#bfe3f2", dark: "#93c4dc", slippery: true }
};

/* ---------- status effects ----------
   tick: applied at the start of the afflicted unit's phase.  */
DATA.statuses = {
  burn:   { name: "Burning",  icon: "🔥", color: "#ff7b3c", tickDamage: 4, desc: "Takes 4 fire damage each turn." },
  poison: { name: "Poisoned", icon: "☠",  color: "#9be15d", tickDamage: 3, desc: "Takes 3 poison damage each turn." },
  bleed:  { name: "Bleeding", icon: "🩸", color: "#e5484d", tickDamage: 3, desc: "Takes 3 damage each turn; worse after moving." },
  stun:   { name: "Stunned",  icon: "💫", color: "#ffd75e", skipTurn: true, desc: "Loses its next turn." },
  slow:   { name: "Slowed",   icon: "🐌", color: "#6cb6ff", moveMod: -2, desc: "Movement reduced by 2." },
  haste:  { name: "Hastened", icon: "💨", color: "#a8e063", moveMod: 2, desc: "Movement increased by 2." },
  shield: { name: "Shielded", icon: "🛡", color: "#8fd0ff", absorb: 12, desc: "Absorbs the next 12 damage." },
  weaken: { name: "Weakened", icon: "⬇",  color: "#c39bd3", atkMod: -4, desc: "Attack reduced by 4." },
  empower:{ name: "Empowered",icon: "⬆",  color: "#ffb347", atkMod: 4, desc: "Attack increased by 4." },
  blind:  { name: "Blinded",  icon: "🌫", color: "#b0b7c3", hitMod: -35, desc: "Accuracy reduced by 35%." },
  marked: { name: "Marked",   icon: "🎯", color: "#ff5d8f", takenMod: 1.25, desc: "Takes 25% extra damage." },
  rooted: { name: "Rooted",   icon: "🌿", color: "#57c84e", moveMod: -99, desc: "Cannot move." },
  regen:  { name: "Regenerating", icon: "✚", color: "#7ee787", tickHeal: 5, desc: "Recovers 5 HP each turn." },
  fear:   { name: "Terrified", icon: "😱", color: "#a29bfe", hitMod: -15, atkMod: -2, desc: "Accuracy and attack reduced." },
  frozen: { name: "Frozen",   icon: "❄",  color: "#bfe3f2", skipTurn: true, desc: "Frozen solid; loses its next turn." }
};

/* ---------- weather & day phase ---------- */
DATA.weather = {
  clear:  { name: "Clear Skies", icon: "☀", hitMod: 0,   rangedHitMod: 0,   vision: 99, desc: "No effect." },
  rain:   { name: "Rain",        icon: "🌧", hitMod: -5,  rangedHitMod: -15, vision: 8,  desc: "Ranged accuracy −15%. Fire spreads slower." },
  storm:  { name: "Storm",       icon: "⛈", hitMod: -10, rangedHitMod: -25, vision: 6,  desc: "Ranged accuracy −25%. Lightning may strike." },
  fog:    { name: "Fog",         icon: "🌫", hitMod: -10, rangedHitMod: -30, vision: 5,  desc: "Vision limited to 5 tiles." },
  snow:   { name: "Snowfall",    icon: "🌨", hitMod: -5,  rangedHitMod: -10, vision: 7,  desc: "Movement costs +1 on open ground." },
  ember:  { name: "Ember Wind",  icon: "🌋", hitMod: 0,   rangedHitMod: -5,  vision: 9,  desc: "Fire spreads faster. Burning lasts longer." }
};
DATA.dayPhase = {
  dawn:  { name: "Dawn",  icon: "🌅", hitMod: 0,   vision: 99, tint: "rgba(255,170,90,0.10)" },
  day:   { name: "Day",   icon: "☀",  hitMod: 0,   vision: 99, tint: "rgba(255,255,220,0.03)" },
  dusk:  { name: "Dusk",  icon: "🌇", hitMod: -5,  vision: 8,  tint: "rgba(200,90,60,0.14)" },
  night: { name: "Night", icon: "🌙", hitMod: -15, vision: 5,  tint: "rgba(10,16,60,0.34)" }
};

/* ============================================================
   HERO CLASSES — 10 classes, 3 abilities + 1 ultimate each.
   ability fields:
     kind: damage | heal | buff | debuff | summon-less utility
     mult: damage multiplier vs basic attack
     range: [min,max]   aoe: radius (0 = single target)
     cd: cooldown turns  status: [statusId, turns, chance%]
     heal: flat heal amount (scaled by atk)
     self: targets self / ally targeting flags
   ============================================================ */
DATA.classes = [
  {
    id: "warden", name: "Warden", role: "Frontline Tank", color: "#4a7fc9", cloak: "#2c4a7a",
    weapon: "shield", hp: 42, atk: 11, def: 7, spd: 5, move: 4, range: [1, 1], crit: 5,
    growth: { hp: 4, atk: 1.2, def: 0.9, spd: 0.3 },
    desc: "An oath-bound shield of the Covenant. Holds chokepoints, guards allies, and refuses to fall.",
    abilities: [
      { id: "shield_bash", name: "Shield Bash", icon: "🛡", kind: "damage", mult: 0.8, range: [1, 1], aoe: 0, cd: 2,
        status: ["stun", 1, 45], desc: "Slam with the tower shield. 45% chance to stun." },
      { id: "bulwark", name: "Bulwark Stance", icon: "🧱", kind: "buff", mult: 0, range: [0, 0], aoe: 0, cd: 3,
        self: true, status: ["shield", 2, 100], desc: "Gain a 12-point shield and brace for impact." },
      { id: "taunt", name: "Oath of Defiance", icon: "📣", kind: "debuff", mult: 0, range: [1, 3], aoe: 2, cd: 4,
        status: ["weaken", 2, 100], desc: "Nearby enemies are weakened (−4 ATK) for 2 turns." }
    ],
    ultimate: { id: "aegis", name: "Aegis of the Ninth", icon: "🌟", kind: "buff", mult: 0, range: [0, 0], aoe: 3, cd: 0,
      allyAoe: true, status: ["shield", 3, 100], desc: "All allies within 3 tiles gain a shield and regeneration.",
      alsoStatus: ["regen", 3, 100] }
  },
  {
    id: "duelist", name: "Duelist", role: "Melee Striker", color: "#e05d6f", cloak: "#7a2436",
    weapon: "rapier", hp: 32, atk: 15, def: 4, spd: 10, move: 6, range: [1, 1], crit: 20,
    growth: { hp: 3, atk: 1.7, def: 0.5, spd: 0.6 },
    desc: "A fencer who treats war as choreography. Devastating from the flank, fragile in the open.",
    abilities: [
      { id: "riposte", name: "Riposte", icon: "🤺", kind: "damage", mult: 1.15, range: [1, 1], aoe: 0, cd: 2,
        status: ["bleed", 2, 60], desc: "A precise counter-thrust that causes bleeding." },
      { id: "lunge", name: "Phantom Lunge", icon: "💨", kind: "damage", mult: 1.3, range: [1, 2], aoe: 0, cd: 3,
        dash: true, desc: "Dash to a foe up to 2 tiles away and strike hard." },
      { id: "feint", name: "Feint & Flourish", icon: "🌀", kind: "debuff", mult: 0.5, range: [1, 1], aoe: 0, cd: 3,
        status: ["blind", 1, 80], desc: "A blinding flourish; the target can barely see." }
    ],
    ultimate: { id: "thousand", name: "Thousand Petals", icon: "🌸", kind: "damage", mult: 1.1, range: [1, 1], aoe: 1, cd: 0,
      hits: 3, desc: "Three whirling strikes against all adjacent enemies." }
  },
  {
    id: "ranger", name: "Ranger", role: "Ranged DPS", color: "#57c84e", cloak: "#2f5c2a",
    weapon: "bow", hp: 28, atk: 14, def: 3, spd: 8, move: 5, range: [2, 4], crit: 15,
    growth: { hp: 2.6, atk: 1.6, def: 0.4, spd: 0.5 },
    desc: "A border scout whose arrows find throats through fog. Deadly on high ground.",
    abilities: [
      { id: "aimed", name: "Aimed Shot", icon: "🎯", kind: "damage", mult: 1.45, range: [2, 5], aoe: 0, cd: 2,
        sureHit: 25, desc: "+25% accuracy, heavy damage, extended range." },
      { id: "volley", name: "Arrow Volley", icon: "🏹", kind: "damage", mult: 0.75, range: [2, 4], aoe: 1, cd: 3,
        desc: "Rain arrows over a 3×3 area." },
      { id: "snare", name: "Thorn Snare", icon: "🌿", kind: "debuff", mult: 0.4, range: [1, 3], aoe: 0, cd: 3,
        status: ["rooted", 1, 85], desc: "Roots the target in place for a turn." }
    ],
    ultimate: { id: "starfall_arrow", name: "Starfall Arrow", icon: "☄", kind: "damage", mult: 2.4, range: [2, 6], aoe: 1, cd: 0,
      status: ["marked", 2, 100], desc: "A comet-arrow that explodes and marks survivors." }
  },
  {
    id: "pyromancer", name: "Pyromancer", role: "AoE Mage", color: "#ff7b3c", cloak: "#7a3410",
    weapon: "staff", hp: 26, atk: 16, def: 2, spd: 6, move: 4, range: [1, 3], crit: 10,
    growth: { hp: 2.4, atk: 1.9, def: 0.3, spd: 0.4 },
    desc: "She bargained with the Ember Court and won. Forests, barrels and armies all burn the same.",
    abilities: [
      { id: "fireball", name: "Fireball", icon: "🔥", kind: "damage", mult: 1.1, range: [1, 3], aoe: 1, cd: 2,
        status: ["burn", 2, 70], ignite: true, desc: "Explodes in a 3×3 blaze; may ignite terrain and barrels." },
      { id: "flame_lance", name: "Flame Lance", icon: "🔱", kind: "damage", mult: 1.5, range: [1, 4], aoe: 0, cd: 2,
        status: ["burn", 1, 50], desc: "A piercing lance of white fire." },
      { id: "ember_shield", name: "Ember Mantle", icon: "🧥", kind: "buff", mult: 0, range: [0, 0], aoe: 0, cd: 4,
        self: true, status: ["shield", 2, 100], alsoStatus: ["empower", 2, 100],
        desc: "Shield yourself and stoke your power (+4 ATK)." }
    ],
    ultimate: { id: "meteor", name: "Meteor of the Ninth", icon: "☄", kind: "damage", mult: 1.9, range: [1, 5], aoe: 2, cd: 0,
      status: ["burn", 3, 90], ignite: true, desc: "Call down a meteor. A 5×5 firestorm follows." }
  },
  {
    id: "cleric", name: "Cleric", role: "Healer / Support", color: "#ffe9a8", cloak: "#8a7a3a",
    weapon: "mace", hp: 30, atk: 10, def: 4, spd: 6, move: 4, range: [1, 2], crit: 5,
    growth: { hp: 3, atk: 1.1, def: 0.6, spd: 0.4 },
    desc: "Keeper of the Ninth Flame. Where she walks, the fallen stand back up.",
    abilities: [
      { id: "mend", name: "Mend Wounds", icon: "✚", kind: "heal", mult: 0, range: [0, 3], aoe: 0, cd: 1,
        heal: 16, ally: true, desc: "Restore 16 + ATK/2 HP to an ally." },
      { id: "radiance", name: "Radiant Nova", icon: "☀", kind: "damage", mult: 0.9, range: [0, 0], aoe: 1, cd: 3,
        selfCenter: true, status: ["blind", 1, 60], desc: "Holy light bursts around you, blinding enemies." },
      { id: "blessing", name: "Blessing of Dawn", icon: "🕊", kind: "buff", mult: 0, range: [0, 3], aoe: 0, cd: 3,
        ally: true, status: ["empower", 2, 100], alsoStatus: ["haste", 2, 100],
        desc: "An ally gains +4 ATK and +2 movement." }
    ],
    ultimate: { id: "resurgence", name: "Resurgence", icon: "🌅", kind: "heal", mult: 0, range: [0, 0], aoe: 3, cd: 0,
      allyAoe: true, heal: 26, cleanse: true, desc: "Heal all allies within 3 tiles for 26 and cleanse them." }
  },
  {
    id: "assassin", name: "Nightblade", role: "Assassin", color: "#9b7ede", cloak: "#3a2a5c",
    weapon: "dagger", hp: 27, atk: 16, def: 3, spd: 12, move: 7, range: [1, 1], crit: 25,
    growth: { hp: 2.5, atk: 1.8, def: 0.4, spd: 0.7 },
    desc: "No one has seen her face. Commanders who sleep without a guard do not wake.",
    abilities: [
      { id: "backstab", name: "Backstab", icon: "🗡", kind: "damage", mult: 1.6, range: [1, 1], aoe: 0, cd: 2,
        backstabBonus: true, desc: "Massive damage from behind or the flank." },
      { id: "venom", name: "Venomed Edge", icon: "☠", kind: "damage", mult: 0.9, range: [1, 1], aoe: 0, cd: 2,
        status: ["poison", 3, 90], desc: "Poison that eats through armor and resolve." },
      { id: "smoke", name: "Smoke Veil", icon: "🌫", kind: "buff", mult: 0, range: [0, 0], aoe: 0, cd: 4,
        self: true, status: ["haste", 2, 100], alsoStatus: ["shield", 1, 100],
        desc: "Vanish into smoke: haste and a warding shield." }
    ],
    ultimate: { id: "execution", name: "Silent Execution", icon: "🌑", kind: "damage", mult: 2.6, range: [1, 2], aoe: 0, cd: 0,
      execute: 0.35, desc: "Teleport-strike. Executes targets below 35% HP." }
  },
  {
    id: "cavalier", name: "Cavalier", role: "Mounted Charger", color: "#d9a441", cloak: "#6b4a14",
    weapon: "lance", hp: 38, atk: 14, def: 5, spd: 7, move: 7, range: [1, 1], crit: 10,
    growth: { hp: 3.6, atk: 1.5, def: 0.7, spd: 0.4 },
    desc: "The last knight of the Sunken Order. His charge has broken shield-walls and sieges alike.",
    abilities: [
      { id: "charge", name: "Thunder Charge", icon: "🐎", kind: "damage", mult: 1.35, range: [1, 1], aoe: 0, cd: 2,
        chargeBonus: true, status: ["stun", 1, 30], desc: "Damage grows with tiles moved this turn." },
      { id: "sweep", name: "Lance Sweep", icon: "🌪", kind: "damage", mult: 0.85, range: [1, 1], aoe: 1, cd: 3,
        selfCenter: true, desc: "Sweep the lance in a circle, hitting all adjacent foes." },
      { id: "rally", name: "Rallying Horn", icon: "📯", kind: "buff", mult: 0, range: [0, 0], aoe: 2, cd: 4,
        allyAoe: true, status: ["empower", 2, 100], desc: "Allies within 2 tiles gain +4 ATK." }
    ],
    ultimate: { id: "sunfall_charge", name: "Sunfall Charge", icon: "🌞", kind: "damage", mult: 1.7, range: [1, 3], aoe: 1, cd: 0,
      dash: true, status: ["fear", 1, 70], desc: "A blazing charge that terrifies everyone it touches." }
  },
  {
    id: "stormcaller", name: "Stormcaller", role: "Control Mage", color: "#6cb6ff", cloak: "#1e3a5c",
    weapon: "orb", hp: 25, atk: 15, def: 2, spd: 7, move: 4, range: [1, 3], crit: 12,
    growth: { hp: 2.3, atk: 1.8, def: 0.3, spd: 0.5 },
    desc: "She sings to the sky and the sky answers. Armies learn to fear clear days.",
    abilities: [
      { id: "chain", name: "Chain Lightning", icon: "⚡", kind: "damage", mult: 1.0, range: [1, 4], aoe: 0, cd: 2,
        chain: 3, desc: "Lightning arcs to up to 3 nearby enemies." },
      { id: "frost_nova", name: "Frost Nova", icon: "❄", kind: "damage", mult: 0.8, range: [1, 3], aoe: 1, cd: 3,
        status: ["frozen", 1, 35], alsoStatus: ["slow", 2, 80], desc: "Freezing blast; may freeze targets solid." },
      { id: "gale", name: "Gale Step", icon: "🌬", kind: "buff", mult: 0, range: [0, 3], aoe: 0, cd: 3,
        ally: true, status: ["haste", 2, 100], desc: "Wind carries an ally: +2 movement." }
    ],
    ultimate: { id: "tempest", name: "Wrath of the Tempest", icon: "🌩", kind: "damage", mult: 1.4, range: [1, 4], aoe: 2, cd: 0,
      status: ["stun", 1, 50], desc: "A storm cell detonates over a 5×5 area." }
  },
  {
    id: "alchemist", name: "Alchemist", role: "Utility / Bomber", color: "#7ee0c3", cloak: "#1e4a3c",
    weapon: "flask", hp: 29, atk: 12, def: 3, spd: 7, move: 5, range: [1, 3], crit: 8,
    growth: { hp: 2.8, atk: 1.3, def: 0.5, spd: 0.5 },
    desc: "Part physician, part arsonist. His satchel contains cures, bombs, and things with no name.",
    abilities: [
      { id: "acid", name: "Acid Flask", icon: "🧪", kind: "damage", mult: 0.95, range: [1, 3], aoe: 1, cd: 2,
        status: ["weaken", 2, 80], desc: "Corrosive splash that weakens armor and arms." },
      { id: "tonic", name: "Battle Tonic", icon: "🍶", kind: "heal", mult: 0, range: [0, 2], aoe: 0, cd: 2,
        heal: 12, ally: true, cleanse: true, status: ["regen", 2, 100],
        desc: "Heal an ally, cleanse statuses, grant regeneration." },
      { id: "bomb", name: "Powder Bomb", icon: "💣", kind: "damage", mult: 1.25, range: [1, 3], aoe: 1, cd: 3,
        ignite: true, desc: "A heavy bomb; ignites terrain and chain-detonates barrels." }
    ],
    ultimate: { id: "philosophers", name: "Philosopher's Bloom", icon: "🌺", kind: "heal", mult: 0, range: [0, 0], aoe: 2, cd: 0,
      allyAoe: true, heal: 18, status: ["empower", 2, 100], alsoStatus: ["regen", 3, 100],
      desc: "Allies bloom with vigor: heal, empower, regenerate." }
  },
  {
    id: "necrobard", name: "Grave Bard", role: "Debuffer / Morale", color: "#c39bd3", cloak: "#40244a",
    weapon: "lyre", hp: 28, atk: 12, def: 3, spd: 8, move: 5, range: [1, 3], crit: 8,
    growth: { hp: 2.7, atk: 1.3, def: 0.5, spd: 0.5 },
    desc: "He plays the songs of the dead, and the living remember why they fear the dark.",
    abilities: [
      { id: "dirge", name: "Dirge of Dread", icon: "🎵", kind: "debuff", mult: 0.6, range: [1, 3], aoe: 1, cd: 2,
        status: ["fear", 2, 85], desc: "A song of terror over a 3×3 area." },
      { id: "requiem", name: "Requiem Bolt", icon: "🎶", kind: "damage", mult: 1.3, range: [1, 4], aoe: 0, cd: 2,
        status: ["marked", 2, 70], desc: "A note that marks its victim for death." },
      { id: "anthem", name: "Anthem of Embers", icon: "🔥", kind: "buff", mult: 0, range: [0, 0], aoe: 2, cd: 4,
        allyAoe: true, status: ["haste", 2, 100], desc: "Allies within 2 tiles gain haste." }
    ],
    ultimate: { id: "final_verse", name: "The Final Verse", icon: "💀", kind: "damage", mult: 1.5, range: [1, 3], aoe: 2, cd: 0,
      status: ["fear", 2, 90], desc: "The last song anyone in a 5×5 area will ever hear." }
  }
];
DATA.classById = {};
DATA.classes.forEach(function (c) { DATA.classById[c.id] = c; });

/* ============================================================
   ENEMIES — 20 archetypes + 4 multi-phase bosses.
   ai: melee | ranged | healer | flanker | coward | brute
   ============================================================ */
DATA.enemies = [
  { id: "brigand",    name: "Brigand",        ai: "melee",   color: "#a9714b", cloak: "#5c3a20", weapon: "sword",  hp: 24, atk: 10, def: 2, spd: 6,  move: 4, range: [1, 1], xp: 22, gold: 14 },
  { id: "cutthroat",  name: "Cutthroat",      ai: "flanker", color: "#8a5aa8", cloak: "#40245c", weapon: "dagger", hp: 20, atk: 13, def: 1, spd: 11, move: 6, range: [1, 1], xp: 30, gold: 20 },
  { id: "archer",     name: "Sellsword Archer", ai: "ranged", color: "#7a9a52", cloak: "#3f5227", weapon: "bow",   hp: 20, atk: 11, def: 1, spd: 7,  move: 4, range: [2, 4], xp: 26, gold: 16 },
  { id: "crossbow",   name: "Crossbowman",    ai: "ranged",  color: "#b39b6d", cloak: "#6b5636", weapon: "bow",    hp: 23, atk: 13, def: 2, spd: 5,  move: 3, range: [2, 5], xp: 34, gold: 22 },
  { id: "pikeman",    name: "Pikeman",        ai: "melee",   color: "#8c8fa3", cloak: "#4a4d63", weapon: "lance",  hp: 30, atk: 11, def: 4, spd: 5,  move: 4, range: [1, 2], xp: 30, gold: 18 },
  { id: "shieldbearer", name: "Shieldbearer", ai: "melee",   color: "#5a7aa8", cloak: "#2c3f5c", weapon: "shield", hp: 40, atk: 9,  def: 7, spd: 4,  move: 3, range: [1, 1], xp: 36, gold: 20 },
  { id: "berserker",  name: "Berserker",      ai: "brute",   color: "#c0392b", cloak: "#5c1d14", weapon: "axe",    hp: 36, atk: 15, def: 1, spd: 7,  move: 5, range: [1, 1], xp: 40, gold: 24 },
  { id: "cultist",    name: "Ember Cultist",  ai: "ranged",  color: "#ff7b3c", cloak: "#5c2a10", weapon: "staff",  hp: 21, atk: 13, def: 1, spd: 6,  move: 4, range: [1, 3], xp: 36, gold: 26, status: ["burn", 2, 40] },
  { id: "hexer",      name: "Hexer",          ai: "ranged",  color: "#9b7ede", cloak: "#32204f", weapon: "orb",    hp: 20, atk: 11, def: 1, spd: 6,  move: 4, range: [1, 3], xp: 38, gold: 28, status: ["weaken", 2, 55] },
  { id: "acolyte",    name: "Dark Acolyte",   ai: "healer",  color: "#d8cfae", cloak: "#4a4230", weapon: "mace",   hp: 22, atk: 8,  def: 2, spd: 6,  move: 4, range: [1, 2], xp: 40, gold: 30, healer: true },
  { id: "wolf",       name: "Dire Wolf",      ai: "flanker", color: "#9aa3b2", cloak: "#555e6e", weapon: "fang",   hp: 22, atk: 12, def: 1, spd: 12, move: 7, range: [1, 1], xp: 28, gold: 4 },
  { id: "skeleton",   name: "Skeleton Guard", ai: "melee",   color: "#e8e3d0", cloak: "#6e6852", weapon: "sword",  hp: 26, atk: 11, def: 3, spd: 5,  move: 4, range: [1, 1], xp: 32, gold: 10, undead: true },
  { id: "wraith",     name: "Wraith",         ai: "flanker", color: "#bfe3f2", cloak: "#33566b", weapon: "claw",   hp: 24, atk: 14, def: 2, spd: 10, move: 6, range: [1, 1], xp: 48, gold: 34, status: ["fear", 1, 40] },
  { id: "golem",      name: "Stone Golem",    ai: "brute",   color: "#8a8d94", cloak: "#4c4e54", weapon: "fist",   hp: 58, atk: 16, def: 8, spd: 3,  move: 3, range: [1, 1], xp: 70, gold: 44 },
  { id: "harpy",      name: "Harpy",          ai: "flanker", color: "#e0a8c8", cloak: "#6b3a54", weapon: "claw",   hp: 23, atk: 13, def: 1, spd: 12, move: 7, range: [1, 1], xp: 44, gold: 30, flying: true },
  { id: "knight",     name: "Fallen Knight",  ai: "melee",   color: "#4a4d63", cloak: "#1e2030", weapon: "sword",  hp: 44, atk: 15, def: 6, spd: 6,  move: 5, range: [1, 1], xp: 66, gold: 52 },
  { id: "pyro_adept", name: "Pyro Adept",     ai: "ranged",  color: "#ff9d5c", cloak: "#6b3410", weapon: "staff",  hp: 24, atk: 15, def: 2, spd: 6,  move: 4, range: [1, 3], xp: 54, gold: 46, aoe: 1, status: ["burn", 2, 55] },
  { id: "frost_witch", name: "Frost Witch",   ai: "ranged",  color: "#a8d8f0", cloak: "#2c4a63", weapon: "orb",    hp: 24, atk: 14, def: 2, spd: 7,  move: 4, range: [1, 3], xp: 56, gold: 48, status: ["slow", 2, 60] },
  { id: "assassin_e", name: "Guild Assassin", ai: "flanker", color: "#3a3a4a", cloak: "#14141f", weapon: "dagger", hp: 26, atk: 17, def: 2, spd: 13, move: 7, range: [1, 1], xp: 64, gold: 60 },
  { id: "warlord",    name: "Warlord",        ai: "brute",   color: "#b03a3a", cloak: "#4a1414", weapon: "axe",    hp: 52, atk: 17, def: 5, spd: 6,  move: 5, range: [1, 1], xp: 84, gold: 90 },
  { id: "shaman",     name: "Bog Shaman",     ai: "healer",  color: "#7ee0c3", cloak: "#1e4a3c", weapon: "flask",  hp: 25, atk: 10, def: 2, spd: 6,  move: 4, range: [1, 3], xp: 52, gold: 44, healer: true, status: ["poison", 2, 45] },
  { id: "lancer_e",   name: "Dark Lancer",    ai: "melee",   color: "#d9a441", cloak: "#4a3410", weapon: "lance",  hp: 40, atk: 15, def: 5, spd: 8,  move: 7, range: [1, 1], xp: 62, gold: 56 }
];
DATA.enemyById = {};
DATA.enemies.forEach(function (e) { DATA.enemyById[e.id] = e; });

/* ---------- bosses: multi-phase ----------
   phases trigger at HP thresholds: enrage / summon / shield /
   teleport / telegraphed AoE.                            */
DATA.bosses = [
  {
    id: "boss_ashking", name: "Varghul, the Ash King", ai: "brute", boss: true,
    color: "#ff7b3c", cloak: "#2a1408", weapon: "axe",
    hp: 150, atk: 19, def: 6, spd: 6, move: 4, range: [1, 2], xp: 300, gold: 400,
    phases: [
      { at: 0.66, kind: "summon", adds: ["cultist", "cultist"], shout: "Varghul calls his ember-sworn to his side!" },
      { at: 0.4, kind: "telegraph", radius: 2, damage: 22, shout: "The Ash King raises his axe — the ground itself begins to burn!" },
      { at: 0.2, kind: "enrage", atkBonus: 6, shout: "VARGHUL ENRAGES! His axe leaves trails of fire!" }
    ],
    quote: "Nine banners burned. Yours will be the tenth."
  },
  {
    id: "boss_frostqueen", name: "Seraphelle, Frost Queen", ai: "ranged", boss: true,
    color: "#a8d8f0", cloak: "#16324a", weapon: "orb",
    hp: 118, atk: 18, def: 4, spd: 8, move: 4, range: [1, 4], xp: 320, gold: 430,
    phases: [
      { at: 0.7, kind: "shield", amount: 30, shout: "Seraphelle wraps herself in a shell of living ice!" },
      { at: 0.45, kind: "summon", adds: ["frost_witch", "wolf"], shout: "The Frost Queen summons her winter court!" },
      { at: 0.25, kind: "telegraph", radius: 2, damage: 24, shout: "A blizzard heart gathers above Seraphelle!" }
    ],
    quote: "Kneel, little covenant. Winter is patient."
  },
  {
    id: "boss_lich", name: "Morvain, the Grave Conductor", ai: "ranged", boss: true,
    color: "#c39bd3", cloak: "#241030", weapon: "lyre",
    hp: 145, atk: 19, def: 5, spd: 7, move: 4, range: [1, 4], xp: 340, gold: 460,
    phases: [
      { at: 0.75, kind: "summon", adds: ["skeleton", "skeleton", "wraith"], shout: "Morvain conducts — and the dead rise to sing!" },
      { at: 0.5, kind: "teleport", shout: "Morvain dissolves into sheet music and reappears elsewhere!" },
      { at: 0.3, kind: "telegraph", radius: 2, damage: 26, shout: "The Final Verse begins. Every note is a tombstone." }
    ],
    quote: "Your requiem is already written. I merely perform it."
  },
  {
    id: "boss_ninth", name: "The Ninth Usurper", ai: "brute", boss: true,
    color: "#ffd75e", cloak: "#14102a", weapon: "sword",
    hp: 188, atk: 21, def: 7, spd: 9, move: 5, range: [1, 2], xp: 600, gold: 900,
    phases: [
      { at: 0.8, kind: "shield", amount: 36, shout: "The Usurper's stolen covenant flares into a radiant shield!" },
      { at: 0.6, kind: "summon", adds: ["knight", "assassin_e"], shout: "Oathbreakers answer the Usurper's call!" },
      { at: 0.4, kind: "teleport", shout: "The Usurper steps through a tear in the covenant itself!" },
      { at: 0.25, kind: "telegraph", radius: 2, damage: 30, shout: "THE NINTH SEAL CRACKS — a cataclysm gathers!" },
      { at: 0.12, kind: "enrage", atkBonus: 8, shout: "THE USURPER UNMAKES HIS OWN LIMITS!" }
    ],
    quote: "I am what the Covenant was always for. Power. Only power."
  }
];
DATA.bosses.forEach(function (b) { DATA.enemyById[b.id] = b; });

/* ---------- hero roster & recruits ---------- */
DATA.heroNames = [
  { name: "Serah Vane",      classId: "warden",      title: "Shield of the Ninth",   recruitAfter: null },
  { name: "Kael Thorn",      classId: "duelist",     title: "The Laughing Blade",    recruitAfter: null },
  { name: "Wren Alder",      classId: "ranger",      title: "Voice of the Border",   recruitAfter: null },
  { name: "Ilya Emberheart", classId: "pyromancer",  title: "Bargainer of Flames",   recruitAfter: null },
  { name: "Mother Anselm",   classId: "cleric",      title: "Keeper of the Flame",   recruitAfter: null },
  { name: "Sable",           classId: "assassin",    title: "The Unseen Verdict",    recruitAfter: null },
  { name: "Rowan Sunfall",   classId: "cavalier",    title: "Last Knight of the Sunken Order", recruitAfter: "m3" },
  { name: "Tempest Yara",    classId: "stormcaller", title: "Singer of Skies",       recruitAfter: "m5" },
  { name: "Felix Quill",     classId: "alchemist",   title: "The Unlicensed",        recruitAfter: "m6" },
  { name: "Mordecai Vale",   classId: "necrobard",   title: "Player of Last Songs",  recruitAfter: "m8" }
];

/* ---------- perks: two-branch choices on level milestones ---------- */
DATA.perks = [
  { id: "tough",    name: "Ironhide",       icon: "🛡", desc: "+10 max HP.",            apply: { hp: 10 } },
  { id: "strong",   name: "War-Trained",    icon: "⚔", desc: "+2 ATK.",                apply: { atk: 2 } },
  { id: "swift",    name: "Fleetfoot",      icon: "💨", desc: "+1 movement.",           apply: { move: 1 } },
  { id: "keen",     name: "Keen Eye",       icon: "👁", desc: "+8% accuracy, +5% crit.", apply: { hit: 8, crit: 5 } },
  { id: "armored",  name: "Plated",         icon: "🧱", desc: "+2 DEF.",                apply: { def: 2 } },
  { id: "vamp",     name: "Blooddrinker",   icon: "🩸", desc: "Heal 20% of damage dealt.", apply: { lifesteal: 0.2 } },
  { id: "focus",    name: "Battle Focus",   icon: "🔮", desc: "Ultimate charges 50% faster.", apply: { ultRate: 1.5 } },
  { id: "regen_p",  name: "Second Wind",    icon: "✚", desc: "Regenerate 3 HP each turn.", apply: { regen: 3 } },
  { id: "giant",    name: "Giant-Slayer",   icon: "🗡", desc: "+30% damage to bosses.", apply: { bossDmg: 1.3 } },
  { id: "thorns",   name: "Thornmail",      icon: "🌵", desc: "Attackers take 4 damage.", apply: { thorns: 4 } },
  { id: "deadeye",  name: "Deadeye",        icon: "🎯", desc: "+1 max range.",          apply: { range: 1 } },
  { id: "commander", name: "Commander",     icon: "📯", desc: "Adjacent allies +2 ATK.", apply: { aura: 2 } }
];

/* ---------- loot & equipment ----------
   rarity: common | uncommon | rare | epic | legendary     */
DATA.items = [
  { id: "rusty_sword",   name: "Rusty Sword",        slot: "weapon", rarity: "common",    atk: 1, price: 30,  desc: "Better than a stick. Barely." },
  { id: "oak_bow",       name: "Oak Longbow",        slot: "weapon", rarity: "common",    atk: 1, price: 34,  desc: "Honest wood, honest arrows." },
  { id: "padded_coat",   name: "Padded Coat",        slot: "armor",  rarity: "common",    def: 1, hp: 4, price: 30, desc: "Smells of horse. Stops knives. Sometimes." },
  { id: "travel_boots",  name: "Travel Boots",       slot: "trinket", rarity: "common",   move: 0, price: 26, desc: "Comfortable. Morale +1 (flavor)." },
  { id: "iron_blade",    name: "Iron Blade",         slot: "weapon", rarity: "uncommon",  atk: 3, price: 90,  desc: "Standard issue of the old Covenant guard." },
  { id: "yew_bow",       name: "Yew Warbow",         slot: "weapon", rarity: "uncommon",  atk: 3, crit: 5, price: 105, desc: "Draw weight that humbles strong men." },
  { id: "chainmail",     name: "Chainmail",          slot: "armor",  rarity: "uncommon",  def: 2, hp: 8, price: 95, desc: "A thousand rings, each one a promise." },
  { id: "swift_boots",   name: "Swift Boots",        slot: "trinket", rarity: "uncommon", move: 1, price: 110, desc: "The road shortens beneath you." },
  { id: "hawk_eye",      name: "Hawk-Eye Charm",     slot: "trinket", rarity: "uncommon", hit: 10, price: 100, desc: "See the gap in every guard." },
  { id: "steel_fang",    name: "Steel Fang",         slot: "weapon", rarity: "rare",      atk: 5, crit: 8, price: 240, desc: "Forged for duels that never happened." },
  { id: "storm_staff",   name: "Stormwood Staff",    slot: "weapon", rarity: "rare",      atk: 5, price: 250, desc: "It hums before thunderstorms." },
  { id: "knight_plate",  name: "Knight's Plate",     slot: "armor",  rarity: "rare",      def: 4, hp: 14, price: 260, desc: "Dented by history, unbowed by it." },
  { id: "shadow_cloak",  name: "Shadow Cloak",       slot: "armor",  rarity: "rare",      def: 2, hp: 8, crit: 6, price: 245, desc: "Woven from dusk and bad intentions." },
  { id: "ember_ring",    name: "Ember Ring",         slot: "trinket", rarity: "rare",     atk: 2, price: 230, desc: "Warm to the touch. Always." },
  { id: "frost_amulet",  name: "Frost Amulet",       slot: "trinket", rarity: "rare",     def: 2, hp: 10, price: 235, desc: "Cold that keeps you alive." },
  { id: "dragonscale",   name: "Dragonscale Mail",   slot: "armor",  rarity: "epic",      def: 6, hp: 22, price: 620, desc: "The dragon objected. Briefly." },
  { id: "void_edge",     name: "Void Edge",          slot: "weapon", rarity: "epic",      atk: 8, crit: 12, price: 680, desc: "It cuts the space where armor was." },
  { id: "sunlance",      name: "Sunlance",           slot: "weapon", rarity: "epic",      atk: 7, hit: 10, price: 650, desc: "Dawn, sharpened to a point." },
  { id: "phoenix_heart", name: "Phoenix Heart",      slot: "trinket", rarity: "epic",    hp: 20, regen: 2, price: 600, desc: "It beats. So do you. Again." },
  { id: "windrunner",    name: "Windrunner Greaves", slot: "trinket", rarity: "epic",    move: 2, price: 590, desc: "Outrun arrows. Outrun regret." },
  { id: "ninth_blade",   name: "Blade of the Ninth", slot: "weapon", rarity: "legendary", atk: 12, crit: 15, hit: 10, price: 1600, desc: "Nine oaths folded into one edge." },
  { id: "aegis_plate",   name: "Aegis Plate",        slot: "armor",  rarity: "legendary", def: 9, hp: 34, price: 1550, desc: "The wall that walks." },
  { id: "crown_shard",   name: "Shard of the Crown", slot: "trinket", rarity: "legendary", atk: 4, def: 3, hp: 16, price: 1700, desc: "A piece of the thing that broke the world." },
  { id: "starheart",     name: "Starheart",          slot: "trinket", rarity: "legendary", atk: 5, crit: 10, price: 1650, desc: "A fallen star, still warm, still listening." }
];
DATA.itemById = {};
DATA.items.forEach(function (i) { DATA.itemById[i.id] = i; });
DATA.rarityOrder = ["common", "uncommon", "rare", "epic", "legendary"];
DATA.rarityColor = { common: "#cfcfcf", uncommon: "#7ee787", rare: "#6cb6ff", epic: "#d2a8ff", legendary: "#ffb347" };

/* consumables used in battle via the item button */
DATA.consumables = [
  { id: "potion",   name: "Healing Draught", icon: "🧪", price: 40,  heal: 20, desc: "Restore 20 HP." },
  { id: "elixir",   name: "Grand Elixir",    icon: "🍶", price: 110, heal: 45, cleanse: true, desc: "Restore 45 HP and cleanse." },
  { id: "bomb_item", name: "Throwing Bomb",  icon: "💣", price: 55,  damage: 16, aoe: 1, range: 3, desc: "16 damage in a 3×3 blast." },
  { id: "smoke_bomb", name: "Smoke Bomb",    icon: "🌫", price: 45,  haste: true, desc: "Gain haste and a shield." }
];

/* ---------- stronghold facilities ---------- */
DATA.facilities = [
  { id: "barracks", name: "Barracks", icon: "🏰", max: 3, costs: [150, 350, 700],
    desc: "Heroes gain +8% XP per level of Barracks." },
  { id: "forge", name: "Forge", icon: "⚒", max: 3, costs: [180, 400, 800],
    desc: "Unlocks crafting of higher-rarity gear; forge upgrades cost less." },
  { id: "infirmary", name: "Infirmary", icon: "✚", max: 3, costs: [140, 320, 650],
    desc: "Fallen heroes recover faster; party heals between missions." },
  { id: "market", name: "Market", icon: "🪙", max: 3, costs: [160, 380, 750],
    desc: "Shop prices −10% per level; better stock appears." },
  { id: "library", name: "War Library", icon: "📚", max: 3, costs: [170, 390, 780],
    desc: "Ultimates charge faster; +5% crit for the whole party at max." },
  { id: "walls", name: "Outer Walls", icon: "🧱", max: 3, costs: [200, 450, 900],
    desc: "The stronghold defense mission grows easier; +DEF in defend missions." }
];

/* ---------- achievements / feats ---------- */
DATA.achievements = [
  { id: "first_blood", icon: "🩸", name: "First Blood", desc: "Win your first battle." },
  { id: "flawless", icon: "🌟", name: "Flawless Covenant", desc: "Win a battle with no hero falling." },
  { id: "boss_slayer", icon: "👑", name: "Kingslayer", desc: "Defeat any boss." },
  { id: "barrel_king", icon: "💥", name: "Barrel Diplomacy", desc: "Kill an enemy with an exploding barrel." },
  { id: "crit_storm", icon: "⚡", name: "Critical Mass", desc: "Land 10 critical hits in one battle." },
  { id: "rich", icon: "🪙", name: "War Chest", desc: "Hold 2,000 gold at once." },
  { id: "legendary", icon: "🗡", name: "Legend in Hand", desc: "Own a legendary item." },
  { id: "full_roster", icon: "🏰", name: "The Whole Covenant", desc: "Recruit all 10 heroes." },
  { id: "hard_clear", icon: "🔥", name: "No Mercy", desc: "Win a battle on Hard difficulty." },
  { id: "pacifist_turn", icon: "🕊", name: "Mercy", desc: "Win a rescue/escort mission with the ward unharmed." },
  { id: "campaign_win", icon: "🏆", name: "The Ninth Restored", desc: "Complete the campaign." },
  { id: "ngplus", icon: "♾", name: "Again, Harder", desc: "Start a New Game+." },
  { id: "ult_spam", icon: "☄", name: "Cataclysm", desc: "Use 3 ultimates in one battle." },
  { id: "underdog", icon: "🐺", name: "Underdog", desc: "Win with only 3 heroes deployed." }
];

/* ---------- difficulty ---------- */
DATA.difficulty = {
  story:  { name: "Story",  enemyHp: 0.8,  enemyAtk: 0.8,  xp: 1.1, gold: 1.1, desc: "For the tale. Enemies are gentler." },
  normal: { name: "Normal", enemyHp: 1.0,  enemyAtk: 1.0,  xp: 1.0, gold: 1.0, desc: "The intended covenant." },
  hard:   { name: "Hard",   enemyHp: 1.3,  enemyAtk: 1.22, xp: 1.35, gold: 1.3, desc: "No mercy. Better rewards." }
};

/* ---------- tutorial steps ---------- */
DATA.tutorial = [
  { title: "Welcome, Commander", text: "The Ninth Covenant is broken. You lead its last heroes. This tutorial covers the essentials — you can reopen it anytime from Help." },
  { title: "Select & Move", text: "Click a hero (blue ring) to select them. Blue tiles show where they can move. Click a blue tile to move. Terrain matters: forests give cover, high ground gives accuracy, swamps slow you down." },
  { title: "Attack & Forecast", text: "After moving (or before), click a highlighted enemy to attack. Hover any enemy to see the damage forecast: hit chance, damage, crit, and whether they can counterattack." },
  { title: "Abilities & Ultimates", text: "Each hero has 3 abilities (keys 1–3) and an ultimate (key 4) that charges as they fight. Abilities have cooldowns. The Nightblade's Backstab and the Cavalier's Charge reward positioning." },
  { title: "Flanks & Zone of Control", text: "Attacking from the side or behind grants flank/backstab bonuses. Enemies exert a zone of control: moving adjacent to them ends your movement. Archers cannot shoot adjacent foes." },
  { title: "End Turn", text: "Press E or End Turn when done. Enemies act in initiative order (speed). Watch the combat log and the minimap. Press A for auto-battle if you want the heroes to fight on their own." },
  { title: "Between Battles", text: "Visit the Stronghold to equip loot, craft, forge, buy supplies and upgrade facilities. On the Campaign Map, dashed nodes are optional missions with rich rewards. Choices you make change later missions and the ending." }
];

/* ============================================================
   CAMPAIGN — 14 missions, branching nodes, choices that echo.
   Map legend: . plains  R road  F forest  T pinewood  H high
   M mountain  ~ river  = bridge  C fortress  S swamp  * snow
   d dunes  a ashland  l lava  ^ spikes  B barrel  G seize gate
   V village  o ruins  i ice
   Deploy: heroes enter from the west edge tiles listed.
   ============================================================ */
DATA.missions = [
  {
    id: "m1", name: "Ashes on the Road", biome: "plains", objective: "rout",
    objectiveText: "Rout all brigands blocking the Covenant road.",
    brief: "Brigands wearing stolen Covenant colors have ambushed a refugee column. The Ninth Banner still flies over your company — prove it means something.",
    weather: "clear", day: "day", enemyLevel: 1, node: { x: 8, y: 55 }, next: ["m2"], optional: false,
    reward: { gold: 160, materials: 6, loot: "uncommon" },
    map: [
      "................",
      "..FF....RR....F.",
      ".FFF...RRR......",
      "....H.RR...BB...",
      "......RR........",
      "..V...RR...FF...",
      "......RR..FFF...",
      "...FF.RR........",
      "......RR..H.....",
      ".F....RR....FF..",
      "......RR........",
      "................"
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [2, 5], [1, 7], [2, 6]],
    enemies: [["brigand", 10, 4], ["brigand", 11, 6], ["archer", 13, 5], ["brigand", 12, 8], ["cutthroat", 9, 7], ["archer", 14, 3]]
  },
  {
    id: "m2", name: "The Bridge of Bells", biome: "river", objective: "capture",
    objectiveText: "Seize the gatehouse (red tile) across the river.",
    brief: "The only bridge for thirty miles is held by sellswords. Take the gatehouse and the valley opens — or pay their toll in blood.",
    weather: "rain", day: "dawn", enemyLevel: 2, node: { x: 20, y: 38 }, next: ["m3", "m2b"], optional: false,
    reward: { gold: 220, materials: 8, loot: "uncommon" },
    map: [
      "......~~..FF....",
      "..F...~~........",
      "......~~...H....",
      "....H.~~........",
      "......~~..BB....",
      ".RRRRR==RRRRR.G.",
      ".RRRRR==RRRRR.C.",
      "......~~........",
      "..FF..~~....F...",
      "......~~..^^....",
      "....F.~~........",
      "......~~...FF..."
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [1, 7], [2, 5], [2, 6]],
    enemies: [["pikeman", 9, 5], ["pikeman", 9, 6], ["archer", 12, 4], ["crossbow", 13, 7], ["shieldbearer", 11, 5], ["brigand", 12, 9], ["archer", 14, 2]]
  },
  {
    id: "m2b", name: "The Drowned Chapel", biome: "swamp", objective: "rescue",
    objectiveText: "Reach the prisoner in the chapel ruins, then rout the cult.",
    brief: "OPTIONAL — A bell tolls under black water. Ember cultists hold a prisoner in the drowned chapel. Rescue her and the valley folk will remember.",
    weather: "fog", day: "dusk", enemyLevel: 2, node: { x: 20, y: 72 }, next: ["m3"], optional: true,
    reward: { gold: 200, materials: 12, loot: "rare" },
    ward: { name: "Prisoner Mira", x: 13, y: 5 },
    map: [
      "SS..SS....SS..SS",
      ".SS....FF....SS.",
      "....SS....oo....",
      "..S....SS..oo.S.",
      "....FF.....BB...",
      ".SS......o..o...",
      "....SS...oooo...",
      "..FF....SS......",
      ".....S......FF..",
      ".SS......SS.....",
      "....FF......SS..",
      "SS....SS....SS.."
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [1, 7], [2, 5], [2, 6]],
    enemies: [["cultist", 10, 4], ["cultist", 12, 7], ["brigand", 10, 6], ["hexer", 13, 3], ["wolf", 8, 8], ["wolf", 8, 3]]
  },
  {
    id: "m3", name: "Hold the Village Green", biome: "plains", objective: "defend",
    objectiveText: "Defend the village for 6 turns. Do not let enemies occupy the green (village tiles).",
    brief: "Raiders come at dusk for grain and horses. The villagers have nowhere to run. Neither, tonight, do you.",
    weather: "clear", day: "dusk", enemyLevel: 3, node: { x: 33, y: 50 }, next: ["m4"], optional: false,
    defendTurns: 6,
    reward: { gold: 260, materials: 10, loot: "rare" },
    map: [
      "....FF......FF..",
      "..FF....RR......",
      "........RR..H...",
      ".VVV....RR......",
      ".VVV.F..RR..BB..",
      ".VVV....RR......",
      "........RR..FF..",
      "..H.....RR......",
      "....FF..RR......",
      "........RR...F..",
      ".F......RR......",
      "....FF......FF.."
    ],
    deploy: [[4, 3], [4, 4], [4, 5], [5, 4], [3, 6], [5, 6]],
    enemies: [["brigand", 13, 3], ["brigand", 14, 5], ["archer", 14, 2], ["berserker", 13, 7], ["wolf", 12, 9], ["cutthroat", 13, 10], ["pikeman", 14, 8]],
    reinforcements: [{ turn: 3, units: [["brigand", 15, 4], ["archer", 15, 7], ["wolf", 15, 1]] },
                     { turn: 5, units: [["berserker", 15, 6], ["cutthroat", 15, 3]] }]
  },
  {
    id: "m4", name: "The Ash King's Toll", biome: "ashland", objective: "assassination",
    objectiveText: "Slay Varghul, the Ash King. His warband will scatter without him.",
    brief: "Varghul burned eight banners and wears their ash as a crown. He has come to collect the ninth. A choice awaits before the battle.",
    weather: "ember", day: "dusk", enemyLevel: 4, node: { x: 45, y: 34 }, next: ["m5", "m4b"], optional: false,
    boss: true, targetName: "Varghul",
    choice: {
      title: "Before the Battle",
      text: "Varghul offers parley: pay 200 gold and he will let the valley burn slower — or refuse and fight him at full fury, with the valley watching.",
      options: [
        { label: "Pay the toll (−200 gold)", effect: "pay200", result: "Varghul laughs and takes the gold. His men fight half-hearted — but the valley saw you pay." },
        { label: "Refuse. Raise the banner.", effect: "defy", result: "The valley folk cheer from the hills. Your heroes fight inspired (+ATK), and Varghul fights enraged." }
      ]
    },
    reward: { gold: 500, materials: 16, loot: "epic" },
    map: [
      "aa..aa....aa..aa",
      "..aa...oo....aa.",
      "....aa....BB....",
      ".oo.....aa......",
      ".....^^....H....",
      "..a......CC.....",
      ".....aa.CC..B...",
      "....H......aa...",
      "..aa....^^......",
      "......oo....aa..",
      ".aa......aa.....",
      "aa..aa....aa..aa"
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [1, 7], [2, 5], [2, 6]],
    enemies: [["boss_ashking", 12, 5], ["cultist", 11, 3], ["cultist", 11, 8], ["shieldbearer", 10, 5], ["berserker", 11, 6], ["archer", 14, 4], ["pyro_adept", 13, 8]]
  },
  {
    id: "m4b", name: "Ember Mines", biome: "ashland", objective: "survive",
    objectiveText: "Survive 7 turns in the collapsing mines. Barrels are your friends.",
    brief: "OPTIONAL — The old ember mines hold forge-grade ore and a nest of cultists. Hold the shaft while the miners escape.",
    weather: "ember", day: "night", enemyLevel: 4, node: { x: 45, y: 68 }, next: ["m5"], optional: true,
    defendTurns: 7,
    reward: { gold: 340, materials: 26, loot: "rare" },
    map: [
      "MMMM..MMMM..MMMM",
      "M....BB....BB..M",
      "M.oo......oo...M",
      "M....^^........M",
      "M..B......B....M",
      "M......CC......M",
      "M......CC......M",
      "M..B......B....M",
      "M....^^....^^..M",
      "M.oo......oo...M",
      "M....BB....BB..M",
      "MMMM..MMMM..MMMM"
    ],
    deploy: [[6, 5], [7, 5], [8, 5], [6, 6], [7, 6], [8, 6]],
    enemies: [["cultist", 3, 2], ["cultist", 12, 2], ["brigand", 3, 9], ["berserker", 12, 9], ["pyro_adept", 7, 1], ["cutthroat", 7, 10]],
    reinforcements: [{ turn: 3, units: [["cultist", 2, 5], ["brigand", 13, 6]] },
                     { turn: 5, units: [["pyro_adept", 13, 3], ["berserker", 2, 8]] }]
  },
  {
    id: "m5", name: "Escort of the Star-Reader", biome: "forest", objective: "escort",
    objectiveText: "Escort the Star-Reader to the eastern gate (red tile). She must survive.",
    brief: "The Star-Reader carries the map to the Ninth Seal in her memory. Every assassin in three kingdoms knows her face. Walk her through the pinewood.",
    weather: "fog", day: "dawn", enemyLevel: 5, node: { x: 56, y: 46 }, next: ["m6", "m10"], optional: false,
    ward: { name: "Star-Reader Odile", x: 2, y: 5, escort: true },
    reward: { gold: 380, materials: 14, loot: "rare" },
    map: [
      "TTTT..TTTT..TTTT",
      "T....FF....FF..T",
      "T.FF......H....T",
      "T....TTTT......T",
      "T.F..T....T.FF.T",
      "TRRRRRRRRRRRRRGT",
      "TRRRRRRRRRRRRRCT",
      "T.F..T....T....T",
      "T....TTTT..FF..T",
      "T.FF......H....T",
      "T....FF....FF..T",
      "TTTT..TTTT..TTTT"
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [1, 7], [2, 4], [2, 7]],
    enemies: [["assassin_e", 10, 3], ["cutthroat", 9, 8], ["archer", 12, 2], ["archer", 12, 9], ["wolf", 8, 5], ["hexer", 13, 6], ["cutthroat", 11, 5]]
  },
  {
    id: "m6", name: "The Sunken Causeway", biome: "swamp", objective: "capture",
    objectiveText: "Seize the causeway shrine (red tile) before the tide of undead rises.",
    brief: "The causeway crosses a drowned kingdom. The dead object to visitors. The shrine at its heart still holds Covenant light.",
    weather: "rain", day: "night", enemyLevel: 6, node: { x: 66, y: 30 }, next: ["m7", "m6b"], optional: false,
    reward: { gold: 430, materials: 18, loot: "epic" },
    map: [
      "SS~~SS..SS~~SS..",
      ".S~~S.SS..~~..SS",
      "....~~....~~....",
      "..SS~~.oo.~~.SS.",
      "....~~....~~....",
      ".RRRR=RRRR=RRRG.",
      ".RRRR=RRRR=RRRC.",
      "....~~....~~....",
      "..SS~~.oo.~~.SS.",
      "....~~....~~....",
      ".S~~S.SS..~~..SS",
      "SS~~SS..SS~~SS.."
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [1, 7], [2, 5], [2, 6]],
    enemies: [["skeleton", 9, 5], ["skeleton", 9, 6], ["wraith", 12, 4], ["acolyte", 13, 7], ["skeleton", 12, 5], ["hexer", 13, 3], ["wraith", 12, 8]]
  },
  {
    id: "m6b", name: "Bog of Whispers", biome: "swamp", objective: "rout",
    objectiveText: "Rout the bog shaman's warband.",
    brief: "OPTIONAL — Something in the bog is teaching the drowned to speak. Silence the lesson.",
    weather: "fog", day: "night", enemyLevel: 6, node: { x: 66, y: 64 }, next: ["m7"], optional: true,
    reward: { gold: 360, materials: 20, loot: "epic" },
    map: [
      "SS..SS....SS..SS",
      ".SS....FF....SS.",
      "....SS......SS..",
      "..S....^^.......",
      "....FF....BB....",
      ".SS......SS.....",
      "......SS....FF..",
      "..FF......SS....",
      ".....S......S...",
      ".SS....^^...SS..",
      "....FF......SS..",
      "SS..SS....SS..SS"
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [1, 7], [2, 5], [2, 6]],
    enemies: [["shaman", 13, 5], ["skeleton", 10, 4], ["skeleton", 11, 7], ["wraith", 10, 6], ["wolf", 9, 3], ["wolf", 9, 8], ["hexer", 12, 2]]
  },
  {
    id: "m7", name: "Winter Court", biome: "snow", objective: "assassination",
    objectiveText: "Break Seraphelle, the Frost Queen. Beware her ice shell and blizzard.",
    brief: "Seraphelle froze a river mid-flow to make a point. Her court of ice must melt before the Seal can be reached. She offers a choice, as queens do.",
    weather: "snow", day: "day", enemyLevel: 7, node: { x: 76, y: 42 }, next: ["m8"], optional: false,
    boss: true, targetName: "Seraphelle",
    choice: {
      title: "The Queen's Bargain",
      text: "Seraphelle offers safe passage — if you leave one hero's weapon as tribute (your best weapon is surrendered) — or fight her whole court on the ice.",
      options: [
        { label: "Surrender a weapon", effect: "tribute", result: "The ice parts. Her court stands down, but your finest blade stays frozen in her hall." },
        { label: "Fight the Winter Court", effect: "defy", result: "Seraphelle smiles like a glacier calving. The court advances across the ice." }
      ]
    },
    reward: { gold: 620, materials: 22, loot: "epic" },
    map: [
      "****************",
      "**TT**ii**TT****",
      "****ii****ii**T*",
      "*T**ii*CC*ii****",
      "****ii*CC*ii**T*",
      "**....ii....****",
      "**....ii....****",
      "*T**ii....ii****",
      "****ii*^^*ii**T*",
      "**TT**ii**TT****",
      "****************",
      "****************"
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [1, 7], [2, 5], [2, 6]],
    enemies: [["boss_frostqueen", 12, 5], ["frost_witch", 11, 3], ["frost_witch", 11, 8], ["knight", 10, 5], ["archer", 14, 2], ["wolf", 10, 8], ["shieldbearer", 11, 6]]
  },
  {
    id: "m8", name: "The Choir of Graves", biome: "ruins", objective: "defend",
    objectiveText: "Defend the Seal-stone for 7 turns while Morvain's choir sings the dead awake.",
    brief: "Morvain conducts an orchestra of graves. Hold the Seal-stone until dawn breaks the song — or silence the conductor early.",
    weather: "storm", day: "night", enemyLevel: 8, node: { x: 84, y: 26 }, next: ["m9", "m8b"], optional: false,
    defendTurns: 7, boss: true,
    reward: { gold: 700, materials: 26, loot: "legendary" },
    map: [
      "oo..oo....oo..oo",
      "..oo...^^....oo.",
      "....oo......BB..",
      ".^^.....oo......",
      ".....oo....H....",
      "..o......CC.....",
      ".....oo.CC..B...",
      "....H......oo...",
      "..oo....^^......",
      "......oo....oo..",
      ".oo......oo.....",
      "oo..oo....oo..oo"
    ],
    deploy: [[5, 4], [5, 5], [5, 6], [5, 7], [6, 5], [6, 6]],
    enemies: [["boss_lich", 13, 5], ["skeleton", 11, 4], ["skeleton", 11, 7], ["wraith", 12, 3], ["acolyte", 14, 8], ["hexer", 13, 9]],
    reinforcements: [{ turn: 3, units: [["skeleton", 15, 5], ["wraith", 15, 7]] },
                     { turn: 5, units: [["skeleton", 15, 3], ["skeleton", 15, 8], ["acolyte", 15, 6]] }]
  },
  {
    id: "m8b", name: "The Sunken Vault", biome: "ruins", objective: "capture",
    objectiveText: "Seize the vault heart (red tile). Traps and guardians abound.",
    brief: "OPTIONAL — Beneath the choir's graves lies a Covenant vault, sealed since the breaking. Its heart still beats with old light.",
    weather: "clear", day: "night", enemyLevel: 8, node: { x: 84, y: 60 }, next: ["m9"], optional: true,
    reward: { gold: 520, materials: 30, loot: "legendary" },
    map: [
      "MMMMMMMMMMMMMMMM",
      "M..oo..^^..oo..M",
      "M.^^..B..B..^^.M",
      "M....oo..oo....M",
      "M..B...CC...B..M",
      "M......CC..G...M",
      "M..^^..CC..C...M",
      "M....oo..oo....M",
      "M.^^..B..B..^^.M",
      "M..oo..^^..oo..M",
      "M......^^......M",
      "MMMMMMMMMMMMMMMM"
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [1, 7], [2, 5], [2, 6]],
    enemies: [["golem", 11, 5], ["skeleton", 9, 4], ["skeleton", 9, 7], ["wraith", 12, 3], ["hexer", 13, 8], ["knight", 10, 6]]
  },
  {
    id: "m9", name: "The Ninth Seal", biome: "ashland", objective: "assassination",
    objectiveText: "Destroy the Ninth Usurper and restore the Covenant — or claim its power.",
    brief: "Everything has led here: the broken seal, the stolen crown, the man who would be a god. How this ends depends on the choices you made on the road.",
    weather: "storm", day: "dusk", enemyLevel: 10, node: { x: 93, y: 42 }, next: [], optional: false,
    boss: true, targetName: "Usurper", finale: true,
    choice: {
      title: "The Seal's Question",
      text: "The Seal speaks in your own voice: 'Restore me, and the Covenant binds kings again. Or break me fully, and take my power for yourself.'",
      options: [
        { label: "Restore the Covenant", effect: "restore", result: "Your heroes fight with the light of nine oaths at their backs." },
        { label: "Claim the power", effect: "claim", result: "Power floods your veins. Your heroes fight stronger — and something in them changes." }
      ]
    },
    reward: { gold: 1200, materials: 40, loot: "legendary" },
    map: [
      "aa..ll....ll..aa",
      "..aa...oo....aa.",
      "....aa..BB..aa..",
      ".oo....ll.......",
      ".....^^....H....",
      "..a......CC.....",
      ".....aa.CC..B...",
      "....H...ll..aa..",
      "..aa....^^......",
      "......oo....aa..",
      ".aa...ll..aa....",
      "aa..aa....aa..aa"
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [1, 7], [2, 5], [2, 6]],
    enemies: [["boss_ninth", 12, 5], ["knight", 11, 4], ["knight", 11, 7], ["assassin_e", 10, 6], ["pyro_adept", 13, 3], ["frost_witch", 13, 8], ["acolyte", 14, 5], ["warlord", 11, 5]]
  },
  {
    id: "m10", name: "Desert of Glass", biome: "desert", objective: "escort",
    objectiveText: "Escort the water-bearer to the oasis gate (red tile).",
    brief: "OPTIONAL — A side road through glass dunes. The water-bearer knows where the old Covenant cisterns sleep.",
    weather: "clear", day: "day", enemyLevel: 5, node: { x: 56, y: 78 }, next: ["m6"], optional: true,
    ward: { name: "Water-Bearer Sef", x: 2, y: 5, escort: true },
    reward: { gold: 400, materials: 18, loot: "rare" },
    map: [
      "dddd..dddd..dddd",
      "d....oo....oo..d",
      "d.dd......H....d",
      "d....dddd......d",
      "d.d..d....d.dd.d",
      "dRRRRRRRRRRRRRGd",
      "dRRRRRRRRRRRRRCd",
      "d.d..d....d....d",
      "d....dddd..dd..d",
      "d.dd......H....d",
      "d....oo....oo..d",
      "dddd..dddd..dddd"
    ],
    deploy: [[1, 4], [1, 5], [1, 6], [1, 7], [2, 4], [2, 7]],
    enemies: [["harpy", 12, 2], ["harpy", 11, 9], ["archer", 13, 2], ["cutthroat", 12, 5], ["berserker", 12, 8], ["hexer", 13, 6]]
  }
];
DATA.missionById = {};
DATA.missions.forEach(function (m) { DATA.missionById[m.id] = m; });

/* biome palettes for parallax backgrounds */
DATA.biomes = {
  plains:  { sky: ["#8ec9e8", "#d8ecc8"], far: "#7a9a6a", near: "#55703f", label: "Verdant Plains" },
  river:   { sky: ["#7fb2d9", "#cfe4ee"], far: "#5a7a8a", near: "#3f5c4a", label: "Riverlands" },
  swamp:   { sky: ["#6a7a5c", "#a8b08a"], far: "#4a5c3c", near: "#33402a", label: "The Drowned Fens" },
  ashland: { sky: ["#8a4a3a", "#d98a5c"], far: "#5c3428", near: "#3a2018", label: "Ashlands" },
  forest:  { sky: ["#5c8a6a", "#b8d8b0"], far: "#3f6b45", near: "#26432c", label: "Pinewood" },
  snow:    { sky: ["#a8c8e8", "#eef4fb"], far: "#7a9ab8", near: "#4a6a8a", label: "Winter Court" },
  ruins:   { sky: ["#4a4460", "#8a7a9a"], far: "#3a3450", near: "#241f38", label: "Grave Ruins" },
  desert:  { sky: ["#e8c88a", "#f7e8c0"], far: "#c9a35c", near: "#9a7a3c", label: "Glass Desert" }
};

/* flavor lines for the combat log / title screen */
DATA.flavor = [
  "Nine banners. One covenant. No surrender.",
  "The road remembers every oath sworn upon it.",
  "Kings broke the Covenant. Heroes will mend it.",
  "Hold the line. The dawn is a promise, not a hope.",
  "Every scar is a verse. Every victory, a chorus."
];
