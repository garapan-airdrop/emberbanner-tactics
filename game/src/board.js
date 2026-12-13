// Emberbanner board maths: grid helpers, Dijkstra movement ranges with terrain
// costs, path reconstruction for the slide animation, and range/area tile sets.

import { COLS, ROWS, TERRAIN } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

export function terrainAt(mission, x, y) {
  return TERRAIN[mission.map[y][x]] || TERRAIN['.'];
}
export function terrainChar(mission, x, y) {
  return mission.map[y][x];
}

// Every tile a unit can reach with `points` movement, honouring terrain cost and
// blocked tiles (other units). Returns a Map key -> {x, y, cost, from} so the caller
// can rebuild the walked path for animation and show the cost on hover.
export function reachableTiles(mission, unit, points, occupied) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, from: null };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBoard(nx, ny)) continue;
      const step = terrainAt(mission, nx, ny).cost;
      if (!isFinite(step)) continue;
      if (occupied.has(key(nx, ny))) continue;
      const cost = cur.cost + step;
      if (cost > points) continue;
      const old = best.get(key(nx, ny));
      if (old && old.cost <= cost) continue;
      const node = { x: nx, y: ny, cost, from: key(cur.x, cur.y) };
      best.set(key(nx, ny), node);
      frontier.push(node);
    }
  }
  best.delete(key(unit.x, unit.y));
  return best;
}

// Walk the from-chain back to the unit: the exact tiles its sprite slides through.
export function pathTo(reach, unit, tx, ty) {
  const path = [];
  let k = key(tx, ty);
  const seen = new Set();
  while (k && k !== key(unit.x, unit.y) && !seen.has(k)) {
    seen.add(k);
    const node = reach.get(k);
    if (!node) break;
    path.unshift({ x: node.x, y: node.y });
    k = node.from;
  }
  return path;
}

// Tiles within Manhattan `range` of a point (attack / ability targeting overlay).
export function tilesInRange(x, y, range) {
  const out = [];
  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > range) continue;
      if (dx === 0 && dy === 0) continue;
      if (inBoard(x + dx, y + dy)) out.push({ x: x + dx, y: y + dy });
    }
  }
  return out;
}

// A tile plus its orthogonal neighbours: the blast shape of volley / nova.
export function blastTiles(x, y) {
  const out = [{ x, y }];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (inBoard(x + dx, y + dy)) out.push({ x: x + dx, y: y + dy });
  }
  return out;
}

// Deterministic seeded RNG (mulberry32) so ?seed= reproduces a battle exactly:
// hit rolls, damage variance and particle jitter all draw from it.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Small stable hash of a tile coordinate, for procedural terrain decoration that
// never flickers between frames.
export function tileHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + (salt || 0) * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
