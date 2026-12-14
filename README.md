# ⚔ The Ninth Covenant

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/garapan-airdrop/emberbanner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/garapan-airdrop/emberbanner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

*Nine banners. One covenant. No surrender.*

A full turn-based tactics RPG in the browser. Eight banners burned; the ninth is yours.
Lead **10 heroes** through a **branching 14-mission campaign** — rout, defend, capture,
escort, rescue, survive and assassination objectives — make choices that echo into later
missions and **3 different endings**, then do it again in **New Game+**.

![Title screen](screenshots/title.jpg)
![Battle — the Bridge of Bells](screenshots/battle.jpg)
![Campaign map](screenshots/campaign.jpg)
![Boss fight — Meteor of the Ninth](screenshots/boss.jpg)

## ▶ How to play

Open **`game/index.html`** in any modern browser. That's it — fully offline, no build
step, no dependencies, no network calls.

1. **New Campaign** → pick difficulty (Story / Normal / Hard) and optional permadeath.
2. Follow the interactive tutorial, then choose a mission on the **Campaign Map**
   (dashed blue nodes are optional, 👑 is a boss).
3. In battle: click a hero, click a blue tile to move, click a red-outlined enemy to
   attack. Hover anything for a damage forecast. Keys: `1–3` abilities, `4` ultimate,
   `E` end turn, `A` auto-battle, `Tab` next hero, arrows + `Enter` for keyboard play.
   Mouse, keyboard and touch all work.
4. Between missions, visit the **Stronghold**: equip loot, shop, craft, forge,
   upgrade six facilities, treat the injured, and choose branching perks on level-up.
5. Progress auto-saves to `localStorage`; export/import a save code in Settings.

Headless dossier (deterministic campaign simulation):

```sh
node main.ts
```

## ✨ Features

**Campaign**
- 14 missions on a branching node map, 5 optional, 8 objective types
  (rout / defend / capture / escort / rescue / survive / assassination / seize)
- Story choices with real consequences (pay the Ash King's toll? surrender a blade
  to the Frost Queen? restore the Seal or claim its power?) and 3 endings
- 10 recruitable heroes, level-ups with 12 branching perks, optional permadeath
- Stronghold: roster, inventory, shop, crafting, forge (3→1 rarity fusion),
  6 upgradeable facilities, infirmary
- Loot rarity common → legendary (24 items) + battle consumables
- Story / Normal / Hard, New Game+, 14 achievements, save/load + export/import codes

**Battle**
- 16×12 grids, 20 terrain types: forest cover, high ground, rivers & bridges,
  fortresses, swamps, snow, ice, dunes, ashland, lava, spike traps,
  chain-exploding powder barrels, spreading fire, villages, ruins
- Initiative order strip, Dijkstra movement + path preview, damage forecast hover,
  counterattacks, zone of control, flank/backstab bonuses, combo follow-ups,
  morale routing, height advantage
- 10 classes × (3 abilities + ultimate) = 40 abilities; ultimate charge meter
- 15 status effects (burn, poison, bleed, stun, freeze, slow, haste, shield,
  weaken, empower, blind, marked, rooted, regen, fear)
- Weather (rain / storm lightning / fog / snow / ember wind) and day phases
  (dawn / day / dusk / night) affecting accuracy and vision
- 22 enemy archetypes + **4 multi-phase bosses** (summon, shield, teleport,
  enrage, telegraphed AoE cataclysms you must move out of)
- Smart AI: focus-fire on the weak, flanking, archers keep distance, healers
  retreat and heal, casters splash clustered heroes, wounded foes flee
- Auto-battle / demo mode, interactive tutorial, minimap, combat log,
  pause/settings (volume, mute, animation speed, grid, screen shake)

**Presentation**
- Procedural canvas art: per-class sprites with distinct weapons, parallax biome
  backdrops, animated terrain, particles, floating damage, screen shake,
  turn banners, weather particles, day-phase tinting
- Fully synthesized WebAudio: generative modal music (title / calm / battle / boss
  moods) and 20+ sound effects — zero audio files
- ~6,200 lines of hand-written game code, zero external assets

## 🗂 Project structure

```
game/index.html        entry point (open this)
game/src/data.js       classes, enemies, bosses, items, 14 missions
game/src/engine.js     battle state, pathfinding, combat, objectives, boss phases
game/src/ai.js         enemy AI + hero auto-battle
game/src/campaign.js   meta progression, stronghold economy, save/load
game/src/render.js     procedural canvas rendering
game/src/ui.js         screens + battle HUD
game/src/audio.js      synthesized SFX + generative music
game/src/main.js       input, game loop, autotest/screenshot hooks
main.ts                deterministic headless campaign dossier
screenshots/           1280×720 captures from real gameplay
```

Verification: `game/index.html?autotest=1` auto-battles all 14 missions headlessly
and reports results in the DOM; `?shot=title|battle|campaign|boss` stages screenshots.

## 📜 License

MIT — see [LICENSE](LICENSE).

Built for make.fun — https://make.fun/r/jjqnkn84

Bounty: https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?ref=jjqnkn84
