/* Self-hosted exact fonts: base64 text assets (binary snapshot limit), FontFace load. */
(function(){var F=[["Sora","600","sora-latin-600"],["Sora","600","sora-latin-ext-600"],["Sora","700","sora-latin-700"],["Sora","700","sora-latin-ext-700"],["Manrope","400 700","manrope-latin"],["Manrope","400 700","manrope-latin-ext"],["JetBrains Mono","500","jetbrains-mono-latin-500"],["JetBrains Mono","500","jetbrains-mono-latin-ext-500"]];
F.forEach(function(f){fetch("/web/fonts/"+f[2]+".woff2.b64").then(function(r){return r.text()}).then(function(t){var bin=atob(t.trim());var buf=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i);var face=new FontFace(f[0],buf.buffer,{weight:f[1],display:"swap"});return face.load()}).then(function(face){document.fonts.add(face)}).catch(function(){})});})();
(function(){
  "use strict";
  var canvas = document.getElementById('stage');
  var ctx = canvas.getContext('2d');
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduced = reduceMQ.matches;
  var userPaused = false;
  var toggle = document.getElementById('motionToggle');

  var W = 0, H = 0, DPR = 1;
  var particles = [];
  var anchors = [];           /* [{y, m, rgb}] scrollY -> morph 0 orb, 1 helix, 2 wave + section tint */
  var morph = 0, morphTarget = 0, morphVel = 0;
  var pointerX = 0, pointerY = 0, parX = 0, parY = 0;
  var pointerPx = -9999, pointerPy = -9999;
  var pointerSmX = -9999, pointerSmY = -9999, pointerActive = false, pointerStrength = 0;
  var screenPts = [];
  var stars = [], bokeh = [];   /* starfield dust (far) + soft bokeh (near) */
  var rafId = null, running = false, startT = performance.now(), frozenT = 0;
  /* best-combo background state */
  var lowPower = (navigator.hardwareConcurrency||8) <= 4 || (navigator.deviceMemory||8) <= 4 ||
                 !!(navigator.connection && navigator.connection.saveData);
  var tintCur = [75,234,178], tintTarget = [75,234,178];
  var scrollYSmooth = window.scrollY || 0, scrollVel = 0;
  var lastScrollY = window.scrollY || 0, lastScrollAt = performance.now() - 2000, lastScrollEventAt = 0;
  var idle = 0, breath = 0, camera = 1, dimCur = 1;
  var quality = 1, frameEMA = 16.7, frameCount = 0, lastFrameAt = 0;

  function hash(n){ var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function clamp(v,a,b){ return v < a ? a : (v > b ? b : v); }
  function smooth(t){ t = clamp(t,0,1); return t*t*(3-2*t); }
  function lerp(a,b,t){ return a + (b-a)*t; }

  /* colour stops: deep green -> teal -> lime -> amber */
  var STOPS = [
    [0.00,  54, 216, 198],
    [0.30,  75, 234, 178],
    [0.52, 186, 159, 255],
    [0.74, 221, 243, 186],
    [1.00, 255, 192, 110]
  ];
  function colourAt(t){
    t = clamp(t,0,1);
    for (var i = 1; i < STOPS.length; i++){
      if (t <= STOPS[i][0]){
        var a = STOPS[i-1], b = STOPS[i], f = (t - a[0]) / (b[0] - a[0]);
        return [lerp(a[1],b[1],f)|0, lerp(a[2],b[2],f)|0, lerp(a[3],b[3],f)|0];
      }
    }
    return [255,192,110];
  }

  function buildParticles(){
    var area = W * H;
    var N = Math.round(clamp(area / 1120, 780, 1980));
    if (W < 640) N = Math.min(N, 520);            /* phone particle cap */
    if (lowPower) N = Math.min(N, W < 640 ? 390 : 740);  /* low-power cap */
    particles = [];
    for (var i = 0; i < N; i++){
      var h1 = hash(i+1), h2 = hash(i+101), h3 = hash(i+201), h4 = hash(i+301), h5 = hash(i+401);
      var h6 = hash(i+501);
      var layer = h6 < 0.35 ? 0 : (h6 < 0.8 ? 1 : 2);   /* 0 far · 1 mid · 2 near */
      /* orb: ring (55%) or sphere shell (45%) */
      var ring = h5 < 0.62;
      var theta = h1 * Math.PI * 2;
      var phi = Math.acos(2*h2 - 1);
      particles.push({
        h1:h1, h2:h2, h3:h3, h4:h4, ring:ring,
        theta:theta, phi:phi,
        jitter:(h3 - 0.5) * 0.09,
        band:Math.floor(hash(i+601) * 3) % 3,   /* which orbiting ring */
        spark:hash(i+701) < 0.10,               /* signal-sparkle carrier */
        px:null, py:null,                       /* previous screen pos (trails) */
        size:0.85 + h4 * 2.0,
        tw:0.6 + h2 * 1.6,          /* twinkle speed */
        twP:h1 * Math.PI * 2,
        stagger:h3 * 0.28,          /* morph ripple offset */
        layer:layer,
        layerSize:[0.6, 1, 1.55][layer],
        layerAlpha:[0.78, 1, 1][layer],
        layerPar:[5, 14, 27][layer],       /* parallax travel per layer */
        layerRepel:[0.45, 0.85, 1.3][layer],
        colT:clamp(0.06 + h1 * 0.86 + (ring ? 0.04 : 0), 0, 1)  /* gradient sweeps the shape */
      });
    }
  }

  function buildAmbient(){
    var nStars = lowPower ? 95 : (W < 640 ? 140 : 240);
    var nBokeh = lowPower ? 8 : (W < 640 ? 12 : 22);
    stars = []; bokeh = [];
    for (var i = 0; i < nStars; i++){
      stars.push({ x:hash(i+2001), y:hash(i+2101), r:0.5 + hash(i+2201) * 1.3,
        tw:0.5 + hash(i+2301) * 1.8, ph:hash(i+2401) * 6.283,
        par:3 + hash(i+2501) * 9, c:Math.floor(hash(i+2601) * 4) % 4 });
    }
    for (var j = 0; j < nBokeh; j++){
      bokeh.push({ x:hash(j+3001), y:hash(j+3101), r:26 + hash(j+3201) * 68,
        a:0.06 + hash(j+3301) * 0.07, ph:hash(j+3401) * 6.283,
        sp:0.05 + hash(j+3501) * 0.09, par:26 + hash(j+3601) * 34,
        c:Math.floor(hash(j+3701) * 4) % 4 });
    }
  }

  function measureAnchors(){
    var vh = window.innerHeight;
    function top(id){ var el = document.getElementById(id); return el ? el.offsetTop : 0; }
    /* section-aware colour: Study teal · Notes violet · Progress amber · Finale green */
    anchors = [
      { y: 0,                          m: 0,    rgb:[75,234,178]  },
      { y: top('study')    - vh*0.55,  m: 0.62, rgb:[54,216,198]  },
      { y: top('notes')    - vh*0.45,  m: 1.0,  rgb:[186,159,255] },
      { y: top('progress') - vh*0.45,  m: 1.45, rgb:[255,192,110] },
      { y: top('workspace')- vh*0.55,  m: 1.72, rgb:[54,216,198]  },
      { y: top('modules')  - vh*0.55,  m: 1.88, rgb:[186,159,255] },
      { y: top('beta')     - vh*0.55,  m: 2.0,  rgb:[75,234,178]  },
      { y: top('finale')   - vh*0.4,   m: 2.0,  rgb:[114,243,194] }
    ];
  }
  function morphForScroll(y){
    if (y <= anchors[0].y) return anchors[0].m;
    for (var i = 1; i < anchors.length; i++){
      if (y <= anchors[i].y){
        var a = anchors[i-1], b = anchors[i];
        var f = (y - a.y) / Math.max(1, b.y - a.y);
        return lerp(a.m, b.m, f*f*f*(f*(f*6-15)+10));
      }
    }
    return 2;
  }
  function tintForScroll(y){
    if (!anchors.length || y <= anchors[0].y) return anchors.length ? anchors[0].rgb.slice() : [75,234,178];
    for (var i = 1; i < anchors.length; i++){
      if (y <= anchors[i].y){
        var a = anchors[i-1], b = anchors[i];
        var f = smooth((y - a.y) / Math.max(1, b.y - a.y));
        return [lerp(a.rgb[0],b.rgb[0],f), lerp(a.rgb[1],b.rgb[1],f), lerp(a.rgb[2],b.rgb[2],f)];
      }
    }
    return anchors[anchors.length-1].rgb.slice();
  }
  function dimTarget(){
    var v = (window.__particleDimTarget != null) ? window.__particleDimTarget : window.__particleDim;
    return (v == null) ? 1 : v;
  }
  function snapStatic(){
    morph = morphTarget; morphVel = 0;
    tintCur = tintTarget.slice();
    idle = 0; breath = 0; camera = 1; pointerStrength = 0; scrollVel = 0;
    dimCur = dimTarget();
    draw(frozenT);
  }

  function resize(){
    DPR = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.5);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    ctx.setTransform(DPR,0,0,DPR,0,0);
    buildParticles();
    buildAmbient();
    measureAnchors();
    morphTarget = morphForScroll(window.scrollY || 0);
    tintTarget = tintForScroll(window.scrollY || 0);
    scrollYSmooth = window.scrollY || 0;
    if (reduced || userPaused) snapStatic();
  }

  /* ---- formations: return [x,y,z] in unit space ---- */
  function posOrb(p, t){
    var x, y, z;
    if (p.ring){
      var speeds = [0.16, -0.11, 0.085], radii = [0.98, 1.14, 1.30];
      var tiltX = [0.62, -0.38, 1.02], tiltZ = [-0.25, 0.35, -0.55];
      var a = p.theta + t * speeds[p.band];
      var R = radii[p.band] + p.jitter * 0.7;
      x = Math.cos(a) * R; y = p.jitter * 1.5; z = Math.sin(a) * R;
      var cx1 = Math.cos(tiltX[p.band]), sx1 = Math.sin(tiltX[p.band]);
      var y1 = y * cx1 - z * sx1, z1 = y * sx1 + z * cx1;
      var cz1 = Math.cos(tiltZ[p.band]), sz1 = Math.sin(tiltZ[p.band]);
      x = x * cz1 - y1 * sz1; y = x * 0 + (Math.cos(a) * R) * sz1 + y1 * cz1; z = z1;
    } else {
      var th = p.theta + t * 0.1;
      var r = 0.64 + p.jitter;
      x = r * Math.sin(p.phi) * Math.cos(th);
      y = r * Math.cos(p.phi) * 0.94;
      z = r * Math.sin(p.phi) * Math.sin(th);
    }
    var b = 1 + Math.sin(t * 0.7 + p.twP) * 0.014;
    return [x*b, y*b, z*b];
  }

  function posHelix(p, t){
    var strand = p.h5strand;                   /* 0,1 strands · 2 rungs */
    var u = (strand === 2) ? Math.round(p.h1 * 26) / 26 : p.h1;  /* rungs sit on discrete levels */
    var y = (u - 0.5) * 2.15;
    var ang = u * Math.PI * 5.2 + t * 0.35 + (window.__helixSpin || 0);
    var R = 0.58 + p.jitter * 0.5;
    var x, z;
    if (strand === 2){
      var f = p.h2;                            /* across the rung */
      x = lerp(Math.cos(ang), Math.cos(ang + Math.PI), f) * R;
      z = lerp(Math.sin(ang), Math.sin(ang + Math.PI), f) * R;
    } else {
      var a = ang + strand * Math.PI;
      x = Math.cos(a) * R;
      z = Math.sin(a) * R;
    }
    return [x, y, z];
  }

  function ecg(x, t){
    var ph = ((x * 0.42 - t * 0.14) % 1 + 1) % 1;
    var spike = Math.exp(-Math.pow(ph - 0.52, 2) / 0.0009);
    var dip   = Math.exp(-Math.pow(ph - 0.455, 2) / 0.0018);
    var twave = Math.exp(-Math.pow(ph - 0.72, 2) / 0.006);
    return -spike * 0.62 + dip * 0.20 - twave * 0.16;
  }
  function waveY(x, depth, t){
    return 0.34 - (window.__waveRise || 0) * 0.5 + depth * 1.05
      + Math.sin(x * 1.5 + t * 0.9 + depth * 5.0) * 0.06
      + ecg(x, t) * (1 - depth * 0.45);
  }
  function posWave(p, t){
    var x = (p.h1 - 0.5) * 4.6;
    var depth = Math.round(p.h2 * 8) / 8;      /* discrete ribbon rows */
    var z = depth * 2.2 - 0.4;
    return [x, waveY(x, depth, t) + p.jitter * 0.55, z];
  }

  function drawOrbits(t, alpha){
    if (alpha <= 0.01) return;
    var cx = W/2 + parX * 14, cy = H * (morph > 1.4 ? 0.42 : 0.5) + parY * 10;
    var base = Math.min(W, H) * 0.365;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 3; i++){
      var rx = base * (1.04 + i * 0.17);
      var ry = rx * [0.36, 0.52, 0.24][i];
      var rot = [-0.25, 0.35, -0.55][i] + Math.sin(t*0.05 + i)*0.02;
      ctx.beginPath();
      ctx.setLineDash([3, 9]);
      ctx.lineDashOffset = -t * 16 * (i % 2 ? -1 : 1);
      ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(' + (tintCur[0]|0) + ',' + (tintCur[1]|0) + ',' + (tintCur[2]|0) + ',' + (alpha * (0.55 - i*0.11)).toFixed(3) + ')';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);
      /* travelling node with halo on the arc */
      var na = t * (0.16 + i*0.06) * (i % 2 ? -1 : 1) + i * 2.1;
      var nx = Math.cos(na) * rx, ny = Math.sin(na) * ry;
      var px = cx + nx * Math.cos(rot) - ny * Math.sin(rot);
      var py = cy + nx * Math.sin(rot) + ny * Math.cos(rot);
      ctx.beginPath(); ctx.arc(px, py, 10, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(255,192,110,' + (alpha*0.34).toFixed(3) + ')'; ctx.fill();
      ctx.beginPath(); ctx.arc(px, py, 3.1, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(255,226,170,' + (alpha*1).toFixed(3) + ')'; ctx.fill();
    }
    ctx.restore();
  }

  var PALETTE = [[75,234,178],[54,216,198],[186,159,255],[255,192,110]];
  function drawStars(t){
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    var vis = 0.5 + 0.5 * dimCur;
    for (var i = 0; i < stars.length; i++){
      var st = stars[i];
      var sx = ((st.x * W + parX * st.par) % (W + 24) + W + 24) % (W + 24) - 12;
      var sy = st.y * H + parY * st.par * 0.6 + Math.sin(t * st.tw + st.ph) * 3;
      var tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * st.tw * 1.7 + st.ph));
      var c = PALETTE[st.c];
      ctx.beginPath(); ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (0.95 * tw * vis).toFixed(3) + ')';
      ctx.fill();
      if (st.r > 1.45){
        ctx.beginPath(); ctx.arc(sx, sy, st.r * 3.4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (0.20 * tw * vis).toFixed(3) + ')';
        ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawBackdrop(t){
    var cx = W/2 + parX * 16;
    var cy = H * lerp(W < 640 ? 0.48 : 0.52, 0.44, clamp(morph - 1, 0, 1)) + parY * 12;
    var base = Math.min(W, H) * (W < 640 ? 0.405 : 0.365);
    var tr = tintCur[0]|0, tg = tintCur[1]|0, tb = tintCur[2]|0;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    /* faint grid */
    var step = 76, ox = ((parX * 10) % step + step) % step, oy = ((parY * 8) % step + step) % step;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(' + tr + ',' + tg + ',' + tb + ',' + (0.07 * dimCur).toFixed(3) + ')';
    ctx.beginPath();
    for (var gx = ox - step; gx < W + step; gx += step){ ctx.moveTo(gx, 0); ctx.lineTo(gx, H); }
    for (var gy = oy - step; gy < H + step; gy += step){ ctx.moveTo(0, gy); ctx.lineTo(W, gy); }
    ctx.stroke();
    /* concentric rings */
    var rings = [0.78, 1.08, 1.38, 1.72], ra = [0.17, 0.14, 0.10, 0.07];
    for (var i = 0; i < rings.length; i++){
      ctx.beginPath();
      if (i === 2){ ctx.setLineDash([2, 10]); ctx.lineDashOffset = t * 9; }
      ctx.arc(cx, cy, base * rings[i], 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(' + tr + ',' + tg + ',' + tb + ',' + (ra[i] * (0.4 + 0.6 * dimCur)).toFixed(3) + ')';
      ctx.stroke(); ctx.setLineDash([]);
    }
    /* rotating halo ticks */
    var hr = base * 1.56, rot = t * 0.045;
    for (var k = 0; k < 60; k++){
      var a = rot + k / 60 * Math.PI * 2, major = k % 6 === 0, len = major ? 14 : 6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * hr, cy + Math.sin(a) * hr);
      ctx.lineTo(cx + Math.cos(a) * (hr + len), cy + Math.sin(a) * (hr + len));
      ctx.strokeStyle = 'rgba(' + tr + ',' + tg + ',' + tb + ',' + ((major ? 0.5 : 0.26) * (0.35 + 0.65 * dimCur)).toFixed(3) + ')';
      ctx.lineWidth = major ? 1.8 : 1.1;
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawBokeh(t){
    if (quality < 0.5) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < bokeh.length; i++){
      var b = bokeh[i], c = PALETTE[b.c];
      var sx = b.x * W + Math.sin(t * b.sp + b.ph) * 26 + parX * b.par;
      var sy = b.y * H + Math.cos(t * b.sp * 0.8 + b.ph) * 20 + parY * b.par * 0.6;
      var g = ctx.createRadialGradient(sx, sy, 0, sx, sy, b.r);
      var a = b.a * (0.45 + 0.55 * dimCur);
      g.addColorStop(0, 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')');
      g.addColorStop(0.65, 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (a * 0.4).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy, b.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  function project(x, y, z, cx, cy, scale, rotY){
    var xr = x * Math.cos(rotY) + z * Math.sin(rotY);
    var zr = -x * Math.sin(rotY) + z * Math.cos(rotY);
    var persp = 2.6 / (2.6 + zr);
    return [cx + xr * scale * persp, cy + y * scale * persp];
  }
  function drawHelixLines(t, cx, cy, scale, rotY){
    var alpha = clamp(1 - Math.abs(morph - 1) * 1.55, 0, 1) * (0.35 + 0.65 * dimCur);
    if (alpha <= 0.02) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    var spin = window.__helixSpin || 0;
    /* rungs */
    ctx.lineWidth = 1.3;
    for (var rIdx = 0; rIdx <= 26; rIdx++){
      var u = rIdx / 26, ang = u * Math.PI * 5.2 + t * 0.35 + spin, y = (u - 0.5) * 2.15;
      var p1 = project(Math.cos(ang) * 0.58, y, Math.sin(ang) * 0.58, cx, cy, scale, rotY);
      var p2 = project(Math.cos(ang + Math.PI) * 0.58, y, Math.sin(ang + Math.PI) * 0.58, cx, cy, scale, rotY);
      ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
      ctx.strokeStyle = 'rgba(255,192,110,' + (alpha * 0.6).toFixed(3) + ')'; ctx.stroke();
    }
    /* two glowing strands */
    for (var strand = 0; strand < 2; strand++){
      var cols = strand ? [186,159,255] : [75,234,178];
      for (var pass = 0; pass < 2; pass++){
        ctx.beginPath();
        for (var i = 0; i <= 150; i++){
          var uu = i / 150, aa = uu * Math.PI * 5.2 + t * 0.35 + spin + strand * Math.PI;
          var pt = project(Math.cos(aa) * 0.58, (uu - 0.5) * 2.15, Math.sin(aa) * 0.58, cx, cy, scale, rotY);
          if (i === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]);
        }
        ctx.lineWidth = pass ? 1.9 : 6;
        ctx.strokeStyle = 'rgba(' + cols[0] + ',' + cols[1] + ',' + cols[2] + ',' + (alpha * (pass ? 0.95 : 0.2)).toFixed(3) + ')';
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  function drawWaveLines(t, cx, cy, scale, rotY){
    var alpha = clamp((morph - 1.32) / 0.68, 0, 1) * (0.35 + 0.65 * dimCur);
    if (alpha <= 0.02) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    var rows = [0.12, 0.5, 0.88];
    for (var rIdx = 0; rIdx < rows.length; rIdx++){
      var depth = rows[rIdx], main = rIdx === 1;
      for (var pass = 0; pass < 2; pass++){
        var grad = ctx.createLinearGradient(0, 0, W, 0);
        grad.addColorStop(0, 'rgba(54,216,198,' + (alpha * (pass ? (main ? 0.9 : 0.4) : 0.12)).toFixed(3) + ')');
        grad.addColorStop(0.5, 'rgba(186,159,255,' + (alpha * (pass ? (main ? 0.9 : 0.4) : 0.12)).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(255,192,110,' + (alpha * (pass ? (main ? 0.9 : 0.4) : 0.12)).toFixed(3) + ')');
        ctx.beginPath();
        for (var i = 0; i <= 120; i++){
          var x = -2.3 + i / 120 * 4.6;
          var pt = project(x, waveY(x, depth, t), depth * 2.2 - 0.4, cx, cy, scale, rotY);
          if (i === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]);
        }
        ctx.lineWidth = pass ? (main ? 3 : 1.6) : (main ? 9 : 5);
        ctx.strokeStyle = grad; ctx.stroke();
      }
    }
    ctx.restore();
  }

  function draw(t){
    ctx.clearRect(0,0,W,H);
    screenPts.length = 0;

    /* ambient glow behind formation */
    var glowY = H * lerp(0.5, 0.66, clamp(morph - 1, 0, 1));
    var glowR = Math.min(W,H) * lerp(0.68, 0.95, clamp(morph/2,0,1));
    var g = ctx.createRadialGradient(W/2, glowY, 0, W/2, glowY, glowR * camera);
    var warm = clamp(morph - 1, 0, 1);
    g.addColorStop(0, 'rgba(' + (tintCur[0]|0) + ',' + (tintCur[1]|0) + ',' + (tintCur[2]|0) + ',0.30)');
    g.addColorStop(0.55, 'rgba(' + (tintCur[0]*0.45|0) + ',' + (tintCur[1]*0.45|0) + ',' + (tintCur[2]*0.45|0) + ',0.19)');
    g.addColorStop(1, 'rgba(5,18,13,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0,0,W,H);

    drawStars(t);
    drawBackdrop(t);
    drawOrbits(t, (clamp(1 - Math.abs(morph), 0, 1) * 0.95 + clamp(morph - 1.3, 0, 1) * 0.85) * (0.35 + 0.65 * dimCur));

    var scaleBase = Math.min(W, H) * (W < 640 ? 0.405 : 0.365);
    /* camera push-in per act + breathing idle pulse (both 1 / 0 when paused) */
    var scale = scaleBase * lerp(1, 1.28, clamp(morph - 1, 0, 1)) * (1 + (window.__explode || 0) * 0.8)
              * camera * (1 + breath * 0.02);
    var cx = W/2 + parX * 16;
    var cy = H * lerp(W < 640 ? 0.48 : 0.52, 0.44, clamp(morph - 1, 0, 1)) + parY * 12 + breath * 4;
    var rotY = parX * 0.22 + idle * Math.sin(t * 0.25) * 0.06;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var activeN = Math.max(60, Math.floor(particles.length * quality));
    var linkStride = Math.max(3, Math.ceil(activeN / 170));
    var trailF = (reduced || userPaused) ? 0 : clamp(Math.abs(morphVel) * 110 + Math.abs(scrollVel) / 135, 0, 1);
    for (var i = 0; i < activeN; i++){
      var p = particles[i];
      if (p.h5strand === undefined) p.h5strand = (p.h3 < 0.30) ? 2 : (i % 2);

      /* per-particle staggered morph */
      var m = clamp(morph * 1.12 - p.stagger, 0, 2);
      var pos;
      if (m <= 1){
        var a = posOrb(p, t), b = posHelix(p, t), f = smooth(m);
        pos = [lerp(a[0],b[0],f), lerp(a[1],b[1],f), lerp(a[2],b[2],f)];
      } else {
        var c = posHelix(p, t), d = posWave(p, t), f2 = smooth(m - 1);
        pos = [lerp(c[0],d[0],f2), lerp(c[1],d[1],f2), lerp(c[2],d[2],f2)];
      }
      /* parallax rotation */
      var x = pos[0], y = pos[1], z = pos[2];
      var xr = x * Math.cos(rotY) + z * Math.sin(rotY);
      var zr = -x * Math.sin(rotY) + z * Math.cos(rotY);

      var persp = 2.6 / (2.6 + zr);
      /* depth-layer parallax: near layers travel further with the pointer */
      var sx = cx + xr * scale * persp + parX * (p.layerPar - 14);
      var sy = cy + y * scale * persp + parY * (p.layerPar - 14) * 0.6;
      /* cinematic explode: orb bursts outward into concept points on scroll */
      var ex = window.__explode || 0;
      if (ex > 0.01){
        var edx = sx - cx, edy = sy - cy, ed = Math.sqrt(edx*edx + edy*edy) || 1;
        var epush = ex * (26 + p.stagger * 190);
        sx += edx / ed * epush; sy += edy / ed * epush;
      }
      /* gentle pointer repel (smoothed, depth-scaled; passive listeners never trap scroll) */
      if (!reduced && pointerStrength > 0.01 && pointerSmX > -9000){
        var dxp = sx - pointerSmX, dyp = sy - pointerSmY;
        var dist2 = dxp*dxp + dyp*dyp, R = 125;
        if (dist2 < R*R && dist2 > 0.01){
          var dist = Math.sqrt(dist2), fall = 1 - dist/R;
          var push = fall * fall * 34 * p.layerRepel * pointerStrength;
          sx += dxp/dist * push; sy += dyp/dist * push;
        }
      }
      if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30){ p.px = null; continue; }
      if (i % linkStride === 0) screenPts.push(sx, sy);

      var twinkle = reduced ? 1 : (0.78 + 0.22 * Math.sin(t * p.tw + p.twP));
      /* keep the hero headline clear: fade particles near the orb centre */
      var centreFade = 1;
      if (morph < 1){
        var ndx = sx - cx, ndy = sy - cy;
        var nd = Math.sqrt(ndx*ndx + ndy*ndy) / Math.max(1, scale * 1.05);
        centreFade = lerp(0.56 + 0.44 * clamp(nd, 0, 1), 1, morph);
      }
      var depthFade = clamp(0.45 + persp * 0.7, 0.25, 1);
      var alpha = Math.min(1, depthFade * twinkle * 1.12 * centreFade * dimCur * p.layerAlpha);
      var dof = clamp((persp - 0.72) / 0.55, 0, 1); /* 0 far/soft -> 1 near/sharp */
      var r = p.size * p.layerSize * persp * (W < 640 ? 1.1 : 1.24) * (1.3 - dof * 0.35);

      var colT = clamp(p.colT + warm * 0.1, 0, 1);
      var base = colourAt(colT);
      /* cross-fade toward the section tint, keeping some per-particle gradient */
      var blend = 0.16 + p.colT * 0.26;
      var c3 = [lerp(base[0], tintCur[0], blend)|0,
                lerp(base[1], tintCur[1], blend)|0,
                lerp(base[2], tintCur[2], blend)|0];
      /* signal sparkle travelling along the shape parameter */
      var pulse = 0;
      if (p.spark && !reduced){
        pulse = Math.pow(0.5 + 0.5 * Math.sin(t * 1.7 - p.h1 * 12.566), 8);
        r *= 1 + pulse * 0.9;
        alpha = Math.min(1, alpha + pulse * 0.7 * dimCur);
      }
      /* motion trail while morphing / scrolling fast */
      if (trailF > 0.04 && p.px !== null){
        var tdx = sx - p.px, tdy = sy - p.py, td = Math.sqrt(tdx*tdx + tdy*tdy);
        if (td > 2 && td < 110){
          ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(sx, sy);
          ctx.lineWidth = Math.max(0.8, r * 1.05); ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(' + c3[0] + ',' + c3[1] + ',' + c3[2] + ',' + (alpha * 0.68 * trailF).toFixed(3) + ')';
          ctx.stroke();
        }
      }
      p.px = sx; p.py = sy;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + c3[0] + ',' + c3[1] + ',' + c3[2] + ',' + alpha.toFixed(3) + ')';
      ctx.fill();
      /* white-hot core on near particles */
      if (r > 1.15){
        ctx.beginPath(); ctx.arc(sx, sy, r * 0.36, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,238,' + (alpha * 0.65).toFixed(3) + ')'; ctx.fill();
      }
      /* four-point sparkle flare at pulse peak */
      if (pulse > 0.45){
        var fl = r * (3 + pulse * 4.5);
        ctx.beginPath();
        ctx.moveTo(sx - fl, sy); ctx.lineTo(sx + fl, sy);
        ctx.moveTo(sx, sy - fl); ctx.lineTo(sx, sy + fl);
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(255,255,240,' + (pulse * 0.8 * dimCur).toFixed(3) + ')';
        ctx.stroke();
      }
      /* soft halo on larger particles */
      if (r > 1.25 && dimCur > 0.45 && quality > 0.5){
        ctx.beginPath();
        ctx.arc(sx, sy, r * 2.9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + c3[0] + ',' + c3[1] + ',' + c3[2] + ',' + (alpha * (0.22 - dof * 0.10)).toFixed(3) + ')';
        ctx.fill();
      }
    }
    /* knowledge-graph links between near particles, strongest in orb state */
    var linkA = (morph <= 1 ? lerp(0.72, 0.42, morph) : lerp(0.42, 0.32, morph - 1)) * (0.45 + 0.55 * dimCur);
    if (linkA > 0.015){
      var maxD = W < 640 ? 86 : 112, maxD2 = maxD * maxD;
      ctx.lineWidth = 1.3;
      for (var a2 = 0; a2 < screenPts.length; a2 += 2){
        for (var b2 = a2 + 2; b2 < screenPts.length; b2 += 2){
          var lx = screenPts[a2] - screenPts[b2], ly = screenPts[a2+1] - screenPts[b2+1];
          var ld2 = lx*lx + ly*ly;
          if (ld2 < maxD2){
            var lf = 1 - Math.sqrt(ld2) / maxD;
            ctx.beginPath();
            ctx.moveTo(screenPts[a2], screenPts[a2+1]);
            ctx.lineTo(screenPts[b2], screenPts[b2+1]);
            ctx.strokeStyle = 'rgba(' + (tintCur[0]|0) + ',' + (tintCur[1]|0) + ',' + (tintCur[2]|0) + ',' + (linkA * lf * lf).toFixed(3) + ')';
            ctx.stroke();
          }
        }
      }
    }
    ctx.restore();
    drawHelixLines(t, cx, cy, scale, rotY);
    drawWaveLines(t, cx, cy, scale, rotY);
    drawBokeh(t);
  }

  function frame(now){
    if (!running) return;
    var dt = lastFrameAt ? clamp(now - lastFrameAt, 1, 50) : 16.7;
    lastFrameAt = now;
    var dtN = clamp(dt / 16.7, 0.5, 2.5);
    var t = (now - startT) / 1000;
    frozenT = t;
    frameCount++;

    /* adaptive perf guard: shed particles if frames stay slow, restore when headroom returns */
    frameEMA += (dt - frameEMA) * 0.05;
    if (frameCount > 60 && frameCount % 60 === 0){
      if (frameEMA > 25) quality = Math.max(0.4, quality - 0.2);
      else if (frameEMA < 17.5) quality = Math.min(1, quality + 0.12);
    }

    /* scroll velocity decays between events; drives morph easing + idle */
    scrollVel *= Math.pow(0.92, dtN);
    var speedF = clamp(Math.abs(scrollVel) / 60, 0, 1);

    /* spring-damped morph: fast scrolls ease softer and settle, never snap */
    var k = lerp(0.010, 0.005, speedF), damp = lerp(0.15, 0.20, speedF);
    morphVel += ((morphTarget - morph) * k - morphVel * damp) * dtN;
    morphVel = clamp(morphVel, -0.06, 0.06);
    morph = clamp(morph + morphVel * dtN, -0.05, 2.05);
    if (Math.abs(morphTarget - morph) < 0.0004 && Math.abs(morphVel) < 0.0004){ morph = morphTarget; morphVel = 0; }

    /* smoothed scroll + camera push-in as each act arrives */
    scrollYSmooth += ((window.scrollY || 0) - scrollYSmooth) * (1 - Math.exp(-dt / 180));
    var prox = 0;
    [1,2,3,6].forEach(function(ai){
      if (!anchors[ai]) return;
      var d = (scrollYSmooth - anchors[ai].y) / Math.max(1, H * 0.55);
      prox = Math.max(prox, Math.exp(-d * d));
    });
    camera += ((1 + prox * 0.075) - camera) * (1 - Math.exp(-dt / 600));

    /* breathing idle: ramps in only when scrolling has stopped */
    var idleTarget = (now - lastScrollAt > 900 && Math.abs(scrollVel) < 2) ? 1 : 0;
    idle += (idleTarget - idle) * (1 - Math.exp(-dt / 900));
    breath = idle * (Math.sin(t * 1.1) * 0.75 + Math.sin(t * 2.2) * 0.25);

    /* section colour + text-section dim, both cross-faded */
    var tf = 1 - Math.exp(-dt / 650);
    tintCur[0] += (tintTarget[0] - tintCur[0]) * tf;
    tintCur[1] += (tintTarget[1] - tintCur[1]) * tf;
    tintCur[2] += (tintTarget[2] - tintCur[2]) * tf;
    dimCur += (dimTarget() - dimCur) * (1 - Math.exp(-dt / 500));

    /* pointer parallax + smoothed repel position/strength */
    var pf = 1 - Math.exp(-dt / 140);
    parX += (pointerX - parX) * pf;
    parY += (pointerY - parY) * pf;
    if (pointerSmX > -9000){
      var sf = 1 - Math.exp(-dt / 90);
      pointerSmX += (pointerPx - pointerSmX) * sf;
      pointerSmY += (pointerPy - pointerSmY) * sf;
    }
    pointerStrength += ((pointerActive ? 1 : 0) - pointerStrength) * (1 - Math.exp(-dt / 220));

    /* text-heavy sections: render alternate frames to save battery */
    if (!(quality < 0.62 && frameCount % 2 === 0)) draw(t);
    rafId = requestAnimationFrame(frame);
  }
  function start(){
    if (running || reduced || userPaused || document.hidden) return;
    running = true;
    lastFrameAt = 0;
    startT = performance.now() - frozenT * 1000;
    rafId = requestAnimationFrame(frame);
  }
  function stop(){
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }
  function syncToggle(){
    var off = reduced || userPaused;
    toggle.textContent = reduced ? 'Motion reduced' : (userPaused ? 'Resume motion' : 'Pause motion');
    toggle.setAttribute('aria-pressed', off ? 'true' : 'false');
    document.body.classList.toggle('motion-off', off);
  }

  var progressBar = document.getElementById('progressBar');
  function updateProgress(){
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var f = max > 0 ? clamp((window.scrollY || 0) / max, 0, 1) : 0;
    if (progressBar) progressBar.style.width = (f * 100).toFixed(2) + '%';
  }
  window.addEventListener('scroll', function(){
    var y = window.scrollY || 0, now = performance.now();
    var dt = Math.max(1, now - (lastScrollEventAt || now - 16.7));
    var instVel = (y - lastScrollY) / dt * 16.7;   /* px per frame */
    scrollVel = scrollVel * 0.6 + instVel * 0.4;
    lastScrollY = y; lastScrollEventAt = now; lastScrollAt = now;
    morphTarget = morphForScroll(y);
    tintTarget = tintForScroll(y);
    updateProgress();
    if (reduced || userPaused) snapStatic();
  }, { passive:true });

  function onPointer(e){
    pointerX = (e.clientX / W - 0.5) * 2;
    pointerY = (e.clientY / H - 0.5) * 2;
    pointerPx = e.clientX; pointerPy = e.clientY;
    if (pointerSmX < -9000){ pointerSmX = pointerPx; pointerSmY = pointerPy; }
    pointerActive = true;
  }
  function offPointer(e){
    if (e && e.pointerType === 'mouse' && e.type === 'pointerup') return;
    pointerActive = false;
  }
  window.addEventListener('pointermove', onPointer, { passive:true });
  window.addEventListener('pointerdown', onPointer, { passive:true });
  window.addEventListener('pointerup', offPointer, { passive:true });
  window.addEventListener('pointercancel', offPointer, { passive:true });
  document.documentElement.addEventListener('pointerleave', function(){ pointerActive = false; }, { passive:true });
  window.addEventListener('blur', function(){ pointerActive = false; });

  document.addEventListener('visibilitychange', function(){
    if (document.hidden) stop(); else start();
  });

  var resizeTimer = null;
  window.addEventListener('resize', function(){
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  });

  if (reduceMQ.addEventListener) reduceMQ.addEventListener('change', function(e){
    reduced = e.matches; syncToggle();
    if (reduced){ stop(); snapStatic(); } else start();
  });

  toggle.addEventListener('click', function(){
    if (reduced) return;
    userPaused = !userPaused;
    syncToggle();
    if (userPaused){ stop(); snapStatic(); } else { lastScrollAt = performance.now(); start(); }
  });

  /* reveal on scroll */
  var revealEls = document.querySelectorAll('.reveal');
  revealEls.forEach(function(el){
    var sibs = el.parentElement ? Array.prototype.filter.call(el.parentElement.children, function(c){ return c.classList && c.classList.contains('reveal'); }) : [];
    el.style.setProperty('--rd', (Math.max(0, sibs.indexOf(el)) % 4) * 80 + 'ms');
  });
  if ('IntersectionObserver' in window && !reduced){
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if (en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
    revealEls.forEach(function(el){ io.observe(el); });
  } else {
    revealEls.forEach(function(el){ el.classList.add('in'); });
  }

  /* side rail active state */
  var railLinks = document.querySelectorAll('[data-rail]');
  var railIO = new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      if (en.isIntersecting){
        railLinks.forEach(function(a){
          a.classList.toggle('active', a.getAttribute('data-rail') === en.target.id ||
            (en.target.id === 'hero' && a.getAttribute('data-rail') === 'top'));
        });
      }
    });
  }, { threshold: 0.45 });
  ['hero','study','notes','progress','workspace','beta'].forEach(function(id){
    var el = document.getElementById(id); if (el) railIO.observe(el);
  });

  setTimeout(function(){ revealEls.forEach(function(el){ el.classList.add('in'); }); }, 1600);
  var menuBtn = document.getElementById('menuBtn'), siteNav = document.getElementById('siteNav');
  if (menuBtn && siteNav){
    menuBtn.addEventListener('click', function(){
      var open = siteNav.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    siteNav.addEventListener('click', function(e){
      if (e.target.closest('a')){ siteNav.classList.remove('open'); menuBtn.setAttribute('aria-expanded','false'); }
    });
    document.addEventListener('keydown', function(e){
      if (e.key === 'Escape'){ siteNav.classList.remove('open'); menuBtn.setAttribute('aria-expanded','false'); }
    });
  }
  resize();
  morph = morphTarget;
  tintCur = tintTarget.slice();
  updateProgress();
  syncToggle();
  if (reduced){ frozenT = 2.4; snapStatic(); } else start();
})();
(function(){
  "use strict";
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  function motionOff(){
    var t = document.getElementById('motionToggle');
    return reduceMQ.matches || (t && t.getAttribute('aria-pressed') === 'true');
  }
  var notice = document.getElementById('motionNotice');
  function syncNotice(){
    if (notice) notice.textContent = reduceMQ.matches ? ' · Motion is reduced on this device' : '';
  }
  syncNotice();
  if (reduceMQ.addEventListener) reduceMQ.addEventListener('change', syncNotice);  var hdr = document.querySelector('header');
  function syncHeader(){ if (hdr) hdr.classList.toggle('scrolled', (window.scrollY||0) > 24); }
  window.addEventListener('scroll', syncHeader, {passive:true});
  syncHeader();

  /* ---- glass-depth tilt ---- */
  if (window.matchMedia('(hover:hover)').matches){
    document.querySelectorAll('.chapter .card,.fact,.step').forEach(function(el){
      el.classList.add('tilt');
      el.addEventListener('pointermove', function(e){
        if (motionOff()) return;
        var r = el.getBoundingClientRect();
        var x = (e.clientX - r.left)/r.width - .5, y = (e.clientY - r.top)/r.height - .5;
        el.style.transform = 'perspective(1000px) rotateY('+(x*3).toFixed(2)+'deg) rotateX('+(-y*3).toFixed(2)+'deg)';
      });
      el.addEventListener('pointerleave', function(){ el.style.transform = ''; });
    });
  }

  /* ---- Open Knowledge Atlas: MBBS subject map ---- */
  var PHASES = {
    pre:      ['Pre-clinical',  '#36d8c6', '54,216,198'],
    para:     ['Para-clinical', '#ba9fff', '186,159,255'],
    clinical: ['Clinical',      '#ffc06e', '255,192,110']
  };
  var BLURB = {
    'Anatomy':'The structure of the body — gross anatomy, histology and embryology — the map every clinical subject later refers back to.',
    'Physiology':'How the body works: organ systems, regulation and the normal values that clinical reasoning is measured against.',
    'Biochemistry':'The chemistry of life — metabolism, enzymes and molecular pathways behind health and disease.',
    'Pathology':'How disease changes cells, tissues and organs, and how those changes explain signs, symptoms and reports.',
    'Pharmacology':'How drugs act, how they are chosen and dosed, and how their benefits and harms are weighed.',
    'Microbiology':'Bacteria, viruses, fungi and parasites — how they cause infection, and how infection is identified and controlled.',
    'Forensic Medicine':'Medicine in the service of law: injury, death, toxicology and the documentation courts rely on.',
    'Community Medicine':'Health of populations — prevention, epidemiology and the programmes that protect whole communities.',
    'General Medicine':'Diagnosis and medical management of adult illness across every organ system.',
    'General Surgery':'Surgical conditions, operative principles and the care of patients before and after surgery.',
    'Obstetrics & Gynaecology':'Pregnancy, childbirth and women\u2019s reproductive health, in health and in complications.',
    'Paediatrics':'Health, growth and illness in newborns, infants, children and adolescents.',
    'Orthopaedics':'Bones, joints, muscles and injuries — and restoring movement after them.',
    'Ophthalmology':'The eye and vision: examination, common diseases and when sight is at risk.',
    'ENT':'Ear, nose and throat — hearing, balance, airway and the structures of the head and neck.',
    'Anaesthesia':'Keeping patients safe and pain-free through surgery, critical care and emergencies.',
    'Psychiatry':'Mental health and illness: assessment, treatment and care without stigma.',
    'Dermatology':'Skin, hair and nails — recognising patterns and knowing what they signal.',
    'Radiology':'Seeing inside the body: X-ray, ultrasound, CT and MRI, read alongside the clinical picture.'
  };
  var subjectBtns = Array.prototype.slice.call(document.querySelectorAll('.subject'));
  var chipBtns = Array.prototype.slice.call(document.querySelectorAll('.atlas-chip'));
  var searchInput = document.getElementById('atlasSearch');
  var countEl = document.getElementById('atlasCount');
  var emptyEl = document.getElementById('atlasEmpty');
  var detailEl = document.getElementById('atlasDetail');
  var pathEl = document.getElementById('dPath');
  var activeFilter = 'all';
  var selectedBtn = subjectBtns[0] || null;
  var visited = {};
  var exploredLabel = document.getElementById('exploredLabel');
  var exploredFill = document.getElementById('exploredFill');
  function markVisited(btn){
    if (!btn) return;
    visited[btn.getAttribute('data-subject')] = true;
    btn.classList.add('visited');
    var n = Object.keys(visited).length;
    if (exploredLabel) exploredLabel.textContent =
      n >= subjectBtns.length ? 'All 19 explored' : 'Explored ' + n + ' of 19';
    if (exploredFill) exploredFill.style.width =
      Math.max(5, Math.round(n / subjectBtns.length * 100)) + '%';
  }
  function syncDetailNav(btn){
    var i = subjectBtns.indexOf(btn), total = subjectBtns.length;
    var pos = document.getElementById('dPos');
    if (pos) pos.textContent = 'Subject ' + (i + 1) + ' of ' + total;
    var prev = document.getElementById('dPrev'), next = document.getElementById('dNext');
    var p = subjectBtns[(i - 1 + total) % total], q = subjectBtns[(i + 1) % total];
    if (prev) prev.textContent = '\u2190 ' + p.getAttribute('data-subject');
    if (next) next.textContent = q.getAttribute('data-subject') + ' \u2192';
  }

  function selectSubject(btn, focus, quiet){
    if (!btn) return;
    selectedBtn = btn;
    subjectBtns.forEach(function(b){
      b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
    });
    var name = btn.getAttribute('data-subject');
    var phase = PHASES[btn.getAttribute('data-phase')] || PHASES.pre;
    document.getElementById('dTitle').textContent = name;
    document.getElementById('dBlurb').textContent = BLURB[name] || '';
    var dPhase = document.getElementById('dPhase');
    dPhase.innerHTML = '<i aria-hidden="true"></i>' + phase[0];
    document.getElementById('dPool').textContent =
      'Material for ' + name + ' appears only once it has been reviewed and published. ' +
      'If nothing is published yet, it is shown empty \u2014 no counts are claimed here.';
    if (detailEl){
      detailEl.style.setProperty('--dpc', phase[1]);
      detailEl.style.setProperty('--dpcr', phase[2]);
    }
    if (pathEl){
      pathEl.classList.remove('play');
      if (!motionOff() && !quiet){ void pathEl.offsetWidth; pathEl.classList.add('play'); }
    }
    markVisited(btn);
    syncDetailNav(btn);
    if (focus) btn.focus();
  }

  function visibleBtns(){
    return subjectBtns.filter(function(b){ return !b.hidden; });
  }
  function applyFilter(){
    var q = searchInput ? searchInput.value.trim().toLowerCase() : '';
    var shown = 0;
    subjectBtns.forEach(function(b){
      var inPhase = activeFilter === 'all' || b.getAttribute('data-phase') === activeFilter;
      var inSearch = !q || (b.getAttribute('data-search') || '').indexOf(q) !== -1 ||
                     b.getAttribute('data-subject').toLowerCase().indexOf(q) !== -1;
      b.hidden = !(inPhase && inSearch);
      if (!b.hidden) shown++;
    });
    document.querySelectorAll('.phase').forEach(function(ph){
      var any = Array.prototype.some.call(
        ph.querySelectorAll('.subject'), function(b){ return !b.hidden; });
      ph.hidden = !any;
    });
    if (emptyEl) emptyEl.hidden = shown !== 0;
    if (countEl){
      countEl.textContent = shown === subjectBtns.length
        ? 'Showing all ' + shown + ' subjects'
        : 'Showing ' + shown + ' of ' + subjectBtns.length + ' subjects';
    }
  }

  subjectBtns.forEach(function(b){
    b.addEventListener('click', function(){ selectSubject(b, false); });
    b.addEventListener('keydown', function(e){
      var vis = visibleBtns(), i = vis.indexOf(b), n = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = vis[(i + 1) % vis.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = vis[(i - 1 + vis.length) % vis.length];
      else if (e.key === 'Home') n = vis[0];
      else if (e.key === 'End') n = vis[vis.length - 1];
      else return; /* Enter / Space keep their native button behaviour */
      if (n){ e.preventDefault(); selectSubject(n, true); }
    });
  });
  function syncSelection(){
    var vis = visibleBtns();
    if (detailEl) detailEl.classList.toggle('stale', vis.length === 0);
    if (vis.length && selectedBtn && selectedBtn.hidden) selectSubject(vis[0], false, true);
  }
  chipBtns.forEach(function(c){
    c.addEventListener('click', function(){
      activeFilter = c.getAttribute('data-filter');
      chipBtns.forEach(function(x){
        x.setAttribute('aria-pressed', x === c ? 'true' : 'false');
      });
      applyFilter();
      syncSelection();
    });
  });
  var searchWrap = searchInput ? searchInput.parentElement : null;
  function syncClear(){
    if (searchWrap) searchWrap.classList.toggle('has-text', !!(searchInput && searchInput.value));
  }
  if (searchInput) searchInput.addEventListener('input', function(){
    applyFilter(); syncSelection(); syncClear();
  });
  var clearBtn = document.getElementById('atlasClear');
  if (clearBtn) clearBtn.addEventListener('click', function(){
    if (searchInput){ searchInput.value = ''; searchInput.focus(); }
    applyFilter(); syncSelection(); syncClear();
  });
  var journeyBtns = Array.prototype.slice.call(document.querySelectorAll('[data-journey]'));
  function syncJourney(){
    journeyBtns.forEach(function(j){
      j.setAttribute('aria-pressed', j.getAttribute('data-journey') === activeFilter ? 'true' : 'false');
    });
  }
  journeyBtns.forEach(function(j){
    j.addEventListener('click', function(){
      var f = j.getAttribute('data-journey');
      var chip = chipBtns.filter(function(c){
        return c.getAttribute('data-filter') === (activeFilter === f ? 'all' : f);
      })[0];
      if (chip) chip.click();
      syncJourney();
    });
  });
  chipBtns.forEach(function(c){ c.addEventListener('click', syncJourney); });
  var resetBtn = document.getElementById('atlasReset');
  if (resetBtn) resetBtn.addEventListener('click', function(){
    if (searchInput) searchInput.value = '';
    var all = chipBtns.filter(function(c){ return c.getAttribute('data-filter') === 'all'; })[0];
    if (all) all.click(); else { applyFilter(); syncSelection(); }
    syncClear(); syncJourney();
    if (subjectBtns[0]) selectSubject(subjectBtns[0], false);
  });
  var prevBtn = document.getElementById('dPrev'), nextBtn = document.getElementById('dNext');
  function stepSubject(dir){
    var i = subjectBtns.indexOf(selectedBtn), total = subjectBtns.length;
    selectSubject(subjectBtns[(i + dir + total) % total], false);
  }
  if (prevBtn) prevBtn.addEventListener('click', function(){ stepSubject(-1); });
  if (nextBtn) nextBtn.addEventListener('click', function(){ stepSubject(1); });
  var lensBtns = Array.prototype.slice.call(document.querySelectorAll('[data-lens]'));
  var lensNote = document.getElementById('lensNote');
  lensBtns.forEach(function(b){
    b.addEventListener('click', function(){
      lensBtns.forEach(function(x){ x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      if (lensNote) lensNote.innerHTML =
        'Preparing for <strong class="xp-inline-1">' + b.getAttribute('data-lens') +
        '</strong>: the same 19-subject atlas and the same concept path. ' +
        'No subject weighting or rank outcome is claimed here.';
    });
  });
  applyFilter();
  if (selectedBtn){ markVisited(selectedBtn); syncDetailNav(selectedBtn); }

  /* ---- magnetic, springy buttons (hover devices only) ---- */
  if (window.matchMedia('(hover:hover) and (pointer:fine)').matches){
    document.querySelectorAll('.btn').forEach(function(b){
      b.addEventListener('pointermove', function(e){
        if (motionOff()) return;
        var r = b.getBoundingClientRect();
        var x = (e.clientX - r.left)/r.width - .5, y = (e.clientY - r.top)/r.height - .5;
        b.style.transform = 'translate('+(x*7).toFixed(1)+'px,'+(y*5-1).toFixed(1)+'px)';
      });
      b.addEventListener('pointerleave', function(){ b.style.transform = ''; });
    });
  }
})();
(function(){
  "use strict";
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  function motionOff(){
    var t = document.getElementById('motionToggle');
    return reduceMQ.matches || (t && t.getAttribute('aria-pressed') === 'true');
  }
  function clamp(v,a,b){ return v<a?a:(v>b?b:v); }
  function ease(t){ t=clamp(t,0,1); return t*t*(3-2*t); }

  /* letter-by-letter headline reveals */
  var heads = document.querySelectorAll('.hero h1,.act-title,.chapter h2,.finale h2,.map-sec h2,.modules-sec h2,.steps h2,.pillars h2,.workflow h2,.beta h2,.answers h2');
  function split(el){
    var idx = 0;
    function walk(node){
      Array.prototype.slice.call(node.childNodes).forEach(function(child){
        if (child.nodeType === 3){
          var frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(function(part){
            if (!part) return;
            if (/^\s+$/.test(part)){ frag.appendChild(document.createTextNode(' ')); return; }
            var w = document.createElement('span'); w.className = 'w';
            part.split('').forEach(function(c){
              var ch = document.createElement('span'); ch.className = 'ch';
              ch.style.setProperty('--i', idx++); ch.textContent = c; w.appendChild(ch);
            });
            frag.appendChild(w);
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1){ walk(child); }
      });
    }
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g,' ').trim());
    walk(el); el.classList.add('cine');
  }
  if (!reduceMQ.matches){
    heads.forEach(split);
    var io = new IntersectionObserver(function(es){
      es.forEach(function(e){ if (e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    heads.forEach(function(h){ io.observe(h); });
    setTimeout(function(){ heads.forEach(function(h){ h.classList.add('in'); }); }, 2000);
    requestAnimationFrame(function(){ requestAnimationFrame(function(){
      var h1 = document.querySelector('.hero h1'); if (h1) h1.classList.add('in');
    }); });
  }

  /* eased cinematic scroll: parallax, zoom-through, light leak, letterbox, particle acts */
  var ghosts = Array.prototype.slice.call(document.querySelectorAll('.ghost'));
  var acts = Array.prototype.slice.call(document.querySelectorAll('.act-inner'));
  var wraps = Array.prototype.slice.call(document.querySelectorAll('.chapter .wrap'));
  var leak = document.getElementById('lightleak');
  var smoothY = window.scrollY || 0, raf = null;
  function top(id){ var el = document.getElementById(id); return el ? el.offsetTop : 1e9; }
  function frame(){
    raf = null;
    var y = window.scrollY || 0, vh = window.innerHeight;
    if (motionOff()){
      window.__explode = 0; window.__helixSpin = 0; window.__waveRise = 0;
      window.__particleDim = 0.9; window.__particleDimTarget = 0.9;
      ghosts.concat(acts).concat(wraps).forEach(function(el){ el.style.transform=''; el.style.opacity=''; });
      if (leak) leak.style.opacity = '0';
      document.documentElement.style.setProperty('--bar','2.2vh');
      return;
    }
    smoothY += (y - smoothY) * 0.085;               /* inertia feel, native scroll untouched */
    if (Math.abs(y - smoothY) < 0.4) smoothY = y;
    var sy = smoothY;

    /* Act 0: orb zooms + explodes into points, then settles into the helix */
    window.__explode = Math.sin(Math.PI * clamp(sy / (vh * 1.7), 0, 1));
    /* Act II: helix rotates + scales through Notes */
    window.__helixSpin = ease((sy - (top('notes') - vh)) / (vh * 2)) * 1.5;
    /* Finale: wave rises */
    window.__waveRise = ease((sy - (top('finale') - vh * 1.2)) / vh);

    /* letterbox: wide in hero/finale, slim while reading */
    var heroF = 1 - clamp(sy / (vh * 0.9), 0, 1);
    var finF = ease((sy - (top('finale') - vh)) / vh);
    var bar = 1.5 + Math.max(heroF, finF) * (window.innerWidth < 640 ? 1.9 : 3.5);
    document.documentElement.style.setProperty('--bar', bar.toFixed(2) + 'vh');

    /* parallax ghost words (depth layer behind cards) */
    ghosts.forEach(function(g){
      var r = g.parentElement.getBoundingClientRect();
      var f = (r.top + r.height/2 - vh/2) / vh;
      g.style.transform = 'translate3d(0,' + (Math.max(-1,Math.min(1,f)) * 34).toFixed(1) + 'px,0)';
    });
    /* zoom-through act cards + chapter cards */
    acts.forEach(function(el){
      var r = el.getBoundingClientRect();
      var d = clamp(Math.abs(r.top + r.height/2 - vh/2) / vh, 0, 1.4);
      el.style.transform = 'scale(' + (1.06 - d * 0.10).toFixed(3) + ') translateY(' + (d * 26).toFixed(1) + 'px)';
      el.style.opacity = (1 - clamp(d - 0.55, 0, 0.85) * 0.5).toFixed(3);
    });
    wraps.forEach(function(el){ el.style.transform=''; el.style.opacity='1'; });
    var mid = document.elementFromPoint(window.innerWidth/2, vh/2);
    var inChapterCard = mid && mid.closest && mid.closest('.chapter .card');
    var inText = mid && mid.closest && mid.closest('#workspace,#modules,#beta,#answers,footer');
    /* text sections dimmer for readability (smoothed in the particle loop) */
    window.__particleDimTarget = inText ? 0.84 : (inChapterCard ? 0.94 : 1);
    window.__particleDim = window.__particleDimTarget;
    /* light leak in hero/finale only — reading sections stay clean */
    if (leak) leak.style.opacity = (Math.max(heroF, finF) * 1).toFixed(3);
    if (Math.abs(y - smoothY) > 0.4) raf = requestAnimationFrame(frame);
  }
  function kick(){ if (!raf) raf = requestAnimationFrame(frame); }
  window.addEventListener('scroll', kick, { passive:true });
  window.addEventListener('resize', kick);
  var toggle = document.getElementById('motionToggle');
  if (toggle) toggle.addEventListener('click', function(){ setTimeout(kick, 30); });
  if (reduceMQ.addEventListener) reduceMQ.addEventListener('change', kick);
  kick();
})();
/* Visitor Practice — 5 questions for visitors.
   Production pool: public published-only API (random best five server-side).
   No unpublished question ships; empty slots stay honest. */
(function(){
  "use strict";
  var VP_POOL = [];
  var TOTAL = 5;
  var body = document.getElementById('vpBody');
  if (!body) return;
  var progressText = document.getElementById('vpProgressText');
  var progressFill = document.getElementById('vpProgressFill');
  var slotsEl = document.getElementById('vpSlots');
  var noteEl = document.getElementById('vpNote');
  var backBtn = document.getElementById('vpBack');
  var nextBtn = document.getElementById('vpNext');
  var shuffleBtn = document.getElementById('vpShuffle');
  var KEYS = ['A','B','C','D','E','F'];

  function shuffled(arr){
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--){
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function pickSet(){
    var published = VP_POOL.filter(function(q){ return q.published; });
    var chosen;
    if (published.length){
      /* best first: top-quality tier (up to 15), then random five from it */
      var ranked = published.slice().sort(function(a,b){ return (b.quality||0) - (a.quality||0); });
      chosen = shuffled(ranked.slice(0, Math.max(TOTAL, Math.min(15, ranked.length)))).slice(0, TOTAL);
    } else {
      chosen = [];
    }
    while (chosen.length < TOTAL) chosen.push(null);   /* empty slots, never mock filler */
    return chosen;
  }

  var set = pickSet();
  var idx = 0;                 /* 0..4 question slots, 5 = summary */
  var answers = [null,null,null,null,null];

  function esc(t){
    return String(t).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  function filledCount(){ return set.filter(Boolean).length; }
  function anyPublished(){ return set.some(function(q){ return q && q.published; }); }

  function renderSlots(){
    slotsEl.innerHTML = set.map(function(q, i){
      var cls = 'vp-slot' + (q ? '' : ' empty') + (i === idx ? ' current' : '');
      var label = q ? ('Q' + (i+1) + (answers[i] !== null ? ' · answered' : ''))
                    : ('Q' + (i+1) + ' · empty');
      return '<span class="' + cls + '"><i aria-hidden="true"></i>' + label + '</span>';
    }).join('');
  }
  function renderNote(){
    if (anyPublished() && filledCount() === TOTAL){
      noteEl.textContent = 'A random set of five from the best questions published to learners. ' +
        'Shuffle for another set. Answers here are for practice only — no rank or mastery is claimed.';
    } else if (anyPublished()){
      noteEl.textContent = filledCount() + ' of 5 slots filled from questions published to learners. ' +
        'The rest stay honestly empty until more are published — then a random set of the best fills all five.';
    } else {
      noteEl.textContent = 'The reviewed visitor pool is still building: ' + filledCount() + ' of 5 slots filled, and the rest stay ' +
        'honestly empty until questions are published to learners — then a random set of the ' +
        'best published questions fills all five.';
    }
  }

  function render(){
    renderSlots(); renderNote();
    backBtn.disabled = idx === 0;
    if (idx >= TOTAL){ renderSummary(); return; }
    var q = set[idx];
    progressText.textContent = 'Question ' + (idx+1) + ' of ' + TOTAL;
    progressFill.style.width = ((idx+1) / TOTAL * 100) + '%';
    nextBtn.textContent = idx === TOTAL - 1 ? 'Finish →' : 'Next question →';
    if (!q){
      body.innerHTML =
        '<div class="vp-empty"><h3>Slot ' + (idx+1) + ' of ' + TOTAL + ' — waiting for a published question</h3>' +
        '<p>This slot fills automatically once a question is reviewed and published to learners. ' +
        'Until then it stays empty — no filler question.</p></div>';
      nextBtn.disabled = false;
      return;
    }
    var picked = answers[idx];
    var meta = '<div class="vp-meta"><span>' + esc(q.subject) + '</span><span>' + esc(q.source) + '</span>' +
      '<span>Published to learners</span>' + '</div>';
    var opts = q.options.map(function(opt, i){
      var cls = 'vp-opt', mark = '';
      if (picked !== null){
        if (i === q.answer){ cls += ' correct'; mark = '<span class="mark">Correct</span>'; }
        else if (i === picked){ cls += ' wrong'; mark = '<span class="mark">Your answer</span>'; }
        else cls += ' dim';
        if (i === picked && i === q.answer) mark = '<span class="mark">Your answer · Correct</span>';
      }
      return '<button type="button" class="' + cls + '" data-opt="' + i + '"' +
        (picked !== null ? ' disabled' : '') +
        ' aria-label="Option ' + KEYS[i] + ': ' + esc(opt) + '">' +
        '<span class="key" aria-hidden="true">' + KEYS[i] + '</span><span>' + esc(opt) + '</span>' + mark + '</button>';
    }).join('');
    var feedback = '';
    if (picked !== null){
      var right = picked === q.answer;
      feedback = '<div class="vp-feedback' + (right ? '' : ' bad') + '">' +
        '<h3>' + (right ? 'Correct — recorded.' : 'Not quite — recorded.') + '</h3>' +
        '<p>Your recorded answer: <strong>' + KEYS[picked] + ' · ' + esc(q.options[picked]) + '</strong>' +
        (right ? '.' : ' &nbsp;·&nbsp; Correct answer: <strong>' + KEYS[q.answer] + ' · ' + esc(q.options[q.answer]) + '</strong>.') + '</p>' +
        '<p>' + esc(q.explanation) + '</p>' +
        '<p><span class="concept">Concept: ' + esc(q.concept) + '.</span> In Medretica this same concept ' +
        'links the question, its explanation, your private note and the due review that brings it back.</p></div>';
    }
    body.innerHTML = meta +
      '<p class="vp-q" tabindex="-1">' + esc(q.stem) + '</p>' +
      '<div class="vp-opts" role="group" aria-label="Answer options">' + opts + '</div>' + feedback;
    nextBtn.disabled = picked === null;
    Array.prototype.forEach.call(body.querySelectorAll('.vp-opt'), function(btn){
      btn.addEventListener('click', function(){
        if (answers[idx] !== null) return;
        answers[idx] = parseInt(btn.getAttribute('data-opt'), 10);
        render();
        nextBtn.focus({ preventScroll: true });
      });
    });
  }

  function renderSummary(){
    progressText.textContent = 'Set complete · ' + TOTAL + ' of ' + TOTAL;
    progressFill.style.width = '100%';
    var answered = 0, correct = 0, empty = 0;
    set.forEach(function(q, i){
      if (!q){ empty++; return; }
      if (answers[i] !== null){ answered++; if (answers[i] === q.answer) correct++; }
    });
    body.innerHTML =
      '<div class="vp-summary">' +
      '<p class="big">' + correct + ' of ' + answered + ' answered correctly</p>' +
      '<div class="vp-feedback"><h3>That is the set — honestly counted.</h3>' +
      '<p>' + answered + ' real question' + (answered === 1 ? '' : 's') + ' answered' +
      (empty ? ', and ' + empty + ' of the ' + TOTAL + ' slots still empty until more questions are published to learners' : '') +
      '. This is practice activity only — not a rank, not a mastery score, and nothing here is saved to an account.</p>' +
      '<p>Inside Medretica, each answer stays tied to its concept, your note and a due review.</p></div></div>';
    nextBtn.textContent = 'Practice again ↺';
    nextBtn.disabled = false;
  }

  nextBtn.addEventListener('click', function(){
    if (idx >= TOTAL){ answers = [null,null,null,null,null]; idx = 0; render(); return; }
    if (set[idx] && answers[idx] === null) return;
    idx++; render();
  });
  backBtn.addEventListener('click', function(){ if (idx > 0){ idx--; render(); } });
  function loadPool(shuffle){
    var url = 'https://api.medretica.com/functions/v1/content-api/public/visitor-practice' + (shuffle ? '?shuffle=' + Date.now() : '');
    return fetch(url, { headers: { accept: 'application/json' } })
      .then(function(r){ if (!r.ok) throw new Error('visitor practice ' + r.status); return r.json(); })
      .then(function(data){
        VP_POOL = (Array.isArray(data && data.questions) ? data.questions : []).map(function(q){
          var opts = Array.isArray(q.options) ? q.options : [];
          var answer = opts.findIndex(function(o){ return o && o.optionId === q.answerOptionId; });
          var prov = q.provenance || {};
          var source = [prov.exam, prov.year].filter(Boolean).join(' ') || 'Reviewed pool';
          return { id:q.questionId, subject:q.subject || 'Medretica', source:source,
            concept:q.concept || 'Reviewed concept', stem:q.stem,
            options:opts.map(function(o){ return o.text; }), answer:answer,
            explanation:q.explanation, quality:5, published:true };
        }).filter(function(q){ return q.stem && q.options.length >= 2 && q.answer >= 0 && q.explanation; });
      })
      .catch(function(){ VP_POOL = []; })
      .then(function(){ set = pickSet(); answers = [null,null,null,null,null]; idx = 0; render(); });
  }
  shuffleBtn.addEventListener('click', function(){ loadPool(true); });
  render();
  loadPool(false);
})();
