// End-to-end UI tests in headless Chrome against the simulated routers (mock_router.py must be running).
// A: Android app screen (assets/index.html) with a stand-in for the Java bridge.
// B: browser overlay via the userscript on the router's own page.  C: the bookmarklet.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/npm-tools/node_modules/playwright');

const ROOT = new URL('..', import.meta.url).pathname;
const SHOTS = ROOT + 'build/shots/';
fs.mkdirSync(SHOTS, { recursive: true });
const PASS = 'Test#Pass123';
let failures = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failures++; };
const state = async (port) => (await fetch(`http://127.0.0.1:${port}/__state`)).json();
const setLte = async (port, mode, lte) => {
  // test helper: put the simulated router back to a known setting through its own API (fresh session)
  const { execSync } = await import('node:child_process');
  execSync(`python3 -c "
import sys; sys.path.insert(0,'/home/claude/repos/Salamek_huawei-lte-api')
from huawei_lte_api.Connection import Connection; from huawei_lte_api.Client import Client
with Connection('http://127.0.0.1:${port}/', username='admin', password='${PASS}') as c:
    cl=Client(c); nm=cl.net.net_mode(); cl.net.set_net_mode(lteband='${lte}', networkband=nm['NetworkBand'], networkmode='${mode}')"`);
};

const BRIDGE_SHIM = `
window.HBridge = {
  request(id, method, url, headersJson, body) {
    fetch(url, { method, headers: JSON.parse(headersJson || '{}'), body: method === 'GET' ? undefined : body, credentials: 'include' })
      .then(async (r) => { const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); return { status: r.status, headers: h, body: await r.text() }; })
      .catch((e) => ({ error: String(e) }))
      .then((o) => window.__hbResolve(id, JSON.stringify(o)));
  },
  setCookie() {}, clearCookies() {},
  prefGet(k) { return localStorage.getItem('pref.' + k); },
  prefSet(k, v) { localStorage.setItem('pref.' + k, v); },
  prefRemove(k) { localStorage.removeItem('pref.' + k); },
};`;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

// ------------------------------------------------------------------ A: Android app screen
{
  console.log('\n--- A: Android app screen (H112 profile) ---');
  await setLte(8081, '00', '15');
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route('http://127.0.0.1:8081/__app/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    let body = fs.readFileSync(ROOT + 'build/apk/assets/' + name, 'utf8');
    if (name === 'index.html') body = body.replace('<script src="core.js">', `<script>${BRIDGE_SHIM}</script><script src="core.js">`);
    route.fulfill({ body, contentType: name.endsWith('.html') ? 'text/html' : 'text/javascript' });
  });
  await page.goto('http://127.0.0.1:8081/__app/index.html');
  await page.waitForSelector('form[data-form=connect]');
  await page.screenshot({ path: SHOTS + 'A1-connect.png' });
  ok(await page.inputValue('input[name=base]') === 'http://192.168.8.1', 'router address defaults to 192.168.8.1');

  await page.fill('input[name=base]', 'http://127.0.0.1:8081');
  await page.fill('input[name=pass]', 'wrong-password');
  await page.click('button[type=submit]');
  await page.waitForSelector('.err');
  ok((await page.textContent('.err')).includes('Wrong username or password'), 'wrong password shows a clear error');
  await page.screenshot({ path: SHOTS + 'A2-wrong-password.png' });

  await page.fill('input[name=pass]', PASS);
  await page.click('button[type=submit]');
  await page.waitForSelector('.ro-band', { timeout: 15000 });
  ok((await page.textContent('.ro-band')).trim() === 'B3', 'dashboard shows the connected band B3');
  ok((await page.textContent('.dev')).includes('5G CPE Pro'), 'header shows the router model');
  const chips = await page.$$eval('.chip', (els) => els.map((e) => e.dataset.b + (e.classList.contains('on') ? '*' : '')));
  ok(chips.join(',') === '5*,8,20,28,1*,3*,32,34,39,7,38,40,41,42,43', `band tiles grouped by frequency, B1/B3/B5 on: ${chips.join(',')}`);
  ok(await page.$('.chip.live[data-b="3"]') !== null, 'live marker on B3');
  await page.waitForTimeout(400);
  await page.screenshot({ path: SHOTS + 'A3-dashboard.png', fullPage: true });

  // choose B1 only, 4G only
  await page.click('.chip[data-b="3"]');
  await page.click('.chip[data-b="5"]');
  await page.click('.modes button[data-m="03"]');
  const label = await page.textContent('[data-act=apply]');
  ok(label.trim() === 'Apply B1, 4G only', `apply button names the change: "${label.trim()}"`);
  await page.screenshot({ path: SHOTS + 'A4-pending.png', fullPage: true });
  await page.click('[data-act=apply]');
  await page.waitForSelector('.ro-empty b:text("Reconnecting…")', { timeout: 8000 });
  await page.screenshot({ path: SHOTS + 'A5-reconnecting.png' });
  let st = await state(8081);
  ok(st.lte_band === '1' && st.net_mode === '03', `router now LTEBand=${st.lte_band} mode=${st.net_mode}`);
  await page.waitForSelector('.hist li', { timeout: 20000 });
  ok((await page.textContent('.hist li')).includes('Connected on B1, tower 100101 sector 12'), 'result logged: landed on B1, tower 100101 sector 12');
  ok((await page.textContent('.ro-band')).trim() === 'B1', 'readout switched to B1');

  // save preset and use it
  await page.click('[data-act=save-open]');
  await page.fill('#pname', 'B1 only');
  await page.click('[data-act=save]');
  ok((await page.textContent('#presets')).includes('B1 only'), 'combination saved');
  await page.click('.chip[data-b="3"]');
  await page.click('[data-act=apply]');
  await page.waitForFunction(() => document.querySelectorAll('.hist li').length >= 2, null, { timeout: 25000 });
  st = await state(8081);
  ok(st.lte_band === '5', `B1 + B3 applied (LTEBand=${st.lte_band})`);
  await page.click('.preset .pa');
  await page.waitForFunction(() => document.querySelectorAll('.hist li').length >= 3, null, { timeout: 25000 });
  st = await state(8081);
  ok(st.lte_band === '1', 'one tap on the saved combination re-applies B1 only');
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOTS + 'A6-after-changes.png', fullPage: true });

  // expired session: app logs in again silently with the remembered password
  await fetch('http://127.0.0.1:8081/__expire', { method: 'POST' });
  await page.click('[data-act=reset]');
  await page.waitForFunction(() => document.querySelectorAll('.hist li').length >= 4, null, { timeout: 25000 });
  st = await state(8081);
  ok(st.lte_band === '7fffffffffffffff' && st.net_mode === '00', 'after session expiry, Reset to automatic still works (silent re-login)');
  ok((await page.textContent('#lock')).includes('Tower lock'), 'tower-lock note shown (router says not supported)');

  // restart: remembered credentials auto-connect
  await page.reload();
  await page.waitForSelector('.ro-band', { timeout: 15000 });
  ok(true, 'reopening the app reconnects automatically with the remembered password');
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
  await setLte(8081, '00', '15');
}

// ------------------------------------------------------------------ A2: other firmware generations
for (const [port, name, expectNote] of [[8082, 'B525 (legacy login)', false], [8083, 'E3372 (base64 login, no band list)', true]]) {
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  await page.route(`http://127.0.0.1:${port}/__app/**`, (route) => {
    const n = new URL(route.request().url()).pathname.split('/').pop();
    let body = fs.readFileSync(ROOT + 'build/apk/assets/' + n, 'utf8');
    if (n === 'index.html') body = body.replace('<script src="core.js">', `<script>${BRIDGE_SHIM}</script><script src="core.js">`);
    route.fulfill({ body, contentType: n.endsWith('.html') ? 'text/html' : 'text/javascript' });
  });
  await page.goto(`http://127.0.0.1:${port}/__app/index.html`);
  await page.fill('input[name=base]', `http://127.0.0.1:${port}`);
  await page.fill('input[name=pass]', PASS);
  await page.click('button[type=submit]');
  await page.waitForSelector('.ro-band', { timeout: 15000 });
  const note = (await page.textContent('#bands')).includes('doesn’t list its supported bands');
  ok(note === expectNote, `${name}: dashboard loads${expectNote ? ', common bands shown with a note' : ''}`);
  await page.click('.chip[data-b="1"]');
  await page.click('[data-act=apply]');
  await page.waitForSelector('.hist li', { timeout: 25000 });
  const st = await state(port);
  ok(st.lte_band !== '7FFFFFFFFFFFFFFF', `${name}: band change applied (LTEBand=${st.lte_band})`);
  if (port === 8083) await page.screenshot({ path: SHOTS + 'A7-stick-common-bands.png', fullPage: true });
  await page.click('[data-act=reset]');
  await page.waitForFunction(() => document.querySelectorAll('.hist li').length >= 2, null, { timeout: 25000 });
  ok((await state(port)).lte_band === '7FFFFFFFFFFFFFFF', `${name}: reset to all bands`);
  await ctx.close();
}

// ------------------------------------------------------------------ B: userscript on the router page
{
  console.log('\n--- B: userscript overlay on the router page ---');
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('http://127.0.0.1:8081/html/content.html');
  await page.addScriptTag({ content: fs.readFileSync(ROOT + 'dist/band-switch.user.js', 'utf8') });
  const launcher = page.locator('button[aria-label="Open Band Switch"]');
  await launcher.waitFor({ timeout: 5000 });
  ok(true, 'userscript detects the Huawei router and adds the Bands button');
  await page.screenshot({ path: SHOTS + 'B1-launcher.png' });
  await launcher.click();
  const panel = page.locator('#hbands-host');
  await panel.locator('form[data-form=connect]').waitFor();
  ok(await panel.locator('input[name=base]').count() === 0, 'no address field on the router page (uses the page origin)');
  await panel.locator('input[name=pass]').fill(PASS);
  await panel.locator('button[type=submit]').click();
  await panel.locator('.ro-band').waitFor({ timeout: 15000 });
  ok((await panel.locator('.ro-band').textContent()).trim() === 'B3', 'overlay dashboard shows B3 after logging in from the panel');
  const vp = await page.$eval('meta[name=viewport]', (m) => m.content);
  ok(vp.includes('width=device-width'), 'phone viewport set while the panel is open');
  await page.screenshot({ path: SHOTS + 'B2-overlay.png' });
  await panel.locator('.chip[data-b="1"]').click();
  await panel.locator('.chip[data-b="5"]').click();
  await panel.locator('[data-act=apply]').click();
  await panel.locator('.hist li').waitFor({ timeout: 25000 });
  ok((await state(8081)).lte_band === '4', 'overlay applied B3 only');
  await panel.locator('[data-act=close]').first().click();
  await launcher.waitFor({ state: 'visible' });
  ok(!(await page.$('meta[name=viewport][data-hb]')), 'closing restores the page');
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`);
  await ctx.close();
  await setLte(8081, '00', '15');
}

// ------------------------------------------------------------------ C: bookmarklet while already logged in
{
  console.log('\n--- C: bookmarklet, router session already logged in ---');
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:8081/html/content.html');
  // log in "through the router's own page": use the core client in the page itself
  await page.addScriptTag({ path: ROOT + 'src/core.js' });
  await page.evaluate(async (p) => { const c = new HBands.HuaweiClient(new HBands.FetchTransport(), location.origin); await c.init(); await c.login('admin', p); }, PASS);
  const bm = fs.readFileSync(ROOT + 'dist/band-switch-bookmarklet.txt', 'utf8').trim();
  ok(bm.startsWith('javascript:') && !/[\n\r]/.test(bm), 'bookmarklet is a single javascript: line');
  await page.evaluate((code) => { (0, eval)(decodeURIComponent(code)); }, bm.slice('javascript:'.length));
  await page.locator('#hbands-host .ro-band').waitFor({ timeout: 15000 });
  ok(true, 'bookmarklet opens straight to the dashboard when the router session is already logged in');
  await page.evaluate((code) => { (0, eval)(decodeURIComponent(code)); }, bm.slice('javascript:'.length));
  ok(await page.$eval('#hbands-host', (h) => h.style.display) === 'none', 'tapping the bookmarklet again closes the panel');
  await ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} FAILED` : '\nALL PASS');
process.exit(failures ? 1 : 0);
