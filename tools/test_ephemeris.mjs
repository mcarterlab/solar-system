#!/usr/bin/env node
/* Tier A: the ephemeris, against JPL Horizons golden values, with no browser.
 *
 * It imports dist/ephemeris.mjs - the SAME three source files the page ships -
 * and the VSOP blob is decoded out of the BUILT index.html, so a pass here is a
 * statement about the shipped bytes.
 *
 *   python tools/build.py && node tools/test_ephemeris.mjs
 *
 * Ceilings are per body (tools/ephemeris-ceilings.json), not one global number:
 * a single tolerance either fails Neptune late in the window or hides a real
 * regression in Mercury.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AU, TT_MINUS_UTC, EPH_KEYS, PROBE_WORLD, computeSystem, horizonsResiduals,
} from "../dist/ephemeris.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

const expected = JSON.parse(readFileSync(join(ROOT, "horizons-expected.json"), "utf8"));
const ceilings = JSON.parse(readFileSync(join(HERE, "ephemeris-ceilings.json"), "utf8"));

/* the page's probeReport, minus everything that needs a scene: same world ->
   ecliptic conversion, same AU scaling, so the comparison is identical. */
function reportAt(ms) {
  const jdTT = ms / 86400000 + 2440587.5 + TT_MINUS_UTC;
  computeSystem(jdTT, PROBE_WORLD);
  const planets = {};
  for (const k of EPH_KEYS) {
    const w = PROBE_WORLD[k];
    planets[k] = { x_AU: w.x / AU, y_AU: w.y / AU, z_AU: w.z / AU };
  }
  const e = PROBE_WORLD.earth, m = PROBE_WORLD.moon;
  const moon = { x_AU: (m.x - e.x) / AU, y_AU: (m.y - e.y) / AU, z_AU: (m.z - e.z) / AU };
  return { planets, moon };
}

const r = horizonsResiduals(expected, reportAt);

const worst = {};
const bad = [];
const rows = [];
for (const row of r.results) {
  const ceil = ceilings.arcsec[row.body];
  if (ceil === undefined) {
    bad.push(`${row.body}: no ceiling recorded in tools/ephemeris-ceilings.json`);
    continue;
  }
  const ok = row.arcsec <= ceil;
  if (!ok) bad.push(`${row.date} ${row.body} ${row.arcsec.toFixed(3)}" > ceiling ${ceil}"`);
  worst[row.body] = Math.max(worst[row.body] ?? 0, row.arcsec);
  rows.push({ ...row, ceil, ok });
}

const epochs = Object.keys(expected).length;
console.log(`ephemeris vs JPL Horizons: ${rows.length} rows, ${epochs} epochs, `
  + `${Object.keys(ceilings.arcsec).length} bodies\n`);
const bodyOrder = [...EPH_KEYS, "moon"];
const head = ["body".padEnd(9), ...Object.keys(expected).map(d => d.slice(0, 7).padStart(8))].join("");
console.log(head);
for (const b of bodyOrder) {
  const cells = Object.keys(expected).map((d) => {
    const row = rows.find(x => x.date === d && x.body === b);
    return (row ? row.arcsec.toFixed(3) : "-").padStart(8);
  });
  console.log(b.padEnd(9) + cells.join("") + "   ceiling " + ceilings.arcsec[b] + '"');
}
console.log(`\nworst planet ${r.worstPlanet_arcsec.toFixed(3)}"  worst moon ${r.worstMoon_arcsec.toFixed(3)}"`);

if (bad.length) {
  console.error("\nFAILED:\n  " + bad.join("\n  "));
  process.exit(1);
}
console.log("\nall rows inside their ceilings");
