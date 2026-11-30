// Registers the root service worker and shows an "Install app" button on Android Chrome.
// Skipped under browser automation: Playwright cannot route requests a service worker makes.
if ('serviceWorker' in navigator && window.isSecureContext && !navigator.webdriver) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });

  const DISMISS_KEY = 'mlos-install-dismissed';
  const dismissed = () => { try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; } };

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    if (dismissed() || document.getElementById('mlos-install')) return;
    const bar = document.createElement('div');
    bar.id = 'mlos-install';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Install Medretica');
    Object.assign(bar.style, {
      position: 'fixed', left: '12px', right: '12px', bottom: 'calc(84px + env(safe-area-inset-bottom))',
      zIndex: '40', display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px',
      background: '#183e34', color: '#fff', borderRadius: '12px', boxShadow: '0 6px 24px #0004',
      maxWidth: '480px', margin: '0 auto', fontSize: '.9rem',
    });
    const text = document.createElement('span');
    text.textContent = 'Install Medretica on this phone';
    text.style.flex = '1';
    const install = document.createElement('button');
    install.type = 'button';
    install.textContent = 'Install';
    Object.assign(install.style, { background: '#d6ebaa', color: '#183e34', border: '0', minHeight: '40px', padding: '8px 16px' });
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '✕';
    close.setAttribute('aria-label', 'Not now');
    Object.assign(close.style, { background: 'transparent', color: '#fff', border: '0', minHeight: '40px', padding: '8px 10px' });
    install.addEventListener('click', async () => {
      bar.remove();
      event.prompt();
      try { await event.userChoice; } catch {}
    });
    close.addEventListener('click', () => {
      bar.remove();
      try { localStorage.setItem(DISMISS_KEY, '1'); } catch {}
    });
    bar.append(text, install, close);
    document.body.append(bar);
  });

  window.addEventListener('appinstalled', () => document.getElementById('mlos-install')?.remove());
}
