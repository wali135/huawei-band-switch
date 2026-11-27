/*
 * Browser loader: shows Band Switch as a full-screen panel on top of the router's own web page.
 * Used by the userscript (adds a small "Bands" button on Huawei router pages) and by the bookmarklet (opens at once).
 * Runs on the router's origin, so it can talk to the router API directly with the browser's own session.
 */
(function (W) {
  'use strict';
  if (W.__hbands) { W.__hbands.toggle(); return; }
  const H = W.HBands;
  const userscript = !!W.__HB_USERSCRIPT;
  let app = null, isOpen = false, savedVp, savedOverflow = '', launcher = null;

  const host = document.createElement('div');
  host.id = 'hbands-host';
  host.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;display:none;background:#EEF1F4;';
  const shadow = host.attachShadow({ mode: 'open' });
  (document.body || document.documentElement).appendChild(host);

  // Router pages are often desktop-only; make the panel phone-sized while it is open.
  function setViewport() {
    let m = document.querySelector('meta[name="viewport"]');
    savedVp = m ? m.getAttribute('content') : null;
    if (!m) {
      m = document.createElement('meta');
      m.name = 'viewport';
      m.setAttribute('data-hb', '1');
      (document.head || document.documentElement).appendChild(m);
    }
    m.setAttribute('content', 'width=device-width, initial-scale=1');
  }
  function restoreViewport() {
    const m = document.querySelector('meta[name="viewport"]');
    if (!m) return;
    if (m.getAttribute('data-hb')) m.remove();
    else if (savedVp != null) m.setAttribute('content', savedVp);
  }
  function open() {
    if (isOpen) return;
    isOpen = true;
    setViewport();
    savedOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    host.style.display = 'block';
    if (launcher) launcher.style.display = 'none';
    if (!app) {
      app = H.mount({ mount: shadow, transport: new H.FetchTransport(), store: H.localStore(), mode: 'embedded',
        base: location.origin, onClose: close });
    }
    app.open();
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    if (app) app.close();
    host.style.display = 'none';
    document.documentElement.style.overflow = savedOverflow;
    restoreViewport();
    if (launcher) launcher.style.display = '';
  }
  W.__hbands = { open, close, toggle: () => (isOpen ? close() : open()) };

  function addLauncher() {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483646;';
    const sr = box.attachShadow({ mode: 'open' });
    sr.innerHTML = '<style>button{display:flex;align-items:center;gap:8px;border:0;border-radius:999px;background:#172A46;color:#fff;' +
      'font:600 15px/1 system-ui,-apple-system,Roboto,sans-serif;padding:11px 16px 11px 13px;box-shadow:0 6px 20px rgba(0,0,0,.3);cursor:pointer}' +
      'button:focus-visible{outline:3px solid #5B8DEF;outline-offset:2px}</style>' +
      '<button type="button" aria-label="Open Band Switch"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">' +
      '<rect x="1" y="11" width="3" height="6" rx="1" fill="#fff"/><rect x="5.5" y="8" width="3" height="9" rx="1" fill="#fff"/>' +
      '<rect x="10" y="5" width="3" height="12" rx="1" fill="#fff"/><rect x="14.5" y="1" width="3" height="16" rx="1" fill="#F2A900"/></svg>Bands</button>';
    sr.querySelector('button').addEventListener('click', open);
    (document.body || document.documentElement).appendChild(box);
    launcher = box;
  }

  if (!userscript) { open(); return; }
  // Userscript: only add the button when this page really is a Huawei HiLink router.
  fetch('/api/webserver/SesTokInfo', { credentials: 'same-origin', cache: 'no-store' })
    .then((r) => r.text())
    .then((t) => { if (/<response>[\s\S]*<\/response>|<error>/.test(t) && /TokInfo|<code>/.test(t)) addLauncher(); })
    .catch(() => {});
})(window);
