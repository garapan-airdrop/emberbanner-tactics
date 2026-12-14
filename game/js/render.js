// Ashfall Banner — all canvas painting: terrain, units, overlays.
// Units are drawn as distinct silhouettes per class so the board reads
// at a glance; overlays never hide the tiles beneath them.
"use strict";

var Floaters = [];
function addFloater(x, y, text, color) {
  Floaters.push({ x: x, y: y, text: text, color: color || "#fff", born: performance.now() });
}

function tileNoise(x, y) {
  var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function drawTerrain(ctx, state) {
  for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) {
    var ch = state.map[y][x], px = x * TILE, py = y * TILE, n = tileNoise(x, y);
    var base = ["#5d7a3d", "#567238", "#637f42", "#59753b"][(x + y) % 4];
    if (ch === "~") base = "#3d6f9e";
    if (ch === "=") base = "#8a6a44";
    if (ch === "#") base = "#4c4438";
    if (ch === "F") base = "#7a6a4a";
    if (ch === "S") base = "#a8832f";
    if (ch === "r") base = "#6f6a55";
    if (ch === "h") base = "#7d8a4a";
    if (ch === "f") base = "#4a6834";
    ctx.fillStyle = base; ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = "rgba(255,255,255," + (0.03 + n * 0.05) + ")";
    ctx.fillRect(px, py, TILE, 3);
    ctx.strokeStyle = "rgba(20,14,8,.35)"; ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);

    ctx.save(); ctx.translate(px, py);
    if (ch === ".") { // grass tufts
      ctx.strokeStyle = "rgba(30,50,20,.55)"; ctx.lineWidth = 1.6;
      for (var g = 0; g < 3; g++) {
        var gx = 10 + tileNoise(x + g, y) * 44, gy = 44 + tileNoise(x, y + g) * 14;
        ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 9);
        ctx.moveTo(gx + 4, gy); ctx.lineTo(gx + 6, gy - 11); ctx.stroke();
      }
    } else if (ch === "f") { // pine trees
      [[20, 38, 15], [44, 30, 18], [32, 48, 13]].forEach(function (t) {
        ctx.fillStyle = "#5a4028"; ctx.fillRect(t[0] - 2, t[1], 4, 9);
        ctx.fillStyle = "#2e5230";
        ctx.beginPath(); ctx.moveTo(t[0], t[1] - t[2] - 12);
        ctx.lineTo(t[0] - t[2] * 0.62, t[1] + 2); ctx.lineTo(t[0] + t[2] * 0.62, t[1] + 2);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(140,200,120,.35)";
        ctx.beginPath(); ctx.moveTo(t[0], t[1] - t[2] - 12);
        ctx.lineTo(t[0] - t[2] * 0.3, t[1] - 2); ctx.lineTo(t[0] + 2, t[1] - 2);
        ctx.closePath(); ctx.fill();
      });
    } else if (ch === "~") { // river waves
      ctx.strokeStyle = "rgba(190,225,255,.65)"; ctx.lineWidth = 2;
      for (var w = 0; w < 3; w++) {
        var wy = 14 + w * 18 + n * 5;
        ctx.beginPath();
        for (var wx = 4; wx <= 60; wx += 8)
          ctx.lineTo(wx, wy + Math.sin((wx + x * 20) / 9) * 2.5);
        ctx.stroke();
      }
    } else if (ch === "=") { // bridge planks
      ctx.fillStyle = "#75552f";
      for (var b = 0; b < 4; b++) ctx.fillRect(3, 5 + b * 15, 58, 11);
      ctx.fillStyle = "rgba(0,0,0,.25)";
      for (var b2 = 0; b2 < 4; b2++) ctx.fillRect(3, 15 + b2 * 15, 58, 2);
      ctx.fillStyle = "#4e3820"; ctx.fillRect(0, 0, 5, 64); ctx.fillRect(59, 0, 5, 64);
    } else if (ch === "h") { // hill
      ctx.fillStyle = "#93a355";
      ctx.beginPath(); ctx.moveTo(8, 52); ctx.lineTo(32, 18); ctx.lineTo(56, 52); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#a9ba6d";
      ctx.beginPath(); ctx.moveTo(32, 18); ctx.lineTo(56, 52); ctx.lineTo(32, 52); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#e8e4d2";
      ctx.beginPath(); ctx.moveTo(26, 28); ctx.lineTo(32, 18); ctx.lineTo(38, 28); ctx.lineTo(32, 24); ctx.closePath(); ctx.fill();
    } else if (ch === "#") { // cliff
      ctx.fillStyle = "#5d5344";
      ctx.beginPath(); ctx.moveTo(4, 60); ctx.lineTo(18, 16); ctx.lineTo(34, 34);
      ctx.lineTo(46, 10); ctx.lineTo(60, 60); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.14)";
      ctx.beginPath(); ctx.moveTo(46, 10); ctx.lineTo(60, 60); ctx.lineTo(46, 60); ctx.closePath(); ctx.fill();
    } else if (ch === "F" || ch === "S") { // fort / seize
      ctx.fillStyle = ch === "S" ? "#c49a3a" : "#8a7a58";
      ctx.fillRect(10, 22, 44, 34);
      ctx.fillStyle = ch === "S" ? "#e8b34b" : "#9c8a66";
      [10, 24, 38].forEach(function (cx) { ctx.fillRect(cx, 12, 10, 12); });
      ctx.fillStyle = "#3a2c18"; ctx.fillRect(27, 38, 10, 18);
      ctx.fillStyle = ch === "S" ? "#ffdf8a" : "#d8c9a0";
      ctx.font = "bold 15px Georgia"; ctx.textAlign = "center";
      ctx.fillText(ch === "S" ? "★" : "⚑", 32, 36);
    } else if (ch === "r") { // ruins
      ctx.fillStyle = "#8d8772";
      ctx.fillRect(12, 26, 8, 30); ctx.fillRect(44, 20, 8, 36); ctx.fillRect(26, 42, 14, 14);
      ctx.fillStyle = "#a39c84"; ctx.fillRect(10, 22, 12, 6); ctx.fillRect(42, 16, 12, 6);
      ctx.strokeStyle = "rgba(60,55,40,.6)"; ctx.beginPath();
      ctx.moveTo(16, 30); ctx.lineTo(14, 44); ctx.moveTo(48, 26); ctx.lineTo(50, 40); ctx.stroke();
    }
    ctx.restore();
  }
}

// Distinct silhouette per class, drawn around (cx, cy) with radius r.
function drawFigure(ctx, cls, cx, cy, r, color, side) {
  ctx.save(); ctx.translate(cx, cy);
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath(); ctx.ellipse(0, r * 0.92, r * 0.78, r * 0.24, 0, 0, 7); ctx.fill();
  var robe = color, dark = shade(color, -45), light = shade(color, 45);
  // body
  ctx.fillStyle = robe;
  ctx.beginPath();
  ctx.moveTo(-r * 0.52, r * 0.9); ctx.quadraticCurveTo(-r * 0.58, -r * 0.1, -r * 0.34, -r * 0.42);
  ctx.lineTo(r * 0.34, -r * 0.42); ctx.quadraticCurveTo(r * 0.58, -r * 0.1, r * 0.52, r * 0.9);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = dark; ctx.fillRect(-r * 0.52, r * 0.55, r * 1.04, r * 0.16);
  // head
  ctx.fillStyle = "#e8c39a";
  ctx.beginPath(); ctx.arc(0, -r * 0.62, r * 0.34, 0, 7); ctx.fill();
  ctx.fillStyle = dark;
  if (cls === "knight" || cls === "warden" || cls === "brute") { // helm + plume
    ctx.beginPath(); ctx.arc(0, -r * 0.66, r * 0.38, Math.PI, 0); ctx.fill();
    ctx.fillRect(-r * 0.38, -r * 0.68, r * 0.76, r * 0.14);
    ctx.fillStyle = side === "hero" ? "#57c7ff" : "#ff5a4e";
    ctx.beginPath(); ctx.moveTo(0, -r * 1.02); ctx.quadraticCurveTo(r * 0.4, -r * 1.15, r * 0.34, -r * 0.8);
    ctx.quadraticCurveTo(r * 0.12, -r * 0.92, 0, -r * 0.86); ctx.closePath(); ctx.fill();
  } else if (cls === "mage" || cls === "hexer") { // pointed hat
    ctx.beginPath(); ctx.moveTo(-r * 0.44, -r * 0.72); ctx.lineTo(r * 0.1, -r * 1.35);
    ctx.lineTo(r * 0.44, -r * 0.72); ctx.closePath(); ctx.fill();
    ctx.fillRect(-r * 0.5, -r * 0.76, r, r * 0.1);
  } else if (cls === "cleric") { // hood
    ctx.beginPath(); ctx.arc(0, -r * 0.6, r * 0.44, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.fillStyle = "#f2e3a1"; ctx.font = "bold " + Math.round(r * 0.7) + "px Georgia";
    ctx.textAlign = "center"; ctx.fillText("✚", 0, r * 0.42);
  } else if (cls === "rogue" || cls === "wolf") { // hood / ears
    ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.5); ctx.lineTo(-r * 0.34, -r * 1.05);
    ctx.lineTo(-r * 0.05, -r * 0.78); ctx.lineTo(r * 0.3, -r * 1.02); ctx.lineTo(r * 0.4, -r * 0.5);
    ctx.quadraticCurveTo(0, -r * 0.86, -r * 0.4, -r * 0.5); ctx.fill();
  } else { // hair cap
    ctx.beginPath(); ctx.arc(0, -r * 0.68, r * 0.36, Math.PI, 0); ctx.fill();
  }
  // weapon, by class
  ctx.strokeStyle = "#d8d2c4"; ctx.lineWidth = Math.max(2, r * 0.09); ctx.lineCap = "round";
  ctx.beginPath();
  if (cls === "archer" || cls === "crossbow") {
    ctx.arc(r * 0.55, -r * 0.1, r * 0.55, -1.2, 1.2);
    ctx.moveTo(r * 0.55 + Math.cos(-1.2) * r * 0.55, -r * 0.1 + Math.sin(-1.2) * r * 0.55);
    ctx.lineTo(r * 0.55 + Math.cos(1.2) * r * 0.55, -r * 0.1 + Math.sin(1.2) * r * 0.55);
  } else if (cls === "mage" || cls === "hexer" || cls === "cleric") {
    ctx.moveTo(r * 0.52, r * 0.85); ctx.lineTo(r * 0.62, -r * 0.95);
  } else if (cls === "lancer") {
    ctx.moveTo(r * 0.3, r * 0.9); ctx.lineTo(r * 0.85, -r * 1.15);
  } else if (cls === "rogue") {
    ctx.moveTo(r * 0.45, r * 0.25); ctx.lineTo(r * 0.85, -r * 0.25);
  } else {
    ctx.moveTo(r * 0.48, r * 0.3); ctx.lineTo(r * 0.8, -r * 0.75);
  }
  ctx.stroke();
  if (cls === "mage" || cls === "hexer") {
    ctx.fillStyle = cls === "mage" ? "#ffb347" : "#b48fe8";
    ctx.beginPath(); ctx.arc(r * 0.62, -r * 1.02, r * 0.17, 0, 7); ctx.fill();
  }
  if (cls === "knight" || cls === "warden") { // shield
    ctx.fillStyle = light; ctx.strokeStyle = dark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-r * 0.78, -r * 0.35); ctx.lineTo(-r * 0.3, -r * 0.35);
    ctx.lineTo(-r * 0.3, r * 0.35); ctx.quadraticCurveTo(-r * 0.54, r * 0.62, -r * 0.78, r * 0.35);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function shade(hex, amt) {
  var n = parseInt(hex.slice(1), 16);
  var r = Math.max(0, Math.min(255, (n >> 16) + amt));
  var g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  var b = Math.max(0, Math.min(255, (n & 255) + amt));
  return "rgb(" + r + "," + g + "," + b + ")";
}

function drawUnit(ctx, state, unit, now) {
  var px = unit.px !== undefined ? unit.px : unit.x * TILE + TILE / 2;
  var py = unit.py !== undefined ? unit.py : unit.y * TILE + TILE / 2;
  var bob = state.frozen ? 0 : Math.sin(now / 420 + unit.x * 1.7 + unit.y) * 1.6;
  var r = unit.boss ? 27 : 21;
  // side ring
  ctx.strokeStyle = unit.side === "hero" ? "rgba(87,199,255,.95)" : "rgba(255,90,78,.95)";
  ctx.lineWidth = unit === state.active ? 3.4 : 2.2;
  ctx.beginPath(); ctx.ellipse(px, py + 24, 24, 8, 0, 0, 7); ctx.stroke();
  if (unit === state.active && !state.frozen) {
    var pulse = 26 + Math.sin(now / 180) * 3;
    ctx.strokeStyle = "rgba(232,179,75,.9)"; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(px, py + 24, pulse, pulse * 0.34, 0, 0, 7); ctx.stroke();
  }
  drawFigure(ctx, unit.cls, px, py + bob - 4, r, unit.stats.color, unit.side);
  if (unit.burning) {
    ctx.font = "17px Georgia"; ctx.textAlign = "center";
    ctx.fillText("🔥", px + 17, py - 22 + bob);
  }
  if (unit.stunned) {
    ctx.font = "16px Georgia"; ctx.textAlign = "center";
    ctx.fillText("💫", px - 17, py - 24 + bob);
  }
  if (unit.ultCharge >= 100 && unit.side === "hero") {
    ctx.fillStyle = "#ffd75e"; ctx.font = "bold 13px Georgia"; ctx.textAlign = "center";
    ctx.fillText("★ ULT READY", px, py - 56 + bob);
  }
  // name + hp bar
  ctx.font = "bold 11.5px Georgia"; ctx.textAlign = "center";
  ctx.fillStyle = "rgba(10,6,3,.72)";
  var label = unit.name.split(" ")[0];
  var w = Math.max(38, ctx.measureText(label).width + 10);
  ctx.fillRect(px - w / 2, py - 47 + bob, w, 14);
  ctx.fillStyle = unit.side === "hero" ? "#cfeaff" : "#ffd2cb";
  ctx.fillText(label, px, py - 36 + bob);
  var bw = 42, frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = "rgba(10,6,3,.8)"; ctx.fillRect(px - bw / 2 - 1, py + 27, bw + 2, 7);
  ctx.fillStyle = frac > 0.35 ? "#7ee081" : "#ff7a5c";
  ctx.fillRect(px - bw / 2, py + 28, bw * frac, 5);
  ctx.fillStyle = "#fff"; ctx.font = "bold 9.5px Georgia";
  ctx.fillText(unit.hp + "/" + unit.maxHp, px, py + 33);
}

function drawOverlays(ctx, state) {
  if (state.moveTiles) {
    Object.keys(state.moveTiles).forEach(function (k) {
      var p = k.split(","), x = +p[0] * TILE, y = +p[1] * TILE;
      ctx.fillStyle = "rgba(87,199,255,.30)"; ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = "rgba(160,225,255,.85)"; ctx.lineWidth = 1.6;
      ctx.strokeRect(x + 2.5, y + 2.5, TILE - 5, TILE - 5);
    });
  }
  if (state.attackTiles) {
    state.attackTiles.forEach(function (t) {
      ctx.fillStyle = "rgba(255,70,55,.30)";
      ctx.fillRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = "rgba(255,140,120,.9)"; ctx.lineWidth = 1.6;
      ctx.strokeRect(t.x * TILE + 2.5, t.y * TILE + 2.5, TILE - 5, TILE - 5);
    });
  }
  if (state.pathPreview && state.pathPreview.length > 1) {
    ctx.strokeStyle = "#ffe9a8"; ctx.lineWidth = 3.4; ctx.lineCap = "round";
    ctx.setLineDash([2, 7]); ctx.beginPath();
    state.pathPreview.forEach(function (p, i) {
      var cx = p.x * TILE + 32, cy = p.y * TILE + 32;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke(); ctx.setLineDash([]);
  }
  if (state.hover) {
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.6;
    ctx.strokeRect(state.hover.x * TILE + 1.5, state.hover.y * TILE + 1.5, TILE - 3, TILE - 3);
  }
  if (state.cursor) {
    ctx.strokeStyle = "#e8b34b"; ctx.lineWidth = 2.6;
    var cx = state.cursor.x * TILE, cy = state.cursor.y * TILE;
    [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function (c) {
      ctx.beginPath();
      ctx.moveTo(cx + c[0] * TILE + (c[0] ? -14 : 14), cy + c[1] * TILE + (c[1] ? -2 : 2));
      ctx.lineTo(cx + c[0] * TILE + (c[0] ? -2 : 2), cy + c[1] * TILE + (c[1] ? -2 : 2));
      ctx.lineTo(cx + c[0] * TILE + (c[0] ? -2 : 2), cy + c[1] * TILE + (c[1] ? -14 : 14));
      ctx.stroke();
    });
  }
}

function drawBoard(ctx, state, now) {
  drawTerrain(ctx, state);
  drawOverlays(ctx, state);
  livingUnits(state).slice()
    .sort(function (a, b) { return a.y - b.y; })
    .forEach(function (u) { drawUnit(ctx, state, u, now); });
  // floating combat text
  var t = performance.now();
  Floaters = Floaters.filter(function (f) { return t - f.born < 1150; });
  Floaters.forEach(function (f) {
    var age = (t - f.born) / 1150;
    ctx.globalAlpha = 1 - age * age;
    ctx.font = "bold 21px Georgia"; ctx.textAlign = "center";
    ctx.fillStyle = "#140d07";
    ctx.fillText(f.text, f.x * TILE + 33, f.y * TILE + 6 - age * 34);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x * TILE + 32, f.y * TILE + 5 - age * 34);
    ctx.globalAlpha = 1;
  });
  if (state.mission && state.mission.id === "pyre") { // ashfall vignette
    ctx.fillStyle = "rgba(30,16,8,.16)"; ctx.fillRect(0, 0, COLS * TILE, ROWS * TILE);
  }
}

function drawPortrait(canvas, unit) {
  var ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 56, 56);
  var grad = ctx.createLinearGradient(0, 0, 0, 56);
  grad.addColorStop(0, "#3a2a16"); grad.addColorStop(1, "#191008");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 56, 56);
  if (unit) drawFigure(ctx, unit.cls, 28, 34, 21, unit.stats.color, unit.side);
}

function drawMinimap(canvas, state) {
  var ctx = canvas.getContext("2d"), s = 16;
  for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) {
    var ch = state.map[y][x];
    ctx.fillStyle = ch === "~" ? "#3d6f9e" : ch === "f" ? "#3f6030" : ch === "#" ? "#4c4438"
      : ch === "S" ? "#c49a3a" : ch === "F" ? "#8a7a58" : "#5d7a3d";
    ctx.fillRect(x * s, y * s, s, s);
  }
  livingUnits(state).forEach(function (u) {
    ctx.fillStyle = u.side === "hero" ? "#57c7ff" : "#ff5a4e";
    ctx.beginPath(); ctx.arc(u.x * s + 8, u.y * s + 8, u.boss ? 6 : 4.4, 0, 7); ctx.fill();
    ctx.strokeStyle = "#140d07"; ctx.lineWidth = 1.4; ctx.stroke();
  });
  if (state.active) {
    ctx.strokeStyle = "#ffd75e"; ctx.lineWidth = 2;
    ctx.strokeRect(state.active.x * s + 1, state.active.y * s + 1, s - 2, s - 2);
  }
}
