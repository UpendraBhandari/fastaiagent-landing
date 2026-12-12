#!/usr/bin/env node
// Prints the real height of the nav at every screen width.
//
//   node tools/nav-heights.mjs
//
// Why: the nav is a component fetched after the page mounts, and until it
// arrives the page holds a placeholder. The nav wraps to two, three or four
// rows on a narrow screen, so a fixed 64px placeholder made the whole page
// jump down by up to 120px on a phone — a layout shift on every page. Each
// page's <head> now sets --nav-h per width (the placeholder's height comes from
// hint-size="100%,var(--nav-h)"). Run this after changing the nav's links or
// buttons and copy the printed rule into every page head.
//
// Needs Chrome and Node 22+. Set CHROME to its path if it is not in the default place.
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/about.html`;

const PORT = 9348, profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-heights-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ver;
for (let i = 0; i < 40 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { await sleep(250); } }
const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0;
const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result || m.error); pending.delete(m.id); } };
const send = (method, params = {}, sessionId) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });

// The theme button reads "Dark" or "Light", which moves where the rows break by a few pixels.
const steps = {};
for (const scheme of ['dark', 'light']) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  await s('Page.enable');
  await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await s('Emulation.setDeviceMetricsOverride', { width: 412, height: 823, deviceScaleFactor: 2, mobile: true });
  await s('Page.navigate', { url });
  await sleep(4000);
  const out = [];
  let prev = null, start = null;
  for (let w = 320; w <= 1500; w += 1) {
    await s('Emulation.setDeviceMetricsOverride', { width: w, height: 823, deviceScaleFactor: 2, mobile: w < 900 });
    // The page also holds a hidden copy for crawlers with its own <nav>; measure the one on screen.
    const r = await s('Runtime.evaluate', { returnByValue: true,
      expression: `(()=>{const n=[...document.querySelectorAll('nav')].find(x=>x.getClientRects().length);return n?Math.round(n.getBoundingClientRect().height):-1})()` });
    if (r.result.value !== prev) { if (prev !== null) out.push([start, w - 1, prev]); prev = r.result.value; start = w; }
  }
  out.push([start, 1500, prev]);
  steps[scheme] = out;
  console.log(scheme + ' theme');
  out.forEach(([a, b, h]) => console.log(`  ${String(a).padStart(4)}–${String(b).padEnd(4)} ${h}px`));
  await send('Target.closeTarget', { targetId });
}
ws.close(); server.close();
await new Promise(r => { chrome.on('exit', r); chrome.kill(); });
try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still be letting go of its cache */ }

// One rule that is right for both themes at phone widths: take the light theme's
// breaks (its button is wider, so it wraps first).
const rows = steps.light.slice().reverse();
console.log('\n<style>:root{--nav-h:' + rows[0][2] + 'px}' +
  rows.slice(1).map(([, b, h]) => `@media (max-width:${b}px){:root{--nav-h:${h}px}}`).join('') + '</style>');
