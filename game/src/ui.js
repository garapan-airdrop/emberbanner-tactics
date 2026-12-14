"use strict";
/* ============================================================
   UI — screens (title, campaign map, stronghold, briefing,
   results, settings, help, feats) + battle HUD side panel.
   ============================================================ */

var UI = {
  baseTab: "roster",
  pendingMissionId: null,
  pendingChoice: null,
  deployNames: [],
  tutorialStep: 0,
  logLines: []
};

UI.el = function (id) { return document.getElementById(id); };
UI.esc = function (s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
};
UI.openPanel = function (html) {
  UI.el("panel").style.background = "";
  UI.el("panel").style.maxWidth = "";
  UI.el("panel").innerHTML = html;
  UI.el("overlay").classList.add("open");
};
UI.closePanel = function () {
  UI.el("overlay").classList.remove("open");
};
UI.toast = function (msg) {
  var t = UI.el("toast");
  t.textContent = msg;
  t.style.display = "block";
  clearTimeout(UI._toastTimer);
  UI._toastTimer = setTimeout(function () { t.style.display = "none"; }, 3400);
};
UI.banner = function (text) {
  var b = UI.el("turnbanner");
  b.textContent = text;
  b.style.opacity = "1";
  clearTimeout(UI._bannerTimer);
  UI._bannerTimer = setTimeout(function () { b.style.opacity = "0"; }, 1500);
};
UI.log = function (msg, cls) {
  UI.logLines.push({ msg: msg, cls: cls || "" });
  if (UI.logLines.length > 220) UI.logLines.shift();
  var logEl = UI.el("log");
  if (!logEl) return;
  var div = document.createElement("div");
  if (cls) div.className = cls;
  div.textContent = msg;
  logEl.appendChild(div);
  while (logEl.children.length > 220) logEl.removeChild(logEl.firstChild);
  logEl.scrollTop = logEl.scrollHeight;
};
UI.clearLog = function () {
  UI.logLines = [];
  var logEl = UI.el("log");
  if (logEl) logEl.innerHTML = "";
};

/* ---------- top bar ---------- */
UI.refreshTopbar = function () {
  if (!G.meta) {
    UI.el("res-gold").textContent = "";
    UI.el("res-mat").textContent = "";
    UI.el("res-diff").textContent = "";
    return;
  }
  UI.el("res-gold").innerHTML = "🪙 <b>" + G.meta.gold + "</b> gold";
  UI.el("res-mat").innerHTML = "⛏ <b>" + G.meta.materials + "</b> materials";
  UI.el("res-diff").innerHTML = "⚔ " + DATA.difficulty[G.meta.difficulty].name +
    (G.meta.ngPlus ? " · NG+" + G.meta.ngPlus : "") +
    (G.meta.permadeath ? " · ☠ Permadeath" : "");
};

/* ---------- battle HUD ---------- */
UI.refreshHud = function () {
  UI.refreshTopbar();
  var obj = UI.el("objective");
  var card = UI.el("unitcard");
  var actions = UI.el("actions");
  if (!G.battle) {
    obj.innerHTML = "<div class='objtitle'>THE NINTH COVENANT</div>" +
      "Nine banners. One covenant. Choose a mission on the Campaign Map, " +
      "prepare in the Stronghold, and restore what kings broke.";
    card.innerHTML = "<div class='uname'>No battle</div><div class='uclass'>" +
      (G.meta ? Campaign.availableHeroes().length + " heroes ready · " +
        Object.keys(G.meta.completed).length + " missions won" : "Start a new campaign") + "</div>";
    actions.innerHTML = "<div class='rowbtns'>" +
      "<button class='tbtn gold' onclick='UI.showCampaign()'>🗺 Campaign Map</button>" +
      "<button class='tbtn' onclick='UI.showBase(\"roster\")'>🏰 Stronghold</button></div>";
    UI.el("forecast").innerHTML = "<span class='ftitle'>TIP</span><br>" +
      DATA.flavor[Math.floor(G.time / 8) % DATA.flavor.length];
    return;
  }
  var b = G.battle;
  var m = b.mission;
  obj.innerHTML = "<div class='objtitle'>⚔ " + UI.esc(m.name) + " · TURN " + b.turn +
    " · " + (b.phase === "player" ? "YOUR PHASE" : b.phase === "enemy" ? "ENEMY PHASE" : "BATTLE OVER") + "</div>" +
    UI.esc(m.objectiveText) + "<br><b>" + UI.esc(Engine.objectiveProgress()) + "</b> · " +
    DATA.weather[b.weather].icon + " " + DATA.weather[b.weather].name + " · " +
    DATA.dayPhase[b.dayPhase].icon + " " + DATA.dayPhase[b.dayPhase].name;

  var hoverUnit = G.hoverTile ? Engine.unitAt(G.hoverTile.x, G.hoverTile.y) : null;
  var selected = G.selectedId ? Engine.unitById(G.selectedId) : null;
  var shown = hoverUnit || selected;
  if (shown) {
    var clsName = shown.classId ? DATA.classById[shown.classId].name + " · " + DATA.classById[shown.classId].role
      : shown.ward ? "Ward — protect them" : (shown.boss ? "☠ BOSS" : "Enemy");
    var hpFrac = Math.max(0, shown.hp / shown.maxHp * 100);
    var statuses = Engine.statusList(shown).map(function (st) {
      return st.def.icon + " " + st.def.name + " (" + st.turns + ")";
    }).join(" · ");
    card.innerHTML =
      "<div class='uname' style='color:" + shown.color + "'>" + UI.esc(shown.name) +
      " <span style='font-size:12px;color:#9fb4ff'>Lv " + shown.level + "</span></div>" +
      "<div class='uclass'>" + UI.esc(clsName) + (shown.title ? " — " + UI.esc(shown.title) : "") + "</div>" +
      "<div>HP <b>" + shown.hp + " / " + shown.maxHp + "</b>" +
      (shown.shieldHp > 0 ? " · 🛡 " + shown.shieldHp : "") + "</div>" +
      "<div class='hpbar" + (shown.side === "enemy" ? " enemy" : "") + "'><div style='width:" + hpFrac + "%'></div></div>" +
      "<div class='statgrid'>" +
      "<span>ATK <b>" + Engine.effAtk(shown) + "</b></span>" +
      "<span>DEF <b>" + Engine.effDef(shown) + "</b></span>" +
      "<span>SPD <b>" + Engine.effSpd(shown) + "</b></span>" +
      "<span>MOV <b>" + Engine.effMove(shown) + "</b></span>" +
      "<span>RNG <b>" + Engine.effRange(shown).join("–") + "</b></span>" +
      "<span>CRIT <b>" + shown.crit + "%</b></span>" +
      (shown.classId ? "<span>ULT <b>" + Math.floor(shown.ultCharge) + "%</b></span>" : "<span></span>") +
      "<span>Tile <b>" + Engine.terrainAt(shown.x, shown.y).name + "</b></span>" +
      "</div>" +
      "<div class='statusrow'>" + UI.esc(statuses) + "</div>";
  } else {
    card.innerHTML = "<div class='uname'>Select a hero</div><div class='uclass'>" +
      "Blue tiles = movement. Click an enemy in range to attack. Hover for forecast.</div>";
  }

  // actions
  var html = "";
  if (selected && selected.side === "player" && !selected.ward && b.phase === "player" && !b.over) {
    var cls = DATA.classById[selected.classId];
    var range = Engine.effRange(selected);
    html += "<button class='abtn' " + (selected.acted ? "disabled" : "") +
      " onclick='UI.chooseAttack()'><span>⚔ Attack <span class='cd'>rng " + range.join("–") + "</span></span><span class='cd'>click foe</span></button>";
    cls.abilities.forEach(function (ab, i) {
      var cd = selected.cooldowns[ab.id] || 0;
      var sel = G.pendingAbility && G.pendingAbility.id === ab.id ? " sel" : "";
      html += "<button class='abtn" + sel + "' " + (selected.acted || cd > 0 ? "disabled" : "") +
        " onclick='UI.chooseAbility(" + i + ")' title='" + UI.esc(ab.desc) + "'><span>" +
        ab.icon + " " + UI.esc(ab.name) + "</span><span class='cd'>" +
        (cd > 0 ? "CD " + cd : (i + 1)) + "</span></button>";
    });
    var ult = cls.ultimate;
    var ultReady = selected.ultCharge >= 100;
    html += "<button class='abtn" + (G.pendingAbility && G.pendingAbility.id === ult.id ? " sel" : "") + "' " +
      (selected.acted || !ultReady ? "disabled" : "") +
      " onclick='UI.chooseUltimate()' title='" + UI.esc(ult.desc) + "'><span>" +
      ult.icon + " " + UI.esc(ult.name) + "</span><span class='cd'>" +
      (ultReady ? "READY [4]" : Math.floor(selected.ultCharge) + "%") + "</span></button>";
    // consumables
    DATA.consumables.forEach(function (item) {
      var count = G.meta.consumables[item.id] || 0;
      if (count <= 0) return;
      html += "<button class='abtn" + (G.pendingItem && G.pendingItem.id === item.id ? " sel" : "") + "' " +
        (selected.acted ? "disabled" : "") +
        " onclick='UI.chooseItem(\"" + item.id + "\")' title='" + UI.esc(item.desc) + "'><span>" +
        item.icon + " " + UI.esc(item.name) + " ×" + count + "</span><span class='cd'>item</span></button>";
    });
    html += "<div class='rowbtns'>" +
      "<button class='tbtn' onclick='UI.waitUnit()' " + (selected.acted ? "disabled" : "") + ">⏳ Wait</button>" +
      "<button class='tbtn' onclick='UI.nextUnit()'>⇥ Next [Tab]</button></div>";
  } else if (selected && selected.ward && b.phase === "player" && !b.over) {
    html += "<p style='font-size:13px;line-height:1.5'>★ " + UI.esc(selected.name) +
      " — click a blue tile to move the ward toward the red gate.</p>" +
      "<div class='rowbtns'><button class='tbtn' onclick='UI.waitUnit()'>⏳ Wait</button>" +
      "<button class='tbtn' onclick='UI.nextUnit()'>⇥ Next</button></div>";
  }
  html += "<div class='rowbtns'>" +
    "<button class='tbtn gold' onclick='UI.endTurn()' " +
      (b.phase !== "player" || b.over ? "disabled" : "") + ">▶ End Turn [E]</button>" +
    "<button class='tbtn" + (G.autoBattle ? " gold" : "") + "' onclick='UI.toggleAuto()'>" +
      (G.autoBattle ? "⏸ Auto ON" : "🤖 Auto [A]") + "</button>" +
    "<button class='tbtn danger' onclick='UI.confirmRetreat()'>🏳 Retreat</button></div>";
  actions.innerHTML = html;
  UI.refreshForecast();
};

UI.refreshForecast = function () {
  var fc = UI.el("forecast");
  if (!G.battle) return;
  var selected = G.selectedId ? Engine.unitById(G.selectedId) : null;
  var hoverUnit = G.hoverTile ? Engine.unitAt(G.hoverTile.x, G.hoverTile.y) : null;
  if (G.hoverTile && !hoverUnit) {
    var terr = Engine.terrainAt(G.hoverTile.x, G.hoverTile.y);
    var fire = G.battle.fires[Engine.key(G.hoverTile.x, G.hoverTile.y)];
    fc.innerHTML = "<span class='ftitle'>" + terr.name.toUpperCase() + "</span><br>" +
      "Move cost " + (terr.move >= 99 ? "—" : terr.move) + " · Cover " + terr.cover +
      "% · DEF +" + terr.def + (terr.height ? " · Height " + terr.height : "") +
      (terr.trap ? "<br>⚠ Spike trap: " + terr.trap + " damage" : "") +
      (terr.barrel ? "<br>💥 Explodes for 18 damage (3×3). Chain-reacts!" : "") +
      (fire ? "<br>🔥 Burning (" + fire + " turns)" : "");
    return;
  }
  if (selected && hoverUnit && hoverUnit.side === "enemy") {
    var ability = G.pendingAbility && G.pendingAbility.kind === "damage"
      ? G.pendingAbility : Engine.basicAbility;
    var f = Engine.forecast(selected, hoverUnit, ability);
    fc.innerHTML = "<span class='ftitle'>FORECAST — " + UI.esc(ability.name) + "</span><br>" +
      UI.esc(selected.name) + " → " + UI.esc(hoverUnit.name) + ": <b>" + f.hit + "%</b> hit · <b>" +
      f.dmg + "</b> dmg" + (f.lethal ? " <b style='color:#ff9d9d'>LETHAL</b>" : "") +
      " · crit " + f.critChance + "% (" + f.critDmg + ")" +
      (f.flanking ? "<br>🔗 Flanking bonus active" : "") +
      (f.heightDiff > 0 ? "<br>⛰ High-ground advantage" : "") +
      (f.counter ? "<br>↩ Counter: " + f.counter.hit + "% for " + f.counter.dmg : "<br>No counterattack");
    return;
  }
  if (hoverUnit && hoverUnit.side === "enemy") {
    var range = Engine.effRange(hoverUnit);
    fc.innerHTML = "<span class='ftitle'>ENEMY</span><br>" + UI.esc(hoverUnit.name) +
      " · threat range " + range.join("–") + " · move " + Engine.effMove(hoverUnit) +
      (hoverUnit.healer ? "<br>✚ Healer — kill or separate it first." : "") +
      (hoverUnit.boss ? "<br>👑 Boss — expect phase changes as HP falls." : "");
    return;
  }
  fc.innerHTML = "<span class='ftitle'>FORECAST</span><br>Hover an enemy with a hero selected " +
    "to preview hit chance, damage, crit and counterattacks.";
};

/* ---------- battle action buttons ---------- */
UI.chooseAttack = function () {
  G.pendingAbility = null;
  G.pendingItem = null;
  AudioSys.play("click");
  UI.refreshHud();
};
UI.chooseAbility = function (index) {
  var selected = Engine.unitById(G.selectedId);
  if (!selected || !selected.classId) return;
  var ab = DATA.classById[selected.classId].abilities[index];
  UI.armAbility(selected, ab);
};
UI.chooseUltimate = function () {
  var selected = Engine.unitById(G.selectedId);
  if (!selected || !selected.classId) return;
  UI.armAbility(selected, DATA.classById[selected.classId].ultimate);
};
UI.armAbility = function (unit, ability) {
  AudioSys.play("select");
  // self / self-centered abilities fire immediately
  if (ability.self || ability.selfCenter || (ability.allyAoe && ability.range[1] === 0)) {
    Engine.useAbility(unit, ability, unit.x, unit.y);
    UI.afterAction(unit);
    return;
  }
  G.pendingAbility = G.pendingAbility && G.pendingAbility.id === ability.id ? null : ability;
  G.pendingItem = null;
  if (G.pendingAbility) UI.toast(ability.icon + " " + ability.name + " — choose a target tile");
  UI.refreshHud();
};
UI.chooseItem = function (itemId) {
  var item = null;
  DATA.consumables.forEach(function (c) { if (c.id === itemId) item = c; });
  G.pendingItem = G.pendingItem && G.pendingItem.id === itemId ? null : item;
  G.pendingAbility = null;
  if (G.pendingItem) UI.toast(item.icon + " " + item.name + " — choose a target");
  UI.refreshHud();
};
UI.waitUnit = function () {
  var selected = Engine.unitById(G.selectedId);
  if (!selected) return;
  selected.acted = true;
  selected.moved = true;
  AudioSys.play("click");
  UI.afterAction(selected);
};
UI.afterAction = function (unit) {
  G.pendingAbility = null;
  G.pendingItem = null;
  Engine.checkBattleEnd();
  // auto-advance to the next ready hero
  var next = Engine.living("player").filter(function (u) { return !u.acted; })[0];
  G.selectedId = next ? next.id : (unit && unit.alive ? unit.id : null);
  UI.refreshHud();
};
UI.nextUnit = function () {
  var ready = Engine.living("player").filter(function (u) { return !u.acted; });
  if (!ready.length) { UI.toast("All heroes have acted — End Turn [E]"); return; }
  var idx = 0;
  ready.forEach(function (u, i) { if (u.id === G.selectedId) idx = i + 1; });
  var next = ready[idx % ready.length];
  G.selectedId = next.id;
  G.cursor = { x: next.x, y: next.y };
  AudioSys.play("select");
  UI.refreshHud();
};
UI.endTurn = function () {
  if (!G.battle || G.battle.phase !== "player" || G.battle.over) return;
  AudioSys.play("horn");
  Engine.endPlayerTurn();
  UI.refreshHud();
};
UI.toggleAuto = function () {
  if (!G.battle || G.battle.over) return;
  G.autoBattle = !G.autoBattle;
  AudioSys.play("click");
  UI.toast(G.autoBattle ? "🤖 Auto-battle ON — heroes fight on their own" : "🎮 Manual control resumed");
  UI.refreshHud();
  if (G.autoBattle && G.battle.phase === "player") {
    setTimeout(function () { AI.autoBattleTurn(); }, 350);
  }
};
UI.confirmRetreat = function () {
  if (!G.battle || G.battle.over) return;
  UI.openPanel(
    "<h2>🏳 Retreat?</h2>" +
    "<p>Abandon <b>" + UI.esc(G.battle.mission.name) + "</b>? Fallen heroes stay fallen" +
    (G.meta.permadeath ? " (permadeath!)" : " (injured)") +
    ", and you keep only half the dropped gold. The mission can be retried.</p>" +
    "<div class='menucol'>" +
    "<button class='tbtn danger' onclick='UI.doRetreat()'>Retreat</button>" +
    "<button class='tbtn gold' onclick='UI.closePanel()'>Fight On</button></div>"
  );
};
UI.doRetreat = function () {
  UI.closePanel();
  Engine.endBattle(false, "You sounded the retreat.");
};

/* ---------- title & new game ---------- */
UI.showTitle = function () {
  G.screen = "title";
  AudioSys.setMood("title");
  var hasSave = Campaign.hasSave();
  var flavor = DATA.flavor[Math.floor(Math.random() * DATA.flavor.length)];
  UI.openPanel(
    "<h1>⚔ THE NINTH COVENANT ⚔</h1>" +
    "<p class='sub'>" + flavor + "</p>" +
    "<p>Nine banners once bound the kings of the realm. Eight burned. The ninth is yours. " +
    "Lead 10 heroes through a branching 14-mission campaign of grid tactics — flanks, " +
    "counterattacks, burning forests, exploding barrels, telegraphed boss cataclysms — " +
    "and decide what the restored Covenant will become.</p>" +
    "<div class='menucol'>" +
    (hasSave ? "<button class='tbtn gold' onclick='UI.continueGame()'>▶ Continue Campaign</button>" : "") +
    "<button class='tbtn " + (hasSave ? "" : "gold") + "' onclick='UI.showNewGame()'>🆕 New Campaign</button>" +
    "<button class='tbtn' onclick='UI.showTutorial(0)'>🎓 Tutorial</button>" +
    "<button class='tbtn' onclick='UI.startDemo()'>🎬 Demo / Auto-Battle</button>" +
    "<button class='tbtn' onclick='UI.showHelp()'>❓ How to Play</button>" +
    "<button class='tbtn' onclick='UI.showSettings()'>⚙ Settings</button>" +
    "</div>" +
    "<p style='text-align:center;font-size:12.5px;color:#9fb4ff;margin-top:12px'>" +
    "10 classes · 40 abilities · 22 enemy types · 4 multi-phase bosses · 3 endings · New Game+<br>" +
    "Keyboard, mouse & touch · fully offline · synthesized music & SFX</p>"
  );
  UI.el("panel").style.background = "linear-gradient(180deg, rgba(30,36,70,.88), rgba(16,20,42,.9))";
  UI.el("panel").style.maxWidth = "760px";
  UI.refreshHud();
};
UI.continueGame = function () {
  AudioSys.unlock();
  if (Campaign.load()) {
    UI.toast("📜 Campaign loaded. The banner still flies.");
    UI.closePanel();
    UI.showCampaign();
  } else {
    UI.toast("No save found.");
  }
};
UI.showNewGame = function () {
  UI.openPanel(
    "<h2>🆕 New Campaign</h2>" +
    "<p>Choose your covenant's terms. Difficulty can be changed later in Settings; " +
    "permadeath cannot.</p>" +
    "<h3>Difficulty</h3>" +
    "<div class='choice-row'>" +
    ["story", "normal", "hard"].map(function (d) {
      return "<div class='choice' id='diff-" + d + "' onclick='UI.pickDifficulty(\"" + d + "\")'>" +
        "<div class='ct'>" + DATA.difficulty[d].name + "</div>" + DATA.difficulty[d].desc + "</div>";
    }).join("") + "</div>" +
    "<label class='chk'><input type='checkbox' id='permadeath'> ☠ Permadeath — fallen heroes die forever</label>" +
    "<div class='menucol'>" +
    "<button class='tbtn gold' onclick='UI.startNewGame()'>⚔ Raise the Ninth Banner</button>" +
    "<button class='tbtn' onclick='UI.showTitle()'>← Back</button></div>"
  );
  UI._difficulty = "normal";
  UI.pickDifficulty("normal");
};
UI.pickDifficulty = function (d) {
  UI._difficulty = d;
  ["story", "normal", "hard"].forEach(function (id) {
    var el = UI.el("diff-" + id);
    if (el) el.style.borderColor = id === d ? "#ffd75e" : "#77662e";
    if (el) el.style.background = id === d ? "rgba(255,215,94,.13)" : "rgba(255,255,255,.05)";
  });
  AudioSys.play("click");
};
UI.startNewGame = function () {
  AudioSys.unlock();
  var permadeath = UI.el("permadeath") && UI.el("permadeath").checked;
  G.meta = Campaign.newMeta(UI._difficulty || "normal", permadeath);
  G.battle = null;
  Campaign.applySettings();
  Campaign.save();
  AudioSys.startMusic("calm");
  UI.closePanel();
  UI.showTutorial(0, true);
  UI.refreshHud();
};
UI.startDemo = function () {
  AudioSys.unlock();
  if (!G.meta) {
    G.meta = Campaign.newMeta("normal", false);
  }
  G.demoMode = true;
  UI.closePanel();
  UI.clearLog();
  Engine.startBattle("m4", {});
  G.autoBattle = true;
  UI.toast("🎬 Demo mode — auto-battle vs the Ash King. Press A to take control.");
  UI.refreshHud();
  setTimeout(function () { AI.autoBattleTurn(); }, 700);
};

/* ---------- tutorial ---------- */
UI.showTutorial = function (step, thenCampaign) {
  UI.tutorialStep = step;
  UI._tutorialThenCampaign = !!thenCampaign;
  var t = DATA.tutorial[step];
  var dots = DATA.tutorial.map(function (_, i) {
    return i === step ? "●" : "○";
  }).join(" ");
  UI.openPanel(
    "<h2>🎓 " + UI.esc(t.title) + "</h2>" +
    "<p style='font-size:16px;line-height:1.7'>" + UI.esc(t.text) + "</p>" +
    "<p style='text-align:center;color:#9fb4ff'>" + dots + "</p>" +
    "<div class='menucol'>" +
    (step < DATA.tutorial.length - 1
      ? "<button class='tbtn gold' onclick='UI.showTutorial(" + (step + 1) + "," + !!thenCampaign + ")'>Next →</button>"
      : "<button class='tbtn gold' onclick='UI.finishTutorial()'>⚔ Begin</button>") +
    (step > 0 ? "<button class='tbtn' onclick='UI.showTutorial(" + (step - 1) + "," + !!thenCampaign + ")'>← Back</button>" : "") +
    "<button class='tbtn' onclick='UI.finishTutorial()'>Skip Tutorial</button></div>"
  );
};
UI.finishTutorial = function () {
  UI.closePanel();
  if (UI._tutorialThenCampaign || G.meta) UI.showCampaign();
  else UI.showTitle();
};

/* ---------- campaign map ---------- */
UI.showCampaign = function () {
  if (!G.meta) { UI.showTitle(); return; }
  if (G.battle && !G.battle.over && G.screen === "battle") {
    UI.toast("Finish or retreat from the current battle first.");
    return;
  }
  G.screen = "campaign";
  G.battle = null;
  AudioSys.setMood("calm");
  AudioSys.startMusic("calm");
  // edges
  var edges = "";
  DATA.missions.forEach(function (m) {
    m.next.forEach(function (nextId) {
      var n = DATA.missionById[nextId];
      if (!n) return;
      var done = Campaign.isCompleted(m.id);
      edges += "<line x1='" + m.node.x + "%' y1='" + m.node.y + "%' x2='" + n.node.x + "%' y2='" + n.node.y +
        "%' stroke='" + (done ? "#57c84e" : "#555f96") + "' stroke-width='2.4' stroke-dasharray='" +
        (n.optional ? "5 5" : "0") + "' opacity='0.85'/>";
    });
  });
  var nodes = DATA.missions.map(function (m) {
    var unlocked = Campaign.isUnlocked(m.id);
    var done = Campaign.isCompleted(m.id);
    var cls = "node" + (done ? " done" : "") + (!unlocked ? " locked" : "") + (m.optional ? " optional" : "");
    var icon = done ? "✅" : !unlocked ? "🔒" : m.boss ? "👑" : m.optional ? "⭐" : "⚔";
    return "<div class='" + cls + "' style='left:" + m.node.x + "%;top:" + m.node.y + "%' " +
      (unlocked ? "onclick='UI.showBriefing(\"" + m.id + "\")'" : "") + ">" +
      "<div class='nt'>" + icon + " " + UI.esc(m.name) + "</div>" +
      "<div>" + UI.esc(m.objective) + (m.optional ? " · optional" : "") + "</div></div>";
  }).join("");
  var won = Object.keys(G.meta.completed).length;
  UI.openPanel(
    "<h2>🗺 Campaign Map — " + won + " / " + DATA.missions.length + " missions won</h2>" +
    "<p>Dashed blue nodes are <b>optional</b> missions with rich loot. " +
    "👑 marks a boss. Choices in briefings echo into later missions and the ending.</p>" +
    "<div class='node-map'><svg width='100%' height='100%' style='position:absolute;inset:0'>" + edges + "</svg>" +
    nodes + "</div>" +
    "<div class='rowbtns' style='display:flex;gap:8px;margin-top:12px'>" +
    "<button class='tbtn' style='flex:1' onclick='UI.showBase(\"roster\")'>🏰 Stronghold</button>" +
    "<button class='tbtn' style='flex:1' onclick='UI.showAchievements()'>🏆 Feats</button>" +
    "<button class='tbtn' style='flex:1' onclick='UI.closePanel();UI.refreshHud()'>✕ Close</button></div>"
  );
  UI.refreshHud();
};

/* ---------- mission briefing, choice, deployment ---------- */
UI.showBriefing = function (missionId) {
  var m = DATA.missionById[missionId];
  UI.pendingMissionId = missionId;
  UI.pendingChoice = null;
  var available = Campaign.availableHeroes();
  UI.deployNames = available.slice(0, 6).map(function (h) { return h.name; });
  var enemyList = {};
  m.enemies.forEach(function (e) {
    var def = DATA.enemyById[e[0]];
    enemyList[def.name] = (enemyList[def.name] || 0) + 1;
  });
  var enemyText = Object.keys(enemyList).map(function (name) {
    return name + " ×" + enemyList[name];
  }).join(", ");
  var choiceHtml = "";
  if (m.choice && !Campaign.isCompleted(m.id)) {
    choiceHtml = "<h3>⚖ " + UI.esc(m.choice.title) + "</h3><p>" + UI.esc(m.choice.text) + "</p>" +
      "<div class='choice-row'>" + m.choice.options.map(function (opt, i) {
        return "<div class='choice' id='choice-" + i + "' onclick='UI.pickChoice(" + i + ")'>" +
          "<div class='ct'>" + UI.esc(opt.label) + "</div></div>";
      }).join("") + "</div><p id='choice-result' style='color:#ffd75e'></p>";
  }
  var deployHtml = available.map(function (hero, i) {
    var cls = DATA.classById[hero.classId];
    var sel = UI.deployNames.indexOf(hero.name) >= 0;
    return "<div class='card' id='deploy-" + i + "' style='cursor:pointer;" +
      (sel ? "border-color:#ffd75e;background:rgba(255,215,94,.1)" : "") +
      "' onclick='UI.toggleDeploy(" + i + ")'>" +
      "<div class='ct' style='color:" + cls.color + "'>" + (sel ? "✅ " : "") + UI.esc(hero.name) + "</div>" +
      cls.name + " · Lv " + hero.level + "<br>HP " + hero.maxHp + " · ATK " + hero.atk +
      " · DEF " + hero.def + "</div>";
  }).join("");
  var injured = G.meta.heroes.filter(function (h) { return h.recruited && h.injured; });
  UI.openPanel(
    "<h2>" + (m.boss ? "👑 " : "⚔ ") + UI.esc(m.name) + "</h2>" +
    "<p><i>" + UI.esc(m.brief) + "</i></p>" +
    "<p><b>Objective:</b> " + UI.esc(m.objectiveText) + "<br>" +
    "<b>Terrain:</b> " + DATA.biomes[m.biome].label + " · " +
    DATA.weather[m.weather].icon + " " + DATA.weather[m.weather].name + " (" + DATA.weather[m.weather].desc + ") · " +
    DATA.dayPhase[m.day].icon + " " + DATA.dayPhase[m.day].name + "<br>" +
    "<b>Enemies:</b> " + UI.esc(enemyText) + "<br>" +
    "<b>Rewards:</b> 🪙 " + m.reward.gold + " gold · ⛏ " + m.reward.materials +
    " materials · <span style='color:" + DATA.rarityColor[m.reward.loot] + "'>" + m.reward.loot + " loot</span></p>" +
    choiceHtml +
    "<h3>Deploy up to 6 heroes (<span id='deploy-count'>" + UI.deployNames.length + "</span> selected)</h3>" +
    (injured.length ? "<p style='color:#ff9d9d'>🤕 Injured and resting: " +
      injured.map(function (h) { return UI.esc(h.name); }).join(", ") +
      " — treat them in the Stronghold.</p>" : "") +
    "<div class='cards'>" + deployHtml + "</div>" +
    "<div class='menucol'>" +
    "<button class='tbtn gold' onclick='UI.launchMission()'>⚔ To Battle!</button>" +
    "<button class='tbtn' onclick='UI.showBase(\"roster\")'>🏰 Prepare in Stronghold</button>" +
    "<button class='tbtn' onclick='UI.showCampaign()'>← Campaign Map</button></div>"
  );
};
UI.pickChoice = function (index) {
  var m = DATA.missionById[UI.pendingMissionId];
  var opt = m.choice.options[index];
  UI.pendingChoice = opt.effect;
  m.choice.options.forEach(function (_, i) {
    var el = UI.el("choice-" + i);
    if (el) {
      el.style.borderColor = i === index ? "#ffd75e" : "#77662e";
      el.style.background = i === index ? "rgba(255,215,94,.13)" : "rgba(255,255,255,.05)";
    }
  });
  UI.el("choice-result").textContent = opt.result;
  AudioSys.play("select");
};
UI.toggleDeploy = function (index) {
  var available = Campaign.availableHeroes();
  var hero = available[index];
  if (!hero) return;
  var pos = UI.deployNames.indexOf(hero.name);
  if (pos >= 0) {
    if (UI.deployNames.length <= 1) { UI.toast("Deploy at least one hero."); return; }
    UI.deployNames.splice(pos, 1);
  } else {
    if (UI.deployNames.length >= 6) { UI.toast("Maximum 6 heroes per battle."); return; }
    UI.deployNames.push(hero.name);
  }
  AudioSys.play("click");
  UI.showBriefing(UI.pendingMissionId);
  // restore choice selection after re-render
  if (UI.pendingChoice) {
    var m = DATA.missionById[UI.pendingMissionId];
    if (m.choice) {
      m.choice.options.forEach(function (opt, i) {
        if (opt.effect === UI.pendingChoice) UI.pickChoice(i);
      });
    }
  }
};
UI.launchMission = function () {
  var m = DATA.missionById[UI.pendingMissionId];
  if (m.choice && !Campaign.isCompleted(m.id) && !UI.pendingChoice) {
    UI.toast("⚖ Make your choice first — it will echo.");
    AudioSys.play("error");
    return;
  }
  if (UI.pendingChoice) {
    G.meta.choices[m.id] = UI.pendingChoice;
    if (UI.pendingChoice === "tribute") {
      // surrender the best equipped weapon
      var best = null;
      G.meta.heroes.forEach(function (hero) {
        var wid = hero.equipment.weapon;
        if (wid && (!best || DATA.itemById[wid].price > DATA.itemById[best.hero.equipment.weapon].price)) {
          best = { hero: hero };
        }
      });
      if (best) {
        UI.toast("🗡 " + best.hero.name + " surrenders " + DATA.itemById[best.hero.equipment.weapon].name + " to the ice.");
        best.hero.equipment.weapon = null;
      }
    }
    Campaign.save();
  }
  var heroes = UI.deployNames.map(function (name) { return Campaign.heroByName(name); })
    .filter(function (h) { return h && !h.dead && !h.injured; });
  if (!heroes.length) { UI.toast("No heroes available!"); return; }
  if (heroes.length <= 3) UI._underdog = true; else UI._underdog = false;
  UI.closePanel();
  UI.clearLog();
  G.demoMode = false;
  Engine.startBattle(m.id, { heroes: heroes, choiceEffect: UI.pendingChoice });
  var first = Engine.living("player").filter(function (u) { return !u.ward; })[0];
  if (first) { G.selectedId = first.id; G.cursor = { x: first.x, y: first.y }; }
  UI.refreshHud();
};

/* ---------- stronghold ---------- */
UI.itemStats = function (item) {
  var parts = [];
  if (item.atk) parts.push("ATK +" + item.atk);
  if (item.def) parts.push("DEF +" + item.def);
  if (item.hp) parts.push("HP +" + item.hp);
  if (item.crit) parts.push("CRIT +" + item.crit + "%");
  if (item.move) parts.push("MOV +" + item.move);
  if (item.hit) parts.push("HIT +" + item.hit + "%");
  if (item.regen) parts.push("Regen " + item.regen);
  return parts.join(" · ") || "—";
};
UI.showBase = function (tab) {
  if (!G.meta) { UI.showTitle(); return; }
  if (G.battle && !G.battle.over && G.screen === "battle") {
    UI.toast("The stronghold waits until the battle ends.");
    return;
  }
  UI.baseTab = tab || UI.baseTab || "roster";
  G.screen = "base";
  var tabs = [
    ["roster", "🛡 Roster"], ["inventory", "🎒 Inventory"], ["shop", "🪙 Shop"],
    ["forge", "⚒ Forge & Craft"], ["facilities", "🏰 Facilities"]
  ];
  var tabHtml = "<div class='tabs'>" + tabs.map(function (t) {
    return "<button class='tbtn" + (UI.baseTab === t[0] ? " sel" : "") +
      "' onclick='UI.showBase(\"" + t[0] + "\")'>" + t[1] + "</button>";
  }).join("") + "</div>";
  var body = "";
  if (UI.baseTab === "roster") body = UI.baseRoster();
  else if (UI.baseTab === "inventory") body = UI.baseInventory();
  else if (UI.baseTab === "shop") body = UI.baseShop();
  else if (UI.baseTab === "forge") body = UI.baseForge();
  else if (UI.baseTab === "facilities") body = UI.baseFacilities();
  UI.openPanel(
    "<h2>🏰 The Stronghold</h2>" +
    "<p>🪙 <b>" + G.meta.gold + "</b> gold · ⛏ <b>" + G.meta.materials + "</b> materials · " +
    "Battles won " + G.meta.stats.battlesWon + " · Kills " + G.meta.stats.totalKills + "</p>" +
    tabHtml + body +
    "<div class='rowbtns' style='display:flex;gap:8px;margin-top:12px'>" +
    "<button class='tbtn gold' style='flex:1' onclick='UI.showCampaign()'>🗺 Campaign Map</button>" +
    "<button class='tbtn' style='flex:1' onclick='UI.closePanel();UI.refreshHud()'>✕ Close</button></div>"
  );
  UI.refreshTopbar();
};
UI.baseRoster = function () {
  var rows = G.meta.heroes.map(function (hero, hi) {
    var cls = DATA.classById[hero.classId];
    var status = hero.dead ? "☠ Dead" : hero.injured ? "🤕 Injured" :
      !hero.recruited ? "🔒 Not yet recruited" : "✅ Ready";
    var equip = ["weapon", "armor", "trinket"].map(function (slot) {
      var itemId = hero.equipment[slot];
      if (!itemId) return slot + ": —";
      var item = DATA.itemById[itemId];
      return slot + ": <span class='rar-" + item.rarity + "'>" + UI.esc(item.name) + "</span>" +
        " <a href='#' onclick='UI.unequip(" + hi + ",\"" + slot + "\");return false' style='color:#9fb4ff'>[x]</a>";
    }).join("<br>");
    var perks = hero.perks.map(function (pid) {
      var p = DATA.perks.filter(function (x) { return x.id === pid; })[0];
      return p ? p.icon + " " + p.name : pid;
    }).join(", ");
    var abilities = cls.abilities.map(function (a) { return a.icon + " " + a.name; }).join(" · ") +
      " · " + cls.ultimate.icon + " " + cls.ultimate.name;
    return "<tr><td><b style='color:" + cls.color + "'>" + UI.esc(hero.name) + "</b><br>" +
      "<span style='color:#9fb4ff'>" + cls.name + " — " + UI.esc(hero.title) + "</span><br>" +
      "<span style='font-size:11.5px'>" + abilities + "</span></td>" +
      "<td>Lv " + hero.level + "<br>XP " + hero.xp + "/" + Campaign.xpForLevel(hero.level) + "</td>" +
      "<td>HP " + hero.maxHp + "<br>ATK " + hero.atk + " DEF " + hero.def + " SPD " + hero.spd + "</td>" +
      "<td style='font-size:12px'>" + equip + (perks ? "<br>Perks: " + perks : "") + "</td>" +
      "<td>" + status + "</td></tr>";
  }).join("");
  var injured = G.meta.heroes.filter(function (h) { return h.injured; }).length;
  return "<table class='roster'><tr><th>Hero</th><th>Level</th><th>Stats</th><th>Equipment</th><th>Status</th></tr>" +
    rows + "</table>" +
    (injured ? "<p style='margin-top:10px'><button class='tbtn gold' onclick='UI.restParty()'>" +
      "✚ Treat injured heroes (" + injured + ")</button></p>" : "") +
    "<p style='font-size:12.5px;color:#9fb4ff'>Equip gear from the Inventory tab. " +
    "Perk choices appear after battles at even levels.</p>";
};
UI.unequip = function (heroIndex, slot) {
  var hero = G.meta.heroes[heroIndex];
  var res = Campaign.unequipItem(hero.name, slot);
  UI.toast(res.msg);
  UI.showBase("roster");
};
UI.restParty = function () {
  var res = Campaign.restParty();
  UI.toast(res.msg);
  if (!res.ok) AudioSys.play("error");
  UI.showBase("roster");
};
UI.baseInventory = function () {
  if (!G.meta.inventory.length) {
    return "<p>Your pack is empty. Win battles, buy from the Shop, or craft at the Forge.</p>";
  }
  var heroOptions = G.meta.heroes.map(function (hero, hi) {
    return hero.recruited && !hero.dead
      ? "<option value='" + hi + "'>" + UI.esc(hero.name) + "</option>" : "";
  }).join("");
  var cards = G.meta.inventory.map(function (itemId, i) {
    var item = DATA.itemById[itemId];
    return "<div class='card'><div class='ct rar-" + item.rarity + "'>" + UI.esc(item.name) + "</div>" +
      item.rarity + " " + item.slot + "<br>" + UI.itemStats(item) + "<br>" +
      "<i>" + UI.esc(item.desc) + "</i>" +
      "<select id='equip-hero-" + i + "' style='width:100%;margin-top:6px'>" + heroOptions + "</select>" +
      "<button class='tbtn gold' onclick='UI.equip(" + i + ")'>Equip</button>" +
      "<button class='tbtn' onclick='UI.sell(" + i + ")'>Sell (" + Math.floor(item.price * 0.45) + "g)</button></div>";
  }).join("");
  var supplies = DATA.consumables.map(function (c) {
    return c.icon + " " + c.name + " ×" + (G.meta.consumables[c.id] || 0);
  }).join(" · ");
  return "<p><b>Battle supplies:</b> " + supplies + "</p><div class='cards'>" + cards + "</div>";
};
UI.equip = function (inventoryIndex) {
  var sel = UI.el("equip-hero-" + inventoryIndex);
  var hero = G.meta.heroes[parseInt(sel.value, 10)];
  var res = Campaign.equipItem(hero.name, inventoryIndex);
  UI.toast(res.msg);
  UI.showBase("inventory");
};
UI.sell = function (inventoryIndex) {
  var res = Campaign.sellItem(inventoryIndex);
  UI.toast(res.msg);
  UI.showBase("inventory");
};
UI.baseShop = function () {
  var stock = Campaign.shopStock();
  var cards = stock.map(function (item) {
    var price = Campaign.priceOf(item);
    return "<div class='card'><div class='ct rar-" + item.rarity + "'>" + UI.esc(item.name) + "</div>" +
      item.rarity + " " + item.slot + "<br>" + UI.itemStats(item) + "<br>" +
      "<i>" + UI.esc(item.desc) + "</i>" +
      "<button class='tbtn " + (G.meta.gold >= price ? "gold" : "") + "' onclick='UI.buy(\"" + item.id + "\")'>" +
      "Buy — 🪙 " + price + "</button></div>";
  }).join("");
  var supplies = DATA.consumables.map(function (c) {
    var price = Math.max(5, Math.round(c.price * (1 - G.meta.facilities.market * 0.1)));
    return "<div class='card'><div class='ct'>" + c.icon + " " + c.name + " ×" +
      (G.meta.consumables[c.id] || 0) + "</div>" + UI.esc(c.desc) +
      "<button class='tbtn gold' onclick='UI.buySupply(\"" + c.id + "\")'>Buy — 🪙 " + price + "</button></div>";
  }).join("");
  return "<p>Market level " + G.meta.facilities.market + " — prices −" +
    (G.meta.facilities.market * 10) + "%. Better stock unlocks as you win missions.</p>" +
    "<h3>⚔ Equipment</h3><div class='cards'>" + cards + "</div>" +
    "<h3>🧪 Battle Supplies</h3><div class='cards'>" + supplies + "</div>";
};
UI.buy = function (itemId) {
  var res = Campaign.buyItem(itemId);
  UI.toast(res.msg);
  if (!res.ok) AudioSys.play("error");
  UI.showBase("shop");
};
UI.buySupply = function (itemId) {
  var res = Campaign.buyConsumable(itemId);
  UI.toast(res.msg);
  if (!res.ok) AudioSys.play("error");
  UI.showBase("shop");
};
UI.baseForge = function () {
  var craftCards = DATA.rarityOrder.map(function (rarity) {
    var cost = Campaign.craftCost(rarity);
    var can = Campaign.canCraft(rarity);
    return "<div class='card'><div class='ct rar-" + rarity + "'>Craft " + rarity + "</div>" +
      "Random " + rarity + " item<br>Cost: ⛏ " + cost.materials + " · 🪙 " + cost.gold +
      (can ? "" : "<br><span style='color:#ff9d9d'>Requires Forge upgrade</span>") +
      "<button class='tbtn " + (can ? "gold" : "") + "' onclick='UI.craft(\"" + rarity + "\")'>⚒ Craft</button></div>";
  }).join("");
  var forgeCards = DATA.rarityOrder.slice(0, 4).map(function (rarity, i) {
    var owned = G.meta.inventory.filter(function (id) {
      return DATA.itemById[id].rarity === rarity;
    }).length;
    var next = DATA.rarityOrder[i + 1];
    return "<div class='card'><div class='ct'>3× <span class='rar-" + rarity + "'>" + rarity +
      "</span> → 1× <span class='rar-" + next + "'>" + next + "</span></div>" +
      "In inventory: " + owned + " / 3" +
      "<button class='tbtn " + (owned >= 3 ? "gold" : "") + "' onclick='UI.forgeUp(\"" + rarity + "\")'>🔥 Forge</button></div>";
  }).join("");
  return "<p>Forge level " + G.meta.facilities.forge + ". Crafting spends materials from victories; " +
    "forging melts three items of one rarity into one of the next.</p>" +
    "<h3>⚒ Crafting</h3><div class='cards'>" + craftCards + "</div>" +
    "<h3>🔥 Forge Upgrade</h3><div class='cards'>" + forgeCards + "</div>";
};
UI.craft = function (rarity) {
  var res = Campaign.craftItem(rarity);
  UI.toast(res.msg);
  if (!res.ok) AudioSys.play("error");
  UI.showBase("forge");
};
UI.forgeUp = function (rarity) {
  var res = Campaign.forgeUpgrade(rarity);
  UI.toast(res.msg);
  if (!res.ok) AudioSys.play("error");
  UI.showBase("forge");
};
UI.baseFacilities = function () {
  var cards = DATA.facilities.map(function (f) {
    var level = G.meta.facilities[f.id] || 0;
    var pips = "";
    for (var i = 0; i < f.max; i++) pips += i < level ? "●" : "○";
    var cost = level < f.max ? f.costs[level] : null;
    return "<div class='card'><div class='ct'>" + f.icon + " " + f.name + " " + pips + "</div>" +
      UI.esc(f.desc) +
      (cost !== null
        ? "<button class='tbtn " + (G.meta.gold >= cost ? "gold" : "") +
          "' onclick='UI.upgrade(\"" + f.id + "\")'>Upgrade — 🪙 " + cost + "</button>"
        : "<button class='tbtn' disabled>MAX</button>") + "</div>";
  }).join("");
  return "<p>Invest gold in the stronghold. Every facility pays for itself across a campaign.</p>" +
    "<div class='cards'>" + cards + "</div>";
};
UI.upgrade = function (facilityId) {
  var res = Campaign.upgradeFacility(facilityId);
  UI.toast(res.msg);
  if (!res.ok) AudioSys.play("error");
  UI.showBase("facilities");
};

/* ---------- achievements / feats ---------- */
UI.showAchievements = function () {
  if (!G.meta) { UI.toast("Start a campaign first."); return; }
  var unlocked = Object.keys(G.meta.achievements).length;
  var rows = DATA.achievements.map(function (a) {
    var got = !!G.meta.achievements[a.id];
    return "<div class='ach" + (got ? "" : " locked") + "'><div class='ico'>" + a.icon + "</div>" +
      "<div><b>" + UI.esc(a.name) + "</b>" + (got ? " ✅" : "") + "<br>" + UI.esc(a.desc) + "</div></div>";
  }).join("");
  UI.openPanel(
    "<h2>🏆 Feats — " + unlocked + " / " + DATA.achievements.length + "</h2>" + rows +
    "<div class='menucol'><button class='tbtn gold' onclick='UI.closePanel();UI.refreshHud()'>✕ Close</button></div>"
  );
};

/* ---------- settings & save management ---------- */
UI.showSettings = function () {
  var s = G.meta ? G.meta.settings : { volume: 0.7, muted: false, animSpeed: 1, showGrid: true, screenShake: true };
  UI.openPanel(
    "<h2>⚙ Settings</h2>" +
    "<label class='chk'>🔊 Volume <input type='range' id='set-volume' min='0' max='100' value='" +
      Math.round(s.volume * 100) + "' oninput='UI.setVolume(this.value)'></label>" +
    "<label class='chk'><input type='checkbox' id='set-muted' " + (s.muted ? "checked" : "") +
      " onchange='UI.setMuted(this.checked)'> 🔇 Mute music & SFX</label>" +
    "<label class='chk'>⏩ Animation speed <select id='set-speed' onchange='UI.setSpeed(this.value)'>" +
      [0.5, 1, 1.5, 2.5].map(function (v) {
        return "<option value='" + v + "'" + (s.animSpeed === v ? " selected" : "") + ">" + v + "×</option>";
      }).join("") + "</select></label>" +
    "<label class='chk'><input type='checkbox' id='set-grid' " + (s.showGrid ? "checked" : "") +
      " onchange='UI.setGrid(this.checked)'> ▦ Show grid lines</label>" +
    "<label class='chk'><input type='checkbox' id='set-shake' " + (s.screenShake ? "checked" : "") +
      " onchange='UI.setShake(this.checked)'> 📳 Screen shake</label>" +
    (G.meta ? "<h3>Difficulty</h3><div class='choice-row'>" +
      ["story", "normal", "hard"].map(function (d) {
        return "<div class='choice' style='" + (G.meta.difficulty === d ? "border-color:#ffd75e" : "") +
          "' onclick='UI.setDifficulty(\"" + d + "\")'><div class='ct'>" + DATA.difficulty[d].name +
          "</div>" + DATA.difficulty[d].desc + "</div>";
      }).join("") + "</div>" : "") +
    "<h3>💾 Save Data</h3>" +
    "<p>Progress auto-saves to this browser. Export a code to move your campaign anywhere.</p>" +
    "<textarea id='save-code' placeholder='Save code appears here…'></textarea>" +
    "<div class='rowbtns' style='display:flex;gap:8px;margin-top:8px'>" +
    "<button class='tbtn' style='flex:1' onclick='UI.exportSave()'>📤 Export</button>" +
    "<button class='tbtn' style='flex:1' onclick='UI.importSave()'>📥 Import</button>" +
    "<button class='tbtn danger' style='flex:1' onclick='UI.deleteSave()'>🗑 Delete Save</button></div>" +
    "<div class='menucol'><button class='tbtn gold' onclick='UI.closePanel();UI.refreshHud()'>✕ Close</button>" +
    "<button class='tbtn' onclick='UI.showTitle()'>🏠 Title Screen</button></div>"
  );
};
UI.ensureMetaForSettings = function () {
  if (!G.meta) G.meta = Campaign.newMeta("normal", false);
  return G.meta.settings;
};
UI.setVolume = function (v) {
  var s = UI.ensureMetaForSettings();
  s.volume = v / 100;
  AudioSys.unlock();
  AudioSys.setVolume(s.volume);
  Campaign.save();
};
UI.setMuted = function (m) {
  var s = UI.ensureMetaForSettings();
  s.muted = m;
  AudioSys.unlock();
  AudioSys.setMuted(m);
  Campaign.save();
};
UI.setSpeed = function (v) {
  UI.ensureMetaForSettings().animSpeed = parseFloat(v);
  Campaign.save();
};
UI.setGrid = function (v) {
  UI.ensureMetaForSettings().showGrid = v;
  Campaign.save();
};
UI.setShake = function (v) {
  UI.ensureMetaForSettings().screenShake = v;
  Campaign.save();
};
UI.setDifficulty = function (d) {
  if (!G.meta) return;
  G.meta.difficulty = d;
  Campaign.save();
  UI.toast("Difficulty: " + DATA.difficulty[d].name);
  UI.showSettings();
  UI.refreshTopbar();
};
UI.exportSave = function () {
  if (!G.meta) { UI.toast("No campaign to export."); return; }
  UI.el("save-code").value = Campaign.exportCode();
  UI.el("save-code").select();
  UI.toast("📤 Save code ready — copy it somewhere safe.");
};
UI.importSave = function () {
  var code = UI.el("save-code").value;
  if (Campaign.importCode(code)) {
    UI.toast("📥 Campaign imported!");
    UI.closePanel();
    UI.showCampaign();
  } else {
    UI.toast("❌ That save code is invalid.");
    AudioSys.play("error");
  }
};
UI.deleteSave = function () {
  Campaign.deleteSave();
  UI.toast("🗑 Save deleted.");
  UI.showTitle();
};

/* ---------- help ---------- */
UI.showHelp = function () {
  UI.openPanel(
    "<h2>❓ How to Play</h2>" +
    "<h3>Goal</h3><p>Win missions on the Campaign Map, grow your heroes in the Stronghold, " +
    "defeat the Ninth Usurper. Choices change missions and the ending (3 endings).</p>" +
    "<h3>Battle</h3><p>Click a hero, click a blue tile to move, click a red-outlined enemy to attack. " +
    "Hover anything for forecasts and terrain info. Each hero acts once per turn; press " +
    "<span class='kbd'>E</span> to end the turn, <span class='kbd'>A</span> for auto-battle, " +
    "<span class='kbd'>Tab</span> for next hero, <span class='kbd'>1–4</span> for abilities/ultimate, " +
    "<span class='kbd'>Esc</span> to cancel. Arrow keys move the cursor, <span class='kbd'>Enter</span> confirms.</p>" +
    "<h3>Tactics that win</h3><p>" +
    "• <b>Flank:</b> attack with an ally adjacent to the target for +hit/+damage and combo follow-ups.<br>" +
    "• <b>Terrain:</b> forests/fortresses give cover, high ground gives accuracy and range, swamps slow, " +
    "spike traps hurt, powder barrels explode in chains, fire spreads through forests.<br>" +
    "• <b>Zone of control:</b> moving next to an enemy stops movement — use Wardens to wall off chokepoints.<br>" +
    "• <b>Counters:</b> defenders strike back if you're in their range. Archers can't shoot adjacent foes.<br>" +
    "• <b>Weather & night</b> hurt ranged accuracy and vision. Fog is the Nightblade's friend.<br>" +
    "• <b>Bosses</b> summon adds, shield, teleport, enrage and telegraph huge AoEs — move out of the red!</p>" +
    "<h3>Between battles</h3><p>Equip loot, craft and forge gear, buy supplies, upgrade six facilities, " +
    "choose branching perks at even levels, and recruit new heroes as the campaign opens.</p>" +
    "<div class='menucol'><button class='tbtn gold' onclick='UI.showTutorial(0)'>🎓 Interactive Tutorial</button>" +
    "<button class='tbtn' onclick='UI.closePanel();UI.refreshHud()'>✕ Close</button></div>"
  );
};

/* ---------- battle results, perks, ending ---------- */
UI.showBattleResult = function (victory, reason) {
  var battle = G.battle;
  var summary = Campaign.applyBattleResult(battle);
  if (victory && UI._underdog) Campaign.unlockAchievement("underdog");
  UI._underdog = false;
  var items = summary.items.map(function (item) {
    return "<span class='rar-" + item.rarity + "'>" + UI.esc(item.name) + " (" + item.rarity + ")</span>";
  }).join(", ");
  var levelUps = summary.levelUps.map(function (lu) {
    return "⬆ <b>" + UI.esc(lu.hero.name) + "</b> reached level " + lu.level + " (+" + lu.hpGain + " HP)";
  }).join("<br>");
  var recruited = summary.recruited.map(function (hero) {
    var cls = DATA.classById[hero.classId];
    return "🎉 <b style='color:" + cls.color + "'>" + UI.esc(hero.name) + "</b> the " + cls.name +
      " joins the Covenant! <i>\"" + UI.esc(hero.title) + "\"</i>";
  }).join("<br>");
  var fallen = summary.fallen.map(function (name) {
    return "☠ <b>" + UI.esc(name) + "</b> has died. The banner dips in mourning.";
  }).join("<br>");
  var injured = summary.injured.map(function (name) {
    return "🤕 <b>" + UI.esc(name) + "</b> is injured and must rest.";
  }).join("<br>");
  var html =
    "<h1 style='font-size:30px'>" + (victory ? "🏆 VICTORY" : "☠ DEFEAT") + "</h1>" +
    "<p class='sub'>" + UI.esc(battle.mission.name) + " — " + UI.esc(reason) + "</p>" +
    "<p>Turns: <b>" + battle.turn + "</b> · Kills: <b>" + battle.stats.kills + "</b> · " +
    "Crits: <b>" + battle.stats.crits + "</b> · Ultimates: <b>" + battle.stats.ultimates + "</b> · " +
    "Damage dealt: <b>" + battle.stats.damageDealt + "</b></p>" +
    "<p>🪙 Gold: <b>+" + summary.gold + "</b>" +
    (summary.materials ? " · ⛏ Materials: <b>+" + summary.materials + "</b>" : "") + "</p>" +
    (items ? "<p>💎 Loot: " + items + "</p>" : "") +
    (levelUps ? "<p>" + levelUps + "</p>" : "") +
    (recruited ? "<p>" + recruited + "</p>" : "") +
    (fallen ? "<p>" + fallen + "</p>" : "") +
    (injured ? "<p>" + injured + "</p>" : "");
  if (summary.ending) {
    html += "<h3>" + UI.esc(summary.ending.title) + "</h3><p>" + UI.esc(summary.ending.text) + "</p>" +
      "<p>Thank you for playing <b>The Ninth Covenant</b>. Start New Game+ to keep your heroes, " +
      "gear and stronghold against stronger foes — and hunt the other endings.</p>" +
      "<div class='menucol'>" +
      "<button class='tbtn gold' onclick='UI.startNgPlus()'>♾ New Game+</button>" +
      "<button class='tbtn' onclick='UI.afterResult()'>🗺 Campaign Map</button></div>";
  } else {
    html += "<div class='menucol'>" +
      (G.meta.pendingPerks.length
        ? "<button class='tbtn gold' onclick='UI.showPerkChoice()'>🌟 Choose Perks (" +
          G.meta.pendingPerks.length + ")</button>" : "") +
      "<button class='tbtn " + (G.meta.pendingPerks.length ? "" : "gold") +
      "' onclick='UI.afterResult()'>🗺 Campaign Map</button>" +
      "<button class='tbtn' onclick='UI.afterResultBase()'>🏰 Stronghold</button>" +
      (!victory ? "<button class='tbtn' onclick='UI.retryMission()'>↻ Retry Mission</button>" : "") +
      "</div>";
  }
  UI.openPanel(html);
  G.battle = null;
  G.autoBattle = false;
  G.demoMode = false;
  UI.refreshHud();
};
UI.afterResult = function () {
  UI.closePanel();
  UI.showCampaign();
};
UI.afterResultBase = function () {
  UI.closePanel();
  UI.showBase("roster");
};
UI.retryMission = function () {
  UI.closePanel();
  UI.showBriefing(UI.pendingMissionId);
};
UI.startNgPlus = function () {
  Campaign.startNewGamePlus();
  UI.toast("♾ New Game+ " + G.meta.ngPlus + " — the banner flies again, harder.");
  UI.closePanel();
  UI.showCampaign();
};
UI.showPerkChoice = function () {
  if (!G.meta.pendingPerks.length) { UI.afterResult(); return; }
  var pending = G.meta.pendingPerks[0];
  var hero = Campaign.heroByName(pending.heroName);
  var cls = DATA.classById[hero.classId];
  var choices = pending.choices.map(function (perkId) {
    var perk = DATA.perks.filter(function (p) { return p.id === perkId; })[0];
    return "<div class='choice' onclick='UI.pickPerk(\"" + perkId + "\")'>" +
      "<div class='ct'>" + perk.icon + " " + UI.esc(perk.name) + "</div>" + UI.esc(perk.desc) + "</div>";
  }).join("");
  UI.openPanel(
    "<h2>🌟 " + UI.esc(hero.name) + " — Choose a Perk</h2>" +
    "<p>The " + cls.name + " (level " + hero.level + ") stands at a crossroads. " +
    "This choice is permanent and shapes their build.</p>" +
    "<div class='choice-row'>" + choices + "</div>" +
    "<p style='color:#9fb4ff'>" + G.meta.pendingPerks.length + " perk choice(s) remaining.</p>"
  );
};
UI.pickPerk = function (perkId) {
  Campaign.choosePerk(0, perkId);
  AudioSys.play("levelup");
  if (G.meta.pendingPerks.length) UI.showPerkChoice();
  else UI.afterResult();
};
