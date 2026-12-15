// Applies the saved appearance before first paint so pages never flash the
// default palette (sage) before navigation.js applies the learner's choice.
// Classic synchronous script loaded in <head>; mirrors validatePreferences()
// in src/domain/app-navigation.js for theme, palette and surfaceStyle only.
(function () {
  var root = document.documentElement;
  var prefs = {};
  try { prefs = JSON.parse(localStorage.getItem('mlos-navigation-v1') || '{}') || {}; } catch (error) { prefs = {}; }
  // UI audit #9: with no saved choice (first visit), follow the device's light/dark setting.
  // preferenceStore() in src/domain/app-navigation.js makes the same choice, so the page never flips after load.
  var systemDark = false;
  try { systemDark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches === true; } catch (error) { systemDark = false; }
  root.dataset.appearance = prefs.theme === 'dark' || prefs.theme === 'light' ? prefs.theme : (systemDark ? 'dark' : 'light');
  root.dataset.palette = prefs.palette === 'lavender_precision' ? 'lavender_precision' : 'sage_precision';
  root.dataset.surfaceStyle = prefs.surfaceStyle === 'glass' ? 'glass' : 'standard';

  // ADR-229: the phone status bar follows the page header (--surface in web/navigation.css) for the
  // current palette and appearance. The <meta name="theme-color"> tags come after this script, so they
  // are updated once the page is parsed and again whenever navigation.js changes palette or appearance.
  var THEME_COLOR = {
    sage_precision: { light: '#FFFFFF', dark: '#213128' },
    lavender_precision: { light: '#FFFFFF', dark: '#242229' }
  };
  function syncThemeColor() {
    var colour = (THEME_COLOR[root.dataset.palette] || THEME_COLOR.sage_precision)[root.dataset.appearance === 'dark' ? 'dark' : 'light'];
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i += 1) if (metas[i].getAttribute('content') !== colour) metas[i].setAttribute('content', colour);
  }
  if (typeof document.addEventListener === 'function') document.addEventListener('DOMContentLoaded', syncThemeColor);
  if (typeof MutationObserver === 'function') new MutationObserver(syncThemeColor).observe(root, { attributes: true, attributeFilter: ['data-appearance', 'data-palette'] });
}());
