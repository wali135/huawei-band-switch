/*
 * Band Switch UI. Renders into an element (Android app) or a shadow root (browser overlay on the router page).
 * Depends on core.js (window.HBands).
 */
(function (root) {
  'use strict';
  const H = root.HBands;
  const VERSION = '1.0';

  const CSS = `
.hb{--ink:#1B2430;--muted:#5B6878;--paper:#EEF1F4;--line:#D3DAE3;--panel:#172A46;--panel2:#2A4570;--pink:#E9EEF6;--pmuted:#9DB0CB;--amber:#F2A900;--good:#2E9E5B;--fair:#D99A00;--poor:#D2453B;
 position:relative;min-height:100%;background:var(--paper);color:var(--ink);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;-webkit-text-size-adjust:100%;text-align:left;letter-spacing:normal}
.hb *{box-sizing:border-box}
.hb button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.hb button:focus-visible,.hb input:focus-visible{outline:3px solid #5B8DEF;outline-offset:2px}
.hb .num{font-family:"Avenir Next Condensed","sans-serif-condensed","Roboto Condensed","Arial Narrow",system-ui,sans-serif;font-variant-numeric:tabular-nums}
.hb .wrap{max-width:560px;margin:0 auto;padding:0 16px calc(32px + env(safe-area-inset-bottom))}
.hb .hdr{display:flex;align-items:center;gap:8px;max-width:560px;margin:0 auto;padding:calc(12px + env(safe-area-inset-top)) 16px 12px}
.hb .dev{flex:1;min-width:0}
.hb .dev b{display:block;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hb .dev span{display:block;color:var(--muted);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hb .tbtn{border:1.5px solid var(--line);background:#fff;border-radius:10px;padding:7px 12px;font-size:14px;white-space:nowrap}
.hb .readout{position:relative;overflow:hidden;background:var(--panel);color:var(--pink);border-radius:20px;padding:18px 18px 14px;margin:0 0 24px}
.hb .ro-top{display:flex;align-items:flex-end;gap:14px}
.hb .ro-band{font-size:68px;line-height:.86;font-weight:700;color:#fff;letter-spacing:-.01em}
.hb .ro-freq{padding-bottom:3px;color:var(--pmuted);font-size:13.5px;line-height:1.3}
.hb .ro-freq b{color:#fff;font-size:24px;font-weight:600}
.hb .ro-live{margin-left:auto;align-self:flex-start;display:flex;align-items:center;gap:7px;font-size:12.5px;color:var(--pmuted)}
.hb .ro-live i{width:8px;height:8px;border-radius:50%;background:var(--amber);box-shadow:0 0 0 4px rgba(242,169,0,.2)}
.hb .ro-live.off i{background:#6F819C;box-shadow:none}
.hb .ro-tower{display:grid;grid-template-columns:1.35fr 1fr 1fr 1.15fr;gap:8px;margin:16px 0 10px;padding:11px 0;border-top:1px solid rgba(255,255,255,.13);border-bottom:1px solid rgba(255,255,255,.13)}
.hb .ro-tower span{display:block;font-size:12px;color:var(--pmuted)}
.hb .ro-tower b{display:block;font-size:20px;font-weight:600;color:#fff;line-height:1.15}
.hb .meter{display:grid;grid-template-columns:46px 86px 1fr 40px;align-items:center;gap:10px;padding:5px 0}
.hb .m-label{font-size:13px;color:var(--pmuted)}
.hb .m-val{font-size:19px;font-weight:600;color:#fff;white-space:nowrap}
.hb .m-val small{font-size:12px;color:var(--pmuted);font-weight:400;margin-left:3px}
.hb .m-bar{height:8px;border-radius:4px;background:rgba(255,255,255,.13);overflow:hidden}
.hb .m-bar i{display:block;height:100%;border-radius:4px;transition:width .6s ease}
.hb .m-word{font-size:12.5px;text-align:right}
.hb .good .m-bar i{background:var(--good)}.hb .good .m-word{color:#86DBA8}
.hb .fair .m-bar i{background:var(--fair)}.hb .fair .m-word{color:#F4CC6A}
.hb .poor .m-bar i{background:var(--poor)}.hb .poor .m-word{color:#F7A39B}
.hb .na .m-word{color:var(--pmuted)}
.hb .ro-extra{margin:8px 0 0;font-size:13px;color:var(--pmuted)}
.hb .ro-empty{padding:6px 0 8px}
.hb .ro-empty b{display:block;font-size:24px;color:#fff;margin-bottom:6px}
.hb .ro-empty span{color:var(--pmuted);font-size:14px}
.hb .scan{position:absolute;left:0;right:0;bottom:0;height:3px;background:linear-gradient(90deg,transparent,var(--amber),transparent);animation:hbscan 1.4s ease-in-out infinite}
@keyframes hbscan{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}
@media (prefers-reduced-motion:reduce){.hb .scan{animation:none}.hb .m-bar i{transition:none}}
.hb .sec{margin:0 0 30px}
.hb .sec-h{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:0 0 4px}
.hb h2{font-size:20px;margin:0;font-weight:700;letter-spacing:-.01em}
.hb .sec-h p{margin:0;color:var(--muted);font-size:13px;text-align:right}
.hb .sec-h p b{color:var(--ink)}
.hb .grp{margin:14px 0 0}
.hb .grp h3{font-size:14.5px;margin:0;font-weight:650}
.hb .grp .hint{margin:1px 0 9px;color:var(--muted);font-size:12.5px}
.hb .chips{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:8px}
.hb .chip{position:relative;min-width:0;padding:8px 0 7px;border-radius:12px;border:1.5px solid var(--line);background:#fff;text-align:center;line-height:1.1}
.hb .chip .num{display:block;font-size:21px;font-weight:700}
.hb .chip small{display:block;font-size:11.5px;color:var(--muted);margin-top:2px}
.hb .chip.on{background:var(--panel);border-color:var(--panel);color:#fff}
.hb .chip.on small{color:var(--pmuted)}
.hb .chip.add{outline:2px dashed var(--amber);outline-offset:2px}
.hb .chip.drop{outline:2px dashed #93A1B4;outline-offset:2px}
.hb .chip.live::after{content:"";position:absolute;top:6px;right:6px;width:8px;height:8px;border-radius:50%;background:var(--amber)}
.hb .modes{display:flex;margin:18px 0 0;border:1.5px solid var(--line);border-radius:12px;overflow:hidden;background:#fff}
.hb .modes button{flex:1;border:0;background:transparent;padding:10px 4px;font-size:14px}
.hb .modes button+button{border-left:1.5px solid var(--line)}
.hb .modes button.on{background:var(--panel);color:#fff}
.hb .mode-h{font-size:14.5px;font-weight:650;margin:18px 0 0}
.hb .warn{font-size:13px;color:#8A5300;margin:8px 0 0}
.hb .actions{display:flex;gap:10px;margin:16px 0 0;flex-wrap:wrap}
.hb .btn{border:1.5px solid var(--panel);background:#fff;color:var(--panel);border-radius:12px;padding:12px 16px;font-size:15px;font-weight:600}
.hb .btn.primary{background:var(--panel);color:#fff;flex:1 1 180px}
.hb .btn:disabled{opacity:.5;cursor:default}.hb .btn.primary:disabled{opacity:1;background:#DCE2EA;border-color:#DCE2EA;color:#66768A}
.hb .btn.wide{width:100%;padding:14px}
.hb .link{border:0;background:none;color:var(--panel);font-weight:600;padding:10px 0 0;text-decoration:underline;text-underline-offset:3px}
.hb .saveform{display:flex;gap:8px;margin:12px 0 0}
.hb .saveform input{flex:1;min-width:0}
.hb .presets{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.hb .preset{display:flex;align-items:stretch;border:1.5px solid var(--line);background:#fff;border-radius:14px;overflow:hidden}
.hb .preset .pa{border:0;background:none;padding:9px 12px;text-align:left;line-height:1.2}
.hb .preset .pa b{display:block;font-weight:650}
.hb .preset .pa span{display:block;font-size:12px;color:var(--muted)}
.hb .preset .px{border:0;border-left:1.5px solid var(--line);background:none;color:var(--muted);padding:0 12px;font-size:18px}
.hb .preset.cur{border-color:var(--panel)}
.hb .empty{color:var(--muted);font-size:14px;margin:8px 0 0}
.hb .hist{list-style:none;margin:10px 0 0;padding:0;border-top:1px solid var(--line)}
.hb .hist li{display:grid;grid-template-columns:46px 1fr;gap:10px;padding:10px 0;border-bottom:1px solid var(--line);font-size:14px}
.hb .hist time{color:var(--muted);font-size:13px;padding-top:1px}
.hb .hist b{font-weight:650}
.hb .hist span{display:block;color:var(--muted);font-size:13px}
.hb .hist .bad span{color:#A33A2F}
.hb .note{font-size:14px;color:var(--muted);margin:0}
.hb .note b{color:var(--ink)}
.hb dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:14px;margin:8px 0 0}
.hb dt{color:var(--muted)}.hb dd{margin:0}
.hb .foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:6px;color:var(--muted);font-size:12.5px}
.hb .connect{max-width:430px;margin:0 auto;padding:calc(44px + env(safe-area-inset-top)) 20px 36px}
.hb .connect h1{font-size:32px;line-height:1.1;margin:18px 0 8px;letter-spacing:-.015em}
.hb .lede{color:var(--muted);margin:0 0 28px;font-size:15.5px}
.hb label.f{display:block;font-size:13.5px;font-weight:650;margin:0 0 15px}
.hb .in{display:block;width:100%;margin-top:6px;padding:12px 14px;border:1.5px solid var(--line);border-radius:12px;font:inherit;font-size:16px;background:#fff;color:var(--ink)}
.hb .in:focus{outline:none;border-color:var(--panel);box-shadow:0 0 0 3px rgba(23,42,70,.16)}
.hb .pw{position:relative}
.hb .pw .in{padding-right:64px}
.hb .pw button{position:absolute;right:4px;bottom:4px;border:0;background:none;color:var(--muted);padding:9px 10px;font-size:14px}
.hb .check{display:flex;align-items:center;gap:10px;font-size:14.5px;margin:2px 0 20px}
.hb .check input{width:20px;height:20px;accent-color:var(--panel)}
.hb .err{background:#FBE9E7;color:#8E1F17;border-radius:12px;padding:11px 13px;font-size:14px;margin:0 0 16px}
.hb .fine{color:var(--muted);font-size:13px;margin:16px 0 0}
.hb .toast{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);background:var(--ink);color:#fff;padding:11px 16px;border-radius:12px;font-size:14px;width:max-content;max-width:calc(100% - 32px);box-shadow:0 8px 28px rgba(0,0,0,.28);z-index:5}
.hb .toast.err{background:#8E1F17}
.hb.embedded{height:100%;overflow-y:auto;-webkit-overflow-scrolling:touch}
`;

  const LOGO = '<svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#172A46"/>' +
    '<rect x="10.5" y="29" width="5" height="9" rx="1.5" fill="#fff"/><rect x="18.5" y="23" width="5" height="15" rx="1.5" fill="#fff"/>' +
    '<rect x="26.5" y="17" width="5" height="21" rx="1.5" fill="#fff"/><rect x="34.5" y="10" width="5" height="28" rx="1.5" fill="#F2A900"/></svg>';

  const GROUPS = [
    { title: 'Low bands', hint: 'Longer reach and better indoors, usually slower', test: (f) => f < 1000 },
    { title: 'Mid bands', hint: 'Balance of reach and speed', test: (f) => f >= 1000 && f < 2300 },
    { title: 'High bands', hint: 'Fastest with a good signal, shorter reach', test: (f) => f >= 2300 },
  ];
  const RESTRICTIVE = { '08': '5G only drops the connection when there is no 5G signal here.',
    '01': '2G only is very slow and turns 4G off.', '02': '3G only turns 4G off.' };

  const escH = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const freqNum = (b) => { const f = H.LTE_FREQ[b]; return f ? parseInt(f, 10) : null; };
  const sortN = (a) => a.slice().sort((x, y) => x - y);
  const names = (bands) => sortN(bands).map((b) => 'B' + b).join(' + ');
  const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
  const minus = (v) => (v == null ? '' : String(v).replace('-', '−'));
  const hhmm = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

  function resultLine(h) {
    const parts = [`Connected on B${h.band}`];
    if (h.enb != null) parts.push(`tower ${h.enb}${h.sector != null ? ' sector ' + h.sector : ''}`);
    else if (h.pci) parts.push(`PCI ${h.pci}`);
    if (h.sinr != null) parts.push(`SINR ${minus(h.sinr)} dB`);
    if (h.rsrp != null) parts.push(`RSRP ${minus(h.rsrp)} dBm`);
    return parts.join(', ');
  }
  function quality(kind, v) {
    if (v == null) return { cls: 'na', word: '', pct: 0 };
    const R = { rsrp: [-125, -70, -100, -90], rsrq: [-20, -3, -15, -10], sinr: [-5, 30, 0, 13] }[kind];
    const pct = Math.max(3, Math.min(100, ((v - R[0]) / (R[1] - R[0])) * 100));
    const cls = v < R[2] ? 'poor' : v < R[3] ? 'fair' : 'good';
    return { cls, word: { poor: 'Weak', fair: 'Fair', good: 'Good' }[cls], pct };
  }

  // ------------------------------------------------------------------ stores
  function localStore() {
    return {
      get(k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } },
      set(k, v) { try { if (v == null) root.localStorage.removeItem(k); else root.localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    };
  }
  function bridgeStore() {
    const B = root.HBridge;
    return {
      get(k) { const v = B.prefGet(k); return v == null || v === 'null' || v === 'undefined' ? null : String(v); },
      set(k, v) { if (v == null) B.prefRemove(k); else B.prefSet(k, String(v)); },
    };
  }

  // ------------------------------------------------------------------ app
  function mount(opts) {
    const mode = opts.mode || 'app';
    const embedded = mode === 'embedded';
    const store = opts.store || localStore();
    const host = opts.mount;
    const isShadow = typeof ShadowRoot !== 'undefined' && host instanceof ShadowRoot;
    const style = document.createElement('style');
    style.textContent = CSS;
    (isShadow ? host : document.head).appendChild(style);
    const el = document.createElement('div');
    el.className = 'hb' + (embedded ? ' embedded' : '');
    host.appendChild(el);
    const q = (s) => el.querySelector(s);
    const J = {
      get(k, d) { try { const v = store.get(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
      set(k, v) { store.set(k, v == null ? null : JSON.stringify(v)); },
    };

    const S = {
      view: 'connect', busy: false, error: '',
      base: embedded ? opts.base : J.get('hb.base', 'http://192.168.8.1'),
      user: J.get('hb.user', 'admin'), pass: J.get('hb.pass', ''), remember: J.get('hb.remember', !embedded),
      info: null, bands: null, sel: new Set(), selMode: '00', signal: null, sigErr: '',
      applying: false, reconnecting: null, saving: false, cellLock: undefined,
      presets: J.get('hb.presets', []), history: J.get('hb.history', []),
    };
    let client = null, pollTimer = null, polling = false, toastTimer = null, alive = true;

    const msg = (e) => {
      if (!(e instanceof H.HuaweiError)) return 'Something went wrong: ' + ((e && e.message) || e);
      if (e.code === -1) {
        const hostName = String(S.base).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
        return `Can't reach the router at ${hostName}. Check that this ${embedded ? 'device' : 'phone'} is on the router's Wi-Fi.`;
      }
      return e.message;
    };
    function toast(text, kind) {
      const t = q('#toast');
      if (!t) return;
      t.textContent = text;
      t.className = 'toast' + (kind === 'err' ? ' err' : '');
      t.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { t.hidden = true; }, kind === 'err' ? 6000 : 3800);
    }

    // ---------------------------------------------------------------- connect view
    function renderConnect() {
      S.view = 'connect';
      el.innerHTML = `
<main class="connect">
  ${LOGO}
  <h1>Band Switch</h1>
  <p class="lede">${embedded ? 'Log in with your router password to choose its 4G bands.' : 'Choose which 4G bands your Huawei router uses, and see which tower it connects to.'}</p>
  <form data-form="connect" autocomplete="on">
    ${embedded ? '' : `<label class="f">Router address<input class="in" name="base" value="${escH(S.base)}" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false"></label>`}
    <label class="f">Username<input class="in" name="user" value="${escH(S.user)}" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="username"></label>
    <label class="f">Password<span class="pw"><input class="in" name="pass" type="password" value="${escH(S.pass)}" autocomplete="current-password"><button type="button" data-act="showpass">Show</button></span></label>
    <label class="check"><input type="checkbox" name="remember" ${S.remember ? 'checked' : ''}>Remember on this ${embedded ? 'browser' : 'phone'}</label>
    ${S.error ? `<div class="err" role="alert">${escH(S.error)}</div>` : ''}
    <button class="btn primary wide" type="submit" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Connecting…' : 'Connect'}</button>
    <p class="fine">${embedded ? '' : 'Your phone has to be on the router’s Wi-Fi. '}If your router’s login page only asks for a password, keep the username as admin.</p>
  </form>
  ${embedded ? '<p class="fine"><button class="link" data-act="close">Close</button></p>' : ''}
</main>
<div class="toast" id="toast" hidden></div>`;
    }

    async function connect() {
      S.busy = true; S.error = '';
      renderConnect();
      try {
        let base = String(S.base || '').trim();
        if (!/^https?:\/\//i.test(base)) base = 'http://' + base;
        S.base = base.replace(/\/+$/, '');
        if (opts.transport.reset) opts.transport.reset();
        client = new H.HuaweiClient(opts.transport, S.base);
        await client.init();
        await client.login(S.user, S.pass);
        if (!embedded) J.set('hb.base', S.base);
        J.set('hb.user', S.user);
        J.set('hb.remember', S.remember);
        J.set('hb.pass', S.remember ? S.pass : null);
        await loadDashboard();
      } catch (e) {
        S.busy = false; S.error = msg(e);
        if (alive) renderConnect();
      }
    }

    // ---------------------------------------------------------------- dashboard
    async function loadDashboard() {
      S.info = await client.readInfo();
      S.bands = await client.readBands();
      resetSelection();
      S.busy = false; S.view = 'dash';
      renderDash();
      client.readCellLock().then((v) => { S.cellLock = v; renderLock(); }).catch(() => { S.cellLock = null; renderLock(); });
      startPolling();
    }
    function appliedBands() {
      const b = S.bands;
      if (!b) return [];
      return b.isAll ? shownBands() : H.maskToBands(b.lteMask);
    }
    function shownBands() {
      const b = S.bands;
      if (!b) return [];
      if (b.supported) return b.supported;
      const extra = b.isAll ? [] : H.maskToBands(b.lteMask);
      return sortN([...new Set(H.COMMON_BANDS.concat(extra))]);
    }
    function resetSelection() {
      S.sel = new Set(appliedBands());
      S.selMode = S.bands ? S.bands.networkMode : '00';
    }
    const allShownSelected = () => shownBands().every((b) => S.sel.has(b));
    const changed = () => S.bands && (S.selMode !== S.bands.networkMode || !sameSet(S.sel, new Set(appliedBands())));
    function describe(bands, modeCode) {
      const shown = shownBands();
      const isAll = bands === 'all' || (S.bands && S.bands.supported && shown.every((b) => bands.includes(b)));
      const txt = isAll ? 'all bands' : names(bands);
      return modeCode && S.bands && modeCode !== S.bands.networkMode ? `${txt}, ${H.modeLabel(modeCode)}` : txt;
    }

    function renderDash() {
      const info = S.info || {};
      el.innerHTML = `
<header class="hdr">
  <div class="dev"><b>${escH(info.name || 'Huawei router')}</b><span>${escH((info.model || '') + (info.operator ? ' on ' + info.operator : ''))}</span></div>
  <button class="tbtn" data-act="refresh">Refresh</button>
  ${embedded ? '<button class="tbtn" data-act="close">Close</button>' : ''}
</header>
<div class="wrap">
  <section class="readout" id="ro" aria-live="polite"></section>
  <section class="sec" id="bands"></section>
  <section class="sec" id="presets"></section>
  <section class="sec" id="hist"></section>
  <section class="sec" id="lock"></section>
  <footer class="foot"><button class="btn" data-act="logout">${embedded ? 'Log out of router' : 'Log out'}</button><span>Band Switch ${VERSION}</span></footer>
</div>
<div class="toast" id="toast" hidden></div>`;
      renderReadout(); renderBands(); renderPresets(); renderHistory(); renderLock();
    }

    function stat(label, v) {
      return `<div><span>${label}</span><b class="num">${v == null || v === '' ? '–' : escH(v)}</b></div>`;
    }
    function meter(label, kind, v, unit) {
      const qv = quality(kind, v);
      return `<div class="meter ${qv.cls}"><span class="m-label">${label}</span><span class="m-val num">${v == null ? '–' : minus(v)}<small>${unit}</small></span>` +
        `<span class="m-bar"><i style="width:${qv.pct.toFixed(0)}%"></i></span><span class="m-word">${qv.word}</span></div>`;
    }
    function renderReadout() {
      const ro = q('#ro');
      if (!ro) return;
      const sig = S.signal, rc = S.reconnecting;
      const scan = rc ? '<div class="scan"></div>' : '';
      if (!sig || !sig.connected) {
        let title = 'Reading signal…', sub = '';
        if (rc) { title = 'Reconnecting…'; sub = `The router is switching to ${escH(rc.label)}. This usually takes a few seconds.`; }
        else if (S.sigErr) { title = 'No reading'; sub = escH(S.sigErr); }
        else if (sig) { title = 'No 4G cell'; sub = 'The router isn’t connected to a 4G cell. Allow more bands or reset to automatic.'; }
        ro.innerHTML = `<div class="ro-empty"><b>${title}</b><span>${sub}</span></div>${scan}`;
        return;
      }
      const f = freqNum(sig.band);
      const wide = sig.bandwidth ? `, ${escH(String(sig.bandwidth).replace(/\s*MHz/i, ''))} MHz wide` : '';
      const extras = [];
      if (sig.ca) extras.push(`Carrier aggregation active (second cell PCI ${escH(sig.ca)})`);
      if (sig.nr && sig.nr.rsrp != null) extras.push(`5G signal: RSRP ${minus(sig.nr.rsrp)} dBm, SINR ${minus(sig.nr.sinr)} dB`);
      ro.innerHTML = `
<div class="ro-top">
  <div class="ro-band num">B${sig.band == null ? '?' : sig.band}</div>
  <div class="ro-freq">${f ? `<b class="num">${f}</b> MHz` : ''}<div>${sig.tdd ? 'TDD' : 'FDD'}${wide}</div></div>
  <div class="ro-live${S.sigErr ? ' off' : ''}"><i></i>${S.sigErr ? 'Paused' : 'Live'}</div>
</div>
<div class="ro-tower">${stat('Tower', sig.enb)}${stat('Sector', sig.sector)}${stat('PCI', sig.pci)}${stat('EARFCN', sig.earfcn)}</div>
<div class="meters">${meter('RSRP', 'rsrp', sig.rsrp, 'dBm')}${meter('RSRQ', 'rsrq', sig.rsrq, 'dB')}${meter('SINR', 'sinr', sig.sinr, 'dB')}</div>
${extras.map((x) => `<p class="ro-extra">${x}</p>`).join('')}${scan}`;
    }

    function renderBands() {
      const box = q('#bands');
      if (!box || !S.bands) return;
      const b = S.bands;
      const applied = new Set(appliedBands());
      const live = S.signal && S.signal.connected ? S.signal.band : null;
      const shown = shownBands();
      const groups = GROUPS.map((g) => ({ ...g, bands: shown.filter((x) => { const f = freqNum(x); return f != null && g.test(f); }) }));
      const other = shown.filter((x) => freqNum(x) == null);
      if (other.length) groups.push({ title: 'Other bands', hint: '', bands: other });
      const chip = (x) => {
        const on = S.sel.has(x), was = applied.has(x);
        const cls = ['chip', on ? 'on' : '', on && !was ? 'add' : '', !on && was ? 'drop' : '', x === live ? 'live' : ''].join(' ');
        const f = H.LTE_FREQ[x] || '';
        return `<button class="${cls}" data-act="band" data-b="${x}" aria-pressed="${on}" aria-label="Band ${x}${f ? ', ' + f + ' MHz' : ''}${x === live ? ', connected now' : ''}">` +
          `<span class="num">B${x}</span><small>${escH(f)}</small></button>`;
      };
      const appliedTxt = b.isAll ? 'all bands' : names(H.maskToBands(b.lteMask)) || 'none';
      const modes = b.access.map((m) => `<button data-act="mode" data-m="${escH(m)}" class="${m === S.selMode ? 'on' : ''}" aria-pressed="${m === S.selMode}">${escH(H.modeLabel(m))}</button>`).join('');
      const ch = changed();
      const none = S.sel.size === 0;
      let label = 'Applied';
      if (S.applying) label = 'Applying…';
      else if (none) label = 'Pick at least one band';
      else if (ch) label = 'Apply ' + describe(allShownSelected() && b.supported ? 'all' : [...S.sel], S.selMode);
      box.innerHTML = `
<div class="sec-h"><h2>Bands</h2><p>Router allows <b>${escH(appliedTxt)}</b>, ${escH(H.modeLabel(b.networkMode))}</p></div>
${b.supported ? '' : '<p class="note">This router doesn’t list its supported bands, so common bands are shown.</p>'}
${groups.filter((g) => g.bands.length).map((g) => `<div class="grp"><h3>${g.title}</h3>${g.hint ? `<p class="hint">${g.hint}</p>` : ''}<div class="chips">${g.bands.map(chip).join('')}</div></div>`).join('')}
${b.access.length > 1 ? `<h3 class="mode-h">Network mode</h3><div class="modes" role="group" aria-label="Network mode">${modes}</div>` : ''}
${RESTRICTIVE[S.selMode] ? `<p class="warn">${RESTRICTIVE[S.selMode]}</p>` : ''}
<div class="actions">
  <button class="btn primary" data-act="apply" ${!ch || none || S.applying ? 'disabled' : ''}>${escH(label)}</button>
  <button class="btn" data-act="reset" ${S.applying ? 'disabled' : ''}>Reset to automatic</button>
</div>
${S.saving ? `<div class="saveform"><input class="in" id="pname" maxlength="40" value="${escH(S.saveName)}" aria-label="Name for this combination"><button class="btn" data-act="save">Save</button><button class="btn" data-act="save-cancel">Cancel</button></div>`
    : `<button class="link" data-act="save-open" ${none ? 'disabled' : ''}>Save this selection</button>`}`;
      if (S.saving && S.saveFocus) { S.saveFocus = false; const inp = q('#pname'); if (inp) { inp.focus(); inp.select(); } }
    }

    function renderPresets() {
      const box = q('#presets');
      if (!box) return;
      const cur = S.bands ? (S.bands.isAll ? 'all' : names(H.maskToBands(S.bands.lteMask))) : '';
      box.innerHTML = `<div class="sec-h"><h2>Saved combinations</h2><p>${S.presets.length ? 'Tap one to apply it' : ''}</p></div>` +
        (S.presets.length ? `<div class="presets">${S.presets.map((p, i) => {
          const txt = p.bands === 'all' ? 'all bands' : names(p.bands);
          const isCur = S.bands && p.mode === S.bands.networkMode && (p.bands === 'all' ? cur === 'all' : names(p.bands) === cur);
          return `<div class="preset${isCur ? ' cur' : ''}"><button class="pa" data-act="preset" data-i="${i}"><b>${escH(p.name)}</b><span>${escH(txt)}, ${escH(H.modeLabel(p.mode))}</span></button>` +
            `<button class="px" data-act="preset-del" data-i="${i}" aria-label="Delete ${escH(p.name)}">×</button></div>`;
        }).join('')}</div>` : '<p class="empty">Nothing saved yet. Pick bands above, then tap Save this selection to switch to that combination with one tap.</p>');
    }

    function renderHistory() {
      const box = q('#hist');
      if (!box) return;
      const items = S.history.slice(0, 8);
      box.innerHTML = `<div class="sec-h"><h2>Recent results</h2><p>${items.length ? '<button class="link" data-act="clear-hist" style="padding:0">Clear</button>' : ''}</p></div>` +
        (items.length ? `<ol class="hist">${items.map((h) => `<li class="${h.ok ? '' : 'bad'}"><time>${hhmm(h.t)}</time><div><b>${escH(h.label)}</b>` +
          (h.ok ? `<span>${escH(resultLine(h))}</span>`
            : '<span>No 4G cell within 45 seconds</span>') + '</div></li>').join('')}</ol>`
          : '<p class="empty">After each change, the band, tower and signal the router lands on are listed here so you can compare combinations.</p>');
    }

    function renderLock() {
      const box = q('#lock');
      if (!box) return;
      if (S.cellLock === undefined) { box.innerHTML = ''; return; }
      if (S.cellLock === null) {
        box.innerHTML = '<p class="note"><b>Tower lock</b> isn’t available on this router’s firmware. To move to a different tower, allow only a band that tower uses, then watch the Tower number above.</p>';
        return;
      }
      const entries = typeof S.cellLock === 'object' ? Object.entries(S.cellLock).filter(([, v]) => typeof v === 'string') : [];
      box.innerHTML = `<div class="sec-h"><h2>Tower lock</h2><p>Read only</p></div><p class="note">The router reports these tower lock settings. Change them on the router’s web page.</p>` +
        `<dl>${entries.map(([k, v]) => `<dt>${escH(k)}</dt><dd>${escH(v || '–')}</dd>`).join('')}</dl>`;
    }

    // ---------------------------------------------------------------- actions
    async function withSession(fn) {
      try {
        return await fn();
      } catch (e) {
        const expired = e instanceof H.HuaweiError && (e.code === 100003 || (e.code >= 125001 && e.code <= 125003));
        if (!expired) throw e;
        if (S.pass) {
          await client.init();
          await client.login(S.user, S.pass);
          return fn();
        }
        if (embedded && (await client.loginState().catch(() => false))) return fn();
        stopPolling();
        S.error = 'Your router session ended. Log in again.';
        renderConnect();
        throw e;
      }
    }

    async function apply(bands, modeCode, label) {
      if (S.applying || !S.bands) return;
      if (bands !== 'all') {
        const shown = new Set(shownBands());
        bands = bands.filter((x) => shown.has(x) || !S.bands.supported);
        if (!bands.length) { toast('None of those bands are supported by this router.', 'err'); return; }
      }
      if (!S.bands.access.includes(modeCode)) modeCode = S.bands.networkMode;
      S.applying = true;
      renderBands();
      try {
        await withSession(() => client.setBands(bands, modeCode, S.bands));
        S.reconnecting = { since: Date.now(), label: label || describe(bands, modeCode) };
        toast(`Applied ${S.reconnecting.label}. The router is reconnecting.`);
        const ro = q('#ro');
        if (ro && ro.scrollIntoView) {
          const calm = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
          ro.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
        }
        S.bands = await withSession(() => client.readBands());
        resetSelection();
        S.saving = false;
      } catch (e) {
        toast(msg(e), 'err');
      } finally {
        S.applying = false;
        if (S.view === 'dash') { renderBands(); renderPresets(); renderReadout(); }
        pollSoon(1500);
      }
    }

    function checkReconnect() {
      const rc = S.reconnecting;
      if (!rc) return;
      const age = Date.now() - rc.since;
      const sig = S.signal;
      const complete = sig && sig.connected && sig.enb != null && sig.sinr != null;
      if (sig && sig.connected && age > 4500 && (complete || age > 15000)) {
        addHistory({ t: Date.now(), label: rc.label, ok: true, band: sig.band, enb: sig.enb, sector: sig.sector, pci: sig.pci, rsrp: sig.rsrp, sinr: sig.sinr });
        S.reconnecting = null;
        toast(`Connected on B${sig.band}${sig.enb != null ? ', tower ' + sig.enb : ''}.`);
        renderBands(); renderReadout();
      } else if (age > 45000) {
        addHistory({ t: Date.now(), label: rc.label, ok: false });
        S.reconnecting = null;
        toast('Still no 4G cell. Allow more bands or tap Reset to automatic.', 'err');
      }
    }
    function addHistory(h) {
      S.history.unshift(h);
      S.history = S.history.slice(0, 30);
      J.set('hb.history', S.history);
      renderHistory();
    }

    async function pollOnce() {
      if (!client || S.view !== 'dash') return;
      try {
        S.signal = await withSession(() => client.readSignal());
        S.sigErr = '';
      } catch (e) {
        S.sigErr = msg(e);
      }
      if (S.view !== 'dash') return;
      renderReadout();
      checkReconnect();
      // the live band marker on the tiles follows the signal
      const liveBtn = q('.chip.live'), want = S.signal && S.signal.connected ? S.signal.band : null;
      if ((liveBtn ? +liveBtn.dataset.b : null) !== want) renderBands();
    }
    function schedule(ms) {
      clearTimeout(pollTimer);
      if (!polling) return;
      pollTimer = setTimeout(async () => {
        if (!polling) return;
        if (!document.hidden) await pollOnce();
        schedule(S.reconnecting ? 1500 : 3000);
      }, ms);
    }
    function startPolling() { polling = true; schedule(0); }
    function stopPolling() { polling = false; clearTimeout(pollTimer); }
    const pollSoon = (ms) => { if (polling) schedule(ms); };

    async function refresh() {
      try {
        S.bands = await withSession(() => client.readBands());
        S.info = await client.readInfo();
        resetSelection();
        renderDash();
        pollSoon(0);
      } catch (e) { toast(msg(e), 'err'); }
    }

    async function logout() {
      stopPolling();
      if (client) await client.logout();
      if (!S.remember) S.pass = '';
      S.signal = null; S.reconnecting = null; S.error = '';
      renderConnect();
    }

    function onClick(ev) {
      const t = ev.target.closest('[data-act]');
      if (!t || !el.contains(t)) return;
      const act = t.dataset.act;
      if (act === 'showpass') {
        const inp = el.querySelector('input[name=pass]');
        inp.type = inp.type === 'password' ? 'text' : 'password';
        t.textContent = inp.type === 'password' ? 'Show' : 'Hide';
      } else if (act === 'band') {
        const x = +t.dataset.b;
        if (S.sel.has(x)) S.sel.delete(x); else S.sel.add(x);
        renderBands();
      } else if (act === 'mode') {
        S.selMode = t.dataset.m;
        renderBands();
      } else if (act === 'apply') {
        const all = allShownSelected() && S.bands.supported;
        apply(all ? 'all' : sortN([...S.sel]), S.selMode);
      } else if (act === 'reset') {
        apply('all', S.bands.access.includes('00') ? '00' : S.bands.networkMode, 'automatic (all bands, Auto)');
      } else if (act === 'save-open') {
        S.saving = true; S.saveFocus = true;
        S.saveName = describe(allShownSelected() && S.bands.supported ? 'all' : sortN([...S.sel]), S.selMode);
        renderBands();
      } else if (act === 'save-cancel') {
        S.saving = false; renderBands();
      } else if (act === 'save') {
        savePreset();
      } else if (act === 'preset') {
        const p = S.presets[+t.dataset.i];
        if (p) apply(p.bands === 'all' ? 'all' : p.bands.slice(), p.mode, p.name);
      } else if (act === 'preset-del') {
        S.presets.splice(+t.dataset.i, 1);
        J.set('hb.presets', S.presets);
        renderPresets();
      } else if (act === 'clear-hist') {
        S.history = []; J.set('hb.history', []); renderHistory();
      } else if (act === 'refresh') {
        refresh();
      } else if (act === 'logout') {
        logout();
      } else if (act === 'close') {
        if (opts.onClose) opts.onClose();
      }
    }
    function savePreset() {
      const inp = q('#pname');
      const all = allShownSelected() && S.bands.supported;
      const bands = all ? 'all' : sortN([...S.sel]);
      const name = (inp && inp.value.trim()) || describe(bands, S.selMode);
      S.presets = S.presets.filter((p) => p.name !== name);
      S.presets.push({ name, bands, mode: S.selMode });
      J.set('hb.presets', S.presets);
      S.saving = false;
      renderBands(); renderPresets();
      toast(`Saved ${name}.`);
    }
    function onSubmit(ev) {
      const f = ev.target;
      if (!f.matches || !f.matches('form[data-form=connect]')) return;
      ev.preventDefault();
      if (S.busy) return;
      const v = (n) => (f.elements[n] ? f.elements[n].value : '');
      if (!embedded) S.base = v('base').trim() || 'http://192.168.8.1';
      S.user = v('user').trim() || 'admin';
      S.pass = v('pass');
      S.remember = f.elements.remember ? f.elements.remember.checked : false;
      connect();
    }
    el.addEventListener('input', (ev) => { if (ev.target && ev.target.id === 'pname') S.saveName = ev.target.value; });
    function onKey(ev) {
      if (ev.key === 'Enter' && ev.target && ev.target.id === 'pname') { ev.preventDefault(); savePreset(); }
    }
    el.addEventListener('click', onClick);
    el.addEventListener('submit', onSubmit);
    el.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && polling) schedule(0); });

    // ---------------------------------------------------------------- lifecycle
    async function open() {
      alive = true;
      if (embedded) {
        // On the router page: reuse the browser's existing router login when there is one
        client = new H.HuaweiClient(opts.transport, S.base);
        S.busy = true; S.view = 'connect';
        el.innerHTML = '<main class="connect">' + LOGO + '<h1>Band Switch</h1><p class="lede">Reading the router…</p></main>';
        try {
          await client.init();
          if (await client.loginState()) { await loadDashboard(); return; }
          if (S.pass) { await client.login(S.user, S.pass); await loadDashboard(); return; }
        } catch (e) {
          S.error = msg(e);
        }
        S.busy = false;
        renderConnect();
        return;
      }
      if (S.pass && S.remember) { connect(); return; }
      renderConnect();
    }
    function close() { stopPolling(); alive = false; }
    function back() {
      if (S.saving) { S.saving = false; renderBands(); return true; }
      return false;
    }
    return { open, close, back, state: S };
  }

  H.mount = mount;
  H.localStore = localStore;
  H.bridgeStore = bridgeStore;
  H.VERSION = VERSION;
})(typeof window !== 'undefined' ? window : globalThis);
