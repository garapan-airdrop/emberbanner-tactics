// Emberbanner: Hold the Ford — hand-in program for the make.fun turn-based tactics bounty.
// The game itself is the static site under game/ (index.html plus ES modules, no network).
// This program copies game/ and screenshots/ beside it into the output directory
// (MAKEFUN_OUTPUT_DIR locally, /output in the grader) and writes dossier.json there with
// the vendored make.fun library, so the judge reads exactly the files handed in.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty: dossier text budget, at most 4 screenshots of
// 256 KiB each, and the game/ tree limits that share /output's own entry cap.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Preflight: fail loudly here rather than hand the judge an empty shell.
if (!existsSync(join(here, 'game', 'index.html'))) {
  console.error('Emberbanner: game/index.html is missing beside main.ts');
  process.exit(1);
}
const shotCount = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((n) => !n.startsWith('.')).length
  : 0;
if (shotCount < 3 || shotCount > 4) {
  console.error('Emberbanner: screenshots/ must hold 3 or 4 images, found ' + shotCount);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('Emberbanner: game/, screenshots/ and dossier.json written to ' + out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('Emberbanner: buildDossier refused this entry: ' + err.message);
  process.exitCode = 1;
}
