// main.js — Ashfall Banner controller: campaign flow, initiative turns, player input,
// ability execution, boss phases, grades, perks, loot and the Auto banner-captain.
import { CLASSES, HEROES, ENEMIES, MISSIONS, PERKS, LOOT, WEATHER, TIMES, TILE } from './data.js';
import { makeRng, reachableTiles, pathTo, forecast, dist, terrainAt, unitAt, living, hasStatus,
  tickStatuses, decayStatuses, aoeTiles, targetTiles, hasLineOfSight, clamp, key, STATUS_INFO } from './board.js';
import { choosePlan, bossTelegraph } from './ai.js';
import { drawBoard, drawMinimap, tileCenter, OX, OY } from './render.js';
import { SoundEngine } from './audio.js';

const $ = id => document.getElementById(id);
const canvas = $('board'), ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '20261214', 10);
let rng = makeRng(seed);
const sound = new SoundEngine();

// ---------- persistent campaign roster ----------
function freshRoster() {
  return HEROES.map(h => {
    const c = CLASSES[h.cls];
    return { id: h.id, name: h.name, cls: h.cls, level: 1, xp: 0, perks: [], loot: [],
      bonus: { hp: 0, atk: 0, def: 0, spd: 0, mov: 0, hit: 0, crit: 0, range: 0, heal: 0, counter: 0 },
      base: { hp: c.hp, atk: c.atk, def: c.def, spd: c.spd, mov: c.mov, hit: c.hit, crit: c.crit } };
  });
}
const campaign = {
  roster: freshRoster(), missionIndex: 0, grades: [], branchTaken: null,
  difficulty: 1, kills: 0, lootFound: [], started: false, finished: false,
};

// ---------- battle state ----------
let S = null;              // current battle state (see startMission)
const view = { hover: null, cursor: { x: 1, y: 4 }, reach: null, path: null, targets: null,
  targetColor: null, targetStroke: null, particles: [], floaters: [], shake: 0 };
let screen = 'title';      // title | briefing | battle | grade | perks | branch | end
let paused = false, autoPlay = false, speed = 1, busy = false;
let armedAbility = null, heroTurnResolve = null, pendingPerks = [], lastGrade = null;
const sleep = ms => new Promise(r => setTimeout(r, ms / speed));
const activeUnit = () => S?.units.find(u => u.id === S.activeId) || null;
const byId = id => S.units.find(u => u.id === id);

function log(text, cls = '') {
  const el = $('log');
  const div = document.createElement('div');
  if (cls) div.className = cls;
  div.textContent = text;
  el.appendChild(div);
  while (el.children.length > 60) el.firstChild.remove();
  el.scrollTop = el.scrollHeight;
}
function toast(text) {
  const el = $('toast'); el.textContent = text; el.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 1700);
}
function floater(x, y, text, color = '#fff', size = 21) {
  const { cx, cy } = tileCenter(x, y);
  view.floaters.push({ x: cx + (rng() - 0.5) * 18, y: cy - 34, text, color, size, life: 1.25 });
}
function burst(x, y, color, n = 16, power = 130) {
  const { cx, cy } = tileCenter(x, y);
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = (0.3 + rng() * 0.7) * power;
    view.particles.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 50,
      size: 2 + rng() * 3.4, color, life: 0.55 + rng() * 0.5, maxLife: 1 });
  }
}

// ---------- unit construction ----------
let uid = 0;
function makeHeroUnit(rosterHero, x, y) {
  const c = CLASSES[rosterHero.cls], b = rosterHero.bonus;
  const maxhp = c.hp + b.hp + (rosterHero.level - 1) * 4;
  return { id: 'h' + rosterHero.id, rosterId: rosterHero.id, name: rosterHero.name, cls: rosterHero.cls,
    kind: rosterHero.cls, side: 'hero', icon: c.icon, color: c.color, x, y, px: x, py: y, facing: 1,
    hp: maxhp, maxhp, atk: c.atk + b.atk + Math.floor((rosterHero.level - 1) / 2), def: c.def + b.def,
    spd: c.spd + b.spd, mov: c.mov + b.mov, rng: [c.rng[0], c.rng[1] + b.range],
    hit: c.hit + b.hit, crit: c.crit + b.crit, healBonus: b.heal, counterBonus: b.counter,
    level: rosterHero.level, energy: 30, shield: 0, morale: 0, status: {}, cds: {}, alive: true, flash: 0 };
}
function makeFoeUnit(kind, x, y) {
  const e = ENEMIES[kind];
  const scale = 1 + (campaign.missionIndex * 0.018) + (campaign.difficulty - 1) * 0.35;
  const maxhp = Math.round(e.hp * scale);
  return { id: 'f' + (++uid), name: e.name, kind, cls: null, side: 'foe', icon: e.icon, color: e.color,
    x, y, px: x, py: y, facing: -1, hp: maxhp, maxhp, atk: e.atk + campaign.difficulty - 1, def: e.def,
    spd: e.spd, mov: e.mov, rng: [...e.rng], hit: e.hit, crit: e.crit, role: e.role, xp: e.xp,
    boss: !!e.boss, undead: !!e.undead, phased: !!e.phased, pack: !!e.pack, poisons: !!e.poisons,
    burns: !!e.burns, explodes: !!e.explodes, cleaves: !!e.cleaves, caster: !!e.caster,
    energy: 0, shield: 0, morale: 0, status: {}, cds: {}, alive: true, flash: 0, summoned: false, phase: 1 };
}
function makeEscortUnit(spec) {
  return { id: 'elder', name: spec.name, kind: 'elder', cls: null, side: 'hero', escort: true,
    icon: '✿', color: '#7dffb0', x: spec.x, y: spec.y, px: spec.x, py: spec.y, facing: 1,
    hp: 34, maxhp: 34, atk: 4, def: 3, spd: 5, mov: 3, rng: [1, 1], hit: 70, crit: 0,
    energy: 0, shield: 0, morale: 0, status: {}, cds: {}, alive: true, flash: 0 };
}

// ---------- screens ----------
function showOverlay(html) { const o = $('overlay'); o.innerHTML = html; o.classList.add('show'); }
function hideOverlay() { const o = $('overlay'); o.classList.remove('show'); o.innerHTML = ''; }

function showTitle() {
  screen = 'title';
  // A living backdrop: stage mission I behind the title so the cover shot shows the game itself.
  if (!S) stageMission(0, true);
  const heroes = HEROES.map(h => {
    const c = CLASSES[h.cls];
    return `<div class="title-hero"><div class="th-icon">${c.icon}</div><div class="th-name">${h.name}</div><div class="th-cls">${c.name}</div></div>`;
  }).join('');
  showOverlay(`<div class="screen">
    <h1>ASHFALL<br>BANNER</h1>
    <div class="sub">— Ford of Cinders —</div>
    <p>A branching turn-based tactics campaign. Seven heroes, eight battlefields, two bosses,
    and one banner that must not fall. Flank, forecast, counter — and mind the powder barrels.</p>
    <div class="title-heroes">${heroes}</div>
    <div class="menu">
      <button class="primary" id="m-start">⚑ &nbsp;Begin the Campaign</button>
      <button id="m-how">How to Play</button>
      <button id="m-auto">Watch: Auto-Battle Demo</button>
    </div>
    <p style="font-size:12.5px;color:#c9b48c;margin-top:14px">Mouse, touch or keyboard · sound on for the war-lute · progress is kept between missions</p>
  </div>`);
  $('m-start').onclick = () => { sound.ensure(); sound.select(); startCampaign(false); };
  $('m-how').onclick = () => { sound.ensure(); showHelp(); };
  $('m-auto').onclick = () => { sound.ensure(); startCampaign(true); };
  updatePanels();
}
function showHelp() {
  const prev = screen;
  showOverlay(`<div class="screen">
    <h2>How to Command</h2>
    <div class="help-grid">
      <div><b>Initiative</b> — units act in speed order, heroes and foes interleaved. The bar up top is the round.</div>
      <div><b>Move + act</b> — click a blue tile to move, then attack or use an ability. Hover any foe for the full damage forecast.</div>
      <div><b>Terrain</b> — forest and ruins give cover, high ground boosts hit and damage, rivers block, fords cross, fire burns, traps bite.</div>
      <div><b>Flanking</b> — an ally opposite your target grants +15 hit and +3 damage. Surrounding and backstabs stack.</div>
      <div><b>Zones of control</b> — stepping beside a foe ends your move. Counters punish careless range.</div>
      <div><b>Abilities &amp; ultimates</b> — three skills per hero on cooldowns; fighting charges the ★ ultimate.</div>
      <div><b>Status</b> — burn, poison, stun, slow, root, bless, veil, brace, regrowth. Mira cleanses; Wren regrows.</div>
      <div><b>Bosses telegraph</b> — red tiles burn on the boss's next turn. Move out, or eat the firestorm.</div>
      <div><b>Objectives</b> — rout, hold the banner point, escort, capture, survive, slay. Grades S–C judge speed and losses.</div>
      <div><b>Keys</b> — Arrows move the cursor, Enter confirms, 1–4 abilities, Space waits, A auto, H help, M mute, Esc pause.</div>
    </div>
    <div class="menu"><button class="primary" id="m-back">Back</button></div>
  </div>`);
  $('m-back').onclick = () => { sound.click(); if (prev === 'battle') { hideOverlay(); screen = 'battle'; } else showTitle(); };
}
function showPause() {
  if (screen !== 'battle') return;
  paused = true;
  showOverlay(`<div class="screen"><h2>Paused</h2>
    <p>The banner waits. ${S.mission.title} — round ${S.round}.</p>
    <div class="menu">
      <button class="primary" id="p-resume">Resume Battle</button>
      <button id="p-help">How to Play</button>
      <button id="p-restart">Restart Mission</button>
      <button id="p-title">Abandon to Title</button>
    </div></div>`);
  $('p-resume').onclick = () => { paused = false; hideOverlay(); };
  $('p-help').onclick = () => showHelp();
  $('p-restart').onclick = () => { paused = false; hideOverlay(); stageMission(campaign.missionIndex); runBattle(); };
  $('p-title').onclick = () => { paused = false; S.over = true; showTitle(); };
}

function startCampaign(auto) {
  rng = makeRng(seed);
  campaign.roster = freshRoster(); campaign.missionIndex = 0; campaign.grades = [];
  campaign.branchTaken = null; campaign.kills = 0; campaign.lootFound = [];
  campaign.started = true; campaign.finished = false;
  autoPlay = !!auto; $('btn-auto').classList.toggle('on', autoPlay);
  showBriefing(0);
}
function missionOrder() {
  // Node indices into MISSIONS along the chosen road: ford, banner, (escort|relic), survive, grask, gate, vex.
  const branchNode = campaign.branchTaken === 'relic' ? 3 : 2;
  return [0, 1, branchNode, 4, 5, 6, 7];
}
function showBriefing(orderPos) {
  screen = 'briefing';
  const nodeIdx = missionOrder()[orderPos];
  campaign.missionIndex = nodeIdx; campaign.orderPos = orderPos;
  const m = MISSIONS[nodeIdx];
  stageMission(nodeIdx, true);
  const dialog = m.dialog.map(([who, line]) => `<div class="dialog-line"><b>${who}:</b> “${line}”</div>`).join('');
  const roster = campaign.roster.map(r =>
    `<div class="roster-chip"><b>${CLASSES[r.cls].icon} ${r.name}</b> Lv${r.level} ${CLASSES[r.cls].name}${r.loot.length ? ' · ' + r.loot.join(', ') : ''}</div>`).join('');
  showOverlay(`<div class="screen">
    <h2>${m.title}</h2>
    <div class="sub">⚑ ${m.objective.text} &nbsp;·&nbsp; ${WEATHER[m.weather].name} · ${TIMES[m.time].name}</div>
    <p>${m.brief}</p>
    <div class="dialog-box">${dialog}</div>
    <div class="roster-row">${roster}</div>
    <div class="menu"><button class="primary" id="m-go">To Battle ⚔</button></div>
  </div>`);
  $('m-go').onclick = () => { sound.ensure(); sound.turn(); hideOverlay(); stageMission(nodeIdx); runBattle(); };
  if (autoPlay) setTimeout(() => { if (screen === 'briefing') $('m-go')?.click(); }, 900);
}

// ---------- battle setup & turn loop ----------
function stageMission(nodeIdx, backdropOnly = false) {
  const m = MISSIONS[nodeIdx];
  uid = 0;
  S = {
    mission: m, nodeIdx, grid: m.map.map(r => r.split('')), units: [], round: 1,
    order: [], turnIdx: 0, activeId: null, chain: 0, holdCount: 0, over: false,
    telegraph: [], telegraphFrom: null, heroesDown: 0, tutorialStep: 0, startedAt: Date.now(),
  };
  m.heroes.forEach(([x, y], i) => S.units.push(makeHeroUnit(campaign.roster[i], x, y)));
  if (m.escort) S.units.push(makeEscortUnit(m.escort));
  for (const [kind, x, y] of m.foes) S.units.push(makeFoeUnit(kind, x, y));
  $('mission-label').textContent = m.title;
  $('objective-banner').textContent = '⚑ ' + m.objective.text;
  $('log').innerHTML = '';
  view.reach = null; view.targets = null; view.path = null; view.floaters = []; view.particles = [];
  armedAbility = null;
  log(`${m.title} — ${m.objective.text}.`, 'lg-sys');
  log(`${WEATHER[m.weather].note} ${TIMES[m.time].note}`, 'lg-sys');
  if (!backdropOnly) screen = 'battle';
  updatePanels();
}

async function runBattle() {
  screen = 'battle'; hideOverlay();
  sound.intensity = 1;
  toast(S.mission.title.split('. ')[1] || S.mission.title);
  if (S.nodeIdx === 0) setTutorial(0);
  while (!S.over) {
    // Round start: waves, fire spread, initiative.
    spawnWaves(); spreadFire();
    S.order = S.units.filter(u => u.alive)
      .sort((a, b) => (b.spd + rng() * 2) - (a.spd + rng() * 2)).map(u => u.id);
    S.chain = 0;
    log(`— Round ${S.round} —`, 'lg-sys');
    updatePanels();
    for (S.turnIdx = 0; S.turnIdx < S.order.length && !S.over; S.turnIdx++) {
      const unit = byId(S.order[S.turnIdx]);
      if (!unit?.alive) continue;
      while (paused) await sleep(200);
      await takeTurn(unit);
      checkObjectives();
    }
    if (S.over) break;
    // End-of-round objective bookkeeping.
    const obj = S.mission.objective;
    if (obj.kind === 'hold' || obj.kind === 'capture') {
      const point = findPoint();
      const holder = point && unitAt(S, point.x, point.y);
      if (holder?.side === 'hero') { S.holdCount++; log(`Banner held ${S.holdCount}/${obj.turns}.`, 'lg-sys'); toast(`⚑ Held ${S.holdCount}/${obj.turns}`); }
      else if (holder?.side === 'foe') { S.holdCount = Math.max(0, S.holdCount - 1); log('Foes contest the point!', 'lg-foe'); }
      if (S.holdCount >= obj.turns) return endMission(true);
    }
    if (obj.kind === 'survive' && S.round >= obj.turns) return endMission(true);
    S.round++;
    if (S.round > 30) return endMission(false, 'The banner fades with the light…');
    updatePanels();
  }
}
function findPoint() {
  for (let y = 0; y < S.grid.length; y++) for (let x = 0; x < S.grid[y].length; x++)
    if (S.grid[y][x] === '*') return { x, y };
  return null;
}
function spawnWaves() {
  for (const wave of S.mission.waves || []) {
    if (wave.round !== S.round || wave.done) continue;
    wave.done = true;
    for (const [kind, x, y] of wave.foes) {
      let sx = x, sy = y;
      if (unitAt(S, sx, sy)) { const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).find(([fx, fy]) => !unitAt(S, fx, fy) && terrainAt(S, fx, fy).cost < 50); if (free) [sx, sy] = free; }
      const u = makeFoeUnit(kind, sx, sy); S.units.push(u);
      burst(sx, sy, '#ff8a3c', 18); floater(sx, sy, '⚠ reinforcements', '#ffb0a0', 16);
    }
    log('Enemy reinforcements arrive!', 'lg-foe'); sound.telegraph(); toast('⚠ Reinforcements!');
  }
}
function spreadFire() {
  if (S.mission.weather !== 'embers' || S.round === 1) return;
  const fresh = [];
  for (let y = 0; y < 10; y++) for (let x = 0; x < 14; x++) {
    if (S.grid[y][x] !== 'F') continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (S.grid[ny]?.[nx] === '.' && rng() < 0.16) fresh.push([nx, ny]);
    }
  }
  for (const [x, y] of fresh.slice(0, 3)) { S.grid[y][x] = 'F'; burst(x, y, '#ff8a3c', 12); }
  if (fresh.length) log('The ember storm spreads the fire!', 'lg-foe');
}

async function takeTurn(unit) {
  S.activeId = unit.id;
  unit.moved = false; unit.acted = false;
  // Status ticks at the start of the unit's own turn.
  for (const ev of tickStatuses(S, unit)) {
    if (ev.kind === 'damage') await applyDamage(null, unit, ev.amount, { label: ev.label, silent: true });
    else healUnit(unit, ev.amount, ev.label);
    if (ev.status) unit.status[ev.status[0]] = ev.status[1];
    if (!unit.alive) { decayStatuses(unit); updatePanels(); return; }
  }
  const stunned = hasStatus(unit, 'stun');
  updatePanels();
  if (stunned) {
    floater(unit.x, unit.y, '💫 stunned', '#ffe9a0', 19);
    log(`${unit.name} is stunned and loses the turn.`, unit.side === 'hero' ? 'lg-hero' : 'lg-foe');
    await sleep(650);
  } else if (unit.side === 'hero' && !unit.escort && !autoPlay) {
    sound.turn();
    await heroTurn(unit);
  } else {
    await aiTurn(unit);
  }
  decayStatuses(unit);
  view.reach = null; view.targets = null; view.path = null; armedAbility = null;
  updatePanels();
}

function heroTurn(unit) {
  return new Promise(resolve => {
    heroTurnResolve = resolve;
    refreshHeroOptions(unit);
    if (S.nodeIdx === 0 && S.round === 1) setTutorial(Math.min(2, S.tutorialStep));
  });
}
function refreshHeroOptions(unit) {
  view.reach = unit.moved ? null : reachableTiles(S, unit);
  view.targets = null; view.path = null;
  updatePanels();
}
function endHeroTurn() {
  view.reach = null; view.targets = null; view.path = null; armedAbility = null;
  const r = heroTurnResolve; heroTurnResolve = null;
  if (r) r();
}

async function aiTurn(unit) {
  await sleep(unit.boss ? 420 : 300);
  if (unit.boss) await bossSpecials(unit);
  if (!unit.alive || S.over) return;
  if (unit.escort) return escortTurn(unit);
  const plan = choosePlan(S, unit);
  if (plan.moveTo && (plan.moveTo.x !== unit.x || plan.moveTo.y !== unit.y)) await moveUnit(unit, plan.moveTo.x, plan.moveTo.y);
  if (!unit.alive || S.over) return;
  await executePlanAction(unit, plan.action);
  await sleep(240);
}
async function escortTurn(elder) {
  // Elder Sarn walks the safest road toward the gate, heroes permitting.
  const gate = (() => { for (let y = 0; y < 10; y++) for (let x = 0; x < 14; x++) if (S.grid[y][x] === 'G') return { x, y }; })();
  const reach = reachableTiles(S, elder);
  let bestTile = { x: elder.x, y: elder.y }, bestScore = -1e9;
  for (const k of reach.keys()) {
    const [x, y] = k.split(',').map(Number);
    const danger = living(S, 'foe').filter(f => Math.abs(f.x - x) + Math.abs(f.y - y) <= 2).length;
    const score = -Math.abs(gate.x - x) * 10 - Math.abs(gate.y - y) * 4 - danger * 26 - (terrainAt(S, x, y).fire ? 60 : 0);
    if (score > bestScore) { bestScore = score; bestTile = { x, y }; }
  }
  if (bestTile.x !== elder.x || bestTile.y !== elder.y) await moveUnit(elder, bestTile.x, bestTile.y);
  log(`${elder.name} hurries toward the gate.`, 'lg-hero');
  checkObjectives();
}

async function bossSpecials(boss) {
  // Resolve last round's telegraph first: red tiles burn now.
  if (S.telegraphFrom === boss.id && S.telegraph.length) {
    toast(boss.kind === 'vex' ? '☄ FIRESTORM!' : '⚔ CRUSHING CLEAVE!');
    sound.explosion(); view.shake = 14;
    for (const p of S.telegraph) {
      burst(p.x, p.y, '#ff6a3c', 22, 170);
      const victim = unitAt(S, p.x, p.y);
      if (victim && victim.side === 'hero') await applyDamage(boss, victim, boss.kind === 'vex' ? 17 : 15, { label: 'telegraphed blow' });
    }
    S.telegraph = []; S.telegraphFrom = null;
    await sleep(520);
    if (S.over) return;
  }
  const frac = boss.hp / boss.maxhp;
  if (frac < 0.5 && !boss.enraged) {
    boss.enraged = true; boss.phase = 2; boss.spd += 2;
    toast(`${boss.name} ENRAGES!`); sound.telegraph(); view.shake = 10;
    burst(boss.x, boss.y, '#ff5d4d', 40, 200);
    log(`${boss.name} sheds restraint — phase two!`, 'lg-foe');
    if (boss.kind === 'vex') { // she tears open the ash and reappears near the weakest hero
      const prey = living(S, 'hero').sort((a, b) => a.hp - b.hp)[0];
      const spot = [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [0, 2]]
        .map(([dx, dy]) => ({ x: prey.x + dx, y: prey.y + dy }))
        .find(p => p.x >= 0 && p.y >= 0 && p.x < 14 && p.y < 10 && !unitAt(S, p.x, p.y) && terrainAt(S, p.x, p.y).cost < 50);
      if (spot) { burst(boss.x, boss.y, '#e04dff', 30); boss.x = spot.x; boss.y = spot.y; boss.px = spot.x; boss.py = spot.y; burst(spot.x, spot.y, '#e04dff', 30); }
    }
    await sleep(600);
  }
  // Summons at thresholds / on a cadence, capped so the board never drowns.
  const minions = living(S, 'foe').filter(u => !u.boss).length;
  const shouldSummon = minions < 4 && (S.round % 3 === 0 || (frac < 0.65 && !boss.summonedOnce));
  if (shouldSummon) {
    boss.summonedOnce = true;
    const kinds = boss.kind === 'vex' ? ['imp', 'imp'] : ['goblin', 'wolf'];
    for (const kind of kinds) {
      const spot = [[1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0]]
        .map(([dx, dy]) => ({ x: boss.x + dx, y: boss.y + dy }))
        .find(p => p.x >= 0 && p.y >= 0 && p.x < 14 && p.y < 10 && !unitAt(S, p.x, p.y) && terrainAt(S, p.x, p.y).cost < 50);
      if (spot) { const u = makeFoeUnit(kind, spot.x, spot.y); S.units.push(u); S.order.push(u.id); burst(spot.x, spot.y, '#e04dff', 20); }
    }
    log(`${boss.name} calls reinforcements!`, 'lg-foe'); toast('⚠ The boss summons aid!');
    sound.telegraph(); await sleep(550);
  }
  // Telegraph the next blow so the player can answer it.
  S.telegraph = bossTelegraph(S, boss);
  S.telegraphFrom = boss.id;
  if (S.telegraph.length) log(`${boss.name} telegraphs a devastating blow — leave the red tiles!`, 'lg-foe');
  updatePanels();
}

function checkObjectives() {
  if (!S || S.over) return;
  const obj = S.mission.objective;
  const heroesAlive = living(S, 'hero').filter(u => !u.escort);
  if (!heroesAlive.length) return endMission(false, 'The banner falls in the ash…');
  if (obj.kind === 'escort') {
    const elder = S.units.find(u => u.escort);
    if (!elder.alive) return endMission(false, 'Elder Sarn has fallen. Her secret dies with her.');
    if (S.grid[elder.y][elder.x] === 'G') return endMission(true);
  }
  if (obj.kind === 'rout' && !living(S, 'foe').length) return endMission(true);
  if (obj.kind === 'boss' && !living(S, 'foe').some(u => u.boss)) return endMission(true);
}

// ---------- movement & combat execution ----------
async function moveUnit(unit, tx, ty) {
  const reach = reachableTiles(S, unit);
  const path = pathTo(reach, tx, ty);
  if (path.length < 2) { unit.x = tx; unit.y = ty; unit.px = tx; unit.py = ty; return; }
  for (const step of path.slice(1)) {
    unit.facing = step.x > unit.x ? 1 : step.x < unit.x ? -1 : unit.facing;
    const fromX = unit.px, fromY = unit.py;
    const frames = 7;
    for (let i = 1; i <= frames; i++) {
      unit.px = fromX + (step.x - fromX) * (i / frames);
      unit.py = fromY + (step.y - fromY) * (i / frames) - Math.sin((i / frames) * Math.PI) * 0.09;
      await sleep(26);
    }
    unit.x = step.x; unit.y = step.y; unit.px = step.x; unit.py = step.y;
    sound.step();
    burst(step.x, step.y, 'rgba(210,200,180,0.8)', 3, 46);
  }
  unit.moved = true;
  checkObjectives();
}

async function executePlanAction(unit, action) {
  if (!action || action.type === 'wait') {
    if (unit.side === 'foe' && rng() < 0.4) log(`${unit.name} holds position.`, 'lg-foe');
    return;
  }
  if (action.type === 'attack') {
    const target = byId(action.targetId);
    if (target?.alive) await executeAttack(unit, target, null);
  } else if (action.type === 'heal') {
    const target = byId(action.targetId);
    if (target?.alive) { healUnit(target, 14 + (unit.healBonus || 0), '✚ mend'); sound.heal(); log(`${unit.name} mends ${target.name}.`, unit.side === 'hero' ? 'lg-hero' : 'lg-foe'); await sleep(420); }
  } else if (action.type === 'ability') {
    const kit = [...CLASSES[unit.cls].abilities, CLASSES[unit.cls].ult];
    const ab = kit.find(a => a.id === action.abilityId);
    if (ab) await executeAbility(unit, ab, action.x, action.y);
  }
}

async function executeAttack(att, def, ability) {
  const d = dist(att, def);
  att.facing = def.x >= att.x ? 1 : -1;
  // Lunge / projectile flavour.
  if (d === 1) {
    const ox = att.px, oy = att.py;
    att.px += (def.x - att.x) * 0.34; att.py += (def.y - att.y) * 0.34;
    sound.swing(); await sleep(150);
    att.px = ox; att.py = oy;
  } else {
    sound[att.cls === 'archer' || att.kind === 'crossbow' ? 'bow' : 'fire']();
    const a = tileCenter(att.x, att.y), b = tileCenter(def.x, def.y);
    for (let i = 0; i <= 8; i++) {
      view.particles.push({ x: a.cx + (b.cx - a.cx) * i / 8, y: a.cy - 18 + (b.cy - a.cy) * i / 8 - Math.sin(i / 8 * Math.PI) * 26,
        vx: 0, vy: 0, size: 3.4, color: ability ? '#c792ff' : '#ffe9a0', life: 0.3, maxLife: 0.3 });
      await sleep(24);
    }
  }
  const f = forecast(S, att, def, ability);
  const roll = rng() * 100;
  if (roll > f.hit) {
    floater(def.x, def.y, 'MISS', '#c9d4e0', 20); sound.miss();
    const why = f.notes.find(n => n.includes('cover') || n.includes('veil') || n.includes('Phased') || n.includes('Fog') || n.includes('Rain') || n.includes('Night') || n.includes('Dusk')) || 'the blow goes wide';
    log(`${att.name} misses ${def.name} (${f.hit}% — ${why}).`, att.side === 'hero' ? 'lg-hero' : 'lg-foe');
    if (att.side === 'hero') S.chain = 0;
    gainEnergy(att, 6); gainEnergy(def, 8);
    await sleep(380);
    return { hit: false };
  }
  const crit = rng() * 100 < f.crit;
  let dmg = crit ? Math.round(f.dmg * 1.6) : f.dmg;
  if (ability?.execute && def.hp <= def.maxhp * 0.35) dmg = Math.max(dmg, def.hp + def.shield);
  def.flash = 1; view.shake = crit ? 9 : 4;
  sound[crit ? 'crit' : 'hit']();
  burst(def.x, def.y, crit ? '#ffd75e' : '#ff8a6b', crit ? 26 : 15, crit ? 190 : 130);
  floater(def.x, def.y, crit ? `CRIT ${dmg}!` : `${dmg}`, crit ? '#ffd75e' : '#ffffff', crit ? 27 : 22);
  log(`${att.name} ${ability ? 'uses ' + ability.name + ' on' : 'hits'} ${def.name} for ${dmg}${crit ? ' (CRITICAL)' : ''}.`,
    att.side === 'hero' ? 'lg-hero' : 'lg-foe');
  if (att.side === 'hero') { S.chain++; if (S.chain >= 3) toast(`🔥 Combo ×${S.chain}`); }
  gainEnergy(att, 14); gainEnergy(def, 10);
  await applyDamage(att, def, dmg, { ability });
  if (ability?.status && def.alive) applyStatus(def, ability.status);
  if (ability?.push && def.alive) await shove(att, def, ability.push);
  if (ability?.pull && def.alive) await shove(def, att, -ability.pull, true);
  // Counterattack, if the defender survived and can reach.
  if (def.alive && att.alive && f.counter && !ability?.noCounter) {
    await sleep(300);
    const cRoll = rng() * 100;
    att.facing = def.x >= att.x ? 1 : -1;
    if (cRoll <= f.counter.hit) {
      floater(att.x, att.y, `↩ ${f.counter.dmg}`, '#ffb0a0', 19); sound.hit();
      burst(att.x, att.y, '#ffb0a0', 12);
      log(`${def.name} counters ${att.name} for ${f.counter.dmg}.`, def.side === 'hero' ? 'lg-hero' : 'lg-foe');
      gainEnergy(def, 8);
      await applyDamage(def, att, f.counter.dmg, { counter: true });
    } else {
      floater(att.x, att.y, '↩ MISS', '#c9d4e0', 16); sound.miss();
    }
  }
  await sleep(340);
  checkObjectives();
  return { hit: true, dmg, crit };
}

async function shove(from, target, tiles, pull = false) {
  const dx = Math.sign(target.x - from.x), dy = Math.sign(target.y - from.y);
  const stepX = pull ? -dx : dx, stepY = pull ? -dy : dy;
  for (let i = 0; i < Math.abs(tiles); i++) {
    const nx = target.x + stepX, ny = target.y + stepY;
    if (nx < 0 || ny < 0 || nx >= 14 || ny >= 10) break;
    if (S.grid[ny][nx] === 'B') { await explodeBarrel(nx, ny); break; }
    if (unitAt(S, nx, ny) || terrainAt(S, nx, ny).cost > 50) {
      floater(target.x, target.y, '💥 slammed', '#ffb0a0', 16);
      await applyDamage(from, target, 4, { label: 'slam' });
      break;
    }
    target.x = nx; target.y = ny; target.px = nx; target.py = ny;
    burst(nx, ny, 'rgba(210,200,180,0.9)', 6, 70);
    await sleep(160);
  }
}

function applyStatus(unit, [name, turns]) {
  if (unit.boss && (name === 'stun' || name === 'root')) turns = 1;
  unit.status[name] = Math.max(unit.status[name] || 0, turns);
  const label = STATUS_INFO[name]?.[0] || name;
  floater(unit.x, unit.y, label, STATUS_INFO[name]?.[1] === 'buff' ? '#8fe388' : '#ff9ecb', 16);
  if (STATUS_INFO[name]?.[1] === 'buff') sound.buff(); else sound.debuff();
}
function gainEnergy(unit, amount) {
  if (unit.side !== 'hero' || unit.escort) return;
  const was = unit.energy;
  unit.energy = clamp(unit.energy + amount, 0, 100);
  if (was < 100 && unit.energy >= 100) { floater(unit.x, unit.y, '★ ULTIMATE READY', '#ffd75e', 17); sound.levelup(); }
}
function healUnit(unit, amount, label = '✚') {
  const healed = Math.min(amount, unit.maxhp - unit.hp);
  unit.hp += healed;
  floater(unit.x, unit.y, `${label} +${healed}`, '#8fe388', 19);
  burst(unit.x, unit.y, '#8fe388', 12, 80);
  return healed;
}

async function applyDamage(source, target, amount, opts = {}) {
  if (!target.alive) return;
  let remaining = amount;
  if (target.shield > 0 && !opts.ignoreShield) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed; remaining -= absorbed;
    if (absorbed) floater(target.x, target.y, `⛨ −${absorbed}`, '#a8dcff', 15);
  }
  target.hp -= remaining;
  if (opts.label && !opts.silent) floater(target.x, target.y, `${opts.label} −${amount}`, '#ffb0a0', 16);
  if (opts.silent) floater(target.x, target.y, `${opts.label} −${amount}`, '#ffb0a0', 16);
  target.morale = clamp(target.morale - (remaining >= 12 ? 1 : 0), -3, 3);
  updatePanels();
  await sleep(120);
  if (target.hp <= 0) await killUnit(source, target);
}

async function killUnit(source, target) {
  target.hp = 0; target.alive = false;
  burst(target.x, target.y, target.side === 'hero' ? '#57b7ff' : '#ff8a3c', 34, 200);
  floater(target.x, target.y, target.boss ? '☠ BOSS SLAIN' : '☠', '#ffd75e', target.boss ? 26 : 22);
  sound.death(); view.shake = Math.max(view.shake, target.boss ? 16 : 6);
  log(`${target.name} has fallen!`, target.side === 'hero' ? 'lg-foe' : 'lg-hero');
  if (target.side === 'hero' && !target.escort) {
    S.heroesDown++;
    for (const h of living(S, 'hero')) h.morale = clamp(h.morale - 1, -3, 3);
    toast(`💔 ${target.name} is down!`);
  }
  if (target.side === 'foe') {
    campaign.kills++;
    for (const h of living(S, 'hero')) { h.morale = clamp(h.morale + (target.boss ? 2 : 0), -3, 3); gainEnergy(h, target.boss ? 30 : 4); }
    if (source?.side === 'hero' && source.rosterId) awardXp(source, target.xp || 30);
    else for (const h of living(S, 'hero').filter(u => u.rosterId)) awardXp(h, Math.round((target.xp || 30) / 3));
    if (rng() < 0.16 && !target.boss) dropLoot(target);
    if (target.explodes) {
      await sleep(260);
      toast('💥 The imp bursts!');
      await explodeAt(target.x, target.y, 11, target);
    }
  }
  updatePanels();
  checkObjectives();
}
function awardXp(heroUnit, amount) {
  const r = campaign.roster.find(x => x.id === heroUnit.rosterId);
  if (!r) return;
  r.xp += amount;
  const need = r.level * 100;
  if (r.xp >= need) {
    r.xp -= need; r.level++;
    pendingPerks.push(r.id);
    floater(heroUnit.x, heroUnit.y, `⬆ LEVEL ${r.level}`, '#ffd75e', 20);
    sound.levelup();
    log(`${r.name} reaches level ${r.level}! A perk awaits after the battle.`, 'lg-sys');
  }
}
function dropLoot(fromUnit) {
  const fitting = LOOT.filter(l => !campaign.lootFound.includes(l.name));
  if (!fitting.length) return;
  const item = fitting[Math.floor(rng() * fitting.length)];
  const candidates = campaign.roster.filter(r => item.for.includes(r.cls));
  const owner = candidates.sort((a, b) => a.loot.length - b.loot.length)[0] || campaign.roster[0];
  owner.loot.push(item.name); campaign.lootFound.push(item.name);
  for (const [stat, v] of Object.entries(item)) if (stat in owner.bonus) owner.bonus[stat] += v;
  floater(fromUnit.x, fromUnit.y, `${item.icon} ${item.name}`, '#ffd75e', 16);
  log(`Loot: ${item.name} → ${owner.name}.`, 'lg-sys');
  sound.levelup();
}
async function explodeBarrel(x, y) {
  if (S.grid[y][x] !== 'B') return;
  S.grid[y][x] = '.';
  toast('💥 Powder barrel!');
  await explodeAt(x, y, 16, null);
}
async function explodeAt(cx, cy, dmg, source) {
  sound.explosion(); view.shake = 15;
  burst(cx, cy, '#ff8a3c', 46, 260); burst(cx, cy, '#ffd75e', 26, 180);
  for (const p of aoeTiles(cx, cy, 1)) {
    const victim = unitAt(S, p.x, p.y);
    if (victim && victim !== source) await applyDamage(source, victim, dmg, { label: '💥 blast' });
    if (S.grid[p.y][p.x] === 'B' && !(p.x === cx && p.y === cy)) await explodeBarrel(p.x, p.y);
    if (S.grid[p.y][p.x] === 'T' && rng() < 0.5) S.grid[p.y][p.x] = 'F';
  }
  await sleep(420);
  checkObjectives();
}

// ---------- abilities ----------
async function executeAbility(unit, ab, tx, ty) {
  const isUlt = CLASSES[unit.cls]?.ult.id === ab.id;
  if (isUlt) unit.energy = 0; else unit.cds[ab.id] = ab.cd + 1;
  unit.facing = tx >= unit.x ? 1 : -1;
  log(`${unit.name} uses ${ab.icon} ${ab.name}!`, 'lg-hero');
  if (isUlt) { toast(`★ ${ab.name}`); view.shake = Math.max(view.shake, 8); }
  const targetUnit = unitAt(S, tx, ty);
  const finish = async () => { await sleep(360); updatePanels(); checkObjectives(); };

  if (ab.blink) {
    burst(unit.x, unit.y, '#c792ff', 24); sound.frost();
    unit.x = tx; unit.y = ty; unit.px = tx; unit.py = ty; unit.moved = true;
    burst(tx, ty, '#c792ff', 24);
    return finish();
  }
  if (ab.summon) {
    const e = ENEMIES[ab.summon];
    const wolf = { id: 'summon' + (++uid), name: e.name, kind: ab.summon, cls: null, side: 'hero',
      icon: e.icon, color: e.color, x: tx, y: ty, px: tx, py: ty, facing: 1, hp: e.hp, maxhp: e.hp,
      atk: e.atk, def: e.def, spd: e.spd, mov: e.mov, rng: [...e.rng], hit: e.hit, crit: e.crit,
      pack: true, energy: 0, shield: 0, morale: 2, status: {}, cds: {}, alive: true, flash: 0 };
    S.units.push(wolf); S.order.push(wolf.id);
    burst(tx, ty, '#bfe8ff', 36, 170); sound.buff(); toast('🐺 The pack answers!');
    return finish();
  }
  if (ab.healAll) {
    sound.heal();
    for (const h of living(S, 'hero')) {
      healUnit(h, ab.healAll + (unit.healBonus || 0), '🌅');
      if (ab.cleanseAll) for (const s of ['burn', 'poison', 'slow', 'root', 'stun']) delete h.status[s];
    }
    return finish();
  }
  if (ab.target === 'self' && !ab.selfAoe) {
    if (ab.shield) { unit.shield += ab.shield; floater(unit.x, unit.y, `⛨ shield ${unit.shield}`, '#a8dcff', 18); }
    if (ab.taunt) { unit.status.taunt = 2; toast('⚑ Bram taunts the pack!'); }
    if (ab.status) applyStatus(unit, ab.status);
    sound.buff(); burst(unit.x, unit.y, unit.color, 20, 110);
    return finish();
  }
  if (ab.target === 'ally') {
    const ally = targetUnit?.side === 'hero' ? targetUnit : unit;
    if (ab.heal) { healUnit(ally, ab.heal + (unit.healBonus || 0), ab.icon); sound.heal(); }
    if (ab.cleanse) for (const s of ['burn', 'poison', 'slow', 'root', 'stun']) delete ally.status[s];
    if (ab.status) applyStatus(ally, ab.status);
    return finish();
  }
  if (ab.dash && ab.target === 'foe' && targetUnit) {
    // Charge: land beside the target, then strike.
    const spot = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: targetUnit.x + dx, y: targetUnit.y + dy }))
      .filter(p => p.x >= 0 && p.y >= 0 && p.x < 14 && p.y < 10 && !unitAt(S, p.x, p.y) && terrainAt(S, p.x, p.y).cost < 50)
      .sort((a, b) => dist(unit, a) - dist(unit, b))[0];
    if (spot) { burst(unit.x, unit.y, '#ffd75e', 14); unit.x = spot.x; unit.y = spot.y; unit.px = spot.x; unit.py = spot.y; unit.moved = true; }
    await executeAttack(unit, targetUnit, { ...ab, noCounter: false });
    return finish();
  }
  if (ab.dash && ab.target === 'tile') { // Skyfall leap
    burst(unit.x, unit.y, '#ffb066', 18);
    unit.x = tx; unit.y = ty; unit.px = tx; unit.py = ty; unit.moved = true;
    sound.explosion(); view.shake = 10;
  }
  if (ab.selfAoe || (ab.aoe && ab.target === 'tile')) {
    const cx = ab.selfAoe ? unit.x : tx, cy = ab.selfAoe ? unit.y : ty;
    sound[ab.id.includes('frost') ? 'frost' : 'fire']();
    view.shake = Math.max(view.shake, isUlt ? 13 : 7);
    for (const p of aoeTiles(cx, cy, ab.aoe)) burst(p.x, p.y, ab.id.includes('frost') ? '#a8dcff' : '#ff8a3c', 10, 130);
    if (S.grid[cy]?.[cx] === 'B') await explodeBarrel(cx, cy);
    const victims = aoeTiles(cx, cy, ab.aoe).map(p => unitAt(S, p.x, p.y))
      .filter(u => u && u.side !== unit.side);
    for (const victim of victims) {
      const f = forecast(S, unit, victim, ab);
      if (rng() * 100 <= f.hit) {
        const crit = rng() * 100 < f.crit;
        const dmg = crit ? Math.round(f.dmg * 1.6) : f.dmg;
        floater(victim.x, victim.y, crit ? `CRIT ${dmg}!` : `${dmg}`, crit ? '#ffd75e' : '#fff', crit ? 25 : 21);
        victim.flash = 1;
        await applyDamage(unit, victim, dmg, { ability: ab });
        if (ab.status && victim.alive) applyStatus(victim, ab.status);
        if (ab.push && victim.alive) await shove(unit, victim, ab.push);
      } else { floater(victim.x, victim.y, 'MISS', '#c9d4e0', 18); sound.miss(); }
    }
    if (ab.morale) for (const h of living(S, 'hero')) h.morale = clamp(h.morale + ab.morale, -3, 3);
    if (unit.side === 'hero' && victims.length) S.chain++;
    return finish();
  }
  if (ab.target === 'foe' && targetUnit) {
    await executeAttack(unit, targetUnit, ab);
    if (ab.pierce) {
      const dx = Math.sign(targetUnit.x - unit.x), dy = Math.sign(targetUnit.y - unit.y);
      const behind = unitAt(S, targetUnit.x + dx, targetUnit.y + dy);
      if (behind && behind.side !== unit.side) {
        log(`The lance pierces through to ${behind.name}!`, 'lg-hero');
        await executeAttack(unit, behind, { ...ab, dmg: 0.8, noCounter: true });
      }
    }
    return finish();
  }
  return finish();
}

// ---------- mission end, grades, perks, branching ----------
function computeGrade(won) {
  const m = S.mission;
  const heroes = living(S, 'hero').filter(u => !u.escort);
  const hpFrac = heroes.reduce((s, u) => s + u.hp / u.maxhp, 0) / 7;
  let score = 100 - Math.max(0, S.round - m.par) * 7 - S.heroesDown * 16 - Math.round((1 - hpFrac) * 22);
  if (!won) score = Math.min(score, 30);
  const grade = score >= 88 ? 'S' : score >= 72 ? 'A' : score >= 52 ? 'B' : 'C';
  return { grade, score, rounds: S.round, par: m.par, down: S.heroesDown, hpFrac };
}
async function endMission(won, reason = '') {
  if (S.over) return;
  S.over = true; screen = 'grade'; sound.intensity = 0;
  view.reach = null; view.targets = null;
  lastGrade = computeGrade(won);
  if (won) { campaign.grades.push(lastGrade.grade); sound.victory(); } else sound.defeat();
  // Consolation loot for a clean win.
  let lootLine = '';
  if (won && lastGrade.grade !== 'C') {
    const before = campaign.lootFound.length;
    dropLoot({ x: 7, y: 5 });
    if (campaign.lootFound.length > before) lootLine = `<p>🎁 Spoils: <b>${campaign.lootFound[campaign.lootFound.length - 1]}</b></p>`;
  }
  await sleep(900);
  const m = S.mission;
  const outro = won ? m.outro.map(([who, line]) => `<div class="dialog-line"><b>${who}:</b> “${line}”</div>`).join('') : '';
  showOverlay(`<div class="screen">
    <h2>${won ? '⚑ Victory' : '💔 Defeat'}</h2>
    <div class="sub">${m.title}${reason ? ' — ' + reason : ''}</div>
    <div class="grade-big">${won ? lastGrade.grade : '—'}</div>
    <div class="grade-rows">
      Rounds ${lastGrade.rounds} (par ${lastGrade.par}) · Heroes down ${lastGrade.down} · Banner strength ${Math.round(lastGrade.hpFrac * 100)}%<br>
      Campaign grades so far: ${campaign.grades.join(' · ') || '—'} · Total kills ${campaign.kills}
    </div>
    ${lootLine}
    ${outro ? `<div class="dialog-box">${outro}</div>` : ''}
    <div class="menu">
      ${won ? '<button class="primary" id="g-next">Continue the Campaign ➜</button>' : '<button class="primary" id="g-retry">Retry Mission</button>'}
      <button id="g-title">Return to Title</button>
    </div>
  </div>`);
  updatePanels();
  const advance = () => {
    if (pendingPerks.length) return showPerkChoice();
    const pos = campaign.orderPos ?? 0;
    if (pos === 1 && !campaign.branchTaken) return showBranch();
    if (pos >= 6) return showCampaignEnd();
    showBriefing(pos + 1);
  };
  if (won) $('g-next').onclick = () => { sound.select(); advance(); };
  else $('g-retry').onclick = () => { sound.select(); pendingPerks = []; showBriefing(campaign.orderPos ?? 0); };
  $('g-title').onclick = () => showTitle();
  if (autoPlay && won) setTimeout(() => $('g-next')?.click(), 1100);
}
function showPerkChoice() {
  screen = 'perks';
  const rosterId = pendingPerks[0];
  const r = campaign.roster.find(x => x.id === rosterId);
  const takenA = r.perks.filter(p => p.branch === PERKS[r.cls][0].branch).length;
  const takenB = r.perks.filter(p => p.branch === PERKS[r.cls][2].branch).length;
  const options = [PERKS[r.cls][takenA], PERKS[r.cls][2 + takenB]].filter(Boolean);
  showOverlay(`<div class="screen">
    <h2>⬆ ${r.name} — Level ${r.level}</h2>
    <p>Choose a perk. Two roads run through every hero; the banner needs both kinds of courage.</p>
    <div class="choice-row">
      ${options.map((p, i) => `<div class="choice-card" data-perk="${i}">
        <h3>${p.branch}: ${p.name}</h3><p>${p.desc}</p>
        <p style="color:#c9b48c">Current: ${r.perks.map(x => x.name).join(', ') || 'no perks yet'}</p></div>`).join('')}
    </div>
  </div>`);
  document.querySelectorAll('[data-perk]').forEach(card => {
    card.onclick = () => {
      const perk = options[Number(card.dataset.perk)];
      r.perks.push(perk);
      for (const [stat, v] of Object.entries(perk)) if (stat in r.bonus) r.bonus[stat] += v;
      pendingPerks.shift();
      sound.levelup();
      log(`${r.name} learns ${perk.name}.`, 'lg-sys');
      if (pendingPerks.length) showPerkChoice();
      else {
        const pos = campaign.orderPos ?? 0;
        if (pos === 1 && !campaign.branchTaken) showBranch();
        else if (pos >= 6) showCampaignEnd();
        else showBriefing(pos + 1);
      }
    };
  });
  if (autoPlay) setTimeout(() => document.querySelector('[data-perk="0"]')?.click(), 700);
}
function showBranch() {
  screen = 'branch';
  const a = MISSIONS[2], b = MISSIONS[3];
  showOverlay(`<div class="screen">
    <h2>The Road Forks</h2>
    <p>The valley is rallied, but two roads lead north and the ash waits on both. Choose one — the other story goes untold.</p>
    <div class="choice-row">
      <div class="choice-card" id="br-a"><h3>🌫 ${a.title}</h3><p>${a.branch}</p><p>${a.brief}</p></div>
      <div class="choice-card" id="br-b"><h3>🌙 ${b.title}</h3><p>${b.branch}</p><p>${b.brief}</p></div>
    </div>
  </div>`);
  $('br-a').onclick = () => { campaign.branchTaken = 'escort'; sound.select(); showBriefing(2); };
  $('br-b').onclick = () => { campaign.branchTaken = 'relic'; sound.select(); showBriefing(2); };
  if (autoPlay) setTimeout(() => $('br-a')?.click(), 800);
}
function showCampaignEnd() {
  screen = 'end'; campaign.finished = true;
  const points = campaign.grades.reduce((s, g) => s + ({ S: 4, A: 3, B: 2, C: 1 }[g] || 0), 0);
  const avg = points / Math.max(1, campaign.grades.length);
  const final = avg >= 3.6 ? 'S' : avg >= 2.8 ? 'A' : avg >= 1.9 ? 'B' : 'C';
  const roster = campaign.roster.map(r =>
    `<div class="roster-chip"><b>${CLASSES[r.cls].icon} ${r.name}</b> Lv${r.level} · ${r.perks.map(p => p.name).join(', ') || '—'}${r.loot.length ? '<br>' + r.loot.join(', ') : ''}</div>`).join('');
  showOverlay(`<div class="screen">
    <h2>🌅 The Ashfall Ends</h2>
    <div class="grade-big">${final}</div>
    <p>Campaign grade <b>${final}</b> — mission grades ${campaign.grades.join(' · ')}, ${campaign.kills} foes felled,
    road taken: ${campaign.branchTaken === 'relic' ? 'the Ruin Court' : 'the Mire Road'}.
    The seven who carried the banner are sung of in the valley still.</p>
    <div class="roster-row">${roster}</div>
    <div class="menu">
      <button class="primary" id="e-ng">New Game+ (harder ash)</button>
      <button id="e-title">Return to Title</button>
    </div>
  </div>`);
  sound.victory();
  $('e-ng').onclick = () => { campaign.difficulty++; startCampaign(autoPlay); };
  $('e-title').onclick = () => showTitle();
}
function setTutorial(step) {
  S.tutorialStep = step;
  const texts = [
    '<b>Tutorial:</b> Units act in initiative order (top bar). When a hero glows gold, blue tiles are their move.',
    '<b>Tutorial:</b> Hover a red foe to read the <b>damage forecast</b> — hit %, damage, crit and counter. Click to strike.',
    '<b>Tutorial:</b> Forest = cover, high ground = bonus, barrels explode. Abilities sit in the right panel; ★ ultimates charge as you fight.',
  ];
  const el = $('tutorial');
  if (step < texts.length) { el.innerHTML = texts[step]; el.style.display = 'block'; }
  else el.style.display = 'none';
}

// ---------- HUD panels ----------
function updatePanels() {
  if (!S) return;
  // Initiative bar
  const order = S.order.length ? S.order : S.units.filter(u => u.alive).sort((a, b) => b.spd - a.spd).map(u => u.id);
  $('turn-order').innerHTML = order.map((id, i) => {
    const u = byId(id); if (!u) return '';
    const cls = ['to-chip', u.side, id === S.activeId ? 'now' : '', i < S.turnIdx && S.order.length ? 'done' : '', u.alive ? '' : 'done'].join(' ');
    return `<div class="${cls}" title="${u.name} — SPD ${u.spd}">${u.icon}<small>${u.name.split(' ')[0]}</small>
      <span class="to-hp"><i style="width:${Math.max(0, u.hp / u.maxhp * 100)}%"></i></span></div>`;
  }).join('');
  const obj = S.mission.objective;
  const progress = obj.kind === 'hold' || obj.kind === 'capture' ? `Held ${S.holdCount}/${obj.turns} rounds`
    : obj.kind === 'survive' ? `Round ${S.round}/${obj.turns}`
    : obj.kind === 'escort' ? 'Elder Sarn must reach the green gate'
    : `${living(S, 'foe').length} foes remain`;
  $('objective-card').innerHTML = `<div class="card-title">Objective · Round ${S.round}</div>
    <div class="obj-name">⚑ ${obj.text}</div>
    <div class="obj-meta">${progress} · ${WEATHER[S.mission.weather].name} · ${TIMES[S.mission.time].name}${S.chain >= 2 ? ` · 🔥 combo ×${S.chain}` : ''}</div>`;
  const focus = (view.hover && unitAt(S, view.hover.x, view.hover.y)) || activeUnit() || living(S, 'hero')[0];
  if (focus) renderUnitCard(focus);
  renderActionBar();
  drawMinimap($('minimap').getContext('2d'), S);
}
function renderUnitCard(u) {
  const clsName = u.cls ? `${CLASSES[u.cls].name} · Lv${u.level}` : u.boss ? 'BOSS' : (u.role || 'ally');
  const status = Object.keys(u.status).filter(s => u.status[s] > 0)
    .map(s => `<span class="pill ${STATUS_INFO[s]?.[1] || 'debuff'}">${STATUS_INFO[s]?.[0] || s} ${u.status[s]}</span>`).join('');
  $('unit-card').innerHTML = `
    <div class="unit-head">
      <div class="unit-face" style="background:${u.color}33;border-color:${u.color}">${u.icon}</div>
      <div><div class="unit-name">${u.name}</div><div class="unit-class">${clsName}${u.shield ? ` · ⛨ shield ${u.shield}` : ''}${u.morale ? ` · morale ${u.morale > 0 ? '+' : ''}${u.morale}` : ''}</div></div>
    </div>
    <div class="hpbar ${u.hp / u.maxhp < 0.3 ? 'low' : ''}"><i style="width:${Math.max(0, u.hp / u.maxhp * 100)}%"></i><span>HP ${Math.ceil(u.hp)} / ${u.maxhp}</span></div>
    ${u.side === 'hero' && !u.escort ? `<div class="enbar"><i style="width:${u.energy}%"></i></div>` : ''}
    <div class="stat-grid">
      <span>ATK <b>${u.atk}</b></span><span>DEF <b>${u.def}</b></span><span>SPD <b>${u.spd}</b></span><span>MOV <b>${u.mov}</b></span>
      <span>RNG <b>${u.rng[0]}–${u.rng[1]}</b></span><span>HIT <b>${u.hit}</b></span><span>CRIT <b>${u.crit}%</b></span>
      <span>${u.side === 'hero' && !u.escort ? `ULT <b>${u.energy}%</b>` : `XP <b>${u.xp || 0}</b>`}</span>
    </div>
    ${status ? `<div class="status-row">${status}</div>` : ''}
    ${u.cls ? `<div style="font-size:12px;color:#c9b48c;font-style:italic;margin-top:5px">${CLASSES[u.cls].desc}</div>` : ''}`;
}
function renderForecast(att, def, ability = null) {
  const card = $('forecast-card');
  if (!att || !def || att.side === def.side) { card.classList.remove('show'); $('minimap-card').style.display = ''; return; }
  $('minimap-card').style.display = 'none'; // forecast takes the minimap's room
  const f = forecast(S, att, def, ability);
  card.innerHTML = `<div class="fc-title">⚔ ${att.name} → ${def.name}${ability ? ' · ' + ability.name : ''}</div>
    <div class="fc-grid">
      <span>Hit chance</span><b>${f.hit}%</b>
      <span>Damage</span><b>${f.dmg}${f.lethal ? ' ☠ LETHAL' : ''}</b>
      <span>Crit</span><b>${f.crit}% (×1.6)</b>
      <span>Counter</span><b>${f.counter ? `${f.counter.hit}% for ${f.counter.dmg}` : 'none'}</b>
    </div>
    ${f.notes.length ? `<div class="fc-note">${f.notes.join(' · ')}</div>` : ''}`;
  card.classList.add('show');
}
function renderActionBar() {
  const bar = $('action-bar');
  const u = activeUnit();
  if (screen !== 'battle' || !u || u.side !== 'hero' || u.escort || autoPlay || S.over) {
    bar.innerHTML = `<div class="card-title">${S?.over ? 'Battle decided' : u ? `${u.icon} ${u.name} is acting…` : 'The banner waits'}</div>
      <div style="font-size:13px;color:#c9b48c">${autoPlay ? 'Auto-battle: the banner captain commands. Press A to take over.' : 'Watch the initiative bar — your heroes glow gold on their turn.'}</div>`;
    return;
  }
  const kit = CLASSES[u.cls];
  const abBtn = (ab, isUlt) => {
    const cd = u.cds[ab.id] || 0;
    const disabled = isUlt ? u.energy < 100 : cd > 0;
    return `<button class="ability-btn ${isUlt ? 'ult' : ''} ${armedAbility?.id === ab.id ? 'armed' : ''}" data-ab="${ab.id}" ${disabled ? 'disabled' : ''}>
      <span><span class="ab-name">${ab.icon} ${ab.name}</span><span class="ab-desc">${ab.desc}</span></span>
      <span class="ab-cost">${isUlt ? (u.energy >= 100 ? '★ READY' : u.energy + '%') : cd > 0 ? 'CD ' + cd : 'RNG ' + ab.range}</span></button>`;
  };
  bar.innerHTML = `<div class="card-title">${u.icon} ${u.name} — ${u.moved ? 'moved' : 'may move'} · choose an action</div>
    ${kit.abilities.map(ab => abBtn(ab, false)).join('')}
    ${abBtn(kit.ult, true)}
    <div class="action-row">
      <button id="act-attack" class="${armedAbility === 'basic' ? 'on' : ''}">⚔ Attack (click foe)</button>
      <button id="act-wait">⏳ Wait / End Turn</button>
    </div>`;
  bar.querySelectorAll('[data-ab]').forEach(btn => btn.onclick = () => armAbility(u, btn.dataset.ab));
  $('act-attack').onclick = () => { armedAbility = armedAbility === 'basic' ? null : 'basic'; refreshTargets(u); renderActionBar(); };
  $('act-wait').onclick = () => { sound.click(); log(`${u.name} waits.`, 'lg-hero'); endHeroTurn(); };
}
function armAbility(unit, abilityId) {
  const kit = [...CLASSES[unit.cls].abilities, CLASSES[unit.cls].ult];
  const ab = kit.find(a => a.id === abilityId);
  if (!ab) return;
  sound.select();
  if (ab.target === 'self' && !ab.selfAoe) { // instant self abilities
    busy = true;
    executeAbility(unit, ab, unit.x, unit.y).then(() => { busy = false; endHeroTurn(); });
    return;
  }
  armedAbility = armedAbility?.id === ab.id ? null : ab;
  refreshTargets(unit);
  renderActionBar();
}
function refreshTargets(unit) {
  view.targets = null;
  if (!armedAbility) return;
  if (armedAbility === 'basic') {
    view.targets = living(S, 'foe').filter(f => { const d = dist(unit, f); return d >= unit.rng[0] && d <= unit.rng[1] && (d === 1 || hasLineOfSight(S, unit, f)); })
      .map(f => ({ x: f.x, y: f.y }));
    // Barrels in range are targets too.
    for (let y = 0; y < 10; y++) for (let x = 0; x < 14; x++)
      if (S.grid[y][x] === 'B') { const d = Math.abs(x - unit.x) + Math.abs(y - unit.y); if (d >= unit.rng[0] && d <= unit.rng[1]) view.targets.push({ x, y }); }
    view.targetColor = 'rgba(255,80,60,0.32)'; view.targetStroke = 'rgba(255,120,90,0.95)';
    return;
  }
  const ab = armedAbility;
  const minR = ab.target === 'tile' && ab.blink ? 1 : 0;
  view.targets = targetTiles(S, unit, ab.range, minR).filter(p => {
    if (ab.target === 'foe') { const t = unitAt(S, p.x, p.y); return t && t.side === 'foe'; }
    if (ab.target === 'ally') { const t = unitAt(S, p.x, p.y); return t && t.side === 'hero'; }
    if (ab.blink || ab.summon || ab.dash) return !unitAt(S, p.x, p.y) && terrainAt(S, p.x, p.y).cost < 50;
    return true;
  });
  const friendly = ab.target === 'ally' || ab.heal;
  view.targetColor = friendly ? 'rgba(110,255,150,0.30)' : 'rgba(199,146,255,0.34)';
  view.targetStroke = friendly ? 'rgba(140,255,170,0.95)' : 'rgba(215,170,255,0.95)';
}

// ---------- input ----------
function tileFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  const px = (e.clientX - rect.left) * (880 / rect.width);
  const py = (e.clientY - rect.top) * (640 / rect.height);
  const x = Math.floor((px - OX) / TILE), y = Math.floor((py - OY) / TILE);
  return x >= 0 && y >= 0 && x < 14 && y < 10 ? { x, y } : null;
}
async function handleTileClick(tile) {
  if (screen !== 'battle' || busy || paused || autoPlay || !tile) return;
  const unit = activeUnit();
  if (!unit || unit.side !== 'hero' || unit.escort) return;
  sound.ensure();
  const clicked = unitAt(S, tile.x, tile.y);
  // Armed ability resolution.
  if (armedAbility && armedAbility !== 'basic') {
    const ab = armedAbility;
    const valid = view.targets?.some(p => p.x === tile.x && p.y === tile.y);
    if (valid) {
      busy = true; armedAbility = null; view.targets = null;
      await executeAbility(unit, ab, tile.x, tile.y);
      busy = false; if (!S.over) endHeroTurn();
      return;
    }
    armedAbility = null; view.targets = null; renderActionBar(); return;
  }
  // Basic attack on a foe (or barrel) in range.
  if (clicked && clicked.side === 'foe') {
    const d = dist(unit, clicked);
    if (d >= unit.rng[0] && d <= unit.rng[1] && (d === 1 || hasLineOfSight(S, unit, clicked))) {
      busy = true; view.reach = null;
      if (S.nodeIdx === 0) setTutorial(3);
      await executeAttack(unit, clicked, null);
      busy = false; if (!S.over) endHeroTurn();
      return;
    }
    floater(tile.x, tile.y, d < unit.rng[0] ? 'too close!' : 'out of range', '#ffb0a0', 16);
    sound.miss(); return;
  }
  if (S.grid[tile.y][tile.x] === 'B') {
    const d = Math.abs(tile.x - unit.x) + Math.abs(tile.y - unit.y);
    if (d >= unit.rng[0] && d <= unit.rng[1]) {
      busy = true; view.reach = null;
      log(`${unit.name} shoots the powder barrel!`, 'lg-hero');
      await explodeBarrel(tile.x, tile.y);
      busy = false; if (!S.over) endHeroTurn();
      return;
    }
  }
  // Movement.
  if (!unit.moved && view.reach?.has(key(tile.x, tile.y)) && !(tile.x === unit.x && tile.y === unit.y)) {
    busy = true;
    await moveUnit(unit, tile.x, tile.y);
    busy = false;
    if (S.nodeIdx === 0 && S.tutorialStep === 0) setTutorial(1);
    refreshHeroOptions(unit);
    // Stepping on a trap/fire resolves at next turn start; stepping to the gate wins now.
    checkObjectives();
    return;
  }
  if (clicked?.side === 'hero') { renderUnitCard(clicked); sound.click(); }
}
canvas.addEventListener('pointermove', e => {
  const tile = tileFromEvent(e);
  view.hover = tile; view.cursor = tile || view.cursor;
  if (!S || screen !== 'battle') return;
  const unit = activeUnit();
  if (unit && !unit.moved && view.reach && tile && view.reach.has(key(tile.x, tile.y)))
    view.path = pathTo(view.reach, tile.x, tile.y);
  else view.path = null;
  const hovered = tile && unitAt(S, tile.x, tile.y);
  if (hovered) renderUnitCard(hovered);
  if (unit?.side === 'hero' && hovered?.side === 'foe')
    renderForecast(unit, hovered, armedAbility && armedAbility !== 'basic' ? armedAbility : null);
  else { $('forecast-card').classList.remove('show'); $('minimap-card').style.display = ''; }
});
canvas.addEventListener('pointerdown', e => { sound.ensure(); handleTileClick(tileFromEvent(e)); });
document.addEventListener('keydown', e => {
  sound.ensure();
  const k = e.key.toLowerCase();
  if (k === 'm') return toggleMute();
  if (k === 'h') return showHelp();
  if (k === 'escape') { if (paused) { paused = false; hideOverlay(); } else showPause(); return; }
  if (screen !== 'battle') return;
  if (k === 'a') return toggleAuto();
  const moves = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0], w: [0, -1], s: [0, 1], a2: [-1, 0], d: [1, 0] };
  if (moves[k]) {
    const [dx, dy] = moves[k];
    view.cursor = { x: clamp(view.cursor.x + dx, 0, 13), y: clamp(view.cursor.y + dy, 0, 9) };
    view.hover = view.cursor;
    const unit = activeUnit();
    if (unit && !unit.moved && view.reach?.has(key(view.cursor.x, view.cursor.y)))
      view.path = pathTo(view.reach, view.cursor.x, view.cursor.y);
    const hovered = unitAt(S, view.cursor.x, view.cursor.y);
    if (unit?.side === 'hero' && hovered?.side === 'foe') renderForecast(unit, hovered, null);
    e.preventDefault(); return;
  }
  if (k === 'enter') return handleTileClick(view.cursor);
  const unit = activeUnit();
  if (unit?.side === 'hero' && !autoPlay) {
    if (k === ' ') { e.preventDefault(); log(`${unit.name} waits.`, 'lg-hero'); endHeroTurn(); }
    if (['1', '2', '3', '4'].includes(k)) {
      const kit = [...CLASSES[unit.cls].abilities, CLASSES[unit.cls].ult];
      const ab = kit[Number(k) - 1];
      if (ab && !(unit.cds[ab.id] > 0) && !(Number(k) === 4 && unit.energy < 100)) armAbility(unit, ab.id);
    }
  }
});
function toggleMute() {
  sound.ensure(); sound.setMuted(!sound.muted);
  $('btn-mute').textContent = sound.muted ? '✕' : '♪';
  $('btn-mute').classList.toggle('on', sound.muted);
}
function toggleAuto() {
  autoPlay = !autoPlay;
  $('btn-auto').classList.toggle('on', autoPlay);
  toast(autoPlay ? '🤖 Auto-battle ON' : '⚑ You command');
  if (autoPlay && heroTurnResolve) { const u = activeUnit(); endHeroTurn(); if (u) aiTurn(u).then(() => {}); }
  updatePanels();
}
$('btn-auto').onclick = () => { sound.ensure(); toggleAuto(); };
$('btn-mute').onclick = toggleMute;
$('btn-help').onclick = () => { sound.ensure(); showHelp(); };
$('btn-pause').onclick = () => { sound.ensure(); paused ? (paused = false, hideOverlay()) : showPause(); };
$('btn-speed').onclick = () => {
  speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
  $('btn-speed').textContent = speed + '×';
  toast('Speed ' + speed + '×');
};

// ---------- render loop ----------
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000); lastFrame = now;
  for (const p of view.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt; }
  view.particles = view.particles.filter(p => p.life > 0);
  for (const f of view.floaters) { f.y -= 34 * dt; f.life -= dt; }
  view.floaters = view.floaters.filter(f => f.life > 0);
  if (view.shake > 0) view.shake = Math.max(0, view.shake - dt * 34);
  if (S) {
    for (const u of S.units) if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 3.2);
    drawBoard(ctx, S, view, now);
  }
  requestAnimationFrame(frame);
}

// ---------- deterministic staging for screenshots & smoke tests ----------
function stageShot(kind) {
  campaign.roster = freshRoster();
  if (kind === 'title') { stageMission(0, true); showTitle(); return; }
  if (kind === 'battle' || kind === 'forecast') {
    campaign.missionIndex = 0; campaign.orderPos = 0;
    stageMission(0); screen = 'battle'; hideOverlay();
    S.round = 2; S.chain = 2;
    // Mid-battle tableau: heroes across the ford, foes wounded, Bram taunting.
    const place = { bram: [8, 4], sella: [6, 3], ivo: [6, 5], mira: [5, 4], nix: [9, 3], corin: [8, 5], wren: [5, 6] };
    for (const u of S.units) if (place[u.rosterId]) { const [x, y] = place[u.rosterId]; u.x = x; u.y = y; u.px = x; u.py = y; }
    const bram = S.units.find(u => u.rosterId === 'bram');
    bram.status.taunt = 2; bram.shield = 9; bram.energy = 100;
    const sella = S.units.find(u => u.rosterId === 'sella'); sella.energy = 72;
    const foes = living(S, 'foe');
    foes[0].hp = 9; foes[1].status.burn = 2; foes[3].hp = 21;
    S.order = [...S.units].sort((a, b) => b.spd - a.spd).map(u => u.id);
    S.activeId = sella.id; S.turnIdx = S.order.indexOf(sella.id);
    view.reach = reachableTiles(S, sella);
    const crossbow = foes.find(f => f.kind === 'crossbow');
    view.hover = { x: crossbow.x, y: crossbow.y }; view.cursor = view.hover;
    renderForecast(sella, crossbow, CLASSES.archer.abilities[0]);
    log('Sella lines up an Aimed Shot on the Crossbow Raider.', 'lg-hero');
    log('Bram holds the ford under his Bulwark Oath.', 'lg-hero');
    if (kind === 'battle') { $('forecast-card').classList.remove('show'); $('minimap-card').style.display = ''; view.hover = { x: 8, y: 4 }; }
    setTutorial(1);
    updatePanels();
    if (kind === 'forecast') renderForecast(sella, crossbow, CLASSES.archer.abilities[0]);
    return;
  }
  if (kind === 'boss') {
    campaign.missionIndex = 7; campaign.orderPos = 6;
    campaign.roster.forEach((r, i) => { r.level = 4; r.bonus.atk += 2; r.bonus.hp += 10; });
    stageMission(7); screen = 'battle'; hideOverlay();
    S.round = 4; S.chain = 3;
    const place = { bram: [6, 5], sella: [4, 6], ivo: [5, 7], mira: [7, 7], nix: [8, 5], corin: [7, 5], wren: [9, 7] };
    for (const u of S.units) if (place[u.rosterId]) { const [x, y] = place[u.rosterId]; u.x = x; u.y = y; u.px = x; u.py = y; }
    const vex = S.units.find(u => u.kind === 'vex');
    vex.hp = Math.round(vex.maxhp * 0.62);
    const ivo = S.units.find(u => u.rosterId === 'ivo'); ivo.energy = 100;
    const bram = S.units.find(u => u.rosterId === 'bram'); bram.hp = 31; bram.status.bless = 2;
    S.telegraph = bossTelegraph(S, vex); S.telegraphFrom = vex.id;
    S.order = [...S.units].sort((a, b) => b.spd - a.spd).map(u => u.id);
    S.activeId = ivo.id; S.turnIdx = S.order.indexOf(ivo.id);
    view.reach = reachableTiles(S, ivo);
    view.hover = { x: vex.x, y: vex.y }; view.cursor = view.hover;
    log('Ashmother Vex telegraphs a firestorm — leave the red tiles!', 'lg-foe');
    log('Ivo\u2019s Falling Star is ready. ★', 'lg-hero');
    updatePanels();
    renderForecast(ivo, vex, CLASSES.mage.ult);
    return;
  }
  showTitle();
}

// Debug/testing surface: lets a headless smoke test drive a real auto-battle to victory.
window.__ashfall = {
  version: '2.0.0',
  state: () => ({ screen, round: S?.round, over: !!S?.over, mission: S?.mission?.id,
    active: activeUnit()?.name, turnIdx: S?.turnIdx, busy,
    heroesAlive: S ? living(S, 'hero').length : 0, foesAlive: S ? living(S, 'foe').length : 0,
    grades: [...campaign.grades], autoPlay,
    logTail: [...document.querySelectorAll('#log div')].slice(-3).map(d => d.textContent) }),
  startAuto: () => { sound.ensure(); speed = 6; $('btn-speed').textContent = '6×'; startCampaign(true); },
  setSpeed: v => { speed = v; },
};

const shot = params.get('shot');
if (shot) stageShot(shot); else showTitle();
requestAnimationFrame(frame);
