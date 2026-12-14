"use strict";
/* ============================================================
   AI — enemy behavior + auto-battle / demo mode for heroes.
   Priorities: focus the weak, flank, keep ranged distance,
   healers retreat & heal, avoid fire/telegraphs/AoE clumps,
   use abilities and ultimates when they pay off.
   ============================================================ */

var AI = {};

AI.tileDanger = function (unit, x, y) {
  var danger = 0;
  if (!G.battle) return danger;
  if (G.battle.fires[Engine.key(x, y)]) danger += 26;
  G.battle.telegraphs.forEach(function (tg) {
    if (Math.abs(x - tg.x) <= tg.radius && Math.abs(y - tg.y) <= tg.radius) danger += 40;
  });
  var ch = Engine.charAt(x, y);
  if (ch === "^") danger += 10;
  // adjacent enemies threaten melee units standing there
  var foes = Engine.living(unit.side === "player" ? "enemy" : "player");
  foes.forEach(function (f) {
    var d = Math.abs(f.x - x) + Math.abs(f.y - y);
    if (d === 1) danger += 5;
    if (f.aoe && d <= 3) danger += 4;
  });
  // clumping invites AoE
  var allies = Engine.living(unit.side);
  var adjacentAllies = 0;
  allies.forEach(function (a) {
    if (a !== unit && Math.abs(a.x - x) + Math.abs(a.y - y) === 1) adjacentAllies++;
  });
  danger += adjacentAllies * 2.5;
  return danger;
};
AI.tileValue = function (unit, x, y) {
  var terr = Engine.terrainAt(x, y);
  var value = terr.cover * 0.16 + terr.def * 2.2 + terr.height * 4;
  value -= AI.tileDanger(unit, x, y);
  return value;
};

/* Score attacking `target` with `ability` from position (x,y). */
AI.attackScore = function (unit, target, ability, x, y) {
  var fc = Engine.forecast(unit, target, ability, { x: x, y: y });
  var expected = fc.dmg * (fc.hit / 100) + (fc.critDmg - fc.dmg) * (fc.critChance / 100) * (fc.hit / 100);
  var score = expected * 2.1;
  // focus fire: prefer wounded / killable / dangerous targets
  var hpFrac = target.hp / target.maxHp;
  score += (1 - hpFrac) * 14;
  if (fc.dmg >= target.hp) score += 34;               // secure the kill
  if (target.ward) score += unit.side === "enemy" ? 13 : 0; // enemies hunt the ward
  if (target.healer) score += 12;
  if (target.boss) score += unit.side === "player" ? 9 : 0;
  score += Engine.effAtk(target) * 0.35;              // remove threats
  if (fc.flanking) score += 7;
  if (fc.counter) score -= fc.counter.dmg * 0.85;     // respect counterattacks
  // ranged units dislike standing adjacent to melee foes
  var range = Engine.effRange(unit);
  if (range[1] > 1) {
    var foes = Engine.living(unit.side === "player" ? "enemy" : "player");
    foes.forEach(function (f) {
      if (Math.abs(f.x - x) + Math.abs(f.y - y) === 1 && f.range[1] === 1) score -= 9;
    });
  }
  return score;
};

/* Find the best (tile, target, ability) plan for a unit. */
AI.planAttack = function (unit, abilities) {
  var reach = Engine.reachable(unit);
  var foeSide = unit.side === "player" ? "enemy" : "player";
  var foes = Engine.living(foeSide);
  // a rescue prisoner is a hostage, not a target, until freed
  if (unit.side === "enemy" && G.battle.mission.objective === "rescue" && !G.battle.rescued) {
    foes = foes.filter(function (f) { return !f.ward; });
  }
  var best = null;
  abilities = abilities || [Engine.basicAbility];
  Object.keys(reach).forEach(function (k) {
    var node = reach[k];
    if (!node.canStop) return;
    abilities.forEach(function (ability) {
      var range = ability.range || Engine.effRange(unit);
      if (ability.id === "attack") range = Engine.effRange(unit);
      foes.forEach(function (target) {
        var d = Math.abs(node.x - target.x) + Math.abs(node.y - target.y);
        if (d < range[0] || d > range[1]) return;
        var score = AI.attackScore(unit, target, ability, node.x, node.y);
        score += AI.tileValue(unit, node.x, node.y);
        score -= node.cost * 0.35;
        // AoE abilities gain value from clustered targets
        if (ability.aoe) {
          var extra = 0;
          foes.forEach(function (other) {
            if (other !== target &&
                Math.abs(other.x - target.x) <= ability.aoe &&
                Math.abs(other.y - target.y) <= ability.aoe) extra++;
          });
          score += extra * 16;
          if (ability.kind === "damage" && extra === 0 && ability.cd > 2) score -= 12;
        }
        if (!best || score > best.score) {
          best = { score: score, x: node.x, y: node.y, target: target, ability: ability, reach: reach };
        }
      });
    });
  });
  return best;
};

/* Best tile to advance toward an objective point / nearest foe. */
AI.planAdvance = function (unit, goal) {
  var reach = Engine.reachable(unit);
  var foeSide = unit.side === "player" ? "enemy" : "player";
  var foes = Engine.living(foeSide);
  var best = null;
  Object.keys(reach).forEach(function (k) {
    var node = reach[k];
    if (!node.canStop) return;
    var score = AI.tileValue(unit, node.x, node.y) - node.cost * 0.2;
    if (goal) {
      score -= (Math.abs(node.x - goal.x) + Math.abs(node.y - goal.y)) * 3.2;
      if (node.x === goal.x && node.y === goal.y) score += 60;
    } else if (foes.length) {
      var nearest = 99;
      foes.forEach(function (f) {
        var d = Math.abs(node.x - f.x) + Math.abs(node.y - f.y);
        // prefer wounded foes slightly
        d -= (1 - f.hp / f.maxHp) * 1.5;
        if (d < nearest) nearest = d;
      });
      score -= nearest * 3.2;
      // ranged units stop at firing distance instead of hugging foes
      var range = Engine.effRange(unit);
      if (range[1] > 1 && nearest < range[0]) score -= (range[0] - nearest) * 8;
    }
    if (!best || score > best.score) best = { score: score, x: node.x, y: node.y, reach: reach };
  });
  return best;
};

AI.executePlan = function (unit, plan, done) {
  if (!plan) { unit.acted = true; unit.moved = true; if (done) done(); return; }
  var finish = function () {
    if (!unit.alive || !G.battle || G.battle.over) { if (done) done(); return; }
    if (plan.target && plan.target.alive && !unit.acted) {
      var ability = plan.ability || Engine.basicAbility;
      if (ability.id === "attack") {
        Engine.performAttack(unit, plan.target, ability);
        unit.acted = true;
        unit.moved = true;
      } else {
        Engine.useAbility(unit, ability, plan.target.x, plan.target.y);
      }
    } else if (plan.healTarget && plan.healTarget.alive && !unit.acted) {
      if (plan.ability && plan.ability.kind === "heal") {
        Engine.useAbility(unit, plan.ability, plan.healTarget.x, plan.healTarget.y);
      } else {
        // enemy healer generic heal
        var amt = 14 + unit.level * 2;
        Engine.healUnit(plan.healTarget, amt, unit);
        AudioSys.play("heal");
        Engine.log("✚ " + unit.name + " mends " + plan.healTarget.name + " for " + amt + ".", "bad");
        unit.acted = true;
        unit.moved = true;
      }
    } else {
      unit.acted = true;
      unit.moved = true;
    }
    Engine.checkBattleEnd();
    Engine.update();
    if (done) done();
  };
  if (plan.x !== unit.x || plan.y !== unit.y) {
    var path = Engine.pathTo(plan.reach, plan.x, plan.y);
    Engine.moveUnit(unit, path, finish);
  } else {
    finish();
  }
};

/* ---------- enemy turn ---------- */
AI.actEnemy = function (unit, done) {
  if (!unit.alive || unit.acted) { if (done) done(); return; }
  var heroes = Engine.living("player");
  if (!heroes.length) { if (done) done(); return; }

  // healers: heal the most wounded ally, else keep distance
  if (unit.healer) {
    var allies = Engine.living("enemy").filter(function (a) { return a.hp < a.maxHp * 0.75; });
    allies.sort(function (a, b) { return (a.hp / a.maxHp) - (b.hp / b.maxHp); });
    var patient = allies[0];
    var reachH = Engine.reachable(unit);
    var bestHeal = null;
    if (patient) {
      Object.keys(reachH).forEach(function (k) {
        var node = reachH[k];
        if (!node.canStop) return;
        var d = Math.abs(node.x - patient.x) + Math.abs(node.y - patient.y);
        if (d > 3) return;
        var score = AI.tileValue(unit, node.x, node.y) - node.cost * 0.3;
        // healers retreat from heroes
        var nearestHero = 99;
        heroes.forEach(function (h) {
          var hd = Math.abs(node.x - h.x) + Math.abs(node.y - h.y);
          if (hd < nearestHero) nearestHero = hd;
        });
        score += Math.min(nearestHero, 6) * 2.4;
        if (!bestHeal || score > bestHeal.score) {
          bestHeal = { score: score, x: node.x, y: node.y, healTarget: patient, reach: reachH };
        }
      });
    }
    if (bestHeal) { AI.executePlan(unit, bestHeal, done); return; }
    // no one to heal: fall through to attacking, but prefer safe tiles
  }

  // cowardly casters flee when badly wounded
  var hpFrac = unit.hp / unit.maxHp;
  if (!unit.boss && hpFrac < 0.25 && (unit.ai === "ranged" || unit.ai === "healer") && Math.random() < 0.55) {
    var reachF = Engine.reachable(unit);
    var bestFlee = null;
    Object.keys(reachF).forEach(function (k) {
      var node = reachF[k];
      if (!node.canStop) return;
      var nearest = 99;
      heroes.forEach(function (h) {
        var d = Math.abs(node.x - h.x) + Math.abs(node.y - h.y);
        if (d < nearest) nearest = d;
      });
      var score = nearest * 4 + AI.tileValue(unit, node.x, node.y);
      if (!bestFlee || score > bestFlee.score) bestFlee = { score: score, x: node.x, y: node.y, reach: reachF };
    });
    if (bestFlee && (bestFlee.x !== unit.x || bestFlee.y !== unit.y)) {
      Engine.log("🏃 " + unit.name + " falls back!", "");
      AI.executePlan(unit, bestFlee, done);
      return;
    }
  }

  // attack planning (AoE enemies use a splash profile)
  var abilities = [Engine.basicAbility];
  if (unit.aoe) {
    abilities.push({ id: "enemy_aoe", name: "Splash", kind: "damage", mult: 0.85, aoe: unit.aoe, range: unit.range, cd: 0 });
  }
  var plan = AI.planAttack(unit, abilities);
  if (plan && plan.ability.id === "enemy_aoe") {
    // convert to a manual splash after moving
    var splashPlan = { x: plan.x, y: plan.y, reach: plan.reach };
    var target = plan.target;
    AI.executePlan(unit, splashPlan, function () {
      if (unit.alive && target.alive && !G.battle.over) {
        Engine.log("🔥 " + unit.name + " unleashes a fiery splash!", "bad");
        AudioSys.play("fire");
        Engine.tilesInRadius(target.x, target.y, unit.aoe).forEach(function (t) {
          var u = Engine.unitAt(t.x, t.y);
          if (u && u.side === "player") {
            Engine.performAttack(unit, u, { id: "splash", name: "Splash", kind: "damage", mult: 0.85, aoe: unit.aoe },
              { noCounter: true, noCombo: true });
          }
          Engine.igniteTile(t.x, t.y, unit);
        });
        unit.acted = true;
      }
      Engine.checkBattleEnd();
      Engine.update();
      if (done) done();
    });
    return;
  }
  if (plan && plan.score > -30) { AI.executePlan(unit, plan, done); return; }

  // otherwise advance toward the nearest hero (ward first for assassins)
  var goal = null;
  if (unit.ai === "flanker") {
    var ward = heroes.filter(function (h) { return h.ward; })[0];
    var weakest = heroes.slice().sort(function (a, b) { return a.hp - b.hp; })[0];
    goal = ward || weakest;
  }
  var advance = AI.planAdvance(unit, goal ? { x: goal.x, y: goal.y } : null);
  AI.executePlan(unit, advance, done);
};

/* ---------- hero auto-battle / demo ---------- */
AI.heroAbilities = function (unit) {
  if (!unit.classId) return [Engine.basicAbility];
  var cls = DATA.classById[unit.classId];
  var list = [Engine.basicAbility];
  cls.abilities.forEach(function (ab) {
    if (ab.kind === "damage" && (unit.cooldowns[ab.id] || 0) <= 0) list.push(ab);
  });
  if (unit.ultCharge >= 100 && cls.ultimate.kind === "damage") list.push(cls.ultimate);
  return list;
};
AI.actHero = function (unit, done) {
  if (!unit.alive || unit.acted) { if (done) done(); return; }
  var mission = G.battle.mission;

  // ward: walk to the gate (escort) or stay put (rescue)
  if (unit.ward) {
    if (mission.objective === "escort") {
      var gate = AI.findTile("G");
      if (gate) {
        // the ward hangs back when foes are close and no hero guards them
        var nearestFoe = 99;
        Engine.living("enemy").forEach(function (e) {
          nearestFoe = Math.min(nearestFoe, DATA.dist(e, unit));
        });
        var guarded = Engine.living("player").some(function (h) {
          return !h.ward && DATA.dist(h, unit) <= 2;
        });
        if (nearestFoe <= 4 && !guarded) {
          unit.acted = true; unit.moved = true;
          if (done) done();
          return;
        }
        var adv = AI.planAdvance(unit, gate);
        AI.executePlan(unit, adv, done);
        return;
      }
    }
    unit.acted = true; unit.moved = true;
    if (done) done();
    return;
  }

  var cls = DATA.classById[unit.classId];

  // healers / supports first: mend critical allies
  var healAbilities = cls.abilities.filter(function (ab) {
    return ab.kind === "heal" && (unit.cooldowns[ab.id] || 0) <= 0;
  });
  var wounded = Engine.living("player").filter(function (a) { return a.hp < a.maxHp * 0.55; });
  wounded.sort(function (a, b) { return (a.hp / a.maxHp) - (b.hp / b.maxHp); });
  if (healAbilities.length && wounded.length) {
    var patient = wounded[0];
    var ab = healAbilities[0];
    var reach = Engine.reachable(unit);
    var best = null;
    Object.keys(reach).forEach(function (k) {
      var node = reach[k];
      if (!node.canStop) return;
      var d = Math.abs(node.x - patient.x) + Math.abs(node.y - patient.y);
      if (d > ab.range[1]) return;
      var score = AI.tileValue(unit, node.x, node.y) - node.cost * 0.3;
      if (!best || score > best.score) {
        best = { score: score, x: node.x, y: node.y, healTarget: patient, ability: ab, reach: reach };
      }
    });
    if (best) { AI.executePlan(unit, best, done); return; }
  }
  // ultimate heal when the party is hurting
  if (unit.ultCharge >= 100 && cls.ultimate.kind === "heal") {
    var hurtCount = Engine.living("player").filter(function (a) { return a.hp < a.maxHp * 0.7; }).length;
    if (hurtCount >= 2) {
      Engine.useAbility(unit, cls.ultimate, unit.x, unit.y);
      if (done) done();
      return;
    }
  }
  // buff ultimates / stances when enemies are near
  if (unit.ultCharge >= 100 && cls.ultimate.kind === "buff") {
    var nearFoes = Engine.living("enemy").filter(function (e) { return DATA.dist(e, unit) <= 5; }).length;
    if (nearFoes >= 2) {
      Engine.useAbility(unit, cls.ultimate, unit.x, unit.y);
      if (done) done();
      return;
    }
  }
  // capture objective: one hero beelines for the seize tile
  if (mission.objective === "capture") {
    var gate2 = AI.findTile("G");
    var heroesAlive = Engine.living("player").filter(function (h) { return !h.ward; });
    var runner = heroesAlive.slice().sort(function (a, b) {
      return (Math.abs(a.x - gate2.x) + Math.abs(a.y - gate2.y)) -
             (Math.abs(b.x - gate2.x) + Math.abs(b.y - gate2.y));
    })[0];
    if (gate2 && runner === unit) {
      var planGate = AI.planAdvance(unit, gate2);
      // still attack if a great target is in reach along the way
      var atkPlan = AI.planAttack(unit, AI.heroAbilities(unit));
      if (!atkPlan || atkPlan.score < 42) {
        AI.executePlan(unit, planGate, done);
        return;
      }
    }
  }
  // rescue: nearest hero goes to the prisoner
  if (mission.objective === "rescue" && !G.battle.rescued) {
    var ward = Engine.unitById(G.battle.wardId);
    if (ward) {
      var heroes2 = Engine.living("player").filter(function (h) { return !h.ward; });
      var rescuer = heroes2.slice().sort(function (a, b) { return DATA.dist(a, ward) - DATA.dist(b, ward); })[0];
      if (rescuer === unit) {
        var atk2 = AI.planAttack(unit, AI.heroAbilities(unit));
        if (!atk2 || atk2.score < 46) {
          AI.executePlan(unit, AI.planAdvance(unit, { x: ward.x, y: ward.y }), done);
          return;
        }
      }
    }
  }
  // escort: stay within guarding distance of the ward unless a kill is on offer
  if (mission.objective === "escort") {
    var wardE = Engine.unitById(G.battle.wardId);
    if (wardE && wardE.alive && DATA.dist(unit, wardE) > 3) {
      var atkE = AI.planAttack(unit, AI.heroAbilities(unit));
      if (!atkE || atkE.score < 44) {
        AI.executePlan(unit, AI.planAdvance(unit, { x: wardE.x, y: wardE.y }), done);
        return;
      }
    }
  }
  // defend/survive: hold position near the objective, attack in reach
  var plan = AI.planAttack(unit, AI.heroAbilities(unit));
  if (plan && plan.score > -18) { AI.executePlan(unit, plan, done); return; }
  if (mission.objective === "defend" || mission.objective === "survive") {
    // stay near the fortress/village tiles, pick good ground
    var anchor = AI.findTile("C") || AI.findTile("V") || { x: 7, y: 5 };
    var hold = AI.planAdvance(unit, anchor);
    if (hold) {
      // do not wander far from the anchor
      if (Math.abs(hold.x - anchor.x) + Math.abs(hold.y - anchor.y) <= 4) {
        AI.executePlan(unit, hold, done);
        return;
      }
    }
    unit.acted = true; unit.moved = true;
    if (done) done();
    return;
  }
  var advance = AI.planAdvance(unit, null);
  AI.executePlan(unit, advance, done);
};
AI.findTile = function (ch) {
  if (!G.battle) return null;
  for (var y = 0; y < Engine.H; y++) {
    for (var x = 0; x < Engine.W; x++) {
      if (G.battle.grid[y][x] === ch) return { x: x, y: y };
    }
  }
  return null;
};

/* Run one full auto-battle player turn, then end the turn. */
AI.autoBattleTurn = function () {
  var b = G.battle;
  if (!b || b.over || b.phase !== "player" || !G.autoBattle) return;
  if (b.turn > 90) { // safety valve against stalemates
    Engine.endBattle(Engine.living("enemy").length === 0, "The battle drags beyond legend.");
    return;
  }
  var queue = Engine.initiativeOrder().filter(function (u) {
    return u.side === "player" && u.alive && !u.acted;
  });
  var idx = 0;
  var next = function () {
    if (!G.battle || G.battle.over) return;
    if (!G.autoBattle) { Engine.update(); return; }
    if (idx >= queue.length) { Engine.endPlayerTurn(); return; }
    var unit = queue[idx++];
    if (!unit.alive || unit.acted) { next(); return; }
    G.selectedId = unit.id;
    Engine.update();
    AI.actHero(unit, function () {
      Engine.checkBattleEnd();
      Engine.update();
      if (G.battle && !G.battle.over) {
        if (G.instant) next();
        else setTimeout(next, Math.max(70, 380 / (G.meta ? G.meta.settings.animSpeed : 1)));
      }
    });
  };
  next();
};
