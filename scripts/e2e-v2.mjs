#!/usr/bin/env node
/**
 * Browser integration tests for Dayframe V2 (Brave/Chromium, no dependencies).
 * Node 22's WebSocket drives the DevTools protocol. Fake sites (reddit, x.com, example,
 * instagram, music.youtube) are mapped to a local HTTPS server via --host-resolver-rules.
 *
 * Optional host permissions can't be granted by clicking in headless mode, so most
 * scenarios run against a copy of dist/ whose manifest pre-grants site access (as if the
 * user clicked "Allow"). The final scenarios use the real dist/ to check the no-access
 * fallback (plain network blocking).
 *
 *   npm run build && node scripts/e2e-v2.mjs
 */
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HOSTS = ['www.reddit.com', 'reddit.com', 'x.com', 'www.example.com', 'www.instagram.com', 'music.youtube.com', 'www.youtube.com', 'github.com'];

const SITE = (host) => `<!doctype html><html><head><title>${host}</title></head><body><h1 id="site">${host}</h1></body></html>`;
const REELS = `<!doctype html><html><head><title>Instagram</title></head><body style="margin:0;background:#000">
<video id="v" muted playsinline loop width="360" height="640"></video>
<script>
  const v = document.getElementById('v');
  const c = document.createElement('canvas'); c.width = 36; c.height = 64;
  const g = c.getContext('2d'); let f = 0;
  setInterval(() => { g.fillStyle = 'hsl(' + (f++ * 7 % 360) + ',80%,50%)'; g.fillRect(0, 0, 36, 64); }, 50);
  v.srcObject = c.captureStream(20);
  v.play().catch(() => {});
  window.__replace = (path) => { history.replaceState({}, '', path); v.play().catch(() => {}); };
</script></body></html>`;

function makeCert(dir) {
  const key = join(dir, 'key.pem');
  const cert = join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=dayframe.test'], { stdio: 'ignore' });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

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
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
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

function findBrowser() {
  if (process.env.BROWSER_PATH) return process.env.BROWSER_PATH;
  const la = process.env.LOCALAPPDATA ?? '';
  return [
    join(la, 'BraveSoftware/Brave-Browser/Application/brave.exe'),
    'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/brave-browser',
    '/usr/bin/brave',
    '/usr/bin/chromium',
  ].find((p) => existsSync(p));
}

async function launch(bin, profile, ext, port) {
  const portFile = join(profile, 'DevToolsActivePort');
  rmSync(portFile, { force: true });
  const args = [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-features=DisableLoadExtensionCommandLineSwitch', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`,
    `--host-resolver-rules=${HOSTS.map((h) => `MAP ${h} 127.0.0.1:${port}`).join(', ')}`,
    '--ignore-certificate-errors', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--window-size=1400,900', 'about:blank',
  ];
  const proc = spawn(bin, args, { stdio: 'ignore' });
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  if (!existsSync(portFile)) throw new Error('Browser did not start.');
  const [p, path] = readFileSync(portFile, 'utf8').trim().split('\n');
  return { proc, cdp: await CDP.connect(`ws://127.0.0.1:${p}${path}`) };
}

async function stop({ proc, cdp }) {
  await cdp.send('Browser.close').catch(() => undefined);
  cdp.close();
  await new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r)));
  await sleep(500);
}

function helpers(cdp) {
  let swUrl = null;
  const attach = async (targetId) => (await cdp.send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  async function evalIn(sessionId, expression) {
    const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(`Eval failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  }
  async function findWorker() {
    const { targetInfos } = await cdp.send('Target.getTargets');
    for (const t of targetInfos.filter((x) => x.type === 'service_worker' && x.url.startsWith('chrome-extension://') && x.url.endsWith('/background.js'))) {
      if (swUrl && t.url === swUrl) return t;
      const s = await attach(t.targetId);
      const name = await evalIn(s, `chrome.runtime.getManifest().name`).catch(() => null);
      await cdp.send('Target.detachFromTarget', { sessionId: s }).catch(() => undefined);
      if (name === 'Dayframe') {
        swUrl = t.url;
        return t;
      }
    }
    return null;
  }
  async function extensionId() {
    for (let i = 0; i < 60; i++) {
      const t = await findWorker();
      if (t) return new URL(t.url).host;
      await sleep(200);
    }
    throw new Error('Dayframe service worker not found.');
  }
  async function openTab(url) {
    const { targetId } = await cdp.send('Target.createTarget', { url });
    const session = await attach(targetId);
    await cdp.send('Runtime.enable', {}, session);
    await cdp.send('Page.enable', {}, session);
    const tab = { targetId, session, eval: (e) => evalIn(session, e), close: () => cdp.send('Target.closeTarget', { targetId }) };
    return tab;
  }
  async function sw(expression) {
    let t = await findWorker();
    if (!t) {
      const tab = await openTab(`chrome-extension://${new URL(swUrl).host}/index.html`);
      for (let i = 0; i < 30 && !t; i++) {
        await sleep(100);
        t = await findWorker();
      }
      await tab.close();
    }
    const s = await attach(t.targetId);
    try {
      return await evalIn(s, expression);
    } finally {
      await cdp.send('Target.detachFromTarget', { sessionId: s }).catch(() => undefined);
    }
  }
  return { extensionId, openTab, sw, evalIn };
}

async function waitFor(fn, { timeout = 8000, interval = 150, label = 'condition' } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn().catch((e) => e);
    if (last === true) return;
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label} (last: ${last instanceof Error ? last.message : last})`);
}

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
const assert = (c, m) => {
  if (!c) throw new Error(m);
};

const todayExpr = `(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); })()`;
const get = (key) => `chrome.storage.local.get('${key}').then(r => r['${key}'])`;
const clickText = (text, scope = 'document') =>
  `(() => { const el = [...${scope}.querySelectorAll('button, a, [role=menuitem]')].find(b => b.textContent.trim().includes(${JSON.stringify(text)}) && !b.disabled); if (!el) return false; el.click(); return true; })()`;

async function main() {
  if (!existsSync(join(DIST, 'manifest.json'))) throw new Error('dist/ is missing. Run `npm run build` first.');
  const bin = findBrowser();
  if (!bin) {
    console.log('No Brave/Chromium found; set BROWSER_PATH. Skipping.');
    return;
  }
  const tmp = mkdtempSync(join(tmpdir(), 'dayframe-e2e2-'));
  // A copy of dist/ with site access granted up front (what "Allow site access" grants).
  const granted = join(tmp, 'ext');
  cpSync(DIST, granted, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(granted, 'manifest.json'), 'utf8'));
  manifest.host_permissions = ['https://*/*', 'http://*/*'];
  writeFileSync(join(granted, 'manifest.json'), JSON.stringify(manifest, null, 2));

  const server = createServer(makeCert(tmp), (req, res) => {
    const host = (req.headers.host ?? '').split(':')[0];
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(host === 'www.instagram.com' && /^\/reels?\//.test(req.url ?? '') ? REELS : SITE(host));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  console.log(`Browser: ${bin}\n`);

  let browser = await launch(bin, join(tmp, 'profile'), granted, port);
  let h = helpers(browser.cdp);
  const errors = [];
  browser.cdp.on((m) => m.method === 'Runtime.exceptionThrown' && errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));

  try {
    const ext = await h.extensionId();
    const base = `chrome-extension://${ext}`;
    const today = await h.sw(todayExpr);
    const pageHost = (tab) => tab.eval(`location.href.startsWith('${base}/blocked.html') ? 'blocked' : location.hostname`);

    await scenario('Fresh install: storage is versioned and the dashboard renders with default widgets', async () => {
      const dash = await h.openTab(`${base}/index.html`);
      await waitFor(async () => (await dash.eval(`document.querySelectorAll('[data-widget]').length`)) >= 8, { label: 'widgets' });
      assert((await h.sw(get('schemaVersion'))) === 2, 'schemaVersion should be 2');
      const s = await h.sw(get('settings'));
      assert(s.userName === 'Umang' && s.grid.length === 15, `bad defaults: ${s.userName} ${s.grid?.length}`);
      const text = await dash.eval('document.body.innerText');
      assert(text.includes('Umang'), 'greeting should use Umang');
      await dash.close();
    });

    await scenario('Dashboard edit mode: add a widget, drag and resize without overlaps', async () => {
      const dash = await h.openTab(`${base}/index.html`);
      await waitFor(async () => (await dash.eval(`document.querySelectorAll('[data-widget]').length`)) >= 8, { label: 'widgets' });
      await dash.eval(`document.querySelector('[aria-label="Edit layout"]').click()`);
      await waitFor(() => dash.eval(clickText('Add widget')), { label: 'add widget menu' });
      await waitFor(() => dash.eval(clickText('Streaks')), { label: 'add streaks' });
      await waitFor(async () => !(await h.sw(get('settings'))).hiddenWidgets.includes('streaks'), { label: 'streaks shown' });
      // Drag "Quick links" with the mouse to the top-left.
      const box = await dash.eval(`(() => { const r = document.querySelector('[data-widget="links"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + 30]; })()`);
      const target = await dash.eval(`(() => { const r = document.querySelector('[data-widget="tasks"]').getBoundingClientRect(); return [r.x + 40, r.y + 30]; })()`);
      const mouse = (type, [x, y]) => browser.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }, dash.session);
      await mouse('mousePressed', box);
      for (let i = 1; i <= 10; i++) await mouse('mouseMoved', [box[0] + ((target[0] - box[0]) * i) / 10, box[1] + ((target[1] - box[1]) * i) / 10]);
      await mouse('mouseReleased', target);
      await waitFor(async () => {
        const g = (await h.sw(get('settings'))).grid;
        const l = g.find((i) => i.i === 'links');
        return l.x === 0 && l.y === 0;
      }, { label: 'links moved to top-left' });
      const overlapExpr = `(() => { const els = [...document.querySelectorAll('[data-widget]')]; const rs = els.map(e => [e.dataset.widget, e.getBoundingClientRect(), e.getAttribute('style')]); for (const [ia, a, sa] of rs) for (const [ib, b, sb] of rs) if (ia !== ib && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) return ia + ' ' + JSON.stringify(a) + ' ' + sa + ' vs ' + ib + ' ' + JSON.stringify(b) + ' ' + sb; return ''; })()`;
      const first = await dash.eval(overlapExpr);
      if (first) console.log('      transient overlap right after drop:', first);
      // Allow one frame for React to apply the saved layout, then require no overlap at all.
      await sleep(100);
      const overlap = await dash.eval(overlapExpr);
      assert(!overlap, `widgets overlap after drag: ${overlap}`);
      // Keyboard resize on the focused overlay.
      const before = (await h.sw(get('settings'))).grid.find((i) => i.i === 'links').h;
      await dash.eval(`document.querySelector('[data-widget="links"] [role="group"]').focus()`);
      await browser.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40, modifiers: 8 }, dash.session);
      await browser.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40, modifiers: 8 }, dash.session);
      await waitFor(async () => (await h.sw(get('settings'))).grid.find((i) => i.i === 'links').h === before + 1, { label: 'resized with Shift+ArrowDown' });
      await dash.eval(clickText('Restore default'));
      await waitFor(async () => (await h.sw(get('settings'))).hiddenWidgets.includes('streaks'), { label: 'restored default' });
      await dash.close();
    });

    await scenario('Zen mode opens with Z, shows timer and priority task, closes with Escape', async () => {
      await h.sw(`chrome.storage.local.set({ tasks: [{ id: 'z1', title: 'Write the report', priority: 'high', dueDate: ${todayExpr}, dueTime: null, completed: false, completedAt: null, order: 0, createdAt: 1, templateId: null, carriedFrom: null, carryDismissed: false, mandatory: false, link: null }] })`);
      const dash = await h.openTab(`${base}/index.html`);
      await waitFor(async () => (await dash.eval(`document.querySelectorAll('[data-widget]').length`)) >= 8, { label: 'widgets' });
      await dash.eval(`document.body.focus()`);
      await browser.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, text: 'z' }, dash.session);
      await browser.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 }, dash.session);
      await waitFor(() => dash.eval(`!!document.querySelector('[aria-label="Zen mode"][role="dialog"]')`), { label: 'zen open' });
      const t = await dash.eval(`document.querySelector('[role="dialog"][aria-label="Zen mode"]').innerText`);
      assert(t.includes('Write the report') && /\d\d:\d\d/.test(t), `zen content: ${t}`);
      await browser.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, dash.session);
      await waitFor(async () => !(await dash.eval(`!!document.querySelector('[aria-label="Zen mode"][role="dialog"]')`)), { label: 'zen closed' });
      await dash.close();
    });

    let reddit;
    await scenario('Deep Work: starting a session blocks distracting sites, including tabs already open', async () => {
      reddit = await h.openTab('https://www.reddit.com/r/all');
      await waitFor(async () => (await pageHost(reddit)) === 'www.reddit.com', { label: 'reddit loads before focus' });
      const dash = await h.openTab(`${base}/index.html`);
      await waitFor(() => dash.eval(`!!document.querySelector('[aria-label="Deep work"], [title="Start a Deep Work session"]')`), { label: 'deep work button' });
      await dash.eval(`document.querySelector('[title="Start a Deep Work session"]').click()`);
      await waitFor(() => dash.eval(clickText('Deep work · 25 min')), { label: 'start 25 min' });
      await waitFor(async () => (await h.sw(get('pomodoro'))).deep === true, { label: 'deep session saved' });
      await waitFor(async () => (await pageHost(reddit)) === 'blocked', { label: 'open reddit tab redirected', timeout: 6000 });
      await waitFor(async () => /Deep work session/i.test(await reddit.eval('document.body?.innerText ?? ""')), { label: 'blocking page rendered' });
      const text = await reddit.eval('document.body.innerText');
      assert(/reddit\.com is blocked/.test(text) && /Deep work session/i.test(text) && /\d\d:\d\d/.test(text), `blocked page content: ${text.slice(0, 300)}`);
      assert(text.includes('Umang'), 'blocking page is personalized');
      // New navigations are blocked too; unrelated sites are not.
      const t2 = await h.openTab('https://x.com/');
      await waitFor(async () => (await pageHost(t2)) === 'blocked', { label: 'x.com blocked on navigation' });
      const ok = await h.openTab('https://github.com/');
      await waitFor(async () => (await pageHost(ok)) === 'github.com', { label: 'github allowed' });
      const rules = await h.sw(`chrome.declarativeNetRequest.getDynamicRules()`);
      assert(rules.length >= 1 && rules[0].action.type === 'redirect', `rules: ${JSON.stringify(rules)}`);
      await Promise.all([t2.close(), ok.close(), dash.close()]);
    });

    await scenario('Page refresh on the blocking page does not bypass; allowlisted subdomain stays reachable', async () => {
      await reddit.eval('location.reload()').catch(() => undefined);
      await sleep(800);
      assert((await pageHost(reddit)) === 'blocked', 'refresh must keep the block');
      await h.sw(`chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...settings, focus: { ...settings.focus, allowlist: ['music.youtube.com'] } } }))`);
      await sleep(400);
      const m = await h.openTab('https://music.youtube.com/');
      await waitFor(async () => (await pageHost(m)) === 'music.youtube.com', { label: 'allowlisted subdomain' });
      const y = await h.openTab('https://www.youtube.com/');
      await waitFor(async () => (await pageHost(y)) === 'blocked', { label: 'parent domain blocked' });
      await Promise.all([m.close(), y.close()]);
    });

    await scenario('Non-strict: "Allow 5 minutes" appears after a 10 s wait and returns to the site', async () => {
      const btn = await reddit.eval(`[...document.querySelectorAll('button')].find(b => /Allow/.test(b.textContent))?.disabled`);
      assert(btn === true || btn === false, 'allow button missing');
      await waitFor(() => reddit.eval(`[...document.querySelectorAll('button')].some(b => /Allow reddit\\.com for 5 minutes/.test(b.textContent) && !b.disabled)`), { label: 'allow enabled', timeout: 13000 });
      await reddit.eval(clickText('Allow reddit.com for 5 minutes'));
      await waitFor(async () => (await pageHost(reddit)) === 'www.reddit.com', { label: 'back on reddit', timeout: 6000 });
      const a = await h.sw(get('allowances'));
      assert(a.length === 1 && a[0].domain === 'reddit.com', JSON.stringify(a));
      await h.sw(`chrome.storage.local.set({ allowances: [] })`);
      await waitFor(async () => (await pageHost(reddit)) === 'blocked', { label: 'blocked again after exception ends', timeout: 6000 });
    });

    await scenario('Ending the session unblocks open blocking pages automatically', async () => {
      const dash = await h.openTab(`${base}/index.html`);
      await waitFor(() => dash.eval(`!!document.querySelector('[aria-label="End deep work session"]')`), { label: 'end button' });
      await dash.eval(`document.querySelector('[aria-label="End deep work session"]').click()`);
      await waitFor(async () => (await pageHost(reddit)) === 'www.reddit.com', { label: 'returned to reddit', timeout: 8000 });
      assert((await h.sw(`chrome.declarativeNetRequest.getDynamicRules()`)).length === 0, 'rules should be cleared');
      await dash.close();
    });

    await scenario('Strict Deep Work: no pause, no early end, no exception on the blocking page', async () => {
      await h.sw(`chrome.storage.local.get('pomodoro').then(({ pomodoro }) => { const now = Date.now(); return chrome.storage.local.set({ pomodoro: { ...pomodoro, phase: 'focus', status: 'running', endsAt: now + 50 * 60000, remainingMs: 50 * 60000, durationMs: 50 * 60000, deep: true, strict: true, scheduleId: null, updatedAt: now } }); })`);
      await waitFor(async () => (await pageHost(reddit)) === 'blocked', { label: 'strict block' });
      await sleep(10_500);
      const t = await reddit.eval('document.body.innerText');
      assert(!/Allow reddit/.test(t) && /no bypass/i.test(t), `strict page should offer no bypass: ${t.slice(0, 300)}`);
      const dash = await h.openTab(`${base}/index.html`);
      await waitFor(() => dash.eval(`!!document.querySelector('#w-pomodoro')`), { label: 'pomodoro' });
      const st = await dash.eval(`(() => { const s = document.querySelector('#w-pomodoro').closest('section'); return { end: !!s.querySelector('[aria-label="End deep work session"]'), primaryDisabled: s.querySelector('.btn-primary').disabled, reset: s.querySelector('[aria-label="Reset timer"]').disabled }; })()`);
      assert(!st.end && st.primaryDisabled && st.reset, `strict controls: ${JSON.stringify(st)}`);
      // Completing the session (time passes) records a deep session and unblocks.
      await h.sw(`chrome.storage.local.get('pomodoro').then(({ pomodoro }) => chrome.storage.local.set({ pomodoro: { ...pomodoro, endsAt: Date.now() - 1000 } }))`);
      await h.sw(`chrome.runtime.sendMessage ? true : true`);
      await dash.eval(`chrome.runtime.sendMessage({ type: 'pomodoro:check' })`);
      await waitFor(async () => (await h.sw(get('stats'))).focusSessions.some((s) => s.deep && s.minutes === 50), { label: 'deep session recorded' });
      await waitFor(async () => (await pageHost(reddit)) === 'www.reddit.com', { label: 'unblocked after completion', timeout: 8000 });
      await dash.close();
    });

    await scenario('Task-to-Unlock: locked until the mandatory task is ticked on the blocking page', async () => {
      await h.sw(`chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({
        settings: { ...settings, unlock: { value: { enabled: true, sites: ['x.com'], requireMandatory: true, minTasks: 0, minFocusMin: 0 }, strict: false, pending: null } },
        tasks: [{ id: 'm1', title: 'Finish DSA set', priority: 'high', dueDate: ${todayExpr}, dueTime: null, completed: false, completedAt: null, order: 0, createdAt: 1, templateId: null, carriedFrom: null, carryDismissed: false, mandatory: true, link: null }],
      }))`);
      const t = await h.openTab('https://x.com/home');
      await waitFor(async () => (await pageHost(t)) === 'blocked', { label: 'x.com locked' });
      await waitFor(async () => /Finish DSA set/.test(await t.eval('document.body.innerText')), { label: 'pending task listed' });
      const text = await t.eval('document.body.innerText');
      assert(/0 \/ 1/.test(text), `progress shown: ${text.slice(0, 300)}`);
      await t.eval(`[...document.querySelectorAll('[role="checkbox"]')].find(c => c.getAttribute('aria-label').startsWith('Mark "Finish DSA set"')).click()`);
      await waitFor(async () => (await pageHost(t)) === 'x.com', { label: 'unlocked after task', timeout: 8000 });
      const stats = await h.sw(get('stats'));
      assert(stats.taskCompletions[today]?.includes('m1'), 'completion recorded');
      await t.close();
    });

    await scenario('Strict Task-to-Unlock: loosening is deferred and mandatory tasks are locked', async () => {
      const app = await h.openTab(`${base}/app.html#/unlock`);
      await waitFor(() => app.eval(`!!document.querySelector('[role="switch"][aria-label="Strict mode"]')`), { label: 'unlock page' });
      await h.sw(`chrome.storage.local.get('tasks').then(({ tasks }) => chrome.storage.local.set({ tasks: [...tasks, { id: 'm2', title: 'Gym', priority: 'high', dueDate: ${todayExpr}, dueTime: null, completed: false, completedAt: null, order: 1, createdAt: 1, templateId: null, carriedFrom: null, carryDismissed: false, mandatory: true, link: null }] }))`);
      await app.eval(`document.querySelector('[role="switch"][aria-label="Strict mode"]').click()`);
      await waitFor(async () => (await h.sw(get('settings'))).unlock.strict === true, { label: 'strict on' });
      await app.eval(`document.querySelector('[role="switch"][aria-label="Task-to-Unlock"]').click()`);
      await sleep(400);
      const u = (await h.sw(get('settings'))).unlock;
      assert(u.value.enabled === true && u.pending && u.pending.value.enabled === false && u.pending.effectiveDate > today, `turning off must wait: ${JSON.stringify(u)}`);
      // Un-marking today's mandatory task is refused.
      await app.eval(`[...document.querySelectorAll('li')].find(li => li.textContent.includes('Gym'))?.querySelector('button[aria-pressed="true"]')?.click()`);
      await sleep(300);
      assert((await h.sw(get('tasks'))).find((t) => t.id === 'm2').mandatory === true, 'mandatory flag must stay');
      const t = await h.openTab('https://x.com/');
      await waitFor(async () => (await pageHost(t)) === 'blocked', { label: 'still locked' });
      // Reset for later scenarios: simulate the next day applying the pending change.
      await h.sw(`chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...settings, unlock: { value: { ...settings.unlock.value, enabled: false }, strict: false, pending: null } } }))`);
      await waitFor(async () => (await pageHost(t)) === 'x.com', { label: 'unlocked next day', timeout: 8000 });
      await Promise.all([t.close(), app.close()]);
    });

    await scenario('Screen time: active tab time is recorded per site', async () => {
      // Nobody touches the keyboard during automated runs, so the OS reports the user as
      // idle after 2 minutes (and Dayframe correctly stops counting). Use a long threshold.
      await h.sw(`chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...settings, screenTime: { ...settings.screenTime, idleSeconds: 3600 } } }))`);
      await sleep(300);
      const idle = await h.sw(`chrome.idle.queryState(3600)`);
      assert(idle === 'active', `OS reports ${idle}; the machine may be locked`);
      const t = await h.openTab('https://www.example.com/');
      await waitFor(async () => (await pageHost(t)) === 'www.example.com', { label: 'example loads' });
      await browser.cdp.send('Target.activateTarget', { targetId: t.targetId });
      await sleep(4000);
      const other = await h.openTab('https://github.com/');
      await browser.cdp.send('Target.activateTarget', { targetId: other.targetId });
      await sleep(1500);
      await browser.cdp.send('Target.activateTarget', { targetId: t.targetId });
      await sleep(800);
      const st = await h.sw(get('screentime'));
      const day = st?.days?.[today] ?? {};
      assert((day['example.com'] ?? 0) >= 2000, `example.com time: ${JSON.stringify(day)}`);
      await other.close();
      await t.close();
    });

    await scenario('Daily site limit: blocks once used up and shows the reset countdown', async () => {
      // screentime is written only by the worker's tracker; let it settle before seeding.
      await sleep(1500);
      await h.sw(`chrome.storage.local.get(['settings', 'screentime']).then(({ settings, screentime }) => {
        const days = { ...(screentime?.days ?? {}) };
        days['${today}'] = { ...(days['${today}'] ?? {}), 'example.com': 61000 };
        return chrome.storage.local.set({ screentime: { days }, settings: { ...settings, limits: { value: { enabled: true, sites: [{ domain: 'example.com', minutes: 1 }] }, strict: true, pending: null } } });
      })`);
      await waitFor(async () => ((await h.sw(get('screentime'))).days[today]?.['example.com'] ?? 0) >= 61000, { label: 'usage seeded' });
      const t = await h.openTab('https://www.example.com/');
      await waitFor(async () => (await pageHost(t)) === 'blocked', { label: 'limit block' });
      await waitFor(async () => /Daily time limit reached/.test(await t.eval('document.body.innerText')), { label: 'limit text' });
      const text = await t.eval('document.body.innerText');
      assert(/reset in/i.test(text) && /\d\d:\d\d:\d\d/.test(text) && !/Allow example/.test(text), `limit page: ${text.slice(0, 300)}`);
      await h.sw(`chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...settings, limits: { value: { enabled: false, sites: [] }, strict: false, pending: null } } }))`);
      await t.close();
    });

    await scenario('Instagram Reels limiter counts Reels after 3 s and blocks past the limit', async () => {
      await h.sw(`chrome.storage.local.get('settings').then(({ settings }) => chrome.storage.local.set({ settings: { ...settings, reels: { enabled: true, dailyLimit: 2, timeLimitMin: 0, strict: false, pending: null } } }))`);
      await waitFor(async () => (await h.sw(`chrome.scripting.getRegisteredContentScripts().then(s => s.map(x => x.id))`)).includes('dayframe-instagram'), { label: 'reels script registered' });
      const t = await h.openTab('https://www.instagram.com/reels/ReelAAAA01/');
      const count = async () => (await h.sw(get('reels')))?.days?.[today]?.ids.length ?? 0;
      await waitFor(async () => (await count()) === 1, { label: 'reel 1', timeout: 9000 });
      await t.eval(`__replace('/reels/ReelBBBB02/')`);
      await waitFor(async () => (await count()) === 2, { label: 'reel 2', timeout: 9000 });
      await t.eval(`__replace('/reels/ReelCCCC03/')`);
      await waitFor(() => t.eval(`!!document.querySelector('dayframe-reels-block')`), { label: 'reels overlay', timeout: 4000 });
      await sleep(1500);
      assert((await t.eval(`document.getElementById('v').paused`)) === true, 'video must be paused');
      assert((await count()) === 2, 'blocked reel must not count');
      await t.close();
    });

    await scenario('Internal pages load without errors (focus, unlock, screen time, wellbeing, DSA, learning, projects, internships, analytics, achievements)', async () => {
      const before = errors.length;
      const app = await h.openTab(`${base}/app.html#/focus`);
      const routes = ['focus', 'unlock', 'screentime', 'wellbeing', 'dsa', 'learning', 'projects', 'internships', 'speak', 'analytics', 'achievements'];
      for (const r of routes) {
        await app.eval(`location.hash = '#/${r}'`);
        await waitFor(() => app.eval(`!!document.querySelector('main h1') && !document.querySelector('main [aria-busy="true"]')`), { label: `page ${r}` });
        await sleep(200);
      }
      assert(errors.length === before, `page errors: ${errors.slice(before).join(' | ')}`);
      await app.close();
    });

    await scenario('Speak & Reflect: topic, prep, recording, notes, scores, IDB storage, 5-day auto-delete in page and worker', async () => {
      const idb = (body) => `(async () => { const db = await new Promise((res, rej) => { const r = indexedDB.open('dayframe-speaking', 1); r.onupgradeneeded = () => r.result.createObjectStore('videos', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); try { ${body} } finally { db.close(); } })()`;
      const listVideos = idb(`return await new Promise((res) => { const q = db.transaction('videos').objectStore('videos').getAll(); q.onsuccess = () => res(q.result.map(v => ({ id: v.id, size: v.size, createdAt: v.createdAt }))); });`);
      const countVideos = idb(`return await new Promise((res) => { db.transaction('videos').objectStore('videos').count().onsuccess = (e) => res(e.target.result); });`);
      const backdate = (id, ms) => idb(`return await new Promise((res) => { const st = db.transaction('videos', 'readwrite').objectStore('videos'); const g = st.get('${id}'); g.onsuccess = () => { const v = g.result; v.createdAt = Date.now() - ${ms}; st.put(v).onsuccess = () => res(true); }; });`);
      const typeInto = (selector, value) => `(() => { const i = document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`;
      const TOPIC = 'input[placeholder^="e.g."]';
      const app = await h.openTab(`${base}/app.html#/speak`);
      await waitFor(() => app.eval(`!!document.querySelector('${TOPIC}')`), { label: 'speak page' });
      // The topic is required before anything starts.
      await app.eval(clickText('Start preparing'));
      await waitFor(() => app.eval(`document.body.innerText.includes('Enter what you will speak about first')`), { label: 'topic required' });
      await app.eval(typeInto(TOPIC, 'My favourite project'));
      await app.eval(clickText('Start preparing'));
      await waitFor(() => app.eval(`['0:30', '0:29'].includes(document.querySelector('[data-testid=countdown]')?.textContent)`), { label: '30 s preparation' });
      assert((await app.eval(`document.querySelector('[data-testid=active-topic]').textContent`)) === 'My favourite project', 'topic shown while preparing');
      await app.eval(clickText('Start recording now'));
      await waitFor(() => app.eval(`document.body.innerText.includes('REC') && document.querySelector('[data-testid=countdown]').textContent.startsWith('4:5')`), { label: 'recording with 5-minute clock' });
      assert((await app.eval(`document.querySelector('[data-testid=active-topic]').textContent`)) === 'My favourite project', 'topic shown while recording');
      await sleep(3500);
      await app.eval(clickText('Stop & save'));
      await waitFor(() => app.eval(`!!document.querySelector('video[aria-label^="Recording:"]')`), { timeout: 15000, label: 'review player' });
      const vids = await app.eval(listVideos);
      assert(vids.length === 1 && vids[0].size > 1000, `video stored in IndexedDB: ${JSON.stringify(vids)}`);
      const sess = (await h.sw(get('speaking'))).sessions;
      assert(sess.length === 1 && sess[0].topic === 'My favourite project' && sess[0].hasVideo && sess[0].durationSec >= 3 && sess[0].durationSec <= 6, `session saved: ${JSON.stringify(sess)}`);
      assert(Math.abs(sess[0].videoExpiresAt - sess[0].createdAt - 5 * 86400000) < 1000, 'expires 5 days after creation');
      assert(sess[0].id === vids[0].id, 'video and session share an id');
      // Timestamped note, self-assessment, streak.
      await app.eval(typeInto('input[aria-label="Note text"]', 'Said "he go"'));
      await app.eval(clickText('Add at current time'));
      await app.eval(`document.querySelector('[role=radiogroup][aria-labelledby="score-confidence"] [aria-label="4 of 5"]').click()`);
      await app.eval(`document.querySelector('[role=radiogroup][aria-labelledby="score-eyeContact"] [aria-label="2 of 5"]').click()`);
      await waitFor(async () => { const s = (await h.sw(get('speaking'))).sessions[0]; return s.notes.length === 1 && s.notes[0].text === 'Said "he go"' && s.scores.confidence === 4 && s.scores.eyeContact === 2; }, { label: 'notes and scores saved' });
      assert(await app.eval(`document.body.innerText.includes('1 day')`), 'streak is 1 day');
      // Manual deletion keeps topic, scores and notes.
      await app.eval(clickText('Delete video'));
      await waitFor(() => app.eval(clickText('Delete video', 'document.querySelector("dialog[open]")')), { label: 'confirm delete' });
      await waitFor(async () => !(await h.sw(get('speaking'))).sessions[0].hasVideo && (await app.eval(countVideos)) === 0, { label: 'manual deletion' });
      const s0 = (await h.sw(get('speaking'))).sessions[0];
      assert(s0.topic === 'My favourite project' && s0.scores.confidence === 4 && s0.notes.length === 1, 'metadata kept after manual delete');
      await app.close();

      // Automatic deletion: a stored video older than 5 days is removed when Dayframe opens.
      const rec = await h.openTab(`${base}/app.html#/speak`);
      await waitFor(() => rec.eval(`!!document.querySelector('${TOPIC}')`), { label: 'speak page 2' });
      await rec.eval(typeInto(TOPIC, 'Second topic'));
      await rec.eval(clickText('Start preparing'));
      await waitFor(() => rec.eval(`!!document.querySelector('[data-testid=countdown]')`), { label: 'prep 2' });
      await rec.eval(clickText('Start recording now'));
      await sleep(2500);
      await rec.eval(clickText('Stop & save'));
      await waitFor(async () => (await h.sw(get('speaking'))).sessions.length === 2, { timeout: 15000, label: 'second session' });
      const second = (await h.sw(get('speaking'))).sessions.find((s) => s.topic === 'Second topic');
      await rec.eval(backdate(second.id, 5 * 86400000 + 5000));
      await rec.close();
      const reopened = await h.openTab(`${base}/index.html`);
      await waitFor(async () => (await h.sw(get('speaking'))).sessions.find((s) => s.id === second.id).hasVideo === false, { label: 'auto-delete on open' });
      assert((await reopened.eval(countVideos)) === 0, 'video removed from IndexedDB');
      const after = (await h.sw(get('speaking'))).sessions.find((s) => s.id === second.id);
      assert(after.topic === 'Second topic' && after.videoDeletedAt > 0, 'topic kept, deletion recorded');

      // The worker heartbeat cleans up too, with no speaking page involved.
      await reopened.eval(idb(`return await new Promise((res) => { db.transaction('videos', 'readwrite').objectStore('videos').put({ id: 'sp-worker-test', blob: new Blob(['x']), mime: 'video/webm', createdAt: Date.now() - 6 * 86400000, size: 1 }).onsuccess = () => res(true); });`));
      await reopened.close();
      await h.sw(`chrome.alarms.create('df-tick', { when: Date.now() + 300, periodInMinutes: 1 })`);
      await waitFor(async () => (await h.sw(countVideos)) === 0, { timeout: 15000, label: 'worker cleanup' });
    });

    await scenario('DSA + Internships: data entered on pages shows up in Today’s agenda and tasks', async () => {
      const app = await h.openTab(`${base}/app.html#/dsa`);
      await waitFor(() => app.eval(clickText('Add problem')), { label: 'add problem' });
      await waitFor(() => app.eval(`!!document.querySelector('#problem-form input')`), { label: 'editor' });
      await app.eval(`document.querySelector('#problem-form input').focus()`);
      await browser.cdp.send('Input.insertText', { text: 'Two Sum' }, app.session);
      await app.eval(`(() => { const s = [...document.querySelectorAll('#problem-form select')][1]; s.value = 'solved'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await app.eval(clickText('Save', `document.querySelector('dialog[open]')`));
      await waitFor(async () => (await h.sw(get('dsa'))).problems.some((p) => p.title === 'Two Sum' && p.solvedDate === today), { label: 'problem saved as solved' });
      // An interview today via storage, then the agenda shows it.
      await h.sw(`chrome.storage.local.set({ internships: { weeklyGoal: 5, apps: [{ id: 'a1', company: 'Acme', role: 'SDE Intern', location: '', link: '', status: 'interview', appliedDate: ${todayExpr}, deadline: null, contactName: '', contactEmail: '', notes: '', interviews: [{ id: 'i1', date: ${todayExpr}, time: '23:59', round: 'Tech round', notes: '' }], followUp: null, history: [{ status: 'interview', at: 1 }], createdAt: 1, updatedAt: 1, order: 0 }] } })`);
      const dash = await h.openTab(`${base}/index.html`);
      await waitFor(async () => /Tech round: Acme/.test(await dash.eval(`document.querySelector('#w-agenda').closest('section').innerText`)), { label: 'interview in agenda' });
      await app.eval(`location.hash = '#/internships'`);
      await waitFor(async () => /Acme/.test(await app.eval('document.body.innerText')), { label: 'kanban shows app' });
      await Promise.all([dash.close(), app.close()]);
    });

    await scenario('Performance: New Tab with a year of heavy history renders quickly', async () => {
      await h.sw(`(async () => {
        const pad = (n) => String(n).padStart(2, '0');
        const key = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
        const taskCompletions = {}, screen = {}, log = {}, completions = {};
        const focusSessions = [];
        for (let i = 0; i < 365; i++) {
          const d = new Date(); d.setDate(d.getDate() - i); const k = key(d);
          taskCompletions[k] = Array.from({ length: 6 }, (_, j) => 't' + i + '_' + j);
          screen[k] = Object.fromEntries(Array.from({ length: 40 }, (_, j) => ['site' + j + '.com', 60000 * (j + 1)]));
          log[k] = ['p' + i];
          completions[k] = true;
          for (let j = 0; j < 3; j++) focusSessions.push({ id: 'f' + i + '_' + j, completedAt: d.getTime() - j * 3600000, minutes: 25, deep: j === 0 });
        }
        const problems = Array.from({ length: 500 }, (_, i) => ({ id: 'p' + i, title: 'Problem ' + i, url: '', platform: 'LeetCode', difficulty: ['easy','medium','hard'][i % 3], topics: ['Arrays', 'Graphs'], status: 'solved', notes: 'x'.repeat(200), solutionUrl: '', createdAt: 1, solvedDate: key(new Date()), reviewOn: null, reviewCount: 1 }));
        const apps = Array.from({ length: 300 }, (_, i) => ({ id: 'a' + i, company: 'Company ' + i, role: 'SDE Intern', location: 'Remote', link: '', status: ['saved','applied','oa','interview','offer','rejected'][i % 6], appliedDate: key(new Date()), deadline: null, contactName: '', contactEmail: '', notes: 'n'.repeat(300), interviews: [], followUp: null, history: [{ status: 'applied', at: 1 }], createdAt: 1, updatedAt: 1, order: i }));
        const { settings } = await chrome.storage.local.get('settings');
        await chrome.storage.local.set({
          stats: { taskCompletions, focusSessions },
          screentime: { days: screen },
          dsa: { problems, dailyGoal: 2, weeklyGoal: 10, log },
          internships: { apps, weeklyGoal: 5 },
          habits: [{ id: 'h1', name: 'Run', icon: 'dumbbell', createdAt: 0, order: 0, completions }],
          settings: { ...settings, hiddenWidgets: [] },
        });
        return (await chrome.storage.local.getBytesInUse(null));
      })()`);
      const bytes = await h.sw(`chrome.storage.local.getBytesInUse(null)`);
      const times = [];
      for (let run = 0; run < 3; run++) {
        const dash = await h.openTab(`${base}/index.html`);
        await waitFor(async () => (await dash.eval(`document.querySelectorAll('[data-widget]').length`)) >= 14, { label: 'all 14 widgets', timeout: 15000 });
        await waitFor(() => dash.eval(`performance.getEntriesByName('dayframe:interactive').length > 0`), { label: 'mark' });
        times.push(await dash.eval(`Math.round(performance.getEntriesByName('dayframe:interactive')[0].startTime)`));
        await dash.close();
      }
      const best = Math.min(...times);
      console.log(`      storage: ${(bytes / 1024 / 1024).toFixed(2)} MB · New Tab interactive (all widgets shown): ${times.join(' / ')} ms`);
      assert(best < 1500, `New Tab too slow: ${times}`);
      const app = await h.openTab(`${base}/app.html#/analytics`);
      await waitFor(() => app.eval(`!!document.querySelector('main h1') && document.querySelectorAll('.recharts-surface').length > 0`), { label: 'analytics with charts', timeout: 15000 });
      await app.close();
    });

    await scenario('Upgrade from Dayframe 1.x data: the worker migrates on start, keeps data, makes a backup', async () => {
      await h.sw(`chrome.storage.local.clear().then(() => chrome.storage.local.set({
        schemaVersion: 1,
        settings: { userName: 'Umang', theme: 'dark', accent: '#74deb0', hiddenWidgets: ['links'], layout: [[['tasks'], ['pomodoro', 'habits'], ['agenda', 'notes']], [['links'], ['analytics'], ['wellbeing']]], wellbeing: { enabled: true, dailyLimit: 6, strict: false, pending: null } },
        tasks: [{ id: 'old1', title: 'Task from 1.x', priority: 'high', dueDate: ${todayExpr}, dueTime: null, completed: false, completedAt: null, order: 0, createdAt: 1, templateId: null, carriedFrom: null, carryDismissed: false }],
        stats: { taskCompletions: {}, focusSessions: [{ id: 'f1', completedAt: Date.now() - 3600000, minutes: 25 }] },
      }))`);
      // chrome.runtime.reload() unloads a command-line extension in headless mode, so restart
      // the browser instead: an update runs the same boot path (migrations on worker start).
      await stop(browser);
      browser = await launch(bin, join(tmp, 'profile'), granted, port);
      h = helpers(browser.cdp);
      const ext2 = await h.extensionId();
      await waitFor(async () => (await h.sw(get('schemaVersion'))) === 2, { label: 'migrated', timeout: 10000 });
      const s = await h.sw(get('settings'));
      assert(s.wellbeing.dailyLimit === 6 && s.wellbeing.timeLimitMin === 0 && s.hiddenWidgets.includes('links') && s.hiddenWidgets.includes('heatmap') && s.hiddenWidgets.includes('speaking') && s.grid.length === 15, `settings: ${JSON.stringify(s).slice(0, 300)}`);
      const backup = await h.sw(get('backup:v1'));
      assert(backup?.data?.tasks?.[0]?.id === 'old1', 'backup missing');
      const dash = await h.openTab(`chrome-extension://${ext2}/index.html`);
      await waitFor(async () => /Task from 1\.x/.test(await dash.eval('document.body.innerText')), { label: 'old task visible' });
      assert(!(await dash.eval(`!!document.querySelector('[data-widget="links"]')`)), 'hidden widget must stay hidden');
      await dash.close();
    });
  } finally {
    await stop(browser);
  }

  // --- Without site access: the real dist/ ---------------------------------------------
  browser = await launch(bin, join(tmp, 'profile-plain'), DIST, port);
  h = helpers(browser.cdp);
  try {
    const ext = await h.extensionId();
    await scenario('Without site access: Deep Work still blocks via a plain network block', async () => {
      await h.sw(`chrome.storage.local.get('pomodoro').then(({ pomodoro }) => { const now = Date.now(); return chrome.storage.local.set({ pomodoro: { ...(pomodoro ?? {}), phase: 'focus', status: 'running', endsAt: now + 25 * 60000, remainingMs: 25 * 60000, durationMs: 25 * 60000, deep: true, strict: false, scheduleId: null, cycleCount: 0, updatedAt: now } }); })`);
      await waitFor(async () => (await h.sw(`chrome.declarativeNetRequest.getDynamicRules()`)).some((r) => r.action.type === 'block'), { label: 'block rule' });
      const { targetId } = await browser.cdp.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await browser.cdp.send('Target.attachToTarget', { targetId, flatten: true });
      await browser.cdp.send('Page.enable', {}, sessionId);
      const nav = await browser.cdp.send('Page.navigate', { url: 'https://www.reddit.com/' }, sessionId);
      assert(/BLOCKED_BY_CLIENT/.test(nav.errorText ?? ''), `expected network block, got ${JSON.stringify(nav)}`);
      const ok = await browser.cdp.send('Page.navigate', { url: 'https://github.com/' }, sessionId);
      assert(!ok.errorText, `github should load: ${ok.errorText}`);
      assert(ext.length > 10, 'extension id');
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
  console.log(`\n${results.length - failed.length}/${results.length} V2 browser scenarios passed.`);
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
