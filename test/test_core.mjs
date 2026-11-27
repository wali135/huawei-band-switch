// Node tests for src/core.js against the simulated routers (test/mock_router.py must be running).
import fs from 'node:fs';
import vm from 'node:vm';
import nodeCrypto from 'node:crypto';

vm.runInThisContext(fs.readFileSync(new URL('../src/core.js', import.meta.url), 'utf8'));
const H = globalThis.HBands;
const PASS = 'Test#Pass123';
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Same job as the Android Java layer: manual redirects + cookie jar (Set-Cookie can arrive on a 302). */
class NodeTransport {
  constructor() { this.jar = new Map(); this.log = []; }
  setCookie(url, cookie) {
    const kv = String(cookie).split(';')[0]; const i = kv.indexOf('=');
    if (i > 0 && !this.jar.has(kv.slice(0, i).trim())) this.jar.set(kv.slice(0, i).trim(), kv.slice(i + 1));
  }
  async request({ method, url, headers, body }) {
    let u = url, m = method, b = body;
    for (let hop = 0; hop < 5; hop++) {
      const h = { ...headers };
      if (this.jar.size) h.Cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
      let r;
      try { r = await fetch(u, { method: m, headers: h, body: m === 'GET' ? undefined : b, redirect: 'manual' }); }
      catch (e) { throw new H.HuaweiError(-1); }
      for (const c of r.headers.getSetCookie()) {
        const kv = c.split(';')[0]; const i = kv.indexOf('=');
        this.jar.set(kv.slice(0, i).trim(), kv.slice(i + 1));
      }
      this.log.push(`${m} ${new URL(u).pathname} -> ${r.status}`);
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
        u = new URL(r.headers.get('location'), u).href; m = 'GET'; b = undefined; await r.text(); continue;
      }
      const hh = {}; r.headers.forEach((v, k) => { hh[k.toLowerCase()] = v; });
      return { status: r.status, headers: hh, body: await r.text() };
    }
    throw new Error('too many redirects');
  }
}
const state = async (port) => (await fetch(`http://127.0.0.1:${port}/__state`)).json();

// ---------------------------------------------------------------- crypto vs node:crypto
{
  let good = true;
  for (const len of [0, 1, 3, 55, 56, 57, 63, 64, 65, 119, 120, 200, 1000]) {
    const d = nodeCrypto.randomBytes(len);
    if (H.hex(H.sha256(new Uint8Array(d))) !== nodeCrypto.createHash('sha256').update(d).digest('hex')) good = false;
    const k = nodeCrypto.randomBytes((len % 90) + 1);
    if (H.hex(H.hmacSha256(new Uint8Array(k), new Uint8Array(d))) !== nodeCrypto.createHmac('sha256', k).update(d).digest('hex')) good = false;
  }
  ok(good, 'SHA-256 and HMAC-SHA256 match node:crypto (13 lengths incl. block boundaries)');
  const salt = nodeCrypto.randomBytes(32);
  const mine = H.hex(H.pbkdf2Sha256(H.utf8('pässwörd'), new Uint8Array(salt), 1000, 32));
  ok(mine === nodeCrypto.pbkdf2Sync(Buffer.from('pässwörd'), salt, 1000, 32, 'sha256').toString('hex'), 'PBKDF2-SHA256 (1000 iterations) matches node:crypto');
  const x = H.parseXml('<?xml version="1.0"?>\n<response><A>1</A><L><I><N>x &amp; y</N></I><I><N/></I></L></response>');
  ok(x.name === 'response' && x.value.A === '1' && x.value.L.I.length === 2 && x.value.L.I[0].N === 'x & y', 'XML parser: nesting, repeats, entities, empty tags');
  ok(H.maskToBands(H.parseMask('7e2880800d5')).join(',') === '1,3,5,7,8,20,28,32,34,38,39,40,41,42,43', 'band mask decode (real H112 value)');
  ok(H.maskHex(H.bandsToMask([1, 3, 5])) === '15' && H.maskHex(H.bandsToMask([43])) === '40000000000', 'band mask encode incl. 64-bit range');
}

// ---------------------------------------------------------------- per router profile
const profiles = [
  { name: 'h112', port: 8081, method: 'scram', model: 'H112-370', supported: '1,3,5,7,8,20,28,32,34,38,39,40,41,42,43' },
  { name: 'b525', port: 8082, method: 'legacy-4', model: 'B525s-23a', supported: '1,3,7,8,20,38' },
  { name: 'e3372', port: 8083, method: 'legacy-0', model: 'E3372h-153', supported: null },
];
for (const p of profiles) {
  console.log(`\n--- ${p.name} (${p.model}) ---`);
  const base = `http://127.0.0.1:${p.port}`;
  const tr = new NodeTransport();
  const c = new H.HuaweiClient(tr, base);
  await c.init();
  ok(c.tokens.length >= 1, `CSRF tokens obtained (${c.tokens.length}); cookie captured across redirect: ${tr.jar.has('SessionID')}`);

  // wrong password first
  try { await c.login('admin', 'nope'); ok(false, 'wrong password rejected'); }
  catch (e) { ok(e.code === 108006, `wrong password rejected -> ${e.code} "${e.message}"`); }

  const how = await c.login('admin', PASS);
  ok(how === p.method, `login method = ${how}`);
  ok(await c.loginState(), 'state-login says logged in');

  const info = await c.readInfo();
  ok(info.model === p.model, `device: ${info.model} / operator ${info.operator} (${info.plmn})`);

  const before = await c.readBands();
  ok(String(before.supported) === String(p.supported), `supported LTE bands: ${before.supported ? before.supported.join(',') : 'unknown (router lists only "all")'}; modes ${before.access.map(H.modeLabel).join('/')}`);

  await c.setBands([3], before.networkMode, before);
  ok((await state(p.port)).lte_band === '4', 'set B3 only -> router LTEBand = 4');
  const s1 = await c.readSignal();
  ok(!s1.connected, 'right after the change the modem is re-registering (no cell)');
  await sleep(3300);
  const s2 = await c.readSignal();
  ok(s2.connected && s2.band === 3, `after reconnect: B${s2.band} eNB ${s2.enb}-${s2.sector} PCI ${s2.pci} RSRP ${s2.rsrp} SINR ${s2.sinr}`);

  const mode4g = before.access.includes('03') ? '03' : before.networkMode;
  await c.setBands([1, 3], mode4g, before);
  let st = await state(p.port);
  ok(st.lte_band === '5' && st.net_mode === mode4g, `set B1+B3, mode ${H.modeLabel(mode4g)} -> LTEBand ${st.lte_band}, NetworkMode ${st.net_mode}`);
  ok(st.network_band === before.networkBand, '2G/3G band setting left untouched');

  // stale token -> router answers 125002 -> client fetches fresh tokens and retries once
  c.tokens = ['00000000000000000000000000000000'];
  await c.setBands('all', before.networkMode, before);
  st = await state(p.port);
  ok(st.lte_band === before.allValue, `stale CSRF token recovered; "All bands" -> LTEBand ${st.lte_band}`);

  // session expiry -> 100003 -> login again
  await fetch(`${base}/__expire`, { method: 'POST' });
  try { await c.readBands(); ok(false, 'expired session detected'); }
  catch (e) { ok(e.code === 100003, `expired session detected (${e.code})`); }
  ok(await c.login('admin', PASS) === p.method, 're-login after expiry works');

  await c.setBands(H.maskToBands(before.lteMask).length >= 48 ? 'all' : H.maskToBands(before.lteMask), before.networkMode, before);
  st = await state(p.port);
  ok(st.lte_band.toLowerCase() === (H.maskToBands(before.lteMask).length >= 48 ? before.allValue : H.maskHex(before.lteMask)).toLowerCase()
    && st.net_mode === before.networkMode, `restored original setting (LTEBand ${st.lte_band}, mode ${st.net_mode})`);
  await c.logout();
  ok(!(await c.loginState()), 'logout');
}
console.log(failures ? `\n${failures} FAILED` : '\nALL PASS');
process.exit(failures ? 1 : 0);
