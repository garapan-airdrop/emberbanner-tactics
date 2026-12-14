// Ashfall Banner — enemy (and auto-battle) decision making.
// Scores every reachable tile against every target with the same
// forecast the player sees, then adds positioning taste: cover,
// high ground, focus fire on the wounded, and not standing in fire.
"use strict";

function tileTaste(state, unit, x, y) {
  var t = terrainAt(state, x, y);
  var score = t.def * 2.2 + t.avoid * 0.09 + (t.high ? 2.5 : 0) + (t.heal ? 3 : 0);
  // Prefer standing where allies can flank with you next turn.
  livingUnits(state, unit.side).forEach(function (ally) {
    if (ally !== unit && Math.abs(ally.x - x) + Math.abs(ally.y - y) === 2) score += 0.7;
  });
  // Do not loiter in range of many healthy heroes for free.
  var threat = 0;
  livingUnits(state, unit.side === "hero" ? "foe" : "hero").forEach(function (e) {
    var d = Math.abs(e.x - x) + Math.abs(e.y - y);
    if (d <= e.stats.move + e.stats.range[1]) threat += e.stats.atk * 0.07;
  });
  return score - threat;
}

// Returns {moveTo:{x,y}, target:unit|null, skill:skill|null, wait:bool}
function chooseAction(state, unit) {
  var reach = reachableTiles(state, unit);
  var targets = livingUnits(state, unit.side === "hero" ? "foe" : "hero");
  var skills = usableSkills(unit);
  var best = null;

  Object.keys(reach).forEach(function (k) {
    var p = k.split(","), x = +p[0], y = +p[1];
    var ghost = Object.assign({}, unit, { x: x, y: y });
    var base = tileTaste(state, unit, x, y);
    // Walking closer to the fight is worth something on its own.
    var nearest = 99;
    targets.forEach(function (t) { nearest = Math.min(nearest, Math.abs(t.x - x) + Math.abs(t.y - y)); });
    var plan = { moveTo: { x: x, y: y }, target: null, skill: null,
      score: base - nearest * 1.7, wait: true };
    // Seize missions: heroes race for the gold tile when they can reach it.
    if (state.mission && state.mission.kind === "seize" && unit.side === "hero") {
      state.map.forEach(function (row, sy) {
        var sx = row.indexOf("S");
        if (sx >= 0) plan.score += 26 - (Math.abs(sx - x) + Math.abs(sy - y)) * 2.2;
      });
    }
    if (!best || plan.score > best.score) best = plan;

    targets.forEach(function (target) {
      var d = Math.abs(target.x - x) + Math.abs(target.y - y);
      var r = unit.stats.range;
      if (d >= r[0] && d <= r[1]) {
        var v = attackValue(state, ghost, target, {}) + base;
        if (target.hp <= target.maxHp * 0.35) v += 7; // finish the wounded
        if (!best || v > best.score)
          best = { moveTo: { x: x, y: y }, target: target, skill: null, score: v, wait: false };
      }
      skills.forEach(function (sk) {
        if (sk.kind === "heal" || sk.kind === "buff") return;
        var sr = sk.range || unit.stats.range;
        if (d < sr[0] || d > sr[1]) return;
        var v2 = attackValue(state, ghost, target, sk) + base + 2;
        if (sk.kind === "area") v2 += splashValue(state, unit, target, sk);
        if (!best || v2 > best.score)
          best = { moveTo: { x: x, y: y }, target: target, skill: sk, score: v2, wait: false };
      });
    });
  });

  // Clerics (and auto-battle) mend before they poke.
  var healSkill = skills.filter(function (s) { return s.kind === "heal" && !s.area; })[0];
  if (healSkill) {
    var wounded = livingUnits(state, unit.side)
      .filter(function (u) { return u.hp < u.maxHp * 0.72; })
      .sort(function (a, b) { return a.hp / a.maxHp - b.hp / b.maxHp; })[0];
    if (wounded) {
      var hr = healSkill.range || [0, 2];
      var spots = Object.keys(reach).map(function (k) {
        var p = k.split(","); return { x: +p[0], y: +p[1] };
      }).filter(function (s) {
        var d = Math.abs(wounded.x - s.x) + Math.abs(wounded.y - s.y);
        return d >= hr[0] && d <= hr[1];
      });
      if (spots.length) {
        var spot = spots.sort(function (a, b) {
          return tileTaste(state, unit, b.x, b.y) - tileTaste(state, unit, a.x, a.y);
        })[0];
        return { moveTo: spot, target: wounded, skill: healSkill, score: 999, wait: false };
      }
    }
  }
  return best || { moveTo: { x: unit.x, y: unit.y }, target: null, skill: null, wait: true };
}

function splashValue(state, unit, center, skill) {
  var v = 0;
  livingUnits(state, unit.side === "hero" ? "foe" : "hero").forEach(function (t) {
    if (t !== center && Math.abs(t.x - center.x) <= 1 && Math.abs(t.y - center.y) <= 1)
      v += Math.max(1, Math.round(unit.stats.atk * (skill.mult || 1) - t.stats.def)) * 0.55;
  });
  return v;
}

function usableSkills(unit) {
  var out = [];
  (unit.skills || []).forEach(function (sk) {
    if ((unit.cooldowns[sk.id] || 0) <= 0) out.push(sk);
  });
  if (unit.ult && unit.ultCharge >= 100) out.push(unit.ult);
  return out;
}
