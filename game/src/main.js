"use strict";
/* ============================================================
   MAIN — boot, input (mouse / touch / keyboard), game loop,
   engine hook wiring, screenshot & autotest entry points.
   ============================================================ */

(function () {
  var canvas = document.getElementById("board");
  Render.init(canvas);

  Engine.hooks.log = function (msg, cls) { UI.log(msg, cls); };
  Engine.hooks.update = function () { UI.refreshHud(); };
  Engine.hooks.toast = function (msg) { UI.toast(msg); };
  Engine.hooks.banner = function (text) { UI.banner(text); };
  Engine.hooks.achievement = function (id) { Campaign.unlockAchievement(id); };
  Engine.hooks.battleEnd = function (victory, reason) {
    if (Main.autotest) { Main.autotestNext(victory, reason); return; }
    UI.showBattleResult(victory, reason);
  };

  var Main = { autotest: false, autotestQueue: [], autotestResults: [] };
  window.Main = Main;

  /* ---------- tile picking ---------- */
  function tileFromEvent(ev) {
    var rect = canvas.getBoundingClientRect();
    var clientX = ev.touches && ev.touches.length ? ev.touches[0].clientX : ev.clientX;
    var clientY = ev.touches && ev.touches.length ? ev.touches[0].clientY : ev.clientY;
    var x = Math.floor((clientX - rect.left) / rect.width * Engine.W);
    var y = Math.floor((clientY - rect.top) / rect.height * Engine.H);
    if (!Engine.inBounds(x, y)) return null;
    return { x: x, y: y };
  }

  function handleTileClick(tile) {
    AudioSys.unlock();
    AudioSys.startMusic(G.battle ? (Engine.living("enemy").some(function (u) { return u.boss; }) ? "boss" : "battle") : "calm");
    if (!G.battle || G.battle.over || G.battle.phase !== "player") return;
    if (G.autoBattle) { UI.toast("🤖 Auto-battle is on — press A to take control."); return; }
    G.cursor = { x: tile.x, y: tile.y };
    var clicked = Engine.unitAt(tile.x, tile.y);
    var selected = G.selectedId ? Engine.unitById(G.selectedId) : null;

    // pending ability target
    if (selected && G.pendingAbility) {
      var ability = G.pendingAbility;
      var d = Math.abs(tile.x - selected.x) + Math.abs(tile.y - selected.y);
      if (d < ability.range[0] || d > ability.range[1]) {
        UI.toast("Out of range (" + ability.range.join("–") + ").");
        AudioSys.play("error");
        return;
      }
      if ((ability.kind === "heal" || ability.kind === "buff") && ability.ally &&
          (!clicked || clicked.side !== "player")) {
        UI.toast("Choose an ally as the target.");
        AudioSys.play("error");
        return;
      }
      G.pendingAbility = null;
      Engine.useAbility(selected, ability, tile.x, tile.y);
      UI.afterAction(selected);
      return;
    }
    // pending item target
    if (selected && G.pendingItem) {
      var item = G.pendingItem;
      var range = item.range || 2;
      var dist = Math.abs(tile.x - selected.x) + Math.abs(tile.y - selected.y);
      if (dist > range) {
        UI.toast("Out of range (" + range + ").");
        AudioSys.play("error");
        return;
      }
      G.pendingItem = null;
      Engine.useItem(selected, item.id, tile.x, tile.y);
      UI.afterAction(selected);
      return;
    }
    // select own unit
    if (clicked && clicked.side === "player") {
      G.selectedId = clicked.id;
      AudioSys.play("select");
      UI.refreshHud();
      return;
    }
    if (!selected || selected.acted) {
      if (clicked) UI.refreshHud();
      return;
    }
    // attack an enemy in range
    if (clicked && clicked.side === "enemy" && !selected.ward) {
      var atkRange = Engine.effRange(selected);
      var ad = DATA.dist(selected, clicked);
      if (ad >= atkRange[0] && ad <= atkRange[1]) {
        Engine.performAttack(selected, clicked, Engine.basicAbility);
        selected.acted = true;
        selected.moved = true;
        UI.afterAction(selected);
      } else {
        UI.toast(clicked.name + " is out of range (" + atkRange.join("–") + "). Move closer first.");
        AudioSys.play("error");
      }
      return;
    }
    // move to a reachable tile
    if (!selected.moved && !clicked) {
      var reach = Engine.reachable(selected);
      var node = reach[Engine.key(tile.x, tile.y)];
      if (node && node.canStop && (tile.x !== selected.x || tile.y !== selected.y)) {
        var path = Engine.pathTo(reach, tile.x, tile.y);
        Engine.moveUnit(selected, path, function () {
          Engine.checkBattleEnd();
          UI.refreshHud();
        });
        UI.refreshHud();
        return;
      }
    }
    UI.refreshHud();
  }

  canvas.addEventListener("click", function (ev) {
    var tile = tileFromEvent(ev);
    if (tile) handleTileClick(tile);
  });
  canvas.addEventListener("touchstart", function (ev) {
    ev.preventDefault();
    var tile = tileFromEvent(ev);
    if (tile) {
      G.hoverTile = tile;
      handleTileClick(tile);
    }
  }, { passive: false });
  var lastHoverKey = "";
  canvas.addEventListener("mousemove", function (ev) {
    var tile = tileFromEvent(ev);
    G.hoverTile = tile;
    var key = tile ? tile.x + "," + tile.y : "";
    if (key !== lastHoverKey) {
      lastHoverKey = key;
      if (G.battle) UI.refreshHud();
    }
  });
  canvas.addEventListener("mouseleave", function () {
    G.hoverTile = null;
    if (G.battle) UI.refreshHud();
  });
  document.addEventListener("click", function () { AudioSys.unlock(); });

  /* ---------- keyboard ---------- */
  document.addEventListener("keydown", function (ev) {
    var tag = (ev.target && ev.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    var key = ev.key;
    if (key === "Escape") {
      if (G.pendingAbility || G.pendingItem) {
        G.pendingAbility = null;
        G.pendingItem = null;
        UI.refreshHud();
      } else if (document.getElementById("overlay").classList.contains("open")) {
        UI.closePanel();
        UI.refreshHud();
      }
      return;
    }
    if (!G.battle || G.battle.over) return;
    var moved = false;
    if (key === "ArrowLeft" || key === "a" && ev.shiftKey) { G.cursor.x = Math.max(0, G.cursor.x - 1); moved = true; }
    else if (key === "ArrowRight") { G.cursor.x = Math.min(Engine.W - 1, G.cursor.x + 1); moved = true; }
    else if (key === "ArrowUp" || key === "w") { G.cursor.y = Math.max(0, G.cursor.y - 1); moved = true; }
    else if (key === "ArrowDown" || key === "s") { G.cursor.y = Math.min(Engine.H - 1, G.cursor.y + 1); moved = true; }
    if (moved) {
      ev.preventDefault();
      G.hoverTile = { x: G.cursor.x, y: G.cursor.y };
      UI.refreshHud();
      return;
    }
    if (key === "Enter" || key === " ") {
      ev.preventDefault();
      handleTileClick({ x: G.cursor.x, y: G.cursor.y });
    } else if (key === "e" || key === "E") {
      UI.endTurn();
    } else if (key === "a" || key === "A") {
      UI.toggleAuto();
    } else if (key === "Tab") {
      ev.preventDefault();
      UI.nextUnit();
    } else if (key >= "1" && key <= "3") {
      UI.chooseAbility(parseInt(key, 10) - 1);
    } else if (key === "4") {
      UI.chooseUltimate();
    } else if (key === "p" || key === "P") {
      UI.showSettings();
    } else if (key === "m" || key === "M") {
      var s = UI.ensureMetaForSettings();
      UI.setMuted(!s.muted);
      UI.toast(s.muted ? "🔇 Muted" : "🔊 Sound on");
    }
  });

  /* ---------- game loop ---------- */
  var lastTime = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    G.time += dt;
    // particles
    G.particles = G.particles.filter(function (p) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity || 0) * dt;
      return p.life > 0;
    });
    G.floaters = G.floaters.filter(function (f) {
      f.life -= dt;
      return f.life > 0;
    });
    if (G.battle) {
      G.battle.units.forEach(function (u) {
        if (u.anim) {
          u.anim.t += dt * 3.4;
          if (u.anim.t >= 1) u.anim = null;
        }
      });
    }
    G.shake *= Math.pow(0.0018, dt); // fast decay
    if (G.shake < 0.05) G.shake = 0;
    Render.updateWeather(dt);
    Render.draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* ---------- boot ---------- */
  function boot() {
    var params = new URLSearchParams(window.location.search);
    if (Campaign.hasSave()) Campaign.load();
    UI.refreshHud();
    if (params.has("autotest")) {
      Main.startAutotest();
      return;
    }
    if (params.has("flowtest")) {
      Main.startFlowtest();
      return;
    }
    var shot = params.get("shot");
    if (shot) {
      Main.setupShot(shot);
      return;
    }
    UI.showTitle();
  }

  /* Screenshot staging: ?shot=title|battle|campaign|base|boss */
  Main.setupShot = function (shot) {
    G.meta = Campaign.newMeta("normal", false);
    G.meta.gold = 1450;
    G.meta.materials = 38;
    // mid-campaign progress for map/base shots
    ["m1", "m2", "m3", "m4"].forEach(function (id) { G.meta.completed[id] = true; });
    ["m1", "m2", "m2b", "m3", "m4", "m4b", "m5"].forEach(function (id) { G.meta.unlocked[id] = true; });
    G.meta.heroes.forEach(function (h, i) {
      if (i < 7) {
        h.recruited = true;
        h.level = 5;
        h.maxHp += 14; h.atk += 5; h.def += 2;
      }
    });
    G.meta.inventory = ["steel_fang", "knight_plate", "ember_ring", "void_edge", "swift_boots"];
    G.meta.facilities = { barracks: 1, forge: 1, infirmary: 1, market: 1, library: 0, walls: 1 };
    if (shot === "title") {
      UI.showTitle();
    } else if (shot === "campaign") {
      UI.showCampaign();
    } else if (shot === "base") {
      UI.showBase("roster");
    } else if (shot === "shop") {
      UI.showBase("shop");
    } else if (shot === "boss") {
      UI.clearLog();
      Engine.startBattle("m9", { choiceEffect: "restore" });
      var heroes = Engine.living("player").filter(function (u) { return !u.ward; });
      heroes.forEach(function (u, i) {
        u.x = 6 + (i % 3);
        u.y = 3 + Math.floor(i / 3) * 3;
        u.ultCharge = i === 3 ? 100 : 55;
      });
      var pyro = heroes.filter(function (u) { return u.classId === "pyromancer"; })[0];
      if (pyro) {
        G.selectedId = pyro.id;
        G.pendingAbility = DATA.classById.pyromancer.ultimate;
        G.hoverTile = { x: 11, y: 5 };
      }
      G.floaters = []; G.particles = [];
      Engine.igniteTile(10, 7, null);
      Engine.igniteTile(11, 8, null);
      UI.closePanel();
      UI.refreshHud();
    } else { // battle
      UI.clearLog();
      Engine.startBattle("m2", {});
      var heroes2 = Engine.living("player").filter(function (u) { return !u.ward; });
      heroes2.forEach(function (u, i) {
        u.x = 4 + (i % 2);
        u.y = 3 + i;
        u.ultCharge = 40 + i * 9;
      });
      var ranger = heroes2.filter(function (u) { return u.classId === "ranger"; })[0];
      if (ranger) {
        G.selectedId = ranger.id;
        G.hoverTile = { x: 12, y: 4 };
        G.cursor = { x: ranger.x, y: ranger.y };
      }
      UI.closePanel();
      UI.refreshHud();
    }
    document.title = "SHOT-READY-" + shot;
  };

  /* Headless smoke test: auto-battle every mission, report results. */
  Main.startAutotest = function () {
    Main.autotest = true;
    G.instant = true;
    Main.autotestQueue = DATA.missions.map(function (m) { return m.id; });
    Main.autotestResults = [];
    var div = document.createElement("div");
    div.id = "autotest-result";
    div.textContent = "AUTOTEST RUNNING";
    document.body.appendChild(div);
    Main.autotestNext = function (victory, reason) {
      var b = G.battle;
      Main.autotestResults.push({
        mission: b ? b.mission.id : "?",
        victory: victory,
        turns: b ? b.turn : -1,
        kills: b ? b.stats.kills : -1,
        reason: reason
      });
      G.battle = null;
      G.autoBattle = false;
      setTimeout(Main.autotestRun, 0);
    };
    Main.autotestRun = function () {
      if (!Main.autotestQueue.length) {
        var wins = Main.autotestResults.filter(function (r) { return r.victory; }).length;
        var summary = "AUTOTEST DONE " + Main.autotestResults.length + " missions, " +
          wins + " victories :: " + Main.autotestResults.map(function (r) {
            return r.mission + ":" + (r.victory ? "WIN" : "LOSE") + "(t" + r.turns + ",k" + r.kills + ")";
          }).join(" ");
        document.getElementById("autotest-result").textContent = summary;
        document.title = summary;
        return;
      }
      var missionId = Main.autotestQueue.shift();
      var mission = DATA.missionById[missionId];
      // fresh, level-appropriate party for each mission
      G.meta = Campaign.newMeta("normal", false);
      G.meta.heroes.forEach(function (h) {
        h.recruited = true;
        var targetLevel = Math.max(1, mission.enemyLevel);
        while (h.level < targetLevel) {
          h.level++;
          var cls = DATA.classById[h.classId];
          h.maxHp += Math.round(cls.growth.hp) + 1;
          h.atk += 2;
          if (h.level % 2 === 0) h.def += 1;
        }
      });
      G.meta.consumables = { potion: 3, elixir: 1, bomb_item: 2, smoke_bomb: 1 };
      UI.clearLog();
      Engine.startBattle(missionId, {
        choiceEffect: mission.choice ? mission.choice.options[1].effect : null
      });
      G.autoBattle = true;
      setTimeout(function () { AI.autoBattleTurn(); }, 0);
    };
    Main.autotestRun();
  };

  /* Interactive flow smoke test: title -> tutorial -> campaign ->
     briefing -> mission 1 -> auto-battle -> result screen. */
  Main.startFlowtest = function () {
    G.instant = true;
    var div = document.createElement("div");
    div.id = "flowtest-result";
    div.textContent = "FLOWTEST RUNNING";
    document.body.appendChild(div);
    var steps = [];
    try {
      UI.showTitle();
      steps.push("title:" + (document.getElementById("panel").textContent.indexOf("New Campaign") >= 0));
      G.meta = Campaign.newMeta("normal", false);
      UI.showTutorial(0, true);
      steps.push("tutorial:" + (document.getElementById("panel").textContent.indexOf("Welcome") >= 0));
      UI.finishTutorial();
      steps.push("campaign:" + (document.getElementById("panel").textContent.indexOf("Campaign Map") >= 0));
      UI.showBriefing("m1");
      steps.push("briefing:" + (document.getElementById("panel").textContent.indexOf("Ashes on the Road") >= 0));
      UI.launchMission();
      steps.push("battle:" + (!!G.battle && G.battle.mission.id === "m1"));
      // manual move + attack through the real click handler
      var hero = Engine.living("player").filter(function (u) { return !u.ward; })[0];
      handleTileClick({ x: hero.x, y: hero.y });
      steps.push("select:" + (G.selectedId === hero.id));
      var reach = Engine.reachable(hero);
      var dest = Object.keys(reach).map(function (k) { return reach[k]; })
        .filter(function (n) { return n.canStop && n.cost > 0; })[0];
      if (dest) handleTileClick({ x: dest.x, y: dest.y });
      steps.push("move:" + hero.moved);
      G.autoBattle = true;
      var originalEnd = Engine.hooks.battleEnd;
      Engine.hooks.battleEnd = function (victory, reason) {
        UI.showBattleResult(victory, reason);
        var panelText = document.getElementById("panel").textContent;
        steps.push("result:" + (panelText.indexOf(victory ? "VICTORY" : "DEFEAT") >= 0));
        steps.push("outcome:" + (victory ? "WIN" : "LOSE"));
        var summary = "FLOWTEST DONE " + steps.join(" ");
        div.textContent = summary;
        document.title = summary;
        Engine.hooks.battleEnd = originalEnd;
      };
      setTimeout(function () { AI.autoBattleTurn(); }, 0);
    } catch (err) {
      div.textContent = "FLOWTEST ERROR " + err.message + " :: " + steps.join(" ");
      document.title = div.textContent;
    }
  };

  boot();
})();
