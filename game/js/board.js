// Ashfall Banner — board maths: seeded RNG, movement ranges, forecasts.
// Pure functions over the battle state; no DOM access in this file.
"use strict";

// Deterministic RNG so staged screenshots and replays match every run.
var RNG = { state: 20261214 };
function seedRng(n) { RNG.state = (n >>> 0) || 1; }
function rand() {
  RNG.state ^= RNG.state << 13; RNG.state >>>= 0;
  RNG.state ^= RNG.state >> 17;
  RNG.state ^= RNG.state << 5; RNG.state >>>= 0;
  return (RNG.state >>> 0) / 4294967296;
}
function randInt(lo, hi) { return lo + Math.floor(rand() * (hi - lo + 1)); }
function chance(pct) { return rand() * 100 < pct; }

function key(x, y) { return x + "," + y; }
function inBounds(x, y) { return x >= 0 && y >= 0 && x < COLS && y < ROWS; }
function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function terrainAt(state, x, y) { return TERRAIN[state.map[y][x]] || TERRAIN["."]; }
function unitAt(state, x, y) {
  for (var i = 0; i < state.units.length; i++) {
    var u = state.units[i];
    if (u.alive && u.x === x && u.y === y) return u;
  }
  return null;
}
function livingUnits(state, side) {
  return state.units.filter(function (u) { return u.alive && (!side || u.side === side); });
}

// Dijkstra over terrain costs. Allies may be passed through, foes block.
// Returns { "x,y": {cost, prev} } for every tile the unit can end on.
function reachableTiles(state, unit) {
  var budget = unit.stats.move;
  var best = {}, frontier = [{ x: unit.x, y: unit.y, cost: 0, prev: null }];
  best[key(unit.x, unit.y)] = { cost: 0, prev: null };
  while (frontier.length) {
    frontier.sort(function (a, b) { return a.cost - b.cost; });
    var cur = frontier.shift();
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var d = 0; d < 4; d++) {
      var nx = cur.x + dirs[d][0], ny = cur.y + dirs[d][1];
      if (!inBounds(nx, ny)) continue;
      var t = terrainAt(state, nx, ny);
      if (!t.pass) continue;
      var occ = unitAt(state, nx, ny);
      if (occ && occ.side !== unit.side) continue;
      var nc = cur.cost + t.cost;
      if (nc > budget) continue;
      var k = key(nx, ny);
      if (best[k] && best[k].cost <= nc) continue;
      best[k] = { cost: nc, prev: key(cur.x, cur.y) };
      frontier.push({ x: nx, y: ny, cost: nc, prev: key(cur.x, cur.y) });
    }
  }
  // Tiles occupied by allies are pass-through only, never a resting tile.
  Object.keys(best).forEach(function (k) {
    var p = k.split(","), occ = unitAt(state, +p[0], +p[1]);
    if (occ && occ !== unit) delete best[k];
  });
  return best;
}

function pathTo(reach, x, y) {
  var path = [], k = key(x, y);
  while (k) {
    var p = k.split(",");
    path.unshift({ x: +p[0], y: +p[1] });
    k = reach[k] ? reach[k].prev : null;
  }
  return path;
}

// Every tile a unit could strike from a given square with [min,max] range.
function rangeTiles(x, y, range) {
  var out = [];
  for (var ty = 0; ty < ROWS; ty++) for (var tx = 0; tx < COLS; tx++) {
    var d = Math.abs(tx - x) + Math.abs(ty - y);
    if (d >= range[0] && d <= range[1]) out.push({ x: tx, y: ty });
  }
  return out;
}

// Flanking: an ally of the attacker stands on the far side of the defender.
function isFlanking(state, attacker, defender) {
  var dx = defender.x - attacker.x, dy = defender.y - attacker.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return false;
  var occ = unitAt(state, defender.x + dx, defender.y + dy);
  return !!(occ && occ.side === attacker.side && occ !== attacker);
}
function adjacentAllies(state, unit) {
  return livingUnits(state, unit.side).filter(function (u) {
    return u !== unit && dist(u, unit) === 1;
  });
}

// The honest preview both the player and the AI plan with.
// opts: {mult, hitBonus, pierce, flankBonus, chargeTiles, chargeBonus}
function forecast(state, attacker, defender, opts) {
  opts = opts || {};
  var mult = opts.mult || 1;
  if (opts.flankBonus && isFlanking(state, attacker, defender)) mult += opts.flankBonus;
  if (opts.chargeBonus && opts.chargeTiles) mult += opts.chargeBonus * opts.chargeTiles;
  var flank = isFlanking(state, attacker, defender);
  var tDef = terrainAt(state, defender.x, defender.y);
  var tAtk = terrainAt(state, attacker.x, attacker.y);
  var soak = defender.stats.def + (opts.pierce ? 0 : tDef.def) + (defender.buffDef || 0);
  var raw = attacker.stats.atk * mult * (flank ? 1.2 : 1);
  var dmg = Math.max(1, Math.round(raw - soak));
  var hit = attacker.stats.hit + (opts.hitBonus || 0) + (tAtk.high ? 10 : 0)
    - tDef.avoid - (defender.buffAvoid || 0) - Math.max(0, defender.stats.spd - attacker.stats.spd) * 2;
  hit = Math.max(5, Math.min(100, hit));
  var crit = Math.max(0, Math.min(60, attacker.stats.crit + (flank ? 10 : 0)));
  var result = { dmg: dmg, hit: hit, crit: crit, flank: flank,
    terrainDef: opts.pierce ? 0 : tDef.def, kills: dmg >= defender.hp, counter: null };
  // Counterattack if the defender survives and the attacker is in its reach.
  var d = dist(attacker, defender), r = defender.stats.range;
  if (!result.kills && d >= r[0] && d <= r[1] && !defender.stunned) {
    var cSoak = attacker.stats.def + terrainAt(state, attacker.x, attacker.y).def + (attacker.buffDef || 0);
    var cDmg = Math.max(1, Math.round(defender.stats.atk - cSoak));
    var cHit = Math.max(5, Math.min(100, defender.stats.hit
      - terrainAt(state, attacker.x, attacker.y).avoid - (attacker.buffAvoid || 0)));
    result.counter = { dmg: cDmg, hit: cHit, kills: cDmg >= attacker.hp };
  }
  return result;
}

// Expected value of an attack, used by the AI and auto-battle.
function attackValue(state, attacker, defender, opts) {
  var f = forecast(state, attacker, defender, opts);
  var v = f.dmg * (f.hit / 100) * (1 + f.crit / 100);
  if (f.kills) v += 40;
  if (f.counter) v -= f.counter.dmg * (f.counter.hit / 100) * 0.8;
  if (defender.boss) v += 6;
  return v;
}
