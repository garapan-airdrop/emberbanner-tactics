# Ashfall Banner — Ember Ford Tactics

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/garapan-airdrop/emberbanner-tactics/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/garapan-airdrop/emberbanner-tactics/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics game in the browser: six heroes, initiative
order, terrain that matters, and a damage forecast that never lies.

## The campaign

1. **The Ford of Cinders** — rout the raiders holding the far bank.
2. **The Gatehouse of Bells** — seize the gold gatehouse tile across the river.
3. **The Walking Pyre** — fell Cindermaw, who shrugs off the first blow each round.

Heroes level up between missions. Lose every hero and the banner falls.

## How it plays

- Heroes and foes act in **initiative order** (top bar, fastest first).
- On a hero's turn: **move** over blue tiles (red wash = strike reach),
  then **attack**, use one of two **skills**, unleash the **★ ultimate**
  when charged, or Wait. Undo a move before you commit.
- Hovering a foe shows the **forecast**: hit %, damage, crit, terrain
  cover, flanking, and the counterattack you will eat.
- **Flanking** (ally on the far side) adds +20% damage and +10 crit.
- Forest, hills, ruins and forts soak damage and spoil aim; rivers slow
  you and expose you; forts mend whoever stands on them.
- Enemy AI plans with the same forecast you see: it focus-fires the
  wounded, takes cover, and finishes kills. Auto-battle lets the banner
  fight itself.
- Keyboard: arrows + Enter, Tab next hero, E end turn, 1–3 skills,
  Esc cancel, H help, M mute. Mouse works everywhere too.

## Run it

Static files, no build step, no network: open `game/index.html` in a
desktop browser, or serve the folder with any static HTTP server.
`main.ts` (Node 22) is the make.fun hand-in program: it copies `game/`
and `screenshots/` to the output directory and writes `dossier.json`
with the kit's vendored `buildDossier`.

Source layout: `game/js/data.js` (terrain, classes, missions),
`board.js` (movement, forecasts), `ai.js` (enemy decisions),
`render.js` (canvas painting), `audio.js` (synth sfx), `main.js`
(state machine and input).

Built for the [make.fun best turn-based tactics game bounty](https://make.fun/c/best-turn-based-tactics-game-20261213-1600?ref=jjqnkn84).
