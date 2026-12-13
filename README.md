# Emberbanner: Hold the Ford

[![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/garapan-airdrop/emberbanner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/garapan-airdrop/emberbanner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics game in the browser: five heroes hold a river ford
against the cinder host across three missions. Pure static files, no network,
no assets — every sprite is drawn procedurally on canvas and every sound is
synthesised with WebAudio.

## How to play

- Click a hero, then a **blue tile** to move (terrain costs apply: forest, hills
  and ruins cost 2; the river is impassable except at the ford).
- **Red tiles** are attack targets. Hover any foe for a **damage & hit-% forecast**
  with the reasons spelled out — forest/ruins cover, high-ground bonus, banner aura.
- Each hero also has **two abilities** (keys `1` / `2` or the panel buttons):
  shield slam with knockback, rally cry, ember volley, piercing shot, impale,
  ford guard shields, lantern heal, ember blessing, ember nova, spark dash.
- `E` ends your turn; the enemy AI then moves — raiders charge, bowmen and hexers
  pick off your weakest hero, brutes block the ford, and the boss **Karg the Ashen**
  novas when surrounded.
- Keyboard: WASD/arrows move the grid cursor, Enter selects/confirms, Tab cycles
  heroes, Esc pauses (or cancels targeting), M mutes.

## Missions

1. **First Crossing** — rout every raider crossing the ford.
2. **Hold the Ford** — survive 5 rounds with the banner standing.
3. **Karg the Ashen** — slay the warlord of the cinder host.

Victory is graded S/A/B/C from rounds, damage and heroes standing, with full
battle statistics. Defeat offers an instant retry.

## Features

- 12×9 tactical grid: meadow, emberwood cover, river + ford chokepoint, high
  ground, ruins, standing stones — positioning genuinely changes the maths.
- 5 hero classes with distinct silhouettes, HP/MP, move/range/damage/speed,
  cooldowns and MP costs; 5 enemy types with visible intent.
- Turn-order bar in initiative order, phase banners, floating damage numbers,
  miss reasons in the battle log, particles, projectiles, screen shake, hit flash,
  tile-to-tile slide animation, cancel-move undo.
- Synthesised SFX (sword, bow, blast, heal, horns, victory jingle) plus a quiet
  ember-camp music loop. Deterministic with `?seed=`; `?test=1` runs a headless
  smoke test through the real rules.

## Run it

Serve `game/` with any static server and open `index.html` in desktop Chrome.
Hand in with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

Built for the make.fun turn-based tactics bounty — join via
https://make.fun/r/jjqnkn84 (referral: ?ref=jjqnkn84).
