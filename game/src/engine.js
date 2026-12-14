"use strict";
/* ============================================================
   ENGINE — battle state, movement/pathfinding, combat math,
   statuses, terrain hazards, objectives, boss phases.
   UI/render/audio hook in through Engine.hooks.
   ============================================================ */

var G = {
  meta: null,          // campaign meta-state (see campaign.js)
  battle: null,        // active battle or null
  screen: "title",     // title | campaign | base | battle
  selectedId: null,
  hoverTile: null,
  cursor: { x: 1, y: 5 },
  pendingAbility: null, // ability object awaiting a target
  pendingItem: null,
  autoBattle: false,
  instant: false,       // headless / autotest: no animation delays
  particles: [],
  floaters: [],
  shake: 0,
  time: 0,
  demoMode: false
};

var Engine = {
  hooks: {
    log: function () {},
    update: function () {},
    battleEnd: function () {},
    toast: function () {},
    banner: function () {},
    achievement: function () {}
  },
  uid: 1
};

Engine.log = function (msg, cls) { Engine.hooks.log(msg, cls || ""); };
Engine.update = function () { Engine.hooks.update(); };
Engine.toast = function (msg) { Engine.hooks.toast(msg); };

/* ---------- grid helpers ---------- */
Engine.W = 16;
Engine.H = 12;
Engine.inBounds = function (x, y) { return x >= 0 && y >= 0 && x < Engine.W && y < Engine.H; };
Engine.key = function (x, y) { return x + "," + y; };
Engine.terrainAt = function (x, y) {
  if (!G.battle || !Engine.inBounds(x, y)) return DATA.terrain["."];
  return DATA.terrain[G.battle.grid[y][x]] || DATA.terrain["."];
};
Engine.charAt = function (x, y) {
  if (!G.battle || !Engine.inBounds(x, y)) return ".";
  return G.battle.grid[y][x];
};
Engine.unitAt = function (x, y) {
  if (!G.battle) return null;
  for (var i = 0; i < G.battle.units.length; i++) {
    var u = G.battle.units[i];
    if (u.alive && u.x === x && u.y === y) return u;
  }
  return null;
};
Engine.unitById = function (id) {
  if (!G.battle) return null;
  for (var i = 0; i < G.battle.units.length; i++) {
    if (G.battle.units[i].id === id) return G.battle.units[i];
  }
  return null;
};
Engine.living = function (side) {
  if (!G.battle) return [];
  return G.battle.units.filter(function (u) { return u.alive && u.side === side; });
};
Engine.neighbors = function (x, y) {
  var out = [];
  var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (var i = 0; i < dirs.length; i++) {
    var nx = x + dirs[i][0], ny = y + dirs[i][1];
    if (Engine.inBounds(nx, ny)) out.push({ x: nx, y: ny });
  }
  return out;
};
Engine.tilesInRadius = function (cx, cy, r) {
  var out = [];
  for (var y = cy - r; y <= cy + r; y++) {
    for (var x = cx - r; x <= cx + r; x++) {
      if (Engine.inBounds(x, y)) out.push({ x: x, y: y });
    }
  }
  return out;
};
Engine.initiativeOrder = function () {
  if (!G.battle) return [];
  return G.battle.units.filter(function (u) { return u.alive; })
    .slice().sort(function (a, b) { return Engine.effSpd(b) - Engine.effSpd(a); });
};

/* ---------- effective stats (statuses, perks, equipment) ---------- */
Engine.hasStatus = function (u, id) { return !!(u.statuses && u.statuses[id] && u.statuses[id] > 0); };
Engine.effAtk = function (u) {
  var atk = u.atk;
  if (Engine.hasStatus(u, "weaken")) atk += DATA.statuses.weaken.atkMod;
  if (Engine.hasStatus(u, "fear")) atk += DATA.statuses.fear.atkMod;
  if (Engine.hasStatus(u, "empower")) atk += DATA.statuses.empower.atkMod;
  if (u.enraged) atk += u.enraged;
  // commander aura from adjacent allies
  if (G.battle) {
    var allies = Engine.living(u.side);
    for (var i = 0; i < allies.length; i++) {
      var a = allies[i];
      if (a !== u && a.perkAura && DATA.dist(a, u) === 1) atk += a.perkAura;
    }
  }
  return Math.max(1, atk);
};
Engine.effDef = function (u) { return u.def + Engine.terrainAt(u.x, u.y).def; };
Engine.effSpd = function (u) { return u.spd + (Engine.hasStatus(u, "haste") ? 2 : 0) - (Engine.hasStatus(u, "slow") ? 2 : 0); };
Engine.effMove = function (u) {
  var mv = u.move;
  if (Engine.hasStatus(u, "haste")) mv += 2;
  if (Engine.hasStatus(u, "slow")) mv -= 2;
  if (Engine.hasStatus(u, "rooted")) mv = 0;
  if (G.battle && G.battle.weather === "snow" && u.side === "enemy") mv -= 0; // snow affects costs, not points
  return Math.max(0, mv);
};
Engine.effRange = function (u) {
  var r = u.range.slice();
  if (u.perkRange) r[1] += u.perkRange;
  // high ground extends ranged reach
  if (r[1] > 1 && Engine.terrainAt(u.x, u.y).height >= 1) r[1] += 1;
  return r;
};
Engine.statusList = function (u) {
  var out = [];
  for (var id in u.statuses) {
    if (u.statuses[id] > 0 && DATA.statuses[id]) {
      out.push({ id: id, turns: u.statuses[id], def: DATA.statuses[id] });
    }
  }
  return out;
};

/* ---------- movement: Dijkstra with terrain + zone of control ---------- */
Engine.reachable = function (unit) {
  var result = {};   // key -> {x,y,cost,prev}
  if (!G.battle || !unit.alive) return result;
  var budget = Engine.effMove(unit);
  var startKey = Engine.key(unit.x, unit.y);
  result[startKey] = { x: unit.x, y: unit.y, cost: 0, prev: null };
  var frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  var enemySide = unit.side === "player" ? "enemy" : "player";
  var flying = !!unit.flying;
  while (frontier.length) {
    // pop cheapest
    var bestIdx = 0;
    for (var i = 1; i < frontier.length; i++) {
      if (frontier[i].cost < frontier[bestIdx].cost) bestIdx = i;
    }
    var cur = frontier.splice(bestIdx, 1)[0];
    var curKey = Engine.key(cur.x, cur.y);
    if (result[curKey] && result[curKey].cost < cur.cost) continue;
    // zone of control: a tile adjacent to an enemy stops further movement
    var inZoC = false;
    if (!(cur.x === unit.x && cur.y === unit.y) && !flying) {
      var ns = Engine.neighbors(cur.x, cur.y);
      for (var n = 0; n < ns.length; n++) {
        var occ = Engine.unitAt(ns[n].x, ns[n].y);
        if (occ && occ.side === enemySide && !occ.ward) { inZoC = true; break; }
      }
    }
    if (inZoC) continue;
    var next = Engine.neighbors(cur.x, cur.y);
    for (var j = 0; j < next.length; j++) {
      var t = next[j];
      var terr = Engine.terrainAt(t.x, t.y);
      var step = flying ? 1 : terr.move;
      if (G.battle.weather === "snow" && !flying && (Engine.charAt(t.x, t.y) === "." || Engine.charAt(t.x, t.y) === "R")) step += 1;
      if (step >= 99) continue;
      var occupant = Engine.unitAt(t.x, t.y);
      if (occupant && occupant.side === enemySide) continue; // cannot enter enemy tile
      var newCost = cur.cost + step;
      if (newCost > budget) continue;
      var k = Engine.key(t.x, t.y);
      if (!result[k] || newCost < result[k].cost) {
        result[k] = { x: t.x, y: t.y, cost: newCost, prev: curKey };
        frontier.push({ x: t.x, y: t.y, cost: newCost });
      }
    }
  }
  // destinations must be unoccupied (allies may be passed through)
  for (var key in result) {
    var node = result[key];
    var occ2 = Engine.unitAt(node.x, node.y);
    node.canStop = !occ2 || occ2 === unit;
  }
  return result;
};
Engine.pathTo = function (reachable, x, y) {
  var path = [];
  var k = Engine.key(x, y);
  var guard = 0;
  while (k && reachable[k] && guard++ < 64) {
    path.unshift({ x: reachable[k].x, y: reachable[k].y });
    k = reachable[k].prev;
  }
  return path;
};
/* simple A*-ish distance field toward a target (for AI) */
Engine.distanceField = function (unit) {
  var dist = {};
  var start = Engine.key(unit.x, unit.y);
  dist[start] = 0;
  var queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  var enemySide = unit.side === "player" ? "enemy" : "player";
  while (queue.length) {
    var bestIdx = 0;
    for (var i = 1; i < queue.length; i++) if (queue[i].cost < queue[bestIdx].cost) bestIdx = i;
    var cur = queue.splice(bestIdx, 1)[0];
    var ns = Engine.neighbors(cur.x, cur.y);
    for (var j = 0; j < ns.length; j++) {
      var t = ns[j];
      var terr = Engine.terrainAt(t.x, t.y);
      var step = unit.flying ? 1 : terr.move;
      if (step >= 99) continue;
      var occ = Engine.unitAt(t.x, t.y);
      if (occ && occ.side === enemySide) continue;
      var nc = cur.cost + step;
      var k = Engine.key(t.x, t.y);
      if (dist[k] === undefined || nc < dist[k]) {
        dist[k] = nc;
        queue.push({ x: t.x, y: t.y, cost: nc });
      }
    }
  }
  return dist;
};

/* ---------- combat forecast ---------- */
Engine.isFlanking = function (attacker, defender) {
  // flank: another ally of the attacker is adjacent to the defender
  var allies = Engine.living(attacker.side);
  for (var i = 0; i < allies.length; i++) {
    var a = allies[i];
    if (a !== attacker && !a.ward && DATA.dist(a, defender) === 1) return true;
  }
  return false;
};
Engine.forecast = function (attacker, defender, ability, fromPos) {
  ability = ability || { mult: 1, kind: "damage" };
  var pos = fromPos || attacker;
  var d = Math.abs(pos.x - defender.x) + Math.abs(pos.y - defender.y);
  var ranged = d > 1;
  var hit = 88;
  hit += (Engine.effSpd(attacker) - Engine.effSpd(defender)) * 2;
  if (attacker.perkHit) hit += attacker.perkHit;
  if (ability.sureHit) hit += ability.sureHit;
  var defTerr = Engine.terrainAt(defender.x, defender.y);
  hit -= defTerr.cover;
  hit -= defTerr.avoid;
  var atkTerr = Engine.terrainAt(pos.x, pos.y);
  var heightDiff = atkTerr.height - defTerr.height;
  hit += heightDiff * 10;
  if (G.battle) {
    var w = DATA.weather[G.battle.weather];
    var dp = DATA.dayPhase[G.battle.dayPhase];
    if (w) hit += ranged ? w.rangedHitMod : w.hitMod;
    if (dp) hit += dp.hitMod;
    // vision limit in fog/night: long shots are nearly blind
    var vision = Math.min(w ? w.vision : 99, dp ? dp.vision : 99);
    if (d > vision) hit -= 40;
  }
  if (Engine.hasStatus(attacker, "blind")) hit += DATA.statuses.blind.hitMod;
  if (Engine.hasStatus(attacker, "fear")) hit += DATA.statuses.fear.hitMod;
  var flanking = Engine.isFlanking(attacker, defender);
  if (flanking) hit += 10;
  hit = DATA.clamp(Math.round(hit), 5, 100);

  var mult = ability.mult || 1;
  var raw = Engine.effAtk(attacker) * mult;
  if (ability.chargeBonus && attacker.movedTiles) raw += attacker.movedTiles * 1.6;
  if (flanking) raw *= 1.15;
  if (ability.backstabBonus && flanking) raw *= 1.5;
  if (heightDiff > 0) raw *= 1 + heightDiff * 0.15;
  if (Engine.hasStatus(defender, "marked")) raw *= DATA.statuses.marked.takenMod;
  if (defender.boss && attacker.perkBossDmg) raw *= attacker.perkBossDmg;
  var dmg = Math.max(1, Math.round(raw - Engine.effDef(defender)));
  var critChance = DATA.clamp((attacker.crit || 5) + (flanking ? 10 : 0), 0, 80);
  var critDmg = Math.max(1, Math.round(dmg * 1.6));
  // counterattack?
  var counter = null;
  var defRange = Engine.effRange(defender);
  if (defender.alive && !defender.ward && d >= defRange[0] && d <= defRange[1] &&
      !Engine.hasStatus(defender, "stun") && !Engine.hasStatus(defender, "frozen")) {
    var cRaw = Engine.effAtk(defender);
    var cDmg = Math.max(1, Math.round(cRaw - (attacker.def + atkTerr.def)));
    counter = { dmg: cDmg, hit: DATA.clamp(80 - atkTerr.cover, 5, 100) };
  }
  return {
    hit: hit, dmg: dmg, critChance: critChance, critDmg: critDmg,
    flanking: flanking, heightDiff: heightDiff, counter: counter,
    lethal: dmg >= defender.hp, dist: d
  };
};

/* ---------- particles & floaters (render reads these) ---------- */
Engine.burst = function (x, y, color, count, speed) {
  if (G.instant) return;
  for (var i = 0; i < (count || 14); i++) {
    var a = Math.random() * Math.PI * 2;
    var sp = (0.4 + Math.random()) * (speed || 1.6);
    G.particles.push({
      x: x + 0.5, y: y + 0.5,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.8,
      life: 0.55 + Math.random() * 0.5, maxLife: 1,
      color: color, size: 2 + Math.random() * 3.4, gravity: 2.6
    });
  }
};
Engine.floater = function (x, y, text, color, big) {
  if (G.instant) return;
  G.floaters.push({ x: x + 0.5, y: y, text: text, color: color || "#fff", life: 1.15, big: !!big });
};
Engine.shakeScreen = function (amt) { if (!G.instant) G.shake = Math.max(G.shake, amt || 6); };

/* ---------- status application ---------- */
Engine.applyStatus = function (unit, statusId, turns, chance) {
  if (!unit.alive || !DATA.statuses[statusId]) return false;
  if (chance !== undefined && Math.random() * 100 >= chance) return false;
  if (statusId === "shield") unit.shieldHp = (unit.shieldHp || 0) + DATA.statuses.shield.absorb;
  unit.statuses[statusId] = Math.max(unit.statuses[statusId] || 0, turns || 1);
  Engine.floater(unit.x, unit.y, DATA.statuses[statusId].icon + " " + DATA.statuses[statusId].name,
    DATA.statuses[statusId].color, false);
  return true;
};
Engine.cleanse = function (unit) {
  var bad = ["burn", "poison", "bleed", "stun", "slow", "weaken", "blind", "marked", "rooted", "fear", "frozen"];
  bad.forEach(function (id) { delete unit.statuses[id]; });
};

/* ---------- damage & death ---------- */
Engine.dealDamage = function (target, amount, source, opts) {
  opts = opts || {};
  if (!target.alive || amount <= 0) return 0;
  var remaining = amount;
  if (target.shieldHp > 0 && !opts.pierce) {
    var absorbed = Math.min(target.shieldHp, remaining);
    target.shieldHp -= absorbed;
    remaining -= absorbed;
    if (absorbed > 0) Engine.floater(target.x, target.y, "🛡 " + absorbed, "#8fd0ff", false);
    if (target.shieldHp <= 0) delete target.statuses.shield;
  }
  target.hp -= remaining;
  target.lastAttackerId = source ? source.id : null;
  Engine.burst(target.x, target.y, opts.color || "#e5484d", opts.crit ? 26 : 14, opts.crit ? 2.4 : 1.6);
  Engine.floater(target.x, target.y, (opts.crit ? "CRIT " : "") + "-" + amount,
    opts.crit ? "#ffb347" : (target.side === "player" ? "#ff9d9d" : "#ffe9a8"), opts.crit);
  if (target.side === "player") AudioSys.play("hurt");
  // ultimate charge from taking damage
  if (target.ultCharge !== undefined) {
    target.ultCharge = Math.min(100, target.ultCharge + amount * 0.55 * (target.perkUltRate || 1));
  }
  if (target.hp <= 0) {
    Engine.killUnit(target, source, opts);
  } else if (target.boss) {
    Engine.checkBossPhases(target);
  }
  return amount;
};
Engine.healUnit = function (target, amount, source) {
  if (!target.alive) return 0;
  var healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  if (healed > 0) {
    Engine.floater(target.x, target.y, "+" + healed, "#7ee787", false);
    Engine.burst(target.x, target.y, "#7ee787", 10, 1.1);
  }
  return healed;
};
Engine.killUnit = function (unit, killer, opts) {
  opts = opts || {};
  unit.hp = 0;
  unit.alive = false;
  unit.deathTime = G.time;
  Engine.burst(unit.x, unit.y, unit.color || "#ffffff", 30, 2.4);
  Engine.floater(unit.x, unit.y, "☠", "#ffffff", true);
  AudioSys.play("death");
  if (unit.side === "enemy") {
    Engine.log(unit.name + " is slain!", "good");
    if (G.battle) {
      G.battle.stats.kills++;
      G.battle.lootGold += unit.gold || 0;
      if (opts.byBarrel) Engine.hooks.achievement("barrel_king");
      if (unit.boss) Engine.hooks.achievement("boss_slayer");
      // loot drop chance
      if (Math.random() < (unit.boss ? 1 : 0.16)) {
        var pool = DATA.items.filter(function (i) {
          return unit.boss ? (i.rarity === "epic" || i.rarity === "legendary")
                           : (i.rarity === "common" || i.rarity === "uncommon" || i.rarity === "rare");
        });
        var drop = pool[Math.floor(Math.random() * pool.length)];
        G.battle.lootItems.push(drop.id);
        Engine.log("💎 " + unit.name + " dropped: " + drop.name + " (" + drop.rarity + ")", "sys");
      }
    }
    if (killer && killer.side === "player" && killer.heroRef) {
      Engine.gainXp(killer, unit.xp || 20);
      killer.ultCharge = Math.min(100, (killer.ultCharge || 0) + 18 * (killer.perkUltRate || 1));
    }
  } else if (unit.ward) {
    Engine.log("💔 " + unit.name + " has fallen!", "bad");
  } else {
    Engine.log("💔 " + unit.name + " has fallen!", "bad");
    if (G.battle) G.battle.stats.heroesFallen++;
    Engine.shakeScreen(7);
  }
  Engine.checkBattleEnd();
};
Engine.gainXp = function (unit, amount) {
  if (!unit.heroRef) return;
  var meta = G.meta;
  var mult = 1;
  if (meta && meta.facilities) mult += (meta.facilities.barracks || 0) * 0.08;
  if (meta) mult *= DATA.difficulty[meta.difficulty].xp;
  var gained = Math.round(amount * mult);
  unit.xpGained = (unit.xpGained || 0) + gained;
  Engine.floater(unit.x, unit.y, "+" + gained + " XP", "#9fb4ff", false);
};

/* ---------- boss phases ---------- */
Engine.checkBossPhases = function (boss) {
  if (!boss.phases) return;
  var frac = boss.hp / boss.maxHp;
  boss.phases.forEach(function (phase, idx) {
    if (phase.done || frac > phase.at) return;
    phase.done = true;
    Engine.log("⚠ " + phase.shout, "crit");
    Engine.toast(phase.shout);
    AudioSys.play("horn");
    Engine.shakeScreen(8);
    if (phase.kind === "enrage") {
      boss.enraged = (boss.enraged || 0) + (phase.atkBonus || 5);
      Engine.applyStatus(boss, "empower", 99, 100);
      Engine.burst(boss.x, boss.y, "#ff5d3c", 40, 2.6);
    } else if (phase.kind === "shield") {
      boss.shieldHp = (boss.shieldHp || 0) + (phase.amount || 25);
      boss.statuses.shield = 99;
      Engine.burst(boss.x, boss.y, "#8fd0ff", 30, 1.8);
    } else if (phase.kind === "summon") {
      (phase.adds || []).forEach(function (enemyId) {
        var spot = Engine.freeTileNear(boss.x, boss.y, 2);
        if (spot) {
          var add = Engine.spawnEnemy(enemyId, spot.x, spot.y, G.battle.mission.enemyLevel);
          Engine.burst(spot.x, spot.y, "#c39bd3", 22, 1.8);
          Engine.log("👹 " + add.name + " joins the battle!", "bad");
        }
      });
    } else if (phase.kind === "teleport") {
      var dest = Engine.randomFreeTile(3, 6, boss);
      if (dest) {
        Engine.burst(boss.x, boss.y, "#c39bd3", 26, 2);
        boss.x = dest.x; boss.y = dest.y;
        Engine.burst(boss.x, boss.y, "#c39bd3", 26, 2);
      }
    } else if (phase.kind === "telegraph") {
      var heroes = Engine.living("player").filter(function (u) { return !u.ward; });
      if (heroes.length) {
        var target = heroes[Math.floor(Math.random() * heroes.length)];
        G.battle.telegraphs.push({
          x: target.x, y: target.y, radius: phase.radius || 2,
          damage: phase.damage || 22, sourceId: boss.id, turnsLeft: 1
        });
        Engine.log("🔴 A cataclysm is telegraphed around " + target.name + " — move away!", "crit");
      }
    }
    Engine.update();
  });
};
Engine.freeTileNear = function (cx, cy, radius) {
  var candidates = [];
  for (var y = cy - radius; y <= cy + radius; y++) {
    for (var x = cx - radius; x <= cx + radius; x++) {
      if (!Engine.inBounds(x, y)) continue;
      if (Engine.terrainAt(x, y).move >= 99) continue;
      if (Engine.unitAt(x, y)) continue;
      candidates.push({ x: x, y: y, d: Math.abs(x - cx) + Math.abs(y - cy) });
    }
  }
  candidates.sort(function (a, b) { return a.d - b.d; });
  return candidates[0] || null;
};
Engine.randomFreeTile = function (minDistFromHeroes, tries, unit) {
  var heroes = Engine.living("player");
  for (var i = 0; i < (tries || 6) * 8; i++) {
    var x = Math.floor(Math.random() * Engine.W);
    var y = Math.floor(Math.random() * Engine.H);
    if (Engine.terrainAt(x, y).move >= 99) continue;
    if (Engine.unitAt(x, y)) continue;
    var ok = true;
    for (var j = 0; j < heroes.length; j++) {
      if (Math.abs(heroes[j].x - x) + Math.abs(heroes[j].y - y) < (minDistFromHeroes || 3)) { ok = false; break; }
    }
    if (ok) return { x: x, y: y };
  }
  return Engine.freeTileNear(unit ? unit.x : 8, unit ? unit.y : 6, 3);
};

/* ---------- unit construction ---------- */
Engine.makeHeroUnit = function (hero, x, y) {
  var cls = DATA.classById[hero.classId];
  var u = {
    id: Engine.uid++, side: "player", heroRef: hero,
    name: hero.name, classId: hero.classId, title: hero.title,
    color: cls.color, cloak: cls.cloak, weapon: cls.weapon,
    x: x, y: y, level: hero.level,
    maxHp: hero.maxHp, hp: hero.maxHp,
    atk: hero.atk, def: hero.def, spd: hero.spd,
    move: cls.move, range: cls.range.slice(), crit: cls.crit,
    alive: true, moved: false, acted: false, movedTiles: 0,
    statuses: {}, cooldowns: {}, ultCharge: 25, shieldHp: 0,
    facing: 1, anim: null, xpGained: 0, ward: false, boss: false
  };
  // equipment
  ["weapon", "armor", "trinket"].forEach(function (slot) {
    var itemId = hero.equipment[slot];
    if (!itemId) return;
    var item = DATA.itemById[itemId];
    if (!item) return;
    if (item.atk) u.atk += item.atk;
    if (item.def) u.def += item.def;
    if (item.hp) { u.maxHp += item.hp; u.hp += item.hp; }
    if (item.crit) u.crit += item.crit;
    if (item.move) u.move += item.move;
    if (item.hit) u.perkHit = (u.perkHit || 0) + item.hit;
    if (item.regen) u.perkRegen = (u.perkRegen || 0) + item.regen;
  });
  // perks
  (hero.perks || []).forEach(function (perkId) {
    var perk = null;
    DATA.perks.forEach(function (p) { if (p.id === perkId) perk = p; });
    if (!perk) return;
    var a = perk.apply;
    if (a.hp) { u.maxHp += a.hp; u.hp += a.hp; }
    if (a.atk) u.atk += a.atk;
    if (a.def) u.def += a.def;
    if (a.move) u.move += a.move;
    if (a.hit) u.perkHit = (u.perkHit || 0) + a.hit;
    if (a.crit) u.crit += a.crit;
    if (a.lifesteal) u.perkLifesteal = a.lifesteal;
    if (a.ultRate) u.perkUltRate = a.ultRate;
    if (a.regen) u.perkRegen = (u.perkRegen || 0) + a.regen;
    if (a.bossDmg) u.perkBossDmg = a.bossDmg;
    if (a.thorns) u.perkThorns = a.thorns;
    if (a.range) u.perkRange = a.range;
    if (a.aura) u.perkAura = a.aura;
  });
  // stronghold library bonus
  if (G.meta && G.meta.facilities && G.meta.facilities.library >= 3) u.crit += 5;
  if (G.meta && G.meta.facilities && G.meta.facilities.library > 0) {
    u.perkUltRate = (u.perkUltRate || 1) + G.meta.facilities.library * 0.12;
  }
  u.hp = u.maxHp;
  return u;
};
Engine.spawnEnemy = function (enemyId, x, y, level, ngScale) {
  var def = DATA.enemyById[enemyId];
  var diff = G.meta ? DATA.difficulty[G.meta.difficulty] : DATA.difficulty.normal;
  var lvl = level || 1;
  var hpScale = (1 + (lvl - 1) * (def.boss ? 0.035 : 0.11)) * diff.enemyHp * (ngScale || 1);
  var atkScale = (1 + (lvl - 1) * (def.boss ? 0.03 : 0.07)) * diff.enemyAtk * (ngScale ? 1 + (ngScale - 1) * 0.6 : 1);
  var u = {
    id: Engine.uid++, side: "enemy", enemyId: enemyId,
    name: def.name, classId: null, ai: def.ai,
    color: def.color, cloak: def.cloak, weapon: def.weapon,
    x: x, y: y, level: lvl,
    maxHp: Math.round(def.hp * hpScale), hp: Math.round(def.hp * hpScale),
    atk: Math.round(def.atk * atkScale), def: def.def + Math.floor((lvl - 1) / 3),
    spd: def.spd, move: def.move, range: def.range.slice(), crit: 6,
    alive: true, moved: false, acted: false, movedTiles: 0,
    statuses: {}, cooldowns: {}, ultCharge: 0, shieldHp: 0,
    facing: -1, anim: null, ward: false,
    boss: !!def.boss, healer: !!def.healer, flying: !!def.flying,
    undead: !!def.undead, aoe: def.aoe || 0, onHitStatus: def.status || null,
    xp: def.xp, gold: def.gold, enraged: 0
  };
  if (def.boss) {
    u.phases = (def.phases || []).map(function (p) {
      var copy = {};
      for (var k in p) copy[k] = p[k];
      copy.done = false;
      return copy;
    });
    u.quote = def.quote;
  }
  if (G.battle) G.battle.units.push(u);
  return u;
};
Engine.makeWard = function (wardDef) {
  return {
    id: Engine.uid++, side: "player", ward: true,
    name: wardDef.name, classId: null, color: "#f2d98c", cloak: "#8a7a3a", weapon: "staff",
    x: wardDef.x, y: wardDef.y, level: 1,
    maxHp: 52, hp: 52, atk: 4, def: 4, spd: 7, move: 5, range: [1, 1], crit: 0,
    alive: true, moved: false, acted: false, movedTiles: 0,
    statuses: {}, cooldowns: {}, ultCharge: 0, shieldHp: 0,
    facing: 1, anim: null, boss: false, escort: !!wardDef.escort
  };
};

/* ---------- battle setup ---------- */
Engine.startBattle = function (missionId, opts) {
  opts = opts || {};
  var mission = DATA.missionById[missionId];
  var meta = G.meta;
  var grid = mission.map.map(function (row) { return row.split(""); });
  var barrels = {};
  for (var y = 0; y < Engine.H; y++) {
    for (var x = 0; x < Engine.W; x++) {
      if (grid[y][x] === "B") barrels[Engine.key(x, y)] = 10;
    }
  }
  G.battle = {
    mission: mission,
    grid: grid,
    units: [],
    turn: 1,
    phase: "player", // player | enemy | done
    weather: mission.weather,
    dayPhase: mission.day,
    barrels: barrels,
    fires: {},        // key -> turns left
    telegraphs: [],
    lootGold: 0,
    lootItems: [],
    rescued: false,
    wardHarmed: false,
    choiceEffect: opts.choiceEffect || null,
    stats: { kills: 0, heroesFallen: 0, crits: 0, ultimates: 0, damageDealt: 0, turns: 1 },
    reinforcementsPending: (mission.reinforcements || []).slice(),
    over: false,
    victory: false
  };
  G.selectedId = null;
  G.pendingAbility = null;
  G.pendingItem = null;
  G.particles = [];
  G.floaters = [];

  // deploy heroes (up to 6, chosen in campaign layer; default first six fit)
  var deployHeroes = opts.heroes || meta.heroes.filter(function (h) { return h.recruited && !h.dead && !h.injured; }).slice(0, 6);
  deployHeroes.forEach(function (hero, i) {
    var spot = mission.deploy[i % mission.deploy.length];
    var u = Engine.makeHeroUnit(hero, spot[0], spot[1]);
    G.battle.units.push(u);
  });
  // ward
  if (mission.ward) {
    var ward = Engine.makeWard(mission.ward);
    G.battle.units.push(ward);
    G.battle.wardId = ward.id;
  }
  // enemies
  var ngScale = meta && meta.ngPlus ? 1 + meta.ngPlus * 0.35 : 1;
  mission.enemies.forEach(function (e) {
    Engine.spawnEnemy(e[0], e[1], e[2], mission.enemyLevel, ngScale);
  });
  // choice effects
  var eff = G.battle.choiceEffect;
  if (eff === "defy") {
    Engine.living("player").forEach(function (u) { if (!u.ward) Engine.applyStatus(u, "empower", 3, 100); });
    Engine.living("enemy").forEach(function (u) { if (u.boss) u.enraged += 2; });
  } else if (eff === "pay200" || eff === "tribute") {
    Engine.living("enemy").forEach(function (u) { Engine.applyStatus(u, "weaken", 3, 100); });
  } else if (eff === "restore") {
    Engine.living("player").forEach(function (u) {
      if (!u.ward) { Engine.applyStatus(u, "shield", 3, 100); Engine.applyStatus(u, "regen", 3, 100); }
    });
  } else if (eff === "claim") {
    Engine.living("player").forEach(function (u) {
      if (!u.ward) { Engine.applyStatus(u, "empower", 99, 100); u.maxHp = Math.round(u.maxHp * 0.9); u.hp = Math.min(u.hp, u.maxHp); }
    });
  }
  // walls facility helps in defend missions
  if (mission.objective === "defend" && meta && meta.facilities && meta.facilities.walls > 0) {
    Engine.living("player").forEach(function (u) { u.def += meta.facilities.walls; });
  }
  G.screen = "battle";
  Engine.log("⚔ " + mission.name + " — " + mission.objectiveText, "sys");
  Engine.log(DATA.weather[mission.weather].icon + " " + DATA.weather[mission.weather].name +
    " · " + DATA.dayPhase[mission.day].icon + " " + DATA.dayPhase[mission.day].name, "sys");
  var boss = Engine.living("enemy").filter(function (u) { return u.boss; })[0];
  if (boss && boss.quote) Engine.log("👑 " + boss.name + ": \"" + boss.quote + "\"", "crit");
  AudioSys.setMood(boss ? "boss" : "battle");
  AudioSys.startMusic(boss ? "boss" : "battle");
  Engine.hooks.banner("Turn 1 — Your Move");
  Engine.update();
  return G.battle;
};

/* ---------- attacking ---------- */
Engine.basicAbility = { id: "attack", name: "Attack", icon: "⚔", kind: "damage", mult: 1, aoe: 0, cd: 0 };

Engine.performAttack = function (attacker, defender, ability, opts) {
  opts = opts || {};
  ability = ability || Engine.basicAbility;
  if (!attacker.alive || !defender.alive) return null;
  attacker.facing = defender.x >= attacker.x ? 1 : -1;
  attacker.anim = { t: 0, dx: (defender.x - attacker.x) * 0.28, dy: (defender.y - attacker.y) * 0.28, kind: "lunge" };
  var fc = Engine.forecast(attacker, defender, ability);
  var roll = Math.random() * 100;
  var hit = roll < fc.hit;
  var result = { hit: hit, crit: false, dmg: 0, killed: false, forecast: fc };
  // sound by weapon / ability
  if (ability.id === "fireball" || ability.id === "meteor" || ability.id === "bomb") AudioSys.play("fire");
  else if (ability.id === "chain" || ability.id === "tempest") AudioSys.play("lightning");
  else if (ability.id === "frost_nova") AudioSys.play("ice");
  else if (attacker.weapon === "bow") AudioSys.play("bow");
  else if (attacker.weapon === "staff" || attacker.weapon === "orb" || attacker.weapon === "lyre") AudioSys.play("magic");
  else AudioSys.play("sword");

  if (!hit) {
    Engine.floater(defender.x, defender.y, "MISS", "#b0b7c3", false);
    Engine.log(attacker.name + " attacks " + defender.name + " — miss! (" + fc.hit + "%)", "");
  } else {
    var crit = Math.random() * 100 < fc.critChance;
    var dmg = crit ? fc.critDmg : fc.dmg;
    // execute mechanic
    if (ability.execute && defender.hp / defender.maxHp <= ability.execute) {
      dmg = Math.max(dmg, defender.hp);
      Engine.log("🌑 " + attacker.name + " executes " + defender.name + "!", "crit");
    }
    result.crit = crit;
    result.dmg = dmg;
    if (crit && G.battle) G.battle.stats.crits++;
    if (crit) AudioSys.play("crit");
    var tags = [];
    if (fc.flanking) tags.push("flank");
    if (fc.heightDiff > 0) tags.push("high ground");
    Engine.log(attacker.name + (ability.id === "attack" ? " attacks " : " uses " + ability.name + " on ") +
      defender.name + " for " + dmg + (crit ? " CRITICAL" : "") +
      (tags.length ? " (" + tags.join(", ") + ")" : "") + ".",
      crit ? "crit" : (defender.side === "player" ? "bad" : "good"));
    if (attacker.side === "player" && G.battle) G.battle.stats.damageDealt += dmg;
    Engine.dealDamage(defender, dmg, attacker, { crit: crit, color: attacker.color });
    result.killed = !defender.alive;
    if (defender.ward && G.battle) G.battle.wardHarmed = true;
    // on-hit statuses from ability or enemy type
    if (defender.alive && ability.status) {
      if (Engine.applyStatus(defender, ability.status[0], ability.status[1], ability.status[2])) {
        Engine.log(defender.name + " is " + DATA.statuses[ability.status[0]].name + ".", "");
      }
    }
    if (defender.alive && attacker.onHitStatus && ability.id === "attack") {
      Engine.applyStatus(defender, attacker.onHitStatus[0], attacker.onHitStatus[1], attacker.onHitStatus[2]);
    }
    // lifesteal / thorns
    if (attacker.perkLifesteal && attacker.alive) {
      Engine.healUnit(attacker, Math.round(dmg * attacker.perkLifesteal), attacker);
    }
    if (defender.alive && defender.perkThorns && DATA.dist(attacker, defender) === 1) {
      Engine.dealDamage(attacker, defender.perkThorns, defender, { color: "#57c84e" });
    }
    // combo follow-up from an adjacent ally
    if (defender.alive && fc.flanking && !opts.noCombo && Math.random() < 0.3) {
      var allies = Engine.living(attacker.side).filter(function (a) {
        return a !== attacker && !a.ward && DATA.dist(a, defender) === 1;
      });
      if (allies.length) {
        var partner = allies[0];
        var comboDmg = Math.max(1, Math.round(Engine.effAtk(partner) * 0.5 - Engine.effDef(defender)));
        Engine.log("🔗 Combo! " + partner.name + " follows up for " + comboDmg + ".", "good");
        Engine.dealDamage(defender, comboDmg, partner, { color: partner.color });
        result.killed = !defender.alive;
      }
    }
    // ultimate charge for dealing damage
    if (attacker.ultCharge !== undefined) {
      attacker.ultCharge = Math.min(100, attacker.ultCharge + 9 * (attacker.perkUltRate || 1));
    }
  }
  // counterattack
  if (!opts.noCounter && defender.alive && attacker.alive && fc.counter && ability.kind === "damage") {
    if (Math.random() * 100 < fc.counter.hit) {
      Engine.log("↩ " + defender.name + " counterattacks " + attacker.name + " for " + fc.counter.dmg + ".",
        attacker.side === "player" ? "bad" : "good");
      defender.anim = { t: 0, dx: (attacker.x - defender.x) * 0.28, dy: (attacker.y - defender.y) * 0.28, kind: "lunge" };
      Engine.dealDamage(attacker, fc.counter.dmg, defender, { color: defender.color });
    } else {
      Engine.floater(attacker.x, attacker.y, "MISS", "#b0b7c3", false);
      Engine.log("↩ " + defender.name + "'s counterattack misses.", "");
    }
  }
  Engine.update();
  return result;
};

/* ---------- abilities (AoE, heal, buff, chain, dash) ---------- */
Engine.abilityTargets = function (unit, ability) {
  // returns list of valid target tiles
  var out = [];
  var range = ability.range || [1, 1];
  for (var y = 0; y < Engine.H; y++) {
    for (var x = 0; x < Engine.W; x++) {
      var d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
      if (d < range[0] || d > range[1]) continue;
      out.push({ x: x, y: y });
    }
  }
  return out;
};
Engine.useAbility = function (unit, ability, tx, ty) {
  if (!unit.alive || unit.acted) return false;
  var isUlt = ability.cd === 0 && unit.classId &&
    DATA.classById[unit.classId].ultimate.id === ability.id;
  if (isUlt) {
    if (unit.ultCharge < 100) { Engine.toast("Ultimate not charged yet (" + Math.floor(unit.ultCharge) + "%)"); return false; }
    unit.ultCharge = 0;
    if (G.battle) G.battle.stats.ultimates++;
    if (G.battle && G.battle.stats.ultimates >= 3) Engine.hooks.achievement("ult_spam");
    AudioSys.play("ultimate");
    Engine.shakeScreen(9);
    Engine.log("🌟 " + unit.name + " unleashes " + ability.name + "!", "crit");
    Engine.hooks.banner(ability.icon + " " + ability.name);
  } else if (ability.cd > 0) {
    unit.cooldowns[ability.id] = ability.cd;
  }
  unit.acted = true;
  unit.moved = true;
  var enemySide = unit.side === "player" ? "enemy" : "player";

  // dash abilities: move adjacent to the target first
  if (ability.dash) {
    var spot = Engine.freeTileNear(tx, ty, 1);
    var targetUnit = Engine.unitAt(tx, ty);
    if (targetUnit && spot && DATA.dist(unit, targetUnit) > 1) {
      Engine.burst(unit.x, unit.y, unit.color, 14, 1.4);
      unit.x = spot.x; unit.y = spot.y;
      Engine.burst(unit.x, unit.y, unit.color, 14, 1.4);
    }
  }

  var center = ability.selfCenter || ability.self ? { x: unit.x, y: unit.y } : { x: tx, y: ty };
  var radius = ability.aoe || 0;
  var tiles = radius > 0 ? Engine.tilesInRadius(center.x, center.y, radius) : [center];

  if (ability.kind === "heal") {
    AudioSys.play("heal");
    var healAmt = (ability.heal || 12) + Math.round(Engine.effAtk(unit) / 2);
    var healedAny = false;
    tiles.forEach(function (t) {
      var u = Engine.unitAt(t.x, t.y);
      if (u && u.side === unit.side) {
        Engine.healUnit(u, healAmt, unit);
        if (ability.cleanse) Engine.cleanse(u);
        if (ability.status) Engine.applyStatus(u, ability.status[0], ability.status[1], ability.status[2]);
        if (ability.alsoStatus) Engine.applyStatus(u, ability.alsoStatus[0], ability.alsoStatus[1], ability.alsoStatus[2]);
        healedAny = true;
      }
    });
    if (!healedAny && radius === 0) Engine.healUnit(unit, healAmt, unit);
    Engine.log(unit.name + " uses " + ability.name + ".", "good");
  } else if (ability.kind === "buff") {
    AudioSys.play("heal");
    var buffed = 0;
    tiles.forEach(function (t) {
      var u = Engine.unitAt(t.x, t.y);
      if (u && u.side === unit.side) {
        if (ability.status) Engine.applyStatus(u, ability.status[0], ability.status[1], ability.status[2]);
        if (ability.alsoStatus) Engine.applyStatus(u, ability.alsoStatus[0], ability.alsoStatus[1], ability.alsoStatus[2]);
        buffed++;
      }
    });
    if (ability.self && buffed === 0) {
      if (ability.status) Engine.applyStatus(unit, ability.status[0], ability.status[1], ability.status[2]);
      if (ability.alsoStatus) Engine.applyStatus(unit, ability.alsoStatus[0], ability.alsoStatus[1], ability.alsoStatus[2]);
    }
    Engine.log(unit.name + " uses " + ability.name + ".", "good");
  } else if (ability.kind === "debuff" && (!ability.mult || ability.mult === 0)) {
    AudioSys.play("magic");
    tiles.forEach(function (t) {
      var u = Engine.unitAt(t.x, t.y);
      if (u && u.side === enemySide && ability.status) {
        Engine.applyStatus(u, ability.status[0], ability.status[1], ability.status[2]);
      }
    });
    Engine.log(unit.name + " uses " + ability.name + ".", "");
  } else {
    // damage ability
    var hits = ability.hits || 1;
    for (var h = 0; h < hits; h++) {
      var targets = [];
      tiles.forEach(function (t) {
        var u = Engine.unitAt(t.x, t.y);
        if (u && u.side === enemySide) targets.push(u);
      });
      if (ability.chain) {
        var first = Engine.unitAt(tx, ty);
        if (first && first.side === enemySide) {
          targets = [first];
          var pool = Engine.living(enemySide).filter(function (u) { return u !== first; });
          pool.sort(function (a, b) { return DATA.dist(a, first) - DATA.dist(b, first); });
          for (var c = 0; c < ability.chain - 1 && c < pool.length; c++) {
            if (DATA.dist(pool[c], first) <= 3) targets.push(pool[c]);
          }
        }
      }
      if (!targets.length && h === 0) {
        Engine.log(unit.name + "'s " + ability.name + " hits nothing.", "");
      }
      targets.forEach(function (target, idx) {
        var scaled = ability;
        if (ability.chain && idx > 0) {
          scaled = {};
          for (var k in ability) scaled[k] = ability[k];
          scaled.mult = ability.mult * Math.pow(0.7, idx);
        }
        Engine.performAttack(unit, target, scaled, { noCounter: radius > 0 || !!ability.chain });
      });
    }
    // ignite terrain / detonate barrels in the blast
    if (ability.ignite) {
      tiles.forEach(function (t) { Engine.igniteTile(t.x, t.y, unit); });
    } else {
      tiles.forEach(function (t) {
        if (Engine.charAt(t.x, t.y) === "B") Engine.explodeBarrel(t.x, t.y, unit);
      });
    }
    if (radius > 0) Engine.shakeScreen(5);
  }
  Engine.checkBattleEnd();
  Engine.update();
  return true;
};

/* ---------- hazards: barrels, fire, traps ---------- */
Engine.explodeBarrel = function (x, y, source) {
  var k = Engine.key(x, y);
  if (!G.battle || G.battle.barrels[k] === undefined) return;
  delete G.battle.barrels[k];
  G.battle.grid[y][x] = ".";
  AudioSys.play("explosion");
  Engine.shakeScreen(10);
  Engine.burst(x, y, "#ffb347", 42, 3);
  Engine.burst(x, y, "#ff5d3c", 30, 2.2);
  Engine.floater(x, y, "💥 BOOM", "#ffb347", true);
  Engine.log("💥 A powder barrel explodes!", "crit");
  Engine.tilesInRadius(x, y, 1).forEach(function (t) {
    var u = Engine.unitAt(t.x, t.y);
    if (u) Engine.dealDamage(u, 18, source, { color: "#ffb347", byBarrel: true });
    if (!(t.x === x && t.y === y) && Engine.charAt(t.x, t.y) === "B") {
      // chain reaction
      setTimeout(function () { Engine.explodeBarrel(t.x, t.y, source); }, G.instant ? 0 : 160);
      if (G.instant) Engine.explodeBarrel(t.x, t.y, source);
    }
  });
  Engine.igniteTile(x, y, source);
};
Engine.igniteTile = function (x, y, source) {
  if (!G.battle || !Engine.inBounds(x, y)) return;
  var ch = Engine.charAt(x, y);
  if (ch === "B") { Engine.explodeBarrel(x, y, source); return; }
  if (ch === "~" || ch === "i" || ch === "M" || ch === "l") return;
  var turns = G.battle.weather === "ember" ? 4 : 3;
  if (G.battle.weather === "rain") turns = 2;
  G.battle.fires[Engine.key(x, y)] = turns;
  Engine.burst(x, y, "#ff7b3c", 12, 1.2);
};
Engine.onEnterTile = function (unit, x, y) {
  var terr = Engine.terrainAt(x, y);
  if (terr.trap && !unit.flying) {
    Engine.log("⚠ " + unit.name + " triggers a spike trap!", "bad");
    Engine.dealDamage(unit, terr.trap, null, { color: "#b0b7c3" });
    G.battle.grid[y][x] = ".";
  }
  if (G.battle.fires[Engine.key(x, y)] && !unit.flying) {
    Engine.applyStatus(unit, "burn", 2, 80);
  }
  // rescue objective: reaching the prisoner
  if (G.battle.mission.objective === "rescue" && unit.side === "player" && !unit.ward && !G.battle.rescued) {
    var ward = Engine.unitById(G.battle.wardId);
    if (ward && DATA.dist(unit, ward) <= 1) {
      G.battle.rescued = true;
      Engine.log("🕊 " + ward.name + " is rescued! Now rout the cult!", "sys");
      Engine.toast("🕊 Prisoner rescued! Rout the remaining enemies.");
      AudioSys.play("heal");
    }
  }
};

/* ---------- movement execution ---------- */
Engine.moveUnit = function (unit, path, done) {
  // path includes start tile; walk it step by step
  var steps = path.slice(1);
  unit.movedTiles = steps.length;
  if (!steps.length) { if (done) done(); return; }
  AudioSys.play("move");
  var idx = 0;
  var stepOnce = function () {
    if (idx >= steps.length || !unit.alive) {
      unit.moved = true;
      Engine.checkBattleEnd();
      Engine.update();
      if (done) done();
      return;
    }
    var s = steps[idx++];
    unit.facing = s.x >= unit.x ? 1 : -1;
    unit.x = s.x; unit.y = s.y;
    if (Engine.hasStatus(unit, "bleed") && Math.random() < 0.5) {
      Engine.dealDamage(unit, 1, null, { color: "#e5484d" });
    }
    Engine.onEnterTile(unit, s.x, s.y);
    Engine.update();
    if (G.instant) stepOnce();
    else setTimeout(stepOnce, Math.max(28, 110 / (G.meta ? G.meta.settings.animSpeed : 1)));
  };
  stepOnce();
};

/* ---------- consumable items in battle ---------- */
Engine.useItem = function (unit, itemId, tx, ty) {
  var item = null;
  DATA.consumables.forEach(function (c) { if (c.id === itemId) item = c; });
  if (!item || !G.meta || (G.meta.consumables[itemId] || 0) <= 0) return false;
  G.meta.consumables[itemId]--;
  unit.acted = true;
  unit.moved = true;
  if (item.heal) {
    var target = Engine.unitAt(tx, ty) || unit;
    Engine.healUnit(target, item.heal, unit);
    if (item.cleanse) Engine.cleanse(target);
    AudioSys.play("heal");
    Engine.log(unit.name + " uses " + item.name + " on " + target.name + ".", "good");
  } else if (item.damage) {
    AudioSys.play("explosion");
    Engine.shakeScreen(7);
    Engine.burst(tx, ty, "#ffb347", 30, 2.4);
    Engine.tilesInRadius(tx, ty, item.aoe || 0).forEach(function (t) {
      var u = Engine.unitAt(t.x, t.y);
      if (u && u.side === "enemy") Engine.dealDamage(u, item.damage, unit, { color: "#ffb347" });
      if (Engine.charAt(t.x, t.y) === "B") Engine.explodeBarrel(t.x, t.y, unit);
    });
    Engine.log(unit.name + " throws a " + item.name + "!", "");
  } else if (item.haste) {
    Engine.applyStatus(unit, "haste", 2, 100);
    Engine.applyStatus(unit, "shield", 2, 100);
    Engine.log(unit.name + " vanishes in smoke, hastened and warded.", "good");
  }
  Engine.checkBattleEnd();
  Engine.update();
  return true;
};

/* ---------- status ticks & phase start ---------- */
Engine.tickStatuses = function (unit) {
  var skipped = false;
  var ids = Object.keys(unit.statuses);
  ids.forEach(function (id) {
    if (!unit.alive) return;
    var def = DATA.statuses[id];
    if (!def) return;
    if (def.tickDamage) {
      Engine.log(DATA.statuses[id].icon + " " + unit.name + " suffers " + def.tickDamage + " from " + def.name + ".",
        unit.side === "player" ? "bad" : "good");
      Engine.dealDamage(unit, def.tickDamage, null, { color: def.color, pierce: true });
    }
    if (def.tickHeal && unit.alive) Engine.healUnit(unit, def.tickHeal, null);
    if (def.skipTurn) skipped = true;
  });
  if (unit.perkRegen && unit.alive) Engine.healUnit(unit, unit.perkRegen, null);
  // decrement durations
  Object.keys(unit.statuses).forEach(function (id) {
    if (unit.statuses[id] < 90) {
      unit.statuses[id]--;
      if (unit.statuses[id] <= 0) {
        delete unit.statuses[id];
        if (id === "shield") unit.shieldHp = 0;
      }
    }
  });
  // cooldowns tick down at the start of the unit's side phase
  Object.keys(unit.cooldowns).forEach(function (id) {
    if (unit.cooldowns[id] > 0) unit.cooldowns[id]--;
  });
  return skipped;
};
Engine.resetSide = function (side) {
  Engine.living(side).forEach(function (u) {
    u.moved = false;
    u.acted = false;
    u.movedTiles = 0;
    var skipped = Engine.tickStatuses(u);
    if (skipped && u.alive) {
      u.moved = true;
      u.acted = true;
      Engine.log("💫 " + u.name + " is incapacitated and loses the turn.", u.side === "player" ? "bad" : "good");
    }
    if (u.ultCharge !== undefined && u.side === "player" && !u.ward) {
      u.ultCharge = Math.min(100, u.ultCharge + 6 * (u.perkUltRate || 1));
    }
  });
};

/* ---------- objectives ---------- */
Engine.objectiveProgress = function () {
  var b = G.battle;
  if (!b) return "";
  var m = b.mission;
  var enemies = Engine.living("enemy").length;
  switch (m.objective) {
    case "rout": return "Enemies remaining: " + enemies;
    case "assassination": {
      var boss = Engine.living("enemy").filter(function (u) { return u.boss; })[0];
      return boss ? (boss.name + " HP: " + boss.hp + "/" + boss.maxHp) : "Target slain!";
    }
    case "capture": return "Move a hero onto the red seize tile. Enemies: " + enemies;
    case "defend": case "survive":
      return "Hold out: turn " + Math.min(b.turn, m.defendTurns) + " / " + m.defendTurns + " · Enemies: " + enemies;
    case "escort": {
      var ward = Engine.unitById(b.wardId);
      return ward && ward.alive ? ("Escort " + ward.name + " (HP " + ward.hp + ") to the red gate.") : "The ward has fallen!";
    }
    case "rescue":
      return b.rescued ? ("Prisoner safe — rout the rest! Enemies: " + enemies)
                       : "Reach the prisoner, then rout the cult.";
    default: return "Enemies remaining: " + enemies;
  }
};
Engine.checkBattleEnd = function () {
  var b = G.battle;
  if (!b || b.over) return;
  var m = b.mission;
  var heroes = Engine.living("player").filter(function (u) { return !u.ward; });
  var enemies = Engine.living("enemy");
  var ward = b.wardId ? Engine.unitById(b.wardId) : null;

  // defeat conditions
  if (heroes.length === 0) return Engine.endBattle(false, "Your company has fallen.");
  if ((m.objective === "escort" || m.objective === "rescue") && ward && !ward.alive) {
    return Engine.endBattle(false, ward.name + " did not survive.");
  }
  // victory conditions
  var noMoreWaves = !b.reinforcementsPending.length;
  switch (m.objective) {
    case "rout":
      if (enemies.length === 0 && noMoreWaves) return Engine.endBattle(true, "The field is yours.");
      break;
    case "assassination": {
      var bossAlive = enemies.some(function (u) { return u.boss; });
      if (!bossAlive) return Engine.endBattle(true, "The tyrant falls. The warband scatters.");
      break;
    }
    case "capture": {
      var seized = heroes.some(function (u) { return Engine.charAt(u.x, u.y) === "G"; });
      if (seized) return Engine.endBattle(true, "The gatehouse is seized!");
      if (enemies.length === 0 && noMoreWaves) return Engine.endBattle(true, "All defenders routed — the way is open.");
      break;
    }
    case "escort": {
      if (ward && ward.alive && Engine.charAt(ward.x, ward.y) === "G") {
        return Engine.endBattle(true, ward.name + " reaches safety!");
      }
      if (enemies.length === 0 && noMoreWaves) return Engine.endBattle(true, "The road is clear — " + (ward ? ward.name : "the ward") + " is safe.");
      break;
    }
    case "rescue":
      if (b.rescued && enemies.length === 0 && noMoreWaves) {
        return Engine.endBattle(true, "Rescue complete, cult routed.");
      }
      break;
    case "defend": case "survive":
      if (b.turn > m.defendTurns) return Engine.endBattle(true, "You held the line until dawn!");
      if (enemies.length === 0 && noMoreWaves && b.turn >= 2) {
        return Engine.endBattle(true, "Attackers wiped out — the position holds.");
      }
      break;
  }
};
Engine.endBattle = function (victory, reason) {
  var b = G.battle;
  if (!b || b.over) return;
  b.over = true;
  b.victory = victory;
  b.phase = "done";
  b.endReason = reason;
  G.autoBattle = false;
  AudioSys.play(victory ? "victory" : "defeat");
  AudioSys.setMood(victory ? "calm" : "title");
  Engine.log(victory ? "🏆 VICTORY — " + reason : "☠ DEFEAT — " + reason, victory ? "sys" : "bad");
  if (victory && b.stats.heroesFallen === 0) Engine.hooks.achievement("flawless");
  if (victory) Engine.hooks.achievement("first_blood");
  if (victory && G.meta && G.meta.difficulty === "hard") Engine.hooks.achievement("hard_clear");
  if (victory && b.stats.crits >= 10) Engine.hooks.achievement("crit_storm");
  if (victory && (b.mission.objective === "escort" || b.mission.objective === "rescue") && !b.wardHarmed) {
    Engine.hooks.achievement("pacifist_turn");
  }
  Engine.hooks.banner(victory ? "🏆 VICTORY" : "☠ DEFEAT");
  Engine.update();
  setTimeout(function () { Engine.hooks.battleEnd(victory, reason); }, G.instant ? 0 : 1100);
};

/* ---------- turn flow ---------- */
Engine.endPlayerTurn = function () {
  var b = G.battle;
  if (!b || b.over || b.phase !== "player") return;
  b.phase = "enemy";
  G.selectedId = null;
  G.pendingAbility = null;
  G.pendingItem = null;
  Engine.hooks.banner("Enemy Phase");
  AudioSys.play("horn");
  Engine.update();
  var delay = G.instant ? 0 : 650 / (G.meta ? G.meta.settings.animSpeed : 1);
  setTimeout(function () { Engine.runEnemyPhase(); }, delay);
};
Engine.runEnemyPhase = function () {
  var b = G.battle;
  if (!b || b.over) return;
  // telegraphed cataclysms detonate at the start of the enemy phase
  var pending = b.telegraphs.slice();
  b.telegraphs = [];
  pending.forEach(function (tg) {
    Engine.log("🔴 The telegraphed cataclysm detonates!", "crit");
    AudioSys.play("explosion");
    Engine.shakeScreen(11);
    Engine.tilesInRadius(tg.x, tg.y, tg.radius).forEach(function (t) {
      Engine.burst(t.x, t.y, "#ff5d3c", 8, 1.8);
      var u = Engine.unitAt(t.x, t.y);
      if (u && u.side === "player") {
        Engine.dealDamage(u, tg.damage, Engine.unitById(tg.sourceId), { color: "#ff5d3c" });
      }
      Engine.igniteTile(t.x, t.y, null);
    });
  });
  if (b.over) return;
  Engine.resetSide("enemy");
  if (b.over) return;
  var queue = Engine.initiativeOrder().filter(function (u) { return u.side === "enemy" && u.alive && !u.acted; });
  var idx = 0;
  var next = function () {
    if (!G.battle || G.battle.over) return;
    if (idx >= queue.length) { Engine.startPlayerTurn(); return; }
    var unit = queue[idx++];
    if (!unit.alive || unit.acted) { next(); return; }
    AI.actEnemy(unit, function () {
      Engine.checkBattleEnd();
      Engine.update();
      if (G.battle && !G.battle.over) {
        if (G.instant) next();
        else setTimeout(next, Math.max(60, 340 / (G.meta ? G.meta.settings.animSpeed : 1)));
      }
    });
  };
  next();
};
Engine.startPlayerTurn = function () {
  var b = G.battle;
  if (!b || b.over) return;
  b.turn++;
  b.stats.turns = b.turn;
  b.phase = "player";
  // fire spread & burnout
  var fireKeys = Object.keys(b.fires);
  fireKeys.forEach(function (k) {
    var parts = k.split(",");
    var x = parseInt(parts[0], 10), y = parseInt(parts[1], 10);
    var u = Engine.unitAt(x, y);
    if (u && !u.flying) {
      Engine.log("🔥 " + u.name + " stands in fire!", u.side === "player" ? "bad" : "good");
      Engine.dealDamage(u, 5, null, { color: "#ff7b3c", pierce: true });
    }
    // spread to flammable neighbors
    var spreadChance = b.weather === "ember" ? 0.4 : (b.weather === "rain" ? 0.08 : 0.22);
    Engine.neighbors(x, y).forEach(function (t) {
      var ch = Engine.charAt(t.x, t.y);
      if ((ch === "F" || ch === "T" || ch === "V") && Math.random() < spreadChance) {
        Engine.igniteTile(t.x, t.y, null);
      }
    });
    b.fires[k]--;
    if (b.fires[k] <= 0) {
      delete b.fires[k];
      var ch2 = Engine.charAt(x, y);
      if (ch2 === "F" || ch2 === "T" || ch2 === "V") b.grid[y][x] = "a"; // burned to ashland
    }
  });
  // storm lightning
  if (b.weather === "storm" && Math.random() < 0.35) {
    var all = G.battle.units.filter(function (u) { return u.alive; });
    if (all.length) {
      var victim = all[Math.floor(Math.random() * all.length)];
      Engine.log("⛈ Lightning strikes " + victim.name + "!", "crit");
      AudioSys.play("lightning");
      Engine.burst(victim.x, victim.y, "#ffe9a8", 24, 2.2);
      Engine.dealDamage(victim, 8, null, { color: "#ffe9a8" });
    }
  }
  // reinforcements
  var arriving = b.reinforcementsPending.filter(function (r) { return r.turn === b.turn; });
  b.reinforcementsPending = b.reinforcementsPending.filter(function (r) { return r.turn !== b.turn; });
  arriving.forEach(function (wave) {
    Engine.log("⚠ Enemy reinforcements arrive!", "crit");
    Engine.toast("⚠ Enemy reinforcements!");
    AudioSys.play("horn");
    wave.units.forEach(function (e) {
      var spot = Engine.unitAt(e[1], e[2]) ? Engine.freeTileNear(e[1], e[2], 2) : { x: e[1], y: e[2] };
      if (spot) {
        var u = Engine.spawnEnemy(e[0], spot.x, spot.y, b.mission.enemyLevel);
        Engine.burst(spot.x, spot.y, "#ff9d9d", 16, 1.6);
        Engine.log("👹 " + u.name + " enters the battle!", "bad");
      }
    });
  });
  // morale: badly wounded non-boss enemies may rout
  Engine.living("enemy").forEach(function (u) {
    if (!u.boss && u.hp / u.maxHp < 0.22 && Math.random() < 0.18) {
      u.alive = false;
      u.routed = true;
      Engine.log("🏳 " + u.name + " breaks and flees the field!", "good");
      Engine.floater(u.x, u.y, "ROUTED", "#b0b7c3", false);
    }
  });
  Engine.resetSide("player");
  Engine.checkBattleEnd();
  if (b.over) return;
  Engine.hooks.banner("Turn " + b.turn + " — Your Move");
  Engine.log("— Turn " + b.turn + " —", "sys");
  Engine.update();
  if (G.autoBattle) {
    setTimeout(function () { AI.autoBattleTurn(); }, G.instant ? 0 : 500);
  }
};
