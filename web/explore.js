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
const railFill = document.getElementById('exp-rail-fill');
const railPct = document.getElementById('exp-rail-pct');
const railLabel = document.getElementById('exp-rail-label');
const chapters = [...document.querySelectorAll('[data-chapter]')];
let scrollProgress = 0;

function onScroll() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  scrollProgress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
  if (header) header.classList.toggle('exp-scrolled', window.scrollY > 24);
  if (railFill) railFill.style.height = `${Math.round(scrollProgress * 100)}%`;
  if (railPct) railPct.textContent = `${Math.round(scrollProgress * 100)}%`;
  if (railLabel) {
    const mid = window.innerHeight * 0.45;
    let current = chapters[0];
    for (const section of chapters) {
      if (section.getBoundingClientRect().top <= mid) current = section;
    }
    if (current) railLabel.textContent = current.dataset.chapter;
  }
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
  return Math.max(140, Math.min(520, Math.round(area / 4200)));
}

function buildParticles() {
  const count = particleCount();
  particles = Array.from({ length: count }, (_, i) => ({
    seed: i / count,
    angle: (i / count) * Math.PI * 2 * 7.3,
    radius: 0.25 + ((i * 37) % 100) / 100 * 0.75,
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
    const r = Math.min(w, h) * 0.34 * p.radius;
    const a = p.angle + time * 0.00012 * p.depth;
    return [cx + Math.cos(a) * r * 1.25, h * 0.58 + Math.sin(a) * r * 0.72 + Math.sin(time * 0.001 + p.seed * 9) * 6];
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
    ctx.strokeStyle = `rgba(46, 230, 168, ${0.14 * (1 - phase / 0.6)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 3) {
      for (let j = i + 3; j < Math.min(points.length, i + 24); j += 3) {
        const dx = points[i].x - points[j].x;
        const dy = points[i].y - points[j].y;
        if (dx * dx + dy * dy < 5200) {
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
    const size = 0.8 + p.depth * 2.1;
    ctx.globalAlpha = 0.35 + p.depth * 0.6;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
    ctx.fill();
    if (p.depth > 0.85) { // glow layer
      ctx.globalAlpha = 0.12;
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

/* ---------- Atlas + workspace tree (synced) ---------- */
const NODES = [
  { id: 'study', label: 'Study', detail: 'Study: available study workflows drawn from reviewed content, linked to the same canonical concept.' },
  { id: 'practice', label: 'Practice', detail: 'Practice: exam workflows with reviewed questions. Some collections may be empty during beta — shown honestly.' },
  { id: 'notes', label: 'Notes', detail: 'Notes: private personal notes and annotations, separate from generated drafts, tied to the concept.' },
  { id: 'revision', label: 'Revision', detail: 'Revision: due reviews and recorded mistakes, returned to cleanly from the same concept identity.' },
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
      item.setAttribute('aria-selected', String(active));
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
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(node.id === selectedNode));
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
  atlasCtx.fillText('One canonical concept', cx, cy + bookH / 2 + 34);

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
