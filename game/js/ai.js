// ai.js — the enemy brain (and the banner captain behind the Auto button).
// It scores every reachable tile against every target: kills, flanks, cover, high ground,
// wounded prey, healer self-preservation, archer spacing and objective pressure all count.
import { reachableTiles, terrainAt, forecast, dist, hasStatus, living, unitAt, effMov } from './board.js';
import { CLASSES } from './data.js';

function tileScore(state, unit, x, y) {
  const t = terrainAt(state, x, y);
  let s = (t.cover || 0) * 0.35 + (t.def || 0) * 3 + (t.high ? 7 : 0);
  if (t.fire) s -= 26;
  if (t.trap && !unit.trapSprung) s -= 14;
  if (t.point) s += unit.side === 'foe' ? 16 : 22; // contest the banner point
  if (unit.side === 'hero' && state.telegraph?.some(p => p.x === x && p.y === y)) s -= 90; // leave the red tiles!
  // Standing next to a powder barrel is asking for it.
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
    if (state.grid[y + dy]?.[x + dx] === 'B') s -= 9;
  return s;
}
function exposure(state, unit, x, y) {
  // How much pain this tile invites next round.
  let pain = 0;
  for (const foe of living(state, unit.side === 'hero' ? 'foe' : 'hero')) {
    const d = Math.abs(foe.x - x) + Math.abs(foe.y - y);
    if (d <= foe.mov + foe.rng[1]) pain += foe.atk * 0.55;
    if (d === 1) pain += 6;
  }
  return pain;
}
function targetScore(state, unit, target, fromTile) {
  const ghost = { ...unit, x: fromTile.x, y: fromTile.y };
  const f = forecast(state, ghost, target);
  let s = (f.hit / 100) * f.dmg * 2.2 + (f.crit / 100) * f.dmg;
  if (f.lethal) s += 60;                                   // finish the wounded
  s += (1 - target.hp / target.maxhp) * 26;                // focus low-HP prey
  if (target.side === 'hero' && (target.cls === 'cleric' || target.cls === 'mage')) s += 9;
  if (target.role === 'healer') s += 20;                   // kill the mender first
  if (target.escort) s += 42;                              // the elder must not reach the gate
  if (f.counter) s -= (f.counter.hit / 100) * f.counter.dmg * 1.15;
  if (unit.hp <= f.counter?.dmg) s -= 30;                  // do not trade your life cheaply
  const taunter = living(state, target.side).find(u => hasStatus(u, 'taunt'));
  if (taunter && target !== taunter && dist(unit, taunter) <= 4) s -= 80; // taunt compels
  return s;
}

export function choosePlan(state, unit) {
  const reach = reachableTiles(state, unit);
  const tiles = [...reach.keys()].map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; });
  const foes = living(state, unit.side === 'hero' ? 'foe' : 'hero');
  const allies = living(state, unit.side);
  const isHealer = unit.role === 'healer' || unit.cls === 'cleric' || unit.cls === 'druid';
  const isRanged = unit.rng[1] >= 3;
  let best = { score: -1e9, moveTo: { x: unit.x, y: unit.y }, action: { type: 'wait' } };

  const consider = (score, tile, action) => {
    if (score > best.score) best = { score, moveTo: tile, action };
  };

  for (const tile of tiles) {
    const base = tileScore(state, unit, tile.x, tile.y) - exposure(state, unit, tile.x, tile.y) * (isRanged || isHealer ? 0.5 : 0.22);
    const moved = tile.x !== unit.x || tile.y !== unit.y;
    // Healers mend first, from safety.
    if (isHealer) {
      for (const ally of allies) {
        if (ally === unit && unit.side === 'foe') continue;
        const d = Math.abs(ally.x - tile.x) + Math.abs(ally.y - tile.y);
        const healRange = unit.cls ? 3 : 3;
        if (d <= healRange && ally.hp < ally.maxhp * 0.72) {
          const missing = ally.maxhp - ally.hp;
          consider(base + missing * 2.4 + (ally.boss ? 40 : 0), tile, { type: 'heal', targetId: ally.id });
        }
      }
    }
    // Basic attacks from this tile.
    for (const foe of foes) {
      const d = Math.abs(foe.x - tile.x) + Math.abs(foe.y - tile.y);
      if (d >= unit.rng[0] && d <= unit.rng[1]) {
        let s = base + targetScore(state, unit, foe, tile);
        if (isRanged && d === 1) s -= 18;                  // archers keep their distance
        if (unit.pack) s += 4;
        consider(s, tile, { type: 'attack', targetId: foe.id });
      }
    }
    // Hero abilities under Auto: area spells into crowds, ultimates when they sing.
    if (unit.side === 'hero' && unit.cls) {
      const kit = [...CLASSES[unit.cls].abilities, ...(unit.energy >= 100 ? [CLASSES[unit.cls].ult] : [])];
      for (const ab of kit) {
        if ((unit.cds[ab.id] || 0) > 0) continue;
        if (ab.aoe && ab.dmg) {
          for (const foe of foes) {
            const d = Math.abs(foe.x - tile.x) + Math.abs(foe.y - tile.y);
            if (d > ab.range) continue;
            const caught = foes.filter(f2 => Math.abs(f2.x - foe.x) + Math.abs(f2.y - foe.y) <= ab.aoe).length;
            const alliesCaught = allies.filter(a2 => a2 !== unit && Math.abs(a2.x - foe.x) + Math.abs(a2.y - foe.y) <= ab.aoe).length;
            if (caught >= 2 && alliesCaught === 0)
              consider(base + caught * 34 + (ab.ult || unit.energy >= 100 ? 10 : 0), tile,
                { type: 'ability', abilityId: ab.id, x: foe.x, y: foe.y });
          }
        } else if (ab.heal || ab.healAll) {
          const wounded = allies.filter(a2 => a2.hp < a2.maxhp * 0.6);
          if (wounded.length) consider(base + wounded.length * 30, tile,
            { type: 'ability', abilityId: ab.id, targetId: wounded[0].id, x: wounded[0].x, y: wounded[0].y });
        } else if (ab.dmg && ab.target === 'foe') {
          for (const foe of foes) {
            const d = Math.abs(foe.x - tile.x) + Math.abs(foe.y - tile.y);
            if (d <= ab.range && d >= 1)
              consider(base + targetScore(state, unit, foe, tile) + 8, tile,
                { type: 'ability', abilityId: ab.id, targetId: foe.id, x: foe.x, y: foe.y });
          }
        } else if (ab.summon) {
          consider(base + 26, tile, { type: 'ability', abilityId: ab.id, x: tile.x + 1, y: tile.y });
        }
      }
    }
    // No attack from here: advance toward the nearest foe / objective, or hold good ground.
    if (foes.length) {
      const nearest = Math.min(...foes.map(f => Math.abs(f.x - tile.x) + Math.abs(f.y - tile.y)));
      const wantRange = isRanged ? 3 : 1;
      let s = base - Math.abs(nearest - wantRange) * 5 - (moved ? 0.5 : 0);
      if (isHealer) {
        const hurt = allies.filter(a => a.hp < a.maxhp * 0.8);
        if (hurt.length) s -= Math.min(...hurt.map(a => Math.abs(a.x - tile.x) + Math.abs(a.y - tile.y))) * 3;
        s -= Math.max(0, 4 - nearest) * 7;                 // healers fall back from danger
      }
      if (state.mission.objective.kind === 'escort' && unit.side === 'hero') {
        const elder = state.units.find(u => u.escort && u.alive);
        if (elder) s -= Math.abs(elder.x - tile.x) * 1.5;
      }
      consider(s, tile, { type: 'wait' });
    }
  }
  return best;
}

// Bosses telegraph: the tiles that will burn/cleave at the start of the boss's next turn.
export function bossTelegraph(state, boss) {
  const heroes = living(state, 'hero');
  if (!heroes.length) return [];
  const sorted = [...heroes].sort((a, b) => (a.hp - b.hp));
  const anchor = boss.kind === 'vex' ? sorted[0] : heroes.reduce((m, h) => dist(boss, h) < dist(boss, m) ? h : m, heroes[0]);
  const tiles = [];
  const radius = boss.kind === 'vex' ? 1 : 1;
  for (let y = anchor.y - radius; y <= anchor.y + radius; y++)
    for (let x = anchor.x - radius; x <= anchor.x + radius; x++)
      if (x >= 0 && y >= 0 && x < 14 && y < 10 && Math.abs(x - anchor.x) + Math.abs(y - anchor.y) <= radius) tiles.push({ x, y });
  return tiles;
}
export { unitAt, effMov };
