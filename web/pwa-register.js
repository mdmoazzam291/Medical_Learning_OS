// Registers the root service worker and offers a "Get the Medretica app" sheet on phones.
// Android Chrome: one-tap install through the browser's own prompt.
// iPhone/iPad and other browsers: short Add to Home Screen steps (Apple allows no install button).
// Skipped under browser automation: Playwright cannot route requests a service worker makes.
(() => {
  if (!('serviceWorker' in navigator) || !window.isSecureContext || navigator.webdriver) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });

  const KEY = 'mlos-install-dismissed-at';
  const WAIT_DAYS = 14;
  const ua = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(ua);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (standalone || !(isIos || isAndroid)) return;
  const recentlyDismissed = () => {
    try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < WAIT_DAYS * 864e5; } catch { return false; }
  };
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); deferred = event; });
  window.addEventListener('appinstalled', () => document.getElementById('mlos-install')?.remove());

  const el = (tag, text, style) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) Object.assign(node.style, style);
    return node;
  };

  function show() {
    if (recentlyDismissed() || document.getElementById('mlos-install')) return;
    const overlay = el('div', '', { position: 'fixed', inset: '0', zIndex: '60', background: '#0007', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' });
    overlay.id = 'mlos-install';
    const sheet = el('div', '', {
      background: '#183e34', color: '#fff', width: '100%', maxWidth: '520px', borderRadius: '20px 20px 0 0',
      padding: '22px 22px calc(18px + env(safe-area-inset-bottom))', boxShadow: '0 -8px 30px #0005', position: 'relative',
    });
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'mlos-install-title');
    const close = () => {
      overlay.remove();
      try { localStorage.setItem(KEY, String(Date.now())); } catch {}
    };
    // ADR-233: the close control draws Lucide's x (the same paths as ICONS.close in web/icons.js) at 24px,
    // not a text glyph, so it matches the app's other close buttons. This classic script cannot import icons.js.
    const x = el('button', '', { position: 'absolute', top: '10px', right: '10px', background: 'transparent', color: '#fff', border: '0', minHeight: '44px', minWidth: '44px', display: 'grid', placeItems: 'center' });
    x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', close);
    const SVG = 'http://www.w3.org/2000/svg';
    const glyph = document.createElementNS(SVG, 'svg');
    for (const [name, value] of [['width', '24'], ['height', '24'], ['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true'], ['focusable', 'false']]) glyph.setAttribute(name, value);
    for (const d of ['M18 6 6 18', 'm6 6 12 12']) { const path = document.createElementNS(SVG, 'path'); path.setAttribute('d', d); glyph.append(path); }
    x.append(glyph);
    const icon = el('img', '', { width: '56px', height: '56px', borderRadius: '14px', display: 'block', margin: '0 auto 10px' });
    icon.src = '/web/icon-192.png'; icon.alt = '';
    const title = el('h2', 'Get the Medretica app', { textAlign: 'center', margin: '0 0 6px', fontSize: '1.35rem', color: '#fff' });
    title.id = 'mlos-install-title';
    const sub = el('p', 'Free. No app store needed.', { textAlign: 'center', margin: '0 0 14px', color: '#d6ebaa' });
    const list = el('ul', '', { listStyle: 'none', padding: '0', margin: '0 0 16px', display: 'grid', gap: '8px' });
    for (const line of ['One tap from your home screen, straight back to studying', 'Full screen: no browser tabs, just you and the question', 'Stay signed in, with the same progress on every device']) {
      list.append(el('li', '✓  ' + line, { color: '#fff', lineHeight: '1.45' }));
    }
    const primary = { width: '100%', background: '#d6ebaa', color: '#183e34', border: '0', borderRadius: '10px', minHeight: '48px', fontWeight: '700', fontSize: '1rem' };
    const steps = (items) => {
      const ol = el('ol', '', { margin: '0 0 12px', paddingLeft: '20px', lineHeight: '1.6', color: '#fff' });
      for (const item of items) ol.append(el('li', item));
      return ol;
    };
    sheet.append(x, icon, title, sub, list);
    if (isAndroid && deferred) {
      const install = el('button', 'Install app', primary);
      install.type = 'button';
      install.addEventListener('click', async () => {
        overlay.remove();
        const prompt = deferred; deferred = null;
        prompt.prompt();
        try { await prompt.userChoice; } catch {}
      });
      sheet.append(install);
    } else if (isIos) {
      sheet.append(steps(['Open this page in Safari', 'Tap the Share button (square with an arrow)', 'Tap “Add to Home Screen”, then “Add”']));
    } else {
      sheet.append(steps(['Open this page in Chrome', 'Tap the ⋮ menu at the top right', 'Tap “Install app” or “Add to Home screen”']));
    }
    if (isAndroid) {
      const apk = el('a', 'Or download the Android app (APK)', { display: 'block', textAlign: 'center', color: '#d6ebaa', marginTop: '12px', fontWeight: '600' });
      apk.href = 'https://github.com/mdmoazzam291/Medical_Learning_OS/releases/latest/download/medretica.apk';
      apk.rel = 'noopener';
      sheet.append(apk);
    }
    const later = el('button', 'Not now', { width: '100%', background: 'transparent', color: '#d6ebaa', border: '0', minHeight: '44px', marginTop: '6px', fontWeight: '600' });
    later.type = 'button'; later.addEventListener('click', close);
    sheet.append(later);
    overlay.addEventListener('click', (event) => { if (event.target === overlay) close(); });
    document.addEventListener('keydown', function onKey(event) {
      if (event.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); }
    });
    overlay.append(sheet);
    document.body.append(overlay);
    (isAndroid && deferred ? sheet.querySelector('button:nth-of-type(2)') : later)?.focus();
  }

  window.addEventListener('load', () => setTimeout(show, 4000));
})();
