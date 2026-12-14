"use strict";
/* ============================================================
   RENDER — procedural canvas art: terrain, sprites per class,
   parallax biome backdrops, particles, floating text,
   telegraphs, minimap, weather and day-phase tinting.
   ============================================================ */

var Render = {
  canvas: null,
  ctx: null,
  tile: 48,
  weatherParticles: []
};

Render.init = function (canvas) {
  Render.canvas = canvas;
  Render.ctx = canvas.getContext("2d");
  for (var i = 0; i < 90; i++) {
    Render.weatherParticles.push({
      x: Math.random() * 768, y: Math.random() * 576,
      speed: 0.6 + Math.random() * 1.6, size: 1 + Math.random() * 2.4,
      drift: Math.random() * Math.PI * 2
    });
  }
};
Render.seeded = function (x, y, salt) {
  var h = DATA.hashStr(x + ":" + y + ":" + (salt || 0));
  return (h % 1000) / 1000;
};

/* ---------- title / backdrop scene ---------- */
Render.drawBackdrop = function (biomeId) {
  var ctx = Render.ctx;
  var biome = DATA.biomes[biomeId] || DATA.biomes.plains;
  var W = 768, H = 576;
  var sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, biome.sky[0]);
  sky.addColorStop(1, biome.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // sun / moon
  var sunX = 620, sunY = 96;
  var glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 130);
  glow.addColorStop(0, "rgba(255,240,190,0.95)");
  glow.addColorStop(0.25, "rgba(255,220,140,0.55)");
  glow.addColorStop(1, "rgba(255,220,140,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 140, sunY - 140, 280, 280);
  ctx.fillStyle = "#fff3cf";
  ctx.beginPath(); ctx.arc(sunX, sunY, 30, 0, Math.PI * 2); ctx.fill();
  // drifting clouds (parallax layer 1)
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  for (var c = 0; c < 6; c++) {
    var cx = ((c * 173 + G.time * (4 + c)) % (W + 220)) - 110;
    var cy = 44 + c * 26;
    Render.cloud(cx, cy, 46 + c * 7);
  }
  // far mountains (parallax layer 2)
  ctx.fillStyle = biome.far;
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.moveTo(0, 360);
  for (var x = 0; x <= W; x += 48) {
    var peak = 250 + Math.sin(x * 0.011 + 2) * 52 + Render.seeded(x, 3, 7) * 36;
    ctx.lineTo(x + 24, peak);
    ctx.lineTo(x + 48, 360);
  }
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  // near hills (parallax layer 3)
  ctx.fillStyle = biome.near;
  ctx.beginPath();
  ctx.moveTo(0, 440);
  for (var x2 = 0; x2 <= W; x2 += 32) {
    ctx.lineTo(x2, 420 + Math.sin(x2 * 0.017) * 26 + Render.seeded(x2, 9, 3) * 12);
  }
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  // ground
  var ground = ctx.createLinearGradient(0, 460, 0, H);
  ground.addColorStop(0, biome.near);
  ground.addColorStop(1, "#141a2e");
  ctx.fillStyle = ground;
  ctx.fillRect(0, 470, W, H - 470);
  // banner poles with waving pennants
  [120, 384, 648].forEach(function (bx, i) {
    ctx.strokeStyle = "#3a2c18";
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(bx, 520); ctx.lineTo(bx, 300); ctx.stroke();
    var wave = Math.sin(G.time * 3 + i * 2) * 7;
    ctx.fillStyle = ["#c0392b", "#c9a227", "#2c4a7a"][i];
    ctx.beginPath();
    ctx.moveTo(bx, 302);
    ctx.quadraticCurveTo(bx + 44, 312 + wave, bx + 82, 326 + wave * 1.6);
    ctx.quadraticCurveTo(bx + 42, 338 + wave, bx, 344);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffe9a8";
    ctx.font = "bold 17px Georgia";
    ctx.textAlign = "center";
    ctx.fillText("IX", bx + 26, 330 + wave * 0.7);
  });
  // hero silhouettes on the ridge
  var lineup = ["warden", "duelist", "ranger", "pyromancer", "cleric", "assassin"];
  lineup.forEach(function (classId, i) {
    var cls = DATA.classById[classId];
    var fake = {
      x: 0, y: 0, color: cls.color, cloak: cls.cloak, weapon: cls.weapon,
      side: "player", facing: 1, alive: true, hp: 1, maxHp: 1, statuses: {}, id: 900 + i
    };
    Render.drawUnitSprite(fake, 150 + i * 92, 478 + Math.sin(G.time * 2 + i) * 2, 1.55);
  });
};
Render.cloud = function (x, y, r) {
  var ctx = Render.ctx;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
  ctx.arc(x + r * 0.5, y + 4, r * 0.42, 0, Math.PI * 2);
  ctx.arc(x - r * 0.5, y + 5, r * 0.4, 0, Math.PI * 2);
  ctx.fill();
};

/* ---------- terrain tiles ---------- */
Render.drawTile = function (x, y) {
  var ctx = Render.ctx;
  var T = Render.tile;
  var px = x * T, py = y * T;
  var ch = Engine.charAt(x, y);
  var terr = DATA.terrain[ch];
  var checker = (x + y) % 2 === 0;
  ctx.fillStyle = checker ? terr.color : terr.dark;
  ctx.fillRect(px, py, T, T);
  var r1 = Render.seeded(x, y, 1);
  var r2 = Render.seeded(x, y, 2);
  var r3 = Render.seeded(x, y, 3);
  ctx.save();
  ctx.beginPath(); ctx.rect(px, py, T, T); ctx.clip();

  if (ch === "." || ch === "R" || ch === "a" || ch === "d" || ch === "*") {
    // ground speckles / grass tufts
    ctx.fillStyle = "rgba(0,0,0,0.13)";
    for (var i = 0; i < 4; i++) {
      var sx = px + Render.seeded(x, y, 10 + i) * T;
      var sy = py + Render.seeded(x, y, 20 + i) * T;
      ctx.fillRect(sx, sy, 3, 2);
    }
    if (ch === ".") {
      ctx.strokeStyle = "rgba(46,84,32,0.8)";
      ctx.lineWidth = 1.6;
      for (var g = 0; g < 3; g++) {
        var gx = px + 8 + Render.seeded(x, y, 30 + g) * 32;
        var gy = py + 34 + Render.seeded(x, y, 40 + g) * 10;
        ctx.beginPath();
        ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 8);
        ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 4, gy - 9);
        ctx.stroke();
      }
    }
    if (ch === "R") {
      ctx.fillStyle = "rgba(90,70,44,0.55)";
      ctx.beginPath();
      ctx.ellipse(px + 14 + r1 * 20, py + 14 + r2 * 20, 6, 4, r3, 0, Math.PI * 2);
      ctx.fill();
    }
    if (ch === "d") {
      ctx.strokeStyle = "rgba(160,124,60,0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px + 24, py + 40, 20 + r1 * 8, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    if (ch === "*") {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath(); ctx.arc(px + 10 + r1 * 28, py + 10 + r2 * 28, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(px + 8 + r3 * 32, py + 30 + r1 * 12, 1.7, 0, Math.PI * 2); ctx.fill();
    }
    if (ch === "a") {
      ctx.strokeStyle = "rgba(30,24,20,0.6)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + 6 + r1 * 10, py + 38);
      ctx.lineTo(px + 20 + r2 * 10, py + 24);
      ctx.lineTo(px + 34 + r3 * 8, py + 30);
      ctx.stroke();
    }
  }
  if (ch === "F" || ch === "T") {
    // layered trees
    var trees = ch === "T" ? 3 : 2;
    for (var t = 0; t < trees; t++) {
      var tx = px + 12 + Render.seeded(x, y, 50 + t) * 24;
      var ty = py + 30 + Render.seeded(x, y, 60 + t) * 12;
      var s = 0.8 + Render.seeded(x, y, 70 + t) * 0.5;
      ctx.fillStyle = "#4a3418";
      ctx.fillRect(tx - 2, ty - 6 * s, 4, 8 * s);
      if (ch === "T") {
        ctx.fillStyle = t % 2 ? "#22402c" : "#2c5238";
        for (var layer = 0; layer < 3; layer++) {
          var w = (17 - layer * 4) * s;
          var ly = ty - 8 * s - layer * 9 * s;
          ctx.beginPath();
          ctx.moveTo(tx - w, ly); ctx.lineTo(tx + w, ly); ctx.lineTo(tx, ly - 14 * s);
          ctx.closePath(); ctx.fill();
        }
      } else {
        ctx.fillStyle = t % 2 ? "#2f5c2a" : "#3f7a34";
        ctx.beginPath(); ctx.arc(tx, ty - 16 * s, 13 * s, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,255,220,0.18)";
        ctx.beginPath(); ctx.arc(tx - 4 * s, ty - 20 * s, 7 * s, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  if (ch === "H") {
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    ctx.beginPath();
    ctx.moveTo(px, py + T); ctx.lineTo(px + 24, py + 8); ctx.lineTo(px + T, py + T);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,244,200,0.35)";
    ctx.beginPath();
    ctx.moveTo(px + 16, py + 20); ctx.lineTo(px + 24, py + 8); ctx.lineTo(px + 32, py + 20);
    ctx.lineTo(px + 27, py + 17); ctx.lineTo(px + 24, py + 21); ctx.lineTo(px + 20, py + 17);
    ctx.closePath(); ctx.fill();
  }
  if (ch === "M") {
    ctx.fillStyle = "#5d5d6c";
    ctx.beginPath();
    ctx.moveTo(px - 4, py + T); ctx.lineTo(px + 24, py - 2); ctx.lineTo(px + T + 4, py + T);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#8a8d9c";
    ctx.beginPath();
    ctx.moveTo(px + 24, py - 2); ctx.lineTo(px + T + 4, py + T); ctx.lineTo(px + 24, py + T);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#eef4fb";
    ctx.beginPath();
    ctx.moveTo(px + 15, py + 13); ctx.lineTo(px + 24, py - 2); ctx.lineTo(px + 33, py + 13);
    ctx.lineTo(px + 28, py + 10); ctx.lineTo(px + 24, py + 15); ctx.lineTo(px + 19, py + 10);
    ctx.closePath(); ctx.fill();
  }
  if (ch === "~") {
    ctx.strokeStyle = "rgba(200,235,255,0.65)";
    ctx.lineWidth = 2;
    for (var wv = 0; wv < 3; wv++) {
      var wy = py + 10 + wv * 14 + Math.sin(G.time * 2.4 + x + wv) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 4, wy);
      ctx.quadraticCurveTo(px + 16, wy - 5, px + 28, wy);
      ctx.quadraticCurveTo(px + 38, wy + 4, px + 45, wy);
      ctx.stroke();
    }
  }
  if (ch === "=") {
    ctx.fillStyle = "#2e6da8";
    ctx.fillRect(px, py, T, T);
    ctx.fillStyle = "#9a7648";
    ctx.fillRect(px, py + 6, T, T - 12);
    ctx.strokeStyle = "#6e5230";
    ctx.lineWidth = 2;
    for (var p = 0; p < 4; p++) {
      ctx.beginPath();
      ctx.moveTo(px + 6 + p * 12, py + 6);
      ctx.lineTo(px + 6 + p * 12, py + T - 6);
      ctx.stroke();
    }
    ctx.fillStyle = "#7d5f38";
    ctx.fillRect(px, py + 3, T, 5);
    ctx.fillRect(px, py + T - 8, T, 5);
  }
  if (ch === "C" || ch === "G") {
    // fortress stone + battlements
    ctx.strokeStyle = "rgba(40,42,60,0.5)";
    ctx.lineWidth = 1.4;
    ctx.strokeRect(px + 3, py + 12, T - 6, T - 15);
    ctx.beginPath(); ctx.moveTo(px + 3, py + 28); ctx.lineTo(px + T - 3, py + 28); ctx.stroke();
    ctx.fillStyle = ch === "G" ? "#7f2c2c" : "#6d7085";
    for (var b = 0; b < 4; b++) ctx.fillRect(px + 3 + b * 12, py + 3, 8, 9);
    if (ch === "G") {
      var wave = Math.sin(G.time * 4 + x) * 3;
      ctx.fillStyle = "#c0392b";
      ctx.beginPath();
      ctx.moveTo(px + 24, py + 6);
      ctx.lineTo(px + 40, py + 11 + wave);
      ctx.lineTo(px + 24, py + 17);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#3a2c18"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(px + 24, py + 4); ctx.lineTo(px + 24, py + 30); ctx.stroke();
      ctx.fillStyle = "#ffd75e";
      ctx.font = "bold 11px Georgia"; ctx.textAlign = "center";
      ctx.fillText("★", px + 24, py + 44);
    }
  }
  if (ch === "S") {
    ctx.fillStyle = "rgba(70,110,90,0.55)";
    ctx.beginPath();
    ctx.ellipse(px + 16 + r1 * 16, py + 18 + r2 * 16, 13, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#3f5227";
    ctx.lineWidth = 1.8;
    for (var rd = 0; rd < 3; rd++) {
      var rx = px + 10 + rd * 13 + r3 * 5;
      ctx.beginPath();
      ctx.moveTo(rx, py + 42);
      ctx.quadraticCurveTo(rx + 3, py + 28, rx + Math.sin(G.time * 2 + rd) * 3, py + 18);
      ctx.stroke();
    }
  }
  if (ch === "l") {
    var pulse = 0.65 + Math.sin(G.time * 3.4 + x * 1.7 + y) * 0.3;
    ctx.fillStyle = "rgba(255,120,30," + pulse + ")";
    ctx.beginPath();
    ctx.ellipse(px + 24, py + 24, 17, 10, r1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,210,90," + pulse + ")";
    ctx.beginPath();
    ctx.ellipse(px + 24, py + 24, 9, 5, r2, 0, Math.PI * 2);
    ctx.fill();
  }
  if (ch === "^") {
    ctx.fillStyle = "#c8ccd4";
    for (var sp = 0; sp < 4; sp++) {
      var spx = px + 9 + sp * 10;
      ctx.beginPath();
      ctx.moveTo(spx - 4, py + 40); ctx.lineTo(spx, py + 14 + (sp % 2) * 7); ctx.lineTo(spx + 4, py + 40);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = "rgba(192,57,43,0.8)";
    ctx.beginPath(); ctx.arc(px + 24, py + 24, 3, 0, Math.PI * 2); ctx.fill();
  }
  if (ch === "B") {
    // powder barrel on grass
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath(); ctx.ellipse(px + 24, py + 41, 13, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#8a5a30";
    ctx.beginPath();
    ctx.ellipse(px + 24, py + 26, 12, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#a9714b";
    ctx.beginPath(); ctx.ellipse(px + 24, py + 14, 10, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#4a3418"; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(px + 12.5, py + 20); ctx.lineTo(px + 35.5, py + 20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px + 12.5, py + 33); ctx.lineTo(px + 35.5, py + 33); ctx.stroke();
    ctx.fillStyle = "#e5484d";
    ctx.font = "bold 13px Georgia"; ctx.textAlign = "center";
    ctx.fillText("!", px + 24, py + 31);
  }
  if (ch === "V") {
    ctx.fillStyle = "#e8dcc0";
    ctx.fillRect(px + 10, py + 22, 28, 19);
    ctx.fillStyle = "#a33b3b";
    ctx.beginPath();
    ctx.moveTo(px + 6, py + 23); ctx.lineTo(px + 24, py + 9); ctx.lineTo(px + 42, py + 23);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#4a3418";
    ctx.fillRect(px + 20, py + 30, 8, 11);
    ctx.fillStyle = "#ffd75e";
    ctx.fillRect(px + 13, py + 27, 5, 5);
    ctx.fillRect(px + 31, py + 27, 5, 5);
  }
  if (ch === "o") {
    ctx.fillStyle = "#b8b2a4";
    ctx.fillRect(px + 9, py + 12, 7, 28);
    ctx.fillRect(px + 32, py + 18, 7, 22);
    ctx.fillRect(px + 7, py + 8, 11, 5);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath(); ctx.ellipse(px + 24, py + 43, 15, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#9a958a";
    ctx.fillRect(px + 18, py + 34, 12, 7);
  }
  if (ch === "i") {
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + 6, py + 36); ctx.lineTo(px + 20, py + 22); ctx.lineTo(px + 30, py + 28); ctx.lineTo(px + 42, py + 14);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath(); ctx.arc(px + 14 + r1 * 20, py + 12 + r2 * 10, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  if (G.meta && G.meta.settings && G.meta.settings.showGrid) {
    ctx.strokeStyle = "rgba(10,14,30,0.20)";
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
  }
};

/* ---------- procedural unit sprites ---------- */
Render.drawUnitSprite = function (u, cx, cy, scale) {
  var ctx = Render.ctx;
  var s = scale || 1;
  var dir = u.facing || 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(dir * s, s);
  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.32)";
  ctx.beginPath(); ctx.ellipse(0, 17, 14, 4.6, 0, 0, Math.PI * 2); ctx.fill();

  if (u.weapon === "fang") {
    // dire wolf body
    ctx.fillStyle = u.cloak;
    ctx.beginPath(); ctx.ellipse(-1, 4, 16, 8.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = u.color;
    ctx.beginPath(); ctx.ellipse(2, 1, 13, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(15, -3, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(11, -8); ctx.lineTo(13, -15); ctx.lineTo(16, -8);
    ctx.moveTo(16, -8); ctx.lineTo(19, -14); ctx.lineTo(20, -7);
    ctx.fill();
    ctx.fillStyle = "#e5484d";
    ctx.beginPath(); ctx.arc(17.5, -4, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = u.cloak; ctx.lineWidth = 4; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-15, 2); ctx.quadraticCurveTo(-23, -4, -20, -11); ctx.stroke();
    ctx.lineWidth = 3.4;
    [[-10, 10], [-4, 11], [7, 11], [12, 10]].forEach(function (leg) {
      ctx.beginPath(); ctx.moveTo(leg[0], 7); ctx.lineTo(leg[0], 17); ctx.stroke();
    });
    ctx.restore();
    return;
  }
  if (u.enemyId === "golem") {
    ctx.fillStyle = u.cloak;
    ctx.fillRect(-13, -16, 26, 27);
    ctx.fillStyle = u.color;
    ctx.fillRect(-10, -26, 20, 13);
    ctx.fillRect(-20, -14, 8, 24);
    ctx.fillRect(12, -14, 8, 24);
    ctx.fillRect(-11, 10, 9, 9);
    ctx.fillRect(3, 10, 9, 9);
    ctx.fillStyle = "#ffb347";
    ctx.beginPath(); ctx.arc(-4.5, -20, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4.5, -20, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,150,60,0.8)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-8, -6); ctx.lineTo(0, 2); ctx.lineTo(7, -4); ctx.stroke();
    ctx.restore();
    return;
  }

  var bossScale = u.boss ? 1.18 : 1;
  ctx.scale(bossScale, bossScale);
  // cloak (flowing trapezoid)
  var sway = Math.sin(G.time * 3 + (u.id || 0)) * 2;
  ctx.fillStyle = u.cloak;
  ctx.beginPath();
  ctx.moveTo(-6, -12);
  ctx.lineTo(6, -12);
  ctx.lineTo(12 + sway, 17);
  ctx.lineTo(-12 - sway, 17);
  ctx.closePath(); ctx.fill();
  // body armor / robe
  ctx.fillStyle = u.color;
  ctx.beginPath();
  ctx.moveTo(-7, -11);
  ctx.lineTo(7, -11);
  ctx.lineTo(9, 10);
  ctx.lineTo(-9, 10);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.20)";
  ctx.fillRect(-7, -11, 4, 21);
  // belt
  ctx.fillStyle = "#3a2c18";
  ctx.fillRect(-8.4, 3, 16.8, 3.4);
  ctx.fillStyle = "#ffd75e";
  ctx.fillRect(-2, 3.4, 4, 2.6);
  // head
  ctx.fillStyle = "#f0c8a0";
  ctx.beginPath(); ctx.arc(0, -18, 7.4, 0, Math.PI * 2); ctx.fill();
  // hood / hair / helm by weapon family
  if (u.weapon === "dagger" || u.weapon === "lyre" || u.weapon === "orb") {
    ctx.fillStyle = u.cloak;
    ctx.beginPath(); ctx.arc(0, -19.5, 8.4, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-8.4, -19); ctx.lineTo(-6, -9); ctx.lineTo(-3.4, -16); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(8.4, -19); ctx.lineTo(6, -9); ctx.lineTo(3.4, -16); ctx.closePath(); ctx.fill();
  } else if (u.weapon === "shield" || u.weapon === "lance" || u.weapon === "sword") {
    ctx.fillStyle = "#9aa3b2";
    ctx.beginPath(); ctx.arc(0, -19.5, 8.2, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(-8.2, -20.5, 16.4, 3);
    ctx.fillStyle = u.color;
    ctx.beginPath();
    ctx.moveTo(0, -27.5);
    ctx.quadraticCurveTo(-9, -30, -12, -22);
    ctx.quadraticCurveTo(-5, -24.5, 0, -23.5);
    ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = "#5c3a20";
    ctx.beginPath(); ctx.arc(0, -20.5, 7.8, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  }
  // eyes
  ctx.fillStyle = "#241a10";
  ctx.beginPath(); ctx.arc(2.6, -17.6, 1.15, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(-2.2, -17.6, 1.15, 0, Math.PI * 2); ctx.fill();
  if (u.boss) {
    // crown / horns
    ctx.fillStyle = "#ffd75e";
    ctx.beginPath();
    ctx.moveTo(-7, -25); ctx.lineTo(-7, -31); ctx.lineTo(-3.5, -27); ctx.lineTo(0, -33);
    ctx.lineTo(3.5, -27); ctx.lineTo(7, -31); ctx.lineTo(7, -25);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#e5484d";
    ctx.beginPath(); ctx.arc(0, -27.5, 2, 0, Math.PI * 2); ctx.fill();
    // aura
    ctx.strokeStyle = "rgba(255,180,60," + (0.45 + Math.sin(G.time * 4) * 0.25) + ")";
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(0, 16, 17, 6, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // weapon in the front hand
  ctx.save();
  ctx.translate(10, -2);
  ctx.rotate(-0.5 + Math.sin(G.time * 2.2 + (u.id || 0)) * 0.06);
  Render.drawWeapon(u.weapon, u.color);
  ctx.restore();
  // off-hand shield for wardens / shieldbearers
  if (u.weapon === "shield" || u.classId === "warden") {
    ctx.fillStyle = "#8c8fa3";
    ctx.beginPath();
    ctx.moveTo(-16, -9); ctx.lineTo(-7, -9); ctx.lineTo(-7, 4);
    ctx.quadraticCurveTo(-11.5, 12, -16, 4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#c9a227"; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = "#c9a227";
    ctx.font = "bold 9px Georgia"; ctx.textAlign = "center";
    ctx.fillText("IX", -11.5, 2);
  }
  ctx.restore();
};
Render.drawWeapon = function (weapon, color) {
  var ctx = Render.ctx;
  ctx.lineCap = "round";
  if (weapon === "sword" || weapon === "rapier") {
    ctx.strokeStyle = "#d8dee8"; ctx.lineWidth = weapon === "rapier" ? 2 : 3.2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(4, -24); ctx.stroke();
    ctx.strokeStyle = "#c9a227"; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-4, -3); ctx.lineTo(5, -4.5); ctx.stroke();
    ctx.strokeStyle = "#4a3418"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-1.5, 6); ctx.stroke();
  } else if (weapon === "dagger") {
    ctx.strokeStyle = "#d8dee8"; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(7, -13); ctx.stroke();
    ctx.strokeStyle = "#3a2c18"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-2.5, 5); ctx.stroke();
  } else if (weapon === "axe") {
    ctx.strokeStyle = "#6e5230"; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(-2, 8); ctx.lineTo(3, -20); ctx.stroke();
    ctx.fillStyle = "#b8c0cc";
    ctx.beginPath();
    ctx.moveTo(3, -21);
    ctx.quadraticCurveTo(15, -18, 14, -7);
    ctx.quadraticCurveTo(8, -10, 3.5, -10);
    ctx.closePath(); ctx.fill();
  } else if (weapon === "lance") {
    ctx.strokeStyle = "#8a6a3c"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-6, 12); ctx.lineTo(9, -28); ctx.stroke();
    ctx.fillStyle = "#d8dee8";
    ctx.beginPath();
    ctx.moveTo(7, -24); ctx.lineTo(11, -34); ctx.lineTo(12.5, -23);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(7.5, -22); ctx.lineTo(17, -18); ctx.lineTo(8, -15);
    ctx.closePath(); ctx.fill();
  } else if (weapon === "bow") {
    ctx.strokeStyle = "#6e5230"; ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(2, -8, 15, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = "rgba(240,240,240,0.85)"; ctx.lineWidth = 1.2;
    var top = { x: 2 + Math.cos(-1.25) * 15, y: -8 + Math.sin(-1.25) * 15 };
    var bot = { x: 2 + Math.cos(1.25) * 15, y: -8 + Math.sin(1.25) * 15 };
    ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(-3, -8); ctx.lineTo(bot.x, bot.y); ctx.stroke();
    ctx.strokeStyle = "#c8a86a"; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-3, -8); ctx.lineTo(16, -8); ctx.stroke();
    ctx.fillStyle = "#d8dee8";
    ctx.beginPath(); ctx.moveTo(16, -10.5); ctx.lineTo(21, -8); ctx.lineTo(16, -5.5); ctx.closePath(); ctx.fill();
  } else if (weapon === "staff") {
    ctx.strokeStyle = "#6e5230"; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(-2, 12); ctx.lineTo(4, -24); ctx.stroke();
    var glow = ctx.createRadialGradient(4.5, -27, 1, 4.5, -27, 12);
    glow.addColorStop(0, "rgba(255,200,120,0.95)");
    glow.addColorStop(1, "rgba(255,140,60,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(4.5, -27, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(4.5, -27, 4.6, 0, Math.PI * 2); ctx.fill();
  } else if (weapon === "orb") {
    var glow2 = ctx.createRadialGradient(3, -12, 1, 3, -12, 13);
    glow2.addColorStop(0, "rgba(170,220,255,0.95)");
    glow2.addColorStop(1, "rgba(90,150,255,0)");
    ctx.fillStyle = glow2;
    ctx.beginPath(); ctx.arc(3, -12, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(3, -12, 5.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath(); ctx.arc(1.4, -14, 1.8, 0, Math.PI * 2); ctx.fill();
  } else if (weapon === "mace") {
    ctx.strokeStyle = "#6e5230"; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(-1, 6); ctx.lineTo(3, -14); ctx.stroke();
    ctx.fillStyle = "#c9a227";
    ctx.beginPath(); ctx.arc(3.6, -18, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffe9a8";
    ctx.beginPath(); ctx.arc(3.6, -18, 2.6, 0, Math.PI * 2); ctx.fill();
  } else if (weapon === "flask") {
    ctx.fillStyle = "rgba(126,224,195,0.9)";
    ctx.beginPath(); ctx.arc(3, -8, 6.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2c6b54";
    ctx.fillRect(1, -18, 4.4, 6);
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.beginPath(); ctx.arc(1, -10.5, 1.9, 0, Math.PI * 2); ctx.fill();
  } else if (weapon === "lyre") {
    ctx.strokeStyle = "#c9a227"; ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(3, -9, 9.5, Math.PI * 0.15, Math.PI * 1.15); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-5.5, -13); ctx.lineTo(11, -13); ctx.stroke();
    ctx.strokeStyle = "rgba(255,240,200,0.9)"; ctx.lineWidth = 1;
    for (var i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-3 + i * 3.6, -13);
      ctx.lineTo(-1 + i * 2.8, -2);
      ctx.stroke();
    }
  } else if (weapon === "claw") {
    ctx.strokeStyle = "#e8eef4"; ctx.lineWidth = 2.2;
    for (var c = 0; c < 3; c++) {
      ctx.beginPath();
      ctx.moveTo(0, -2 + c * 3.4);
      ctx.quadraticCurveTo(9, -6 + c * 3.4, 13, -2 + c * 3.4);
      ctx.stroke();
    }
  } else if (weapon === "fist") {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(4, -8, 7, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = "#d8dee8"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(4, -20); ctx.stroke();
  }
};

/* ---------- full battle frame ---------- */
Render.draw = function () {
  var ctx = Render.ctx;
  if (!ctx) return;
  var W = 768, H = 576, T = Render.tile;
  ctx.clearRect(0, 0, W, H);
  if (!G.battle) {
    Render.drawBackdrop("plains");
    return;
  }
  var b = G.battle;
  ctx.save();
  if (G.shake > 0.2 && (!G.meta || G.meta.settings.screenShake)) {
    ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  }
  // terrain
  for (var y = 0; y < Engine.H; y++) {
    for (var x = 0; x < Engine.W; x++) Render.drawTile(x, y);
  }
  // burning tiles
  Object.keys(b.fires).forEach(function (k) {
    var p = k.split(",");
    var fx = parseInt(p[0], 10) * T, fy = parseInt(p[1], 10) * T;
    ctx.fillStyle = "rgba(255,90,30,0.34)";
    ctx.fillRect(fx, fy, T, T);
    for (var i = 0; i < 3; i++) {
      var flameX = fx + 10 + i * 13 + Math.sin(G.time * 9 + i * 2 + fx) * 2.5;
      var flameH = 15 + Math.sin(G.time * 11 + i * 3) * 5;
      var grad = ctx.createLinearGradient(0, fy + T, 0, fy + T - flameH - 12);
      grad.addColorStop(0, "rgba(255,90,30,0.9)");
      grad.addColorStop(0.6, "rgba(255,170,60,0.85)");
      grad.addColorStop(1, "rgba(255,230,150,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(flameX - 6, fy + T - 3);
      ctx.quadraticCurveTo(flameX, fy + T - flameH - 14, flameX + 6, fy + T - 3);
      ctx.closePath(); ctx.fill();
    }
  });
  // telegraph zones
  b.telegraphs.forEach(function (tg) {
    var pulse = 0.3 + Math.sin(G.time * 6) * 0.16;
    Engine.tilesInRadius(tg.x, tg.y, tg.radius).forEach(function (t) {
      ctx.fillStyle = "rgba(229,72,77," + pulse + ")";
      ctx.fillRect(t.x * T, t.y * T, T, T);
      ctx.strokeStyle = "rgba(255,90,90,0.8)";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(t.x * T + 2, t.y * T + 2, T - 4, T - 4);
    });
    ctx.fillStyle = "#ffd75e";
    ctx.font = "bold 22px Georgia";
    ctx.textAlign = "center";
    ctx.fillText("⚠", tg.x * T + T / 2, tg.y * T + 10);
  });

  var selected = G.selectedId ? Engine.unitById(G.selectedId) : null;
  // movement range overlay
  if (selected && selected.alive && b.phase === "player" && !selected.acted && !G.pendingAbility && !G.pendingItem) {
    if (!selected.moved) {
      var reach = Engine.reachable(selected);
      Object.keys(reach).forEach(function (k) {
        var node = reach[k];
        if (!node.canStop) return;
        if (node.x === selected.x && node.y === selected.y) return;
        ctx.fillStyle = "rgba(80,150,255,0.34)";
        ctx.fillRect(node.x * T + 2, node.y * T + 2, T - 4, T - 4);
        ctx.strokeStyle = "rgba(140,190,255,0.75)";
        ctx.lineWidth = 1.4;
        ctx.strokeRect(node.x * T + 2.5, node.y * T + 2.5, T - 5, T - 5);
      });
      // path preview to hovered tile
      if (G.hoverTile && reach[Engine.key(G.hoverTile.x, G.hoverTile.y)]) {
        var path = Engine.pathTo(reach, G.hoverTile.x, G.hoverTile.y);
        ctx.strokeStyle = "rgba(255,230,150,0.95)";
        ctx.lineWidth = 3.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        path.forEach(function (p, i) {
          var cx = p.x * T + T / 2, cy = p.y * T + T / 2;
          if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
        });
        ctx.stroke();
      }
    }
    // attackable enemies from current position
    var range = Engine.effRange(selected);
    Engine.living("enemy").forEach(function (e) {
      var d = DATA.dist(selected, e);
      if (d >= range[0] && d <= range[1]) {
        ctx.strokeStyle = "rgba(255,70,70," + (0.65 + Math.sin(G.time * 5) * 0.3) + ")";
        ctx.lineWidth = 3;
        ctx.strokeRect(e.x * T + 3, e.y * T + 3, T - 6, T - 6);
      }
    });
  }
  // ability / item target overlay
  var pending = G.pendingAbility || G.pendingItem;
  if (selected && pending) {
    var ability = G.pendingAbility || { range: [0, G.pendingItem.range || 3], aoe: G.pendingItem.aoe || 0 };
    var targets = Engine.abilityTargets(selected, ability);
    targets.forEach(function (t) {
      ctx.fillStyle = "rgba(190,120,255,0.30)";
      ctx.fillRect(t.x * T + 2, t.y * T + 2, T - 4, T - 4);
    });
    if (G.hoverTile && ability.aoe) {
      Engine.tilesInRadius(G.hoverTile.x, G.hoverTile.y, ability.aoe).forEach(function (t) {
        ctx.fillStyle = "rgba(255,120,60,0.42)";
        ctx.fillRect(t.x * T + 1, t.y * T + 1, T - 2, T - 2);
        ctx.strokeStyle = "rgba(255,190,90,0.9)";
        ctx.lineWidth = 2;
        ctx.strokeRect(t.x * T + 2, t.y * T + 2, T - 4, T - 4);
      });
    }
  }
  // hover + cursor outlines
  if (G.hoverTile && Engine.inBounds(G.hoverTile.x, G.hoverTile.y)) {
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2.2;
    ctx.strokeRect(G.hoverTile.x * T + 1.5, G.hoverTile.y * T + 1.5, T - 3, T - 3);
  }
  if (b.phase === "player") {
    ctx.strokeStyle = "rgba(255,215,94,0.55)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(G.cursor.x * T + 4, G.cursor.y * T + 4, T - 8, T - 8);
    ctx.setLineDash([]);
  }

  // units sorted by row for depth
  var units = b.units.filter(function (u) { return u.alive; })
    .slice().sort(function (a, c) { return a.y - c.y; });
  units.forEach(function (u) { Render.drawUnit(u); });

  // particles
  G.particles.forEach(function (p) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x * T, p.y * T, p.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  // floating combat text
  ctx.textAlign = "center";
  G.floaters.forEach(function (f) {
    var alpha = Math.min(1, f.life * 1.6);
    ctx.globalAlpha = alpha;
    ctx.font = "bold " + (f.big ? 21 : 15) + "px Georgia";
    ctx.strokeStyle = "rgba(0,0,0,0.75)";
    ctx.lineWidth = 3.4;
    var fy = f.y * T + 6 - (1.15 - f.life) * 30;
    ctx.strokeText(f.text, f.x * T, fy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x * T, fy);
  });
  ctx.globalAlpha = 1;
  ctx.restore();

  // day-phase tint + vignette
  var tint = DATA.dayPhase[b.dayPhase].tint;
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, W, H);
  Render.drawWeather();
  var vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.86);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,10,0.42)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  Render.drawInitiativeStrip();
  Render.drawMinimap();
};

Render.drawUnit = function (u) {
  var ctx = Render.ctx;
  var T = Render.tile;
  var bob = Math.sin(G.time * 2.6 + u.id * 1.7) * 1.6;
  var ox = 0, oy = 0;
  if (u.anim) {
    var t = Math.min(1, u.anim.t);
    var k = Math.sin(t * Math.PI);
    ox = u.anim.dx * T * k;
    oy = u.anim.dy * T * k;
  }
  var cx = u.x * T + T / 2 + ox;
  var cy = u.y * T + T / 2 + 8 + bob + oy;
  var exhausted = u.side === "player" && u.acted && G.battle.phase === "player";
  // side ring
  ctx.strokeStyle = u.ward ? "#ffd75e" : (u.side === "player" ? "#57a8ff" : "#ff6b6b");
  ctx.lineWidth = G.selectedId === u.id ? 3.6 : 2.2;
  ctx.globalAlpha = exhausted ? 0.45 : 0.95;
  ctx.beginPath();
  ctx.ellipse(u.x * T + T / 2, u.y * T + T - 7, 17, 6.4, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (G.selectedId === u.id) {
    var pulse = 1 + Math.sin(G.time * 6) * 0.1;
    ctx.strokeStyle = "rgba(255,215,94,0.9)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(u.x * T + T / 2, u.y * T + T - 7, 20 * pulse, 8 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    // bouncing marker
    ctx.fillStyle = "#ffd75e";
    var my = u.y * T - 8 + Math.sin(G.time * 6) * 3;
    ctx.beginPath();
    ctx.moveTo(u.x * T + T / 2 - 6, my);
    ctx.lineTo(u.x * T + T / 2 + 6, my);
    ctx.lineTo(u.x * T + T / 2, my + 8);
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = exhausted ? 0.55 : 1;
  Render.drawUnitSprite(u, cx, cy, 1);
  ctx.globalAlpha = 1;
  // ward marker
  if (u.ward) {
    ctx.fillStyle = "#ffd75e";
    ctx.font = "bold 14px Georgia";
    ctx.textAlign = "center";
    ctx.fillText("★", u.x * T + T / 2, u.y * T + 12);
  }
  // HP bar
  var barW = 38, barX = u.x * T + (T - barW) / 2, barY = u.y * T + T - 5;
  ctx.fillStyle = "rgba(10,10,18,0.78)";
  ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
  var frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = u.side === "player"
    ? (frac > 0.5 ? "#57c84e" : (frac > 0.25 ? "#e3b83c" : "#e5484d"))
    : (frac > 0.5 ? "#e5484d" : "#ff8c42");
  ctx.fillRect(barX, barY, barW * frac, 5);
  if (u.shieldHp > 0) {
    ctx.fillStyle = "#8fd0ff";
    ctx.fillRect(barX, barY - 4, barW * Math.min(1, u.shieldHp / 24), 3);
  }
  // ultimate charge pips for heroes
  if (u.side === "player" && !u.ward && u.classId) {
    ctx.fillStyle = "rgba(10,10,18,0.7)";
    ctx.fillRect(barX, barY + 6, barW, 3.4);
    ctx.fillStyle = u.ultCharge >= 100 ? "#ffd75e" : "#9b7ede";
    ctx.fillRect(barX, barY + 6, barW * Math.min(1, u.ultCharge / 100), 3.4);
    if (u.ultCharge >= 100) {
      ctx.fillStyle = "#ffd75e";
      ctx.font = "bold 11px Georgia";
      ctx.textAlign = "center";
      ctx.fillText("ULT READY", u.x * T + T / 2, u.y * T - 14);
    }
  }
  // status icons
  var statuses = Engine.statusList(u);
  if (statuses.length) {
    ctx.font = "11px Georgia";
    ctx.textAlign = "left";
    var sx = u.x * T + 2;
    statuses.slice(0, 4).forEach(function (st, i) {
      ctx.fillText(st.def.icon, sx + i * 13, u.y * T + 13);
    });
  }
  // boss name plate
  if (u.boss) {
    ctx.font = "bold 11px Georgia";
    ctx.textAlign = "center";
    ctx.strokeStyle = "rgba(0,0,0,0.8)";
    ctx.lineWidth = 3;
    ctx.strokeText(u.name, u.x * T + T / 2, u.y * T - 16);
    ctx.fillStyle = "#ffd75e";
    ctx.fillText(u.name, u.x * T + T / 2, u.y * T - 16);
  }
};

Render.drawInitiativeStrip = function () {
  var ctx = Render.ctx;
  if (!G.battle) return;
  var order = Engine.initiativeOrder().slice(0, 14);
  var x = 8, y = 6;
  ctx.fillStyle = "rgba(10,13,28,0.72)";
  var w = order.length * 30 + 74;
  ctx.beginPath();
  ctx.roundRect(x - 4, y - 3, w, 34, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(201,162,39,0.7)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = "#ffd75e";
  ctx.font = "bold 10px Georgia";
  ctx.textAlign = "left";
  ctx.fillText("INITIATIVE", x + 2, y + 12);
  ctx.fillStyle = "#9fb4ff";
  ctx.font = "10px Georgia";
  ctx.fillText("Turn " + G.battle.turn, x + 2, y + 25);
  order.forEach(function (u, i) {
    var cx = x + 74 + i * 30;
    ctx.fillStyle = u.side === "player" ? "rgba(60,110,200,0.85)" : "rgba(180,60,60,0.85)";
    if (u.acted) ctx.fillStyle = "rgba(90,90,100,0.7)";
    ctx.beginPath(); ctx.arc(cx, y + 14, 12.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = G.selectedId === u.id ? "#ffd75e" : "rgba(255,255,255,0.35)";
    ctx.lineWidth = G.selectedId === u.id ? 2.4 : 1;
    ctx.stroke();
    ctx.fillStyle = u.color;
    ctx.beginPath(); ctx.arc(cx, y + 14, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 9px Georgia";
    ctx.textAlign = "center";
    ctx.fillText(u.name.charAt(0), cx, y + 17.5);
  });
};

Render.drawMinimap = function () {
  var ctx = Render.ctx;
  if (!G.battle) return;
  var mw = 128, mh = 96, mx = 768 - mw - 10, my = 576 - mh - 10;
  var cw = mw / Engine.W, chh = mh / Engine.H;
  ctx.fillStyle = "rgba(8,10,22,0.82)";
  ctx.beginPath(); ctx.roundRect(mx - 5, my - 5, mw + 10, mh + 10, 8); ctx.fill();
  ctx.strokeStyle = "rgba(201,162,39,0.8)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  for (var y = 0; y < Engine.H; y++) {
    for (var x = 0; x < Engine.W; x++) {
      ctx.fillStyle = DATA.terrain[G.battle.grid[y][x]].color;
      ctx.globalAlpha = 0.75;
      ctx.fillRect(mx + x * cw, my + y * chh, cw - 0.6, chh - 0.6);
    }
  }
  ctx.globalAlpha = 1;
  G.battle.units.forEach(function (u) {
    if (!u.alive) return;
    ctx.fillStyle = u.ward ? "#ffd75e" : (u.side === "player" ? "#57a8ff" : "#ff5252");
    ctx.beginPath();
    ctx.arc(mx + (u.x + 0.5) * cw, my + (u.y + 0.5) * chh, u.boss ? 4 : 2.8, 0, Math.PI * 2);
    ctx.fill();
    if (u.boss) {
      ctx.strokeStyle = "#ffd75e"; ctx.lineWidth = 1.4; ctx.stroke();
    }
  });
};

Render.drawWeather = function () {
  var ctx = Render.ctx;
  if (!G.battle) return;
  var weather = G.battle.weather;
  if (weather === "clear") return;
  Render.weatherParticles.forEach(function (p) {
    if (weather === "rain" || weather === "storm") {
      ctx.strokeStyle = "rgba(170,205,255,0.5)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - 3, p.y + 11 * p.speed);
      ctx.stroke();
    } else if (weather === "snow") {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    } else if (weather === "fog") {
      ctx.fillStyle = "rgba(200,210,225,0.05)";
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 60, 16, 0, 0, Math.PI * 2); ctx.fill();
    } else if (weather === "ember") {
      ctx.fillStyle = "rgba(255,150,70,0.8)";
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.8, 0, Math.PI * 2); ctx.fill();
    }
  });
};
Render.updateWeather = function (dt) {
  if (!G.battle) return;
  var weather = G.battle.weather;
  Render.weatherParticles.forEach(function (p) {
    if (weather === "rain" || weather === "storm") {
      p.y += 340 * p.speed * dt;
      p.x -= 60 * dt;
    } else if (weather === "snow") {
      p.y += 42 * p.speed * dt;
      p.x += Math.sin(G.time * 1.6 + p.drift) * 22 * dt;
    } else if (weather === "fog") {
      p.x += 16 * p.speed * dt;
    } else if (weather === "ember") {
      p.y -= 36 * p.speed * dt;
      p.x += Math.sin(G.time * 2.4 + p.drift) * 30 * dt;
    }
    if (p.y > 590) { p.y = -12; p.x = Math.random() * 768; }
    if (p.y < -16) { p.y = 588; p.x = Math.random() * 768; }
    if (p.x > 830) p.x = -40;
    if (p.x < -70) p.x = 800;
  });
};
