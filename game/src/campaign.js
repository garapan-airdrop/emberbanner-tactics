"use strict";
/* ============================================================
   CAMPAIGN — meta progression: roster, stronghold, shop,
   crafting, forge, facilities, achievements, save/load,
   branching choices, endings, New Game+.
   ============================================================ */

var Campaign = {};
Campaign.SAVE_KEY = "ninth-covenant-save-v3";

Campaign.newMeta = function (difficulty, permadeath) {
  var heroes = DATA.heroNames.map(function (h) {
    var cls = DATA.classById[h.classId];
    return {
      name: h.name, classId: h.classId, title: h.title,
      level: 1, xp: 0,
      maxHp: cls.hp, atk: cls.atk, def: cls.def, spd: cls.spd,
      perks: [], equipment: { weapon: null, armor: null, trinket: null },
      recruited: !h.recruitAfter, recruitAfter: h.recruitAfter,
      dead: false, injured: false, kills: 0, battles: 0
    };
  });
  return {
    version: 3,
    difficulty: difficulty || "normal",
    permadeath: !!permadeath,
    ngPlus: 0,
    gold: 420,
    materials: 14,
    heroes: heroes,
    inventory: ["rusty_sword", "padded_coat", "hawk_eye"],
    consumables: { potion: 3, elixir: 0, bomb_item: 1, smoke_bomb: 1 },
    facilities: { barracks: 0, forge: 0, infirmary: 0, market: 0, library: 0, walls: 0 },
    completed: {},        // missionId -> true
    unlocked: { m1: true },
    choices: {},          // missionId -> effect
    achievements: {},
    stats: { battlesWon: 0, battlesLost: 0, totalKills: 0, goldEarned: 0 },
    ending: null,
    settings: { volume: 0.7, muted: false, animSpeed: 1, showGrid: true, screenShake: true },
    pendingPerks: [],     // [{heroName, choices:[perkId,perkId]}]
    createdAt: Date.now()
  };
};

Campaign.heroByName = function (name) {
  if (!G.meta) return null;
  for (var i = 0; i < G.meta.heroes.length; i++) {
    if (G.meta.heroes[i].name === name) return G.meta.heroes[i];
  }
  return null;
};
Campaign.availableHeroes = function () {
  return G.meta.heroes.filter(function (h) { return h.recruited && !h.dead && !h.injured; });
};
Campaign.isUnlocked = function (missionId) {
  return !!(G.meta && G.meta.unlocked[missionId]);
};
Campaign.isCompleted = function (missionId) {
  return !!(G.meta && G.meta.completed[missionId]);
};

/* ---------- achievements ---------- */
Campaign.unlockAchievement = function (id) {
  if (!G.meta || G.meta.achievements[id]) return;
  var def = null;
  DATA.achievements.forEach(function (a) { if (a.id === id) def = a; });
  if (!def) return;
  G.meta.achievements[id] = Date.now();
  Engine.toast(def.icon + " Feat unlocked: " + def.name);
  Engine.log(def.icon + " Feat unlocked: " + def.name + " — " + def.desc, "sys");
  AudioSys.play("achievement");
  Campaign.save();
};

/* ---------- save / load / export / import ---------- */
Campaign.save = function () {
  if (!G.meta) return false;
  try {
    localStorage.setItem(Campaign.SAVE_KEY, JSON.stringify(G.meta));
    return true;
  } catch (e) { return false; }
};
Campaign.hasSave = function () {
  try { return !!localStorage.getItem(Campaign.SAVE_KEY); } catch (e) { return false; }
};
Campaign.load = function () {
  try {
    var raw = localStorage.getItem(Campaign.SAVE_KEY);
    if (!raw) return false;
    var meta = JSON.parse(raw);
    if (!meta || !meta.heroes) return false;
    G.meta = meta;
    Campaign.applySettings();
    return true;
  } catch (e) { return false; }
};
Campaign.deleteSave = function () {
  try { localStorage.removeItem(Campaign.SAVE_KEY); } catch (e) {}
};
Campaign.exportCode = function () {
  if (!G.meta) return "";
  var json = JSON.stringify(G.meta);
  // unicode-safe base64
  return btoa(unescape(encodeURIComponent(json)));
};
Campaign.importCode = function (code) {
  try {
    var json = decodeURIComponent(escape(atob(code.trim())));
    var meta = JSON.parse(json);
    if (!meta || !meta.heroes || !meta.facilities) return false;
    G.meta = meta;
    Campaign.applySettings();
    Campaign.save();
    return true;
  } catch (e) { return false; }
};
Campaign.applySettings = function () {
  if (!G.meta || !G.meta.settings) return;
  AudioSys.setVolume(G.meta.settings.volume);
  AudioSys.setMuted(G.meta.settings.muted);
};

/* ---------- XP & level ups ---------- */
Campaign.xpForLevel = function (level) { return 60 + (level - 1) * 45; };
Campaign.applyBattleXp = function (battle) {
  var levelUps = [];
  battle.units.forEach(function (u) {
    if (!u.heroRef) return;
    var hero = u.heroRef;
    hero.battles++;
    hero.xp += u.xpGained || 0;
    // participation XP so supports level too
    if (battle.victory) hero.xp += 26;
    var guard = 0;
    while (hero.xp >= Campaign.xpForLevel(hero.level) && guard++ < 10) {
      hero.xp -= Campaign.xpForLevel(hero.level);
      hero.level++;
      var cls = DATA.classById[hero.classId];
      var hpGain = Math.round(cls.growth.hp + Math.random() * 2);
      hero.maxHp += hpGain;
      hero.atk += Math.random() < (cls.growth.atk % 1) ? Math.ceil(cls.growth.atk) : Math.floor(cls.growth.atk);
      hero.def += Math.random() < cls.growth.def ? 1 : 0;
      hero.spd += Math.random() < cls.growth.spd ? 1 : 0;
      levelUps.push({ hero: hero, level: hero.level, hpGain: hpGain });
      // perk choice every 2 levels (branching build)
      if (hero.level % 2 === 0) {
        var pool = DATA.perks.filter(function (p) { return hero.perks.indexOf(p.id) < 0; });
        if (pool.length >= 2) {
          var a = pool[Math.floor(Math.random() * pool.length)];
          var b = a;
          while (b === a) b = pool[Math.floor(Math.random() * pool.length)];
          G.meta.pendingPerks.push({ heroName: hero.name, choices: [a.id, b.id] });
        }
      }
    }
  });
  return levelUps;
};
Campaign.choosePerk = function (index, perkId) {
  var pending = G.meta.pendingPerks[index];
  if (!pending) return false;
  var hero = Campaign.heroByName(pending.heroName);
  if (hero && hero.perks.indexOf(perkId) < 0) hero.perks.push(perkId);
  G.meta.pendingPerks.splice(index, 1);
  Campaign.save();
  return true;
};

/* ---------- battle rewards & consequences ---------- */
Campaign.rollLoot = function (rarity) {
  var order = DATA.rarityOrder;
  var idx = order.indexOf(rarity);
  // small chance to roll one rarity higher
  if (Math.random() < 0.18 && idx < order.length - 1) idx++;
  var pool = DATA.items.filter(function (i) { return i.rarity === order[idx]; });
  if (!pool.length) pool = DATA.items;
  return pool[Math.floor(Math.random() * pool.length)];
};
Campaign.applyBattleResult = function (battle) {
  var meta = G.meta;
  var mission = battle.mission;
  var summary = {
    victory: battle.victory, gold: 0, materials: 0, items: [],
    levelUps: [], recruited: [], fallen: [], injured: [], ending: null
  };
  // hero fates
  battle.units.forEach(function (u) {
    if (!u.heroRef) return;
    var hero = u.heroRef;
    if (!u.alive) {
      if (meta.permadeath) {
        hero.dead = true;
        summary.fallen.push(hero.name);
      } else {
        hero.injured = true;
        summary.injured.push(hero.name);
      }
    }
  });
  if (battle.victory) {
    meta.stats.battlesWon++;
    meta.stats.totalKills += battle.stats.kills;
    var diff = DATA.difficulty[meta.difficulty];
    var gold = Math.round((mission.reward.gold + battle.lootGold) * diff.gold);
    // choice echoes
    if (battle.choiceEffect === "pay200") gold = Math.max(0, gold - 200);
    var materials = mission.reward.materials + Math.floor(Math.random() * 5);
    meta.gold += gold;
    meta.materials += materials;
    meta.stats.goldEarned += gold;
    summary.gold = gold;
    summary.materials = materials;
    // mission loot + drops
    var lootItem = Campaign.rollLoot(mission.reward.loot);
    meta.inventory.push(lootItem.id);
    summary.items.push(lootItem);
    battle.lootItems.forEach(function (itemId) {
      meta.inventory.push(itemId);
      summary.items.push(DATA.itemById[itemId]);
    });
    if (lootItem.rarity === "legendary") Campaign.unlockAchievement("legendary");
    if (meta.gold >= 2000) Campaign.unlockAchievement("rich");
    // progression
    var firstClear = !meta.completed[mission.id];
    meta.completed[mission.id] = true;
    mission.next.forEach(function (nextId) { meta.unlocked[nextId] = true; });
    // recruitment
    meta.heroes.forEach(function (hero) {
      if (!hero.recruited && hero.recruitAfter === mission.id) {
        hero.recruited = true;
        // recruits arrive near party level
        var partyLevel = Math.max.apply(null, meta.heroes.filter(function (h) { return h.recruited; })
          .map(function (h) { return h.level; }).concat([1]));
        while (hero.level < partyLevel - 1) {
          hero.level++;
          var cls = DATA.classById[hero.classId];
          hero.maxHp += Math.round(cls.growth.hp);
          hero.atk += 1;
        }
        summary.recruited.push(hero);
      }
    });
    if (meta.heroes.every(function (h) { return h.recruited; })) {
      Campaign.unlockAchievement("full_roster");
    }
    // ending
    if (mission.finale && firstClear) {
      summary.ending = Campaign.determineEnding();
      meta.ending = summary.ending.id;
      Campaign.unlockAchievement("campaign_win");
    }
  } else {
    meta.stats.battlesLost++;
    // consolation: keep half the dropped gold so defeat is not a death spiral
    var consolation = Math.floor(battle.lootGold / 2);
    meta.gold += consolation;
    summary.gold = consolation;
  }
  summary.levelUps = Campaign.applyBattleXp(battle);
  // infirmary: injured heroes recover after one battle if infirmary built,
  // otherwise they rest until the next victory
  if (battle.victory) {
    meta.heroes.forEach(function (hero) {
      if (hero.injured && summary.injured.indexOf(hero.name) < 0) hero.injured = false;
      else if (hero.injured && meta.facilities.infirmary >= 2) hero.injured = false;
    });
  }
  Campaign.save();
  return summary;
};
Campaign.determineEnding = function () {
  var meta = G.meta;
  var claim = meta.choices.m9 === "claim";
  var paid = meta.choices.m4 === "pay200";
  var tribute = meta.choices.m7 === "tribute";
  var optionalDone = DATA.missions.filter(function (m) { return m.optional && meta.completed[m.id]; }).length;
  if (claim) {
    return {
      id: "usurper", title: "Ending: The Tenth Banner",
      text: "You broke the Seal and took its power. The kingdoms kneel — to you. " +
        "Your heroes whisper that the voice giving orders sounds less like you every day. " +
        "Nine banners burned. The tenth flies over a new tyranny."
    };
  }
  if (!paid && !tribute && optionalDone >= 3) {
    return {
      id: "golden", title: "Ending: The Covenant Restored",
      text: "You paid no tolls, surrendered no blades, and answered every cry for help on the road. " +
        "The Seal mends whole. Kings swear the old oath with shaking hands, and the valley folk " +
        "name their children after your company. The Ninth Banner flies over a peace that holds."
    };
  }
  return {
    id: "restored", title: "Ending: A Fragile Dawn",
    text: "The Seal is restored, though scarred by the bargains struck along the way. " +
      "The Covenant binds kings again — for now. Your heroes scatter to guard the roads, " +
      "and somewhere, a child asks why there are nine banners. Someone will tell the story."
  };
};
Campaign.startNewGamePlus = function () {
  var meta = G.meta;
  var keep = {
    heroes: meta.heroes, inventory: meta.inventory, consumables: meta.consumables,
    facilities: meta.facilities, achievements: meta.achievements,
    settings: meta.settings, difficulty: meta.difficulty, permadeath: meta.permadeath,
    ngPlus: meta.ngPlus + 1, gold: Math.floor(meta.gold / 2), materials: meta.materials
  };
  var fresh = Campaign.newMeta(keep.difficulty, keep.permadeath);
  fresh.heroes = keep.heroes;
  fresh.heroes.forEach(function (h) { h.injured = false; if (h.dead) { h.dead = false; } });
  fresh.inventory = keep.inventory;
  fresh.consumables = keep.consumables;
  fresh.facilities = keep.facilities;
  fresh.achievements = keep.achievements;
  fresh.settings = keep.settings;
  fresh.ngPlus = keep.ngPlus;
  fresh.gold = keep.gold;
  fresh.materials = keep.materials;
  G.meta = fresh;
  Campaign.unlockAchievement("ngplus");
  Campaign.save();
  return fresh;
};

/* ---------- stronghold economy ---------- */
Campaign.shopStock = function () {
  // deterministic-ish stock that improves with market level & progress
  var market = G.meta.facilities.market;
  var progress = Object.keys(G.meta.completed).length;
  var maxRarityIdx = Math.min(4, 1 + market + Math.floor(progress / 4));
  return DATA.items.filter(function (item) {
    return DATA.rarityOrder.indexOf(item.rarity) <= maxRarityIdx;
  });
};
Campaign.priceOf = function (item) {
  var discount = 1 - G.meta.facilities.market * 0.1;
  return Math.max(5, Math.round(item.price * discount));
};
Campaign.buyItem = function (itemId) {
  var item = DATA.itemById[itemId];
  if (!item) return { ok: false, msg: "Unknown item." };
  var price = Campaign.priceOf(item);
  if (G.meta.gold < price) return { ok: false, msg: "Not enough gold." };
  G.meta.gold -= price;
  G.meta.inventory.push(itemId);
  AudioSys.play("coin");
  if (item.rarity === "legendary") Campaign.unlockAchievement("legendary");
  Campaign.save();
  return { ok: true, msg: "Bought " + item.name + " for " + price + " gold." };
};
Campaign.buyConsumable = function (itemId) {
  var item = null;
  DATA.consumables.forEach(function (c) { if (c.id === itemId) item = c; });
  if (!item) return { ok: false, msg: "Unknown supply." };
  var price = Math.max(5, Math.round(item.price * (1 - G.meta.facilities.market * 0.1)));
  if (G.meta.gold < price) return { ok: false, msg: "Not enough gold." };
  G.meta.gold -= price;
  G.meta.consumables[itemId] = (G.meta.consumables[itemId] || 0) + 1;
  AudioSys.play("coin");
  Campaign.save();
  return { ok: true, msg: "Bought " + item.name + "." };
};
Campaign.sellItem = function (inventoryIndex) {
  var itemId = G.meta.inventory[inventoryIndex];
  var item = DATA.itemById[itemId];
  if (!item) return { ok: false, msg: "Nothing to sell." };
  var price = Math.floor(item.price * 0.45);
  G.meta.inventory.splice(inventoryIndex, 1);
  G.meta.gold += price;
  AudioSys.play("coin");
  Campaign.save();
  return { ok: true, msg: "Sold " + item.name + " for " + price + " gold." };
};
Campaign.equipItem = function (heroName, inventoryIndex) {
  var hero = Campaign.heroByName(heroName);
  var itemId = G.meta.inventory[inventoryIndex];
  var item = DATA.itemById[itemId];
  if (!hero || !item) return { ok: false, msg: "Cannot equip." };
  var previous = hero.equipment[item.slot];
  hero.equipment[item.slot] = itemId;
  G.meta.inventory.splice(inventoryIndex, 1);
  if (previous) G.meta.inventory.push(previous);
  AudioSys.play("select");
  Campaign.save();
  return { ok: true, msg: hero.name + " equips " + item.name + "." };
};
Campaign.unequipItem = function (heroName, slot) {
  var hero = Campaign.heroByName(heroName);
  if (!hero || !hero.equipment[slot]) return { ok: false, msg: "Nothing equipped." };
  G.meta.inventory.push(hero.equipment[slot]);
  hero.equipment[slot] = null;
  Campaign.save();
  return { ok: true, msg: "Unequipped." };
};
/* Crafting: spend materials (+gold) to forge gear of a chosen rarity.
   Forge facility level caps the rarity you can craft. */
Campaign.craftCost = function (rarity) {
  var idx = DATA.rarityOrder.indexOf(rarity);
  return { materials: 4 + idx * 6, gold: 40 + idx * 90 };
};
Campaign.canCraft = function (rarity) {
  var idx = DATA.rarityOrder.indexOf(rarity);
  return G.meta.facilities.forge >= idx - 1; // forge 0: common/uncommon, 1: rare, 2: epic, 3: legendary
};
Campaign.craftItem = function (rarity) {
  if (!Campaign.canCraft(rarity)) return { ok: false, msg: "Upgrade the Forge to craft " + rarity + " gear." };
  var cost = Campaign.craftCost(rarity);
  if (G.meta.materials < cost.materials) return { ok: false, msg: "Need " + cost.materials + " materials." };
  if (G.meta.gold < cost.gold) return { ok: false, msg: "Need " + cost.gold + " gold." };
  G.meta.materials -= cost.materials;
  G.meta.gold -= cost.gold;
  var pool = DATA.items.filter(function (i) { return i.rarity === rarity; });
  var item = pool[Math.floor(Math.random() * pool.length)];
  G.meta.inventory.push(item.id);
  AudioSys.play("coin");
  if (rarity === "legendary") Campaign.unlockAchievement("legendary");
  Campaign.save();
  return { ok: true, msg: "Crafted " + item.name + " (" + rarity + ")!", item: item };
};
/* Forge upgrade: melt 3 items of one rarity into 1 of the next. */
Campaign.forgeUpgrade = function (rarity) {
  var idx = DATA.rarityOrder.indexOf(rarity);
  if (idx >= DATA.rarityOrder.length - 1) return { ok: false, msg: "Already the highest rarity." };
  var owned = [];
  G.meta.inventory.forEach(function (itemId, i) {
    if (DATA.itemById[itemId].rarity === rarity) owned.push(i);
  });
  if (owned.length < 3) return { ok: false, msg: "Need 3 " + rarity + " items in inventory (have " + owned.length + ")." };
  owned.slice(0, 3).sort(function (a, b) { return b - a; }).forEach(function (i) {
    G.meta.inventory.splice(i, 1);
  });
  var nextRarity = DATA.rarityOrder[idx + 1];
  var pool = DATA.items.filter(function (i) { return i.rarity === nextRarity; });
  var item = pool[Math.floor(Math.random() * pool.length)];
  G.meta.inventory.push(item.id);
  AudioSys.play("levelup");
  if (nextRarity === "legendary") Campaign.unlockAchievement("legendary");
  Campaign.save();
  return { ok: true, msg: "Forged 3× " + rarity + " into " + item.name + " (" + nextRarity + ")!", item: item };
};
Campaign.upgradeFacility = function (facilityId) {
  var def = null;
  DATA.facilities.forEach(function (f) { if (f.id === facilityId) def = f; });
  if (!def) return { ok: false, msg: "Unknown facility." };
  var level = G.meta.facilities[facilityId] || 0;
  if (level >= def.max) return { ok: false, msg: def.name + " is fully upgraded." };
  var cost = def.costs[level];
  if (G.meta.gold < cost) return { ok: false, msg: "Need " + cost + " gold." };
  G.meta.gold -= cost;
  G.meta.facilities[facilityId] = level + 1;
  AudioSys.play("levelup");
  Campaign.save();
  return { ok: true, msg: def.name + " upgraded to level " + (level + 1) + "!" };
};
Campaign.restParty = function () {
  // infirmary rest: clear injuries for gold
  var injured = G.meta.heroes.filter(function (h) { return h.injured; });
  if (!injured.length) return { ok: false, msg: "No one is injured." };
  var cost = injured.length * (60 - G.meta.facilities.infirmary * 15);
  if (G.meta.gold < cost) return { ok: false, msg: "Need " + cost + " gold for treatment." };
  G.meta.gold -= cost;
  injured.forEach(function (h) { h.injured = false; });
  AudioSys.play("heal");
  Campaign.save();
  return { ok: true, msg: "The infirmary patches everyone up. (-" + cost + " gold)" };
};
