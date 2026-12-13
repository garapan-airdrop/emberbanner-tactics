// render.js — draws the war table: painted terrain, distinct unit silhouettes, range overlays
// that never hide the board, telegraphed boss attacks, weather and floating battle text.
import { TILE, COLS, ROWS } from './data.js';
import { key } from './board.js';

export const OX = 6, OY = 10;
export const tileCenter = (x, y) => ({ cx: OX + x * TILE + TILE / 2, cy: OY + y * TILE + TILE / 2 });

// Stable per-tile hash so grass tufts and stones never flicker between frames.
function hash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 974634211) >>> 0;
  h = (h ^ (h >> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function drawTerrainTile(ctx, ch, x, y, t) {
  const px = OX + x * TILE, py = OY + y * TILE;
  const checker = (x + y) % 2 === 0;
  const palettes = {
    '.': checker ? '#4a6132' : '#435a2d', 'T': checker ? '#3c5529' : '#365023',
    '^': checker ? '#7a6a45' : '#71613f', 'R': checker ? '#6e6250' : '#655a49',
    'S': checker ? '#44583a' : '#3d5134', 'F': '#4a3226', '*': checker ? '#5d6130' : '#555a2c',
    'G': '#5d6130', '=': '#5d7d8a', '!': checker ? '#55492f' : '#4e422a', 'i': '#a8c8d8',
  };
  ctx.fillStyle = palettes[ch] || palettes['.'];
  ctx.fillRect(px, py, TILE, TILE);
  // Ash dusting over everything: this valley burned recently.
  ctx.fillStyle = `rgba(210,200,180,${0.05 + hash(x, y, 9) * 0.07})`;
  ctx.fillRect(px, py, TILE, TILE);
  // Grass tufts / pebbles
  ctx.strokeStyle = 'rgba(20,40,14,0.5)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    const gx = px + 8 + hash(x, y, i) * (TILE - 16), gy = py + 10 + hash(x, y, i + 5) * (TILE - 18);
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 6); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 7); ctx.stroke();
  }
  if (ch === '~' || ch === '=') {
    const grad = ctx.createLinearGradient(px, py, px, py + TILE);
    grad.addColorStop(0, '#2e6b8a'); grad.addColorStop(1, '#1d4e68');
    ctx.fillStyle = grad; ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(190,230,255,0.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      const wy = py + 16 + i * 28 + Math.sin(t / 500 + x + i * 2) * 3;
      ctx.beginPath();
      for (let wx = 0; wx <= TILE; wx += 8) ctx.lineTo(px + wx, wy + Math.sin(wx / 9 + t / 320) * 2.4);
      ctx.stroke();
    }
    if (ch === '=') { // ford stepping stones
      ctx.fillStyle = '#9a8f7a';
      for (let i = 0; i < 4; i++) {
        const sx = px + 10 + (i % 2) * 30, sy = py + 12 + Math.floor(i / 2) * 30;
        ctx.beginPath(); ctx.ellipse(sx, sy, 13, 9, 0.3, 0, 7); ctx.fill();
        ctx.fillStyle = '#b3a78e'; ctx.beginPath(); ctx.ellipse(sx - 2, sy - 2, 9, 6, 0.3, 0, 7); ctx.fill();
        ctx.fillStyle = '#9a8f7a';
      }
    }
  }
  if (ch === 'T') { // cinderwood pines
    for (const [ox, oy, s] of [[18, 38, 1], [42, 30, 0.8], [30, 48, 0.65]]) {
      ctx.fillStyle = '#3a2a18'; ctx.fillRect(px + ox - 2, py + oy - 6, 4, 9);
      for (let layer = 0; layer < 3; layer++) {
        ctx.fillStyle = ['#274d22', '#2f5c28', '#386b30'][layer];
        const w = (17 - layer * 4) * s, top = py + oy - 12 - layer * 11 * s;
        ctx.beginPath();
        ctx.moveTo(px + ox - w, top + 14 * s); ctx.lineTo(px + ox, top); ctx.lineTo(px + ox + w, top + 14 * s);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,140,60,0.5)';
      ctx.beginPath(); ctx.arc(px + ox + 6 * s, py + oy - 16 * s, 2, 0, 7); ctx.fill();
    }
  }
  if (ch === '^') { // high ground: stepped mesa with a rim light
    ctx.fillStyle = '#8a7a52'; ctx.fillRect(px + 4, py + 8, TILE - 8, TILE - 14);
    ctx.fillStyle = '#97865c'; ctx.fillRect(px + 10, py + 4, TILE - 20, TILE - 16);
    ctx.fillStyle = 'rgba(255,230,170,0.35)'; ctx.fillRect(px + 10, py + 4, TILE - 20, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(px + 4, py + TILE - 8, TILE - 8, 5);
    ctx.fillStyle = '#6e5f3e';
    ctx.beginPath(); ctx.moveTo(px + 14, py + 44); ctx.lineTo(px + 24, py + 26); ctx.lineTo(px + 34, py + 44); ctx.fill();
  }
  if (ch === 'R') { // broken ruins: flagstones and a fallen pillar
    ctx.strokeStyle = 'rgba(30,24,16,0.55)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 6, py + 8, 24, 20); ctx.strokeRect(px + 32, py + 30, 24, 22); ctx.strokeRect(px + 8, py + 36, 20, 18);
    ctx.fillStyle = '#a89a80'; ctx.fillRect(px + 38, py + 10, 10, 26);
    ctx.fillStyle = '#bfb198'; ctx.fillRect(px + 36, py + 6, 14, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(px + 44, py + 10, 4, 26);
  }
  if (ch === '#') { // basalt rock
    ctx.fillStyle = '#4c4c55';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + TILE - 6); ctx.lineTo(px + 14, py + 16); ctx.lineTo(px + 30, py + 6);
    ctx.lineTo(px + 48, py + 18); ctx.lineTo(px + TILE - 6, py + TILE - 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#62626e';
    ctx.beginPath(); ctx.moveTo(px + 14, py + 16); ctx.lineTo(px + 30, py + 6); ctx.lineTo(px + 34, py + 34); ctx.lineTo(px + 20, py + 40); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,160,80,0.35)';
    ctx.beginPath(); ctx.arc(px + 40, py + 24, 3, 0, 7); ctx.fill();
  }
  if (ch === 'S') { // swamp mire pools
    ctx.fillStyle = 'rgba(70,110,90,0.75)';
    ctx.beginPath(); ctx.ellipse(px + 20, py + 24, 15, 9, 0.4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(px + 44, py + 44, 13, 8, -0.3, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5c7a3a'; ctx.lineWidth = 2;
    for (const rx of [14, 48]) { ctx.beginPath(); ctx.moveTo(px + rx, py + 52); ctx.lineTo(px + rx - 3, py + 30); ctx.stroke(); }
    const bubble = (t / 900 + hash(x, y, 3)) % 1;
    ctx.strokeStyle = `rgba(200,255,220,${0.6 - bubble * 0.6})`;
    ctx.beginPath(); ctx.arc(px + 24, py + 26, 2 + bubble * 6, 0, 7); ctx.stroke();
  }
  if (ch === 'F') { // burning ground
    ctx.fillStyle = '#33201a'; ctx.fillRect(px, py, TILE, TILE);
    for (let i = 0; i < 5; i++) {
      const fx = px + 10 + hash(x, y, i + 20) * (TILE - 20);
      const base = py + 34 + hash(x, y, i + 30) * 20;
      const fh = 22 + Math.sin(t / 130 + i * 2 + x) * 7;
      const grad = ctx.createLinearGradient(0, base, 0, base - fh - 12);
      grad.addColorStop(0, 'rgba(255,90,20,0.95)'); grad.addColorStop(0.6, 'rgba(255,160,40,0.8)'); grad.addColorStop(1, 'rgba(255,220,120,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx - 8, base); ctx.quadraticCurveTo(fx - 2, base - fh * 0.6, fx, base - fh - 10);
      ctx.quadraticCurveTo(fx + 3, base - fh * 0.55, fx + 8, base);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,200,90,0.85)';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(px + 12 + hash(x, y, i + 40) * 38, py + 40 + hash(x, y, i + 50) * 14, 2.2, 0, 7); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,120,40,0.16)'; ctx.fillRect(px, py, TILE, TILE);
  }
  if (ch === '!') { // spike trap
    ctx.fillStyle = '#6e6250'; ctx.fillRect(px + 8, py + 8, TILE - 16, TILE - 16);
    ctx.fillStyle = '#c8ccd4';
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const sx = px + 16 + i * 15, sy = py + 16 + j * 15;
      ctx.beginPath(); ctx.moveTo(sx - 4, sy + 6); ctx.lineTo(sx, sy - 7); ctx.lineTo(sx + 4, sy + 6); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,80,60,0.7)'; ctx.lineWidth = 2; ctx.strokeRect(px + 8, py + 8, TILE - 16, TILE - 16);
  }
  if (ch === 'B') { // powder barrel — shoot it
    ctx.fillStyle = '#7a4a22';
    ctx.beginPath(); ctx.ellipse(px + 31, py + 36, 17, 20, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#96602e'; ctx.beginPath(); ctx.ellipse(px + 31, py + 18, 15, 6, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#3a2410'; ctx.lineWidth = 3;
    for (const by of [26, 38, 50]) { ctx.beginPath(); ctx.moveTo(px + 15, py + by); ctx.quadraticCurveTo(px + 31, py + by + 5, px + 47, py + by); ctx.stroke(); }
    ctx.fillStyle = '#ffd75e'; ctx.font = 'bold 15px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('✸', px + 31, py + 42);
  }
  if (ch === '*') { // banner point
    const pulse = 0.5 + Math.sin(t / 380) * 0.5;
    ctx.strokeStyle = `rgba(255,215,94,${0.55 + pulse * 0.4})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(px + 31, py + 31, 22 + pulse * 3, 0, 7); ctx.stroke();
    ctx.fillStyle = '#5a4632'; ctx.fillRect(px + 29, py + 8, 4, 42);
    ctx.fillStyle = '#c93a22';
    ctx.beginPath(); ctx.moveTo(px + 33, py + 9);
    ctx.quadraticCurveTo(px + 48, py + 12 + Math.sin(t / 240) * 3, px + 52, py + 18);
    ctx.lineTo(px + 33, py + 24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd75e'; ctx.font = 'bold 11px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('◆', px + 40, py + 19);
  }
  if (ch === 'G') { // escape gate
    ctx.fillStyle = '#8a7a5c'; ctx.fillRect(px + 6, py + 6, 9, TILE - 12); ctx.fillRect(px + TILE - 15, py + 6, 9, TILE - 12);
    ctx.fillRect(px + 4, py + 2, TILE - 8, 9);
    const glow = ctx.createRadialGradient(px + 31, py + 34, 4, px + 31, py + 34, 30);
    glow.addColorStop(0, 'rgba(160,255,190,0.75)'); glow.addColorStop(1, 'rgba(160,255,190,0)');
    ctx.fillStyle = glow; ctx.fillRect(px + 12, py + 10, TILE - 24, TILE - 16);
    ctx.fillStyle = '#dfffe8'; ctx.font = 'bold 16px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('➜', px + 31, py + 40);
  }
  if (ch === 'i') {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(px + 10, py + 20); ctx.lineTo(px + 30, py + 34); ctx.lineTo(px + 24, py + 50);
    ctx.moveTo(px + 30, py + 34); ctx.lineTo(px + 50, py + 28); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(10,16,6,0.35)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// Distinct silhouettes per class/kind so the board reads at a glance when shrunk.
function drawUnitBody(ctx, u, cx, cy, t, facing) {
  const bob = Math.sin(t / 420 + (u.id?.length || 1) * 1.7 + u.x) * 1.6;
  const y = cy + bob;
  const c = u.color;
  ctx.save();
  ctx.translate(cx, y);
  const bossScale = u.boss ? 1.3 : 1;
  ctx.scale(facing * bossScale, bossScale);
  const robe = (col) => {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(-13, 20); ctx.quadraticCurveTo(-10, -6, 0, -12);
    ctx.quadraticCurveTo(10, -6, 13, 20); ctx.closePath(); ctx.fill();
  };
  const head = (skin = '#e8b98a') => { ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, -17, 8, 0, 7); ctx.fill(); };
  const kind = u.cls || u.kind;
  switch (kind) {
    case 'knight': case 'graveknight': {
      ctx.fillStyle = kind === 'knight' ? '#3d6ea8' : '#565e70';
      ctx.fillRect(-11, -12, 22, 30);
      ctx.fillStyle = '#c8ccd4'; ctx.fillRect(-11, -12, 22, 7);
      head('#d8b088');
      ctx.fillStyle = '#aeb6c4'; ctx.fillRect(-8, -27, 16, 11);           // helm
      ctx.fillStyle = kind === 'knight' ? '#57b7ff' : '#8a93a8';
      ctx.beginPath(); ctx.moveTo(0, -27); ctx.quadraticCurveTo(-12, -34, -16, -24); ctx.quadraticCurveTo(-6, -26, 0, -24); ctx.fill(); // plume
      ctx.fillStyle = kind === 'knight' ? '#2c5a8a' : '#3c4356';          // shield
      ctx.beginPath(); ctx.moveTo(9, -8); ctx.lineTo(20, -8); ctx.lineTo(20, 8); ctx.quadraticCurveTo(14, 17, 9, 10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.strokeStyle = '#e8ecf4'; ctx.lineWidth = 3;                      // sword
      ctx.beginPath(); ctx.moveTo(-11, 2); ctx.lineTo(-21, -12); ctx.stroke();
      break;
    }
    case 'archer': case 'crossbow': {
      robe(kind === 'archer' ? '#3f6e35' : '#6e4a2a'); head();
      ctx.fillStyle = kind === 'archer' ? '#2c4e24' : '#4a3018';
      ctx.beginPath(); ctx.arc(0, -19, 9, Math.PI, 0); ctx.fill();        // hood cap
      ctx.strokeStyle = '#8a5a2a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(13, -2, 16, -1.25, 1.25); ctx.stroke();    // bow
      ctx.strokeStyle = 'rgba(240,240,230,0.85)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(13 + Math.cos(-1.25) * 16, -2 + Math.sin(-1.25) * 16);
      ctx.lineTo(13 + Math.cos(1.25) * 16, -2 + Math.sin(1.25) * 16); ctx.stroke();
      break;
    }
    case 'mage': case 'cultist': case 'shaman': {
      robe(kind === 'mage' ? '#5a3d8a' : kind === 'cultist' ? '#8a3220' : '#2a6e5c'); head();
      ctx.fillStyle = kind === 'mage' ? '#3d2870' : kind === 'cultist' ? '#5c2014' : '#1e4e40';
      ctx.beginPath(); ctx.moveTo(-11, -22); ctx.lineTo(2, -42); ctx.lineTo(11, -22); ctx.closePath(); ctx.fill(); // tall hat
      ctx.fillRect(-13, -24, 26, 4);
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(14, 18); ctx.lineTo(17, -20); ctx.stroke(); // staff
      ctx.fillStyle = kind === 'mage' ? '#c792ff' : '#ff8a3c';
      const pulse = 3.4 + Math.sin(t / 220) * 1.1;
      ctx.beginPath(); ctx.arc(17, -24, pulse, 0, 7); ctx.fill();
      break;
    }
    case 'cleric': {
      robe('#e8e0cc'); head();
      ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(0, -29, 9, 3.4, 0, 0, 7); ctx.stroke(); // halo
      ctx.fillStyle = '#c93a22'; ctx.fillRect(-2, -6, 4, 14); ctx.fillRect(-6, -2, 12, 4);
      ctx.strokeStyle = '#8a5a2a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(13, 10); ctx.lineTo(18, -8); ctx.stroke();
      ctx.fillStyle = '#ffd75e'; ctx.beginPath(); ctx.arc(18, -11, 5, 0, 7); ctx.fill();
      break;
    }
    case 'rogue': case 'goblin': {
      robe(kind === 'rogue' ? '#3a3040' : '#5c6e2a');
      ctx.fillStyle = kind === 'rogue' ? '#241c2c' : '#43521e';
      ctx.beginPath(); ctx.arc(0, -16, 10, Math.PI * 0.95, Math.PI * 2.05); ctx.lineTo(8, -6); ctx.lineTo(-8, -6); ctx.fill(); // hood
      head(kind === 'rogue' ? '#e8b98a' : '#9acd32');
      if (kind === 'goblin') { // long ears
        ctx.fillStyle = '#9acd32';
        ctx.beginPath(); ctx.moveTo(-7, -18); ctx.lineTo(-19, -24); ctx.lineTo(-8, -12); ctx.fill();
        ctx.beginPath(); ctx.moveTo(7, -18); ctx.lineTo(19, -24); ctx.lineTo(8, -12); ctx.fill();
      }
      ctx.strokeStyle = '#e8ecf4'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(11, 4); ctx.lineTo(20, -4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-11, 4); ctx.lineTo(-19, -3); ctx.stroke();
      break;
    }
    case 'lancer': {
      ctx.fillStyle = '#8a5a30'; ctx.fillRect(-11, -12, 22, 30);
      ctx.fillStyle = '#c98a4b'; ctx.fillRect(-11, -12, 22, 7);
      head();
      ctx.fillStyle = '#ffb066';
      ctx.beginPath(); ctx.moveTo(-8, -24); ctx.quadraticCurveTo(0, -38, 10, -26); ctx.lineTo(6, -22); ctx.lineTo(-6, -22); ctx.fill(); // plume crest
      ctx.strokeStyle = '#a8763e'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(-6, 16); ctx.lineTo(24, -22); ctx.stroke(); // long lance
      ctx.fillStyle = '#e8ecf4';
      ctx.beginPath(); ctx.moveTo(24, -22); ctx.lineTo(17, -20); ctx.lineTo(21, -15); ctx.fill();
      break;
    }
    case 'druid': {
      robe('#2e6e4a'); head();
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.6;                    // antlers
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(s * 5, -23); ctx.quadraticCurveTo(s * 13, -32, s * 12, -40);
        ctx.moveTo(s * 9, -30); ctx.lineTo(s * 16, -34); ctx.stroke();
      }
      ctx.fillStyle = '#6be8b0'; ctx.beginPath(); ctx.arc(0, -4, 4.5, 0, 7); ctx.fill();
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(13, 16); ctx.quadraticCurveTo(17, 0, 14, -14); ctx.stroke();
      ctx.fillStyle = '#8fe388'; ctx.beginPath(); ctx.ellipse(14, -17, 6, 3.4, 0.6, 0, 7); ctx.fill();
      break;
    }
    case 'wolf': case 'spiritwolf': {
      const ghost = kind === 'spiritwolf';
      ctx.fillStyle = ghost ? 'rgba(160,220,255,0.88)' : '#6e675c';
      ctx.beginPath(); ctx.ellipse(-2, 6, 17, 9, 0, 0, 7); ctx.fill();    // body
      ctx.beginPath(); ctx.arc(14, -2, 8, 0, 7); ctx.fill();               // head
      ctx.beginPath(); ctx.moveTo(19, 1); ctx.lineTo(27, 4); ctx.lineTo(19, 7); ctx.fill(); // snout
      ctx.beginPath(); ctx.moveTo(9, -8); ctx.lineTo(12, -16); ctx.lineTo(15, -8); ctx.fill(); // ear
      ctx.strokeStyle = ghost ? 'rgba(160,220,255,0.88)' : '#6e675c'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-17, 2); ctx.quadraticCurveTo(-26, -6, -24, -13); ctx.stroke(); // tail
      ctx.lineWidth = 4.4;
      for (const lx of [-12, -5, 6, 12]) { ctx.beginPath(); ctx.moveTo(lx, 12); ctx.lineTo(lx, 21); ctx.stroke(); }
      ctx.fillStyle = ghost ? '#dff4ff' : '#ffb03c';
      ctx.beginPath(); ctx.arc(16, -4, 1.9, 0, 7); ctx.fill();
      break;
    }
    case 'skeleton': {
      ctx.fillStyle = '#e8e4d8'; ctx.beginPath(); ctx.arc(0, -18, 9, 0, 7); ctx.fill(); // skull
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-3.4, -18, 2.2, 0, 7); ctx.arc(3.4, -18, 2.2, 0, 7); ctx.fill();
      ctx.fillRect(-4, -11, 8, 3);
      ctx.strokeStyle = '#e8e4d8'; ctx.lineWidth = 2.6;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, -2 + i * 6, 9 - i, 0.25, Math.PI - 0.25); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 14); ctx.stroke();
      ctx.strokeStyle = '#c8ccd4'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(11, 4); ctx.lineTo(21, -10); ctx.stroke();
      break;
    }
    case 'spider': {
      ctx.strokeStyle = '#4a3680'; ctx.lineWidth = 3;
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
        ctx.beginPath(); ctx.moveTo(s * 6, 4 + i * 3);
        ctx.quadraticCurveTo(s * 20, -4 + i * 6, s * 24, 12 + i * 3); ctx.stroke();
      }
      ctx.fillStyle = '#5c4396'; ctx.beginPath(); ctx.ellipse(-4, 4, 13, 10, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#7a5fd0'; ctx.beginPath(); ctx.arc(9, 2, 7.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#ff5d7a';
      for (const [ex, ey] of [[11, -1], [14, 2], [11, 5]]) { ctx.beginPath(); ctx.arc(ex, ey, 1.7, 0, 7); ctx.fill(); }
      break;
    }
    case 'orc': case 'ogre': case 'grask': {
      const big = kind !== 'orc';
      const s = big ? 1.22 : 1;
      ctx.scale(s, s);
      ctx.fillStyle = kind === 'grask' ? '#7a3a2a' : '#4e7a3d';
      ctx.fillRect(-13, -12, 26, 32);
      ctx.fillStyle = '#3a2a1a'; ctx.fillRect(-13, 6, 26, 6);
      head(kind === 'grask' ? '#a86a4a' : '#6e9e52');
      ctx.fillStyle = '#f4ead0';                                            // tusks
      ctx.beginPath(); ctx.moveTo(-6, -10); ctx.lineTo(-5, -16); ctx.lineTo(-2, -10); ctx.fill();
      ctx.beginPath(); ctx.moveTo(6, -10); ctx.lineTo(5, -16); ctx.lineTo(2, -10); ctx.fill();
      if (kind === 'grask') { // warlord horns + crown
        ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(-11, -22, 8, 2.6, 4.4); ctx.stroke();
        ctx.beginPath(); ctx.arc(11, -22, 8, -1.3, 0.5); ctx.stroke();
        ctx.fillStyle = '#ffd75e'; ctx.fillRect(-8, -30, 16, 6);
      }
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = 5;                       // club / axe
      ctx.beginPath(); ctx.moveTo(13, 8); ctx.lineTo(24, -14); ctx.stroke();
      ctx.fillStyle = '#8a93a8';
      ctx.beginPath(); ctx.moveTo(24, -14); ctx.lineTo(31, -22); ctx.lineTo(28, -6); ctx.closePath(); ctx.fill();
      break;
    }
    case 'wraith': case 'vex': {
      const vex = kind === 'vex';
      const grad = ctx.createLinearGradient(0, -34, 0, 22);
      grad.addColorStop(0, vex ? 'rgba(224,77,255,0.95)' : 'rgba(168,216,255,0.92)');
      grad.addColorStop(1, vex ? 'rgba(120,20,160,0.15)' : 'rgba(90,140,220,0.12)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-14, 20);
      for (let i = 0; i <= 4; i++) ctx.quadraticCurveTo(-14 + i * 7 + 3, 12 + Math.sin(t / 200 + i) * 4, -14 + (i + 1) * 7, 20);
      ctx.quadraticCurveTo(13, -14, 0, -20);
      ctx.quadraticCurveTo(-13, -14, -14, 20);
      ctx.fill();
      ctx.fillStyle = vex ? '#2a0a38' : '#16304a';
      ctx.beginPath(); ctx.arc(0, -16, 9, 0, 7); ctx.fill();
      ctx.fillStyle = vex ? '#ff5df2' : '#bfe8ff';
      ctx.beginPath(); ctx.arc(-3.4, -17, 2, 0, 7); ctx.arc(3.4, -17, 2, 0, 7); ctx.fill();
      if (vex) { // ash crown of embers
        for (let i = -2; i <= 2; i++) {
          ctx.fillStyle = '#ff8a3c';
          ctx.beginPath(); ctx.arc(i * 7, -30 - Math.abs(2 - Math.abs(i)) * 3 + Math.sin(t / 180 + i) * 2, 3, 0, 7); ctx.fill();
        }
      }
      break;
    }
    case 'imp': {
      ctx.fillStyle = '#c95a22';
      ctx.beginPath(); ctx.ellipse(0, 2, 11, 13, 0, 0, 7); ctx.fill();
      head('#e87a3a');
      ctx.fillStyle = '#8a3a14';
      ctx.beginPath(); ctx.moveTo(-7, -22); ctx.lineTo(-13, -32); ctx.lineTo(-3, -24); ctx.fill();
      ctx.beginPath(); ctx.moveTo(7, -22); ctx.lineTo(13, -32); ctx.lineTo(3, -24); ctx.fill();
      ctx.fillStyle = 'rgba(255,160,60,0.75)';                              // wings
      ctx.beginPath(); ctx.moveTo(-9, -6); ctx.quadraticCurveTo(-26, -18, -22, -2); ctx.quadraticCurveTo(-14, -2, -9, 4); ctx.fill();
      ctx.beginPath(); ctx.moveTo(9, -6); ctx.quadraticCurveTo(26, -18, 22, -2); ctx.quadraticCurveTo(14, -2, 9, 4); ctx.fill();
      ctx.fillStyle = '#ffe9a0'; ctx.beginPath(); ctx.arc(0, 4, 4.6 + Math.sin(t / 160) * 1.2, 0, 7); ctx.fill();
      break;
    }
    default: { // elder escort and anything unlisted
      robe('#8a7a5c'); head('#d8b088');
      ctx.fillStyle = '#e8e4d8'; ctx.beginPath(); ctx.ellipse(0, -8, 6, 9, 0, 0, 7); ctx.fill(); // white beard
      ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(13, 18); ctx.lineTo(15, -16); ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawBoard(ctx, state, view, t) {
  ctx.save();
  if (view.shake > 0) ctx.translate((Math.random() - 0.5) * view.shake, (Math.random() - 0.5) * view.shake);
  ctx.fillStyle = '#1a2413'; ctx.fillRect(0, 0, 880, 640);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, state.grid[y][x], x, y, t);

  // Movement range: soft blue wash with a bright rim, board still readable beneath.
  if (view.reach) for (const k of view.reach.keys()) {
    const [x, y] = k.split(',').map(Number);
    ctx.fillStyle = 'rgba(87,183,255,0.26)';
    ctx.fillRect(OX + x * TILE + 2, OY + y * TILE + 2, TILE - 4, TILE - 4);
    ctx.strokeStyle = 'rgba(150,215,255,0.65)'; ctx.lineWidth = 1.6;
    ctx.strokeRect(OX + x * TILE + 2.5, OY + y * TILE + 2.5, TILE - 5, TILE - 5);
  }
  // Path preview dots
  if (view.path?.length > 1) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const p of view.path.slice(1)) {
      const { cx, cy } = tileCenter(p.x, p.y);
      ctx.beginPath(); ctx.arc(cx, cy, 4, 0, 7); ctx.fill();
    }
  }
  // Attack / ability target tiles
  if (view.targets) for (const p of view.targets) {
    ctx.fillStyle = view.targetColor || 'rgba(255,80,60,0.30)';
    ctx.fillRect(OX + p.x * TILE + 2, OY + p.y * TILE + 2, TILE - 4, TILE - 4);
    ctx.strokeStyle = view.targetStroke || 'rgba(255,120,90,0.9)'; ctx.lineWidth = 2;
    ctx.strokeRect(OX + p.x * TILE + 2.5, OY + p.y * TILE + 2.5, TILE - 5, TILE - 5);
  }
  // Boss telegraph: pulsing doom
  if (state.telegraph?.length) {
    const pulse = 0.45 + Math.sin(t / 160) * 0.3;
    for (const p of state.telegraph) {
      ctx.fillStyle = `rgba(255,40,30,${pulse * 0.55})`;
      ctx.fillRect(OX + p.x * TILE + 1, OY + p.y * TILE + 1, TILE - 2, TILE - 2);
      ctx.strokeStyle = '#ff2a1e'; ctx.lineWidth = 3;
      ctx.strokeRect(OX + p.x * TILE + 2, OY + p.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px Georgia'; ctx.textAlign = 'center';
      ctx.fillText('!', OX + p.x * TILE + TILE / 2, OY + p.y * TILE + 26);
    }
  }
  // Hover + keyboard cursor
  for (const [tile, col] of [[view.hover, 'rgba(255,255,255,0.9)'], [view.cursor, '#ffd75e']]) {
    if (!tile) continue;
    ctx.strokeStyle = col; ctx.lineWidth = 2.6;
    ctx.strokeRect(OX + tile.x * TILE + 1.5, OY + tile.y * TILE + 1.5, TILE - 3, TILE - 3);
  }

  // Units sorted by row so southern units overlap northern ones.
  const units = state.units.filter(u => u.alive).sort((a, b) => (a.py - b.py));
  for (const u of units) {
    const cx = OX + u.px * TILE + TILE / 2, cy = OY + u.py * TILE + TILE / 2;
    const isActive = state.activeId === u.id;
    // Team ring + active pulse
    ctx.strokeStyle = u.side === 'hero' ? '#57b7ff' : '#ff5d4d';
    ctx.lineWidth = isActive ? 3.4 : 2.2;
    ctx.beginPath(); ctx.ellipse(cx, cy + 21, 21, 8, 0, 0, 7); ctx.stroke();
    if (isActive) {
      const pulse = 0.5 + Math.sin(t / 200) * 0.5;
      ctx.strokeStyle = `rgba(255,215,94,${0.5 + pulse * 0.5})`; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(cx, cy + 21, 25 + pulse * 4, 10 + pulse * 2, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = '#ffd75e';
      ctx.beginPath(); ctx.moveTo(cx - 7, cy - 52); ctx.lineTo(cx + 7, cy - 52); ctx.lineTo(cx, cy - 42); ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(cx, cy + 22, 17, 6.5, 0, 0, 7); ctx.fill();
    if (u.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${u.flash * 0.7})`; ctx.beginPath(); ctx.arc(cx, cy, 26, 0, 7); ctx.fill(); }
    drawUnitBody(ctx, u, cx, cy, t, u.facing || 1);
    // Name plate for heroes and bosses; HP bar for everyone.
    const bw = 46, bx = cx - bw / 2, by = cy - 40;
    if (u.side === 'hero' || u.boss || u.escort) {
      ctx.font = 'bold 11px Verdana'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10,6,3,0.72)';
      const w = ctx.measureText(u.name).width + 10;
      ctx.beginPath(); ctx.roundRect(cx - w / 2, by - 13, w, 14, 4); ctx.fill();
      ctx.fillStyle = u.boss ? '#ffb0a0' : '#dff0ff';
      ctx.fillText(u.name, cx, by - 2.5);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(bx - 1, by + 1, bw + 2, 8);
    const frac = Math.max(0, u.hp / u.maxhp);
    ctx.fillStyle = frac > 0.5 ? '#5fd35a' : frac > 0.25 ? '#ffc46b' : '#ff5d4d';
    ctx.fillRect(bx, by + 2, bw * frac, 6);
    if (u.shield > 0) { ctx.fillStyle = '#a8dcff'; ctx.fillRect(bx, by + 2, Math.min(bw, bw * u.shield / u.maxhp), 2.6); }
    ctx.fillStyle = '#fff'; ctx.font = 'bold 9px Verdana'; ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(u.hp)}`, cx, by + 8.5);
    // Status icons
    const icons = { burn: '🔥', poison: '☠', stun: '💫', slow: '🐌', root: '🕸', bless: '☀', veil: '☁', brace: '⚔', regen: '❀', taunt: '⚑' };
    const sts = Object.keys(u.status).filter(s => u.status[s] > 0);
    ctx.font = '12px serif';
    sts.forEach((s, i) => ctx.fillText(icons[s] || '•', cx - (sts.length - 1) * 8 + i * 16, cy + 38));
    if (u.side === 'hero' && u.energy >= 100) {
      ctx.fillStyle = '#ffd75e'; ctx.font = 'bold 13px Georgia';
      ctx.fillText('★ ULT READY', cx, cy - 56);
    }
  }

  // Particles
  for (const p of view.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Floating combat text
  for (const f of view.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life / 0.5));
    ctx.font = `bold ${f.size}px Georgia`; ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  // Weather + time-of-day grade
  const { weather, time } = state.mission;
  if (time === 'night') { ctx.fillStyle = 'rgba(14,20,66,0.21)'; ctx.fillRect(0, 0, 880, 640); }
  if (time === 'dusk') { ctx.fillStyle = 'rgba(255,110,40,0.13)'; ctx.fillRect(0, 0, 880, 640); }
  if (time === 'dawn') { ctx.fillStyle = 'rgba(255,190,120,0.10)'; ctx.fillRect(0, 0, 880, 640); }
  if (weather === 'rain') {
    ctx.strokeStyle = 'rgba(170,210,255,0.5)'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const rx = (hash(i, 7) * 920 + t / 6) % 920 - 20, ry = (hash(i, 13) * 640 + t / 2.6) % 640;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 13);
    }
    ctx.stroke();
  }
  if (weather === 'fog') {
    for (let i = 0; i < 7; i++) {
      const fx = ((hash(i, 21) * 1100 + t / 46 * (i % 2 ? 1 : -1)) % 1100 + 1100) % 1100 - 120;
      const fy = 60 + hash(i, 33) * 520;
      const grad = ctx.createRadialGradient(fx, fy, 10, fx, fy, 190);
      grad.addColorStop(0, 'rgba(215,225,230,0.30)'); grad.addColorStop(1, 'rgba(215,225,230,0)');
      ctx.fillStyle = grad; ctx.fillRect(fx - 190, fy - 190, 380, 380);
    }
  }
  if (weather === 'embers') {
    for (let i = 0; i < 55; i++) {
      const ex = (hash(i, 41) * 880 + Math.sin(t / 700 + i) * 26 + 880) % 880;
      const ey = 640 - ((hash(i, 43) * 640 + t / 14) % 640);
      ctx.fillStyle = `rgba(255,${140 + (i % 5) * 18},50,${0.5 + Math.sin(t / 180 + i) * 0.35})`;
      ctx.beginPath(); ctx.arc(ex, ey, 1.8 + (i % 3), 0, 7); ctx.fill();
    }
  }
  // Vignette
  const vig = ctx.createRadialGradient(440, 320, 330, 440, 320, 620);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, 880, 640);
  ctx.restore();
}

export function drawMinimap(ctx, state) {
  const cw = 168 / COLS, ch = 120 / ROWS;
  const colors = { '.': '#4a6132', 'T': '#2c4e24', '~': '#2e6b8a', '=': '#7aa8ba', '^': '#8a7a52', 'R': '#8a7c64', '#': '#55555f', 'F': '#c95a22', 'B': '#b4762e', '*': '#ffd75e', 'G': '#7dffb0', 'S': '#44583a', '!': '#c93a22', 'i': '#a8c8d8' };
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    ctx.fillStyle = colors[state.grid[y][x]] || '#4a6132';
    ctx.fillRect(x * cw, y * ch, cw, ch);
  }
  for (const u of state.units) {
    if (!u.alive) continue;
    ctx.fillStyle = u.escort ? '#7dffb0' : u.side === 'hero' ? '#57b7ff' : '#ff5d4d';
    ctx.beginPath(); ctx.arc(u.x * cw + cw / 2, u.y * ch + ch / 2, u.boss ? 4.4 : 3, 0, 7); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
  }
}
export { key };
