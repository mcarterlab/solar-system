#!/usr/bin/env node
/* Derive the per-body ceilings for tools/test_ephemeris.mjs from the residuals
 * the code actually produces against the committed golden set.
 *
 *   python tools/build.py && node tools/bake_ceilings.mjs
 *
 * Rule: ceiling = max(1.5 x measured, measured + 0.25"), rounded UP to 0.05".
 * The computation is deterministic (no noise, no randomness), so this is not a
 * noise floor - it is headroom for a legitimate improvement in the VSOP series
 * or a Horizons model change, while any real regression (a dropped term, a
 * swapped body, a unit slip) is an order of magnitude larger and still fails.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AU, TT_MINUS_UTC, EPH_KEYS, PROBE_WORLD, computeSystem, horizonsResiduals,
} from "../dist/ephemeris.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const expected = JSON.parse(readFileSync(join(ROOT, "horizons-expected.json"), "utf8"));

function reportAt(ms) {
  const jdTT = ms / 86400000 + 2440587.5 + TT_MINUS_UTC;
  computeSystem(jdTT, PROBE_WORLD);
  const planets = {};
  for (const k of EPH_KEYS) {
    const w = PROBE_WORLD[k];
    planets[k] = { x_AU: w.x / AU, y_AU: w.y / AU, z_AU: w.z / AU };
  }
  const e = PROBE_WORLD.earth, m = PROBE_WORLD.moon;
  return { planets, moon: { x_AU: (m.x - e.x) / AU, y_AU: (m.y - e.y) / AU, z_AU: (m.z - e.z) / AU } };
}

const r = horizonsResiduals(expected, reportAt);
const worst = {};
const where = {};
for (const row of r.results) {
  if (!(worst[row.body] >= row.arcsec)) {
    worst[row.body] = row.arcsec;
    where[row.body] = row.date;
  }
}

const ceil = {};
for (const b of [...EPH_KEYS, "moon"]) {
  const m = worst[b];
  ceil[b] = Math.ceil(Math.max(m * 1.5, m + 0.25) * 20) / 20;
}

const out = {
  _comment: "arcsecond ceilings for tools/test_ephemeris.mjs, derived by tools/bake_ceilings.mjs "
    + "from the measured residuals against horizons-expected.json",
  rule: "ceil_to_0.05( max(1.5 x measured, measured + 0.25\") )",
  epochs: Object.keys(expected).length,
  measured_arcsec: Object.fromEntries([...EPH_KEYS, "moon"].map(b => [b, Number(worst[b].toFixed(3))])),
  worst_epoch: where,
  arcsec: ceil,
};
writeFileSync(join(HERE, "ephemeris-ceilings.json"), JSON.stringify(out, null, 1) + "\n");

console.log("body       measured   at            ceiling");
for (const b of [...EPH_KEYS, "moon"]) {
  console.log(b.padEnd(10) + worst[b].toFixed(3).padStart(7) + "   " + where[b] + "   "
    + String(ceil[b]).padStart(5) + '"');
}
console.log(`\nworst planet ${r.worstPlanet_arcsec.toFixed(3)}"  worst moon ${r.worstMoon_arcsec.toFixed(3)}"`);
