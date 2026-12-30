#!/usr/bin/env node
/**
 * Browser integration test for the Shorts limiter. No dependencies: Node 22's built-in
 * WebSocket speaks the DevTools protocol to a real Brave/Chrome with dist/ loaded.
 *
 * www.youtube.com is mapped (via --host-resolver-rules) to a local HTTPS server that mimics
 * YouTube's Shorts SPA: a playing <video>, history.pushState navigation that fires
 * `yt-navigate-finish`, and replaceState "scrolling" that fires nothing.
 *
 *   npm run build && npm run test:e2e
 *   BROWSER_PATH=/path/to/brave npm run test:e2e
 */
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------
// Fake YouTube

const FAKE_PAGE = `<!doctype html><html><head><title>YouTube</title></head><body style="margin:0;background:#000">
<video id="v" muted playsinline loop width="360" height="640"></video>
<script>
  const v = document.getElementById('v');
  const c = document.createElement('canvas'); c.width = 36; c.height = 64;
  const g = c.getContext('2d'); let f = 0;
  setInterval(() => { g.fillStyle = 'hsl(' + (f++ * 7 % 360) + ',80%,50%)'; g.fillRect(0, 0, 36, 64); }, 50);
  v.srcObject = c.captureStream(20);
  v.play().catch(() => {});
  // SPA navigation like YouTube: pushState + yt-navigate-finish, or a silent replaceState.
  window.__nav = (path) => { history.pushState({}, '', path); document.dispatchEvent(new CustomEvent('yt-navigate-finish')); v.play().catch(() => {}); };
  window.__replace = (path) => { history.replaceState({}, '', path); v.play().catch(() => {}); };
  window.__keyNavs = 0;
  window.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') window.__keyNavs++; });
</script></body></html>`;

function makeCert(dir) {
  const key = join(dir, 'key.pem');
  const cert = join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=www.youtube.com'], { stdio: 'ignore' });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

// ---------------------------------------------------------------------------------------
// Minimal DevTools protocol client

class CDP {
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.onopen = res;
      ws.onerror = rej;
    });
    return new CDP(ws);
  }
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Set();
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? rej(new Error(`${msg.error.message}`)) : res(msg.result);
      } else if (msg.method) this.handlers.forEach((h) => h(msg));
    };
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((res, rej) => this.pending.set(id, { res, rej }));
  }
  on(fn) {
    this.handlers.add(fn);
    return () => this.handlers.delete(fn);
  }
  close() {
    this.ws.close();
  }
}

// ---------------------------------------------------------------------------------------
// Browser

function findBrowser() {
  if (process.env.BROWSER_PATH) return process.env.BROWSER_PATH;
  const la = process.env.LOCALAPPDATA ?? '';
  const candidates = [
    join(la, 'BraveSoftware/Brave-Browser/Application/brave.exe'),
    'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/brave-browser',
    '/usr/bin/brave',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => existsSync(p));
}

async function launch(bin, profile, port) {
  const portFile = join(profile, 'DevToolsActivePort');
  rmSync(portFile, { force: true });
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    `--disable-extensions-except=${DIST}`,
    `--load-extension=${DIST}`,
    `--host-resolver-rules=MAP www.youtube.com 127.0.0.1:${port}, MAP m.youtube.com 127.0.0.1:${port}`,
    '--ignore-certificate-errors',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,900',
    'about:blank',
  ];
  const proc = spawn(bin, args, { stdio: 'ignore' });
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  if (!existsSync(portFile)) throw new Error('Browser did not start (no DevToolsActivePort).');
  const [p, path] = readFileSync(portFile, 'utf8').trim().split('\n');
  const cdp = await CDP.connect(`ws://127.0.0.1:${p}${path}`);
  return { proc, cdp };
}

async function stop({ proc, cdp }) {
  await cdp.send('Browser.close').catch(() => undefined);
  cdp.close();
  await new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r)));
  await sleep(500);
}

// ---------------------------------------------------------------------------------------
// Helpers bound to a browser session

function helpers(cdp) {
  let swUrl = null;
  async function attach(targetId) {
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    return sessionId;
  }

  async function evalIn(sessionId, expression) {
    const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(`Eval failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  }

  /** Finds Dayframe's service worker among all workers (the browser has its own too). */
  async function findWorker() {
    const { targetInfos } = await cdp.send('Target.getTargets');
    const workers = targetInfos.filter((t) => t.type === 'service_worker' && (swUrl ? t.url === swUrl : t.url.startsWith('chrome-extension://')));
    for (const t of workers) {
      if (swUrl) return t;
      const s = await attach(t.targetId);
      const name = await evalIn(s, `typeof chrome !== 'undefined' && chrome.runtime?.getManifest?.().name`).catch(() => null);
      await cdp.send('Target.detachFromTarget', { sessionId: s }).catch(() => undefined);
      if (name === 'Dayframe') {
        swUrl = t.url;
        return t;
      }
    }
    return null;
  }

  async function extensionId() {
    for (let i = 0; i < 50; i++) {
      const t = await findWorker();
      if (t) return new URL(t.url).host;
      await sleep(200);
    }
    throw new Error('Dayframe service worker not found. Is dist/ built and does the browser allow --load-extension?');
  }

  /** Runs code in the extension service worker (chrome.* APIs available). */
  async function sw(expression) {
    let t = await findWorker();
    if (!t) {
      // The worker went idle: wake it by opening an extension page.
      const tab = await openTab(`chrome-extension://${new URL(swUrl).host}/index.html`);
      for (let i = 0; i < 30 && !t; i++) {
        await sleep(100);
        t = await findWorker();
      }
      await cdp.send('Target.closeTarget', { targetId: tab.targetId });
    }
    const s = await attach(t.targetId);
    try {
      return await evalIn(s, expression);
    } finally {
      await cdp.send('Target.detachFromTarget', { sessionId: s }).catch(() => undefined);
    }
  }

  /** `newWindow` keeps both tabs visible, like two windows side by side. */
  async function openTab(url, newWindow = false) {
    const { targetId } = await cdp.send('Target.createTarget', { url, newWindow });
    const session = await attach(targetId);
    await cdp.send('Runtime.enable', {}, session);
    await cdp.send('Page.enable', {}, session);
    return { targetId, session, eval: (expr) => evalIn(session, expr) };
  }

  return { extensionId, sw, openTab, evalIn };
}

async function waitFor(fn, { timeout = 8000, interval = 100, label = 'condition' } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn().catch((e) => e);
    if (last === true) return;
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label} (last: ${last})`);
}

// ---------------------------------------------------------------------------------------
// Test runner

const results = [];
async function scenario(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    results.push({ name, ok: false, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const sid = (n) => `e2eShort${String(n).padStart(3, '0')}`; // 11 chars
const usageExpr = `chrome.storage.local.get('shorts').then(r => r.shorts ?? { days: {} })`;
const todayExpr = `(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); })()`;
const pageState = `(() => ({
  blocked: !!document.querySelector('dayframe-shorts-block'),
  paused: document.getElementById('v')?.paused ?? null,
  url: location.pathname,
  overflow: document.documentElement.style.overflow,
}))()`;

async function main() {
  if (!existsSync(join(DIST, 'manifest.json')) || !existsSync(join(DIST, 'content-youtube.js'))) {
    throw new Error('dist/ is missing or incomplete. Run `npm run build` first.');
  }
  const bin = findBrowser();
  if (!bin) {
    console.log('No Brave/Chromium found; set BROWSER_PATH. Skipping browser integration tests.');
    return;
  }
  const tmp = mkdtempSync(join(tmpdir(), 'dayframe-e2e-'));
  const profile = join(tmp, 'profile');
  const server = createServer(makeCert(tmp), (req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(FAKE_PAGE);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  console.log(`Browser: ${bin}\n`);

  let browser = await launch(bin, profile, port);
  let h = helpers(browser.cdp);
  const YT = 'https://www.youtube.com';
  let today;
  let ext;

  try {
    ext = await h.extensionId();
    today = await h.sw(todayExpr);
    const count = async () => (await h.sw(usageExpr)).days[today]?.ids.length ?? 0;
    const ids = async () => (await h.sw(usageExpr)).days[today]?.ids ?? [];

    let tabA;
    let tabB;

    await scenario('Normal YouTube video playback is never counted or blocked', async () => {
      const t = await h.openTab(`${YT}/watch?v=regularVid1`);
      await sleep(4500);
      const s = await t.eval(pageState);
      assert(!s.blocked && s.paused === false, `video should play unblocked: ${JSON.stringify(s)}`);
      assert((await count()) === 0, 'regular video must not count');
      await browser.cdp.send('Target.closeTarget', { targetId: t.targetId });
    });

    await scenario('Direct Shorts link counts after 3 s of playback (not before)', async () => {
      tabA = await h.openTab(`${YT}/shorts/${sid(0)}`);
      await sleep(2000);
      assert((await count()) === 0, 'must not count before 3 s');
      await waitFor(async () => (await count()) === 1, { label: 'first Short counted' });
    });

    await scenario('Quick swipes under 3 s are not counted', async () => {
      await tabA.eval(`__nav('/shorts/${sid(90)}')`);
      await sleep(1200);
      await tabA.eval(`__replace('/shorts/${sid(91)}')`);
      await sleep(1200);
      await tabA.eval(`__nav('/shorts/${sid(1)}')`);
      await waitFor(async () => (await count()) === 2, { label: 'second Short counted' });
      const list = await ids();
      assert(!list.includes(sid(90)) && !list.includes(sid(91)), `swiped Shorts counted: ${list}`);
    });

    await scenario('Page refresh and replays do not double count', async () => {
      await h.evalIn(tabA.session, `location.reload()`).catch(() => undefined);
      await sleep(5000); // loops the same Short for > 3 s
      assert((await count()) === 2, `count changed after refresh: ${await count()}`);
      await tabA.eval(`__nav('/shorts/${sid(0)}')`); // navigate back to an earlier Short
      await sleep(4000);
      assert((await count()) === 2, 'revisiting a Short must not count again');
    });

    await scenario('Scrolling consecutive Shorts (pushState and silent replaceState)', async () => {
      for (let i = 2; i < 5; i++) {
        await tabA.eval(i % 2 ? `__replace('/shorts/${sid(i)}')` : `__nav('/shorts/${sid(i)}')`);
        await waitFor(async () => (await count()) === i + 1, { label: `Short ${i + 1}` });
      }
    });

    await scenario('Watching Shorts in two tabs at the same time shares one allowance', async () => {
      tabB = await h.openTab(`${YT}/shorts/${sid(5)}`, true);
      await tabA.eval(`__nav('/shorts/${sid(6)}')`);
      await waitFor(async () => (await count()) === 7, { label: 'both tabs counted' });
      for (const [tab, n] of [[tabA, 7], [tabB, 8], [tabA, 9]]) {
        await tab.eval(`__nav('/shorts/${sid(n)}')`);
        await waitFor(async () => (await count()) === n + 1, { label: `Short ${n + 1}` });
      }
      const list = await ids();
      assert(new Set(list).size === 10 && list.length === 10, `expected 10 unique ids, got ${list}`);
    });

    await scenario('The 11th Short is blocked, paused and cannot be swiped', async () => {
      // Tab A is on the 10th Short, which stays watchable.
      let s = await tabA.eval(pageState);
      assert(!s.blocked && s.paused === false, `10th Short should keep playing: ${JSON.stringify(s)}`);
      await tabA.eval(`__nav('/shorts/${sid(10)}')`);
      await waitFor(async () => (await tabA.eval(pageState)).blocked, { timeout: 2000, label: 'overlay on 11th' });
      await sleep(1500);
      s = await tabA.eval(pageState);
      assert(s.paused === true && s.overflow === 'hidden', `video must be paused: ${JSON.stringify(s)}`);
      // Playback attempts by the page are stopped.
      await tabA.eval(`document.getElementById('v').play().catch(() => {})`);
      await sleep(300);
      assert((await tabA.eval(pageState)).paused === true, 'play() must be undone while blocked');
      // Keyboard navigation is swallowed before YouTube sees it.
      await browser.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 }, tabA.session);
      await browser.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 }, tabA.session);
      assert((await tabA.eval('__keyNavs')) === 0, 'ArrowDown reached the page while blocked');
      assert((await count()) === 10, `count must stay 10, got ${await count()}`);
    });

    await scenario('Other open tabs are blocked too; direct links to new Shorts are blocked', async () => {
      await tabB.eval(`__replace('/shorts/${sid(11)}')`);
      await waitFor(async () => (await tabB.eval(pageState)).blocked, { timeout: 2000, label: 'tab B blocked' });
      const tabC = await h.openTab(`${YT}/shorts/${sid(12)}`);
      await waitFor(async () => (await tabC.eval(pageState)).blocked, { timeout: 4000, label: 'direct link blocked' });
      await sleep(3500);
      assert((await tabC.eval(pageState)).paused === true, 'direct-link Short must be paused');
      await browser.cdp.send('Target.closeTarget', { targetId: tabC.targetId });
      assert((await count()) === 10, 'blocked Shorts must not count');
    });

    await scenario('Overlay content and "Continue to regular YouTube" button', async () => {
      const { root } = await browser.cdp.send('DOM.getDocument', { depth: -1, pierce: true }, tabA.session);
      const texts = [];
      const find = (n, pred, acc = []) => {
        if (pred(n)) acc.push(n);
        for (const c of [...(n.children ?? []), ...(n.shadowRoots ?? [])]) find(c, pred, acc);
        return acc;
      };
      find(root, (n) => n.nodeType === 3 && texts.push(n.nodeValue) && false);
      const all = texts.join(' ');
      for (const expected of ['Daily Shorts limit reached', '10 of 10', 'Time to focus on your goals, Umang!', 'Open Dayframe dashboard', 'Continue to regular YouTube', 'resets in']) {
        assert(all.includes(expected), `overlay missing "${expected}"`);
      }
      assert(!/bypass|ignore limit|watch anyway/i.test(all), 'overlay must not offer a bypass');
      const ghost = find(root, (n) => n.nodeName === 'BUTTON' && (n.attributes ?? []).includes('ghost'))[0];
      assert(ghost, 'continue button not found');
      const { model } = await browser.cdp.send('DOM.getBoxModel', { backendNodeId: ghost.backendNodeId }, tabA.session);
      const [x1, y1, , , x3, y3] = model.content;
      for (const type of ['mousePressed', 'mouseReleased'])
        await browser.cdp.send('Input.dispatchMouseEvent', { type, x: (x1 + x3) / 2, y: (y1 + y3) / 2, button: 'left', clickCount: 1 }, tabA.session);
      await waitFor(async () => (await tabA.eval('location.pathname')) === '/', { label: 'navigated to YouTube home' });
      await sleep(800);
      const s = await tabA.eval(pageState);
      assert(!s.blocked && s.paused === false && s.overflow === '', `home page must be untouched: ${JSON.stringify(s)}`);
    });

    await scenario('"Open Dayframe dashboard" opens the dashboard', async () => {
      await tabB.eval(pageState);
      const { root } = await browser.cdp.send('DOM.getDocument', { depth: -1, pierce: true }, tabB.session);
      const find = (n) => (n.nodeName === 'BUTTON' && (n.attributes ?? []).includes('primary') ? n : [...(n.children ?? []), ...(n.shadowRoots ?? [])].map(find).find(Boolean));
      const btn = find(root);
      const { model } = await browser.cdp.send('DOM.getBoxModel', { backendNodeId: btn.backendNodeId }, tabB.session);
      const [x1, y1, , , x3, y3] = model.content;
      for (const type of ['mousePressed', 'mouseReleased'])
        await browser.cdp.send('Input.dispatchMouseEvent', { type, x: (x1 + x3) / 2, y: (y1 + y3) / 2, button: 'left', clickCount: 1 }, tabB.session);
      await waitFor(async () => (await browser.cdp.send('Target.getTargets')).targetInfos.some((t) => t.type === 'page' && t.url === `chrome-extension://${ext}/index.html`), { label: 'dashboard tab' });
    });

    await scenario('Normal videos still play after the limit is reached', async () => {
      const t = await h.openTab(`${YT}/watch?v=regularVid2`);
      await sleep(2500);
      const s = await t.eval(pageState);
      assert(!s.blocked && s.paused === false, `regular video blocked: ${JSON.stringify(s)}`);
      await browser.cdp.send('Target.closeTarget', { targetId: t.targetId });
    });
  } finally {
    await stop(browser);
  }

  // --- Browser restart -------------------------------------------------------------------
  browser = await launch(bin, profile, port);
  h = helpers(browser.cdp);
  try {
    ext = await h.extensionId();
    const count = async () => (await h.sw(usageExpr)).days[today]?.ids.length ?? 0;

    await scenario('Browser restart keeps the allowance (still blocked, already-watched allowed)', async () => {
      assert((await count()) === 10, `count lost after restart: ${await count()}`);
      const t = await h.openTab(`${YT}/shorts/${sid(13)}`);
      await waitFor(async () => (await t.eval(pageState)).blocked, { label: 'blocked after restart' });
      await t.eval(`__nav('/shorts/${sid(3)}')`);
      await waitFor(async () => !(await t.eval(pageState)).blocked, { label: 'counted Short allowed' });
      await browser.cdp.send('Target.closeTarget', { targetId: t.targetId });
    });

    await scenario('Midnight reset: a new day unblocks open tabs and starts a fresh count', async () => {
      const t = await h.openTab(`${YT}/shorts/${sid(14)}`);
      await waitFor(async () => (await t.eval(pageState)).blocked, { label: 'blocked before reset' });
      // Simulate the date rolling over: today's usage becomes yesterday's.
      await h.sw(`chrome.storage.local.get('shorts').then(({ shorts }) => {
        const d = new Date(); d.setDate(d.getDate() - 1);
        const y = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
        const days = { ...shorts.days, [y]: shorts.days['${today}'] }; delete days['${today}'];
        return chrome.storage.local.set({ shorts: { days } });
      })`);
      await waitFor(async () => !(await t.eval(pageState)).blocked, { label: 'overlay removed after reset' });
      // The blocked video stays paused after unblocking; the user presses play.
      await t.eval(`document.getElementById('v').play()`);
      await waitFor(async () => (await count()) === 1, { label: 'fresh count after reset' });
      await browser.cdp.send('Target.closeTarget', { targetId: t.targetId });
    });

    await scenario('Strict mode: lowering applies now, raising/disabling waits until tomorrow', async () => {
      const dash = await h.openTab(`chrome-extension://${ext}/index.html`);
      await waitFor(async () => dash.eval(`!!document.querySelector('[aria-label="Digital wellbeing settings"]')`), { label: 'wellbeing widget' });
      await dash.eval(`document.querySelector('[aria-label="Digital wellbeing settings"]').click()`);
      await waitFor(async () => dash.eval(`!!document.querySelector('[role="switch"][aria-label="Strict mode"]')`), { label: 'settings section' });
      const click = (sel) => dash.eval(`document.querySelector('${sel}').click()`);
      await click('[role="switch"][aria-label="Strict mode"]');
      await sleep(200);
      for (let i = 0; i < 9; i++) {
        await click('[aria-label="Decrease limit"]');
        await sleep(60);
      }
      const settings = () => h.sw(`chrome.storage.local.get('settings').then(r => r.settings.wellbeing)`);
      let w = await settings();
      assert(w.strict && w.dailyLimit === 1 && w.pending === null, `tightening should apply now: ${JSON.stringify(w)}`);
      await click('[aria-label="Increase limit"]');
      await sleep(150);
      await click('[role="switch"][aria-label="Limit YouTube Shorts"]');
      await sleep(150);
      await click('[role="switch"][aria-label="Strict mode"]');
      await sleep(300);
      w = await settings();
      assert(w.enabled && w.dailyLimit === 1 && w.strict, `relaxing must not apply today: ${JSON.stringify(w)}`);
      assert(w.pending && w.pending.dailyLimit === 2 && !w.pending.enabled && !w.pending.strict && w.pending.effectiveDate > today, `pending wrong: ${JSON.stringify(w.pending)}`);
      const notice = await dash.eval(`document.body.innerText.includes('Scheduled for tomorrow')`);
      assert(notice, 'pending notice not shown');
      // Count is 1 of 1 now: a new Short is blocked.
      const t = await h.openTab(`${YT}/shorts/${sid(15)}`);
      await waitFor(async () => (await t.eval(pageState)).blocked, { label: 'blocked under strict limit' });
      // "Reset settings" must not bypass strict mode either.
      await dash.eval(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Reset settings').click()`);
      await sleep(200);
      await dash.eval(`[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent.trim() === 'Reset settings').click()`);
      await sleep(400);
      w = await settings();
      assert(w.strict && w.enabled && w.dailyLimit === 1, `reset bypassed strict mode: ${JSON.stringify(w)}`);
      assert((await t.eval(pageState)).blocked, 'still blocked after reset');
      await browser.cdp.send('Target.closeTarget', { targetId: t.targetId });
      await browser.cdp.send('Target.closeTarget', { targetId: dash.targetId });
    });

    await scenario('Existing Dayframe dashboard still works (widgets, tasks, no errors)', async () => {
      const dash = await h.openTab(`chrome-extension://${ext}/index.html`);
      const errors = [];
      const off = browser.cdp.on((m) => {
        if (m.sessionId === dash.session && m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
      });
      await dash.eval('location.reload()').catch(() => undefined);
      await waitFor(async () => dash.eval(`document.querySelectorAll('section h2').length >= 8`), { label: 'all widgets' });
      const titles = await dash.eval(`[...document.querySelectorAll('section h2')].map(h => h.textContent.trim())`);
      for (const t of ['Today’s tasks', 'Pomodoro', 'Weekly habit tracker', 'Quick notes', 'Weekly productivity', 'Digital wellbeing']) assert(titles.some((x) => x.includes(t)), `missing widget ${t}: ${titles}`);
      const text = await dash.eval(`document.querySelector('#w-wellbeing').closest('section').innerText`);
      assert(/1\s*\/\s*1\s*Shorts today/.test(text) && /Limit reached/.test(text), `wellbeing widget wrong: ${text}`);
      // Add a task through the existing UI.
      const input = `document.querySelector('input[aria-label="New task title"]')`;
      await dash.eval(`${input}.focus()`);
      await browser.cdp.send('Input.insertText', { text: 'E2E task' }, dash.session);
      await browser.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: String.fromCharCode(13) }, dash.session);
      await browser.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, dash.session);
      await waitFor(async () => (await h.sw(`chrome.storage.local.get('tasks').then(r => (r.tasks ?? []).some(t => t.title === 'E2E task'))`)) === true, { label: 'task saved' });
      off();
      assert(errors.length === 0, `page errors: ${errors.join('; ')}`);
    });
  } finally {
    await stop(browser);
    server.close();
    try {
      rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch {
      /* profile files may still be locked on Windows */
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} browser scenarios passed.`);
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

