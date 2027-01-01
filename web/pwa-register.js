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
  const ANDROID_APP_KEY = 'mlos-android-twa';
  const WAIT_DAYS = 14;
  const APK_VERSION = 'v1.0.1';
  const APK_SIZE = '~743 KB';
  const APK_URL = 'https://github.com/mdmoazzam291/Medical_Learning_OS/releases/latest/download/medretica.apk';
  const APK_SHA256_URL = 'https://github.com/mdmoazzam291/Medical_Learning_OS/releases/latest/download/medretica.apk.sha256';
  const APK_RELEASE_URL = 'https://github.com/mdmoazzam291/Medical_Learning_OS/releases/tag/android-v1.0.1';
  const ua = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(ua);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let fromAndroidApp = false;
  try {
    const params = new URLSearchParams(window.location?.search || '');
    if (params.get('source') === 'android') {
      sessionStorage.setItem(ANDROID_APP_KEY, '1');
      fromAndroidApp = true;
    } else {
      fromAndroidApp = sessionStorage.getItem(ANDROID_APP_KEY) === '1';
    }
  } catch {}
  if (standalone || fromAndroidApp || !(isIos || isAndroid)) return;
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
    const shortH = (window.innerHeight || 800) <= 500;
    const previousFocus = document.activeElement;
    const overlay = el('div', '', {
      boxSizing: 'border-box',
      position: 'fixed',
      inset: '0',
      zIndex: 'var(--z-modal, 70)',
      background: '#0007',
      display: 'flex',
      alignItems: 'flex-end',
      justifyContent: 'center',
      paddingTop: 'env(safe-area-inset-top, 0px)',
    });
    overlay.id = 'mlos-install';
    const sheet = el('div', '', {
      boxSizing: 'border-box',
      background: '#183e34',
      color: '#fff',
      width: '100%',
      maxWidth: '520px',
      maxHeight: 'calc(100dvh - env(safe-area-inset-top, 0px))',
      overflowY: 'auto',
      overscrollBehavior: 'contain',
      borderRadius: '20px 20px 0 0',
      paddingTop: shortH ? '14px' : '22px',
      paddingRight: 'max(22px, env(safe-area-inset-right, 0px))',
      paddingBottom: shortH ? 'calc(12px + env(safe-area-inset-bottom, 0px))' : 'calc(18px + env(safe-area-inset-bottom, 0px))',
      paddingLeft: 'max(22px, env(safe-area-inset-left, 0px))',
      boxShadow: '0 -8px 30px #0005',
      position: 'relative',
    });
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-labelledby', 'mlos-install-title');
    let closed = false;
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === 'Tab') {
        const focusable = [...sheet.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')];
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    const close = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      try { localStorage.setItem(KEY, String(Date.now())); } catch {}
      try { previousFocus?.focus?.(); } catch {}
    };
    // ADR-233: the close control draws Lucide's x (the same paths as ICONS.close in web/icons.js) at 24px,
    // not a text glyph, so it matches the app's other close buttons. This classic script cannot import icons.js.
    const x = el('button', '', { position: 'absolute', top: shortH ? '6px' : '10px', right: 'max(10px, env(safe-area-inset-right, 0px))', background: 'transparent', color: '#fff', border: '0', minHeight: '44px', minWidth: '44px', display: 'grid', placeItems: 'center' });
    x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', close);
    const SVG = 'http://www.w3.org/2000/svg';
    const glyph = document.createElementNS(SVG, 'svg');
    for (const [name, value] of [['width', '24'], ['height', '24'], ['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true'], ['focusable', 'false']]) glyph.setAttribute(name, value);
    for (const d of ['M18 6 6 18', 'm6 6 12 12']) { const path = document.createElementNS(SVG, 'path'); path.setAttribute('d', d); glyph.append(path); }
    x.append(glyph);
    const icon = el('img', '', { width: shortH ? '40px' : '56px', height: shortH ? '40px' : '56px', borderRadius: shortH ? '10px' : '14px', display: 'block', margin: shortH ? '0 auto 6px' : '0 auto 10px' });
    icon.src = '/web/icon-192.png'; icon.alt = '';
    const title = el('h2', 'Get the Medretica app', { textAlign: 'center', margin: shortH ? '0 0 4px' : '0 0 6px', fontSize: shortH ? '1.15rem' : '1.35rem', color: '#fff' });
    title.id = 'mlos-install-title';
    const sub = el('p', 'Free. Install from your browser or GitHub Releases.', { textAlign: 'center', margin: shortH ? '0 0 8px' : '0 0 14px', color: '#d6ebaa' });
    const list = el('ul', '', { listStyle: 'none', padding: '0', margin: shortH ? '0 0 10px' : '0 0 16px', display: 'grid', gap: shortH ? '4px' : '8px' });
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
    let installBtn = null;
    if (isAndroid && deferred) {
      installBtn = el('button', 'Install app', primary);
      installBtn.type = 'button';
      installBtn.addEventListener('click', async () => {
        close();
        const prompt = deferred; deferred = null;
        prompt.prompt();
        try { await prompt.userChoice; } catch {}
      });
      sheet.append(installBtn);
    } else if (isIos) {
      sheet.append(steps(['Open this page in Safari', 'Tap the Share button (square with an arrow)', 'Tap “Add to Home Screen”, then “Add”']));
    } else {
      sheet.append(steps(['Open this page in Chrome', 'Tap the ⋮ menu at the top right', 'Tap “Install app” or “Add to Home screen”']));
    }
    if (isAndroid) {
      const apk = el('a', 'Or download Android APK (' + APK_VERSION + ', ' + APK_SIZE + ')', { display: 'block', textAlign: 'center', color: '#d6ebaa', marginTop: '12px', fontWeight: '600', minHeight: '44px', lineHeight: '44px' });
      apk.href = APK_URL;
      apk.rel = 'noopener';
      sheet.append(apk);
      const meta = el('p', '', { textAlign: 'center', margin: '0 0 6px', fontSize: '0.82rem', color: '#d6ebaa', lineHeight: '1.45' });
      meta.append('Install from GitHub Releases; Play Store release planned. ');
      const sha = el('a', 'SHA-256 checksum', { color: '#fff', textDecoration: 'underline' });
      sha.href = APK_SHA256_URL;
      sha.rel = 'noopener';
      const notes = el('a', 'Release notes', { color: '#fff', textDecoration: 'underline' });
      notes.href = APK_RELEASE_URL;
      notes.rel = 'noopener';
      meta.append(sha, ' · ', notes);
      sheet.append(meta);
    }
    const later = el('button', 'Not now', { width: '100%', background: 'transparent', color: '#d6ebaa', border: '0', minHeight: '44px', marginTop: '6px', fontWeight: '600' });
    later.type = 'button'; later.addEventListener('click', close);
    sheet.append(later);
    overlay.addEventListener('click', (event) => { if (event.target === overlay) close(); });
    document.addEventListener('keydown', onKey);
    overlay.append(sheet);
    document.body.append(overlay);
    sheet.scrollTop = 0;
    try { (installBtn || later)?.focus({ preventScroll: true }); } catch { (installBtn || later)?.focus(); }
  }

  window.addEventListener('load', () => setTimeout(show, 4000));
})();
