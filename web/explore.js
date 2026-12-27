import { ICONS } from './icons.js';

const root = document.getElementById('exp-root');
const osReducedMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
let osReduced = osReducedMQ.matches;
const motionActive = () => !osReduced && root.dataset.reduce === 'false';

function lucide(name, cls = 'exp-icon') {
  const body = ICONS[name] || ICONS.book;
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

// Hydrate shared Lucide icons (ADR-231: zero hand-drawn SVG paths in web/*.js)
document.getElementById('exp-menu-icon').innerHTML = lucide('menu');
document.getElementById('exp-toggle-more-icon').innerHTML = lucide('chevron', 'exp-icon-sm');
document.getElementById('exp-ico-shield').innerHTML = lucide('shield');
document.getElementById('exp-ico-devices').innerHTML = lucide('panel');
document.getElementById('exp-ico-p0').innerHTML = lucide('book');
document.getElementById('exp-ico-p1').innerHTML = lucide('edit');
document.getElementById('exp-ico-p2').innerHTML = lucide('graph');
document.querySelectorAll('.exp-faq-chev').forEach((el) => { el.innerHTML = lucide('chevron'); });

const MODULES_PRIMARY = [
  {
    title: 'Study and practice',
    tag: 'Workflow',
    desc: 'Use the available study and exam workflows with the reviewed content currently available.',
    art: '<div class="exp-mini-box"><div class="exp-mini-row"><span class="exp-tag exp-tag-accent">Reviewed</span><span>Illustrative UI</span></div><div class="exp-skel exp-w-90" aria-hidden="true"></div><div class="exp-skel-sm exp-w-66" aria-hidden="true"></div><div class="exp-note-stack"><div class="exp-opt-btn" aria-pressed="true">Selected option preview</div><div class="exp-opt-btn">Alternative option preview</div></div></div>'
  },
  {
    title: 'Notes and revision',
    tag: 'Personal',
    desc: 'Organise personal learning and revisit concepts, mistakes and due reviews.',
    art: '<div class="exp-mini-2"><div class="exp-mini-box"><span class="exp-mini-title">Concept</span><div class="exp-skel exp-w-full" aria-hidden="true"></div><div class="exp-skel-sm exp-w-80" aria-hidden="true"></div><span>Reference</span></div><div class="exp-mini-box exp-mini-box-good"><span class="exp-mini-title">My note</span><div class="exp-skel-good exp-w-full" aria-hidden="true"></div><div class="exp-skel-good-sm exp-w-66" aria-hidden="true"></div><span class="exp-tag exp-tag-good">Private</span></div></div>'
  },
  {
    title: 'Progress',
    tag: 'Activity',
    desc: 'View recorded practice activity to help choose a next useful study action.',
    art: '<div class="exp-mini-box"><div class="exp-mini-row"><span>Illustrative rhythm</span><span class="exp-tag exp-tag-accent">Next step</span></div><div class="exp-rhythm" aria-hidden="true"><div class="exp-r-cell"></div><div class="exp-r-cell exp-r-3"></div><div class="exp-r-cell exp-r-4"></div><div class="exp-r-cell exp-r-2"></div><div class="exp-r-cell exp-r-3"></div><div class="exp-r-cell"></div><div class="exp-r-cell exp-r-4"></div></div><div class="exp-bar-bg" aria-hidden="true"><div class="exp-bar-fill"></div></div></div>'
  }
];

const MODULES_SECONDARY = [
  {
    title: 'Mistake review',
    tag: 'Revision',
    desc: 'Return to recorded mistakes when you are ready to revisit them alongside notes.',
    art: '<div class="exp-mini-box"><div class="exp-note-row"><span>Flagged to revisit</span><span class="exp-tag exp-tag-warn">Due</span></div><div class="exp-mini-row"><span>Linked concept card</span><span>Open →</span></div></div>'
  },
  {
    title: 'Exam mode',
    tag: 'Practice',
    desc: 'Use available exam workflows based on the reviewed and published question pool.',
    art: '<div class="exp-mini-box"><div class="exp-mini-row"><span>Session layout</span><span>Reviewed pool</span></div><div class="exp-strip-6" aria-hidden="true"><span class="exp-strip-cell">1</span><span class="exp-strip-cell exp-strip-cell-on">2</span><span class="exp-strip-cell">3</span><span class="exp-strip-cell">4</span><span class="exp-strip-cell">5</span><span class="exp-strip-cell">6</span></div><span>Illustrative question strip</span></div>'
  },
  {
    title: 'NMC topic references',
    tag: 'Reference',
    desc: 'Browse open curriculum topic references organised across subjects and phases.',
    art: '<div class="exp-mini-box"><div class="exp-chip-row"><span class="exp-tag exp-tag-mid">Phase</span><span class="exp-tag">Subject</span><span class="exp-tag exp-tag-accent">Topic ref</span></div><div class="exp-skel exp-w-80" aria-hidden="true"></div><div class="exp-skel-sm exp-w-60" aria-hidden="true"></div></div>'
  }
];

const TREE = [
  { path: 'Medretica/', kind: 'atlas', depth: 0, role: 'Workspace root', note: 'One connected learning workspace on the web.' },
  { path: 'Study Now', kind: 'play', depth: 1, role: 'Workflow', note: 'Open Study to see available reviewed questions and continue unfinished sessions.' },
  { path: 'QBank & Exams', kind: 'exam', depth: 1, role: 'Practice', note: 'Practise with the reviewed and published pool; some collections may be empty during beta.' },
  { path: 'Library', kind: 'book', depth: 1, role: 'Reference', note: 'Browse reviewed material and open NMC curriculum topic references.' },
  { path: 'Personal Notes', kind: 'edit', depth: 1, role: 'Private', note: 'Keep private notes linked to concepts — always separate from generated drafts.' },
  { path: 'Due Reviews', kind: 'clock', depth: 1, role: 'Revision', note: 'Return to recorded mistakes and scheduled reviews at your own pace.' },
  { path: 'Progress', kind: 'graph', depth: 1, role: 'Activity', note: 'Recorded practice activity to pick a next useful study action — never a mastery score or predicted rank.' }
];

const FLOW = [
  {
    num: '01',
    title: 'Create an account or sign in to your existing account.',
    caption: 'Step 01 · Free beta account',
    html: '<div class="exp-flow-mock"><div class="exp-span-7 exp-mini-box"><div class="exp-mini-title">Account access</div><div class="exp-fake-input">your-email@example.com</div><div class="exp-fake-btn">Continue · Free beta (INR 0)</div></div><p class="exp-span-5 exp-mod-desc">No payment card or AutoPay mandate required to sign in and keep your saved work connected.</p></div>'
  },
  {
    num: '02',
    title: 'Open Study to see available reviewed questions and learning options.',
    caption: 'Step 02 · Reviewed pool only',
    html: '<div class="exp-flow-mock"><div class="exp-span-7 exp-mini-box"><div class="exp-mini-row"><span class="exp-mini-title">Study workspace</span><span class="exp-tag exp-tag-good">Reviewed</span></div><div class="exp-fake-input">Available study &amp; exam workflows</div><div class="exp-fake-input">Some collections may be empty during beta.</div></div><p class="exp-span-5 exp-mod-desc">Availability reflects only what has been reviewed and published — never an implied paid bank.</p></div>'
  },
  {
    num: '03',
    title: 'Return to your saved work, private notes and due reviews.',
    caption: 'Step 03 · Continuity',
    html: '<div class="exp-flow-trio"><div class="exp-mini-box"><span class="exp-dot" aria-hidden="true"></span><span class="exp-mini-title">Saved work</span><span>Pick up unfinished practice</span></div><div class="exp-mini-box"><span class="exp-dot exp-dot-good" aria-hidden="true"></span><span class="exp-mini-title">Private notes</span><span>Notes linked to concepts</span></div><div class="exp-mini-box"><span class="exp-dot exp-dot-muted" aria-hidden="true"></span><span class="exp-mini-title">Due reviews</span><span>Revisit mistakes at your pace</span></div></div>'
  }
];

const state = { moreExpanded: false, treeIdx: 1, flowIdx: 0 };

function initTabs(tablistSel, tabAttr, panelAttr) {
  const list = document.querySelector(tablistSel);
  if (!list) return;
  const tabs = [...list.querySelectorAll(`[${tabAttr}]`)];
  const panels = tabs.map((t) => document.querySelector(`[${panelAttr}="${t.getAttribute(tabAttr)}"]`));
  const select = (idx, focusTab = false) => {
    tabs.forEach((t, i) => {
      const active = i === idx;
      t.setAttribute('aria-selected', String(active));
      t.setAttribute('tabindex', active ? '0' : '-1');
      const p = panels[i];
      if (!p) return;
      if (active) { p.removeAttribute('hidden'); p.setAttribute('tabindex', '0'); }
      else { p.hidden = 'until-found'; p.removeAttribute('tabindex'); }
    });
    if (focusTab) tabs[idx].focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(i));
    t.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); select((i + 1) % tabs.length, true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); select((i - 1 + tabs.length) % tabs.length, true); }
      else if (e.key === 'Home') { e.preventDefault(); select(0, true); }
      else if (e.key === 'End') { e.preventDefault(); select(tabs.length - 1, true); }
    });
  });
  panels.forEach((p, i) => p?.addEventListener('beforematch', () => select(i)));
}
initTabs('#exp-hero-tabs', 'data-htab', 'data-hpanel');
initTabs('#exp-pillar-tabs', 'data-ptab', 'data-ppanel');

document.querySelectorAll('[data-hopt]').forEach((opt) => {
  opt.addEventListener('click', () => {
    document.querySelectorAll('[data-hopt]').forEach((o) => o.setAttribute('aria-pressed', String(o === opt)));
  });
});

function moduleCardHTML(m) {
  return `<div class="exp-tilt-wrap"><article class="exp-card exp-tilt"><div class="exp-z-pop">${m.art}</div><div class="exp-mod-body exp-z-pop"><div class="exp-mini-row"><h3 class="exp-mod-title">${m.title}</h3><span class="exp-tag exp-tag-mid">${m.tag}</span></div><p class="exp-mod-desc">${m.desc}</p></div></article></div>`;
}
document.getElementById('exp-module-primary').innerHTML = MODULES_PRIMARY.map(moduleCardHTML).join('');
document.getElementById('exp-module-secondary').innerHTML = MODULES_SECONDARY.map(moduleCardHTML).join('');

document.getElementById('exp-toggle-more').addEventListener('click', (e) => {
  state.moreExpanded = !state.moreExpanded;
  const wrap = document.getElementById('exp-more-wrap');
  const anchor = document.getElementById('exp-more-anchor');
  wrap.dataset.expanded = String(state.moreExpanded);
  e.currentTarget.setAttribute('aria-expanded', String(state.moreExpanded));
  document.getElementById('exp-toggle-more-text').textContent = state.moreExpanded ? 'Show fewer study areas' : 'Show all 6 study areas';
  anchor.classList.toggle('is-open', state.moreExpanded);
});

function renderTree() {
  const container = document.getElementById('exp-workspace-tree');
  container.innerHTML = TREE.map((t, i) => {
    const active = i === state.treeIdx;
    const depthCls = t.depth ? ' exp-tree-depth-1' : '';
    return `<button type="button" role="option" aria-selected="${active}" data-tree="${i}" tabindex="${active ? '0' : '-1'}" class="exp-tree-item${depthCls}"><span class="exp-tree-name">${lucide(t.kind, 'exp-icon-sm')}<span>${t.path}</span></span><span class="exp-tree-role">${t.role}</span></button>`;
  }).join('');
  const sel = TREE[state.treeIdx];
  document.getElementById('exp-tree-detail').innerHTML = `<div class="exp-mini-row"><strong>${sel.path}</strong><span class="exp-tag exp-tag-accent">${sel.role}</span></div><p>${sel.note}</p>`;
  container.querySelectorAll('[data-tree]').forEach((b) => {
    b.addEventListener('click', () => { state.treeIdx = Number(b.dataset.tree); renderTree(); });
    b.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); state.treeIdx = (state.treeIdx + 1) % TREE.length; renderTree(); container.querySelector(`[data-tree="${state.treeIdx}"]`).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); state.treeIdx = (state.treeIdx - 1 + TREE.length) % TREE.length; renderTree(); container.querySelector(`[data-tree="${state.treeIdx}"]`).focus(); }
      else if (e.key === 'Home') { e.preventDefault(); state.treeIdx = 0; renderTree(); container.querySelector('[data-tree="0"]').focus(); }
      else if (e.key === 'End') { e.preventDefault(); state.treeIdx = TREE.length - 1; renderTree(); container.querySelector(`[data-tree="${state.treeIdx}"]`).focus(); }
    });
  });
}

function renderFlow() {
  document.getElementById('exp-flow-rail').innerHTML = FLOW.map((f, i) => {
    const active = i === state.flowIdx;
    return `<button type="button" data-flow="${i}" aria-current="${active ? 'step' : 'false'}" class="exp-flow-step"><span class="exp-flow-lead"><span class="exp-flow-num">${f.num}</span><span>${f.title}</span></span>${active ? '<span class="exp-dot" aria-hidden="true"></span>' : ''}</button>`;
  }).join('');
  document.getElementById('exp-flow-panels').innerHTML = FLOW.map((f, i) => {
    const active = i === state.flowIdx;
    return `<div class="exp-card exp-flow-panel${active ? ' is-active' : ''}" data-flow-panel="${i}"><div class="exp-mini-row"><span class="exp-eyebrow">${f.caption}</span><span class="exp-dim">Illustrative UI</span></div>${f.html}</div>`;
  }).join('');
  document.querySelectorAll('[data-flow]').forEach((b) => b.addEventListener('click', () => { state.flowIdx = Number(b.dataset.flow); renderFlow(); }));
  document.querySelectorAll('[data-flow-panel]').forEach((b) => b.addEventListener('click', () => { state.flowIdx = Number(b.dataset.flowPanel); renderFlow(); }));
}

const faqWrap = document.getElementById('exp-faq-accordion');
const faqAllBtn = document.getElementById('exp-faq-all');
const syncFaqAll = () => {
  const items = [...faqWrap.querySelectorAll('details')];
  faqAllBtn.setAttribute('aria-expanded', String(items.every((d) => d.open)));
};
faqAllBtn.addEventListener('click', () => {
  const expand = faqAllBtn.getAttribute('aria-expanded') !== 'true';
  faqWrap.querySelectorAll('details').forEach((d) => { d.open = expand; });
  syncFaqAll();
});
faqWrap.addEventListener('toggle', syncFaqAll, { capture: true });

function updateModeUI() {
  const dark = root.dataset.mode === 'dark';
  document.getElementById('exp-mode-icon').innerHTML = lucide(dark ? 'moon' : 'sun', 'exp-icon-sm');
  document.getElementById('exp-mode-label').textContent = dark ? 'Dark' : 'Light';
  document.getElementById('exp-mode-btn').setAttribute('aria-label', dark ? 'Dark mode, switch to light' : 'Light mode, switch to dark');
}
function syncMotionUI() {
  const active = motionActive();
  document.getElementById('exp-os-reduce-badge').classList.toggle('exp-hidden', !osReduced);
  document.getElementById('exp-motion-dot').classList.toggle('exp-dot-good', active);
  document.getElementById('exp-motion-dot').classList.toggle('exp-dot-muted', !active);
  document.getElementById('exp-motion-label').textContent = active ? 'Pause motion' : 'Play motion';
  document.getElementById('exp-motion-mob-dot').classList.toggle('exp-dot-good', active);
  document.getElementById('exp-motion-mob-dot').classList.toggle('exp-dot-muted', !active);
  document.getElementById('exp-motion-mob-label').textContent = active ? 'Pause motion' : 'Play motion';
}
osReducedMQ.addEventListener('change', (e) => {
  osReduced = e.matches;
  syncMotionUI(); updateHero3D(); updateDeviceFallback(); updateScrollStage();
  if (root.dataset.depth === 'canvas3d') { drawBookFrame(); startBookLoop(); }
});

document.getElementById('exp-mode-btn').addEventListener('click', () => {
  root.dataset.mode = root.dataset.mode === 'dark' ? 'light' : 'dark';
  updateModeUI(); requestAnimationFrame(drawBookFrame);
});
document.querySelectorAll('[data-pal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const pal = btn.dataset.pal;
    root.dataset.palette = pal;
    document.querySelectorAll('[data-pal]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pal === pal)));
    requestAnimationFrame(drawBookFrame);
  });
});
const toggleMotion = () => {
  root.dataset.reduce = root.dataset.reduce === 'false' ? 'true' : 'false';
  syncMotionUI(); updateHero3D(); updateDeviceFallback(); updateScrollStage();
  if (root.dataset.depth === 'canvas3d') { drawBookFrame(); startBookLoop(); }
};
document.getElementById('exp-motion-btn').addEventListener('click', toggleMotion);
document.getElementById('exp-motion-btn-mob').addEventListener('click', toggleMotion);

const closeMobileMenu = () => {
  document.getElementById('exp-mobile-menu').classList.add('exp-hidden');
  document.getElementById('exp-menu-btn').setAttribute('aria-expanded', 'false');
};
document.getElementById('exp-menu-btn').addEventListener('click', (e) => {
  const hidden = document.getElementById('exp-mobile-menu').classList.toggle('exp-hidden');
  e.currentTarget.setAttribute('aria-expanded', String(!hidden));
});
document.querySelectorAll('#exp-mobile-menu a').forEach((a) => a.addEventListener('click', closeMobileMenu));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMobileMenu(); });
document.addEventListener('click', (e) => {
  const m = document.getElementById('exp-mobile-menu');
  const b = document.getElementById('exp-menu-btn');
  if (!m.classList.contains('exp-hidden') && !m.contains(e.target) && !b.contains(e.target)) closeMobileMenu();
});

if (window.matchMedia('(pointer: fine)').matches) {
  document.querySelectorAll('[data-spotlight]').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
      card.classList.add('has-pointer');
    });
    card.addEventListener('pointerleave', () => card.classList.remove('has-pointer'));
  });
}

// ---- 3D MOTION ENGINES ----
const DEPTH_NOTES = {
  glass: 'Option 1 · Glass Depth (Recommended): hover cards for 3D tilt, scroll to flatten the Workspace window & shift the phone.',
  stage: 'Option 2 · Scroll Stage: scroll through the sticky 3D card stack below (or click Stack / Mid / Fan out) to unfold all 3 layers.',
  canvas3d: 'Option 3 · 3D Book (Canvas demo): drag the glowing Open Knowledge book to spin it. Colours sync live with your palette.'
};
const heroPlane = document.getElementById('exp-hero-plane');
const stageTrack = document.getElementById('exp-stage-track');
const stageCards = [...document.querySelectorAll('[data-stage-card]')];
const stagePct = document.getElementById('exp-stage-pct');
const stageBarFill = document.getElementById('exp-stage-bar-fill');
const presetBtns = [...document.querySelectorAll('[data-stage-preset]')];
let stageOverride = null;

function updateHero3D() {
  if (!heroPlane) return;
  if (!motionActive()) {
    heroPlane.style.setProperty('--hero-rx', '0deg');
    heroPlane.style.setProperty('--hero-ry', '0deg');
    heroPlane.style.setProperty('--hero-sc', '1');
    return;
  }
  const p = Math.min(1, Math.max(0, window.scrollY / 360));
  heroPlane.style.setProperty('--hero-rx', `${(15 * (1 - p)).toFixed(2)}deg`);
  heroPlane.style.setProperty('--hero-sc', (0.945 + 0.055 * p).toFixed(3));
}

function applyStageProgress(rawP) {
  const p = Math.min(1, Math.max(0, rawP));
  stagePct.textContent = `${Math.round(p * 100)}%`;
  stageBarFill.style.transform = `scaleX(${p.toFixed(3)})`;
  presetBtns.forEach((btn) => btn.setAttribute('aria-pressed', String(Math.abs(p - Number(btn.dataset.stagePreset)) < 0.24)));

  const wide = window.innerWidth >= 760;
  const spreadX = window.innerWidth >= 1100 ? 335 : 230;
  const targets = [
    { x: wide ? -spreadX : 0, y: wide ? 0 : -144, z: 24, rx: 3, ry: wide ? 12 : 4, rz: -1.5 },
    { x: 0, y: -6, z: 54, rx: 0, ry: 0, rz: 0 },
    { x: wide ? spreadX : 0, y: wide ? 0 : 138, z: 24, rx: 3, ry: wide ? -12 : -4, rz: 1.5 }
  ];
  const stacked = [
    { x: -16, y: 22, z: 40, rx: 26, ry: -12, rz: 4 },
    { x: 0, y: 0, z: 0, rx: 26, ry: -12, rz: 4 },
    { x: 16, y: -22, z: -40, rx: 26, ry: -12, rz: 4 }
  ];
  const e = motionActive() ? (1 - Math.pow(1 - p, 2.2)) : 1;
  const focusIdx = e < 0.35 ? 0 : (e < 0.72 ? 1 : 2);
  stageCards.forEach((card, i) => {
    const a = stacked[i];
    const b = targets[i];
    const x = a.x + (b.x - a.x) * e;
    const y = a.y + (b.y - a.y) * e;
    const z = a.z + (b.z - a.z) * e;
    const rx = a.rx + (b.rx - a.rx) * e;
    const ry = a.ry + (b.ry - a.ry) * e;
    const rz = a.rz + (b.rz - a.rz) * e;
    const sc = wide ? (0.94 + (i === focusIdx ? 0.05 : 0)) : (0.80 + 0.04 * e);
    card.style.transform = `translate(-50%, -50%) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) rotateZ(${rz.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
    card.style.zIndex = String(i === focusIdx ? 3 : 2 - i);
    card.classList.toggle('is-focus', i === focusIdx);
  });
}

function updateScrollStage() {
  if (root.dataset.depth !== 'stage') return;
  if (stageOverride !== null) { applyStageProgress(stageOverride); return; }
  const rect = stageTrack.getBoundingClientRect();
  applyStageProgress((-rect.top + 80) / Math.max(1, rect.height - window.innerHeight * 0.75));
}
presetBtns.forEach((btn) => btn.addEventListener('click', () => {
  stageOverride = Number(btn.dataset.stagePreset);
  applyStageProgress(stageOverride);
  setTimeout(() => window.addEventListener('scroll', () => { stageOverride = null; }, { passive: true, once: true }), 120);
}));
stageCards.forEach((card, idx) => card.addEventListener('click', () => {
  stageOverride = idx === 0 ? 0 : (idx === 1 ? 0.5 : 1);
  applyStageProgress(stageOverride);
  setTimeout(() => window.addEventListener('scroll', () => { stageOverride = null; }, { passive: true, once: true }), 120);
}));

const supportsViewTimeline = CSS.supports('(animation-timeline: view()) and (animation-range: entry)');
const devStage = document.getElementById('exp-device-stage');
const pTablet = devStage.querySelector('.exp-tablet');
const pPhone = devStage.querySelector('.exp-phone');
function updateDeviceFallback() {
  if (supportsViewTimeline) return;
  if (!motionActive()) { pTablet.style.transform = ''; pPhone.style.transform = ''; return; }
  const r = devStage.getBoundingClientRect();
  const p = Math.min(1, Math.max(0, (window.innerHeight - r.top) / (window.innerHeight + r.height)));
  pTablet.style.transform = `translate3d(0, ${(16 - 32 * p).toFixed(1)}px, 0) rotateX(${(8 - 13 * p).toFixed(1)}deg)`;
  pPhone.style.transform = `translate3d(0, ${(36 - 68 * p).toFixed(1)}px, 26px) rotateZ(${(-3 + 6 * p).toFixed(1)}deg)`;
}

function bindTiltCards() {
  if (!window.matchMedia('(pointer: fine)').matches) return;
  document.querySelectorAll('.exp-tilt').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      if (!motionActive()) return;
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      const maxDeg = root.dataset.depth === 'stage' ? 9 : 6;
      card.style.setProperty('--rx', `${((0.5 - py) * maxDeg * 2).toFixed(2)}deg`);
      card.style.setProperty('--ry', `${((px - 0.5) * maxDeg * 2).toFixed(2)}deg`);
      card.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
      card.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
      card.classList.add('is-tilting');
    });
    card.addEventListener('pointerleave', () => {
      card.classList.remove('is-tilting');
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
    });
  });
  heroPlane.addEventListener('pointermove', (e) => {
    if (!motionActive()) return;
    const r = heroPlane.getBoundingClientRect();
    heroPlane.style.setProperty('--hero-ry', `${(((e.clientX - r.left) / r.width - 0.5) * 4).toFixed(2)}deg`);
  });
  heroPlane.addEventListener('pointerleave', () => heroPlane.style.setProperty('--hero-ry', '0deg'));
}

// ---- OPTION 3: 3D OPEN KNOWLEDGE BOOK CANVAS ----
const bookWrap = document.getElementById('exp-book-wrap');
const bookCanvas = document.getElementById('exp-book-canvas');
const bookCtx = bookCanvas.getContext('2d');
const bookState = { rotX: -0.34, rotY: 0.42, vx: 0, vy: 0, dragging: false, lx: 0, ly: 0, t: 0, raf: 0, visible: true };
const ORB_NODES = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  const r = 135 + (i % 3) * 26;
  return { x: Math.cos(a) * r, y: ((i % 4) - 1.5) * 32, z: Math.sin(a) * r * 0.72 };
});

function parseColor(str, fallback) {
  str = (str || '').trim();
  if (str.startsWith('#')) {
    const h = str.slice(1);
    const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
  }
  const m = str.match(/[\d.]+/g);
  return m && m.length >= 3 ? [Number(m[0]), Number(m[1]), Number(m[2])] : fallback;
}
function proj3D(p, rx, ry, cx, cy, f = 540) {
  const cY = Math.cos(ry), sY = Math.sin(ry);
  const x1 = p.x * cY + p.z * sY;
  const z1 = -p.x * sY + p.z * cY;
  const cX = Math.cos(rx), sX = Math.sin(rx);
  const y2 = p.y * cX - z1 * sX;
  const z2 = p.y * sX + z1 * cX;
  const s = f / (f + z2 + 240);
  return { x: cx + x1 * s, y: cy + y2 * s, z: z2, s };
}
function buildBookFaces(bob) {
  const h = 84, w = 104, faces = [];
  const mk = (side, ang, zOff, shade, isAccent = false) => ({
    pts: [
      { x: side * 2, y: -h + bob, z: zOff },
      { x: side * w * Math.cos(ang), y: -h * 0.96 + bob, z: w * Math.sin(ang) + zOff },
      { x: side * w * Math.cos(ang), y: h * 0.96 + bob, z: w * Math.sin(ang) + zOff },
      { x: side * 2, y: h + bob, z: zOff }
    ],
    shade, isAccent
  });
  faces.push(mk(-1, 0.08, -14, 0.32), mk(1, 0.08, -14, 0.30));
  [0.22, 0.34, 0.46].forEach((a, i) => {
    faces.push(mk(-1, a, -4 + i * 5, 0.56 + i * 0.14));
    faces.push(mk(1, a, -4 + i * 5, 0.54 + i * 0.13));
  });
  faces.push({
    pts: [
      { x: w * 0.52, y: -14 + bob, z: 46 },
      { x: w * 0.90, y: -26 + bob, z: 48 },
      { x: w * 0.90, y: h * 0.92 + bob, z: 48 },
      { x: w * 0.52, y: h * 0.98 + bob, z: 46 }
    ],
    shade: 0.95, isAccent: true
  });
  return faces;
}
function drawBookFrame() {
  if (root.dataset.depth !== 'canvas3d') return;
  const rect = bookCanvas.getBoundingClientRect();
  if (rect.width < 10) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (bookCanvas.width !== Math.round(rect.width * dpr) || bookCanvas.height !== Math.round(rect.height * dpr)) {
    bookCanvas.width = Math.round(rect.width * dpr);
    bookCanvas.height = Math.round(rect.height * dpr);
  }
  bookCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cw = rect.width, ch = rect.height;
  bookCtx.clearRect(0, 0, cw, ch);
  const cs = getComputedStyle(root);
  const ink = parseColor(cs.getPropertyValue('--l-ink'), [240, 245, 250]);
  const acc = parseColor(cs.getPropertyValue('--l-accent'), [124, 198, 217]);
  const crd = parseColor(cs.getPropertyValue('--l-card'), [12, 14, 16]);
  const isDark = root.dataset.mode === 'dark';

  const glow = bookCtx.createRadialGradient(cw / 2, ch / 2, 12, cw / 2, ch / 2, Math.min(cw, ch) * 0.56);
  glow.addColorStop(0, `rgba(${acc[0]},${acc[1]},${acc[2]},${isDark ? 0.24 : 0.16})`);
  glow.addColorStop(1, 'transparent');
  bookCtx.fillStyle = glow;
  bookCtx.fillRect(0, 0, cw, ch);

  const bob = motionActive() ? Math.sin(bookState.t * 1.3) * 6 : 0;
  const cx = cw / 2, cy = ch / 2 + 4, fit = Math.min(1.08, Math.max(0.68, cw / 480));
  const orbPts = ORB_NODES.map((n) => {
    const ang = bookState.t * 0.18;
    return proj3D({ x: (n.x * Math.cos(ang) - n.z * Math.sin(ang)) * fit, y: (n.y + bob * 0.5) * fit, z: (n.x * Math.sin(ang) + n.z * Math.cos(ang)) * fit }, bookState.rotX * 0.6, bookState.rotY, cx, cy, 560);
  });

  bookCtx.lineWidth = 1;
  for (let i = 0; i < orbPts.length; i++) {
    const a = orbPts[i], b = orbPts[(i + 1) % orbPts.length];
    if (a.z > 0 && b.z > 0) {
      bookCtx.strokeStyle = `rgba(${acc[0]},${acc[1]},${acc[2]},${isDark ? 0.22 : 0.20})`;
      bookCtx.beginPath(); bookCtx.moveTo(a.x, a.y); bookCtx.lineTo(b.x, b.y); bookCtx.stroke();
    }
  }
  buildBookFaces(bob).map((f) => {
    const pts = f.pts.map((pt) => proj3D({ x: pt.x * fit, y: pt.y * fit, z: pt.z * fit }, bookState.rotX, bookState.rotY, cx, cy, 540));
    return { ...f, pts, avgZ: pts.reduce((s, p) => s + p.z, 0) / pts.length };
  }).sort((a, b) => b.avgZ - a.avgZ).forEach((f) => {
    bookCtx.beginPath();
    f.pts.forEach((p, idx) => (idx === 0 ? bookCtx.moveTo(p.x, p.y) : bookCtx.lineTo(p.x, p.y)));
    bookCtx.closePath();
    if (f.isAccent) {
      bookCtx.fillStyle = `rgba(${acc[0]},${acc[1]},${acc[2]},0.88)`;
      bookCtx.strokeStyle = `rgba(${ink[0]},${ink[1]},${ink[2]},0.35)`;
    } else {
      const k = isDark ? f.shade * 0.34 : 0.08 + (1 - f.shade) * 0.14;
      bookCtx.fillStyle = `rgba(${Math.round(crd[0] + (ink[0] - crd[0]) * k)},${Math.round(crd[1] + (ink[1] - crd[1]) * k)},${Math.round(crd[2] + (ink[2] - crd[2]) * k)},0.94)`;
      bookCtx.strokeStyle = `rgba(${acc[0]},${acc[1]},${acc[2]},${isDark ? 0.40 : 0.34})`;
    }
    bookCtx.fill(); bookCtx.lineWidth = 1.1; bookCtx.stroke();
  });
  for (let i = 0; i < orbPts.length; i++) {
    const a = orbPts[i], b = orbPts[(i + 1) % orbPts.length];
    if (a.z <= 0 || b.z <= 0) {
      bookCtx.strokeStyle = `rgba(${acc[0]},${acc[1]},${acc[2]},${isDark ? 0.30 : 0.25})`;
      bookCtx.beginPath(); bookCtx.moveTo(a.x, a.y); bookCtx.lineTo(b.x, b.y); bookCtx.stroke();
    }
    bookCtx.fillStyle = `rgba(${acc[0]},${acc[1]},${acc[2]},${a.z <= 0 ? 0.85 : 0.45})`;
    bookCtx.beginPath(); bookCtx.arc(a.x, a.y, Math.max(1.8, (a.z <= 0 ? 3.5 : 2.1) * a.s), 0, Math.PI * 2); bookCtx.fill();
  }
}
function stopBookLoop() { if (bookState.raf) { cancelAnimationFrame(bookState.raf); bookState.raf = 0; } }
function tickBook() {
  bookState.raf = 0;
  if (root.dataset.depth !== 'canvas3d' || document.hidden || !bookState.visible) return;
  if (!bookState.dragging) {
    if (motionActive()) { bookState.rotY += 0.0065 + bookState.vx; bookState.t += 0.016; }
    bookState.rotX = Math.max(-1.05, Math.min(0.65, bookState.rotX + bookState.vy));
    bookState.vx *= 0.92; bookState.vy *= 0.92;
  }
  drawBookFrame();
  if (motionActive() || Math.abs(bookState.vx) > 0.0005 || Math.abs(bookState.vy) > 0.0005 || bookState.dragging) {
    bookState.raf = requestAnimationFrame(tickBook);
  }
}
function startBookLoop() {
  stopBookLoop();
  if (root.dataset.depth === 'canvas3d' && !document.hidden && bookState.visible) bookState.raf = requestAnimationFrame(tickBook);
}
if ('contentVisibility' in document.documentElement.style) {
  bookWrap.addEventListener('contentvisibilityautostatechange', (e) => {
    bookState.visible = !e.skipped;
    if (e.skipped) stopBookLoop(); else startBookLoop();
  });
} else if ('IntersectionObserver' in window) {
  new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      bookState.visible = entry.isIntersecting;
      if (entry.isIntersecting) startBookLoop(); else stopBookLoop();
    });
  }, { rootMargin: '200px' }).observe(bookWrap);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopBookLoop(); else startBookLoop(); });

bookCanvas.addEventListener('pointerdown', (e) => {
  bookState.dragging = true; bookState.lx = e.clientX; bookState.ly = e.clientY;
  bookCanvas.setPointerCapture(e.pointerId); startBookLoop();
});
bookCanvas.addEventListener('pointermove', (e) => {
  if (!bookState.dragging) return;
  const dx = e.clientX - bookState.lx, dy = e.clientY - bookState.ly;
  bookState.lx = e.clientX; bookState.ly = e.clientY;
  bookState.rotY += dx * 0.009; bookState.rotX = Math.max(-1.05, Math.min(0.65, bookState.rotX + dy * 0.007));
  bookState.vx = dx * 0.0012; bookState.vy = dy * 0.0012;
  drawBookFrame();
});
const endDrag = () => { bookState.dragging = false; startBookLoop(); };
bookCanvas.addEventListener('pointerup', endDrag);
bookCanvas.addEventListener('pointercancel', endDrag);
document.getElementById('exp-book-reset').addEventListener('click', () => {
  bookState.rotX = -0.34; bookState.rotY = 0.42; bookState.vx = 0; bookState.vy = 0; drawBookFrame();
});

function setDepthMode(mode) {
  root.dataset.depth = mode;
  stageOverride = null;
  document.querySelectorAll('[data-depth-btn]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.depthBtn === mode)));
  document.getElementById('exp-depth-note').textContent = DEPTH_NOTES[mode] || DEPTH_NOTES.glass;
  updateHero3D();
  if (mode === 'stage') {
    stopBookLoop();
    requestAnimationFrame(() => { updateScrollStage(); document.getElementById('scroll-stage-section').scrollIntoView({ behavior: motionActive() ? 'smooth' : 'auto', block: 'start' }); });
  } else if (mode === 'canvas3d') {
    bookState.visible = true;
    requestAnimationFrame(() => { drawBookFrame(); startBookLoop(); bookWrap.scrollIntoView({ behavior: motionActive() ? 'smooth' : 'auto', block: 'center' }); });
  } else {
    stopBookLoop();
    window.scrollTo({ top: 0, behavior: motionActive() ? 'smooth' : 'auto' });
  }
}
document.querySelectorAll('[data-depth-btn]').forEach((b) => b.addEventListener('click', () => setDepthMode(b.dataset.depthBtn)));

const bar = document.getElementById('exp-scroll-bar');
let scrollTick = false;
const onScroll = () => {
  if (scrollTick) return;
  scrollTick = true;
  requestAnimationFrame(() => {
    scrollTick = false;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    bar.style.transform = `scaleX(${Math.min(1, Math.max(0, window.scrollY / max))})`;
    updateHero3D(); updateDeviceFallback(); updateScrollStage();
  });
};
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', () => { updateScrollStage(); drawBookFrame(); }, { passive: true });

if ('IntersectionObserver' in window) {
  const navLinks = [...document.querySelectorAll('[data-nav]')];
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      navLinks.forEach((a) => a.setAttribute('aria-current', a.dataset.nav === entry.target.id ? 'location' : 'false'));
    });
  }, { rootMargin: '-30% 0px -55% 0px' });
  ['explore', 'capabilities', 'how-it-works', 'pricing', 'faq'].forEach((id) => spy.observe(document.getElementById(id)));

  const rev = new IntersectionObserver((entries, obs) => {
    entries.forEach((entry) => { if (entry.isIntersecting) { entry.target.classList.add('in-view'); obs.unobserve(entry.target); } });
  }, { threshold: 0.06 });
  document.querySelectorAll('.exp-reveal').forEach((el) => rev.observe(el));
} else {
  document.querySelectorAll('.exp-reveal').forEach((el) => el.classList.add('in-view'));
}

updateModeUI();
syncMotionUI();
renderTree();
renderFlow();
syncFaqAll();
bindTiltCards();
updateHero3D();
updateDeviceFallback();
applyStageProgress(0);
onScroll();
