/* Qorbobo drawn entirely in code: six looks on one rig.
   The face follows one kit (sizes relative to F, the width of the face): kind drooping brows, twinkling eyes
   with smiling lower lids, a cherry nose, rosy cheeks, and a mouth that is never hidden by the moustache.
   Every moving part reads `pose`, so the same drawing is the animation:
     shape (rest m a e i o u f l), open (0..1, loudness), blink, look, lookY, brow, smile, tilt, nod,
     breath, arm (0 down .. 1 raised), wave (radians), sway (beard), glow (staff), zoom, t (seconds).
   Works in the browser and on the server (needs Path2D). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SandiqCharacter = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const W = 720, H = 1280;
  const P2 = () => new (globalThis.Path2D)();
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function lin(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((c, i) => g.addColorStop(Array.isArray(c) ? c[0] : i / (stops.length - 1), Array.isArray(c) ? c[1] : c));
    return g;
  }
  function rad(ctx, x, y, r0, r1, stops) {
    const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
    stops.forEach((c, i) => g.addColorStop(Array.isArray(c) ? c[0] : i / (stops.length - 1), Array.isArray(c) ? c[1] : c));
    return g;
  }
  function glow(ctx, x, y, r, rgb, a) { ctx.fillStyle = rad(ctx, x, y, 0, r, [`rgba(${rgb},${a})`, `rgba(${rgb},0)`]); ctx.fillRect(x - r, y - r, r * 2, r * 2); }
  function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), rot, 0, Math.PI * 2); }
  function rng(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }

  /* a closed outline through points, every segment bulging outwards: clouds, fur, beard edges */
  function cloud(points, bump, closed = true) {
    const p = P2();
    const n = points.length;
    p.moveTo(points[0][0], points[0][1]);
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const a = points[i], b = points[(i + 1) % n];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const k = typeof bump === 'function' ? bump(i) : bump;
      p.quadraticCurveTo(mx + (dy / len) * k, my - (dx / len) * k, b[0], b[1]);
    }
    if (closed) p.closePath();
    return p;
  }
  /* points around an ellipse, from angle a0 to a1 */
  function arcPts(cx, cy, rx, ry, a0, a1, n) {
    const out = [];
    for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
    return out;
  }
  function paint(ctx, L, path, fill, opts = {}) {
    ctx.fillStyle = fill; ctx.fill(path);
    if (L.outline && opts.line !== false) { ctx.lineWidth = opts.lw || L.outline.w; ctx.lineJoin = 'round'; ctx.strokeStyle = L.outline.c; ctx.stroke(path); }
  }

  /* ---------------- mouth shapes ---------------- */
  /* [width, open, round, teeth showing] */
  const SHAPES = {
    rest: [1, 0, 0, 0], m: [0.92, 0, 0, 0], a: [1, 1, 0.15, 1], e: [1.12, 0.55, 0, 1], i: [1.08, 0.32, 0, 1],
    o: [0.66, 0.85, 1, 0], u: [0.5, 0.45, 1, 0], f: [1, 0.2, 0, 1], l: [0.95, 0.5, 0, 1], smile: [1.15, 0.22, 0, 1],
  };
  function mouthState(pose) {
    const s = SHAPES[pose.shape] || SHAPES.rest;
    const loud = pose.open === undefined ? 1 : 0.55 + 0.6 * clamp(pose.open);
    return { w: s[0], o: s[1] * loud, r: s[2], teeth: s[3] };
  }

  /* =================== the six looks =================== */
  const LOOKS = {
    toshkent: {
      F: 270, yTop: 500, beardLen: 1.8, taper: 0.55, shoulder: 305,
      skin: '#F4C9A8', skinShade: '#E3A987', cheek: '238,142,142', nose: ['#F5B09E', '#E59A86', '#C9705F'],
      iris: '#3B2A20', irisLight: '#8A5A36', brow: '#FFFFFF', hair: ['#FFFFFF', '#E3EAF2', '#C9D5E2'],
      coat: ['#3F74C9', '#1E4FA3', '#143A7A'], fur: ['#F7FAFF', '#D6E2F0'], gold: '#E2B23C', goldDark: '#9C7424', silver: '#C9D6E3', red: '#C2283A', turq: '#19A7B8',
      hat: 'boyar', crownH: 0.62, hatColors: ['#3F74C9', '#1E4FA3', '#143A7A'], hatPattern: 'doppi',
      mitten: ['#3F74C9', '#1E4FA3'], staff: 'ice', eyeScale: 1.18, bg: 'toshkent',
    },
    otkritka: {
      F: 290, yTop: 500, beardLen: 1.45, taper: 0.05, shoulder: 300, outline: { c: '#3A2A2A', w: 3.5 }, flat: true,
      skin: '#F7CBA8', skinShade: '#EDB08C', cheek: '240,120,120', nose: ['#F4A28D', '#E8806A', '#D0644F'],
      iris: '#2E1E18', irisLight: '#6B4A36', brow: '#FFFFFF', hair: ['#FFFFFF', '#EEF3F8', '#D3DFEA'],
      coat: ['#E1263F', '#C8102E', '#8E0B20'], fur: ['#FFFFFF', '#DCE6F0'], gold: '#F2C14E', goldDark: '#B5892E', silver: '#DDE6EE', red: '#C8102E', turq: '#2E9C8F',
      hat: 'boyar', crownH: 0.52, hatColors: ['#E1263F', '#C8102E', '#8E0B20'], hatPattern: 'plain',
      mitten: ['#E1263F', '#A80E26'], staff: 'star', eyeScale: 1.2, bg: 'otkritka', faceRx: 0.53, faceRy: 0.46, cheekK: 1.35, baseSmile: 0.35,
    },
    bolajon: {
      F: 340, yTop: 470, beardLen: 0.95, taper: 0, shoulder: 250, round: true, outline: { c: '#2B2D42', w: 4 },
      skin: '#FFD3B5', skinShade: '#F4B596', cheek: '255,154,162', nose: ['#FFB3AA', '#FF8F86', '#E96C64'],
      iris: '#2B2D42', irisLight: '#5C5F8A', brow: '#FFFFFF', hair: ['#FFFFFF', '#EEF3FA', '#D5E0EF'],
      coat: ['#FF6A7C', '#E84A5F', '#C0334A'], fur: ['#FFFFFF', '#DDE6F2'], gold: '#FFD93D', goldDark: '#E0A82E', silver: '#DDE6EE', red: '#E84A5F', turq: '#4D96FF',
      hat: 'round', crownH: 0.5, hatColors: ['#FF6A7C', '#E84A5F', '#C0334A'], hatPattern: 'dots',
      mitten: ['#4D96FF', '#3576D8'], staff: null, eyeScale: 1.35, bg: 'bolajon',
    },
    olov: {
      F: 285, yTop: 505, beardLen: 1.4, taper: 0.25, shoulder: 300,
      skin: '#F3C2A0', skinShade: '#DD9C7A', cheek: '232,110,105', nose: ['#F4A391', '#E0806C', '#BE5D4B'],
      iris: '#3B2418', irisLight: '#9A6236', brow: '#FFF8EE', hair: ['#FFF8EE', '#EBDCC8', '#D3BFA6'],
      coat: ['#D9363E', '#A3121D', '#6E0A14'], fur: ['#FFF6E5', '#E6D3B5'], gold: '#E8B34A', goldDark: '#9C7424', silver: '#E6D3B5', red: '#A3121D', turq: '#2E7D6B',
      hat: 'boyar', crownH: 0.58, hatColors: ['#D9363E', '#A3121D', '#6E0A14'], hatPattern: 'gold',
      mitten: ['#D9363E', '#8A0F1A'], staff: null, eyeScale: 1.15, bg: 'olov', firelight: true, glasses: true, faceRx: 0.52, cheekK: 1.15,
    },
    kumush: {
      F: 252, yTop: 520, beardLen: 2.2, taper: 0.8, shoulder: 290,
      skin: '#F4C9A8', skinShade: '#E2A886', cheek: '236,120,130', nose: ['#F5AE9F', '#E8907E', '#C8705F'],
      iris: '#23384F', irisLight: '#5B88B5', brow: '#FFFFFF', hair: ['#FFFFFF', '#E6F0FA', '#BFD3E6'],
      coat: ['#EEF4FA', '#C9DBEC', '#8FAECB'], fur: ['#FFFFFF', '#CFE0F0'], gold: '#5E95C2', goldDark: '#5E95C2', silver: '#C9E4F5', red: '#5B8CFF', turq: '#9CC9E8',
      hat: 'tall', crownH: 0.95, hatColors: ['#F4F8FC', '#E2ECF6', '#B7CCE0'], hatPattern: 'ice',
      mitten: ['#C9DBEC', '#8FAECB'], staff: 'crystal', eyeScale: 1.15, bg: 'kumush', faceRx: 0.47, faceRy: 0.55, browLen: 1.35, cheekK: 0.85,
    },
    ayaz: {
      F: 270, yTop: 500, beardLen: 1.6, taper: 0.45, shoulder: 305,
      skin: '#EDBE98', skinShade: '#D79A76', cheek: '230,120,110', nose: ['#F0A08C', '#DC8470', '#BD6450'],
      iris: '#2E1E14', irisLight: '#7A5232', brow: '#FFFFFF', hair: ['#FFFFFF', '#E6ECF2', '#C9D3DE'],
      coat: ['#2E64A8', '#1D4E89', '#123562'], fur: ['#F7F4EE', '#D9D0C2'], gold: '#F2B705', goldDark: '#A57D06', silver: '#00AFCA', red: '#C8102E', turq: '#00AFCA',
      hat: 'kazakh', crownH: 0.55, hatColors: ['#2E64A8', '#1D4E89', '#123562'], hatPattern: 'koshkar',
      mitten: ['#7A4A2A', '#5A341C'], staff: 'ice', eyeScale: 1.15, bg: 'ayaz', tache: 'droop', faceRx: 0.52,
    },
  };
  const ORDER = ['toshkent', 'otkritka', 'bolajon', 'olov', 'kumush', 'ayaz'];

  /* =================== backgrounds =================== */
  function snowfall(ctx, t, seed, n, big, alpha = 0.9) {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const x0 = r() * W, sp = 30 + r() * 50, sz = (big ? 4 : 1.5) + r() * (big ? 6 : 3);
      const y = ((r() * H + t * sp) % (H + 40)) - 20, x = x0 + Math.sin(t * 0.8 + i) * 14;
      ctx.fillStyle = `rgba(255,255,255,${alpha * (0.5 + r() * 0.5)})`; ell(ctx, x, y, sz, sz); ctx.fill();
    }
  }
  function stars(ctx, t, seed, n, h) {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = r() * h, s = 0.8 + r() * 2.4, a = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * (1 + r() * 2) + i));
      ctx.fillStyle = `rgba(255,255,240,${a})`;
      if (s > 2.4) { ctx.beginPath(); for (let j = 0; j < 8; j++) { const ang = (j * Math.PI) / 4, rr = j % 2 ? s * 0.5 : s * 2.2; ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); } ctx.fill(); }
      else { ell(ctx, x, y, s * 0.6, s * 0.6); ctx.fill(); }
    }
  }
  function mountains(ctx, base, peaks, col, snow, seed) {
    const r = rng(seed);
    ctx.beginPath(); ctx.moveTo(0, base);
    const pts = [];
    for (const [x, h] of peaks) pts.push([x, base - h]);
    let px = 0, py = base;
    for (const [x, y] of pts) { const mx = (px + x) / 2, my = Math.max(py, y) + 30 + r() * 40; ctx.lineTo(mx, my); ctx.lineTo(x, y); px = x; py = y; }
    ctx.lineTo(W, base); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.fillStyle = col; ctx.fill();
    if (snow) for (const [x, y] of pts) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 34, y + 44); ctx.lineTo(x + 18, y + 40); ctx.lineTo(x + 6, y + 54); ctx.lineTo(x - 8, y + 42); ctx.lineTo(x - 22, y + 50); ctx.lineTo(x - 34, y + 44); ctx.closePath();
      ctx.fillStyle = snow; ctx.fill();
    }
  }
  /* a New Year tree: tiers of branches, lights that twinkle, a star on top */
  function archa(ctx, x, y, h, t, opt = {}) {
    const tiers = 5, w = h * 0.62;
    const greens = opt.greens || ['#1F6B45', '#2A8457', '#145236'];
    for (let i = 0; i < tiers; i++) {
      const ty = y - h + (h * (i + 0.3)) / tiers, tw = (w * (i + 1.4)) / (tiers + 0.4), th = h / tiers + 40;
      ctx.beginPath(); ctx.moveTo(x, ty - 30);
      ctx.quadraticCurveTo(x - tw * 0.3, ty + th * 0.5, x - tw / 2, ty + th);
      for (let k = 0; k <= 6; k++) ctx.quadraticCurveTo(x - tw / 2 + (tw * (k + 0.5)) / 7, ty + th + 14, x - tw / 2 + (tw * (k + 1)) / 7, ty + th);
      ctx.quadraticCurveTo(x + tw * 0.3, ty + th * 0.5, x, ty - 30);
      ctx.fillStyle = lin(ctx, x - tw / 2, 0, x + tw / 2, 0, [greens[1], greens[0], greens[2]]); ctx.fill();
      if (opt.outline) { ctx.lineWidth = opt.outline.w; ctx.strokeStyle = opt.outline.c; ctx.stroke(); }
      if (opt.snow) { ctx.fillStyle = 'rgba(255,255,255,0.9)'; for (let k = 0; k < 7; k++) { ell(ctx, x - tw / 2 + (tw * (k + 0.5)) / 7, ty + th - 2, tw / 16, 6); ctx.fill(); } }
    }
    const r = rng(Math.round(x + y));
    const cols = opt.lights || ['255,90,90', '255,210,90', '90,200,255', '140,255,150'];
    for (let i = 0; i < (opt.n || 26); i++) {
      const fy = 0.18 + r() * 0.8, fx = (r() - 0.5) * w * fy * 0.95;
      const lx = x + fx, ly = y - h + 20 + fy * (h - 10);
      const col = cols[i % cols.length], a = 0.55 + 0.45 * Math.sin(t * 3 + i * 1.9);
      if (opt.balls) { ell(ctx, lx, ly, 9 + r() * 7, 9 + r() * 7); ctx.fillStyle = `rgb(${col})`; ctx.fill(); if (opt.outline) { ctx.lineWidth = 2; ctx.strokeStyle = opt.outline.c; ctx.stroke(); } ell(ctx, lx - 3, ly - 3, 3, 3); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill(); }
      else { glow(ctx, lx, ly, 18, col, 0.55 * a); ell(ctx, lx, ly, 3.5, 3.5); ctx.fillStyle = `rgba(${col},${0.6 + 0.4 * a})`; ctx.fill(); }
    }
    const sy = y - h - 22, ss = 24 + Math.sin(t * 2) * 2;
    glow(ctx, x, sy, 70, '255,220,120', 0.5);
    ctx.beginPath(); for (let j = 0; j < 10; j++) { const ang = -Math.PI / 2 + (j * Math.PI) / 5, rr = j % 2 ? ss * 0.42 : ss; ctx.lineTo(x + Math.cos(ang) * rr, sy + Math.sin(ang) * rr); } ctx.closePath();
    ctx.fillStyle = '#FFD45A'; ctx.fill(); if (opt.outline) { ctx.lineWidth = 2.5; ctx.strokeStyle = opt.outline.c; ctx.stroke(); }
  }

  const BG = {
    /* Tashkent at night: snowy Chimgan behind, a tiled dome, the big archa on the square */
    toshkent(ctx, t) {
      ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#0B1F4A'], [0.55, '#24508F'], [1, '#3A66A8']]); ctx.fillRect(0, 0, W, H);
      glow(ctx, 360, 780, 520, '255,190,120', 0.18);
      stars(ctx, t, 7, 90, 560);
      mountains(ctx, 760, [[60, 250], [210, 330], [330, 270], [470, 360], [610, 280], [720, 320]], '#6F8FB8', '#DCE8F5', 3);
      mountains(ctx, 830, [[0, 120], [150, 170], [300, 120], [460, 190], [600, 140], [720, 170]], '#3E5F93', '#C9D9EE', 9);
      /* city: houses with warm windows, a turquoise dome and a minaret */
      const r = rng(12);
      for (let i = 0; i < 12; i++) {
        const x = i * 64 - 10, h = 60 + r() * 90, y = 900 - h;
        ctx.fillStyle = '#1C2F5C'; ctx.fillRect(x, y, 58, h + 400);
        for (let wy = y + 14; wy < 900; wy += 24) for (let wx = x + 8; wx < x + 50; wx += 16) if (r() < 0.55) { ctx.fillStyle = `rgba(255,${190 + r() * 40},${90 + r() * 60},0.9)`; ctx.fillRect(wx, wy, 8, 11); }
      }
      const dome = (x, y, s) => {
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        ctx.fillStyle = '#1F3C88'; ctx.fillRect(-70, -40, 140, 140);
        ctx.fillStyle = '#E9D9B8'; ctx.fillRect(-80, -50, 160, 16);
        ctx.beginPath(); ctx.moveTo(-74, -50); ctx.bezierCurveTo(-96, -150, -30, -200, 0, -228); ctx.bezierCurveTo(30, -200, 96, -150, 74, -50); ctx.closePath();
        ctx.fillStyle = lin(ctx, -74, 0, 74, 0, ['#0E7E8C', '#3CC6D6', '#1AA3B5', '#0B6A76']); ctx.fill();
        ctx.save(); ctx.clip(); ctx.strokeStyle = 'rgba(8,80,92,0.6)'; ctx.lineWidth = 4;
        for (let k = -4; k <= 4; k++) { ctx.beginPath(); ctx.moveTo(k * 18, -50); ctx.quadraticCurveTo(k * 16, -150, 0, -228); ctx.stroke(); }
        ctx.restore();
        ctx.fillStyle = '#E2B23C'; ctx.fillRect(-3, -262, 6, 36); ell(ctx, 0, -262, 7, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,200,120,0.9)'; ctx.beginPath(); ctx.roundRect(-16, 20, 32, 60, [16, 16, 0, 0]); ctx.fill();
        ctx.restore();
      };
      const minaret = (x, y, s) => {
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        ctx.fillStyle = lin(ctx, -22, 0, 22, 0, ['#B79A70', '#E2C99C', '#A88A60']); ctx.beginPath(); ctx.moveTo(-24, 0); ctx.lineTo(-16, -300); ctx.lineTo(16, -300); ctx.lineTo(24, 0); ctx.fill();
        ctx.fillStyle = '#1AA3B5'; for (let k = 0; k < 4; k++) ctx.fillRect(-21 + k * 1.5, -60 - k * 70, 42 - k * 3, 12);
        ctx.fillStyle = '#E9D9B8'; ctx.fillRect(-30, -320, 60, 22); ctx.fillStyle = '#1AA3B5'; ell(ctx, 0, -330, 18, 16); ctx.fill();
        ctx.restore();
      };
      minaret(560, 900, 0.9); dome(650, 900, 0.95);
      glow(ctx, 360, 900, 360, '255,200,120', 0.25);
      archa(ctx, 120, 1000, 560, t, { n: 30 });
      ctx.fillStyle = lin(ctx, 0, 930, 0, H, ['#DCE8F5', '#B9CDE8']); ctx.fillRect(0, 960, W, H);
      snowfall(ctx, t, 21, 60, false, 0.8);
    },
    /* a Soviet-postcard winter forest in daylight */
    otkritka(ctx, t, L) {
      const o = L.outline;
      ctx.fillStyle = lin(ctx, 0, 0, 0, 900, ['#9FD3F0', '#E8F6FF']); ctx.fillRect(0, 0, W, H);
      glow(ctx, 600, 160, 260, '255,250,220', 0.7);
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.moveTo(0, 760); ctx.bezierCurveTo(200, 690, 420, 780, 720, 700); ctx.lineTo(720, H); ctx.lineTo(0, H); ctx.fill();
      ctx.fillStyle = '#B9D7EE'; ctx.beginPath(); ctx.moveTo(0, 800); ctx.bezierCurveTo(260, 770, 460, 840, 720, 790); ctx.lineTo(720, 820); ctx.bezierCurveTo(460, 860, 260, 800, 0, 830); ctx.fill();
      const spruce = (x, y, h) => {
        for (let i = 0; i < 4; i++) {
          const ty = y - h + (h * i) / 4, tw = (h * 0.5 * (i + 1.3)) / 4.3;
          ctx.beginPath(); ctx.moveTo(x, ty - 20); ctx.lineTo(x + tw / 2, ty + h / 4 + 10); ctx.lineTo(x - tw / 2, ty + h / 4 + 10); ctx.closePath();
          ctx.fillStyle = '#2E6B3F'; ctx.fill(); ctx.lineWidth = o.w; ctx.strokeStyle = o.c; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x, ty - 14); ctx.lineTo(x + tw * 0.32, ty + h / 8); ctx.quadraticCurveTo(x, ty + h / 6, x - tw * 0.32, ty + h / 8); ctx.closePath(); ctx.fillStyle = '#FFFFFF'; ctx.fill();
        }
      };
      spruce(60, 820, 380); spruce(660, 780, 420); spruce(170, 760, 240); spruce(560, 730, 260);
      archa(ctx, 600, 1060, 420, t, { balls: true, outline: o, snow: true, n: 18, greens: ['#2E6B3F', '#3C8550', '#24563A'], lights: ['226,38,63', '242,193,78', '79,163,247', '255,255,255'] });
      /* snowman */
      const sm = P2(); sm.ellipse(90, 1130, 70, 66, 0, 0, Math.PI * 2); sm.ellipse(90, 1030, 52, 50, 0, 0, Math.PI * 2); sm.ellipse(90, 950, 38, 36, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF'; ctx.fill(sm); ctx.lineWidth = o.w; ctx.strokeStyle = o.c; ctx.stroke(sm);
      ctx.fillStyle = '#2E2A2A'; ell(ctx, 78, 942, 4, 4); ctx.fill(); ell(ctx, 102, 942, 4, 4); ctx.fill();
      ctx.fillStyle = '#F08A24'; ctx.beginPath(); ctx.moveTo(90, 950); ctx.lineTo(126, 958); ctx.lineTo(90, 960); ctx.fill();
      ctx.fillStyle = '#C8102E'; ctx.beginPath(); ctx.roundRect(50, 902, 80, 18, 8); ctx.fill(); ctx.stroke();
      /* little birds */
      const bird = (x, y) => { ell(ctx, x, y, 16, 13); ctx.fillStyle = '#F2C14E'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = o.c; ctx.stroke(); ell(ctx, x - 6, y - 10, 9, 8); ctx.fillStyle = '#2F4A7A'; ctx.fill(); ctx.stroke(); ell(ctx, x - 9, y - 11, 2, 2); ctx.fillStyle = '#FFFFFF'; ctx.fill(); };
      bird(632, 520 + Math.sin(t * 6) * 2); bird(98, 600);
      snowfall(ctx, t, 31, 50, true, 0.9);
    },
    /* the kindergarten hall on New Year day */
    bolajon(ctx, t, L, pose) {
      const o = L.outline;
      ctx.fillStyle = '#FFE8B5'; ctx.fillRect(0, 0, W, H);
      for (let x = 0; x < W; x += 60) { ctx.fillStyle = 'rgba(255,214,140,0.45)'; ctx.fillRect(x, 0, 30, 900); }
      ctx.fillStyle = '#E9B872'; ctx.fillRect(0, 900, W, H); ctx.fillStyle = 'rgba(160,100,40,0.25)'; for (let y = 920; y < H; y += 40) ctx.fillRect(0, y, W, 4);
      const r = rng(5);
      for (let i = 0; i < 9; i++) {
        const x = 40 + r() * 640, y = 160 + r() * 560, s = 16 + r() * 18;
        ctx.save(); ctx.translate(x, y); ctx.rotate(t * 0.2 + i); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 5; ctx.lineCap = 'round';
        for (let k = 0; k < 6; k++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s); ctx.moveTo(0, -s * 0.55); ctx.lineTo(s * 0.35, -s * 0.85); ctx.moveTo(0, -s * 0.55); ctx.lineTo(-s * 0.35, -s * 0.85); ctx.stroke(); }
        ctx.restore();
      }
      const cols = ['#FF6B6B', '#FFD93D', '#6BCB77', '#4D96FF'];
      for (const [y0, sag] of [[24, 40]]) {
        ctx.beginPath(); ctx.moveTo(-10, y0); ctx.quadraticCurveTo(W / 2, y0 + sag * 2, W + 10, y0); ctx.lineWidth = 3; ctx.strokeStyle = '#8A5A2B'; ctx.stroke();
        for (let i = 0; i < 12; i++) {
          const u = (i + 0.5) / 12, x = lerp(-10, W + 10, u), y = y0 + 4 * sag * u * (1 - u) + 2;
          ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 2 + i) * 0.08);
          ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(22, 0); ctx.lineTo(0, 46); ctx.closePath(); ctx.fillStyle = cols[i % 4]; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = o.c; ctx.stroke();
          ctx.restore();
        }
      }
      const text = { uz: 'Yangi yil muborak!', ru: 'С Новым годом!', en: 'Happy New Year!' }[(pose && pose.lang) || 'uz'];
      ctx.save(); ctx.translate(360, 196);
      ctx.beginPath(); ctx.roundRect(-210, -36, 420, 72, 20); ctx.fillStyle = '#4D96FF'; ctx.fill(); ctx.lineWidth = o.w; ctx.strokeStyle = o.c; ctx.stroke();
      ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 42px ${(pose && pose.fontHand) || 'Caveat'}`; ctx.fillText(text, 0, 4);
      ctx.restore();
      archa(ctx, 600, 1060, 600, t, { balls: true, outline: o, n: 22, greens: ['#2FA35B', '#43BC6E', '#23844A'], lights: ['255,107,107', '255,217,61', '77,150,255', '255,255,255'] });
      const gift = (x, y, w, h, c, rib) => { const g = P2(); g.roundRect(x - w / 2, y - h, w, h, 8); ctx.fillStyle = c; ctx.fill(g); ctx.lineWidth = o.w; ctx.strokeStyle = o.c; ctx.stroke(g); ctx.fillStyle = rib; ctx.fillRect(x - 7, y - h, 14, h); ctx.fillRect(x - w / 2, y - h * 0.55, w, 12); ell(ctx, x - 14, y - h - 8, 14, 9, -0.4); ctx.fill(); ell(ctx, x + 14, y - h - 8, 14, 9, 0.4); ctx.fill(); };
      gift(560, 1130, 110, 90, '#FF6B6B', '#FFD93D'); gift(680, 1150, 90, 110, '#6BCB77', '#FF6B6B'); gift(80, 1150, 100, 80, '#FFD93D', '#4D96FF');
    },
    /* by the fireplace at home */
    olov(ctx, t) {
      ctx.fillStyle = lin(ctx, 0, 0, 0, H, ['#3A1F1A', '#4A2A22', '#2A1512']); ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(232,179,74,0.10)';
      for (let y = 30; y < 900; y += 70) for (let x = (y / 70) % 2 ? 35 : 0; x < W; x += 70) { ell(ctx, x, y, 8, 8); ctx.fill(); }
      ctx.save(); ctx.beginPath(); ctx.roundRect(470, 140, 210, 330, [100, 100, 6, 6]); ctx.fillStyle = lin(ctx, 0, 140, 0, 470, ['#2B4677', '#5C7FB5']); ctx.fill(); ctx.clip();
      snowfall(ctx, t, 41, 30, false, 0.9); ctx.restore();
      ctx.lineWidth = 12; ctx.strokeStyle = '#5A3420'; ctx.beginPath(); ctx.roundRect(470, 140, 210, 330, [100, 100, 6, 6]); ctx.stroke();
      ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(575, 145); ctx.lineTo(575, 470); ctx.moveTo(475, 320); ctx.lineTo(675, 320); ctx.stroke();
      ctx.fillStyle = '#7A4A36'; ctx.fillRect(-20, 560, 230, 520); ctx.fillStyle = '#5E3828'; ctx.fillRect(-30, 540, 260, 34);
      ctx.fillStyle = '#1A0D0A'; ctx.beginPath(); ctx.roundRect(20, 700, 150, 300, [70, 70, 0, 0]); ctx.fill();
      for (let i = 0; i < 5; i++) {
        const fx = 50 + i * 22, fh = 120 + Math.sin(t * 9 + i * 2.1) * 22 + Math.sin(t * 5.3 + i) * 12;
        ctx.beginPath(); ctx.moveTo(fx - 26, 990); ctx.quadraticCurveTo(fx - 30, 990 - fh * 0.6, fx + Math.sin(t * 7 + i) * 10, 990 - fh); ctx.quadraticCurveTo(fx + 30, 990 - fh * 0.5, fx + 26, 990); ctx.closePath();
        ctx.fillStyle = lin(ctx, 0, 990 - fh, 0, 990, ['rgba(255,230,120,0.95)', 'rgba(255,140,40,0.95)', 'rgba(200,50,20,0.95)']); ctx.fill();
      }
      ctx.fillStyle = '#4A2A1A'; ctx.beginPath(); ctx.roundRect(36, 984, 120, 20, 8); ctx.fill();
      for (const x of [40, 110, 180]) { ctx.fillStyle = '#FFF3DC'; ctx.fillRect(x - 7, 500, 14, 42); glow(ctx, x, 490, 40, '255,200,110', 0.6 + 0.2 * Math.sin(t * 8 + x)); ell(ctx, x, 492, 4, 9); ctx.fillStyle = '#FFD27A'; ctx.fill(); }
      archa(ctx, 640, 1000, 420, t, { n: 22 });
      ctx.fillStyle = lin(ctx, 120, 0, 600, 0, ['#2E5A3E', '#3E7A54', '#244A32']);
      ctx.beginPath(); ctx.roundRect(130, 560, 460, 720, [200, 200, 30, 30]); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; for (let k = 0; k < 6; k++) { ell(ctx, 200 + k * 64, 640 + (k % 2) * 30, 6, 6); ctx.fill(); }
      glow(ctx, 60, 900, 760, '255,150,60', 0.35);
    },
    /* the silver ice palace under the northern lights */
    kumush(ctx, t) {
      ctx.fillStyle = lin(ctx, 0, 0, 0, H, ['#06132B', '#0B2147', '#16386A']); ctx.fillRect(0, 0, W, H);
      stars(ctx, t, 3, 110, 700);
      const bands = [['27,231,165', 230, 0], ['91,140,255', 300, 1.7], ['178,107,255', 380, 3.1]];
      for (const [col, y0, ph] of bands) {
        for (let k = 0; k < 3; k++) {
          ctx.beginPath(); ctx.moveTo(-20, y0 + k * 18);
          for (let x = -20; x <= W + 20; x += 40) ctx.lineTo(x, y0 + k * 18 + Math.sin(x / 120 + t * 0.6 + ph) * 60 + Math.sin(x / 47 + t + ph) * 14);
          ctx.lineWidth = 60 - k * 16; ctx.strokeStyle = `rgba(${col},${0.16 - k * 0.04})`; ctx.lineCap = 'round'; ctx.stroke();
        }
      }
      mountains(ctx, 860, [[40, 160], [200, 230], [360, 180], [540, 250], [700, 190]], '#2C4C7E', '#CFE3F7', 4);
      const tower = (x, base, w, h, roof) => {
        ctx.fillStyle = lin(ctx, x - w / 2, 0, x + w / 2, 0, ['#7FB9E6', '#CFEFFF', '#A9E1FF', '#6FA6D6']); ctx.fillRect(x - w / 2, base - h, w, h);
        ctx.beginPath(); ctx.moveTo(x - w / 2 - 8, base - h); ctx.quadraticCurveTo(x - w / 2, base - h - roof * 0.6, x, base - h - roof); ctx.quadraticCurveTo(x + w / 2, base - h - roof * 0.6, x + w / 2 + 8, base - h); ctx.closePath();
        ctx.fillStyle = lin(ctx, x - w / 2, 0, x + w / 2, 0, ['#9CC9E8', '#EAF8FF', '#7FB2DA']); ctx.fill();
        ctx.fillStyle = 'rgba(255,230,160,0.85)'; for (let wy = base - h + 30; wy < base - 30; wy += 60) { ctx.beginPath(); ctx.roundRect(x - 8, wy, 16, 30, [8, 8, 0, 0]); ctx.fill(); }
        glow(ctx, x, base - h - roof, 30, '200,240,255', 0.6);
      };
      tower(90, 930, 70, 300, 120); tower(190, 930, 90, 380, 150); tower(560, 930, 90, 360, 140); tower(660, 930, 70, 280, 110);
      ctx.fillStyle = lin(ctx, 0, 900, 0, H, ['#BFD6EE', '#7F9FC4']); ctx.fillRect(0, 920, W, H);
      const r = rng(8);
      for (let i = 0; i < 40; i++) { const x = r() * W, y = r() * 1000, a = 0.5 + 0.5 * Math.sin(t * 4 + i * 2.3); ctx.fillStyle = `rgba(220,245,255,${a})`; ctx.beginPath(); for (let j = 0; j < 8; j++) { const ang = (j * Math.PI) / 4, rr = j % 2 ? 1.2 : 5; ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); } ctx.fill(); }
      snowfall(ctx, t, 51, 40, false, 0.8);
    },
    /* the snowy steppe: a yurt with a glowing door, the mountains, horses */
    ayaz(ctx, t) {
      ctx.fillStyle = lin(ctx, 0, 0, 0, H, ['#0A1838', '#1B3466', '#2F5590']); ctx.fillRect(0, 0, W, H);
      stars(ctx, t, 19, 100, 640);
      glow(ctx, 560, 180, 90, '255,248,225', 0.4); ell(ctx, 560, 180, 46, 46); ctx.fillStyle = '#FFF6DC'; ctx.fill();
      mountains(ctx, 800, [[30, 220], [180, 300], [330, 240], [480, 330], [640, 260], [720, 290]], '#5A7BB0', '#E4EEF9', 6);
      ctx.fillStyle = lin(ctx, 0, 780, 0, H, ['#E6EEF8', '#BCCDE4']); ctx.beginPath(); ctx.moveTo(0, 820); ctx.quadraticCurveTo(360, 790, 720, 820); ctx.lineTo(720, H); ctx.lineTo(0, H); ctx.fill();
      const yx = 600, yb = 960;
      ctx.fillStyle = '#EFE6D6'; ctx.beginPath(); ctx.moveTo(yx - 120, yb); ctx.lineTo(yx - 120, yb - 110); ctx.quadraticCurveTo(yx, yb - 230, yx + 120, yb - 110); ctx.lineTo(yx + 120, yb); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#C8102E'; ctx.fillRect(yx - 120, yb - 110, 240, 26);
      ctx.fillStyle = '#FFFFFF'; for (let k = 0; k < 6; k++) { const x = yx - 100 + k * 40; ctx.beginPath(); ctx.moveTo(x, yb - 86); ctx.quadraticCurveTo(x - 10, yb - 104, x, yb - 106); ctx.quadraticCurveTo(x + 10, yb - 104, x, yb - 86); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,190,90,0.95)'; ctx.beginPath(); ctx.roundRect(yx - 26, yb - 76, 52, 76, [6, 6, 0, 0]); ctx.fill();
      glow(ctx, yx, yb - 40, 120, '255,180,80', 0.45);
      for (let k = 0; k < 4; k++) { const sy = yb - 230 - k * 30 - ((t * 20) % 30); ctx.fillStyle = `rgba(230,236,245,${0.25 - k * 0.05})`; ell(ctx, yx + Math.sin(t + k) * 10, sy, 16 + k * 6, 12 + k * 4); ctx.fill(); }
      const horse = (x, y, s, d) => {
        ctx.save(); ctx.translate(x, y); ctx.scale(s * d, s); ctx.fillStyle = '#1B2C50';
        ell(ctx, 0, 0, 40, 18); ctx.fill(); ctx.beginPath(); ctx.moveTo(28, -8); ctx.lineTo(52, -40); ctx.lineTo(64, -34); ctx.lineTo(40, 4); ctx.fill();
        ell(ctx, 60, -38, 12, 7, 0.4); ctx.fill(); for (const lx of [-28, -14, 18, 30]) ctx.fillRect(lx, 10, 6, 34);
        ctx.restore();
      };
      horse(120, 870, 0.7, 1); horse(200, 880, 0.6, -1);
      archa(ctx, 90, 1060, 470, t, { n: 24, snow: true });
      snowfall(ctx, t, 61, 50, false, 0.85);
    },
  };

  /* =================== figure =================== */
  function geom(L) {
    const F = L.F, cx = W / 2, top = L.yTop;
    return { F, cx, top, x: (k) => cx + k * F, y: (k) => top + k * F };
  }

  function body(ctx, L, g, pose) {
    const { F, cx } = g;
    const sy = g.y(1.12), S = L.shoulder;
    const coat = P2();
    if (L.round) {
      coat.moveTo(cx - S - 40, H + 10); coat.bezierCurveTo(cx - S - 60, sy + 200, cx - S * 0.6, sy, cx, sy - 20); coat.bezierCurveTo(cx + S * 0.6, sy, cx + S + 60, sy + 200, cx + S + 40, H + 10); coat.closePath();
    } else {
      coat.moveTo(cx - S - 30, H + 10); coat.lineTo(cx - S - 10, sy + 150); coat.bezierCurveTo(cx - S + 10, sy + 40, cx - S * 0.55, sy, cx - F * 0.3, sy - 10);
      coat.lineTo(cx + F * 0.3, sy - 10); coat.bezierCurveTo(cx + S * 0.55, sy, cx + S - 10, sy + 40, cx + S + 10, sy + 150); coat.lineTo(cx + S + 30, H + 10); coat.closePath();
    }
    paint(ctx, L, coat, L.flat ? L.coat[1] : lin(ctx, 0, sy, 0, H, [L.coat[0], L.coat[1], L.coat[2]]));
    ctx.save(); ctx.clip(coat);
    if (!L.flat) { glow(ctx, cx - S * 0.6, sy + 160, 300, '255,255,255', 0.16); glow(ctx, cx + S * 0.8, sy + 300, 300, '0,0,30', 0.35); }
    ctx.fillStyle = L.fur[1]; ctx.fillRect(cx - 44, sy, 88, H - sy);
    ctx.fillStyle = L.fur[0]; ctx.fillRect(cx - 38, sy, 76, H - sy);
    const orn = L.hatPattern;
    if (orn === 'doppi' || orn === 'gold') {
      for (const side of [-1, 1]) {
        const ox = cx + side * (S * 0.62), oy = sy + 230;
        ctx.save(); ctx.translate(ox, oy);
        for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ell(ctx, 0, -26, 10, 20); ctx.fillStyle = k % 2 ? L.gold : (orn === 'doppi' ? L.silver : '#FFF3DC'); ctx.fill(); }
        ell(ctx, 0, 0, 13, 13); ctx.fillStyle = L.gold; ctx.fill(); ell(ctx, 0, 0, 6, 6); ctx.fillStyle = orn === 'doppi' ? L.red : '#FFF3DC'; ctx.fill();
        ctx.restore();
        for (let j = 0; j < 3; j++) {
          ctx.save(); ctx.translate(ox + side * 6, oy + 80 + j * 70); ctx.rotate(side * 0.3);
          ctx.beginPath(); ctx.moveTo(0, -22); ctx.bezierCurveTo(18, -16, 18, 14, 0, 22); ctx.bezierCurveTo(-8, 10, -14, 0, -10, -10); ctx.bezierCurveTo(-8, -18, -4, -22, 0, -22); ctx.closePath();
          ctx.fillStyle = L.gold; ctx.fill(); ell(ctx, 1, 2, 5, 8); ctx.fillStyle = orn === 'doppi' ? L.turq : L.red; ctx.fill();
          ctx.restore();
        }
      }
      ctx.beginPath(); for (let x = 0; x <= W; x += 30) ctx.lineTo(x, H - 40 + ((x / 30) % 2 ? -14 : 14)); ctx.lineWidth = 10; ctx.strokeStyle = L.turq; ctx.stroke();
    } else if (orn === 'ice') {
      ctx.strokeStyle = L.gold; ctx.lineWidth = 3;
      for (const side of [-1, 1]) for (let j = 0; j < 4; j++) {
        ctx.save(); ctx.translate(cx + side * (S * 0.55), sy + 160 + j * 90);
        for (let k = 0; k < 6; k++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -24); ctx.moveTo(0, -14); ctx.lineTo(8, -20); ctx.moveTo(0, -14); ctx.lineTo(-8, -20); ctx.stroke(); }
        ctx.restore();
      }
    } else if (orn === 'koshkar') {
      ctx.fillStyle = L.turq; ctx.fillRect(cx - S * 0.95, sy + 120, 70, H); ctx.fillRect(cx + S * 0.95 - 70, sy + 120, 70, H);
      for (const side of [-1, 1]) for (let j = 0; j < 5; j++) {
        ctx.save(); ctx.translate(cx + side * (S * 0.95 - 35), sy + 170 + j * 80); ctx.strokeStyle = L.gold; ctx.lineWidth = 6; ctx.lineCap = 'round';
        for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 10); ctx.bezierCurveTo(d * 4, -10, d * 26, -20, d * 22, -2); ctx.bezierCurveTo(d * 20, 6, d * 12, 4, d * 12, -2); ctx.stroke(); }
        ctx.restore();
      }
    } else if (orn === 'dots') {
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; const r = rng(2);
      for (let i = 0; i < 18; i++) { ell(ctx, cx - S + r() * S * 2, sy + 60 + r() * 400, 9, 9); ctx.fill(); }
    }
    const beltY = L.round ? sy + 250 : sy + 330;
    ctx.fillStyle = L.gold; ctx.fillRect(0, beltY, W, 34); ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(0, beltY + 28, W, 6);
    ctx.restore();
    const kx = cx + F * 0.55, ky = beltY + 17;
    ctx.fillStyle = L.gold; ell(ctx, kx, ky, 22, 18); ctx.fill();
    for (const d of [-14, 0, 14]) { ctx.beginPath(); ctx.moveTo(kx + d * 0.5, ky + 10); ctx.lineTo(kx + d, ky + 90 + Math.sin((pose.t || 0) * 2 + d) * 4); ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.strokeStyle = L.goldDark; ctx.stroke(); }
    const collar = cloud(arcPts(cx, sy + 4, F * 0.85, 46, Math.PI, Math.PI * 2, 14).concat(arcPts(cx, sy + 30, F * 0.85, 30, 0, Math.PI, 10)), 9);
    paint(ctx, L, collar, L.fur[1]);
    ctx.save(); ctx.translate(0, -6); ctx.fillStyle = L.fur[0]; ctx.fill(collar); ctx.restore();
  }

  function mitten(ctx, L, x, y, s, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
    const m = P2(); m.ellipse(0, 0, 44, 54, 0, 0, Math.PI * 2); m.ellipse(-40, 8, 16, 28, -0.6, 0, Math.PI * 2);
    paint(ctx, L, m, L.flat ? L.mitten[0] : lin(ctx, -40, -50, 40, 50, [L.mitten[0], L.mitten[1]]));
    if (!L.flat) { ell(ctx, -10, -22, 14, 9, -0.4); ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill(); }
    ctx.restore();
  }
  function cuff(ctx, L, x, y, w, rot) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    const c = cloud(arcPts(0, 0, w, 20, Math.PI, Math.PI * 2, 8).concat(arcPts(0, 4, w, 18, 0, Math.PI, 6)), 7);
    paint(ctx, L, c, L.fur[0]);
    ctx.restore();
  }

  function staff(ctx, L, x, yTopStaff, pose) {
    if (!L.staff) return;
    const t = pose.t || 0, gl = clamp(pose.glow || 0);
    ctx.save();
    const shaft = P2(); shaft.roundRect(x - 11, yTopStaff, 22, H - yTopStaff + 20, 10);
    paint(ctx, L, shaft, lin(ctx, x - 11, 0, x + 11, 0, ['#8FA3B8', '#F2F7FC', '#A9BCD0', '#6F8399']));
    ctx.save(); ctx.clip(shaft); ctx.strokeStyle = 'rgba(90,110,140,0.55)'; ctx.lineWidth = 4;
    for (let y = yTopStaff; y < H; y += 26) { ctx.beginPath(); ctx.moveTo(x - 12, y); ctx.lineTo(x + 12, y + 18); ctx.stroke(); }
    ctx.restore();
    const cy = yTopStaff - 34;
    if (L.staff === 'star') {
      glow(ctx, x, cy, 90 + gl * 60, '255,220,120', 0.4 + gl * 0.4);
      ctx.beginPath(); for (let j = 0; j < 10; j++) { const a = -Math.PI / 2 + (j * Math.PI) / 5, rr = j % 2 ? 18 : 44; ctx.lineTo(x + Math.cos(a) * rr, cy + Math.sin(a) * rr); } ctx.closePath();
      ctx.fillStyle = '#FFD45A'; ctx.fill(); if (L.outline) { ctx.lineWidth = 3; ctx.strokeStyle = L.outline.c; ctx.stroke(); }
    } else {
      glow(ctx, x, cy, 100 + gl * 90, L.staff === 'crystal' ? '190,240,255' : '170,230,255', 0.45 + gl * 0.45);
      ell(ctx, x, cy, 38, 38); ctx.fillStyle = rad(ctx, x - 12, cy - 12, 2, 44, ['#FFFFFF', '#CFF3FF', '#7FC6E8']); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse(x, cy, 38, 12 + k * 10, t * 0.6 + k, 0, Math.PI * 2); ctx.stroke(); }
      const r = rng(4);
      for (let i = 0; i < 8; i++) { const a = r() * Math.PI * 2 + t * (0.5 + r()), d = 52 + r() * 30 + gl * 20; const sx = x + Math.cos(a) * d, sy = cy + Math.sin(a) * d; const al = 0.4 + 0.6 * Math.abs(Math.sin(t * 3 + i)); ctx.fillStyle = `rgba(255,255,255,${al})`; ctx.beginPath(); for (let j = 0; j < 8; j++) { const ang = (j * Math.PI) / 4, rr = j % 2 ? 1.5 : 6; ctx.lineTo(sx + Math.cos(ang) * rr, sy + Math.sin(ang) * rr); } ctx.fill(); }
    }
    ctx.restore();
  }

  /* the beard: from the cheek line down, scalloped edge, three tones, locks that flow outwards */
  function beard(ctx, L, g, pose) {
    const { F, cx } = g;
    const yC = g.y(0.6), len = L.beardLen * F, half = (L.round ? 0.62 : 0.66) * F, taper = L.taper;
    const sway = (pose.sway || 0) * 18;
    const side = (s) => {
      const out = [];
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const u = i / n, yy = yC + u * len * 0.82;
        const wv = L.round ? Math.sin(Math.min(1, 0.35 + u * 0.9) * Math.PI) * 0.18 + 0.86 : 1 - taper * Math.pow(u, 1.6) * 0.62 + (u < 0.3 ? -0.12 * (0.3 - u) / 0.3 : 0);
        out.push([cx + s * half * wv + sway * u * u, yy]);
      }
      return out;
    };
    const left = side(-1), right = side(1).reverse();
    const lb = left[left.length - 1], rb = right[0];
    const bottom = [];
    const nb = 6;
    for (let i = 1; i < nb; i++) {
      const u = i / nb;
      bottom.push([lerp(lb[0], rb[0], u) + sway, lb[1] + Math.sin(u * Math.PI) * (len * 0.18 + (L.round ? 0 : taper * len * 0.12))]);
    }
    const topEdge = [[cx + 0.3 * F, g.y(0.74)], [cx + 0.14 * F, g.y(0.8)], [cx - 0.14 * F, g.y(0.8)], [cx - 0.3 * F, g.y(0.74)]];
    const pts = [...left, ...bottom, ...right, ...topEdge];
    const nOut = left.length + bottom.length + right.length;
    const path = cloud(pts, (i) => (i < nOut - 1 ? -(L.round ? 22 : 16) : -4));
    ctx.save(); ctx.translate(10, 16); ctx.fillStyle = 'rgba(10,15,40,0.22)'; ctx.fill(path); ctx.restore();
    paint(ctx, L, path, L.flat ? L.hair[0] : lin(ctx, 0, yC, 0, yC + len, [L.hair[0], L.hair[0], L.hair[1], L.hair[2]]));
    ctx.save(); ctx.clip(path);
    if (!L.flat) {
      const r = rng(21);
      const count = L.round ? 7 : 12;
      for (let i = 0; i < count; i++) {
        const u = (i + 0.5) / count - 0.5, dx = u * 2 * half;
        const x0 = cx + dx * 0.55, y0 = g.y(0.84) + Math.abs(u) * 40 + r() * 30;
        const x1 = cx + dx * (1 - taper * 0.45) + sway, y1 = yC + len * (0.95 - Math.abs(u) * 0.35) - r() * 50;
        const bend = (r() - 0.5) * 60;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.bezierCurveTo(x0 + bend, y0 + (y1 - y0) * 0.35, x1 - bend, y1 - (y1 - y0) * 0.35, x1, y1);
        ctx.lineWidth = 12 + r() * 10; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(140,160,195,0.2)'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x0 + 8, y0 + 4); ctx.bezierCurveTo(x0 + bend + 8, y0 + (y1 - y0) * 0.35, x1 - bend + 8, y1 - (y1 - y0) * 0.35, x1 + 8, y1 - 8);
        ctx.lineWidth = 3 + r() * 4; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
      }
      glow(ctx, cx - half * 0.4, yC + len * 0.3, half * 1.1, '255,255,255', 0.55);
      glow(ctx, cx + half * 0.6, yC + len * 0.75, half * 1.2, '90,110,150', 0.25);
      glow(ctx, cx, g.y(0.86), F * 0.5, '110,125,160', 0.35);
      if (L.firelight) glow(ctx, cx - half * 1.3, yC + len * 0.5, half * 1.2, '255,150,70', 0.35);
    } else {
      ctx.strokeStyle = L.hair[2]; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(cx + i * half * 0.32, g.y(0.95)); ctx.quadraticCurveTo(cx + i * half * 0.42, yC + len * 0.6, cx + i * half * 0.36, yC + len * 0.85); ctx.stroke(); }
    }
    ctx.restore();
  }

  function moustache(ctx, L, g, pose, st) {
    const { F, cx } = g;
    const lift = st.o * 0.025 * F + (pose.smile || 0) * 0.015 * F;
    const y0 = g.y(0.69) - lift;
    for (const s of [-1, 1]) {
      const m = P2();
      m.moveTo(cx, y0);
      if (L.tache === 'droop') {
        m.bezierCurveTo(cx + s * 0.12 * F, y0 - 0.08 * F, cx + s * 0.32 * F, y0 - 0.04 * F, cx + s * 0.4 * F, y0 + 0.1 * F);
        m.bezierCurveTo(cx + s * 0.44 * F, y0 + 0.2 * F, cx + s * 0.42 * F, y0 + 0.3 * F, cx + s * 0.36 * F, y0 + 0.34 * F);
        m.bezierCurveTo(cx + s * 0.34 * F, y0 + 0.22 * F, cx + s * 0.26 * F, y0 + 0.13 * F, cx + s * 0.14 * F, y0 + 0.11 * F);
        m.bezierCurveTo(cx + s * 0.08 * F, y0 + 0.1 * F, cx + s * 0.03 * F, y0 + 0.1 * F, cx, y0 + 0.1 * F);
        m.closePath();
        ctx.save(); ctx.translate(0, 6); ctx.fillStyle = 'rgba(80,90,130,0.25)'; ctx.fill(m); ctx.restore();
        paint(ctx, L, m, lin(ctx, 0, y0 - 0.1 * F, 0, y0 + 0.34 * F, ['#FFFFFF', L.hair[0], L.hair[1]]));
        continue;
      }
      m.bezierCurveTo(cx + s * 0.1 * F, y0 - 0.1 * F, cx + s * 0.3 * F, y0 - 0.08 * F, cx + s * 0.44 * F, y0 + 0.02 * F);
      m.bezierCurveTo(cx + s * 0.52 * F, y0 + 0.07 * F, cx + s * 0.56 * F, y0 - 0.02 * F, cx + s * 0.52 * F, y0 - 0.07 * F);
      m.bezierCurveTo(cx + s * 0.62 * F, y0 + 0.02 * F, cx + s * 0.56 * F, y0 + 0.17 * F, cx + s * 0.4 * F, y0 + 0.16 * F);
      m.bezierCurveTo(cx + s * 0.25 * F, y0 + 0.15 * F, cx + s * 0.1 * F, y0 + 0.12 * F, cx, y0 + 0.1 * F);
      m.closePath();
      ctx.save(); ctx.translate(0, 6); ctx.fillStyle = 'rgba(80,90,130,0.25)'; ctx.fill(m); ctx.restore();
      paint(ctx, L, m, L.flat ? L.hair[0] : lin(ctx, 0, y0 - 0.1 * F, 0, y0 + 0.17 * F, ['#FFFFFF', L.hair[0], L.hair[1]]));
      if (!L.flat) { ctx.beginPath(); ctx.moveTo(cx + s * 0.06 * F, y0 + 0.03 * F); ctx.bezierCurveTo(cx + s * 0.2 * F, y0 - 0.01 * F, cx + s * 0.34 * F, y0 + 0.02 * F, cx + s * 0.48 * F, y0 + 0.06 * F); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(140,160,195,0.45)'; ctx.stroke(); }
    }
  }

  function mouth(ctx, L, g, pose, st) {
    const { F, cx } = g;
    const y = g.y(0.81);
    const w = 0.135 * F * st.w * (1 + (pose.smile || 0) * 0.1), h = 0.015 * F + 0.15 * F * st.o;
    ctx.save(); ctx.translate(cx, y);
    if (st.o < 0.04) {
      ctx.beginPath(); ctx.moveTo(-w, -2); ctx.quadraticCurveTo(0, 0.07 * F * (pose.shape === 'm' ? 0.35 : 1), w, -2);
      ctx.lineWidth = 0.022 * F; ctx.lineCap = 'round'; ctx.strokeStyle = '#8E3434'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-w * 0.55, 0.06 * F); ctx.quadraticCurveTo(0, 0.1 * F, w * 0.55, 0.06 * F); ctx.lineWidth = 0.018 * F; ctx.strokeStyle = '#D9827A'; ctx.stroke();
      ctx.restore(); return;
    }
    const lips = P2();
    if (st.r > 0.5) lips.ellipse(0, h * 0.45, w * 0.78, h * 0.55 + 4, 0, 0, Math.PI * 2);
    else { lips.moveTo(-w, 0); lips.bezierCurveTo(-w * 0.5, -0.03 * F, w * 0.5, -0.03 * F, w, 0); lips.bezierCurveTo(w * 0.85, h * 1.08, -w * 0.85, h * 1.08, -w, 0); lips.closePath(); }
    ctx.fillStyle = '#5A1E1E'; ctx.fill(lips);
    ctx.save(); ctx.clip(lips);
    ell(ctx, 0, h * 0.98, w * 0.6, h * 0.42); ctx.fillStyle = '#D9686A'; ctx.fill();
    if (st.teeth) { ctx.beginPath(); ctx.ellipse(0, -0.005 * F, w * 0.66, Math.min(0.035 * F, h * 0.3) + 2, 0, 0, Math.PI); ctx.fillStyle = '#FFFDF6'; ctx.fill(); }
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-w, -0.04 * F, w * 2, 0.025 * F);
    ctx.restore();
    ctx.lineWidth = 0.014 * F; ctx.lineJoin = 'round'; ctx.strokeStyle = '#8E3434'; ctx.stroke(lips);
    ctx.beginPath(); ctx.moveTo(-w * 0.7, h * 0.92); ctx.quadraticCurveTo(0, h * 1.18 + 0.02 * F, w * 0.7, h * 0.92);
    ctx.lineWidth = 0.022 * F; ctx.lineCap = 'round'; ctx.strokeStyle = '#D9827A'; ctx.stroke();
    ctx.restore();
  }

  function eye(ctx, L, g, pose, s) {
    const { F, cx } = g;
    const ex = cx + s * 0.18 * F, ey = g.y(0.42) - (pose.smile || 0) * 0.008 * F;
    const k = L.eyeScale || 1;
    const ew = 0.068 * F * k, eh = 0.06 * F * k;
    const blink = clamp(pose.blink || 0), squint = (pose.smile || 0) * 0.25;
    const open = clamp(1 - blink - squint, 0.04, 1);
    const lx = (pose.look || 0) * ew * 0.35, ly = (pose.lookY || 0) * eh * 0.25;
    ctx.save(); ctx.translate(ex, ey);
    const top = -eh * open, bot = eh * (0.75 + 0.25 * open);
    const ball = P2(); ball.moveTo(-ew, 0); ball.bezierCurveTo(-ew * 0.8, top * 1.35, ew * 0.8, top * 1.35, ew, 0); ball.bezierCurveTo(ew * 0.75, bot * 0.9, -ew * 0.75, bot * 0.9, -ew, 0); ball.closePath();
    ctx.fillStyle = '#FFFDF8'; ctx.fill(ball);
    ctx.save(); ctx.clip(ball);
    const ir = eh * 0.85;
    ell(ctx, lx, ly + eh * 0.05, ir, ir); ctx.fillStyle = rad(ctx, lx - ir * 0.3, ly - ir * 0.3, 1, ir, [L.irisLight, L.iris]); ctx.fill();
    ell(ctx, lx, ly + eh * 0.05, ir * 0.5, ir * 0.5); ctx.fillStyle = '#120A08'; ctx.fill();
    ell(ctx, lx - ir * 0.32, ly - ir * 0.35, ir * 0.3, ir * 0.3); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    ell(ctx, lx + ir * 0.38, ly + ir * 0.35, ir * 0.13, ir * 0.13); ctx.fill();
    ctx.fillStyle = 'rgba(110,50,40,0.22)'; ctx.fillRect(-ew, top * 1.4, ew * 2, eh * 0.45);
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(-ew - 2, 2); ctx.bezierCurveTo(-ew * 0.8, top * 1.4 - 2, ew * 0.8, top * 1.4 - 2, ew + 2, 2);
    ctx.lineWidth = 0.016 * F; ctx.lineCap = 'round'; ctx.strokeStyle = L.outline ? L.outline.c : '#7A3E30'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-ew * 0.85, bot * 0.55); ctx.quadraticCurveTo(0, bot * 1.25, ew * 0.85, bot * 0.55);
    ctx.lineWidth = 0.009 * F; ctx.strokeStyle = 'rgba(150,80,60,0.5)'; ctx.stroke();
    if (!L.round) {
      ctx.beginPath(); const c0 = s * (ew + 0.02 * F);
      for (const [a, b] of [[-0.02, -0.045], [0.012, 0.0], [0.04, 0.045]]) { ctx.moveTo(c0, a * F); ctx.quadraticCurveTo(c0 + s * 0.03 * F, (a + b) * 0.5 * F, c0 + s * 0.05 * F, b * F); }
      ctx.lineWidth = 0.008 * F; ctx.strokeStyle = 'rgba(150,80,60,0.45)'; ctx.stroke();
    }
    ctx.restore();
  }

  function brows(ctx, L, g, pose) {
    const { F, cx } = g;
    const lift = (pose.brow || 0) * 0.04 * F;
    for (const s of [-1, 1]) {
      const by = g.y(0.28) - lift;
      /* inner end raised, outer end drooping: kind, never angry */
      const n = 8, top = [], bot = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n, x = cx + s * (0.06 + u * 0.34 * (L.browLen || 1)) * F;
        const mid = by - 0.045 * F * Math.sin(u * Math.PI) + u * 0.035 * F * (L.browLen || 1);
        const th = 0.085 * F * (0.55 + 0.45 * Math.sin(Math.min(1, u * 1.2) * Math.PI * 0.9 + 0.3));
        top.push([x, mid - th * 0.55]); bot.push([x, mid + th * 0.45]);
      }
      /* clockwise: along the top, then back along the bottom */
      const ring = s > 0 ? top.concat(bot.reverse()) : top.reverse().concat(bot);
      const path = cloud(ring, (i) => (i < n ? 0.03 * F : 0.012 * F));
      ctx.save(); ctx.translate(0, 0.02 * F); ctx.fillStyle = 'rgba(90,60,60,0.3)'; ctx.fill(path); ctx.restore();
      paint(ctx, L, path, L.flat ? L.brow : lin(ctx, 0, by - 0.06 * F, 0, by + 0.08 * F, ['#FFFFFF', L.hair[0], L.hair[1]]), { lw: 2 });
    }
  }

  function hat(ctx, L, g, pose) {
    const { F, cx } = g;
    const bandY = g.y(-0.08), bandH = 0.15 * F, bw = 0.66 * F;
    const crownTop = bandY - bandH * 0.4 - L.crownH * F;
    const C = L.hatColors;
    const crown = P2();
    if (L.hat === 'tall') {
      crown.moveTo(cx - bw * 0.95, bandY); crown.bezierCurveTo(cx - bw * 1.05, bandY - 0.5 * F, cx - 0.2 * F, crownTop + 0.1 * F, cx, crownTop);
      crown.bezierCurveTo(cx + 0.2 * F, crownTop + 0.1 * F, cx + bw * 1.05, bandY - 0.5 * F, cx + bw * 0.95, bandY); crown.closePath();
    } else if (L.hat === 'round') {
      crown.moveTo(cx - bw * 1.02, bandY); crown.bezierCurveTo(cx - bw * 1.1, crownTop - 0.05 * F, cx + bw * 0.4, crownTop - 0.1 * F, cx + bw * 0.9, crownTop + 0.12 * F);
      crown.bezierCurveTo(cx + bw * 1.15, crownTop + 0.3 * F, cx + bw * 1.08, bandY - 0.1 * F, cx + bw * 1.02, bandY); crown.closePath();
    } else if (L.hat === 'kazakh') {
      crown.moveTo(cx - bw * 0.92, bandY); crown.bezierCurveTo(cx - bw * 0.95, crownTop + 0.05 * F, cx - 0.1 * F, crownTop, cx, crownTop - 0.02 * F);
      crown.bezierCurveTo(cx + 0.1 * F, crownTop, cx + bw * 0.95, crownTop + 0.05 * F, cx + bw * 0.92, bandY); crown.closePath();
    } else {
      crown.moveTo(cx - bw * 0.98, bandY); crown.bezierCurveTo(cx - bw * 1.06, crownTop + 0.2 * F, cx - 0.32 * F, crownTop, cx, crownTop);
      crown.bezierCurveTo(cx + 0.32 * F, crownTop, cx + bw * 1.06, crownTop + 0.2 * F, cx + bw * 0.98, bandY); crown.closePath();
    }
    paint(ctx, L, crown, L.flat ? C[1] : lin(ctx, cx - bw, 0, cx + bw, 0, [C[2], C[0], C[1], C[2]]));
    ctx.save(); ctx.clip(crown);
    if (!L.flat) { glow(ctx, cx - bw * 0.4, crownTop + 0.25 * F, 0.55 * F, '255,255,255', 0.3); glow(ctx, cx + bw, bandY, 0.5 * F, '0,0,30', 0.3); }
    const pat = L.hatPattern;
    if (pat === 'doppi') {
      /* a black do'ppi band above the fur, white pepper (qalampir) motifs in a row, gold seams above */
      const by0 = bandY - bandH * 0.4 - 0.2 * F;
      ctx.fillStyle = '#1A1A1A'; ctx.fillRect(cx - bw * 1.1, by0, bw * 2.2, 0.22 * F);
      ctx.fillStyle = L.gold; ctx.fillRect(cx - bw * 1.1, by0 - 4, bw * 2.2, 5);
      const qal = (x, y, a, sc) => {
        ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(sc, sc);
        ctx.beginPath(); ctx.moveTo(0, -30); ctx.bezierCurveTo(20, -26, 22, 0, 9, 20); ctx.bezierCurveTo(4, 27, -2, 32, -7, 34); ctx.bezierCurveTo(-2, 22, -12, 7, -12, -7); ctx.bezierCurveTo(-12, -21, -7, -30, 0, -30); ctx.closePath();
        ctx.fillStyle = '#FFFFFF'; ctx.fill(); ctx.beginPath(); ctx.moveTo(-3, -20); ctx.bezierCurveTo(5, -17, 7, 0, 0, 12); ctx.lineWidth = 3; ctx.strokeStyle = '#1A1A1A'; ctx.stroke();
        ctx.restore();
      };
      const qs = F / 270;
      for (let k = -3; k <= 3; k++) qal(cx + k * 0.19 * F, by0 + 0.11 * F, k % 2 ? 0.5 : -0.5, 0.62 * qs);
      ctx.strokeStyle = L.gold; ctx.lineWidth = 4;
      for (const k of [-2, -1, 0, 1, 2]) { ctx.beginPath(); ctx.moveTo(cx + k * 0.24 * F, by0); ctx.quadraticCurveTo(cx + k * 0.2 * F, crownTop + 0.2 * F, cx + k * 0.05 * F, crownTop); ctx.stroke(); }
    } else if (pat === 'gold') {
      ctx.fillStyle = L.gold; ctx.fillRect(cx - bw, bandY - bandH * 0.4 - 0.1 * F, bw * 2, 0.08 * F);
      for (let k = -4; k <= 4; k++) { ctx.save(); ctx.translate(cx + k * 0.12 * F, bandY - bandH * 0.4 - 0.06 * F); for (let j = 0; j < 4; j++) { ctx.rotate(Math.PI / 2); ell(ctx, 0, -6, 4, 7); ctx.fillStyle = '#FFF3DC'; ctx.fill(); } ctx.restore(); }
    } else if (pat === 'ice') {
      ctx.strokeStyle = L.gold; ctx.lineWidth = 3.5;
      for (const [x, y, sc] of [[0, 0.45, 1.3], [-0.3, 0.25, 0.9], [0.3, 0.25, 0.9], [-0.18, 0.7, 0.7], [0.18, 0.7, 0.7]]) {
        ctx.save(); ctx.translate(cx + x * F, bandY - y * F);
        for (let k = 0; k < 6; k++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -16 * sc); ctx.moveTo(0, -9 * sc); ctx.lineTo(6 * sc, -13 * sc); ctx.moveTo(0, -9 * sc); ctx.lineTo(-6 * sc, -13 * sc); ctx.stroke(); }
        ctx.restore();
      }
    } else if (pat === 'koshkar') {
      ctx.fillStyle = L.turq; ctx.fillRect(cx - bw, bandY - bandH * 0.4 - 0.12 * F, bw * 2, 0.1 * F);
      ctx.strokeStyle = L.gold; ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (let k = -3; k <= 3; k++) { const ox = cx + k * 0.16 * F, oy = bandY - bandH * 0.4 - 0.07 * F; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(ox, oy + 8); ctx.bezierCurveTo(ox + d * 3, oy - 6, ox + d * 18, oy - 12, ox + d * 15, oy); ctx.stroke(); } }
      ctx.fillStyle = L.gold; ell(ctx, cx, crownTop + 0.02 * F, 10, 10); ctx.fill();
    } else if (pat === 'dots') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; for (const [x, y] of [[-0.3, 0.2], [0, 0.35], [0.28, 0.18], [-0.12, 0.5], [0.15, 0.55]]) { ell(ctx, cx + x * F, bandY - y * F, 0.035 * F, 0.035 * F); ctx.fill(); }
    }
    ctx.restore();
    if (L.hat === 'round') {
      const bob = Math.sin((pose.t || 0) * 5) * 6;
      const pom = cloud(arcPts(cx + bw * 0.95, crownTop + 0.14 * F + bob, 0.13 * F, 0.13 * F, 0, Math.PI * 2, 9).slice(0, 9), 8);
      paint(ctx, L, pom, L.fur[0]);
    } else if (L.hat !== 'kazakh') {
      const knob = P2(); knob.ellipse(cx, crownTop + 2, 0.06 * F, 0.06 * F, 0, 0, Math.PI * 2);
      paint(ctx, L, knob, L.flat ? L.gold : rad(ctx, cx - 6, crownTop - 4, 2, 0.07 * F, ['#FFFFFF', L.gold, L.goldDark]));
    }
    const band = cloud(arcPts(cx, bandY - bandH * 0.15, bw * 1.04, bandH * 0.62, Math.PI, Math.PI * 2, 12).concat(arcPts(cx, bandY + bandH * 0.25, bw * 1.04, bandH * 0.55, 0, Math.PI, 12)), (i) => (i < 12 ? 9 : 7));
    ctx.save(); ctx.translate(0, 7); ctx.fillStyle = L.fur[1]; ctx.fill(band); ctx.restore();
    paint(ctx, L, band, L.flat ? L.fur[0] : lin(ctx, 0, bandY - bandH, 0, bandY + bandH, ['#FFFFFF', L.fur[0], L.fur[1]]));
  }

  function face(ctx, L, g) {
    const { F, cx } = g;
    for (const s of [-1, 1]) {
      const tuft = cloud(arcPts(cx + s * 0.48 * F, g.y(0.36), 0.14 * F, 0.26 * F, 0, Math.PI * 2, 9).slice(0, 9), 7);
      paint(ctx, L, tuft, L.flat ? L.hair[0] : lin(ctx, 0, g.y(0.1), 0, g.y(0.62), [L.hair[0], L.hair[1]]));
    }
    const skin = P2(); skin.ellipse(cx, g.y(0.42), (L.faceRx || 0.5) * F, (L.faceRy || (L.round ? 0.52 : 0.5)) * F, 0, 0, Math.PI * 2);
    paint(ctx, L, skin, L.flat ? L.skin : rad(ctx, cx - 0.08 * F, g.y(0.3), 0.05 * F, 0.62 * F, [L.skin, L.skin, L.skinShade]));
    if (!L.flat) { ctx.save(); ctx.clip(skin); ctx.fillStyle = lin(ctx, 0, g.top - 0.02 * F, 0, g.top + 0.12 * F, ['rgba(110,50,40,0.35)', 'rgba(110,50,40,0)']); ctx.fillRect(cx - F, g.top - 0.05 * F, 2 * F, 0.2 * F); ctx.restore(); }
  }

  function figure(ctx, L, pose) {
    if (L.baseSmile) pose = Object.assign({}, pose, { smile: Math.min(1, (pose.smile || 0) + L.baseSmile) });
    const g = geom(L);
    const { F, cx } = g;
    const br = Math.sin((pose.breath || 0) * Math.PI * 2) * 0.012 * F;
    const st = mouthState(pose);
    const tilt = (pose.tilt || 0) * 0.055, nod = (pose.nod || 0) * 0.03 * F;
    const S = L.shoulder, sy = g.y(1.12);
    const staffX = cx - S + 22;
    if (L.staff) staff(ctx, L, staffX, g.y(-0.4), pose);
    ctx.save(); ctx.translate(0, br * 0.6);
    body(ctx, L, g, pose);
    ctx.restore();
    if (L.staff) {
      const sl = P2(); sl.moveTo(cx - S - 20, sy + 120); sl.quadraticCurveTo(staffX - 70, sy + 60, staffX - 40, g.y(1.55)); sl.lineTo(staffX + 50, g.y(1.55)); sl.quadraticCurveTo(cx - S + 110, sy + 150, cx - S + 60, sy + 330); sl.closePath();
      paint(ctx, L, sl, L.flat ? L.coat[1] : lin(ctx, cx - S - 30, 0, cx - S + 120, 0, [L.coat[2], L.coat[1], L.coat[0]]));
      cuff(ctx, L, staffX + 4, g.y(1.55), 58, 0.05);
      mitten(ctx, L, staffX, g.y(1.66), 0.95 * F / 270, 0.2);
    }
    const arm = clamp(pose.arm ?? 0);
    if (arm > 0.01) {
      const px = cx + S - 50, py = sy + 70;
      const a = lerp(2.6, 0.45, arm) + Math.sin(pose.wave || 0) * 0.28 * arm;
      ctx.save(); ctx.translate(px, py); ctx.rotate(a);
      const sl = P2(); sl.roundRect(-52, -270, 104, 300, 50);
      paint(ctx, L, sl, L.flat ? L.coat[1] : lin(ctx, -52, 0, 52, 0, [L.coat[0], L.coat[1], L.coat[2]]));
      cuff(ctx, L, 0, -262, 64, 0);
      mitten(ctx, L, 6, -330, F / 270, Math.sin(pose.wave || 0) * 0.15 * arm);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(cx, g.y(1.0) + br); ctx.rotate(tilt); ctx.translate(-cx, -g.y(1.0) - nod);
    face(ctx, L, g);
    beard(ctx, L, g, pose);
    mouth(ctx, L, g, pose, st);
    const ck = L.cheekK || 1;
    for (const s of [-1, 1]) { ctx.fillStyle = rad(ctx, cx + s * 0.3 * F, g.y(0.58), 0, 0.12 * F * ck, [`rgba(${L.cheek},${0.62 + (pose.smile || 0) * 0.2})`, `rgba(${L.cheek},0)`]); ell(ctx, cx + s * 0.3 * F, g.y(0.58) - (pose.smile || 0) * 0.01 * F, 0.12 * F * ck, 0.09 * F * ck); ctx.fill(); }
    moustache(ctx, L, g, pose, st);
    const nose = P2(); nose.ellipse(cx, g.y(0.6), 0.088 * F, 0.08 * F, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(110,50,40,0.22)'; ell(ctx, cx + 3, g.y(0.66), 0.08 * F, 0.03 * F); ctx.fill();
    paint(ctx, L, nose, L.flat ? L.nose[1] : rad(ctx, cx - 0.025 * F, g.y(0.57), 0.01 * F, 0.1 * F, [L.nose[0], L.nose[1], L.nose[2]]), { lw: 2.5 });
    ell(ctx, cx - 0.03 * F, g.y(0.565), 0.026 * F, 0.018 * F, -0.3); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
    eye(ctx, L, g, pose, -1); eye(ctx, L, g, pose, 1);
    if (L.glasses) {
      ctx.save();
      for (const s of [-1, 1]) { ell(ctx, cx + s * 0.18 * F, g.y(0.43), 0.11 * F, 0.095 * F); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill(); ctx.lineWidth = 0.018 * F; ctx.strokeStyle = '#C99A3A'; ctx.stroke(); ell(ctx, cx + s * 0.18 * F - 0.04 * F, g.y(0.4), 0.025 * F, 0.012 * F, -0.6); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill(); }
      ctx.beginPath(); ctx.moveTo(cx - 0.07 * F, g.y(0.42)); ctx.quadraticCurveTo(cx, g.y(0.39), cx + 0.07 * F, g.y(0.42)); ctx.lineWidth = 0.014 * F; ctx.strokeStyle = '#C99A3A'; ctx.stroke();
      ctx.restore();
    }
    hat(ctx, L, g, pose);
    brows(ctx, L, g, pose);
    ctx.restore();
  }

  /* the whole picture. look: one of ORDER. pose: see the top of the file. */
  function draw(ctx, look, pose = {}) {
    const L = LOOKS[look] || LOOKS.toshkent;
    const z = pose.zoom || 1;
    const fy = L.yTop + 0.5 * L.F;
    ctx.save();
    if (z !== 1) { const bz = 1 + (z - 1) * 0.4; ctx.translate(W / 2, fy); ctx.scale(bz, bz); ctx.translate(-W / 2, -fy); }
    BG[L.bg](ctx, pose.t || 0, L, pose);
    ctx.restore();
    ctx.save();
    if (z !== 1) { ctx.translate(W / 2, fy); ctx.scale(z, z); ctx.translate(-W / 2, -fy); }
    figure(ctx, L, pose);
    ctx.restore();
    if (L.firelight) glow(ctx, 40, 980, 640, '255,140,60', 0.18);
    ctx.fillStyle = rad(ctx, W / 2, H * 0.45, H * 0.35, H * 0.8, ['rgba(0,0,0,0)', L.flat || L.round ? 'rgba(0,0,0,0.12)' : 'rgba(5,8,25,0.38)']);
    ctx.fillRect(0, 0, W, H);
  }

  /* ---------------- lip sync ---------------- */
  const VIS = [
    [/^(o|ö|о|ё|ө)/i, 'o'], [/^(u|у|ю|ү|ұ)/i, 'u'], [/^(a|а|я)/i, 'a'], [/^(e|е|э|ә)/i, 'e'], [/^(i|и|ы|і|y|й)/i, 'i'],
    [/^(m|b|p|м|б|п)/i, 'm'], [/^(f|v|w|ф|в)/i, 'f'], [/^(l|n|t|d|л|н|т|д)/i, 'l'], [/^[a-zа-яёқғҳўңүұөәі]/i, 'i'],
  ];
  function letterShape(ch) { for (const [re, s] of VIS) if (re.test(ch)) return s; return null; }
  /* alignment: { characters, character_start_times_seconds, character_end_times_seconds } (ElevenLabs).
     Returns [[time, shape], ...]; pauses become rest. */
  function visemesFromAlignment(al, offset = 0) {
    const out = [];
    const ch = al.characters || [], s0 = al.character_start_times_seconds || [], s1 = al.character_end_times_seconds || [];
    for (let i = 0; i < ch.length; i++) {
      const sh = letterShape((ch[i] + (ch[i + 1] || '')).toLowerCase()) || 'rest';
      if (sh === 'rest' && (s1[i] - s0[i]) < 0.12) continue;
      const t = Math.round((s0[i] + offset) * 1000) / 1000;
      if (out.length && out[out.length - 1][1] === sh) continue;
      out.push([t, sh]);
    }
    out.push([Math.round(((s1[s1.length - 1] || 0) + offset + 0.05) * 1000) / 1000, 'rest']);
    return out;
  }
  /* without timings: spread the letters over the spoken time */
  function visemesFromText(text, start, dur) {
    const letters = [...String(text)];
    const per = dur / Math.max(letters.length, 1);
    return visemesFromAlignment({ characters: letters, character_start_times_seconds: letters.map((c, i) => i * per), character_end_times_seconds: letters.map((c, i) => (i + 1) * per) }, start);
  }
  function shapeAt(vis, t) {
    if (!vis || !vis.length || t < vis[0][0]) return 'rest';
    let lo = 0, hi = vis.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (vis[mid][0] <= t) lo = mid; else hi = mid - 1; }
    return vis[lo][1];
  }

  return { W, H, LOOKS, ORDER, SHAPES, draw, visemesFromAlignment, visemesFromText, shapeAt, letterShape };
});
