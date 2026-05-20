/**
 * scripts/build-all.ts
 *
 * Runs all three offline build steps in sequence. Equivalent to:
 *   npm run build:corpus && npm run build:bm25 && npm run build:schemas
 */
import { execSync } from "node:child_process";

const steps = [
  ["build:corpus",  "tsx scripts/build-corpus.ts"],
  ["build:bm25",    "tsx scripts/build-bm25.ts"],
  ["build:schemas", "tsx scripts/build-schemas.ts"],
];

for (const [name, cmd] of steps) {
  console.log(`\n══════════════════ ${name} ══════════════════`);
  try {
    execSync(cmd as string, { stdio: "inherit" });
  } catch (e) {
    console.error(`✗ ${name} failed.`);
    process.exit(1);
  }
}
console.log("\n✓ Corpus build complete.\n");
