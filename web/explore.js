// Explore Medretica — particle morph (orb -> DNA helix -> wave), atlas, tree,
// workflow stepper, scroll rail. No external libraries; CSP-safe (no inline
// styles are created — transforms/opacity only via CSSOM properties).
const root = document.getElementById('exp-root');
const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let motionPaused = reduceQuery.matches;
const reduceBadge = document.getElementById('exp-reduce-badge');
if (reduceBadge && reduceQuery.matches) reduceBadge.hidden = false;

const motionBtn = document.getElementById('exp-motion-btn');
function syncMotionBtn() {
  if (!motionBtn) return;
  motionBtn.textContent = motionPaused ? 'Resume motion' : 'Pause motion';
  motionBtn.setAttribute('aria-pressed', String(motionPaused));
  root.classList.toggle('exp-paused', motionPaused);
}
if (motionBtn) {
  motionBtn.addEventListener('click', () => {
    motionPaused = !motionPaused;
    syncMotionBtn();
    if (!motionPaused) startParticles();
    else drawParticles(performance.now(), true);
  });
}
syncMotionBtn();

/* ---------- Header + scroll rail + chapters ---------- */
const header = document.getElementById('exp-header');
const railLinks = [...document.querySelectorAll('[data-rail]')];
const chapters = [...document.querySelectorAll('[data-chapter]')];
let scrollProgress = 0;

function onScroll() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  scrollProgress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
  if (header) header.classList.toggle('exp-scrolled', window.scrollY > 24);
  const mid = window.innerHeight * 0.45;
  let current = chapters[0];
  for (const section of chapters) {
    if (section.getBoundingClientRect().top <= mid) current = section;
  }
  const railMap = { Start:'Start', Study:'Study', Notes:'Notes', Progress:'Progress', Subjects:'Atlas', Modules:'Modules', 'Free beta':'Free beta' };
  const activeRail = current ? railMap[current.dataset.chapter] : 'Start';
  for (const link of railLinks) link.classList.toggle('exp-rail-active', link.dataset.rail === activeRail);
  const stage = document.getElementById('exp-workflow-stage');
  if (stage) {
    const rect = stage.getBoundingClientRect();
    stage.classList.toggle('exp-flat', rect.top < window.innerHeight * 0.72);
  }
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
onScroll();

/* ---------- Reveal on scroll ---------- */
const revealTargets = document.querySelectorAll('.exp-section, .exp-finale, .exp-card, .exp-step');
revealTargets.forEach((el) => el.classList.add('exp-reveal'));
if ('IntersectionObserver' in window && !reduceQuery.matches) {
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('exp-in');
        io.unobserve(entry.target);
      }
    }
  }, { threshold: 0.12 });
  revealTargets.forEach((el) => io.observe(el));
} else {
  revealTargets.forEach((el) => el.classList.add('exp-in'));
}

/* ---------- Magnetic CTAs + card tilt (fine pointers only) ---------- */
const finePointer = window.matchMedia('(pointer: fine)').matches;
if (finePointer && !reduceQuery.matches) {
  document.querySelectorAll('.exp-magnetic').forEach((el) => {
    el.addEventListener('pointermove', (event) => {
      if (motionPaused) return;
      const rect = el.getBoundingClientRect();
      const dx = (event.clientX - rect.left - rect.width / 2) / rect.width;
      const dy = (event.clientY - rect.top - rect.height / 2) / rect.height;
      el.style.transform = `translate(${dx * 8}px, ${dy * 6}px) scale(1.03)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });
  document.querySelectorAll('.exp-tilt-card').forEach((el) => {
    el.addEventListener('pointermove', (event) => {
      if (motionPaused) return;
      const rect = el.getBoundingClientRect();
      const dx = (event.clientX - rect.left) / rect.width - 0.5;
      const dy = (event.clientY - rect.top) / rect.height - 0.5;
      el.style.transform = `perspective(900px) rotateY(${dx * 5}deg) rotateX(${-dy * 5}deg) translateY(-3px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });
}

/* ---------- Particle field: orb -> DNA helix -> wave ---------- */
const canvas = document.getElementById('exp-particles');
const ctx = canvas ? canvas.getContext('2d') : null;
const COLORS = ['#2ee6a8', '#2dd4bf', '#7df0c8', '#ffb454'];
let particles = [];
let pointer = { x: -9999, y: -9999 };
let rafId = 0;
let running = false;

function particleCount() {
  const area = window.innerWidth * window.innerHeight;
  return Math.max(520, Math.min(window.innerWidth < 640 ? 760 : 1750, Math.round(area / 780)));
}

function buildParticles() {
  const count = particleCount();
  particles = Array.from({ length: count }, (_, i) => ({
    seed: i / count,
    angle: (i / count) * Math.PI * 2 * 7.3,
    radius: 0.42 + ((i * 37) % 100) / 100 * 0.62,
    depth: 0.35 + ((i * 53) % 100) / 100 * 0.65,
    color: COLORS[i % 11 === 0 ? 3 : i % 3],
    x: 0, y: 0
  }));
}

function resizeCanvas() {
  if (!canvas) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  buildParticles();
}

function smootherstep(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function shapePoint(p, shape, time, w, h) {
  const cx = w / 2;
  if (shape === 0) { // knowledge orb / ring
    const r = Math.min(w * 0.62, h * 0.52) * p.radius;
    const a = p.angle + time * 0.00012 * p.depth;
    return [cx + Math.cos(a) * r * 1.18, h * 0.52 + Math.sin(a) * r * 0.86 + Math.sin(time * 0.001 + p.seed * 9) * 6];
  }
  if (shape === 1) { // DNA helix
    const t = p.seed * Math.PI * 6 + time * 0.0006;
    const strand = p.seed * 2 % 1 < 0.5 ? 0 : Math.PI;
    const y = h * 0.12 + p.seed * h * 0.76;
    return [cx + Math.sin(t + strand) * Math.min(w * 0.2, 190) * p.depth, y];
  }
  // wave / horizon
  const x = p.seed * w * 1.1 - w * 0.05;
  const y = h * 0.78 + Math.sin(p.seed * 14 + time * 0.0009) * 34 * p.depth
    + Math.cos(p.seed * 5 - time * 0.0005) * 18 + (p.radius - 0.6) * 90;
  return [x, y];
}

function drawParticles(now, singleFrame = false) {
  if (!ctx || !canvas) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  ctx.clearRect(0, 0, w, h);
  const phase = scrollProgress * 2; // 0 orb, 1 DNA, 2 wave
  const from = Math.min(1, Math.floor(phase));
  const to = Math.min(2, from + 1);
  const mix = smootherstep(phase - from);
  const time = motionPaused ? 4000 : now;
  // Dense static-friendly backdrop: orbiting rings + starfield (drawn every
  // frame, including the single paused/reduced-motion frame).
  if (phase < 0.85) {
    const ringAlpha = 0.34 * (1 - phase / 0.85);
    for (const [scale, tilt, hue] of [[0.62,0.86,'140,240,200'],[0.8,0.78,'125,240,200'],[1.0,0.9,'217,249,157'],[1.18,0.7,'255,180,84']]) {
      ctx.strokeStyle = `rgba(${hue}, ${ringAlpha})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(w/2, h*0.52, Math.min(w*0.62,h*0.52)*scale*1.18, Math.min(w*0.62,h*0.52)*scale*tilt, -0.12, 0, Math.PI*2);
      ctx.stroke();
    }
    for (let i = 0; i < 220; i++) {
      const sx = ((i * 173) % 1000) / 1000 * w;
      const sy = ((i * 311) % 1000) / 1000 * h;
      ctx.globalAlpha = 0.25 + ((i * 29) % 70) / 100;
      ctx.fillStyle = i % 9 === 0 ? '#ffb454' : '#bff5dc';
      ctx.beginPath(); ctx.arc(sx, sy, i % 13 === 0 ? 2.2 : 1.2, 0, Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const points = particles.map((p) => {
    const [x1, y1] = shapePoint(p, from, time, w, h);
    const [x2, y2] = shapePoint(p, to, time, w, h);
    let x = x1 + (x2 - x1) * mix;
    let y = y1 + (y2 - y1) * mix;
    const dx = x - pointer.x;
    const dy = y - pointer.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0 && dist < 130 && !motionPaused) {
      const push = (1 - dist / 130) * 34;
      x += (dx / dist) * push;
      y += (dy / dist) * push;
    }
    p.x = x; p.y = y;
    return p;
  });

  // Knowledge-graph lines in orb state.
  if (phase < 0.6) {
    ctx.strokeStyle = `rgba(125, 240, 200, ${0.3 * (1 - phase / 0.6)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 3) {
      for (let j = i + 3; j < Math.min(points.length, i + 24); j += 3) {
        const dx = points[i].x - points[j].x;
        const dy = points[i].y - points[j].y;
        if (dx * dx + dy * dy < 9000) {
          ctx.moveTo(points[i].x, points[i].y);
          ctx.lineTo(points[j].x, points[j].y);
        }
      }
    }
    ctx.stroke();
  }
  // Orbital arcs in wave state.
  if (phase > 1.4) {
    ctx.strokeStyle = `rgba(255, 180, 84, ${0.22 * (phase - 1.4) / 0.6})`;
    ctx.lineWidth = 1;
    for (const scale of [0.42, 0.55, 0.68]) {
      ctx.beginPath();
      ctx.ellipse(w / 2, h * 0.86, w * scale, h * 0.16 * scale * 2, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
  }

  for (const p of points) {
    const size = 1.1 + p.depth * 3.1;
    ctx.globalAlpha = 0.55 + p.depth * 0.45;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
    ctx.fill();
    if (p.depth > 0.62) { // glow layer
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, size * 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  if (!singleFrame && running && !motionPaused && !document.hidden) {
    rafId = requestAnimationFrame((t) => drawParticles(t));
  } else {
    running = false;
  }
}

function startParticles() {
  if (!ctx || running || motionPaused) {
    if (ctx && motionPaused) drawParticles(performance.now(), true);
    return;
  }
  running = true;
  rafId = requestAnimationFrame((t) => drawParticles(t));
}

if (canvas && ctx) {
  resizeCanvas();
  window.addEventListener('resize', () => { resizeCanvas(); drawParticles(performance.now(), true); });
  window.addEventListener('pointermove', (event) => { pointer = { x: event.clientX, y: event.clientY }; }, { passive: true });
  window.addEventListener('pointerleave', () => { pointer = { x: -9999, y: -9999 }; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId);
      running = false;
    } else {
      startParticles();
    }
  });
  if (motionPaused) drawParticles(performance.now(), true);
  else startParticles();
}

/* ---------- Atlas + workspace sections (synced) ---------- */
const NODES = [
  { id: 'study', label: 'Study', detail: 'Study: learn from reviewed content, with every topic linked to your questions and notes.' },
  { id: 'practice', label: 'Practice', detail: 'Practice: exam practice with reviewed questions. Some collections may be empty during beta — shown honestly.' },
  { id: 'notes', label: 'Notes', detail: 'Notes: your private notes stay yours, tied to the topic you are learning.' },
  { id: 'revision', label: 'Revision', detail: 'Revision: come back to the reviews that are due and the mistakes you recorded, topic by topic.' },
  { id: 'progress', label: 'Progress', detail: 'Progress: recorded practice activity to guide your next step — not a validated mastery score or predicted rank.' }
];
let selectedNode = 'study';
let atlasAngle = -0.5;
let atlasPulse = 0;

const treeEl = document.getElementById('exp-tree');
const treeDetail = document.getElementById('exp-tree-detail');
const nodeButtons = [...document.querySelectorAll('[data-node]')];

function selectNode(id, focusTree = false) {
  selectedNode = id;
  atlasPulse = performance.now();
  const node = NODES.find((n) => n.id === id);
  if (treeDetail && node) treeDetail.textContent = node.detail;
  nodeButtons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.node === id)));
  if (treeEl) {
    [...treeEl.children].forEach((item) => {
      const active = item.dataset.node === id;
      item.setAttribute('aria-pressed', String(active));
      item.tabIndex = active ? 0 : -1;
      if (active && focusTree) item.focus();
    });
  }
  drawAtlas();
}

if (treeEl) {
  for (const node of NODES) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'exp-tree-item';
    item.dataset.node = node.id;
    item.setAttribute('aria-pressed', String(node.id === selectedNode));
    item.tabIndex = node.id === selectedNode ? 0 : -1;
    const name = document.createElement('span');
    name.textContent = node.label;
    const arrow = document.createElement('span');
    arrow.textContent = '→';
    arrow.setAttribute('aria-hidden', 'true');
    item.append(name, arrow);
    item.addEventListener('click', () => selectNode(node.id));
    treeEl.append(item);
  }
  treeEl.addEventListener('keydown', (event) => {
    const index = NODES.findIndex((n) => n.id === selectedNode);
    let next = null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = NODES[(index + 1) % NODES.length];
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = NODES[(index - 1 + NODES.length) % NODES.length];
    else if (event.key === 'Home') next = NODES[0];
    else if (event.key === 'End') next = NODES[NODES.length - 1];
    if (next) {
      event.preventDefault();
      selectNode(next.id, true);
    }
  });
}
nodeButtons.forEach((btn) => btn.addEventListener('click', () => selectNode(btn.dataset.node)));

const atlasCanvas = document.getElementById('exp-atlas-canvas');
const atlasCtx = atlasCanvas ? atlasCanvas.getContext('2d') : null;

function drawAtlas() {
  if (!atlasCanvas || !atlasCtx) return;
  const rect = atlasCanvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(280, rect.width);
  const h = 360;
  if (atlasCanvas.width !== Math.round(w * dpr)) {
    atlasCanvas.width = Math.round(w * dpr);
    atlasCanvas.height = Math.round(h * dpr);
  }
  atlasCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  atlasCtx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2;
  const bookW = Math.min(w * 0.52, 300);
  const bookH = 150;
  const tilt = Math.cos(atlasAngle) * 0.35;

  // Orbit ring
  atlasCtx.strokeStyle = 'rgba(46, 230, 168, 0.35)';
  atlasCtx.lineWidth = 1;
  atlasCtx.beginPath();
  atlasCtx.ellipse(cx, cy, bookW * 0.95, bookH * 0.95, 0, 0, Math.PI * 2);
  atlasCtx.stroke();

  // Open book (two pages)
  for (const side of [-1, 1]) {
    atlasCtx.fillStyle = side < 0 ? 'rgba(238, 247, 241, 0.92)' : 'rgba(214, 240, 226, 0.92)';
    atlasCtx.beginPath();
    atlasCtx.moveTo(cx, cy - bookH / 2 + 14);
    atlasCtx.quadraticCurveTo(cx + side * bookW * 0.28, cy - bookH / 2 - 8 + tilt * 20, cx + side * bookW / 2, cy - bookH / 2 + 22);
    atlasCtx.lineTo(cx + side * bookW / 2, cy + bookH / 2 - 6);
    atlasCtx.quadraticCurveTo(cx + side * bookW * 0.28, cy + bookH / 2 - 26 + tilt * 20, cx, cy + bookH / 2 - 14);
    atlasCtx.closePath();
    atlasCtx.fill();
    atlasCtx.strokeStyle = 'rgba(7, 60, 42, 0.35)';
    for (let line = 0; line < 4; line += 1) {
      const y = cy - bookH / 2 + 44 + line * 24;
      atlasCtx.beginPath();
      atlasCtx.moveTo(cx + side * 18, y);
      atlasCtx.lineTo(cx + side * (bookW / 2 - 20), y + tilt * 8);
      atlasCtx.stroke();
    }
  }
  atlasCtx.fillStyle = '#0b3d2c';
  atlasCtx.font = '800 15px system-ui, sans-serif';
  atlasCtx.textAlign = 'center';
  atlasCtx.fillText('One topic', cx, cy + bookH / 2 + 34);

  // Orbiting nodes
  NODES.forEach((node, i) => {
    const a = atlasAngle + (i / NODES.length) * Math.PI * 2;
    const x = cx + Math.cos(a) * bookW * 0.95;
    const y = cy + Math.sin(a) * bookH * 0.95;
    const active = node.id === selectedNode;
    atlasCtx.strokeStyle = active ? 'rgba(255, 180, 84, 0.8)' : 'rgba(46, 230, 168, 0.4)';
    atlasCtx.beginPath();
    atlasCtx.moveTo(cx, cy);
    atlasCtx.lineTo(x, y);
    atlasCtx.stroke();
    const pulseAge = performance.now() - atlasPulse;
    if (active && pulseAge < 700 && !motionPaused) {
      atlasCtx.strokeStyle = `rgba(255, 180, 84, ${0.7 * (1 - pulseAge / 700)})`;
      atlasCtx.beginPath();
      atlasCtx.arc(x, y, 16 + pulseAge / 28, 0, Math.PI * 2);
      atlasCtx.stroke();
      requestAnimationFrame(drawAtlas);
    }
    atlasCtx.fillStyle = active ? '#ffb454' : '#2ee6a8';
    atlasCtx.beginPath();
    atlasCtx.arc(x, y, active ? 13 : 9, 0, Math.PI * 2);
    atlasCtx.fill();
    atlasCtx.fillStyle = '#eef7f1';
    atlasCtx.font = '700 13px system-ui, sans-serif';
    atlasCtx.fillText(node.label, x, y - 20);
  });
}

if (atlasCanvas) {
  let dragging = false;
  let lastX = 0;
  atlasCanvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    lastX = event.clientX;
    atlasCanvas.setPointerCapture(event.pointerId);
  });
  atlasCanvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    atlasAngle += (event.clientX - lastX) * 0.008;
    lastX = event.clientX;
    drawAtlas();
  });
  atlasCanvas.addEventListener('pointerup', () => { dragging = false; });
  atlasCanvas.addEventListener('pointercancel', () => { dragging = false; });
  atlasCanvas.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') { atlasAngle -= 0.18; event.preventDefault(); drawAtlas(); }
    if (event.key === 'ArrowRight') { atlasAngle += 0.18; event.preventDefault(); drawAtlas(); }
  });
  window.addEventListener('resize', drawAtlas);
}
const atlasReset = document.getElementById('exp-atlas-reset');
if (atlasReset) atlasReset.addEventListener('click', () => { atlasAngle = -0.5; drawAtlas(); });
selectNode('study');

/* ---------- Workflow stepper ---------- */
const flowPanels = [...document.querySelectorAll('[data-flow-panel]')];
const flowDots = [...document.querySelectorAll('[data-flow-dot]')];
const flowCount = document.getElementById('exp-flow-count');
let flowIndex = 0;
function setFlow(index) {
  flowIndex = (index + flowPanels.length) % flowPanels.length;
  flowPanels.forEach((panel, i) => { panel.hidden = i !== flowIndex; });
  flowDots.forEach((dot, i) => dot.setAttribute('aria-pressed', String(i === flowIndex)));
  if (flowCount) flowCount.textContent = `${flowIndex + 1} / ${flowPanels.length}`;
}
const flowPrev = document.getElementById('exp-flow-prev');
const flowNext = document.getElementById('exp-flow-next');
if (flowPrev) flowPrev.addEventListener('click', () => setFlow(flowIndex - 1));
if (flowNext) flowNext.addEventListener('click', () => setFlow(flowIndex + 1));
flowDots.forEach((dot) => dot.addEventListener('click', () => setFlow(Number(dot.dataset.flowDot))));
setFlow(0);

/* ---------- Subject atlas: 19 MBBS subjects, one connected path ---------- */
const SUBJECT_FOCUS = {
  Anatomy: 'Structures and relations, learned as concepts you can revisit — not as isolated facts.',
  Physiology: 'How the body works, mechanism by mechanism, tied to the questions that test it.',
  Biochemistry: 'Pathways and molecules connected to the clinical picture they explain.',
  Pathology: 'Disease mechanisms and morphology, linked from concept to question to note.',
  Pharmacology: 'Drugs by mechanism and use, revised before the details fade.',
  Microbiology: 'Organisms, immunity and infection — organised by concept, not by list.',
  'Forensic Medicine': 'Medico-legal concepts kept precise, with your own notes beside them.',
  'Community Medicine': 'Population health and prevention, from concept to applied question.',
  Medicine: 'Clinical reasoning built concept by concept across systems.',
  Surgery: 'Surgical conditions and decisions, practised with explanations that teach.',
  'Obstetrics and Gynaecology': 'Pregnancy, delivery and gynaecology as one connected subject.',
  Paediatrics: 'Child health from growth and development to acute care concepts.',
  Orthopaedics: 'Bones, joints and trauma — concepts first, then questions.',
  Ophthalmology: 'Eye conditions organised by concept, ready for due review.',
  ENT: 'Ear, nose and throat concepts linked to practice and revision.',
  Anaesthesia: 'Airway, agents and perioperative care, step by step.',
  Dermatology: 'Skin lesions and patterns, learned as recognisable concepts.',
  Psychiatry: 'Disorders, criteria and management kept structured and revisable.',
  Radiology: 'Imaging signs tied back to the concept behind the picture.'
};
const PHASE_LABEL = { 'pre-clinical': 'Pre-clinical', 'para-clinical': 'Para-clinical', clinical: 'Clinical' };
const subjectButtons = [...document.querySelectorAll('[data-subject]')];
const subjectGrid = document.getElementById('exp-subject-grid');
const subjectSearch = document.getElementById('exp-subject-search');
const subjectEmpty = document.getElementById('exp-subject-empty');
const exploredEl = document.getElementById('exp-explored');
const exploredSubjects = new Set();
let selectedSubject = 'Anatomy';
let phaseFilter = 'all';
let examLens = 'neet-pg';

function visibleSubjects() {
  return subjectButtons.filter((btn) => !btn.hidden);
}
function lensText(subject) {
  return examLens === 'neet-pg'
    ? `NEET-PG lens: approach ${subject} through single-best-answer practice, then read the explanation back into the concept.`
    : `INI-CET lens: approach ${subject} through concept-linked practice, then capture what you missed in your own note for due review.`;
}
function selectSubject(name, focusButton = false) {
  const btn = subjectButtons.find((b) => b.dataset.subject === name);
  if (!btn) return;
  selectedSubject = name;
  exploredSubjects.add(name);
  subjectButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.subject === name)));
  const index = subjectButtons.indexOf(btn);
  const phaseEl = document.getElementById('exp-subject-phase');
  const nameEl = document.getElementById('exp-subject-name');
  const focusEl = document.getElementById('exp-subject-focus');
  const lensEl = document.getElementById('exp-lens-text');
  if (phaseEl) phaseEl.textContent = `${PHASE_LABEL[btn.dataset.phase]} · ${index + 1} of 19`;
  if (nameEl) nameEl.textContent = name;
  if (focusEl) focusEl.textContent = SUBJECT_FOCUS[name] || '';
  if (lensEl) lensEl.textContent = lensText(name);
  if (exploredEl) exploredEl.textContent = `Explored ${exploredSubjects.size} of 19 subjects`;
  if (focusButton) btn.focus();
}
function applySubjectFilter() {
  const query = (subjectSearch?.value || '').trim().toLowerCase();
  for (const btn of subjectButtons) {
    const phaseOk = phaseFilter === 'all' || btn.dataset.phase === phaseFilter;
    const queryOk = !query || btn.dataset.subject.toLowerCase().includes(query);
    btn.hidden = !(phaseOk && queryOk);
  }
  if (subjectEmpty) subjectEmpty.hidden = visibleSubjects().length > 0;
}
subjectButtons.forEach((btn) => btn.addEventListener('click', () => selectSubject(btn.dataset.subject)));
document.querySelectorAll('[data-phase-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    phaseFilter = btn.dataset.phaseFilter;
    document.querySelectorAll('[data-phase-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    applySubjectFilter();
  });
});
if (subjectSearch) subjectSearch.addEventListener('input', applySubjectFilter);
document.querySelectorAll('[data-lens]').forEach((btn) => {
  btn.addEventListener('click', () => {
    examLens = btn.dataset.lens;
    document.querySelectorAll('[data-lens]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    const lensEl = document.getElementById('exp-lens-text');
    if (lensEl) lensEl.textContent = lensText(selectedSubject);
  });
});
function stepSubject(delta) {
  const visible = visibleSubjects();
  const pool = visible.length ? visible : subjectButtons;
  const current = pool.findIndex((b) => b.dataset.subject === selectedSubject);
  const next = pool[(current + delta + pool.length) % pool.length];
  selectSubject(next.dataset.subject, true);
}
const subjectPrev = document.getElementById('exp-subject-prev');
const subjectNext = document.getElementById('exp-subject-next');
if (subjectPrev) subjectPrev.addEventListener('click', () => stepSubject(-1));
if (subjectNext) subjectNext.addEventListener('click', () => stepSubject(1));
if (subjectGrid) {
  subjectGrid.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); stepSubject(1); }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); stepSubject(-1); }
    else if (event.key === 'Home') { event.preventDefault(); const v = visibleSubjects(); if (v[0]) selectSubject(v[0].dataset.subject, true); }
    else if (event.key === 'End') { event.preventDefault(); const v = visibleSubjects(); if (v.length) selectSubject(v[v.length - 1].dataset.subject, true); }
  });
}
if (subjectButtons.length) selectSubject('Anatomy');

/* ---------- Visitor Practice 5: reviewed, published pool only ----------
   No fallback questions exist on this page. If the published pool has
   fewer than five questions (or cannot be reached), the missing slots are
   shown empty and honest. */
const PRACTICE_URL = 'https://api.medretica.com/functions/v1/content-api/public/visitor-practice';
const PRACTICE_SLOTS = 5;
const practiceBody = document.getElementById('exp-practice-body');
const practiceProgress = document.getElementById('exp-practice-progress');
const practiceBar = document.getElementById('exp-practice-bar');
const practiceBack = document.getElementById('exp-practice-back');
const practiceNext = document.getElementById('exp-practice-next');
const practiceShuffle = document.getElementById('exp-practice-shuffle');
let practiceQuestions = [];
let practiceIndex = 0;
let practiceAnswers = new Map();
let practiceSummary = false;
let practiceFailed = false;

function validPracticeQuestion(q) {
  return q && typeof q.stem === 'string' && q.stem.trim()
    && Array.isArray(q.options) && q.options.length >= 2
    && q.options.every((o) => o && typeof o.optionId === 'string' && typeof o.text === 'string' && o.text.trim())
    && q.options.some((o) => o.optionId === q.answerOptionId)
    && typeof q.explanation === 'string' && q.explanation.trim();
}
function provenanceLabel(q) {
  const kind = q.provenance?.kind;
  const label = { recalled_pyq: 'Recalled PYQ', licensed_pyq: 'Licensed PYQ', original: 'Original', ai_generated: 'AI-generated original' }[kind];
  if (!label) return 'Reviewed pool';
  const parts = [label];
  if (q.provenance.exam) parts.push(q.provenance.exam);
  if (q.provenance.year) parts.push(String(q.provenance.year));
  return parts.join(' · ');
}
function emptySlots(count, message) {
  const wrap = document.createElement('div');
  const note = document.createElement('p');
  note.className = 'exp-copy';
  note.textContent = message;
  wrap.append(note);
  const slots = document.createElement('div');
  slots.className = 'exp-empty-slots';
  for (let i = 0; i < count; i += 1) {
    const slot = document.createElement('div');
    slot.className = 'exp-empty-slot';
    slot.textContent = 'Empty slot — awaiting reviewed, published questions';
    slots.append(slot);
  }
  wrap.append(slots);
  return wrap;
}
function renderPractice() {
  if (!practiceBody) return;
  practiceBody.replaceChildren();
  const total = practiceQuestions.length;
  if (practiceBar) practiceBar.style.width = `${total ? Math.round((practiceAnswers.size / PRACTICE_SLOTS) * 100) : 0}%`;
  if (practiceBack) practiceBack.disabled = practiceIndex === 0 && !practiceSummary;
  if (practiceNext) practiceNext.disabled = total === 0 || practiceSummary;

  if (total === 0) {
    if (practiceProgress) practiceProgress.textContent = 'Practice 5 · 0 of 5 slots filled';
    practiceBody.append(emptySlots(PRACTICE_SLOTS, practiceFailed
      ? 'The reviewed pool could not be reached just now, so these slots stay empty rather than showing anything unreviewed. Try Shuffle to check again.'
      : 'The reviewed visitor pool is still building: no published questions are available yet, so all five slots are honestly empty.'));
    return;
  }

  if (practiceSummary) {
    const correct = practiceQuestions.filter((q, i) => practiceAnswers.get(i) === q.answerOptionId).length;
    if (practiceProgress) practiceProgress.textContent = `Practice 5 · Set complete (${total} of 5 slots filled)`;
    const heading = document.createElement('h3');
    heading.textContent = `You answered ${correct} of ${total} correctly in this set.`;
    const note = document.createElement('p');
    note.className = 'exp-copy';
    note.textContent = 'That is practice feedback only — not a rank, not a mastery score, and nothing was saved. Shuffle for another set from the reviewed pool, or open the workspace to keep going.';
    const cta = document.createElement('a');
    cta.href = '/web/account.html';
    cta.className = 'exp-cta';
    cta.textContent = 'Open learning workspace →';
    practiceBody.append(heading, note, cta);
    if (total < PRACTICE_SLOTS) {
      practiceBody.append(emptySlots(PRACTICE_SLOTS - total, `The reviewed pool is still building: ${total} of 5 slots filled in this set.`));
    }
    return;
  }

  const q = practiceQuestions[practiceIndex];
  const chosen = practiceAnswers.get(practiceIndex);
  if (practiceProgress) {
    practiceProgress.textContent = total < PRACTICE_SLOTS
      ? `Question ${practiceIndex + 1} of ${total} available · ${total} of 5 slots filled`
      : `Question ${practiceIndex + 1} of 5`;
  }
  const tags = document.createElement('div');
  tags.className = 'exp-practice-tags';
  for (const text of [q.subject, q.concept, provenanceLabel(q)].filter(Boolean)) {
    const tag = document.createElement('span');
    tag.className = 'exp-tag';
    tag.textContent = text;
    tags.append(tag);
  }
  const stem = document.createElement('p');
  stem.className = 'exp-practice-stem';
  stem.textContent = q.stem;
  const options = document.createElement('div');
  options.className = 'exp-practice-options';
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', 'Answer options');
  for (const option of q.options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'exp-practice-option';
    btn.textContent = option.text;
    if (chosen) {
      btn.disabled = true;
      if (option.optionId === q.answerOptionId) btn.classList.add('exp-option-correct');
      else if (option.optionId === chosen) btn.classList.add('exp-option-incorrect');
    }
    btn.addEventListener('click', () => {
      if (practiceAnswers.has(practiceIndex)) return;
      practiceAnswers.set(practiceIndex, option.optionId);
      renderPractice();
    });
    options.append(btn);
  }
  practiceBody.append(tags, stem, options);

  if (chosen) {
    const correct = chosen === q.answerOptionId;
    const feedback = document.createElement('div');
    feedback.className = correct ? 'exp-feedback exp-feedback-correct' : 'exp-feedback exp-feedback-incorrect';
    const verdict = document.createElement('p');
    verdict.className = 'exp-feedback-verdict';
    verdict.textContent = correct ? 'Correct.' : 'Not quite — the highlighted option is the reviewed key.';
    const explanation = document.createElement('p');
    explanation.textContent = q.explanation;
    feedback.append(verdict, explanation);
    if (q.concept) {
      const concept = document.createElement('p');
      concept.className = 'exp-feedback-concept';
      concept.textContent = `Concept: ${q.concept}`;
      feedback.append(concept);
    }
    practiceBody.append(feedback);
  }
  if (total < PRACTICE_SLOTS && practiceIndex === total - 1) {
    practiceBody.append(emptySlots(PRACTICE_SLOTS - total, `The reviewed pool is still building: ${total} of 5 slots filled. The remaining slots stay empty until more questions are reviewed and published.`));
  }
  if (practiceNext) practiceNext.textContent = practiceIndex === total - 1 ? 'See summary →' : 'Next →';
}
async function loadPractice(shuffle = false) {
  if (!practiceBody) return;
  if (practiceShuffle) practiceShuffle.disabled = true;
  if (practiceProgress) practiceProgress.textContent = 'Loading the reviewed pool…';
  try {
    const url = shuffle ? `${PRACTICE_URL}?shuffle=${Date.now()}` : PRACTICE_URL;
    const response = await fetch(url, { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`visitor practice ${response.status}`);
    const data = await response.json();
    practiceQuestions = (Array.isArray(data?.questions) ? data.questions : [])
      .filter(validPracticeQuestion).slice(0, PRACTICE_SLOTS);
    practiceFailed = false;
  } catch {
    practiceQuestions = [];
    practiceFailed = true;
  } finally {
    practiceIndex = 0;
    practiceAnswers = new Map();
    practiceSummary = false;
    if (practiceShuffle) practiceShuffle.disabled = false;
    renderPractice();
  }
}
if (practiceBack) practiceBack.addEventListener('click', () => {
  if (practiceSummary) { practiceSummary = false; practiceIndex = Math.max(0, practiceQuestions.length - 1); }
  else practiceIndex = Math.max(0, practiceIndex - 1);
  renderPractice();
});
if (practiceNext) practiceNext.addEventListener('click', () => {
  if (practiceIndex < practiceQuestions.length - 1) practiceIndex += 1;
  else practiceSummary = true;
  renderPractice();
});
if (practiceShuffle) practiceShuffle.addEventListener('click', () => loadPractice(true));
loadPractice();
