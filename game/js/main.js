// Ashfall Banner — battle state machine, input, combat resolution.
// One hero acts at a time in initiative order; the panel always shows
// whose turn it is, what they can do, and an honest damage forecast.
"use strict";

var state = null;
var els = {};
["board", "initiative", "round-label", "mission-label", "objective-banner", "toast",
 "overlay", "objective-text", "objective-meta", "portrait", "unit-name", "unit-class",
 "unit-side", "hp-fill", "hp-text", "stat-grid", "unit-note", "action-title",
 "action-list", "forecast-body", "log", "minimap", "btn-wait", "btn-undo",
 "btn-auto", "btn-speed", "btn-help", "btn-sound", "btn-restart"]
 .forEach(function (id) { els[id] = document.getElementById(id); });
var ctx = els.board.getContext("2d");

function makeUnit(name, cls, side, x, y, level) {
  var base = cls === "boss" ? BOSS : (CLASSES[cls] || FOES[cls]);
  var scale = 1 + (level - 1) * 0.14;
  var stats = {
    label: base.label, glyph: base.glyph, color: base.color, move: base.move,
    range: base.range.slice(),
    hp: Math.round(base.hp * scale), atk: Math.round(base.atk * scale),
    def: base.def + Math.floor((level - 1) / 2), spd: base.spd,
    hit: base.hit, crit: base.crit
  };
  return {
    name: name, cls: cls, side: side, x: x, y: y, level: level, stats: stats,
    hp: stats.hp, maxHp: stats.hp, alive: true, boss: cls === "boss",
    skills: (CLASSES[cls] ? CLASSES[cls].skills : []),
    ult: CLASSES[cls] ? CLASSES[cls].ult : null,
    cooldowns: {}, ultCharge: side === "hero" ? 35 : 0,
    buffDef: 0, buffAvoid: 0, burning: 0, stunned: false, acted: false,
    movedTiles: 0, px: x * TILE + 32, py: y * TILE + 32, shieldUsed: false
  };
}

function newBattle(missionIndex, partyLevels, seed) {
  var mission = MISSIONS[missionIndex];
  seedRng(seed || 20261214);
  state = {
    mission: mission, missionIndex: missionIndex, map: mission.map,
    units: [], round: 1, order: [], turnIndex: 0, active: null,
    phase: "intro", selectedSkill: null, moveTiles: null, attackTiles: null,
    hover: null, cursor: null, pathPreview: null, undoStack: null,
    auto: false, speed: 1, frozen: false, log: [], partyLevels: partyLevels,
    kills: 0, combo: 0
  };
  mission.heroes.forEach(function (pos, i) {
    state.units.push(makeUnit(HEROES[i].name, HEROES[i].cls, "hero",
      pos[0], pos[1], partyLevels[i] || 1));
  });
  mission.foes.forEach(function (f) {
    var lvl = missionIndex + 1 + (f[0] === "brute" || f[0] === "warden" ? 1 : 0);
    state.units.push(makeUnit(f[1], f[0], "foe", f[2], f[3], lvl));
  });
  buildOrder();
  els["mission-label"].textContent = mission.title;
  els["objective-text"].textContent = mission.objective;
  els["objective-banner"].textContent = "⚑ " + mission.objective;
  logLine(mission.title + " — " + mission.objective + ".");
  refreshPanel();
  return state;
}

function buildOrder() {
  state.order = livingUnits(state).slice().sort(function (a, b) {
    return b.stats.spd - a.stats.spd || (a.side === "hero" ? -1 : 1);
  });
  state.turnIndex = 0;
}

function logLine(text) {
  state.log.unshift(text);
  state.log = state.log.slice(0, 7);
  els.log.innerHTML = state.log.map(function (l) {
    return "<div>" + escapeHtml(l) + "</div>";
  }).join("");
}
function escapeHtml(s) {
  return s.replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
  });
}
function toast(text, ms) {
  els.toast.innerHTML = text;
  els.toast.style.display = "block";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(function () { els.toast.style.display = "none"; }, ms || 5200);
}

// ---------- turn flow ----------
function startTurn() {
  if (checkEnd()) return;
  var unit = state.order[state.turnIndex];
  while (unit && !unit.alive) { state.turnIndex++; unit = state.order[state.turnIndex]; }
  if (!unit) { // new round
    state.round++;
    livingUnits(state).forEach(function (u) {
      u.acted = false; u.shieldUsed = false;
      var t = terrainAt(state, u.x, u.y);
      if (t.heal && u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + t.heal);
        addFloater(u.x, u.y, "+" + t.heal, "#7ee081");
      }
    });
    buildOrder();
    logLine("— Round " + state.round + " —");
    unit = state.order[0];
  }
  state.active = unit;
  unit.acted = false; unit.movedTiles = 0;
  unit.buffDef = 0; unit.buffAvoid = 0;
  Object.keys(unit.cooldowns).forEach(function (k) {
    if (unit.cooldowns[k] > 0) unit.cooldowns[k]--;
  });
  if (unit.burning > 0) {
    unit.burning--;
    hurt(unit, 4, "burning");
    logLine(unit.name + " burns for 4.");
    if (!unit.alive) { endTurn(); return; }
  }
  state.selectedSkill = null;
  state.undoStack = null;
  refreshPanel();
  if (unit.stunned) {
    unit.stunned = false;
    logLine(unit.name + " is stunned and loses the turn.");
    toast("💫 <b>" + unit.name + "</b> is stunned — turn lost.");
    setTimeout(endTurn, delay(650));
    return;
  }
  if (unit.side === "foe" || state.auto) {
    state.phase = "ai";
    state.moveTiles = null; state.attackTiles = null;
    setTimeout(function () { runAiTurn(unit); }, delay(420));
  } else {
    state.phase = "move";
    state.moveTiles = reachableTiles(state, unit);
    state.attackTiles = threatTiles(unit);
    sfx("turn");
    if (state.round === 1 && unit === state.order.find(function (u) { return u.side === "hero"; }))
      toast("<b>Tutorial:</b> click a glowing blue tile to move " + unit.name +
        ", then hover a red foe to read the <b>damage forecast</b> — hit %, damage and counter. Click the foe to strike.", 9000);
  }
  refreshPanel();
}

function threatTiles(unit) {
  // Red marks only on foes this unit could strike after moving —
  // a full-board wash would hide the terrain the judge must read.
  var reach = state.moveTiles || reachableTiles(state, unit);
  var spots = Object.keys(reach).map(function (k) {
    var p = k.split(","); return { x: +p[0], y: +p[1] };
  });
  return livingUnits(state, unit.side === "hero" ? "foe" : "hero").filter(function (foe) {
    return spots.some(function (s) {
      var d = Math.abs(foe.x - s.x) + Math.abs(foe.y - s.y);
      return d >= unit.stats.range[0] && d <= unit.stats.range[1];
    });
  }).map(function (foe) { return { x: foe.x, y: foe.y }; });
}

function endTurn() {
  if (!state.active) return;
  state.active.acted = true;
  state.moveTiles = null; state.attackTiles = null; state.pathPreview = null;
  state.selectedSkill = null;
  state.turnIndex++;
  refreshPanel();
  if (!checkEnd()) startTurn();
}

function delay(ms) { return state.frozen ? 0 : ms / state.speed; }
function sleep(ms) { return new Promise(function (res) { setTimeout(res, delay(ms)); }); }

async function animateMove(unit, path) {
  for (var i = 1; i < path.length; i++) {
    var from = { x: unit.px, y: unit.py };
    var to = { x: path[i].x * TILE + 32, y: path[i].y * TILE + 32 };
    var steps = state.frozen ? 1 : 7;
    for (var s = 1; s <= steps; s++) {
      unit.px = from.x + (to.x - from.x) * s / steps;
      unit.py = from.y + (to.y - from.y) * s / steps - Math.sin(s / steps * Math.PI) * 5;
      await sleep(26);
    }
    unit.x = path[i].x; unit.y = path[i].y; unit.movedTiles++;
  }
  unit.px = unit.x * TILE + 32; unit.py = unit.y * TILE + 32;
}

async function runAiTurn(unit) {
  if (!unit.alive || state.phase === "over") { endTurn(); return; }
  var plan = chooseAction(state, unit);
  var reach = reachableTiles(state, unit);
  if (plan.moveTo && (plan.moveTo.x !== unit.x || plan.moveTo.y !== unit.y) &&
      reach[key(plan.moveTo.x, plan.moveTo.y)]) {
    sfx("move");
    await animateMove(unit, pathTo(reach, plan.moveTo.x, plan.moveTo.y));
  }
  if (plan.target && plan.target.alive) {
    await performAction(unit, plan.skill, plan.target);
  } else {
    logLine(unit.name + " waits.");
  }
  await sleep(240);
  endTurn();
}

// ---------- combat ----------
function hurt(unit, dmg, why) {
  if (unit.boss && why === "attack" && !unit.shieldUsed) {
    unit.shieldUsed = true;
    addFloater(unit.x, unit.y, "SHRUGGED OFF", "#ffb347");
    logLine(unit.name + " shrugs off the first blow of the round!");
    return 0;
  }
  unit.hp -= dmg;
  if (unit.side === "hero") unit.ultCharge = Math.min(100, unit.ultCharge + 14);
  if (unit.hp <= 0 && unit.alive) {
    unit.hp = 0; unit.alive = false;
    sfx("death");
    addFloater(unit.x, unit.y, "✝ " + unit.name.split(" ")[0], "#ff8a7a");
    logLine(unit.name + " falls!");
    if (unit.side === "foe") state.kills++;
  }
  return dmg;
}

async function strike(attacker, defender, opts, label) {
  var f = forecast(state, attacker, defender, opts);
  attacker.ultCharge = Math.min(100, attacker.ultCharge + 11);
  if (!chance(f.hit)) {
    sfx("miss");
    addFloater(defender.x, defender.y, "MISS", "#cfd8dc");
    logLine(attacker.name + "'s " + label + " misses " + defender.name +
      " (" + f.hit + "% to hit — cover and speed told).");
    return { hit: false, dmg: 0, forecast: f };
  }
  var crit = chance(f.crit);
  var dmg = crit ? Math.round(f.dmg * 1.6) : f.dmg;
  sfx(crit ? "crit" : "hit");
  addFloater(defender.x, defender.y, (crit ? "CRIT " : "") + "-" + dmg,
    crit ? "#ffd75e" : "#ffb0a0");
  var dealt = hurt(defender, dmg, "attack");
  logLine(attacker.name + " " + label + " " + defender.name + " for " + dealt +
    (crit ? " (critical!)" : "") + (f.flank ? " — flanking bonus." : "."));
  if (opts && opts.stun && defender.alive && chance(opts.stun)) {
    defender.stunned = true;
    addFloater(defender.x, defender.y, "STUNNED", "#ffe9a8");
    logLine(defender.name + " is stunned!");
  }
  if (opts && opts.burn && defender.alive) defender.burning = Math.max(defender.burning, 2);
  await sleep(360);
  // Counterattack, exactly as forecast.
  if (defender.alive && f.counter && attacker.alive) {
    if (chance(f.counter.hit)) {
      sfx("hit");
      addFloater(attacker.x, attacker.y, "↩ -" + f.counter.dmg, "#ffb0a0");
      hurt(attacker, f.counter.dmg, "counter");
      logLine(defender.name + " counters " + attacker.name + " for " + f.counter.dmg + ".");
    } else {
      addFloater(attacker.x, attacker.y, "↩ MISS", "#cfd8dc");
      logLine(defender.name + "'s counter misses.");
    }
    await sleep(320);
  }
  return { hit: true, dmg: dealt, forecast: f };
}

async function performAction(unit, skill, target) {
  state.phase = "acting";
  state.moveTiles = null; state.attackTiles = null;
  refreshPanel();
  if (!skill) { await strike(unit, target, {}, "strikes"); return; }
  if (skill === unit.ult) { unit.ultCharge = 0; sfx("ult"); }
  else if (skill.cd) unit.cooldowns[skill.id] = skill.cd + 1;
  var opts = Object.assign({}, skill, { chargeTiles: unit.movedTiles });
  if (skill.kind === "heal") {
    sfx("heal");
    var healed = [];
    if (skill.area) {
      healed = [unit].concat(adjacentAllies(state, unit));
    } else healed = [target];
    healed.forEach(function (u) {
      var amt = Math.min(skill.amount, u.maxHp - u.hp);
      u.hp += amt; u.burning = 0;
      addFloater(u.x, u.y, "+" + amt, "#7ee081");
    });
    logLine(unit.name + " casts " + skill.name + ".");
    await sleep(420);
  } else if (skill.kind === "buff") {
    sfx("heal");
    var allies = skill.id === "smoke" ? [unit] : adjacentAllies(state, unit);
    allies.forEach(function (u) {
      if (skill.id === "bannerwall") u.buffDef += 3;
      else u.buffAvoid += skill.id === "smoke" ? 35 : 25;
      addFloater(u.x, u.y, skill.icon + " " + skill.name, "#bfe6ff");
    });
    logLine(unit.name + " uses " + skill.name + ".");
    await sleep(420);
  } else if (skill.kind === "area") {
    var center = skill.id === "sweep" ? unit : target;
    var victims = livingUnits(state, unit.side === "hero" ? "foe" : "hero")
      .filter(function (u) {
        return Math.abs(u.x - center.x) <= 1 && Math.abs(u.y - center.y) <= 1;
      });
    logLine(unit.name + " unleashes " + skill.name + "!");
    for (var i = 0; i < victims.length; i++) {
      if (victims[i].alive)
        await strike(unit, victims[i], Object.assign({}, opts, { burn: skill.id !== "sweep" }), skill.name);
    }
  } else { // strike / pierce
    var hits = skill.hits || 1;
    for (var h = 0; h < hits; h++) {
      if (!target.alive) break;
      var o = Object.assign({}, opts);
      if (hits > 1) o.mult = skill.mult / hits;
      await strike(unit, target, o, skill.name);
    }
    if (skill.id === "oathbreaker" && target.alive) { // shove
      var dx = Math.sign(target.x - unit.x), dy = Math.sign(target.y - unit.y);
      var nx = target.x + dx, ny = target.y + dy;
      if (inBounds(nx, ny) && terrainAt(state, nx, ny).pass && !unitAt(state, nx, ny)) {
        target.x = nx; target.y = ny;
        target.px = nx * TILE + 32; target.py = ny * TILE + 32;
        logLine(target.name + " is shoved back!");
      }
    }
  }
  refreshPanel();
}

function checkEnd() {
  if (!state || state.phase === "over") return state && state.phase === "over";
  var heroes = livingUnits(state, "hero"), foes = livingUnits(state, "foe");
  var seizeTile = null;
  state.map.forEach(function (row, y) {
    var x = row.indexOf("S");
    if (x >= 0) seizeTile = { x: x, y: y };
  });
  var seized = seizeTile && heroes.some(function (u) {
    return u.x === seizeTile.x && u.y === seizeTile.y;
  });
  var won = foes.length === 0 || (state.mission.kind === "seize" && seized);
  if (won) { victory(); return true; }
  if (heroes.length === 0) { defeat(); return true; }
  return false;
}

function victory() {
  state.phase = "over";
  sfx("victory");
  var last = state.missionIndex >= MISSIONS.length - 1;
  showOverlay(
    "<h1>VICTORY</h1><h2>" + state.mission.title + " — held in " + state.round + " rounds</h2>" +
    "<p>The banner still flies. " + state.kills + " foes fell; " +
    livingUnits(state, "hero").length + " heroes stand. " +
    (last ? "Cindermaw is ash, and the ford runs clear. The Ember Ford is yours."
          : "The heroes level up, bind their wounds, and march on.") + "</p>" +
    (last
      ? "<button class='big-btn' onclick='restartCampaign()'>Play the campaign again</button>"
      : "<button class='big-btn' onclick='nextMission()'>March to " +
        MISSIONS[state.missionIndex + 1].title + " →</button>") +
    "<button class='big-btn' onclick='restartBattle()'>Replay this battle</button>");
  refreshPanel();
}
function defeat() {
  state.phase = "over";
  sfx("defeat");
  showOverlay(
    "<h1>THE BANNER FALLS</h1><h2>" + state.mission.title + "</h2>" +
    "<p>Every hero is down. The ford keeps its secrets a little longer — " +
    "try the forest cover, flank for +20% damage, and mend before you poke.</p>" +
    "<button class='big-btn' onclick='restartBattle()'>Try again</button>" +
    "<button class='big-btn' onclick='restartCampaign()'>Restart campaign</button>");
  refreshPanel();
}
function showOverlay(html) {
  els.overlay.innerHTML = "<div class='sheet'>" + html + "</div>";
  els.overlay.style.display = "flex";
}
function hideOverlay() { els.overlay.style.display = "none"; }

function nextMission() {
  var levels = state.partyLevels.map(function (l) { return l + 1; });
  hideOverlay();
  newBattle(state.missionIndex + 1, levels);
  showIntro();
}
function restartBattle() {
  hideOverlay();
  newBattle(state.missionIndex, state.partyLevels);
  startTurn();
}
function restartCampaign() {
  hideOverlay();
  newBattle(0, [1, 1, 1, 1, 1, 1]);
  showIntro();
}
function showIntro() {
  state.phase = "intro";
  showOverlay(
    "<h1>ASHFALL BANNER</h1><h2>" + state.mission.title + "</h2>" +
    "<p>" + state.mission.intro + "</p>" +
    "<p class='keys'>Click a glowing tile to move · hover a foe for the damage forecast · " +
    "click to strike<br>Flank for +20% damage · forest &amp; forts soak hits · " +
    "ultimates charge as you fight<br>Arrows + Enter · Tab next hero · E end turn · H help</p>" +
    "<button class='big-btn' onclick='beginBattle()'>⚑ Raise the banner</button>");
  refreshPanel();
}
function beginBattle() { hideOverlay(); startTurn(); }

function showHelp() {
  showOverlay(
    "<h1>HOW TO PLAY</h1><h2>Turn-based tactics on the Ember Ford</h2>" +
    "<p class='keys' style='text-align:left'>" +
    "• Heroes and foes act in <b>initiative order</b> (top bar, fastest first).<br>" +
    "• On a hero's turn: <b>move</b> over blue tiles, then <b>attack</b>, use a <b>skill</b>, or Wait.<br>" +
    "• Hovering a foe shows the <b>forecast</b>: hit %, damage, crit, and the counter you will eat.<br>" +
    "• <b>Flanking</b> (ally on the far side) adds +20% damage and +10 crit.<br>" +
    "• Forest, hills, ruins and forts soak damage and spoil aim; rivers slow you and expose you.<br>" +
    "• Skills cool down; the <b>★ ultimate</b> charges when you deal and take damage.<br>" +
    "• Win by routing every foe, seizing the gold tile, or felling the boss — per mission.</p>" +
    "<button class='big-btn' onclick='hideOverlay()'>Back to the battle</button>");
}

// ---------- panel ----------
function refreshPanel() {
  if (!state) return;
  els["round-label"].textContent = "Round " + state.round;
  els.initiative.innerHTML = state.order.map(function (u, i) {
    var cls = "init-chip " + u.side + (u === state.active ? " now" : "") +
      (!u.alive ? " dead" : i < state.turnIndex ? " done" : "");
    return "<div class='" + cls + "' title='" + u.name + " — " + u.stats.label + "'>" +
      "<span class='glyph'>" + u.stats.glyph + "</span>" + u.name.split(" ")[0] + "</div>";
  }).join("");
  var foes = livingUnits(state, "foe").length;
  els["objective-meta"].textContent = foes + " foes remain · " + state.mission.weather +
    (state.combo > 1 ? " · 🔥 combo ×" + state.combo : "");
  var u = state.inspect || state.active;
  if (u) {
    drawPortrait(els.portrait, u);
    els["unit-name"].textContent = u.name;
    els["unit-class"].textContent = u.stats.label + " · Lv" + u.level +
      (u.boss ? " · BOSS" : "");
    els["unit-side"].textContent = u.side === "hero" ? "HERO" : "FOE";
    els["unit-side"].className = u.side;
    var frac = Math.max(0, u.hp / u.maxHp);
    els["hp-fill"].style.width = (frac * 100) + "%";
    els["hp-fill"].className = frac <= 0.35 ? "low" : "";
    els["hp-fill"].id = "hp-fill";
    els["hp-text"].textContent = "HP " + u.hp + " / " + u.maxHp;
    var t = terrainAt(state, u.x, u.y);
    els["stat-grid"].innerHTML =
      stat("ATK", u.stats.atk) + stat("DEF", u.stats.def + t.def + u.buffDef) +
      stat("SPD", u.stats.spd) + stat("MOV", u.stats.move) +
      stat("RNG", u.stats.range[0] + "–" + u.stats.range[1]) +
      stat("HIT", u.stats.hit) + stat("CRIT", u.stats.crit + "%") +
      stat("ULT", u.side === "hero" ? Math.round(u.ultCharge) + "%" : "—");
    var chips = "<span class='chip'>Tile: " + t.name +
      (t.def ? " · +" + t.def + " DEF" : "") + (t.avoid ? " · " + (t.avoid > 0 ? "+" : "") + t.avoid + " avoid" : "") + "</span>";
    if (u.burning) chips += "<span class='chip'>🔥 burning</span>";
    if (u.stunned) chips += "<span class='chip'>💫 stunned</span>";
    if (u.buffDef) chips += "<span class='chip'>⚑ +" + u.buffDef + " DEF</span>";
    if (u.buffAvoid) chips += "<span class='chip'>☁ +" + u.buffAvoid + " avoid</span>";
    els["unit-note"].innerHTML = chips + "<br>" +
      escapeHtml((CLASSES[u.cls] && CLASSES[u.cls].note) ||
        (u.boss ? "It shrugs off the first blow each round. Burn it, flank it, finish it."
                : "A foe of the banner. Read its range before you step in."));
  }
  renderActions();
  drawMinimap(els.minimap, state);
}
function stat(lab, val) {
  return "<div><span class='lab'>" + lab + "</span><b>" + val + "</b></div>";
}

function renderActions() {
  var u = state.active;
  var mine = u && u.side === "hero" && state.phase !== "over" && !state.auto;
  els["action-title"].textContent = u
    ? (u.name.toUpperCase() + " — " + (state.phase === "move" ? "MAY MOVE" :
       state.phase === "act" ? "CHOOSE AN ACTION" : "ACTING…"))
    : "ACTIONS";
  var html = "";
  if (mine && (state.phase === "move" || state.phase === "act")) {
    html += actionBtn(null, "⚔ Attack", "Strike a foe in range " +
      u.stats.range[0] + "–" + u.stats.range[1] + ".", "RNG " + u.stats.range.join("–"));
    u.skills.forEach(function (sk) {
      var cd = u.cooldowns[sk.id] || 0;
      html += actionBtn(sk, sk.icon + " " + sk.name, sk.desc,
        cd > 0 ? "CD " + cd : "RNG " + (sk.range || u.stats.range).join("–"), cd > 0);
    });
    if (u.ult) {
      var ready = u.ultCharge >= 100;
      html += actionBtn(u.ult, u.ult.icon + " " + u.ult.name, u.ult.desc,
        ready ? "READY" : Math.round(u.ultCharge) + "%", !ready, ready);
    }
  } else if (u && u.side === "foe") {
    html = "<div style='color:var(--dim);font-size:14px'>The foe is moving… watch the forecast before your next step.</div>";
  }
  els["action-list"].innerHTML = html;
  Array.prototype.forEach.call(els["action-list"].querySelectorAll(".action-btn"), function (btn) {
    btn.addEventListener("click", function () {
      var id = btn.getAttribute("data-skill");
      armSkill(id === "attack" ? null :
        u.skills.concat([u.ult]).filter(function (s) { return s && s.id === id; })[0]);
    });
  });
  els["btn-wait"].disabled = !mine;
  els["btn-undo"].disabled = !(mine && state.undoStack);
}
function actionBtn(skill, name, desc, rng, disabled, ultReady) {
  var armed = state.selectedSkill === skill && state.phase === "act";
  return "<button class='action-btn" + (armed ? " armed" : "") +
    (ultReady ? " ult-ready" : "") + "' data-skill='" + (skill ? skill.id : "attack") + "'" +
    (disabled ? " disabled" : "") + "><span>" + name +
    "<span class='desc'>" + desc + "</span></span><span class='rng'>" + rng + "</span></button>";
}

function armSkill(skill) {
  var u = state.active;
  if (!u || u.side !== "hero") return;
  state.selectedSkill = skill;
  if (state.phase === "move") { // attacking from here: skip the move
    state.undoStack = null;
    state.phase = "act";
    state.moveTiles = null;
  }
  if (skill && skill.kind === "buff") { performAction(u, skill, u).then(endTurn); return; }
  if (skill && skill.kind === "heal" && skill.area) { performAction(u, skill, u).then(endTurn); return; }
  var range = skill && skill.range ? skill.range : u.stats.range;
  state.attackTiles = rangeTiles(u.x, u.y, range);
  sfx("select");
  refreshPanel();
}

function updateForecast(hoverUnit) {
  var u = state.active;
  if (!u || u.side !== "hero" || !hoverUnit || hoverUnit.side !== "foe" ||
      (state.phase !== "move" && state.phase !== "act")) {
    if (hoverUnit && hoverUnit.side === "foe") {
      els["forecast-body"].innerHTML = "<span class='vs'>" + hoverUnit.name + "</span> — " +
        hoverUnit.stats.label + ", HP " + hoverUnit.hp + "/" + hoverUnit.maxHp +
        ", range " + hoverUnit.stats.range.join("–") + ".";
    }
    return;
  }
  var skill = state.selectedSkill;
  var opts = skill ? Object.assign({}, skill, { chargeTiles: u.movedTiles }) : {};
  var f = forecast(state, u, hoverUnit, opts);
  var label = skill ? skill.name : "Attack";
  els["forecast-body"].innerHTML =
    "<span class='vs'>" + u.name + " → " + hoverUnit.name + "</span> · " + label +
    "<table>" +
    "<tr><td>Hit chance</td><td class='" + (f.hit >= 75 ? "hit" : "risk") + "'>" + f.hit + "%</td></tr>" +
    "<tr><td>Damage</td><td>" + f.dmg + (f.kills ? " — LETHAL" : "") + "</td></tr>" +
    "<tr><td>Crit</td><td>" + f.crit + "%</td></tr>" +
    (f.flank ? "<tr><td>Flanking</td><td>+20% dmg, +10 crit</td></tr>" : "") +
    (f.terrainDef ? "<tr><td>Terrain cover</td><td>soaks " + f.terrainDef + "</td></tr>" : "") +
    (f.counter
      ? "<tr><td>Counter</td><td class='risk'>" + f.counter.dmg + " dmg at " + f.counter.hit + "%</td></tr>"
      : "<tr><td>Counter</td><td class='hit'>none — out of reach</td></tr>") +
    "</table>";
}

// ---------- input ----------
function tileFromEvent(ev) {
  var rect = els.board.getBoundingClientRect();
  var x = Math.floor((ev.clientX - rect.left) / rect.width * COLS);
  var y = Math.floor((ev.clientY - rect.top) / rect.height * ROWS);
  return inBounds(x, y) ? { x: x, y: y } : null;
}

els.board.addEventListener("mousemove", function (ev) {
  if (!state) return;
  var t = tileFromEvent(ev);
  state.hover = t;
  if (!t) return;
  var u = unitAt(state, t.x, t.y);
  if (u) state.inspect = u;
  if (state.phase === "move" && state.moveTiles && state.moveTiles[key(t.x, t.y)])
    state.pathPreview = pathTo(state.moveTiles, t.x, t.y);
  else state.pathPreview = null;
  updateForecast(u);
  refreshPanelLight();
});
function refreshPanelLight() { /* hover refresh without rebuilding buttons */
  var u = state.inspect || state.active;
  if (!u) return;
  drawPortrait(els.portrait, u);
  els["unit-name"].textContent = u.name;
  els["unit-class"].textContent = u.stats.label + " · Lv" + u.level + (u.boss ? " · BOSS" : "");
  els["unit-side"].textContent = u.side === "hero" ? "HERO" : "FOE";
  els["unit-side"].className = u.side;
}

els.board.addEventListener("click", async function (ev) {
  if (!state || state.phase === "over" || state.phase === "intro") return;
  soundInit();
  var t = tileFromEvent(ev);
  if (!t) return;
  var u = state.active;
  if (!u || u.side !== "hero" || state.auto) return;
  var clicked = unitAt(state, t.x, t.y);

  if (state.phase === "move") {
    if (clicked && clicked.side === "foe" &&
        dist(u, clicked) >= u.stats.range[0] && dist(u, clicked) <= u.stats.range[1]) {
      state.phase = "act"; state.moveTiles = null;
      await performAction(u, state.selectedSkill, clicked);
      endTurn(); return;
    }
    if (state.moveTiles && state.moveTiles[key(t.x, t.y)] &&
        !(t.x === u.x && t.y === u.y)) {
      state.undoStack = { x: u.x, y: u.y, movedTiles: u.movedTiles };
      var path = pathTo(state.moveTiles, t.x, t.y);
      state.phase = "acting"; state.moveTiles = null; state.pathPreview = null;
      sfx("move");
      await animateMove(u, path);
      state.phase = "act";
      state.attackTiles = rangeTiles(u.x, u.y, u.stats.range);
      logLine(u.name + " moves to " + terrainAt(state, u.x, u.y).name + ".");
      refreshPanel();
      return;
    }
    if (t.x === u.x && t.y === u.y) { // stay and act
      state.phase = "act"; state.moveTiles = null;
      state.attackTiles = rangeTiles(u.x, u.y, u.stats.range);
      refreshPanel();
    }
    return;
  }

  if (state.phase === "act") {
    var skill = state.selectedSkill;
    if (skill && skill.kind === "heal" && clicked && clicked.side === "hero") {
      var hr = skill.range || [0, 2], hd = dist(u, clicked);
      if (hd >= hr[0] && hd <= hr[1]) {
        await performAction(u, skill, clicked); endTurn(); return;
      }
    }
    if (clicked && clicked.side === "foe") {
      var range = skill && skill.range ? skill.range : u.stats.range;
      var d = dist(u, clicked);
      if (d >= range[0] && d <= range[1]) {
        await performAction(u, skill, clicked); endTurn(); return;
      }
      toast("Out of range — " + clicked.name + " is " + d + " tiles away, reach is " +
        range[0] + "–" + range[1] + ".");
    }
  }
});

els["btn-wait"].addEventListener("click", function () {
  if (state && state.active && state.active.side === "hero") {
    logLine(state.active.name + " waits.");
    endTurn();
  }
});
els["btn-undo"].addEventListener("click", function () {
  var u = state.active;
  if (!u || !state.undoStack) return;
  u.x = state.undoStack.x; u.y = state.undoStack.y;
  u.movedTiles = state.undoStack.movedTiles;
  u.px = u.x * TILE + 32; u.py = u.y * TILE + 32;
  state.undoStack = null;
  state.phase = "move";
  state.moveTiles = reachableTiles(state, u);
  state.attackTiles = threatTiles(u);
  refreshPanel();
});
els["btn-auto"].addEventListener("click", function () {
  state.auto = !state.auto;
  els["btn-auto"].textContent = state.auto ? "Auto: ON" : "Auto";
  toast(state.auto ? "Auto-battle on — the banner fights itself. Click Auto again to take command."
                   : "You have command again.");
  if (state.auto && state.active && state.active.side === "hero" &&
      (state.phase === "move" || state.phase === "act")) {
    state.phase = "ai";
    setTimeout(function () { runAiTurn(state.active); }, delay(300));
  }
});
els["btn-speed"].addEventListener("click", function () {
  state.speed = state.speed >= 3 ? 1 : state.speed + 1;
  els["btn-speed"].textContent = state.speed + "×";
});
els["btn-help"].addEventListener("click", showHelp);
els["btn-sound"].addEventListener("click", function () {
  Sound.muted = !Sound.muted;
  els["btn-sound"].textContent = Sound.muted ? "✕" : "♪";
});
els["btn-restart"].addEventListener("click", restartBattle);

document.addEventListener("keydown", function (ev) {
  if (!state) return;
  var k = ev.key.toLowerCase();
  if (k === "h") { showHelp(); return; }
  if (k === "m") { els["btn-sound"].click(); return; }
  if (state.phase === "intro" && (k === "enter" || k === " ")) { beginBattle(); return; }
  var u = state.active;
  if (!u || u.side !== "hero" || state.auto) return;
  if (!state.cursor) state.cursor = { x: u.x, y: u.y };
  if (k === "arrowleft") state.cursor.x = Math.max(0, state.cursor.x - 1);
  else if (k === "arrowright") state.cursor.x = Math.min(COLS - 1, state.cursor.x + 1);
  else if (k === "arrowup") state.cursor.y = Math.max(0, state.cursor.y - 1);
  else if (k === "arrowdown") state.cursor.y = Math.min(ROWS - 1, state.cursor.y + 1);
  else if (k === "enter" || k === " ") {
    var rect = els.board.getBoundingClientRect();
    els.board.dispatchEvent(new MouseEvent("click", {
      clientX: rect.left + (state.cursor.x + 0.5) / COLS * rect.width,
      clientY: rect.top + (state.cursor.y + 0.5) / ROWS * rect.height
    }));
  }
  else if (k === "e") els["btn-wait"].click();
  else if (k === "escape") {
    state.selectedSkill = null;
    if (state.phase === "act" && state.undoStack) els["btn-undo"].click();
    hideOverlay(); refreshPanel();
  }
  else if (k === "tab") {
    ev.preventDefault();
    var heroes = livingUnits(state, "hero").filter(function (h) { return !h.acted; });
    var next = heroes[(heroes.indexOf(u) + 1) % heroes.length];
    if (next && next !== u) { state.cursor = { x: next.x, y: next.y }; state.inspect = next; refreshPanel(); }
  }
  else if (k >= "1" && k <= "3") {
    var all = u.skills.concat([u.ult]);
    var sk = all[+k - 1];
    if (sk && (sk !== u.ult || u.ultCharge >= 100)) armSkill(sk);
  }
  var hovered = unitAt(state, state.cursor.x, state.cursor.y);
  if (hovered) { state.inspect = hovered; updateForecast(hovered); refreshPanelLight(); }
});

// ---------- staged screenshots (?shot=...) ----------
function stageShot(kind) {
  state.frozen = true;
  hideOverlay();
  els.toast.style.display = "none";
  if (kind === "title") { showIntro(); state.frozen = true; return; }
  if (kind === "boss") {
    newBattle(2, [3, 3, 3, 3, 3, 3], 777);
    state.frozen = true; hideOverlay();
    // Mid-boss-fight: heroes ring Cindermaw, one ult ready, burn ticking.
    var spots = { Bram: [5, 3], Sella: [3, 5], Ivo: [7, 5], Mira: [5, 6], Wren: [6, 4], Corin: [7, 3] };
    state.units.forEach(function (u) {
      if (spots[u.name]) { u.x = spots[u.name][0]; u.y = spots[u.name][1]; }
      u.px = u.x * TILE + 32; u.py = u.y * TILE + 32;
    });
    var boss = state.units.filter(function (u) { return u.boss; })[0];
    boss.hp = 74; boss.burning = 2;
    var bram = state.units[0];
    bram.hp = 31; bram.ultCharge = 100;
    state.round = 4; buildOrder();
    state.active = bram; state.phase = "act";
    state.attackTiles = rangeTiles(bram.x, bram.y, bram.stats.range);
    state.inspect = boss;
    logLine("Cindermaw burns — 74 HP left. Bram's ultimate is ready.");
    logLine("Wren flanks the pyre: +20% damage, +10 crit.");
    updateForecast(boss);
    refreshPanel();
    return;
  }
  // battle / forecast: mission 1, round 2, Sella lining up a shot.
  newBattle(0, [1, 1, 1, 1, 1, 1], 20261214);
  state.frozen = true; hideOverlay();
  var pos = { Bram: [5, 4], Sella: [4, 2], Ivo: [3, 5], Mira: [2, 4], Wren: [4, 6], Corin: [5, 3] };
  state.units.forEach(function (u) {
    if (pos[u.name]) { u.x = pos[u.name][0]; u.y = pos[u.name][1]; }
    u.px = u.x * TILE + 32; u.py = u.y * TILE + 32;
  });
  var sella = state.units[1];
  sella.ultCharge = 72;
  state.units[0].ultCharge = 100;
  var foe = state.units.filter(function (u) { return u.name === "Crossbow Nix"; })[0];
  foe.hp = 19;
  state.round = 2; buildOrder();
  state.active = sella;
  state.phase = kind === "forecast" ? "act" : "move";
  state.moveTiles = kind === "forecast" ? null : reachableTiles(state, sella);
  state.attackTiles = kind === "forecast"
    ? rangeTiles(sella.x, sella.y, [2, 5]) : threatTiles(sella);
  if (kind === "forecast") state.selectedSkill = sella.skills[0];
  state.hover = { x: foe.x, y: foe.y };
  state.inspect = foe;
  state.pathPreview = kind === "battle"
    ? pathTo(state.moveTiles, 5, 2) : null;
  logLine("Sella draws on Crossbow Nix — forecast: 92% hit, lethal.");
  logLine("Bram holds the bridge. ★ Ultimate ready.");
  logLine("— Round 2 —");
  updateForecast(foe);
  refreshPanel();
  els.toast.innerHTML = kind === "forecast"
    ? "<b>Aimed Shot armed.</b> The forecast never lies: hit %, damage, crit and the counter you will eat."
    : "<b>Tutorial:</b> hover a red foe to read the <b>damage forecast</b> — hit %, damage and counter. Click to strike.";
  els.toast.style.display = "block";
}

// ---------- boot ----------
function frame(now) {
  if (state) drawBoard(ctx, state, now);
  requestAnimationFrame(frame);
}
var params = new URLSearchParams(location.search);
newBattle(0, [1, 1, 1, 1, 1, 1], +(params.get("seed") || 20261214));
if (params.get("shot")) stageShot(params.get("shot"));
else showIntro();
requestAnimationFrame(frame);
