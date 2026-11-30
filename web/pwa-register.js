// Registers the root service worker so Android Chrome offers "Install app".
// Skipped under browser automation: Playwright cannot route requests a service worker makes.
if ('serviceWorker' in navigator && window.isSecureContext && !navigator.webdriver) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
}
