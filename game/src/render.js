// Emberbanner rendering: the whole 1280x720 frame is drawn on one canvas —
// textured terrain, procedural class sprites, range overlays that keep the board
// readable, the turn-order bar, unit panel, combat log and every screen.

import { COLS, ROWS, TERRAIN } from './data.js';
import { key, terrainChar, tileHash } from './board.js';

export const TILE = 60;
export const OX = 24;
export const OY = 118;
export const PANEL_X = 764;
export const tileCenter = (x, y) => ({ px: OX + x * TILE + TILE / 2, py: OY + y * TILE + TILE / 2 });

const INK = '#f5ead2';
const DIM = '#c9b896';
const PANEL = '#241a12';
const PANEL2 = '#31231a';
const GOLD = '#e8b34b';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(ctx, s, x, y, size, color, align, weight) {
  ctx.font = (weight || 600) + ' ' + size + 'px Georgia, "Times New Roman", serif';
  ctx.fillStyle = color || INK;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
function bar(ctx, x, y, w, h, frac, fg, bg) {
  ctx.fillStyle = bg || '#171008'; rr(ctx, x, y, w, h, h / 2); ctx.fill();
  if (frac > 0) { ctx.fillStyle = fg; rr(ctx, x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2); ctx.fill(); }
  ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1; rr(ctx, x, y, w, h, h / 2); ctx.stroke();
}

// ---------- terrain ----------
function drawTerrainTile(ctx, st, x, y) {
  const px = OX + x * TILE, py = OY + y * TILE;
  const ch = terrainChar(st.mission, x, y);
  const h1 = tileHash(x, y, st.missionIndex + 1);
  const checker = (x + y) % 2 === 0;
  let base = checker ? '#5d7a3c' : '#557136';
  if (ch === 'F') base = checker ? '#3f6030' : '#3a592c';
  if (ch === '~') base = '#2e6b8f';
  if (ch === '=') base = '#8f9a8a';
  if (ch === '^') base = checker ? '#8a7a45' : '#82703f';
  if (ch === 'R') base = checker ? '#6d6a58' : '#65624f';
  if (ch === 'S') base = checker ? '#5d7a3c' : '#557136';
  const grad = ctx.createLinearGradient(px, py, px, py + TILE);
  grad.addColorStop(0, base); grad.addColorStop(1, shade(base, -18));
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, TILE, TILE);

  if (ch === '.' || ch === 'S') {
    ctx.strokeStyle = 'rgba(220,240,170,.35)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      const gx = px + 8 + tileHash(x, y, i + 3) * 44, gy = py + 12 + tileHash(x, y, i + 9) * 40;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 6); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 7); ctx.stroke();
    }
    if (h1 > 0.82) { ctx.fillStyle = '#e8d98a'; ctx.beginPath(); ctx.arc(px + 14 + h1 * 30, py + 16 + h1 * 26, 2.4, 0, 7); ctx.fill(); }
  }
  if (ch === 'F') {
    const trees = [[18, 40, 15], [40, 34, 18], [29, 50, 12]];
    for (const [tx, ty, s] of trees) {
      ctx.fillStyle = '#4a3220'; ctx.fillRect(px + tx - 2, py + ty - 4, 4, 8);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = ['#2c4f26', '#35602d', '#40703a'][i];
        const w = s - i * 3.4, top = py + ty - 8 - i * 9;
        ctx.beginPath(); ctx.moveTo(px + tx - w / 1.4, top + 12); ctx.lineTo(px + tx, top - 6); ctx.lineTo(px + tx + w / 1.4, top + 12); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,170,80,.85)';
      ctx.beginPath(); ctx.arc(px + tx + 3, py + ty - 18, 1.8, 0, 7); ctx.fill();
    }
  }
  if (ch === '~') {
    ctx.strokeStyle = 'rgba(190,230,255,.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 17, off = Math.sin(st.time / 420 + x * 1.3 + i * 2) * 5;
      ctx.beginPath();
      ctx.moveTo(px + 6 + off, wy);
      ctx.quadraticCurveTo(px + 20 + off, wy - 5, px + 32 + off, wy);
      ctx.quadraticCurveTo(px + 44 + off, wy + 5, px + 54 + off, wy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.beginPath(); ctx.ellipse(px + 16 + h1 * 28, py + 12 + h1 * 34, 9, 3, 0, 0, 7); ctx.fill();
  }
  if (ch === '=') {
    ctx.fillStyle = '#a8b39b'; ctx.fillRect(px, py + 6, TILE, TILE - 12);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#98a58d' : '#b3bfa6';
      ctx.beginPath(); ctx.ellipse(px + 11 + i * 14, py + 18 + (i % 2) * 24, 9, 7, 0.3, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(60,70,55,.5)'; ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(190,230,255,.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + 4, py + 8); ctx.lineTo(px + TILE - 4, py + 8);
    ctx.moveTo(px + 4, py + TILE - 8); ctx.lineTo(px + TILE - 4, py + TILE - 8); ctx.stroke();
  }
  if (ch === '^') {
    ctx.fillStyle = 'rgba(120,98,52,.9)';
    ctx.beginPath(); ctx.ellipse(px + 30, py + 44, 26, 13, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(160,134,72,.95)';
    ctx.beginPath(); ctx.ellipse(px + 30, py + 42, 18, 10, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#e8d9a0'; ctx.lineWidth = 2.4;
    for (const yy of [26, 17]) {
      ctx.beginPath(); ctx.moveTo(px + 20, py + yy + 6); ctx.lineTo(px + 30, py + yy); ctx.lineTo(px + 40, py + yy + 6); ctx.stroke();
    }
  }
  if (ch === 'R') {
    ctx.fillStyle = '#8d8a7c';
    ctx.fillRect(px + 10, py + 16, 9, 30); ctx.fillRect(px + 40, py + 24, 9, 22);
    ctx.fillStyle = '#a5a294'; ctx.fillRect(px + 8, py + 12, 13, 6); ctx.fillRect(px + 38, py + 20, 13, 6);
    ctx.fillStyle = '#7a7769';
    ctx.beginPath(); ctx.ellipse(px + 30, py + 50, 15, 5, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(40,38,30,.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(px + 14, py + 18); ctx.lineTo(px + 16, py + 40); ctx.stroke();
  }
  if (ch === 'S') {
    for (const [sx, sh] of [[18, 34], [38, 26]]) {
      ctx.fillStyle = '#7d7f78';
      ctx.beginPath();
      ctx.moveTo(px + sx - 6, py + 52); ctx.lineTo(px + sx - 4, py + 52 - sh);
      ctx.lineTo(px + sx + 4, py + 50 - sh); ctx.lineTo(px + sx + 6, py + 52); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,190,90,.8)';
      ctx.beginPath(); ctx.arc(px + sx, py + 40 - sh / 2, 2, 0, 7); ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(20,26,14,.42)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

// ---------- unit sprites (procedural, one silhouette per class) ----------
export function drawUnitSprite(ctx, u, cx, cy, scale, time) {
  const s = scale || 1;
  const bob = Math.sin(time / 380 + u.x * 1.7 + u.y) * 1.6 * s;
  const big = u.kind === 'brute' || u.kind === 'warlord' ? 1.22 : 1;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(s * big, s * big);
  // shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.ellipse(0, 20 - bob, 17, 5.5, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.side === 'hero' ? 'rgba(120,200,255,.95)' : 'rgba(255,90,70,.95)';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.ellipse(0, 20 - bob, 18, 6, 0, 0, 7); ctx.stroke();
  const flip = u.side === 'enemy' ? -1 : 1;
  ctx.scale(flip, 1);
  // cloak / body
  ctx.fillStyle = u.dark;
  ctx.beginPath();
  ctx.moveTo(-11, 20); ctx.quadraticCurveTo(-14, -2, -7, -10);
  ctx.lineTo(8, -10); ctx.quadraticCurveTo(14, 2, 11, 20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = u.color;
  ctx.beginPath();
  ctx.moveTo(-8, 20); ctx.quadraticCurveTo(-10, 0, -5, -9);
  ctx.lineTo(6, -9); ctx.quadraticCurveTo(10, 2, 8, 20); ctx.closePath(); ctx.fill();
  // belt + chest emblem
  ctx.fillStyle = 'rgba(30,20,10,.85)'; ctx.fillRect(-7, 6, 15, 3.4);
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath(); ctx.arc(1, -2, 2.6, 0, 7); ctx.fill();
  // head
  ctx.fillStyle = u.kind === 'hexer' ? '#c9b8a8' : '#eec39a';
  ctx.beginPath(); ctx.arc(1, -16, 7.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#2a1c12';
  ctx.beginPath(); ctx.arc(4.4, -16.5, 1.15, 0, 7); ctx.fill();
  // class gear
  ctx.lineCap = 'round';
  if (u.kind === 'knight') {
    ctx.fillStyle = '#c9ccd4'; ctx.beginPath(); ctx.arc(1, -18, 8, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#d94f3d'; ctx.fillRect(-2, -31, 5, 9);
    ctx.strokeStyle = '#6b4a26'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-12, 18); ctx.lineTo(-12, -30); ctx.stroke();
    ctx.fillStyle = '#d94f3d';
    ctx.beginPath(); ctx.moveTo(-12, -30); ctx.lineTo(4, -25); ctx.lineTo(-12, -19); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe9b0'; ctx.beginPath(); ctx.arc(-6, -24.5, 2.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#aab2c0'; rr(ctx, 9, -8, 11, 17, 3); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; rr(ctx, 9, -8, 11, 17, 3); ctx.stroke();
  } else if (u.kind === 'archer' || u.kind === 'bowman') {
    ctx.fillStyle = u.dark;
    ctx.beginPath(); ctx.arc(0, -17, 9, Math.PI * 0.85, Math.PI * 2.05); ctx.lineTo(6, -9); ctx.lineTo(-7, -9); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6b4a26'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(13, -2, 13, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(245,234,210,.9)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(17, -14); ctx.lineTo(17, 10); ctx.stroke();
    ctx.strokeStyle = '#d8c9a0'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(4, -2); ctx.lineTo(19, -2); ctx.stroke();
  } else if (u.kind === 'warden') {
    ctx.fillStyle = '#2c5a73'; ctx.beginPath(); ctx.arc(1, -18, 8.2, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(12, 20); ctx.lineTo(17, -26); ctx.stroke();
    ctx.fillStyle = '#dfe6ee';
    ctx.beginPath(); ctx.moveTo(17, -34); ctx.lineTo(20.5, -24); ctx.lineTo(14, -24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5aa7c7'; ctx.fillRect(11, -14, 9, 5);
  } else if (u.kind === 'cleric') {
    ctx.fillStyle = '#f2e3b3'; ctx.beginPath(); ctx.arc(1, -19, 8, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#8a6a34'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(12, 16); ctx.lineTo(12, -18); ctx.stroke();
    const glow = ctx.createRadialGradient(12, -22, 1, 12, -22, 15);
    glow.addColorStop(0, 'rgba(255,220,130,.95)'); glow.addColorStop(1, 'rgba(255,180,60,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(12, -22, 15, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffdf8a'; rr(ctx, 8, -27, 8, 10, 2); ctx.fill();
    ctx.strokeStyle = '#8a6a34'; ctx.lineWidth = 1.6; rr(ctx, 8, -27, 8, 10, 2); ctx.stroke();
  } else if (u.kind === 'mage' || u.kind === 'hexer') {
    ctx.fillStyle = u.dark;
    ctx.beginPath(); ctx.moveTo(-9, -20); ctx.lineTo(3, -38); ctx.lineTo(11, -20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = u.color; ctx.beginPath(); ctx.ellipse(1, -20, 11, 3.4, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5a4028'; ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.moveTo(13, 18); ctx.lineTo(15, -20); ctx.stroke();
    const orb = ctx.createRadialGradient(15, -24, 1, 15, -24, 11);
    orb.addColorStop(0, '#ffd9a0'); orb.addColorStop(0.5, 'rgba(255,140,60,.85)'); orb.addColorStop(1, 'rgba(255,110,40,0)');
    ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(15, -24, 11, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff2cf'; ctx.beginPath(); ctx.arc(15, -24, 3.4, 0, 7); ctx.fill();
  } else if (u.kind === 'raider' || u.kind === 'brute' || u.kind === 'warlord') {
    ctx.fillStyle = '#4a4a52'; ctx.beginPath(); ctx.arc(1, -18, 8.4, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#d8d2c4'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-6, -22); ctx.quadraticCurveTo(-15, -28, -16, -18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, -22); ctx.quadraticCurveTo(16, -28, 16, -18); ctx.stroke();
    if (u.kind === 'warlord') {
      ctx.fillStyle = GOLD;
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * 6 - 2.6, -25); ctx.lineTo(i * 6, -33); ctx.lineTo(i * 6 + 2.6, -25); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = 'rgba(160,30,20,.9)';
      ctx.beginPath(); ctx.moveTo(-10, -8); ctx.lineTo(-19, 20); ctx.lineTo(-6, 20); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#6b4a26'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(11, 14); ctx.lineTo(16, -14); ctx.stroke();
    ctx.fillStyle = '#c9ccd4';
    ctx.beginPath(); ctx.moveTo(16, -16); ctx.quadraticCurveTo(27, -12, 25, -1); ctx.quadraticCurveTo(20, -5, 15, -4); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  if (u.flash > 0) {
    ctx.fillStyle = 'rgba(255,255,255,' + Math.min(0.75, u.flash) + ')';
    ctx.beginPath(); ctx.arc(cx, cy - 6 * s, 24 * s, 0, 7); ctx.fill();
  }
}

function drawUnitOnBoard(ctx, st, u) {
  if (u.dead) return;
  const cx = OX + u.px, cy = OY + u.py;
  const acted = u.side === 'hero' && u.acted && st.phase === 'player';
  ctx.save();
  if (acted) ctx.globalAlpha = 0.55;
  drawUnitSprite(ctx, u, cx, cy, 1, st.time);
  ctx.restore();
  // hp + shield bars
  const bw = 46, bx = cx - bw / 2, by = cy + 25;
  bar(ctx, bx, by, bw, 6, u.hp / u.maxHp, u.hp / u.maxHp > 0.35 ? '#7fd45f' : '#e04a3a');
  if (u.shield > 0) bar(ctx, bx, by - 7, bw, 4.5, Math.min(1, u.shield / 12), '#7fc4e8');
  text(ctx, String(u.hp), cx, by + 3.2, 9.5, '#fff', 'center', 800);
  if (u.boss) text(ctx, 'BOSS', cx, cy - 46, 11, '#ff7a5c', 'center', 800);
  if (u.buff > 0) text(ctx, 'ATK+', cx + 22, cy - 30, 10, GOLD, 'center', 800);
  if (acted) text(ctx, '✓', cx + 21, cy - 32, 15, '#bfe8a8', 'center', 800);
  if (st.selected === u) {
    const pulse = 3 + Math.sin(st.time / 160) * 1.6;
    ctx.strokeStyle = '#ffe9a0'; ctx.lineWidth = 3;
    rr(ctx, OX + u.x * TILE + 2, OY + u.y * TILE + 2, TILE - 4, TILE - 4, 8); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,233,160,.45)'; ctx.lineWidth = pulse;
    ctx.beginPath(); ctx.ellipse(cx, cy + 20, 23, 8, 0, 0, 7); ctx.stroke();
  }
}

// ---------- overlays on the board ----------
function drawOverlays(ctx, st) {
  const hl = (x, y, fill, stroke) => {
    ctx.fillStyle = fill; rr(ctx, OX + x * TILE + 3, OY + y * TILE + 3, TILE - 6, TILE - 6, 8); ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; rr(ctx, OX + x * TILE + 3, OY + y * TILE + 3, TILE - 6, TILE - 6, 8); ctx.stroke(); }
  };
  if (st.phase === 'player' && st.selected && !st.selected.acted) {
    for (const node of st.reach.values()) {
      hl(node.x, node.y, 'rgba(70,150,255,.34)', 'rgba(140,200,255,.75)');
      ctx.fillStyle = 'rgba(220,240,255,.9)';
      ctx.beginPath(); ctx.arc(OX + node.x * TILE + 30, OY + node.y * TILE + 30, 3.4, 0, 7); ctx.fill();
    }
    for (const k of st.targets) {
      const [x, y] = k.split(',').map(Number);
      const foe = st.units.find((u) => !u.dead && u.x === x && u.y === y);
      hl(x, y, foe && foe.side === 'enemy' ? 'rgba(255,60,45,.42)' : 'rgba(255,120,60,.30)', 'rgba(255,110,90,.95)');
      if (foe && foe.side === 'enemy') text(ctx, '⚔', OX + x * TILE + 48, OY + y * TILE + 13, 15, '#ffd9c9', 'center', 800);
    }
    for (const k of st.abilityTiles) {
      const [x, y] = k.split(',').map(Number);
      hl(x, y, 'rgba(190,110,255,.36)', 'rgba(215,170,255,.95)');
    }
    if (st.hover && st.reach.has(key(st.hover.x, st.hover.y)) && st.pathPreview) {
      ctx.fillStyle = '#ffe9a0';
      for (const p of st.pathPreview) {
        ctx.beginPath(); ctx.arc(OX + p.x * TILE + 30, OY + p.y * TILE + 30, 5, 0, 7); ctx.fill();
      }
    }
    if (st.blastPreview) {
      for (const p of st.blastPreview) hl(p.x, p.y, 'rgba(255,150,50,.5)', '#ffb35c');
    }
  }
  if (st.hover && st.screen === 'battle') {
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.4;
    rr(ctx, OX + st.hover.x * TILE + 1.5, OY + st.hover.y * TILE + 1.5, TILE - 3, TILE - 3, 7); ctx.stroke();
  }
  if (st.cursor && st.screen === 'battle') {
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    rr(ctx, OX + st.cursor.x * TILE + 5, OY + st.cursor.y * TILE + 5, TILE - 10, TILE - 10, 6); ctx.stroke();
    ctx.setLineDash([]);
  }
}

// ---------- top bar: mission, round, turn order ----------
function drawTopBar(ctx, st) {
  ctx.fillStyle = 'rgba(24,16,10,.94)'; ctx.fillRect(0, 0, 1280, 106);
  ctx.fillStyle = GOLD; ctx.fillRect(0, 104, 1280, 2);
  text(ctx, 'EMBERBANNER', 24, 26, 25, GOLD, 'left', 800);
  text(ctx, st.mission.name, 24, 54, 16.5, INK, 'left', 700);
  text(ctx, st.mission.objective, 24, 78, 14.5, DIM, 'left', 600);
  const phaseLabel = st.phase === 'player' ? 'YOUR TURN' : 'ENEMY TURN';
  ctx.fillStyle = st.phase === 'player' ? '#2c5a34' : '#6e2b20';
  rr(ctx, 24, 86, 118, 0.1, 4); // (kept flat; pill below)
  rr(ctx, 470, 12, 150, 30, 8); ctx.fill();
  text(ctx, phaseLabel, 545, 27.5, 16, '#fff', 'center', 800);
  const roundLabel = st.mission.kind === 'hold'
    ? 'Round ' + st.round + ' / ' + st.mission.rounds + ' — hold!'
    : 'Round ' + st.round;
  text(ctx, roundLabel, 545, 58, 16, INK, 'center', 700);
  text(ctx, 'Foes left: ' + st.units.filter((u) => u.side === 'enemy' && !u.dead).length, 545, 80, 14, DIM, 'center', 600);
  // turn order chips, initiative order, acted units dimmed
  text(ctx, 'TURN ORDER', 648, 20, 12, DIM, 'left', 800);
  const order = [...st.units].filter((u) => !u.dead).sort((a, b) => b.speed - a.speed || a.id - b.id);
  order.forEach((u, i) => {
    const cx = 648 + i * 52;
    if (cx > 1220) return;
    const done = u.side === 'hero' ? u.acted : st.phase === 'player';
    ctx.save();
    if (done) ctx.globalAlpha = 0.42;
    ctx.fillStyle = u.side === 'hero' ? '#1d3448' : '#481f18';
    rr(ctx, cx, 32, 46, 56, 8); ctx.fill();
    ctx.strokeStyle = st.selected === u ? '#ffe9a0' : u.color; ctx.lineWidth = st.selected === u ? 3 : 1.6;
    rr(ctx, cx, 32, 46, 56, 8); ctx.stroke();
    drawUnitSprite(ctx, u, cx + 23, 58, 0.52, st.time);
    bar(ctx, cx + 5, 80, 36, 4.5, u.hp / u.maxHp, '#7fd45f');
    ctx.restore();
    text(ctx, u.glyph, cx + 23, 95, 10.5, DIM, 'center', 800);
  });
  text(ctx, (st.muted ? 'M unmute' : 'M mute') + ' · Esc pause', 1256, 20, 12.5, DIM, 'right', 600);
}

// ---------- right panel ----------
function button(ctx, st, id, x, y, w, h, label, sub, opts) {
  const o = opts || {};
  st.ui[id] = { x, y, w, h };
  const hover = st.mouse && st.mouse.x >= x && st.mouse.x <= x + w && st.mouse.y >= y && st.mouse.y <= y + h;
  ctx.fillStyle = o.disabled ? '#2a2019' : o.primary ? (hover ? '#c98a2e' : '#a87424') : hover ? '#43301f' : PANEL2;
  rr(ctx, x, y, w, h, 9); ctx.fill();
  ctx.strokeStyle = o.disabled ? '#4a3a28' : o.primary ? GOLD : '#6b5136';
  ctx.lineWidth = o.active ? 3 : 1.6;
  if (o.active) ctx.strokeStyle = '#d7aaff';
  rr(ctx, x, y, w, h, 9); ctx.stroke();
  text(ctx, label, x + (sub ? 14 : w / 2), y + (sub ? h / 2 - 9 : h / 2), o.size || 16.5,
    o.disabled ? '#8a7a5f' : o.primary ? '#fff6dd' : INK, sub ? 'left' : 'center', 800);
  if (sub) text(ctx, sub, x + 14, y + h / 2 + 12, 12.5, o.disabled ? '#6f6049' : DIM, 'left', 600);
}

function drawPanel(ctx, st) {
  const x = PANEL_X, w = 1280 - PANEL_X - 24;
  ctx.fillStyle = 'rgba(30,21,14,.96)';
  rr(ctx, x, OY, w, ROWS * TILE, 12); ctx.fill();
  ctx.strokeStyle = '#6b5136'; ctx.lineWidth = 1.6; rr(ctx, x, OY, w, ROWS * TILE, 12); ctx.stroke();
  const u = st.selected || st.hoverUnit;
  let y = OY + 14;
  if (!u) {
    text(ctx, 'Select a hero', x + 20, y + 16, 21, INK, 'left', 800);
    const lines = [
      'Click a blue-ringed hero, then a blue tile',
      'to move. Red tiles are attack targets —',
      'hover a foe to preview damage & hit %.',
      '',
      'Forest & ruins give cover. High ground',
      'adds damage. The ford is the only crossing.',
      '',
      'Keys: WASD/arrows cursor · Enter select',
      '1 / 2 abilities · E end turn · Esc pause',
    ];
    lines.forEach((l, i) => text(ctx, l, x + 20, y + 52 + i * 22, 15, DIM, 'left', 600));
  } else {
    // portrait medallion
    ctx.fillStyle = u.side === 'hero' ? '#1d3448' : '#481f18';
    ctx.beginPath(); ctx.arc(x + 52, y + 46, 42, 0, 7); ctx.fill();
    ctx.strokeStyle = u.color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x + 52, y + 46, 42, 0, 7); ctx.stroke();
    drawUnitSprite(ctx, u, x + 52, y + 60, 1.08, st.time);
    text(ctx, u.name, x + 108, y + 22, 23, INK, 'left', 800);
    text(ctx, u.cls + (u.boss ? '  ·  BOSS' : ''), x + 108, y + 47, 15.5, u.color, 'left', 800);
    text(ctx, u.side === 'hero' ? (u.acted ? 'Has acted this round' : 'Ready to act') : (u.intent || ''), x + 108, y + 69, 13.5, DIM, 'left', 600);
    y += 100;
    text(ctx, 'HP', x + 20, y + 8, 13, DIM, 'left', 800);
    bar(ctx, x + 52, y, w - 130, 15, u.hp / u.maxHp, u.hp / u.maxHp > 0.35 ? '#7fd45f' : '#e04a3a');
    text(ctx, u.hp + ' / ' + u.maxHp + (u.shield ? '  +' + u.shield + ' shield' : ''), x + w - 16, y + 8, 14, INK, 'right', 700);
    y += 24;
    if (u.side === 'hero') {
      text(ctx, 'MP', x + 20, y + 8, 13, DIM, 'left', 800);
      bar(ctx, x + 52, y, w - 130, 15, u.mp / u.maxMp, '#5aa7e8');
      text(ctx, u.mp + ' / ' + u.maxMp, x + w - 16, y + 8, 14, INK, 'right', 700);
      y += 24;
    }
    const stats = [['MOVE', u.move], ['RANGE', u.range], ['DMG', u.dmg + (u.buff ? '+' + u.buff : '')], ['SPEED', u.speed]];
    stats.forEach(([label, v], i) => {
      const sx = x + 20 + i * ((w - 40) / 4);
      ctx.fillStyle = PANEL2; rr(ctx, sx, y, (w - 52) / 4, 44, 8); ctx.fill();
      text(ctx, label, sx + (w - 52) / 8, y + 13, 11, DIM, 'center', 800);
      text(ctx, String(v), sx + (w - 52) / 8, y + 31, 19, INK, 'center', 800);
    });
    y += 56;
    if (u.blurb) { text(ctx, u.blurb, x + 20, y + 6, 13.5, DIM, 'left', 600); y += 22; }
    if (u.side === 'hero' && st.phase === 'player') {
      const canAct = !u.acted && st.selected === u;
      u.abilities.forEach((ab, i) => {
        const cd = u.cds[ab.id] || 0;
        const disabled = !canAct || cd > 0 || u.mp < ab.cost;
        const sub = ab.desc + '  ·  ' + ab.cost + ' MP' + (cd > 0 ? '  ·  ready in ' + cd : '');
        button(ctx, st, 'ability' + i, x + 20, y, w - 40, 52,
          '[' + ab.key + '] ' + ab.name, sub, { disabled, active: st.abilityMode === ab });
        y += 60;
      });
      button(ctx, st, 'wait', x + 20, y, (w - 52) / 2, 40, 'Wait', null, { disabled: !canAct, size: 15 });
      button(ctx, st, 'undo', x + 32 + (w - 52) / 2, y, (w - 52) / 2, 40, 'Cancel move', null,
        { disabled: !(canAct && st.canUndo), size: 15 });
      y += 50;
    }
  }
  // Forecast / terrain readout and the combat log share one fixed zone at the
  // panel foot, so they can never overlap the ability buttons above.
  const logTop = OY + ROWS * TILE - 148;
  if (st.forecast) {
    const f = st.forecast;
    ctx.fillStyle = '#3a1f16'; rr(ctx, x + 14, logTop, w - 28, 84, 9); ctx.fill();
    ctx.strokeStyle = '#c65b4a'; ctx.lineWidth = 1.8; rr(ctx, x + 14, logTop, w - 28, 84, 9); ctx.stroke();
    text(ctx, '⚔ DAMAGE FORECAST', x + 26, logTop + 16, 11.5, '#ff9a7a', 'left', 800);
    text(ctx, f.title, x + 26, logTop + 40, 16.5, '#ffd9c9', 'left', 800);
    text(ctx, f.detail, x + 26, logTop + 64, 13.5, DIM, 'left', 600);
  } else {
    ctx.fillStyle = 'rgba(16,11,7,.85)'; rr(ctx, x + 14, logTop, w - 28, 84, 9); ctx.fill();
    let head = 'BATTLE LOG';
    if (st.hover) {
      const t = TERRAIN[terrainChar(st.mission, st.hover.x, st.hover.y)];
      const bits = [t.name];
      if (isFinite(t.cost)) bits.push('move cost ' + t.cost); else bits.push('impassable');
      if (t.cover) bits.push('cover −' + t.cover + '% to be hit');
      if (t.high) bits.push('+2 dmg, +10% hit from here');
      head = '⌖ ' + bits.join(' · ');
    }
    text(ctx, head, x + 26, logTop + 14, 11.5, DIM, 'left', 800);
    st.log.slice(-3).forEach((l, i) => {
      text(ctx, l, x + 26, logTop + 34 + i * 18, 13, i === 2 ? INK : DIM, 'left', 600);
    });
  }
  const heroesReady = st.units.filter((u2) => u2.side === 'hero' && !u2.dead && !u2.acted).length;
  button(ctx, st, 'endTurn', x + 20, OY + ROWS * TILE - 54, w - 40, 42,
    st.phase === 'player' ? 'END TURN  [E]' + (heroesReady ? '  ·  ' + heroesReady + ' hero' + (heroesReady > 1 ? 'es' : '') + ' ready' : '') : 'Enemy is moving…',
    null, { primary: st.phase === 'player', disabled: st.phase !== 'player', size: 17 });
}

// ---------- floaters, particles, projectiles ----------
function drawEffects(ctx, st) {
  for (const p of st.projectiles) {
    ctx.strokeStyle = p.color; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05); ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.fillStyle = '#fff2cf'; ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, 7); ctx.fill();
  }
  for (const p of st.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of st.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life / 500));
    text(ctx, f.text, f.x, f.y, f.size || 21, f.color, 'center', 800);
  }
  ctx.globalAlpha = 1;
}

// ---------- screens ----------
function drawBackdrop(ctx, st) {
  const grad = ctx.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, '#2b1d33'); grad.addColorStop(0.45, '#6e3a2e');
  grad.addColorStop(0.72, '#c97a3d'); grad.addColorStop(1, '#3d2c1c');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = 'rgba(247,200,115,.28)'; ctx.beginPath(); ctx.arc(1120, 128, 74, 0, 7); ctx.fill();
  ctx.fillStyle = '#f7c873'; ctx.beginPath(); ctx.arc(1120, 128, 47, 0, 7); ctx.fill();
  // far hills + pines
  ctx.fillStyle = '#4a3040';
  ctx.beginPath(); ctx.moveTo(0, 430);
  for (let x = 0; x <= 1280; x += 80) ctx.lineTo(x, 400 - Math.sin(x / 170) * 46 - tileHash(x, 3, 1) * 22);
  ctx.lineTo(1280, 720); ctx.lineTo(0, 720); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2e4030';
  ctx.beginPath(); ctx.moveTo(0, 540);
  for (let x = 0; x <= 1280; x += 80) ctx.lineTo(x, 512 - Math.cos(x / 210) * 30);
  ctx.lineTo(1280, 720); ctx.lineTo(0, 720); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 26; i++) {
    const tx = tileHash(i, 7, 2) * 1280, ty = 470 + tileHash(i, 8, 2) * 90, s = 16 + tileHash(i, 9, 2) * 22;
    ctx.fillStyle = '#22361f';
    ctx.beginPath(); ctx.moveTo(tx - s / 2, ty); ctx.lineTo(tx, ty - s * 1.7); ctx.lineTo(tx + s / 2, ty); ctx.closePath(); ctx.fill();
  }
  // the river and its ford, foreground
  ctx.fillStyle = '#2e6b8f';
  ctx.beginPath(); ctx.moveTo(760, 720); ctx.quadraticCurveTo(880, 560, 840, 470);
  ctx.lineTo(950, 470); ctx.quadraticCurveTo(990, 580, 1080, 720); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(190,230,255,.5)'; ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    const wy = 520 + i * 42, off = Math.sin(st.time / 500 + i) * 8;
    ctx.beginPath(); ctx.moveTo(862 + off, wy); ctx.quadraticCurveTo(905 + off, wy - 7, 948 + off, wy); ctx.stroke();
  }
  ctx.fillStyle = '#a8b39b';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath(); ctx.ellipse(852 + i * 24, 596 + (i % 2) * 16, 17, 9, 0.2, 0, 7); ctx.fill();
  }
  // drifting embers
  for (let i = 0; i < 40; i++) {
    const ex = (tileHash(i, 11, 3) * 1280 + st.time / (26 + i)) % 1280;
    const ey = 700 - ((tileHash(i, 12, 3) * 680 + st.time / (14 + i % 9)) % 680);
    ctx.fillStyle = 'rgba(255,' + (150 + (i % 5) * 18) + ',70,.8)';
    ctx.beginPath(); ctx.arc(ex, ey, 1.6 + (i % 3), 0, 7); ctx.fill();
  }
}

function drawTitle(ctx, st) {
  drawBackdrop(ctx, st);
  // the banner itself
  ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(120, 640); ctx.lineTo(120, 96); ctx.stroke();
  ctx.fillStyle = '#b23a2a';
  ctx.beginPath();
  ctx.moveTo(120, 104); ctx.quadraticCurveTo(196, 84, 262, 112);
  ctx.quadraticCurveTo(196, 142, 120, 158); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffe9b0'; ctx.beginPath(); ctx.arc(176, 120, 17, 0, 7); ctx.fill();
  ctx.fillStyle = '#ff9a3d'; ctx.beginPath(); ctx.arc(176, 120, 9.5, 0, 7); ctx.fill();
  text(ctx, 'EMBERBANNER', 680, 128, 80, '#ffe9b0', 'center', 800);
  text(ctx, 'H O L D   T H E   F O R D', 640, 188, 30, '#ffd9a0', 'center', 800);
  text(ctx, 'Five heroes. One river crossing. The cinder host is coming.', 640, 228, 19, INK, 'center', 600);
  // hero line-up
  st.titleHeroes.forEach((u, i) => {
    const cx = 392 + i * 124;
    ctx.fillStyle = 'rgba(20,14,8,.55)';
    ctx.beginPath(); ctx.ellipse(cx, 392, 46, 12, 0, 0, 7); ctx.fill();
    drawUnitSprite(ctx, u, cx, 348, 1.7, st.time + i * 300);
    text(ctx, u.name, cx, 420, 15, INK, 'center', 800);
    text(ctx, u.cls, cx, 441, 12.5, DIM, 'center', 700);
  });
  // how to play card
  ctx.fillStyle = 'rgba(24,16,10,.88)'; rr(ctx, 300, 472, 680, 118, 12); ctx.fill();
  ctx.strokeStyle = '#6b5136'; ctx.lineWidth = 1.6; rr(ctx, 300, 472, 680, 118, 12); ctx.stroke();
  const how = [
    'HOW TO PLAY — click a hero, click a blue tile to move, click a red foe to attack.',
    'Hover any foe for a damage & hit-% forecast. Forest and ruins give cover;',
    'high ground hits harder. Keys: WASD cursor · Enter select · 1/2 abilities · E end turn.',
    'Three missions: rout the raiders, hold the ford 5 rounds, slay Karg the Ashen.',
  ];
  how.forEach((l, i) => text(ctx, l, 640, 498 + i * 24, 15.5, i === 0 ? '#ffe9b0' : INK, 'center', i === 0 ? 800 : 600));
  button(ctx, st, 'start', 490, 612, 300, 56, '⚔  TO BATTLE', null, { primary: true, size: 23 });
  text(ctx, 'Mission:', 1010, 640, 15, DIM, 'right', 700);
  [1, 2, 3].forEach((n, i) => {
    button(ctx, st, 'mission' + n, 1022 + i * 56, 616, 48, 48, String(n), null,
      { primary: st.missionIndex === n - 1, size: 19 });
  });
}

function drawEndScreen(ctx, st, won) {
  drawBackdrop(ctx, st);
  ctx.fillStyle = 'rgba(18,12,8,.95)'; rr(ctx, 340, 108, 600, 504, 16); ctx.fill();
  ctx.strokeStyle = won ? GOLD : '#a03d3d'; ctx.lineWidth = 2.4; rr(ctx, 340, 108, 600, 504, 16); ctx.stroke();
  text(ctx, won ? 'VICTORY' : 'THE BANNER FALLS', 640, 168, 52, won ? '#ffe9b0' : '#ff9a7a', 'center', 800);
  text(ctx, st.mission.name, 640, 212, 19, DIM, 'center', 700);
  if (won) {
    ctx.fillStyle = '#3a2a14'; ctx.beginPath(); ctx.arc(640, 300, 52, 0, 7); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(640, 300, 52, 0, 7); ctx.stroke();
    text(ctx, st.grade, 640, 302, 64, GOLD, 'center', 800);
    text(ctx, 'BATTLE GRADE', 640, 368, 13, DIM, 'center', 800);
  } else {
    text(ctx, 'The ford is lost… this time. Regroup and try again:', 640, 268, 17, INK, 'center', 600);
    text(ctx, 'use forest cover, focus fire, and heal before you trade blows.', 640, 296, 17, INK, 'center', 600);
  }
  const s = st.stats;
  const rows = [
    ['Rounds fought', s.rounds], ['Foes defeated', s.kills],
    ['Damage dealt', s.dealt], ['Damage taken', s.taken],
    ['Heroes standing', st.units.filter((u) => u.side === 'hero' && !u.dead).length + ' / 5'],
  ];
  rows.forEach(([label, v], i) => {
    const ry = 404 + i * 30;
    text(ctx, label, 470, ry, 16, DIM, 'left', 600);
    text(ctx, String(v), 810, ry, 16, INK, 'right', 800);
  });
  if (won && st.missionIndex < 2) {
    button(ctx, st, 'next', 470, 562, 340, 50, 'NEXT MISSION  ▶', null, { primary: true, size: 19 });
  } else if (won) {
    button(ctx, st, 'next', 470, 562, 340, 50, 'CAMPAIGN COMPLETE — TITLE', null, { primary: true, size: 17 });
  } else {
    button(ctx, st, 'retry', 470, 562, 340, 50, 'RETRY MISSION', null, { primary: true, size: 19 });
  }
}

function drawPause(ctx, st) {
  ctx.fillStyle = 'rgba(10,7,5,.72)'; ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = 'rgba(30,21,14,.97)'; rr(ctx, 440, 210, 400, 300, 14); ctx.fill();
  ctx.strokeStyle = '#6b5136'; ctx.lineWidth = 2; rr(ctx, 440, 210, 400, 300, 14); ctx.stroke();
  text(ctx, 'PAUSED', 640, 262, 36, '#ffe9b0', 'center', 800);
  button(ctx, st, 'resume', 520, 300, 240, 48, 'Resume', null, { primary: true, size: 18 });
  button(ctx, st, 'restart', 520, 360, 240, 48, 'Restart mission', null, { size: 17 });
  button(ctx, st, 'toTitle', 520, 420, 240, 48, 'Title screen', null, { size: 17 });
}

// Main entry: draw one frame of whatever screen the state is on.
export function drawFrame(ctx, st) {
  st.ui = {};
  ctx.save();
  if (st.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * st.shake, (Math.random() - 0.5) * st.shake);
  }
  if (st.screen === 'title') { drawTitle(ctx, st); ctx.restore(); return; }
  if (st.screen === 'victory' || st.screen === 'defeat') {
    drawEndScreen(ctx, st, st.screen === 'victory');
    ctx.restore(); return;
  }
  // battle
  const bg = ctx.createLinearGradient(0, 0, 0, 720);
  bg.addColorStop(0, '#241a12'); bg.addColorStop(1, '#171008');
  ctx.fillStyle = bg; ctx.fillRect(-12, -12, 1304, 744);
  drawTopBar(ctx, st);
  ctx.fillStyle = '#100b06';
  rr(ctx, OX - 8, OY - 8, COLS * TILE + 16, ROWS * TILE + 16, 12); ctx.fill();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, st, x, y);
  drawOverlays(ctx, st);
  const sorted = [...st.units].sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnitOnBoard(ctx, st, u);
  drawEffects(ctx, st);
  drawPanel(ctx, st);
  text(ctx, 'Click hero → blue tile moves · red foe attacks · hover = forecast · 1/2 abilities · E end turn · Esc pause · M mute',
    24, 694, 14.5, DIM, 'left', 600);
  if (st.banner && st.time < st.banner.until) {
    ctx.fillStyle = 'rgba(18,12,8,.78)';
    rr(ctx, 240, 300, 560, 74, 12); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; rr(ctx, 240, 300, 560, 74, 12); ctx.stroke();
    text(ctx, st.banner.text, 520, 338, 34, '#ffe9b0', 'center', 800);
  }
  if (st.paused) drawPause(ctx, st);
  ctx.restore();
}
