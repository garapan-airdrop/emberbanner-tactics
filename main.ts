// Ashfall Banner — Ford of Cinders: hand-in program (Node 22, standard library only).
// Copies game/ and screenshots/ beside this file into the output directory and writes
// dossier.json with the kit's vendored buildDossier, exactly as the gate rebuilds it.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output. Exits 0 quickly;
// both grader runs write identical bytes (sorted copies, no timestamps).

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: game at most 993 entries / 48 MiB, paths at most 1000 bytes,
// at most 4 screenshots of 256 KiB, dossier text capped at 160 KiB.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function clearContents(dir: string): void {
  // Empty the directory's contents only — never remove the directory itself,
  // which the grader mounts and owns.
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function handIn(): void {
  mkdirSync(out, { recursive: true });
  clearContents(out);
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  }
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('Ashfall Banner handed in: game/, screenshots/ and dossier.json written to ' + out);
}

handIn();
