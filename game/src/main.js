// Emberbanner: Hold the Ford — game state, turn flow, combat resolution, enemy AI,
// input (mouse + keyboard), staged screenshot scenes and the headless test hook.
// Rendering lives in render.js, balance in data.js, board maths in board.js.

import { COLS, ROWS, TERRAIN, HEROES, ENEMIES, MISSIONS } from './data.js';
import { key, manhattan, reachableTiles, pathTo, tilesInRange, blastTiles, makeRng, terrainAt } from './board.js';
import { drawFrame, TILE, OX, OY } from './render.js';
import { SoundBank } from './audio.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new SoundBank();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = {
  screen: 'title', paused: false, missionIndex: 0, mission: MISSIONS[0],
  units: [], titleHeroes: [], selected: null, hover: null, hoverUnit: null,
  cursor: { x: 2, y: 4 }, mouse: null, reach: new Map(), targets: new Set(),
  abilityTiles: new Set(), abilityMode: null, blastPreview: null, pathPreview: null,
  forecast: null, log: [], floaters: [], particles: [], projectiles: [],
  round: 1, phase: 'player', busy: false, shake: 0, time: 0, banner: null,
  stats: { rounds: 1, kills: 0, dealt: 0, taken: 0 }, grade: 'S',
  canUndo: false, undoPos: null, muted: false, ui: {},
  rng: makeRng(Number(params.get('seed') || 7)),
};
let nextId = 1;

// ---------- setup ----------
function makeUnit(side, kind, x, y) {
  const base = side === 'hero' ? HEROES[kind] : ENEMIES[kind];
  return {
    id: nextId++, side, kind: side === 'hero' ? base.id : kind,
    name: side === 'hero' ? base.name : base.cls, cls: base.cls, glyph: base.glyph,
    x, y, px: x * TILE + TILE / 2, py: y * TILE + TILE / 2,
    hp: base.hp, maxHp: base.hp, mp: base.mp || 0, maxMp: base.mp || 0,
    move: base.move, range: base.range, dmg: base.dmg, speed: base.speed,
    color: base.color, dark: base.dark, blurb: base.blurb || '', intent: base.intent || '',
    abilities: base.abilities || [], cds: {}, moved: false, acted: false,
    shield: 0, buff: 0, flash: 0, dead: false, boss: !!base.boss,
  };
}

function startMission(index) {
  state.missionIndex = index;
  state.mission = MISSIONS[index];
  state.units = [
    ...state.mission.heroes.map(([h, x, y]) => makeUnit('hero', h, x, y)),
    ...state.mission.enemies.map(([k, x, y]) => makeUnit('enemy', k, x, y)),
  ];
  state.screen = 'battle';
  state.paused = false;
  state.round = 1;
  state.phase = 'player';
  state.busy = false;
  state.selected = null;
  state.abilityMode = null;
  state.stats = { rounds: 1, kills: 0, dealt: 0, taken: 0 };
  state.log = [state.mission.name, state.mission.objective];
  state.floaters = []; state.particles = []; state.projectiles = [];
  showBanner('ROUND 1 — YOUR TURN');
  selectUnit(state.units.find((u) => u.side === 'hero'));
  announce(state.mission.name + '. ' + state.mission.objective);
}

function announce(msg) { statusEl.textContent = msg; }
function showBanner(text) { state.banner = { text, until: state.time + 1500 }; }
function logLine(msg) { state.log.push(msg); if (state.log.length > 30) state.log.shift(); }
const alive = (side) => state.units.filter((u) => u.side === side && !u.dead);
const unitAt = (x, y) => state.units.find((u) => !u.dead && u.x === x && u.y === y);
const occupiedSet = (except) => new Set(
  state.units.filter((u) => !u.dead && u !== except).map((u) => key(u.x, u.y)));

// ---------- selection & overlays ----------
function selectUnit(u) {
  state.selected = u || null;
  state.abilityMode = null;
  state.canUndo = false;
  if (u) { state.cursor = { x: u.x, y: u.y }; sound.select(); }
  refreshOverlays();
}

function refreshOverlays() {
  state.reach = new Map();
  state.targets = new Set();
  state.abilityTiles = new Set();
  state.blastPreview = null;
  state.pathPreview = null;
  const u = state.selected;
  if (!u || u.dead || u.side !== 'hero' || state.phase !== 'player' || state.screen !== 'battle') {
    updateForecast();
    return;
  }
  if (!u.moved && !state.abilityMode) {
    state.reach = reachableTiles(state.mission, u, u.move + (u.extraMove || 0), occupiedSet(u));
  }
  if (!u.acted && !state.abilityMode) {
    for (const t of tilesInRange(u.x, u.y, u.range)) {
      const foe = unitAt(t.x, t.y);
      if (foe && foe.side === 'enemy') state.targets.add(key(t.x, t.y));
    }
  }
  if (state.abilityMode && !u.acted) {
    for (const t of tilesInRange(u.x, u.y, state.abilityMode.range)) {
      state.abilityTiles.add(key(t.x, t.y));
    }
  }
  updateForecast();
}

// Damage & hit-chance forecast: the exact numbers the attack will roll against,
// with the reasons spelled out (cover, high ground, banner aura, blessing).
function forecastFor(attacker, defender, ability) {
  const reasons = [];
  let dmg = attacker.dmg + (attacker.buff ? 4 : 0) + (ability ? ability.bonus || 0 : 0);
  if (attacker.buff) reasons.push('blessing +4');
  const knight = alive('hero').find((h) => h.kind === 'knight');
  if (attacker.side === 'hero' && knight && attacker !== knight &&
      manhattan(attacker.x, attacker.y, knight.x, knight.y) === 1) {
    dmg += 2; reasons.push('banner aura +2');
  }
  const atkTerrain = terrainAt(state.mission, attacker.x, attacker.y);
  const defTerrain = terrainAt(state.mission, defender.x, defender.y);
  let hit = 92;
  if (atkTerrain.high) { dmg += 2; hit += 10; reasons.push('high ground +2 dmg'); }
  if (defTerrain.cover && !(ability && ability.pierce)) {
    hit -= defTerrain.cover;
    reasons.push(defTerrain.name.toLowerCase() + ' cover −' + defTerrain.cover + '%');
  }
  if (ability && ability.pierce) reasons.push('pierces cover');
  hit = Math.max(35, Math.min(98, hit));
  return { dmg, hit, reasons };
}

function updateForecast() {
  state.forecast = null;
  const u = state.selected;
  if (!u || u.side !== 'hero' || !state.hoverUnit || state.hoverUnit.side !== 'enemy') return;
  const foe = state.hoverUnit;
  const ab = state.abilityMode && state.abilityMode.kind === 'strike' ? state.abilityMode : null;
  const range = ab ? ab.range : u.range;
  if (manhattan(u.x, u.y, foe.x, foe.y) > range) return;
  const f = forecastFor(u, foe, ab);
  state.forecast = {
    title: u.name + ' → ' + foe.cls + ':  ' + f.dmg + ' dmg · ' + f.hit + '% hit' +
      (f.dmg >= foe.hp + foe.shield ? '  ·  LETHAL' : ''),
    detail: (f.reasons.length ? f.reasons.join(' · ') : 'clear shot, no cover') +
      '  ·  foe HP ' + foe.hp + '/' + foe.maxHp + (foe.shield ? ' +' + foe.shield + ' shield' : ''),
  };
}

// ---------- effects ----------
function floater(x, y, text, color, size) {
  state.floaters.push({ x: OX + x * TILE + 30, y: OY + y * TILE + 6, text, color, size: size || 21, life: 1150 });
}
function burst(x, y, color, n, speed) {
  for (let i = 0; i < (n || 14); i++) {
    const a = state.rng() * Math.PI * 2, v = (0.4 + state.rng()) * (speed || 90);
    state.particles.push({
      x: OX + x * TILE + 30, y: OY + y * TILE + 30,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      size: 2 + state.rng() * 3, color, life: 520, maxLife: 520,
    });
  }
}
async function projectile(from, to, color) {
  const p = {
    x: OX + from.x * TILE + 30, y: OY + from.y * TILE + 22, vx: 0, vy: 0, color,
  };
  const tx = OX + to.x * TILE + 30, ty = OY + to.y * TILE + 24;
  p.vx = (tx - p.x) * 4.4; p.vy = (ty - p.y) * 4.4;
  state.projectiles.push(p);
  const steps = 13;
  for (let i = 1; i <= steps; i++) {
    p.x += (tx - p.x) / (steps - i + 1);
    p.y += (ty - p.y) / (steps - i + 1) - Math.sin(i / steps * Math.PI) * 2.2;
    await sleep(17);
  }
  state.projectiles = state.projectiles.filter((q) => q !== p);
}

// ---------- combat resolution ----------
function applyDamage(target, amount, source) {
  let left = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, left);
    target.shield -= absorbed; left -= absorbed;
    if (absorbed) floater(target.x, target.y, 'shield −' + absorbed, '#9fd4f2', 15);
  }
  target.hp -= left;
  target.flash = 0.9;
  if (source && source.side === 'hero') state.stats.dealt += amount;
  if (target.side === 'hero') state.stats.taken += amount;
  if (target.hp <= 0 && !target.dead) {
    target.hp = 0; target.dead = true;
    burst(target.x, target.y, target.color, 26, 130);
    floater(target.x, target.y, 'DEFEATED', '#ffd9a0', 19);
    logLine(target.name + ' is defeated!');
    sound.death();
    if (target.side === 'enemy') state.stats.kills++;
    if (state.selected === target) state.selected = null;
  }
  return left;
}

async function resolveAttack(attacker, defender, ability) {
  const f = forecastFor(attacker, defender, ability);
  const ranged = manhattan(attacker.x, attacker.y, defender.x, defender.y) > 1;
  if (ranged) { sound.bow(); await projectile(attacker, defender, attacker.color); }
  else sound.sword();
  const roll = state.rng() * 100;
  if (roll > f.hit) {
    floater(defender.x, defender.y, 'MISS', '#e8e0cc', 20);
    const why = f.reasons.find((r) => r.includes('cover'));
    logLine(attacker.name + ' misses ' + defender.cls + (why ? ' — ' + why : ' — the shot goes wide') + '.');
    sound.miss();
    await sleep(260);
    return false;
  }
  const variance = Math.floor(state.rng() * 4) - 1; // −1..+2
  const total = Math.max(1, f.dmg + variance);
  applyDamage(defender, total, attacker);
  floater(defender.x, defender.y, '−' + total, defender.side === 'enemy' ? '#ffb35c' : '#ff8a7a', 24);
  burst(defender.x, defender.y, '#ffb35c', 12, 90);
  state.shake = Math.max(state.shake, defender.boss ? 7 : 4);
  sound.hit();
  logLine(attacker.name + (ability ? ' uses ' + ability.name + ' on ' : ' hits ') +
    defender.cls + ' for ' + total + (f.reasons.length ? ' (' + f.reasons.join(', ') + ')' : '') + '.');
  if (ability && ability.knock && !defender.dead) {
    const dx = Math.sign(defender.x - attacker.x), dy = Math.sign(defender.y - attacker.y);
    const nx = defender.x + dx, ny = defender.y + dy;
    if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS &&
        isFinite(terrainAt(state.mission, nx, ny).cost) && !unitAt(nx, ny)) {
      defender.x = nx; defender.y = ny;
      defender.px = nx * TILE + 30; defender.py = ny * TILE + 30;
      floater(nx, ny, 'KNOCKED BACK', '#ffe9a0', 15);
      logLine(defender.cls + ' is slammed back a tile!');
    }
  }
  await sleep(320);
  return true;
}

async function resolveBlast(caster, tx, ty, ability) {
  sound.blast();
  await projectile(caster, { x: tx, y: ty }, '#ff9a3d');
  state.shake = Math.max(state.shake, 8);
  for (const t of blastTiles(tx, ty)) {
    burst(t.x, t.y, '#ff9a3d', 16, 120);
    burst(t.x, t.y, '#ffd9a0', 8, 70);
    const victim = unitAt(t.x, t.y);
    if (victim && victim !== caster) {
      const dmg = Math.max(1, caster.dmg + (ability.bonus || 0) - (t.x === tx && t.y === ty ? 0 : 2));
      applyDamage(victim, dmg, caster);
      floater(t.x, t.y, '−' + dmg, '#ffb35c', 22);
    }
  }
  logLine(caster.name + ' unleashes ' + ability.name + '!');
  await sleep(420);
}

// ---------- movement ----------
async function slideAlong(unit, path) {
  for (const step of path) {
    const fromPx = unit.px, fromPy = unit.py;
    const toPx = step.x * TILE + 30, toPy = step.y * TILE + 30;
    for (let i = 1; i <= 6; i++) {
      unit.px = fromPx + (toPx - fromPx) * i / 6;
      unit.py = fromPy + (toPy - fromPy) * i / 6 - Math.sin(i / 6 * Math.PI) * 4;
      await sleep(21);
    }
    unit.x = step.x; unit.y = step.y;
    unit.px = toPx; unit.py = toPy;
    sound.stepSfx();
  }
}

async function moveSelectedTo(tx, ty) {
  const u = state.selected;
  const path = pathTo(state.reach, u, tx, ty);
  if (!path.length) return;
  state.busy = true;
  state.undoPos = { x: u.x, y: u.y };
  state.canUndo = true;
  await slideAlong(u, path);
  u.moved = true;
  u.extraMove = 0;
  logLine(u.name + ' moves to ' + terrainAt(state.mission, tx, ty).name + '.');
  state.busy = false;
  refreshOverlays();
  maybeAutoAdvance(u);
}

function finishUnit(u) {
  u.acted = true;
  u.moved = true;
  state.abilityMode = null;
  state.canUndo = false;
  refreshOverlays();
  maybeAutoAdvance(u);
  checkEnd();
}

function maybeAutoAdvance(u) {
  if (state.screen !== 'battle' || state.phase !== 'player') return;
  if (u.moved && u.acted) {
    const next = alive('hero').find((h) => !h.acted);
    if (next) selectUnit(next);
    else { state.selected = u; refreshOverlays(); }
  }
}

// ---------- abilities ----------
function armAbility(index) {
  const u = state.selected;
  if (!u || u.side !== 'hero' || u.acted || state.phase !== 'player' || state.busy) return;
  const ab = u.abilities[index];
  if (!ab || (u.cds[ab.id] || 0) > 0 || u.mp < ab.cost) return;
  if (ab.kind === 'guard' || ab.kind === 'dash' || ab.kind === 'rally') {
    useSelfAbility(u, ab);
    return;
  }
  state.abilityMode = state.abilityMode === ab ? null : ab;
  sound.select();
  logLine(state.abilityMode ? ab.name + ': choose a ' + (ab.kind === 'aoe' ? 'tile to blast' : 'target') + '.' : 'Ability cancelled.');
  refreshOverlays();
}

async function useSelfAbility(u, ab) {
  state.busy = true;
  u.mp -= ab.cost;
  u.cds[ab.id] = ab.cd;
  if (ab.kind === 'guard') {
    sound.shield();
    for (const h of alive('hero')) {
      if (manhattan(h.x, h.y, u.x, u.y) <= 1) {
        h.shield += ab.amount;
        floater(h.x, h.y, '+' + ab.amount + ' shield', '#9fd4f2', 16);
        burst(h.x, h.y, '#9fd4f2', 8, 60);
      }
    }
    logLine(u.name + ' raises the Ford Guard — shields up!');
  } else if (ab.kind === 'dash') {
    sound.bow();
    u.extraMove = (u.extraMove || 0) + ab.amount;
    u.moved = false;
    floater(u.x, u.y, '+' + ab.amount + ' MOVE', '#d7aaff', 17);
    logLine(u.name + ' spark-dashes — extra movement!');
  } else if (ab.kind === 'rally') {
    sound.horn();
    for (const h of alive('hero')) {
      if (h !== u && manhattan(h.x, h.y, u.x, u.y) <= ab.range && !h.acted) {
        h.extraMove = (h.extraMove || 0) + ab.amount;
        h.moved = false;
        floater(h.x, h.y, '+' + ab.amount + ' MOVE', '#ffe9a0', 16);
      }
    }
    logLine(u.name + ' sounds the Rally Cry!');
  }
  await sleep(300);
  state.busy = false;
  if (ab.kind !== 'dash') finishUnit(u); else refreshOverlays();
  checkEnd();
}

async function useTargetedAbility(u, ab, tx, ty) {
  const target = unitAt(tx, ty);
  if (ab.kind === 'strike' && (!target || target.side !== 'enemy')) return;
  if ((ab.kind === 'heal' || ab.kind === 'buff') && (!target || target.side !== 'hero')) return;
  state.busy = true;
  u.mp -= ab.cost;
  u.cds[ab.id] = ab.cd;
  state.abilityMode = null;
  if (ab.kind === 'strike') await resolveAttack(u, target, ab);
  else if (ab.kind === 'aoe') await resolveBlast(u, tx, ty, ab);
  else if (ab.kind === 'heal') {
    sound.heal();
    const healed = Math.min(ab.amount, target.maxHp - target.hp);
    target.hp += healed;
    floater(tx, ty, '+' + healed + ' HP', '#a8e88a', 21);
    burst(tx, ty, '#a8e88a', 14, 60);
    logLine(u.name + ' mends ' + target.name + ' for ' + healed + ' HP.');
    await sleep(340);
  } else if (ab.kind === 'buff') {
    sound.shield();
    target.buff = 2;
    floater(tx, ty, 'ATK +4', GOLD_FALLBACK, 19);
    burst(tx, ty, '#ffe9a0', 12, 60);
    logLine(u.name + ' blesses ' + target.name + ' (+4 damage, 2 rounds).');
    await sleep(340);
  }
  state.busy = false;
  finishUnit(u);
}
const GOLD_FALLBACK = '#e8b34b';

// ---------- enemy AI ----------
// Each foe scores every tile it can reach: a tile it can attack from is worth the
// expected damage (kills first, weakest hero preferred); otherwise it advances on
// the nearest hero, favouring cover and high ground. Ranged foes avoid adjacency.
function planEnemyMove(foe) {
  const reach = reachableTiles(state.mission, foe, foe.move, occupiedSet(foe));
  const options = [{ x: foe.x, y: foe.y, cost: 0 }, ...reach.values()];
  const heroes = alive('hero');
  let best = null;
  for (const tile of options) {
    const terrain = terrainAt(state.mission, tile.x, tile.y);
    let score = terrain.cover * 0.12 + (terrain.high ? 3 : 0) - tile.cost * 0.2;
    let target = null;
    for (const h of heroes) {
      const d = manhattan(tile.x, tile.y, h.x, h.y);
      if (d <= foe.range) {
        const expected = foe.dmg * 0.85;
        let s = 60 + expected * 3 + (h.hp <= foe.dmg ? 80 : 0) + (30 - h.hp);
        if (foe.range > 1 && d === 1) s -= 18;
        if (s > score) { score = s; target = h; }
      }
    }
    if (!target) {
      const nearest = Math.min(...heroes.map((h) => manhattan(tile.x, tile.y, h.x, h.y)));
      score += -nearest * 6;
    }
    if (!best || score > best.score) best = { tile, target, score, reach };
  }
  return best;
}

async function runEnemyPhase() {
  state.phase = 'enemy';
  state.abilityMode = null;
  showBanner('ENEMY TURN');
  sound.enemyHorn();
  logLine('— The cinder host moves —');
  refreshOverlays();
  await sleep(650);
  for (const foe of alive('enemy')) {
    if (state.screen !== 'battle' || !alive('hero').length) break;
    if (foe.dead) continue;
    state.selected = foe;
    refreshOverlays();
    // Boss nova when surrounded.
    const adjacent = alive('hero').filter((h) => manhattan(h.x, h.y, foe.x, foe.y) === 1);
    if (foe.boss && adjacent.length >= 2) {
      sound.blast(); state.shake = 9;
      for (const h of adjacent) {
        applyDamage(h, 8, foe);
        floater(h.x, h.y, '−8 NOVA', '#ff8a7a', 20);
        burst(h.x, h.y, '#ff7a3d', 16, 110);
      }
      logLine('Karg the Ashen erupts in an ember nova!');
      await sleep(520);
      continue;
    }
    const plan = planEnemyMove(foe);
    if (plan.tile.x !== foe.x || plan.tile.y !== foe.y) {
      const path = pathTo(plan.reach, foe, plan.tile.x, plan.tile.y);
      if (path.length) await slideAlong(foe, path);
    }
    const inRange = alive('hero').filter((h) => manhattan(foe.x, foe.y, h.x, h.y) <= foe.range);
    if (inRange.length) {
      inRange.sort((a, b) => a.hp - b.hp);
      await resolveAttack(foe, inRange[0], null);
    } else {
      logLine(foe.cls + ' advances on the ford.');
      await sleep(180);
    }
    if (checkEnd()) return;
  }
  // New round.
  state.round++;
  state.stats.rounds = state.round;
  if (state.mission.kind === 'hold' && state.round > state.mission.rounds) {
    winMission('The ford held for ' + state.mission.rounds + ' rounds!');
    return;
  }
  state.phase = 'player';
  for (const h of alive('hero')) {
    h.moved = false; h.acted = false; h.extraMove = 0;
    h.mp = Math.min(h.maxMp, h.mp + 3);
    if (h.buff > 0) h.buff--;
    for (const id of Object.keys(h.cds)) if (h.cds[id] > 0) h.cds[id]--;
  }
  showBanner('ROUND ' + state.round + ' — YOUR TURN');
  sound.horn();
  logLine('— Round ' + state.round + ': your turn —');
  const first = alive('hero')[0];
  if (first) selectUnit(first);
  checkEnd();
}

async function endTurn() {
  if (state.screen !== 'battle' || state.phase !== 'player' || state.busy) return;
  state.busy = true;
  await runEnemyPhase();
  state.busy = false;
}

// ---------- win / lose ----------
function computeGrade() {
  const standing = alive('hero').length;
  const hpFrac = alive('hero').reduce((s, h) => s + h.hp / h.maxHp, 0) / 5;
  const score = standing * 18 + hpFrac * 40 - Math.max(0, state.round - 4) * 4;
  return score >= 92 ? 'S' : score >= 74 ? 'A' : score >= 54 ? 'B' : 'C';
}
function winMission(why) {
  if (state.screen !== 'battle') return true;
  state.grade = computeGrade();
  state.screen = 'victory';
  logLine(why || 'Victory!');
  sound.victory();
  announce('Victory, grade ' + state.grade);
  return true;
}
function checkEnd() {
  if (state.screen !== 'battle') return true;
  if (!alive('hero').length) {
    state.screen = 'defeat';
    sound.defeat();
    announce('Defeat. The banner falls.');
    return true;
  }
  if (state.mission.kind === 'boss' && !alive('enemy').some((u) => u.boss)) {
    return winMission('Karg the Ashen has fallen!');
  }
  if (!alive('enemy').length) return winMission('Every foe defeated — the ford is ours!');
  return false;
}

// ---------- input ----------
function canvasPoint(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - rect.left) / rect.width * 1280,
    y: (ev.clientY - rect.top) / rect.height * 720,
  };
}
function tileAtPoint(p) {
  const x = Math.floor((p.x - OX) / TILE), y = Math.floor((p.y - OY) / TILE);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}
function buttonAt(p) {
  for (const [id, r] of Object.entries(state.ui)) {
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return id;
  }
  return null;
}

async function clickTile(x, y) {
  if (state.screen !== 'battle' || state.phase !== 'player' || state.busy || state.paused) return;
  const clicked = unitAt(x, y);
  const u = state.selected;
  if (state.abilityMode && u && state.abilityTiles.has(key(x, y))) {
    await useTargetedAbility(u, state.abilityMode, x, y);
    return;
  }
  if (clicked && clicked.side === 'hero') { selectUnit(clicked); return; }
  if (!u || u.side !== 'hero' || u.acted) {
    if (clicked) { state.selected = clicked; refreshOverlays(); }
    return;
  }
  if (clicked && clicked.side === 'enemy' && state.targets.has(key(x, y))) {
    state.busy = true;
    await resolveAttack(u, clicked, null);
    state.busy = false;
    finishUnit(u);
    return;
  }
  if (state.reach.has(key(x, y))) { await moveSelectedTo(x, y); return; }
  if (clicked) { state.selected = clicked; refreshOverlays(); }
}

function pressButton(id) {
  sound.ensure();
  if (id === 'start') startMission(state.missionIndex);
  else if (id.startsWith('mission')) { state.missionIndex = Number(id.slice(7)) - 1; state.mission = MISSIONS[state.missionIndex]; }
  else if (id === 'endTurn') endTurn();
  else if (id === 'ability0') armAbility(0);
  else if (id === 'ability1') armAbility(1);
  else if (id === 'wait' && state.selected) finishUnit(state.selected);
  else if (id === 'undo' && state.selected && state.canUndo && state.undoPos) {
    const u = state.selected;
    u.x = state.undoPos.x; u.y = state.undoPos.y;
    u.px = u.x * TILE + 30; u.py = u.y * TILE + 30;
    u.moved = false; state.canUndo = false;
    logLine(u.name + ' steps back.');
    refreshOverlays();
  }
  else if (id === 'next') {
    if (state.missionIndex < 2) startMission(state.missionIndex + 1);
    else state.screen = 'title';
  }
  else if (id === 'retry' || id === 'restart') startMission(state.missionIndex);
  else if (id === 'resume') state.paused = false;
  else if (id === 'toTitle') { state.screen = 'title'; state.paused = false; }
}

canvas.addEventListener('pointermove', (ev) => {
  const p = canvasPoint(ev);
  state.mouse = p;
  const t = tileAtPoint(p);
  state.hover = t;
  state.hoverUnit = t ? unitAt(t.x, t.y) : null;
  state.pathPreview = null;
  state.blastPreview = null;
  if (t && state.selected && state.reach.has(key(t.x, t.y))) {
    state.pathPreview = pathTo(state.reach, state.selected, t.x, t.y);
  }
  if (t && state.abilityMode && state.abilityMode.kind === 'aoe' &&
      state.abilityTiles.has(key(t.x, t.y))) {
    state.blastPreview = blastTiles(t.x, t.y);
  }
  updateForecast();
});
canvas.addEventListener('pointerdown', (ev) => {
  sound.ensure();
  const p = canvasPoint(ev);
  const id = buttonAt(p);
  if (id) { pressButton(id); return; }
  const t = tileAtPoint(p);
  if (t) { state.cursor = t; clickTile(t.x, t.y); }
});

window.addEventListener('keydown', (ev) => {
  sound.ensure();
  const k = ev.key.toLowerCase();
  if (k === 'm') { state.muted = sound.toggleMute(); return; }
  if (state.screen === 'title' && (k === 'enter' || k === ' ')) { startMission(state.missionIndex); return; }
  if ((state.screen === 'victory' || state.screen === 'defeat') && k === 'enter') {
    pressButton(state.screen === 'victory' ? 'next' : 'retry'); return;
  }
  if (k === 'escape') {
    if (state.abilityMode) { state.abilityMode = null; refreshOverlays(); }
    else if (state.screen === 'battle') state.paused = !state.paused;
    return;
  }
  if (state.screen !== 'battle' || state.paused) return;
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    ev.preventDefault();
    state.cursor.x = Math.max(0, Math.min(COLS - 1, state.cursor.x + moves[k][0]));
    state.cursor.y = Math.max(0, Math.min(ROWS - 1, state.cursor.y + moves[k][1]));
    state.hover = { ...state.cursor };
    state.hoverUnit = unitAt(state.cursor.x, state.cursor.y);
    updateForecast();
  } else if (k === 'enter' || k === ' ') {
    ev.preventDefault();
    clickTile(state.cursor.x, state.cursor.y);
  } else if (k === '1') armAbility(0);
  else if (k === '2') armAbility(1);
  else if (k === 'e') endTurn();
  else if (k === 'tab') {
    ev.preventDefault();
    const ready = alive('hero').filter((h) => !h.acted);
    if (ready.length) {
      const i = ready.indexOf(state.selected);
      selectUnit(ready[(i + 1) % ready.length]);
    }
  }
});

// ---------- frame loop ----------
let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(50, ts - lastTs);
  lastTs = ts;
  state.time = ts;
  state.shake = Math.max(0, state.shake - dt * 0.03);
  for (const f of state.floaters) { f.y -= dt * 0.045; f.life -= dt; }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  for (const p of state.particles) {
    p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000; p.vy += 160 * dt / 1000; p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const u of state.units) if (u.flash > 0) u.flash -= dt / 300;
  drawFrame(ctx, state);
  requestAnimationFrame(frame);
}

// ---------- staged scenes for screenshots (real renders of the real game) ----------
function place(u, x, y, hp) {
  u.x = x; u.y = y; u.px = x * TILE + 30; u.py = y * TILE + 30;
  if (hp) u.hp = hp;
}
function stageShot(name) {
  if (name === 'title') { state.screen = 'title'; return; }
  if (name === 'victory') {
    startMission(0);
    state.stats = { rounds: 4, kills: 5, dealt: 96, taken: 31 };
    state.round = 4;
    state.grade = 'S';
    state.screen = 'victory';
    return;
  }
  if (name === 'ability') {
    startMission(2);
    const mage = alive('hero').find((u) => u.kind === 'mage');
    const knight = alive('hero').find((u) => u.kind === 'knight');
    const warden = alive('hero').find((u) => u.kind === 'warden');
    place(knight, 6, 4, 27); place(warden, 6, 5, 24); place(mage, 5, 6);
    const foes = alive('enemy');
    place(foes[0], 8, 4, 44); place(foes[1], 8, 5, 26); place(foes[2], 9, 3);
    place(foes[3], 9, 6); place(foes[4], 8, 6, 12); place(foes[5], 10, 7);
    state.round = 3; state.stats.rounds = 3;
    state.log = ['Ser Branna hits Ford Brute for 11 (banner aura +2).',
      'Karg the Ashen advances on the ford.',
      'Sable Rook readies Ember Nova…'];
    selectUnit(mage);
    state.abilityMode = mage.abilities[0];
    refreshOverlays();
    state.hover = { x: 8, y: 5 };
    state.hoverUnit = foes[1];
    state.blastPreview = blastTiles(8, 5);
    floater(8, 4, '−11', '#ffb35c', 24);
    burst(8, 5, '#ff9a3d', 18, 110);
    state.banner = null;
    return;
  }
  // cover: mid-battle at the ford, warden selected, move + attack overlays, forecast up
  startMission(0);
  const [knight, archer, warden, cleric, mage] = alive('hero');
  place(knight, 5, 3, 29); place(archer, 4, 2); place(warden, 6, 4);
  place(cleric, 3, 5); place(mage, 4, 6);
  const foes = alive('enemy');
  place(foes[0], 8, 4, 13); place(foes[1], 8, 3); place(foes[2], 10, 2);
  place(foes[3], 8, 6, 9); place(foes[4], 10, 7);
  knight.acted = true; knight.moved = true;
  state.round = 2; state.stats.rounds = 2;
  state.log = ['Tilo Fen hits Ash Raider for 8 (high ground +2 dmg).',
    'Ash Raider hits Ser Branna for 5.',
    'Mara Quill holds the ford — your move.'];
  selectUnit(warden);
  state.hover = { x: 8, y: 4 };
  state.hoverUnit = foes[0];
  updateForecast();
  floater(8, 3, '−8', '#ffb35c', 23);
  floater(5, 3, '−5', '#ff8a7a', 21);
  burst(8, 4, '#ffb35c', 10, 80);
  state.banner = null;
}

// ---------- headless smoke test (?test=1) ----------
async function runSmokeTest() {
  const results = [];
  try {
    startMission(0);
    results.push('mission started: ' + state.units.length + ' units');
    const knight = alive('hero')[0];
    selectUnit(knight);
    const dest = [...state.reach.values()][0];
    await moveSelectedTo(dest.x, dest.y);
    results.push('knight moved to ' + knight.x + ',' + knight.y);
    const archer = alive('hero')[1];
    selectUnit(archer);
    const foe = alive('enemy')[0];
    const f = forecastFor(archer, foe, null);
    results.push('forecast dmg ' + f.dmg + ' hit ' + f.hit + '%');
    armAbility(1);
    results.push('ability armed: ' + (state.abilityMode ? state.abilityMode.name : 'none'));
    state.abilityMode = null;
    refreshOverlays();
    await endTurn();
    results.push('enemy phase done, round ' + state.round + ', phase ' + state.phase);
    // Finish mission 1 through the real damage path.
    for (const e of [...alive('enemy')]) applyDamage(e, 999, knight);
    checkEnd();
    results.push('screen after rout: ' + state.screen + ' grade ' + state.grade);
    pressButton('next');
    results.push('mission 2 loaded: ' + state.mission.name);
    await endTurn();
    results.push('mission 2 enemy phase ok, round ' + state.round);
    window.__testResult = 'TEST-OK ' + results.join(' | ');
  } catch (err) {
    window.__testResult = 'TEST-FAIL ' + err.message + ' | ' + results.join(' | ');
  }
  statusEl.textContent = window.__testResult;
  document.title = window.__testResult;
}

// ---------- boot ----------
state.titleHeroes = HEROES.map((h, i) => makeUnit('hero', i, i, 0));
const shot = params.get('shot');
if (shot) stageShot(shot);
window.__game = { state, startMission, selectUnit, endTurn, clickTile, armAbility, forecastFor, applyDamage };
requestAnimationFrame(frame);
if (params.get('test')) runSmokeTest();
