#!/usr/bin/env node
/**
 * capture_site.mjs — zero-dependency element screenshots via Edge/Chrome DevTools Protocol.
 * Requires Node.js 22+ (built-in WebSocket/fetch) and Microsoft Edge or Google Chrome.
 *
 * Usage:
 *   node capture_site.mjs --url "https://site/?sharecode=XXX" --out ./shots \
 *     --selectors "#home,#signup,#submit" --dpr 2 --width 1440 --height 900 \
 *     --hide "#help-button" --storage '{"announce_shown":"1"}' --wait 3500
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, arr) => {
    if (cur.startsWith('--')) acc.push([cur.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : 'true']);
    return acc;
  }, [])
);

if (!args.url || !args.out) {
  console.error('Usage: node capture_site.mjs --url <url> --out <dir> [--selectors "#a,#b"] [--dpr 2] [--width 1440] [--height 900] [--hide "#btn"] [--storage \'{"k":"v"}\'] [--wait 3500]');
  process.exit(2);
}

const OUT = path.resolve(args.out);
fs.mkdirSync(OUT, { recursive: true });
const DPR = Number(args.dpr || 2);
const W = Number(args.width || 1440);
const H = Number(args.height || 900);
const WAIT = Number(args.wait || 3500);
const OFFSET = Number(args.scrollOffset || 140);
const hideList = (args.hide || '').split(',').map(s => s.trim()).filter(Boolean);
const selectors = (args.selectors || '').split(',').map(s => s.trim()).filter(Boolean);
let storage = {};
if (args.storage) {
  try { storage = JSON.parse(args.storage); } catch (e) { console.error('Invalid --storage JSON:', e.message); process.exit(2); }
}

const CANDIDATES = [
  process.env.EDGE_PATH,
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'
].filter(Boolean);
const BROWSER = CANDIDATES.find(p => fs.existsSync(p));
if (!BROWSER) { console.error('No Edge/Chrome found. Set EDGE_PATH or CHROME_PATH.'); process.exit(2); }

const PORT = 9400 + Math.floor(Math.random() * 300);
const PROFILE = path.join(os.tmpdir(), `cdp-shot-${Date.now()}-${Math.floor(Math.random() * 1e5)}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cleanUrl = args.url.replace(/\/?(\?.*)?$/, '');
const slug = s => s.replace(/^#/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'full';

const browser = spawn(BROWSER, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  `--window-size=${W},${H}`, 'about:blank'
], { stdio: 'ignore' });

const cleanup = () => {
  try { browser.kill(); } catch {}
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {}
};
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(130); });

try {
  await sleep(2300);
  const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const target = pages.find(p => p.type === 'page');
  if (!target) throw new Error('No page target in DevTools list');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0;
  const pending = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const cmd = (method, params = {}) => new Promise(res => {
    const id = ++seq; pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const ev = async expr => {
    const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value ?? r.result?.exceptionDetails?.text;
  };

  await cmd('Page.enable');
  await cmd('Runtime.enable');
  await cmd('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
  await cmd('Page.navigate', { url: args.url });
  await sleep(WAIT);

  if (Object.keys(storage).length) {
    const js = Object.entries(storage).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(String(v))});`).join('');
    await ev(js);
    await cmd('Page.reload');
    await sleep(WAIT);
  }
  if (hideList.length) {
    await ev(`(()=>{const sels=${JSON.stringify(hideList)};sels.forEach(s=>document.querySelectorAll(s).forEach(e=>{e.style.visibility='hidden';e.style.pointerEvents='none';}));})()`);
    await sleep(300);
  }

  const results = [];
  const shootRect = async (name, rect) => {
    const r = await cmd('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true,
      clip: { x: Math.max(0, rect.x), y: Math.max(0, rect.y), width: Math.max(1, rect.w), height: Math.max(1, rect.h), scale: 1 }
    });
    if (!r.result?.data) throw new Error(`captureScreenshot failed: ${name} ${JSON.stringify(r).slice(0, 200)}`);
    const file = path.join(OUT, `${name}.png`);
    fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    const ratio = (rect.w / rect.h).toFixed(3);
    results.push({ name, file, width: Math.round(rect.w), height: Math.round(rect.h), ratio: Number(ratio) });
    console.log(`${name.padEnd(18)} ${Math.round(rect.w)}x${Math.round(rect.h)} ratio=${ratio}`);
  };

  if (!selectors.length) {
    await ev('window.scrollTo(0,0)');
    await sleep(300);
    await shootRect('viewport', { x: 0, y: 0, w: W, h: H });
  } else {
    for (const sel of selectors) {
      const info = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const t=e.getBoundingClientRect().top+scrollY;window.scrollTo(0,Math.max(0,t-${OFFSET}));return true;})()`);
      if (!info) { console.warn(`MISS selector: ${sel}`); continue; }
      await sleep(550);
      const rect = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height};})()`);
      if (!rect) { console.warn(`MISS selector after scroll: ${sel}`); continue; }
      await shootRect(slug(sel), rect);
    }
  }
  fs.writeFileSync(path.join(OUT, '_capture.json'), JSON.stringify({ url: cleanUrl, capturedAt: new Date().toISOString(), dpr: DPR, results }, null, 2));
  ws.close();
} catch (e) {
  console.error('CAPTURE ERROR:', e.message || e);
  process.exitCode = 1;
} finally {
  cleanup();
}
