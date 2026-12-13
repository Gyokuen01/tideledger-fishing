// Tideledger — entry program for make.fun (program/v1).
// Copies the playable game and its screenshots to the output directory and
// writes dossier.json there, built by the kit's own dossier builder.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.

import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

mkdirSync(outDir, { recursive: true });

// Hand in the game exactly as it sits in the repository: static files,
// no build step, no network.
for (const part of ["game", "screenshots"]) {
  const dest = join(outDir, part);
  rmSync(dest, { recursive: true, force: true });
  cpSync(join(repoDir, part), dest, { recursive: true });
}

// The dossier: screenshots plus an outline of the source, within the caps
// this competition's kit declares (4 shots, 256 KiB each, 993 game entries,
// 48 MiB of game files).
const dossier = buildDossier(repoDir, {
  text_max_bytes: 1572864,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, "dossier.json"), dossier);

console.log(`Tideledger handed in: game/, screenshots/ and dossier.json (${dossier.length} bytes) -> ${outDir}`);
