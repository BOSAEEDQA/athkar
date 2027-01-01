import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { gzipSync } from 'node:zlib';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const { values } = parseArgs({ options: {
  root: { type: 'string', default: 'dist' },
  out: { type: 'string', default: '.check-performance/startup.json' },
  samples: { type: 'string', default: '5' },
  profile: { type: 'string', default: 'mobile' },
} });
const profiles = {
  mobile: { latencyMs: 150, bytesPerSecond: 200000, cpuSlowdown: 4 },
  fast: { latencyMs: 0, bytesPerSecond: 0, cpuSlowdown: 1 },
};
const profile = profiles[values.profile];
if (!profile) throw new Error('Use --profile mobile or fast');
const samples = Number(values.samples);
if (!Number.isSafeInteger(samples) || samples < 1 || samples > 20) throw new Error('Use 1–20 samples');
const root = path.resolve(values.root), records = [], pending = new Set(), assets = new Map();
let networkAvailable = true;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
async function collect(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) await collect(file);
    else {
      const original = await fs.readFile(file);
      const compressed = gzipSync(original);
      assets.set('/' + path.relative(root, file).replaceAll('\\', '/'), {
        body: compressed.length < original.length ? compressed : original,
        gzip: compressed.length < original.length,
        type: types[path.extname(file)] || 'application/octet-stream',
      });
    }
  }
}
await collect(root);
// One shared bandwidth budget includes page requests AND service-worker downloads.
const ticker = setInterval(() => {
  const active = [...pending].filter(stream => stream.readyAt <= performance.now());
  const budget = Math.max(1, Math.floor(profile.bytesPerSecond * .02 / Math.max(1, active.length)));
  for (const stream of active) {
    if (stream.response.destroyed) { pending.delete(stream); continue; }
    const end = Math.min(stream.offset + budget, stream.body.length);
    stream.response.write(stream.body.subarray(stream.offset, end));
    stream.offset = end;
    if (end === stream.body.length) { stream.response.end(); pending.delete(stream); }
  }
}, 20);
const server = http.createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const relative = pathname.replace(/^\/athkar\//, '/');
  if (!networkAvailable) {
    records.push({ path: relative, bytes: 0, blocked: true });
    response.destroy(); return;
  }
  const asset = assets.get(relative === '/' ? '/index.html' : relative);
  if (!asset) { response.writeHead(404).end(); return; }
  records.push({ path: relative, bytes: asset.body.length, cache: request.headers['cache-control'] ?? null });
  response.writeHead(200, {
    'Content-Type': asset.type, 'Content-Length': asset.body.length,
    ...(asset.gzip ? { 'Content-Encoding': 'gzip' } : {}),
    'Cache-Control': /[-.][a-f0-9]{16,}\./.test(relative) ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (profile.bytesPerSecond) pending.add({ response, body: asset.body, offset: 0, readyAt: performance.now() + profile.latencyMs });
  else response.end(asset.body);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/athkar/`;
const profileBase = path.resolve('.check-performance/profiles');
await fs.mkdir(profileBase, { recursive: true });
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
let browserVersion;
async function launch(dir, offline = false) {
  const context = await chromium.launchPersistentContext(dir, {
    executablePath, headless: true, viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Qatar',
  });
  browserVersion = context.browser()?.version();
  if (offline) await context.setOffline(true);
  return context;
}
async function measure(context) {
  const page = context.pages()[0] ?? await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuSlowdown });
  await page.addInitScript(() => {
    window.__startup = { homeMs: null, offlineReadyMs: null, fontReadyMs: null };
    let homePending = false;
    const check = () => {
      const text = document.body?.innerText ?? '';
      if (!homePending && text.includes('أذكارك اليومية') && document.querySelector('[role="button"]')) {
        homePending = true;
        requestAnimationFrame(() => requestAnimationFrame(() => { window.__startup.homeMs = performance.now(); }));
      }
      if (!window.__startup.offlineReadyMs && text.includes('جاهز للاستخدام بدون نت')) window.__startup.offlineReadyMs = performance.now();
      if (!window.__startup.fontReadyMs && [...document.fonts].filter(font => ['Cairo', 'CairoBold'].includes(font.family)).length === 2 && [...document.fonts].every(font => font.status === 'loaded')) window.__startup.fontReadyMs = performance.now();
    };
    new MutationObserver(check).observe(document, { subtree: true, childList: true, characterData: true });
    document.fonts.addEventListener('loadingdone', check);
  });
  const start = records.length;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__startup.homeMs && window.__startup.offlineReadyMs, undefined, { timeout: 60000 });
  await page.getByRole('button', { name: 'ابدأ القراءة', exact: true }).first().click();
  await page.getByRole('button', { name: 'أتممت القراءة، 0 من 1', exact: true }).waitFor();
  const result = await page.evaluate(() => ({
    ...window.__startup,
    paints: performance.getEntriesByType('paint').map(entry => ({ name: entry.name, ms: entry.startTime })),
    resources: performance.getEntriesByType('resource').map(entry => ({ name: new URL(entry.name).pathname, start: entry.startTime, end: entry.responseEnd, transfer: entry.transferSize, decoded: entry.decodedBodySize })),
  }));
  result.requests = records.slice(start);
  result.networkBytes = result.requests.reduce((sum, request) => sum + request.bytes, 0);
  return result;
}
const runs = [];
try {
  for (let index = 0; index < samples; index++) {
    const dir = await fs.mkdtemp(path.join(profileBase, 'sample-'));
    let context;
    try {
      context = await launch(dir);
      const first = await measure(context);
      await context.close(); context = await launch(dir);
      const repeat = await measure(context);
      await context.close();
      // Also reject requests at the server, including browser-level SW update
      // checks that Chromium may issue outside the page's offline emulation.
      networkAvailable = false;
      context = await launch(dir, true);
      const offline = await measure(context);
      runs.push({ first, repeat, offline });
      console.log(JSON.stringify({ sample: index + 1, firstMs: first.homeMs, repeatMs: repeat.homeMs, offlineMs: offline.homeMs, firstReadyMs: first.offlineReadyMs, networkBytes: first.networkBytes }));
    } finally { await context?.close(); networkAvailable = true; await fs.rm(dir, { recursive: true, force: true }); }
  }
  const summary = Object.fromEntries(['first', 'repeat', 'offline'].map(mode => {
    const metric = name => {
      const sorted = runs.map(run => run[mode][name]).sort((a, b) => a - b);
      return { median: sorted[Math.floor(sorted.length / 2)], min: sorted[0], max: sorted.at(-1) };
    };
    return [mode, { homeMs: metric('homeMs'), offlineReadyMs: metric('offlineReadyMs'), networkBytes: metric('networkBytes') }];
  }));
  const buildVersion = /const VERSION = "([^"]+)";/.exec(await fs.readFile(path.join(root, 'sw.js'), 'utf8'))?.[1];
  const report = { sourceRoot: root, buildVersion, profile: { name: values.profile, ...profile }, samples, browserVersion, platform: `${os.platform()} ${os.arch()}`, summary, runs };
  await fs.mkdir(path.dirname(path.resolve(values.out)), { recursive: true });
  await fs.writeFile(values.out, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
} finally {
  clearInterval(ticker);
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}
