/*
 * Band Switch core: a small client for the Huawei HiLink router API (http://<router>/api/...).
 * Shared by the Android app (BridgeTransport -> Java HTTP) and the browser version (FetchTransport, same origin).
 *
 * Login methods: SCRAM (newer firmware, e.g. 5G CPE Pro H112), SHA-256 with CSRF token (password_type 4),
 * base64 (password_type 0). Protocol details follow github.com/Salamek/huawei-lte-api.
 * Pure JS crypto on purpose: the router page is plain http, where crypto.subtle is unavailable.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- bytes
  const utf8 = (s) => new TextEncoder().encode(String(s));
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  function unhex(h) {
    const s = String(h).trim();
    const out = new Uint8Array(s.length >> 1);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
    return out;
  }
  function concat(...parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function randomBytes(n) {
    const a = new Uint8Array(n);
    root.crypto.getRandomValues(a);
    return a;
  }

  // ---------------------------------------------------------------- SHA-256 / HMAC / PBKDF2
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const W = new Uint32Array(64);
  function sha256(data) {
    const len = data.length;
    const total = ((len + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(data);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor(len / 0x20000000));
    dv.setUint32(total - 4, (len << 3) >>> 0);
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = W[i - 15], b = W[i - 2];
        const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
        const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    const out = new Uint8Array(32);
    const ov = new DataView(out.buffer);
    [h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, i) => ov.setUint32(i * 4, v >>> 0));
    return out;
  }
  function hmacSha256(key, msg) {
    if (key.length > 64) key = sha256(key);
    const ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
      const k = i < key.length ? key[i] : 0;
      ipad[i] = k ^ 0x36;
      opad[i] = k ^ 0x5c;
    }
    return sha256(concat(opad, sha256(concat(ipad, msg))));
  }
  function pbkdf2Sha256(password, salt, iterations, dkLen) {
    const blocks = Math.ceil(dkLen / 32);
    const out = new Uint8Array(blocks * 32);
    for (let bi = 1; bi <= blocks; bi++) {
      let u = hmacSha256(password, concat(salt, new Uint8Array([bi >>> 24, (bi >>> 16) & 255, (bi >>> 8) & 255, bi & 255])));
      const t = u.slice();
      for (let i = 1; i < iterations; i++) {
        u = hmacSha256(password, u);
        for (let j = 0; j < 32; j++) t[j] ^= u[j];
      }
      out.set(t, (bi - 1) * 32);
    }
    return out.slice(0, dkLen);
  }

  // ---------------------------------------------------------------- XML
  const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  const decodeEntities = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e.toLowerCase()];
  });
  /** Parse a HiLink XML reply into {name, value}; value is a string or nested object (repeated tags -> arrays). */
  function parseXml(text) {
    const src = String(text || '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!DOCTYPE[^>]*>/gi, '');
    const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w:.\-]*)([^>]*?)(\/?)>|([^<]+)/g;
    const stack = [{ name: '#', kids: [], text: '' }];
    let m;
    while ((m = re.exec(src))) {
      const top = stack[stack.length - 1];
      if (m[1] !== undefined) top.text += m[1];
      else if (m[6] !== undefined) top.text += decodeEntities(m[6]);
      else if (m[2]) { if (stack.length > 1) { const el = stack.pop(); stack[stack.length - 1].kids.push(el); } }
      else {
        const el = { name: m[3], kids: [], text: '' };
        if (m[5]) top.kids.push(el); else stack.push(el);
      }
    }
    while (stack.length > 1) { const el = stack.pop(); stack[stack.length - 1].kids.push(el); }
    const first = stack[0].kids[0];
    return first ? { name: first.name, value: toValue(first) } : null;
  }
  function toValue(el) {
    if (!el.kids.length) return el.text.trim();
    const o = {};
    for (const k of el.kids) {
      const v = toValue(k);
      if (Object.prototype.hasOwnProperty.call(o, k.name)) {
        if (!Array.isArray(o[k.name])) o[k.name] = [o[k.name]];
        o[k.name].push(v);
      } else o[k.name] = v;
    }
    return o;
  }
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function buildXml(pairs) {
    return '<?xml version="1.0" encoding="UTF-8"?><request>' +
      pairs.map(([k, v]) => `<${k}>${esc(v)}</${k}>`).join('') + '</request>';
  }
  const toArray = (v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]);

  // ---------------------------------------------------------------- bands
  const LTE_FREQ = {
    1: '2100', 2: '1900', 3: '1800', 4: '1700/2100', 5: '850', 7: '2600', 8: '900', 11: '1500', 12: '700',
    13: '700', 14: '700', 17: '700', 18: '850', 19: '850', 20: '800', 21: '1500', 25: '1900', 26: '850',
    28: '700', 29: '700 SDL', 30: '2300', 31: '450', 32: '1500 SDL', 34: '2000 TDD', 38: '2600 TDD',
    39: '1900 TDD', 40: '2300 TDD', 41: '2500 TDD', 42: '3500 TDD', 43: '3700 TDD', 46: '5200 TDD', 48: '3600 TDD',
  };
  // DL EARFCN ranges, used when the router does not report the band number directly
  const EARFCN = [[1, 0, 599], [2, 600, 1199], [3, 1200, 1949], [4, 1950, 2399], [5, 2400, 2649], [7, 2750, 3449],
    [8, 3450, 3799], [11, 4750, 4949], [12, 5010, 5179], [13, 5180, 5279], [14, 5280, 5379], [17, 5730, 5849],
    [18, 5850, 5999], [19, 6000, 6149], [20, 6150, 6449], [21, 6450, 6599], [25, 8040, 8689], [26, 8690, 9039],
    [28, 9210, 9659], [29, 9660, 9769], [30, 9770, 9869], [32, 9920, 10359], [34, 36200, 36349], [38, 37750, 38249],
    [39, 38250, 38649], [40, 38650, 39649], [41, 39650, 41589], [42, 41590, 43589], [43, 43590, 45589]];
  const COMMON_BANDS = [1, 3, 5, 7, 8, 20, 28, 38, 40, 41];
  const MODES = {
    '00': 'Auto', '01': '2G only', '02': '3G only', '03': '4G only', '0201': '3G + 2G', '0301': '4G + 2G',
    '0302': '4G + 3G', '030201': '4G + 3G + 2G', '08': '5G only', '0803': '5G + 4G', '080302': '5G + 4G + 3G',
  };
  const bandLabel = (b) => (LTE_FREQ[b] ? `B${b} · ${LTE_FREQ[b]}` : `B${b}`);
  const modeLabel = (m) => MODES[m] || `Mode ${m}`;
  function parseMask(h) {
    const s = String(h || '').trim().replace(/^0x/i, '');
    return /^[0-9a-f]+$/i.test(s) ? BigInt('0x' + s) : 0n;
  }
  function maskToBands(mask) {
    const out = [];
    for (let i = 0; i < 64; i++) if ((mask >> BigInt(i)) & 1n) out.push(i + 1);
    return out;
  }
  function bandsToMask(bands) {
    let m = 0n;
    for (const b of bands) if (b >= 1 && b <= 64) m |= 1n << BigInt(b - 1);
    return m;
  }
  const maskHex = (m) => m.toString(16);
  function bandFromEarfcn(dl) {
    for (const [b, lo, hi] of EARFCN) if (dl >= lo && dl <= hi) return b;
    return null;
  }
  const popcount = (m) => maskToBands(m).length;

  // ---------------------------------------------------------------- errors
  const MESSAGES = {
    '-1': 'Cannot reach the router. Is this device connected to its Wi-Fi (or LAN)?',
    100001: 'The router reported an unknown error.',
    100002: 'This router does not support that feature.',
    100003: 'Not logged in (the session may have expired).',
    100004: 'The router is busy. Try again in a moment.',
    100005: 'The router rejected the request.',
    108001: 'Wrong username.',
    108002: 'Wrong password.',
    108003: 'Someone is already logged in on another device. Log out there or wait a few minutes.',
    108006: 'Wrong username or password.',
    108007: 'Too many failed logins. The router has locked login for a few minutes.',
    115002: 'The router wants a new password first. Log in once on its web page (192.168.8.1).',
    125001: 'Session expired. Please connect again.',
    125002: 'Session expired. Please connect again.',
    125003: 'Session expired. Please connect again.',
  };
  class HuaweiError extends Error {
    constructor(code, message) {
      super(message || MESSAGES[code] || `Router error ${code}`);
      this.code = code;
    }
  }
  const isCsrf = (e) => e instanceof HuaweiError && (e.code === 125001 || e.code === 125002 || e.code === 125003);

  // ---------------------------------------------------------------- transports
  /** Browser, running on the router's own page (same origin): cookies handled by the browser. */
  class FetchTransport {
    async request({ method, url, headers, body }) {
      let r;
      try {
        r = await fetch(url, { method, headers, body: method === 'GET' ? undefined : body,
          credentials: 'same-origin', cache: 'no-store', redirect: 'follow' });
      } catch (e) { throw new HuaweiError(-1); }
      const h = {};
      r.headers.forEach((v, k) => { h[k.toLowerCase()] = v; });
      return { status: r.status, headers: h, body: await r.text() };
    }
  }
  /** Android app: requests go through Java (no CORS, cookies kept natively, bound to the Wi-Fi network). */
  class BridgeTransport {
    constructor(bridge) {
      this.bridge = bridge || root.HBridge;
      this.seq = 0;
      this.pending = new Map();
      root.__hbResolve = (id, json) => {
        const p = this.pending.get(String(id));
        if (!p) return;
        this.pending.delete(String(id));
        clearTimeout(p.timer);
        let res;
        try { res = JSON.parse(json); } catch (e) { res = { error: 'Bad bridge reply' }; }
        if (res.error) p.reject(new HuaweiError(-1, MESSAGES[-1] + ' (' + res.error + ')'));
        else {
          const h = {};
          Object.keys(res.headers || {}).forEach((k) => { h[k.toLowerCase()] = res.headers[k]; });
          p.resolve({ status: res.status, headers: h, body: res.body || '' });
        }
      };
    }
    request({ method, url, headers, body }) {
      return new Promise((resolve, reject) => {
        const id = String(++this.seq);
        const timer = setTimeout(() => { this.pending.delete(id); reject(new HuaweiError(-1)); }, 25000);
        this.pending.set(id, { resolve, reject, timer });
        this.bridge.request(id, method, url, JSON.stringify(headers || {}), body || '');
      });
    }
    setCookie(url, cookie) { if (this.bridge.setCookie) this.bridge.setCookie(url, cookie); }
    reset() { if (this.bridge.clearCookies) this.bridge.clearCookies(); }
  }

  // ---------------------------------------------------------------- client
  class HuaweiClient {
    constructor(transport, baseUrl) {
      this.t = transport;
      this.base = String(baseUrl || '').replace(/\/+$/, '');
      this.tokens = [];
      this.queue = Promise.resolve();
    }
    // every public call is serialised: CSRF tokens are single-use, so requests must not interleave
    _serial(fn) {
      const run = this.queue.then(fn, fn);
      this.queue = run.catch(() => {});
      return run;
    }
    _raw(method, path, headers, body) {
      return this.t.request({ method, url: this.base + path, headers: headers || {}, body: body || '' });
    }
    _parse(r) {
      const x = parseXml(r.body);
      if (!x || (x.name !== 'response' && x.name !== 'error')) {
        throw new HuaweiError(r.status === 404 || r.status === 200 || r.status === 302 ? 100002 : -1,
          r.status >= 500 ? `Router answered HTTP ${r.status}` : undefined);
      }
      if (x.name === 'error') {
        const v = x.value || {};
        throw new HuaweiError(parseInt(v.code, 10) || 100001, v.message || undefined);
      }
      return x.value;
    }
    async _init() {
      this.tokens = [];
      try {
        const r = await this._raw('GET', '/');
        const re = /name="csrf_token"\s+content="([^"]+)"/g;
        let m;
        while ((m = re.exec(r.body))) this.tokens.push(m[1]);
      } catch (e) {
        if (!(e instanceof HuaweiError)) throw e;
        if (e.code === -1) throw e;
      }
      if (!this.tokens.length) {
        const t = await this._fetchToken();
        if (t) this.tokens.push(t);
      }
    }
    async _fetchToken() {
      for (const ep of ['webserver/token', 'webserver/SesTokInfo']) {
        try {
          const v = this._parse(await this._raw('GET', '/api/' + ep));
          if (v && v.SesInfo && this.t.setCookie) this.t.setCookie(this.base + '/', v.SesInfo);
          const tok = v && (v.token || v.TokInfo);
          if (tok) return tok;
        } catch (e) {
          if (!(e instanceof HuaweiError) || e.code !== 100002) throw e;
        }
      }
      return null;
    }
    async _get(ep, retried) {
      const headers = {};
      if (this.tokens.length === 1) headers.__RequestVerificationToken = this.tokens[0];
      const r = await this._raw('GET', '/api/' + ep, headers);
      try {
        return this._parse(r);
      } catch (e) {
        if (!retried && isCsrf(e)) { await this._init(); return this._get(ep, true); }
        throw e;
      }
    }
    /** POST; `pairs` may be a function(token) so the legacy login hash can include the token it is sent with. */
    async _post(ep, pairs, opts, retried) {
      opts = opts || {};
      if (!this.tokens.length) {
        const t = await this._fetchToken();
        if (t) this.tokens.push(t);
      }
      const token = this.tokens.length ? this.tokens.shift() : '';
      const list = typeof pairs === 'function' ? pairs(token) : pairs;
      const headers = { 'Content-Type': 'application/xml' };
      if (token) headers.__RequestVerificationToken = token;
      const r = await this._raw('POST', '/api/' + ep, headers, list ? buildXml(list) : '');
      if (opts.refreshCsrf) this.tokens = [];
      const h = r.headers || {};
      if (h.__requestverificationtokenone) {
        this.tokens.push(h.__requestverificationtokenone);
        if (h.__requestverificationtokentwo) this.tokens.push(h.__requestverificationtokentwo);
      } else if (h.__requestverificationtoken) {
        this.tokens.push(h.__requestverificationtoken);
      }
      try {
        return this._parse(r);
      } catch (e) {
        if (!retried && !opts.noRetry && isCsrf(e)) { await this._init(); return this._post(ep, pairs, opts, true); }
        throw e;
      }
    }

    // ---- public API
    init() { return this._serial(() => this._init()); }
    get(ep) { return this._serial(() => this._get(ep)); }
    post(ep, pairs) { return this._serial(() => this._post(ep, pairs)); }

    /** Login with whatever method the firmware uses. Returns 'already' | 'scram' | 'legacy-4' | 'legacy-0' | 'none'. */
    login(username, password) {
      return this._serial(async () => {
        username = username || 'admin';
        password = password || '';
        let st;
        try {
          st = await this._get('user/state-login');
        } catch (e) {
          if (e.code === 100002) return 'none'; // e.g. USB sticks without login
          throw e;
        }
        if (String(st.State) === '0') return 'already';
        if (!this.tokens.length) await this._init();
        const ptype = parseInt(st.password_type || '0', 10);
        if (ptype === 4 && password) {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const r = await this._scram(username, password);
              if (r) return r;
              break; // SCRAM not available: fall back to the legacy hash
            } catch (e) {
              if (isCsrf(e) && attempt === 0) { await this._init(); continue; }
              throw loginError(e);
            }
          }
          if (!this.tokens.length) await this._init();
        }
        try {
          await this._legacy(username, password, ptype);
        } catch (e) {
          throw loginError(e);
        }
        return 'legacy-' + ptype;
      });
    }
    async _scram(username, password) {
      const first = hex(randomBytes(32));
      let ch;
      try {
        ch = await this._post('user/challenge_login',
          [['username', username], ['firstnonce', first], ['mode', 1]], { refreshCsrf: true });
      } catch (e) {
        if (e.code === 100002 || e.code === 100003) return null;
        throw e;
      }
      if (!ch || typeof ch !== 'object' || !ch.salt || !ch.iterations || !ch.servernonce) return null;
      const server = ch.servernonce;
      const auth = utf8(`${first},${server},${server}`);
      const salted = pbkdf2Sha256(utf8(password), unhex(ch.salt), parseInt(ch.iterations, 10), 32);
      // Huawei's firmware calls HmacSHA256 with key and message swapped compared to RFC 5802
      const clientKey = hmacSha256(utf8('Client Key'), salted);
      const clientSig = hmacSha256(auth, sha256(clientKey));
      const proof = clientKey.map((b, i) => b ^ clientSig[i]);
      const serverSig = hex(hmacSha256(auth, hmacSha256(utf8('Server Key'), salted)));
      const res = await this._post('user/authentication_login',
        [['clientproof', hex(proof)], ['finalnonce', server]], { refreshCsrf: true, noRetry: true });
      if (!res || typeof res !== 'object' || res.serversignature !== serverSig) {
        throw new HuaweiError(-2, 'The router\'s login signature did not match. Login aborted.');
      }
      return 'scram';
    }
    async _legacy(username, password, ptype) {
      const res = await this._post('user/login', (token) => {
        let pw = '';
        if (password && ptype === 4) {
          const inner = b64(utf8(hex(sha256(utf8(password)))));
          pw = b64(utf8(hex(sha256(utf8(username + inner + token)))));
        } else if (password) {
          pw = b64(utf8(password));
        }
        return [['Username', username], ['Password', pw], ['password_type', ptype]];
      }, { refreshCsrf: true });
      if (res !== 'OK') throw new HuaweiError(-3, 'The router did not accept the login.');
    }
    logout() {
      return this._serial(() => this._post('user/logout', [['Logout', 1]]).catch(() => null));
    }
    async loginState() {
      const st = await this.get('user/state-login');
      return String(st.State) === '0';
    }

    /** Current band settings + what the router supports. */
    readBands() {
      return this._serial(async () => {
        const mode = await this._get('net/net-mode');
        const list = await this._get('net/net-mode-list');
        let supported = 0n, allValue = null, allName = null;
        for (const e of toArray(list.LTEBandList && list.LTEBandList.LTEBand)) {
          const v = parseMask(e.Value);
          if (/all/i.test(e.Name || '') || popcount(v) >= 48) { allValue = String(e.Value); allName = e.Name; } else supported |= v;
        }
        const access = toArray(list.AccessList && list.AccessList.Access).map(String);
        const lteMask = parseMask(mode.LTEBand);
        return {
          networkMode: String(mode.NetworkMode || '00'),
          networkBand: String(mode.NetworkBand || '3FFFFFFF'),
          lteBand: String(mode.LTEBand || ''),
          lteMask,
          supported: supported ? maskToBands(supported) : null,
          allValue: allValue || '7FFFFFFFFFFFFFFF',
          allName,
          access: access.length ? access : ['00'],
          isAll: popcount(lteMask) >= 48 || (supported !== 0n && (lteMask & supported) === supported),
        };
      });
    }
    /** Apply an LTE band set (array of band numbers, or 'all') and network mode; 2G/3G bands stay as they are. */
    setBands(bands, networkMode, current) {
      return this._serial(async () => {
        const lte = bands === 'all' ? current.allValue : maskHex(bandsToMask(bands));
        if (bands !== 'all' && !bands.length) throw new HuaweiError(-4, 'Pick at least one band.');
        const r = await this._post('net/net-mode', [['NetworkMode', networkMode || current.networkMode],
          ['NetworkBand', current.networkBand], ['LTEBand', lte]]);
        if (r !== 'OK') throw new HuaweiError(-5, 'The router did not confirm the change.');
        return lte;
      });
    }
    readSignal() {
      return this._serial(async () => normalizeSignal(await this._get('device/signal')));
    }
    readInfo() {
      return this._serial(async () => {
        const out = { model: '', name: '', operator: '', plmn: '' };
        try {
          const b = await this._get('device/basic_information');
          out.model = b.devicename || ''; out.name = b.spreadname_en || b.devicename || '';
        } catch (e) { /* older firmware */ }
        if (!out.model) {
          try { const d = await this._get('device/information'); out.model = d.DeviceName || ''; out.name = out.model; } catch (e) { /* ignore */ }
        }
        try {
          const p = await this._get('net/current-plmn');
          out.operator = p.ShortName || p.FullName || ''; out.plmn = p.Numeric || '';
        } catch (e) { /* ignore */ }
        return out;
      });
    }
    /** Tower (cell) lock status; null when the firmware has no cell-lock API. */
    readCellLock() {
      return this._serial(async () => {
        try { return await this._get('ntwk/celllock'); } catch (e) { if (e.code === 100002) return null; throw e; }
      });
    }
  }
  function loginError(e) {
    if (!(e instanceof HuaweiError)) return new HuaweiError(-1);
    return e;
  }
  function num(v) {
    const m = String(v == null ? '' : v).match(/-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }
  function normalizeSignal(s) {
    s = s && typeof s === 'object' ? s : {};
    const earfcn = String(s.earfcn || '');
    const dl = num((earfcn.match(/DL:?\s*(\d+)/i) || [])[1] || (/^\d+$/.test(earfcn) ? earfcn : ''));
    let band = s.band ? parseInt(s.band, 10) : null;
    if (!band && dl != null) band = bandFromEarfcn(dl);
    const cidRaw = String(s.cell_id || '').trim();
    const cellId = cidRaw ? (/[a-f]/i.test(cidRaw) ? parseInt(cidRaw, 16) : parseInt(cidRaw, 10)) : null;
    const enb = s.enodeb_id ? parseInt(s.enodeb_id, 10) : cellId != null ? Math.floor(cellId / 256) : null;
    const connected = !!(band || s.pci);
    return {
      connected,
      mode: String(s.mode || ''),
      band,
      pci: s.pci || '',
      cellId,
      enb,
      sector: cellId != null ? cellId % 256 : null,
      earfcn: dl,
      bandwidth: s.dlbandwidth || '',
      rsrp: num(s.rsrp), rsrq: num(s.rsrq), sinr: num(s.sinr), rssi: num(s.rssi),
      ca: s.scc_pci ? String(s.scc_pci) : '',
      nr: s.nrrsrp ? { rsrp: num(s.nrrsrp), sinr: num(s.nrsinr), earfcn: s.nrearfcn || '' } : null,
      tdd: s.tdd === '1' || (band != null && band >= 33 && band <= 53),
    };
  }

  root.HBands = Object.assign(root.HBands || {}, {
    HuaweiClient, HuaweiError, FetchTransport, BridgeTransport, MESSAGES,
    sha256, hmacSha256, pbkdf2Sha256, hex, unhex, utf8, b64, parseXml, buildXml,
    parseMask, maskToBands, bandsToMask, maskHex, bandLabel, modeLabel, bandFromEarfcn, normalizeSignal,
    LTE_FREQ, COMMON_BANDS, MODES,
  });
})(typeof window !== 'undefined' ? window : globalThis);
