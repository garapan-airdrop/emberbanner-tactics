// Emberbanner data: terrain rules, hero classes, enemy types and the three missions.
// Everything the tactics rules read lives here so balance changes touch one file.

export const COLS = 12;
export const ROWS = 9;

// Terrain keyed by the map characters used in MISSIONS below.
// cost: movement points to enter (Infinity = impassable). cover: hit-chance penalty
// for anyone shooting into the tile. high: high ground bonus for the unit standing there.
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, cover: 0, high: false },
  'F': { name: 'Emberwood', cost: 2, cover: 25, high: false },
  '~': { name: 'River', cost: Infinity, cover: 0, high: false },
  '=': { name: 'The Ford', cost: 1, cover: 0, high: false },
  '^': { name: 'High Ground', cost: 2, cover: 10, high: true },
  'R': { name: 'Ruins', cost: 2, cover: 20, high: false },
  'S': { name: 'Standing Stones', cost: Infinity, cover: 0, high: false },
};

// The five heroes of the Emberbanner. Each has a basic attack plus two abilities.
// Ability kinds understood by combat.js logic in main.js:
//   strike (bonus damage, optional knockback), aoe (blast a tile + neighbours),
//   heal (restore an ally), buff (raise an ally's damage), guard (shield self+allies),
//   rally (extra movement for nearby allies), dash (extra movement for self).
export const HEROES = [
  {
    id: 'knight', name: 'Ser Branna', cls: 'Banner Knight', glyph: 'BK',
    hp: 34, mp: 10, move: 4, range: 1, dmg: 9, speed: 6, color: '#e8b34b', dark: '#8a5a1d',
    blurb: 'Tank. Adjacent allies deal +2 damage under her banner.',
    abilities: [
      { id: 'slam', name: 'Shield Slam', key: '1', kind: 'strike', range: 1, bonus: 3, knock: 1, cd: 2, cost: 3, desc: 'Heavy blow, knocks the foe back 1 tile.' },
      { id: 'rally', name: 'Rally Cry', key: '2', kind: 'rally', range: 2, amount: 2, cd: 3, cost: 4, desc: 'Allies within 2 tiles gain +2 movement.' },
    ],
  },
  {
    id: 'archer', name: 'Tilo Fen', cls: 'Ember Archer', glyph: 'EA',
    hp: 22, mp: 10, move: 4, range: 3, dmg: 7, speed: 9, color: '#7fc46a', dark: '#3d6b2e',
    blurb: 'Long bow. Deadliest from high ground and forest edge.',
    abilities: [
      { id: 'volley', name: 'Ember Volley', key: '1', kind: 'aoe', range: 3, bonus: 1, cd: 3, cost: 5, desc: 'Rain fire on a tile and its neighbours.' },
      { id: 'pierce', name: 'Piercing Shot', key: '2', kind: 'strike', range: 4, bonus: 4, pierce: true, cd: 2, cost: 4, desc: 'Range 4, ignores cover.' },
    ],
  },
  {
    id: 'warden', name: 'Mara Quill', cls: 'Ford Warden', glyph: 'FW',
    hp: 28, mp: 10, move: 5, range: 2, dmg: 8, speed: 7, color: '#5aa7c7', dark: '#2c5a73',
    blurb: 'Spear reach 2. Owns chokepoints like the ford.',
    abilities: [
      { id: 'impale', name: 'Impale', key: '1', kind: 'strike', range: 2, bonus: 5, cd: 2, cost: 4, desc: 'Brutal spear thrust at reach 2.' },
      { id: 'guard', name: 'Ford Guard', key: '2', kind: 'guard', range: 0, amount: 8, cd: 3, cost: 4, desc: 'Shield self and adjacent allies for 8.' },
    ],
  },
  {
    id: 'cleric', name: 'Pell Aurel', cls: 'Lantern Cleric', glyph: 'LC',
    hp: 24, mp: 14, move: 4, range: 2, dmg: 5, speed: 5, color: '#f2e3b3', dark: '#9a8438',
    blurb: 'Healer. His lantern also blesses blades.',
    abilities: [
      { id: 'heal', name: 'Lantern Mend', key: '1', kind: 'heal', range: 3, amount: 12, cd: 1, cost: 4, desc: 'Restore 12 HP to an ally within 3.' },
      { id: 'bless', name: 'Ember Blessing', key: '2', kind: 'buff', range: 3, amount: 4, cd: 3, cost: 4, desc: 'Ally deals +4 damage for 2 rounds.' },
    ],
  },
  {
    id: 'mage', name: 'Sable Rook', cls: 'Spark Mage', glyph: 'SM',
    hp: 20, mp: 14, move: 4, range: 3, dmg: 8, speed: 8, color: '#b07fd4', dark: '#5f3d80',
    blurb: 'Glass cannon. Area sparks, slippery feet.',
    abilities: [
      { id: 'nova', name: 'Ember Nova', key: '1', kind: 'aoe', range: 3, bonus: 3, cd: 3, cost: 6, desc: 'Blast a tile and its neighbours hard.' },
      { id: 'dash', name: 'Spark Dash', key: '2', kind: 'dash', range: 0, amount: 3, cd: 2, cost: 3, desc: 'Gain +3 movement right now.' },
    ],
  },
];

// Enemy kinds the AI drives. intent text is shown on hover / in the turn order bar.
export const ENEMIES = {
  raider:  { cls: 'Ash Raider', glyph: 'AR', hp: 18, move: 4, range: 1, dmg: 6, speed: 6, color: '#c65b4a', dark: '#6e2b20', intent: 'Charges the nearest hero' },
  bowman:  { cls: 'Cinder Bowman', glyph: 'CB', hp: 15, move: 4, range: 3, dmg: 5, speed: 7, color: '#d98a4b', dark: '#7a451c', intent: 'Shoots the weakest hero in range' },
  brute:   { cls: 'Ford Brute', glyph: 'FB', hp: 34, move: 3, range: 1, dmg: 10, speed: 4, color: '#a03d3d', dark: '#571d1d', intent: 'Smashes whoever blocks the ford' },
  hexer:   { cls: 'Smoke Hexer', glyph: 'SH', hp: 16, move: 4, range: 3, dmg: 7, speed: 8, color: '#8a6fc9', dark: '#463366', intent: 'Hexes heroes from cover' },
  warlord: { cls: 'Karg the Ashen', glyph: 'KA', hp: 58, move: 4, range: 1, dmg: 12, speed: 7, color: '#e03a2f', dark: '#5c130d', intent: 'BOSS — cleaves, and novas when surrounded', boss: true },
};

// Three missions: same ford valley, three different problems.
// Map rows are 12 wide, 9 tall. heroes/enemies are [kindOrHeroIndex, col, row].
export const MISSIONS = [
  {
    name: 'Mission 1 — First Crossing',
    objective: 'Defeat every raider crossing the ford.',
    kind: 'rout', rounds: 0,
    map: [
      '..F....~~.F.',
      '.F..^..~~...',
      '....^..~~.R.',
      '..F....==...',
      '.......==.F.',
      '.R.....~~...',
      '...F...~~.^.',
      '..^....~~...',
      '.F....F~~.R.',
    ],
    heroes: [[0, 2, 4], [1, 1, 2], [2, 4, 4], [3, 1, 6], [4, 2, 7]],
    enemies: [['raider', 9, 3], ['raider', 10, 5], ['bowman', 11, 2], ['raider', 9, 6], ['hexer', 11, 7]],
  },
  {
    name: 'Mission 2 — Hold the Ford',
    objective: 'Hold the ford: survive 5 rounds. The banner must not fall.',
    kind: 'hold', rounds: 5,
    map: [
      '.F...F~~..F.',
      '...^..~~.R..',
      '.R....~~....',
      '..F...==..F.',
      '......==....',
      '.^....==..R.',
      '....F.~~....',
      '.F....~~.^..',
      '...R..~~..F.',
    ],
    heroes: [[0, 5, 4], [1, 3, 2], [2, 5, 5], [3, 2, 4], [4, 3, 6]],
    enemies: [['raider', 10, 3], ['brute', 11, 4], ['bowman', 11, 1], ['raider', 10, 6], ['hexer', 11, 7], ['raider', 9, 4]],
  },
  {
    name: 'Mission 3 — Karg the Ashen',
    objective: 'Slay Karg the Ashen, warlord of the cinder host.',
    kind: 'boss', rounds: 0,
    map: [
      'F..S...~~.F.',
      '..^....~~R..',
      '.R..F..~~...',
      '....^..==.F.',
      '..F....==...',
      '.....F.~~.R.',
      '.^.....~~...',
      '...R.F.~~.^.',
      '.F..S..~~...',
    ],
    heroes: [[0, 2, 4], [1, 1, 1], [2, 4, 4], [3, 1, 6], [4, 2, 8]],
    enemies: [['warlord', 10, 4], ['brute', 9, 3], ['bowman', 11, 2], ['hexer', 11, 6], ['raider', 9, 6], ['raider', 10, 7]],
  },
];
