#!/usr/bin/env node
/* Browser smoke test: the built page boots, draws, and its own numbers hold.
 *
 * Dependency-free: it serves the directory with node's http server, launches
 * Chromium with --remote-debugging-port, and drives it over CDP with the global
 * WebSocket. No playwright, no npm install, so CI needs nothing but node.
 *
 *   node tools/smoke_browser.mjs [--keep]
 *
 * Exits non-zero on: a page exception, a console error, no EARTH_1TO1, a probe
 * that does not produce real numbers, or a Horizons check that fails its
 * per-body ceilings. Chromium is found via CHROME_PATH, then the Playwright
 * browser cache, then PATH.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readFileSync, readdirSync, mkdtempSync, rmSync, statSync, createReadStream } from "node:fs";
import { extname, join, normalize } from "node:path";
import { tmpdir } from "node:os";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CTYPE = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json",
  ".jpg": "image/jpeg", ".png": "image/png", ".bin": "application/octet-stream", ".b64": "text/plain" };

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "ms-playwright") : null;
  if (cache && existsSync(cache)) {
    for (const d of readdirSync(cache).filter(x => x.startsWith("chromium-")).sort().reverse()) {
      for (const p of ["chrome-win64/chrome.exe", "chrome-win/chrome.exe", "chrome-linux/chrome",
                       "chrome-mac/Chromium.app/Contents/MacOS/Chromium"]) {
        const f = join(cache, d, p);
        if (existsSync(f)) return f;
      }
    }
  }
  for (const c of ["chromium", "chromium-browser", "google-chrome", "chrome"]) {
    if (process.env.PATH && process.env.PATH.split(process.platform === "win32" ? ";" : ":")
        .some(d => existsSync(join(d, c)))) return c;
  }
  return process.env.CHROME_BIN || "chromium";
}

const serve = () => new Promise((resolve) => {
  const srv = createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "index.html";
    if (rel === "favicon.ico") { res.writeHead(204); return res.end(); }   // the page ships none
    const file = join(ROOT, normalize(rel));
    if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404); return res.end("not found");
    }
    res.writeHead(200, { "Content-Type": CTYPE[extname(file)] || "application/octet-stream",
      "Content-Length": statSync(file).size });
    createReadStream(file).pipe(res);
  });
  srv.listen(0, "127.0.0.1", () => resolve({ srv, port: srv.address().port }));
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  const { srv, port } = await serve();
  const profile = mkdtempSync(join(tmpdir(), "se-smoke-"));
  const chrome = findChrome();
  console.log("chromium: " + chrome);
  const child = spawn(chrome, ["--headless=new", "--remote-debugging-port=0",
    "--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check",
    "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
    "--window-size=1280,720", "about:blank"],
    { stdio: ["ignore", "pipe", "pipe"] });

  let wsUrl = null;
  child.stderr.on("data", (b) => {
    const m = /DevTools listening on (ws:\/\/\S+)/.exec(String(b));
    if (m && !wsUrl) wsUrl = m[1];
  });
  for (let i = 0; i < 100 && !wsUrl; i++) await sleep(100);
  if (!wsUrl) { child.kill(); srv.close(); throw new Error("chromium never reported a DevTools endpoint"); }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("ws failed")); });

  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method) events.push(msg);
  };
  const send = (method, params = {}, sessionId) => new Promise((res) => {
    const n = ++id;
    pending.set(n, (m) => res(m.result ?? m.error));
    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Runtime.enable", {}, sessionId);
  await send("Log.enable", {}, sessionId);
  await send("Page.enable", {}, sessionId);
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: "window.__errs=[];window.addEventListener('error',function(e){window.__errs.push(String(e.message||e))});"
      + "window.addEventListener('unhandledrejection',function(e){window.__errs.push('rejection: '+String(e.reason))});",
  }, sessionId);

  const url = `http://127.0.0.1:${port}/index.html?smoke=1`;
  await send("Page.navigate", { url }, sessionId);
  await sleep(15000);

  const evalIn = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error("evaluate failed: " + JSON.stringify(r.exceptionDetails.exception));
    return r.result.value;
  };

  const out = await evalIn(`(async () => {
    const A = window.EARTH_1TO1;
    if (!A) return { fatal: 'EARTH_1TO1 missing - the IIFE threw',
                     err: (document.getElementById('err')||{}).textContent || '',
                     webgl: (() => { try { return !!document.createElement('canvas').getContext('webgl2'); }
                                     catch (e) { return 'threw: ' + e.message; } })() };
    const exp = await (await fetch('horizons-expected.json')).json();
    const hz = A.checkHorizons(exp);        // the page's own defaults, not ours
    const p = A.probe();
    return {
      errs: window.__errs, api: Object.keys(A).length, rows: hz.results.length, hzPass: hz.pass,
      worstPlanet: hz.worstPlanet_arcsec, earthX: p.planets.earth.x_m,
      albedo: p.albedoEarth_rendered, tris: p.renderer_triangles || null,
      bootGone: !document.getElementById('boot'),
    };
  })()`);

  const exceptions = events.filter(e => e.method === "Runtime.exceptionThrown")
    .map(e => e.params.exceptionDetails.text + " " + (e.params.exceptionDetails.exception?.description || ""));
  // The daily weather archive and the live geostationary layer are OPTIONAL: the page
  // degrades to the baked deck when they are absent, and a public clone never has them
  // (the archive lives on the operator's D:, the live frames are regenerated every ten
  // minutes). Their absence must not fail the smoke test - any OTHER console error must.
  const OPTIONAL = ["assets/weather/manifest.json", "assets/weather-live/live.json",
    "assets/weather-live/live_rgb.jpg", "assets/weather-live/live_alpha.png"];
  const errEntries = events.filter(e => e.method === "Log.entryAdded" && e.params.entry.level === "error");
  const optionalAbsent = errEntries.filter(e => OPTIONAL.some(o => String(e.params.entry.url || "").includes(o)));
  const consoleErrors = errEntries.filter(e => !optionalAbsent.includes(e))
    .map(e => e.params.entry.text + " [" + (e.params.entry.url || "no url") + "]");

  child.kill();
  srv.close();
  await sleep(500);
  if (!process.argv.includes("--keep")) {
    try { rmSync(profile, { recursive: true, force: true }); }
    catch { console.log("(profile dir left behind: " + profile + ")"); }
  }

  if (out.fatal) { console.error("FAIL " + out.fatal + " | err overlay: " + JSON.stringify(out.err)
    + " | webgl2: " + out.webgl); process.exit(1); }
  const bad = [];
  if (exceptions.length) bad.push("page exceptions: " + exceptions.slice(0, 3).join(" | "));
  if (consoleErrors.length) bad.push("console errors: " + consoleErrors.slice(0, 3).join(" | "));
  if (out.errs.length) bad.push("window.onerror: " + out.errs.slice(0, 3).join(" | "));
  if (!out.bootGone) bad.push("boot overlay never cleared - the page did not reach ready");
  if (!(out.rows >= 9)) bad.push("checkHorizons returned " + out.rows + " rows");
  if (!out.hzPass) bad.push("Horizons check failed: worst planet " + out.worstPlanet.toFixed(3) + '"');
  if (!(Math.abs(out.earthX) > 1e9)) bad.push("probe earth.x_m looks wrong: " + out.earthX);
  if (!(out.albedo > 0.29 && out.albedo < 0.30)) bad.push("earth albedo out of range: " + out.albedo);

  console.log(`booted: ${out.api} API keys, ${out.rows} horizons rows, earth.x_m ${out.earthX.toFixed(0)} m, `
    + `albedo ${out.albedo.toFixed(6)}, worst planet ${out.worstPlanet.toFixed(3)}"`);
  if (bad.length) { console.error("\nFAILED:\n  " + bad.join("\n  ")); process.exit(1); }
  console.log("browser smoke passed");
}

main().catch(e => { console.error("FAIL " + e.message); process.exit(1); });
