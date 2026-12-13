// board.js — the tactics engine: terrain, movement with zones of control, line of sight,
// the damage forecast every attack previews, status effects and morale. Pure rules, no drawing.
import { TERRAIN, COLS, ROWS, WEATHER, TIMES } from './data.js';

export const key = (x, y) => x + ',' + y;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Deterministic seeded RNG so staged screenshots and smoke tests play the same battle.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function terrainAt(state, x, y) {
  if (!inBounds(x, y)) return TERRAIN['#'];
  return TERRAIN[state.grid[y][x]] || TERRAIN['.'];
}
export function unitAt(state, x, y) {
  return state.units.find(u => u.alive && u.x === x && u.y === y) || null;
}
export function living(state, side) { return state.units.filter(u => u.alive && u.side === side); }
export function hasStatus(u, name) { return (u.status[name] || 0) > 0; }

// Effective stats after blessings, morale, equipment already folded into base numbers.
export function effAtk(u) { return u.atk + (hasStatus(u, 'bless') ? 3 : 0) + (u.morale >= 2 ? 1 : 0) + (u.enraged ? 3 : 0); }
export function effDef(u) { return u.def + (hasStatus(u, 'bless') ? 2 : 0); }
export function effMov(u) {
  let m = u.mov;
  if (hasStatus(u, 'slow')) m -= 2;
  if (hasStatus(u, 'root') || hasStatus(u, 'stun')) m = 0;
  return Math.max(0, m);
}
export function effSpd(u) { return u.spd + (hasStatus(u, 'slow') ? -3 : 0); }

// Dijkstra over terrain costs. Enemy zones of control stop movement; allies may be passed,
// foes may not. Returns a Map of "x,y" -> {cost, from} for path reconstruction.
export function reachableTiles(state, unit) {
  const budget = effMov(unit);
  const best = new Map([[key(unit.x, unit.y), { cost: 0, from: null }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  const inZoC = (x, y) => state.units.some(u => u.alive && u.side !== unit.side && Math.abs(u.x - x) + Math.abs(u.y - y) === 1);
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > (best.get(key(cur.x, cur.y))?.cost ?? 99)) continue;
    const stoppedByZoC = !(cur.x === unit.x && cur.y === unit.y) && inZoC(cur.x, cur.y);
    if (stoppedByZoC) continue; // entering a zone of control ends the move
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const t = terrainAt(state, nx, ny);
      if (t.cost > 50) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + t.cost;
      if (cost > budget) continue;
      if (cost < (best.get(key(nx, ny))?.cost ?? 99)) {
        best.set(key(nx, ny), { cost, from: key(cur.x, cur.y) });
        queue.push({ x: nx, y: ny, cost });
      }
    }
  }
  // Cannot end on an occupied tile.
  for (const k of [...best.keys()]) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(state, x, y);
    if (occ && occ !== unit) best.delete(k);
  }
  return best;
}
export function pathTo(reach, x, y) {
  const path = [];
  let k = key(x, y);
  while (k) { const [px, py] = k.split(',').map(Number); path.unshift({ x: px, y: py }); k = reach.get(k)?.from; }
  return path;
}

// Bresenham line of sight: rock and thick forest block ranged shots (forest only beyond 1 tile).
export function hasLineOfSight(state, a, b) {
  let x0 = a.x, y0 = a.y; const x1 = b.x, y1 = b.y;
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 40; guard++) {
    if (x0 === x1 && y0 === y1) return true;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
    if (x0 === x1 && y0 === y1) return true;
    const ch = state.grid[y0]?.[x0];
    if (ch === '#') return false;
    if (ch === 'T' && Math.abs(x0 - a.x) + Math.abs(y0 - a.y) > 1 && Math.abs(x0 - b.x) + Math.abs(y0 - b.y) > 1) return false;
  }
  return true;
}

// Flanking: an ally of the attacker stands on the opposite side of the defender.
export function isFlanking(state, att, def) {
  const dx = Math.sign(def.x - att.x), dy = Math.sign(def.y - att.y);
  if (dx && dy) return false;
  return state.units.some(u => u.alive && u.side === att.side && u !== att && u.x === def.x + dx && u.y === def.y + dy);
}
export function surroundCount(state, def, side) {
  return state.units.filter(u => u.alive && u.side === side && dist(u, def) === 1).length;
}

// The forecast shown before every strike: hit, damage, crit and the counterattack it invites.
export function forecast(state, att, def, ability = null) {
  const notes = [];
  const d = dist(att, def);
  const ranged = d > 1;
  const defTerrain = terrainAt(state, def.x, def.y);
  const attTerrain = terrainAt(state, att.x, att.y);
  let hit = att.hit + (ability?.hitBonus || 0);
  let dmg = effAtk(att) * (ability?.dmg ?? 1);
  let crit = att.crit + (ability?.critBonus || 0);
  if (ability?.holy && def.undead) { dmg *= 2; notes.push('Holy light sears the grave-born ×2'); }
  if (defTerrain.cover && ranged) { hit -= defTerrain.cover; notes.push(`${defTerrain.name} cover −${defTerrain.cover} hit`); }
  if (defTerrain.def) { dmg -= defTerrain.def; notes.push(`${defTerrain.name} +${defTerrain.def} DEF`); }
  if (attTerrain.high && !defTerrain.high) { hit += 12; dmg += 2; notes.push('High ground +12 hit, +2 dmg'); }
  if (defTerrain.high && !attTerrain.high) { hit -= 10; notes.push('Shooting uphill −10 hit'); }
  if (isFlanking(state, att, def)) { hit += 15; dmg += 3; crit += 10; notes.push('Flanked! +15 hit, +3 dmg'); }
  const surrounded = surroundCount(state, def, att.side);
  if (surrounded >= 3) { dmg += 2; notes.push('Surrounded +2 dmg'); }
  if (att.cls === 'rogue' && surrounded >= 2) { dmg += 3; crit += 15; notes.push('Backstab opening +3 dmg'); }
  if (att.pack && state.units.some(u => u.alive && u.side === att.side && u !== att && u.pack && dist(u, def) === 1)) {
    dmg += 2; notes.push('Pack tactics +2 dmg');
  }
  if (hasStatus(def, 'veil')) { hit -= 40; notes.push('Smoke veil −40 hit'); }
  if (def.phased && !ability?.holy) { hit -= 18; notes.push('Phased wraith −18 hit'); }
  if (hasStatus(def, 'root') || hasStatus(def, 'stun')) { hit += 20; notes.push('Helpless target +20 hit'); }
  if (ranged) {
    const w = WEATHER[state.mission.weather], t = TIMES[state.mission.time];
    if (w.hit) { hit += w.hit; notes.push(`${w.name} ${w.hit} hit`); }
    if (t.hit) { hit += t.hit; notes.push(`${t.name} ${t.hit} hit`); }
    if (state.mission.weather === 'fog' && d > 2) { hit -= 8; notes.push('Fog depth −8 hit'); }
  }
  if (att.side === 'hero' && state.chain >= 2) { dmg += state.chain - 1; notes.push(`Combo chain ×${state.chain} +${state.chain - 1} dmg`); }
  if (att.morale >= 3) { crit += 10; notes.push('High morale +10 crit'); }
  if (att.morale <= -2) { hit -= 10; notes.push('Shaken morale −10 hit'); }
  dmg -= effDef(def);
  dmg = Math.max(1, Math.round(dmg));
  hit = clamp(Math.round(hit), 5, 100);
  crit = clamp(Math.round(crit), 0, 95);
  let counter = null;
  const counterRange = def.rng;
  if (def.alive && !ability?.noCounter && d >= counterRange[0] && d <= counterRange[1] && !hasStatus(def, 'stun') && !hasStatus(def, 'root')) {
    const braceMult = hasStatus(def, 'brace') ? 2 : 1;
    const cDmg = Math.max(1, Math.round((effAtk(def) - effDef(att)) * 0.75 * braceMult * (1 + (def.counterBonus || 0))));
    counter = { hit: clamp(def.hit - (attTerrain.cover && d > 1 ? attTerrain.cover : 0), 5, 100), dmg: cDmg };
    if (braceMult > 1) notes.push('Braced counter hits double!');
  }
  return { hit, dmg, crit, counter, notes, lethal: dmg >= def.hp + (def.shield || 0) };
}

// Tiles an ability or basic attack can target from where the unit stands.
export function targetTiles(state, unit, range, minRange = 0) {
  const tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (d >= minRange && d <= range) tiles.push({ x, y });
  }
  return tiles;
}
export function aoeTiles(cx, cy, radius) {
  const tiles = [];
  for (let y = cy - radius; y <= cy + radius; y++)
    for (let x = cx - radius; x <= cx + radius; x++)
      if (inBounds(x, y) && Math.abs(x - cx) + Math.abs(y - cy) <= radius) tiles.push({ x, y });
  return tiles;
}

// Status ticking at the start of a unit's own turn. Returns events for the log/floaters.
export function tickStatuses(state, unit) {
  const events = [];
  if (hasStatus(unit, 'burn')) events.push({ kind: 'damage', amount: 4, label: '🔥 burn' });
  if (hasStatus(unit, 'poison')) events.push({ kind: 'damage', amount: 3, label: '☠ poison' });
  if (hasStatus(unit, 'regen')) events.push({ kind: 'heal', amount: 6, label: '❀ regrowth' });
  const t = terrainAt(state, unit.x, unit.y);
  if (t.fire) events.push({ kind: 'damage', amount: 5, label: '🔥 burning ground' });
  if (t.trap && !unit.trapSprung) { events.push({ kind: 'damage', amount: 6, label: '⚠ spike trap', status: ['slow', 1] }); unit.trapSprung = true; }
  return events;
}
export function decayStatuses(unit) {
  for (const name of Object.keys(unit.status)) {
    unit.status[name]--;
    if (unit.status[name] <= 0) delete unit.status[name];
  }
  for (const id of Object.keys(unit.cds)) if (unit.cds[id] > 0) unit.cds[id]--;
}
export const STATUS_INFO = {
  burn: ['🔥 Burning', 'debuff'], poison: ['☠ Poisoned', 'debuff'], stun: ['💫 Stunned', 'debuff'],
  slow: ['🐌 Slowed', 'debuff'], root: ['🕸 Rooted', 'debuff'], bless: ['☀ Blessed', 'buff'],
  veil: ['☁ Veiled', 'buff'], brace: ['⚔ Braced', 'buff'], regen: ['❀ Regrowing', 'buff'],
  taunt: ['⚑ Taunting', 'buff'],
};
