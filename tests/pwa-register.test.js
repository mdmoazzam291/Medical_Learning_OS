import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../web/pwa-register.js', import.meta.url), 'utf8');

function createHarness({
  userAgent = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0 Mobile Safari/537.36',
  search = '',
  standalone = false,
  deferredPrompt = null,
  localInit = {},
  sessionInit = {},
} = {}) {
  const localData = new Map(Object.entries(localInit));
  const sessionData = new Map(Object.entries(sessionInit));
  const makeStorage = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  });

  const windowListeners = new Map();
  const docListeners = new Map();
  const timers = [];
  const bodyChildren = [];
  const byId = new Map();
  let focusedEl = { name: 'previous', focusCalls: 0, focus() { this.focusCalls++; doc.activeElement = this; } };

  class MockNode {
    constructor(tag, ns = null) {
      this.tagName = String(tag).toUpperCase();
      this.ns = ns;
      this.style = {};
      this.attrs = {};
      this.children = [];
      this.parentNode = null;
      this.textContent = '';
      this.listeners = new Map();
      this._id = '';
    }
    get id() { return this._id; }
    set id(val) {
      if (this._id) byId.delete(this._id);
      this._id = val;
      if (val) byId.set(val, this);
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k]; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    removeEventListener(type, fn) {
      const list = this.listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    }
    dispatch(type, event = {}) {
      const list = [...(this.listeners.get(type) || [])];
      const evt = { target: this, preventDefault() { this.defaultPrevented = true; }, ...event };
      for (const fn of list) fn(evt);
      return evt;
    }
    append(...nodes) {
      for (const n of nodes) {
        if (typeof n === 'string') {
          this.textContent += n;
        } else {
          n.parentNode = this;
          this.children.push(n);
        }
      }
    }
    remove() {
      if (this._id) byId.delete(this._id);
      if (this.parentNode) {
        const idx = this.parentNode.children.indexOf(this);
        if (idx >= 0) this.parentNode.children.splice(idx, 1);
        this.parentNode = null;
      } else {
        const idx = bodyChildren.indexOf(this);
        if (idx >= 0) bodyChildren.splice(idx, 1);
      }
    }
    focus() { doc.activeElement = this; }
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const c of node.children) {
          if (matches(c, selector)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
  }

  function matches(node, selector) {
    if (selector.includes(',')) return selector.split(',').some(s => matches(node, s.trim()));
    if (selector === 'a[href]') return node.tagName === 'A' && Boolean(node.href);
    if (selector === 'button:not([disabled])') return node.tagName === 'BUTTON' && !node.disabled;
    if (selector === '[tabindex]:not([tabindex="-1"])') return node.attrs.tabindex !== undefined && node.attrs.tabindex !== '-1';
    return false;
  }

  const doc = {
    activeElement: focusedEl,
    body: {
      children: bodyChildren,
      append(...nodes) {
        for (const n of nodes) {
          n.parentNode = this;
          bodyChildren.push(n);
        }
      },
    },
    createElement: (tag) => new MockNode(tag),
    createElementNS: (ns, tag) => new MockNode(tag, ns),
    getElementById: (id) => byId.get(id) || null,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatch(type, event = {}) {
      const list = [...(docListeners.get(type) || [])];
      const evt = { preventDefault() { this.defaultPrevented = true; }, ...event };
      for (const fn of list) fn(evt);
      return evt;
    },
  };

  const win = {
    isSecureContext: true,
    location: { search },
    matchMedia: () => ({ matches: standalone }),
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    dispatch(type, event = {}) {
      const list = [...(windowListeners.get(type) || [])];
      for (const fn of list) fn({ preventDefault() {}, ...event });
    },
  };

  const sandbox = {
    window: win,
    document: doc,
    navigator: {
      userAgent,
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
      webdriver: false,
      standalone: false,
      serviceWorker: { register: async () => ({}) },
    },
    localStorage: makeStorage(localData),
    sessionStorage: makeStorage(sessionData),
    URLSearchParams,
    Date,
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
  };

  vm.runInNewContext(source, sandbox, { filename: 'web/pwa-register.js' });
  if (deferredPrompt) win.dispatch('beforeinstallprompt', deferredPrompt);
  win.dispatch('load');

  return {
    win,
    doc,
    localData,
    sessionData,
    docListeners,
    previousFocus: focusedEl,
    timers,
    openSheet() {
      for (const fn of timers.splice(0)) fn();
      return doc.getElementById('mlos-install');
    },
    findAll(root, pred) {
      const out = [];
      const walk = (n) => {
        if (pred(n)) out.push(n);
        for (const c of n.children || []) walk(c);
      };
      walk(root);
      return out;
    },
  };
}

test('Android install sheet renders APK download, SHA-256 checksum, release notes, and sideload text', () => {
  const h = createHarness();
  const overlay = h.openSheet();
  assert.ok(overlay, 'sheet opens');
  const links = h.findAll(overlay, (n) => n.tagName === 'A');
  const apk = links.find((a) => a.href?.endsWith('/releases/latest/download/medretica.apk'));
  const sha = links.find((a) => a.href?.endsWith('/releases/latest/download/medretica.apk.sha256'));
  const notes = links.find((a) => a.href?.includes('/releases/tag/android-v'));
  assert.ok(apk, 'APK link present');
  assert.match(apk.textContent, /v1\.0\.0/);
  assert.match(apk.textContent, /~950 KB/);
  assert.ok(sha, 'SHA-256 checksum link present');
  assert.ok(notes, 'Release notes link present');
  const metaText = h.findAll(overlay, (n) => n.tagName === 'P').map((p) => p.textContent).join(' ');
  assert.match(metaText, /GitHub Releases/);
  assert.match(metaText, /Play Store release planned/i);
  assert.equal(overlay.style.zIndex, 'var(--z-modal, 70)');
});

test('keydown listener is removed and focus restored when closing via X, Not now, backdrop, or Escape', () => {
  for (const mode of ['close-x', 'not-now', 'backdrop', 'escape']) {
    const h = createHarness();
    const overlay = h.openSheet();
    assert.equal((h.docListeners.get('keydown') || []).length, 1, mode + ': listener attached');
    const prevCalls = h.previousFocus.focusCalls;

    if (mode === 'close-x') {
      const btn = h.findAll(overlay, (n) => n.tagName === 'BUTTON' && n.getAttribute('aria-label') === 'Close')[0];
      btn.dispatch('click');
    } else if (mode === 'not-now') {
      const btn = h.findAll(overlay, (n) => n.tagName === 'BUTTON' && n.textContent === 'Not now')[0];
      btn.dispatch('click');
    } else if (mode === 'backdrop') {
      overlay.dispatch('click', { target: overlay });
    } else {
      h.doc.dispatch('keydown', { key: 'Escape' });
    }

    assert.equal(h.doc.getElementById('mlos-install'), null, mode + ': sheet removed');
    assert.equal((h.docListeners.get('keydown') || []).length, 0, mode + ': keydown listener leaked');
    assert.equal(h.previousFocus.focusCalls, prevCalls + 1, mode + ': focus restored');
    assert.ok(h.localData.get('mlos-install-dismissed-at'), mode + ': cooldown saved');
  }
});

test('focus trap wraps Tab and Shift+Tab inside the install sheet', () => {
  const h = createHarness();
  const overlay = h.openSheet();
  const sheet = overlay.children[0];
  const focusable = sheet.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])');
  assert.ok(focusable.length >= 3);

  focusable[focusable.length - 1].focus();
  const fwd = h.doc.dispatch('keydown', { key: 'Tab', shiftKey: false });
  assert.equal(fwd.defaultPrevented, true);
  assert.equal(h.doc.activeElement, focusable[0]);

  const back = h.doc.dispatch('keydown', { key: 'Tab', shiftKey: true });
  assert.equal(back.defaultPrevented, true);
  assert.equal(h.doc.activeElement, focusable[focusable.length - 1]);
});

test('deferred beforeinstallprompt focuses the primary Install app button directly', () => {
  const promptEvt = { prompt() {}, userChoice: Promise.resolve({ outcome: 'dismissed' }) };
  const h = createHarness({ deferredPrompt: promptEvt });
  const overlay = h.openSheet();
  const installBtn = h.findAll(overlay, (n) => n.tagName === 'BUTTON' && n.textContent === 'Install app')[0];
  assert.ok(installBtn);
  assert.equal(h.doc.activeElement, installBtn);
  installBtn.dispatch('click');
  assert.equal((h.docListeners.get('keydown') || []).length, 0);
});

test('?source=android sets sessionStorage flag and suppresses install sheet even outside standalone mode', () => {
  const first = createHarness({ search: '?source=android', standalone: false });
  assert.equal(first.sessionData.get('mlos-android-twa'), '1');
  assert.equal(first.timers.length, 0, 'does not schedule install sheet');

  const second = createHarness({ search: '', standalone: false, sessionInit: { 'mlos-android-twa': '1' } });
  assert.equal(second.timers.length, 0, 'remains suppressed during same session');
});

test('install sheet constrains height, scrolls internally, pads safe areas, and compacts on short viewports', () => {
  const tall = createHarness();
  tall.win.innerHeight = 844;
  const tallOverlay = tall.openSheet();
  const tallSheet = tallOverlay.children[0];
  assert.equal(tallSheet.style.boxSizing, 'border-box');
  assert.equal(tallSheet.style.maxHeight, 'calc(100dvh - env(safe-area-inset-top, 0px))');
  assert.equal(tallSheet.style.overflowY, 'auto');
  assert.equal(tallSheet.style.overscrollBehavior, 'contain');
  assert.equal(tallSheet.style.paddingLeft, 'max(22px, env(safe-area-inset-left, 0px))');
  assert.equal(tallSheet.style.paddingRight, 'max(22px, env(safe-area-inset-right, 0px))');
  assert.equal(tallOverlay.style.paddingTop, 'env(safe-area-inset-top, 0px)');
  assert.equal(tallSheet.style.paddingTop, '22px');

  const short = createHarness();
  short.win.innerHeight = 390;
  const shortSheet = short.openSheet().children[0];
  assert.equal(shortSheet.style.paddingTop, '14px');
  assert.equal(shortSheet.style.paddingBottom, 'calc(12px + env(safe-area-inset-bottom, 0px))');
});
