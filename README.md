# Ashfall Banner — Ford of Cinders

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/garapan-airdrop/emberbanner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/garapan-airdrop/emberbanner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A branching turn-based tactics campaign that runs offline in a desktop browser from static files — no build step, no network, no libraries. Open `game/index.html` through any static server and play with mouse, touch or keyboard.

## The campaign

Seven heroes carry one banner through eight battlefields (seven on any road — the campaign forks after mission II):

1. **The Ford of Cinders** — rout raiders across a river ford, powder barrels included
2. **Hold the Banner Point** — hold the muster hill for 4 rounds in the rain, against waves
3. **The Mire Road** *(branch A)* — escort Elder Sarn through fog and spiders to the gate
   **Relic of the Ruin Court** *(branch B)* — seize and hold the dawn relic at night
4. **Night of Embers** — survive 6 rounds while fire spreads and imps burst
5. **Warlord Grask** — boss: summons, telegraphed cleaves, enrage at half health
6. **The Ashen Gate** — grave knights and ogres in the fog
7. **Ashmother Vex** — final boss: firestorm telegraphs, imp summons, a teleporting phase two

Every mission ends with a grade (S/A/B/C) for speed, losses and remaining strength, plus a campaign grade and New Game+.

## Systems

- **7 hero classes** (knight, archer, mage, cleric, rogue, lancer, druid), each with **3 abilities + an ultimate** charged by fighting; level-ups offer a choice between two perk branches per hero; loot drops auto-equip to a fitting hero.
- **12 enemy kinds + 2 bosses** with an AI that flanks, focuses wounded prey, keeps healers back and mending, holds archer spacing, contests objectives and hunts the escort.
- **Initiative turns** — heroes and foes interleaved by speed, shown on the turn-order bar.
- **Damage forecast** before every strike: hit %, damage, crit, counterattack, and *why* (cover, flank, high ground, fog, veil…).
- **Terrain that changes the plan**: forest/ruin cover, high ground, river + ford, swamp, burning ground that spreads, spike traps, exploding powder barrels, banner points, escape gates.
- **Weather & time** (rain, fog, ember storm; dawn, day, dusk, night) bend accuracy and sight.
- **Status & morale**: burn, poison, stun, slow, root, bless, veil, brace, regrowth, taunt; combo chains reward focus fire.
- Zones of control, counterattacks, knockback/pull, summons, reinforcements, minimap, battle chronicle, tutorial, help/pause/mute, animation speed, and an **Auto-battle** banner-captain.
- Fully synthesized WebAudio war-lute music and sound effects. Zero network requests.

## Layout

- `game/index.html` + `game/style.css` — page and war-table theme
- `game/js/data.js` — classes, enemies, mission maps, perks, loot
- `game/js/board.js` — tactics engine: movement, zones of control, forecast, status
- `game/js/ai.js` — enemy brain and boss telegraphs
- `game/js/render.js` — canvas battlefield, silhouettes, weather, juice
- `game/js/audio.js` — synthesized music and SFX
- `game/js/main.js` — campaign flow, turns, input, HUD
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the output and writes `dossier.json`
- `screenshots/` — four real renders of the game (title, battle, forecast, boss)

Hand in locally with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

## License

MIT — see `LICENSE`.

---

Built for the make.fun bounty [best-turn-based-tactics-game-20261213-1600](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?ref=jjqnkn84). Join make.fun with my referral: https://make.fun/r/jjqnkn84
