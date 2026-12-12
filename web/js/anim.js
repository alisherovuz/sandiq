/* Sandiq animations: animated letters (tabrik) and Qorbobo name videos.
   Every frame is a pure function of time, drawn on a 720 x 1280 canvas. The browser plays it live;
   the server draws the same frames and encodes them into an MP4. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SandiqAnim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const W = 720, H = 1280, TAU = Math.PI * 2;

  /* ---------- helpers ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const lerp = (a, b, k) => a + (b - a) * k;
  const outCubic = (k) => 1 - Math.pow(1 - k, 3);
  const inCubic = (k) => k * k * k;
  const inOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const outBack = (k) => { const c = 1.6; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  function rng(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }
  function hash(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function disc(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
  function grad(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((s, i) => g.addColorStop(Array.isArray(s) ? s[0] : i / (stops.length - 1), Array.isArray(s) ? s[1] : s));
    return g;
  }
  function wrap(ctx, text, maxW) {
    const out = [];
    String(text || '').split(/\n/).forEach((para) => {
      let line = '';
      para.split(/\s+/).filter(Boolean).forEach((w) => {
        const test = line ? line + ' ' + w : w;
        if (line && ctx.measureText(test).width > maxW) { out.push(line); line = w; } else line = test;
      });
      if (line) out.push(line);
    });
    return out;
  }
  function spark(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
  }
  function rosette(ctx, x, y, r, c) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = c[0]; disc(ctx, 0, 0, r);
    ctx.fillStyle = c[1];
    for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.ellipse(0, -r * 0.56, r * 0.22, r * 0.4, 0, 0, TAU); ctx.fill(); }
    ctx.fillStyle = c[2]; disc(ctx, 0, 0, r * 0.3);
    ctx.fillStyle = c[3]; disc(ctx, 0, 0, r * 0.12);
    ctx.restore();
  }

  /* soft round sprite for snow and bokeh, made once per environment */
  function sprites(env) {
    if (env._sprites) return env._sprites;
    const make = (r, inner) => {
      const c = env.makeCanvas(r * 2, r * 2), x = c.getContext('2d');
      const g = x.createRadialGradient(r, r, 0, r, r, r);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(inner, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, r * 2, r * 2);
      return c;
    };
    const noise = env.makeCanvas(256, 256), nx = noise.getContext('2d'), r = rng(7);
    for (let i = 0; i < 2600; i++) { nx.fillStyle = r() > 0.5 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)'; nx.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2); }
    env._sprites = { flake: make(16, 0.45), bokeh: make(48, 0.2), noise };
    return env._sprites;
  }

  function snowField(seed, n, opts) {
    const r = rng(seed), o = Object.assign({ min: 2, max: 6, vmin: 40, vmax: 110, alpha: 0.9 }, opts);
    return Array.from({ length: n }, () => ({ x: r() * W, y: r() * H, s: o.min + r() * (o.max - o.min), v: o.vmin + r() * (o.vmax - o.vmin), p: r() * TAU, d: 8 + r() * 26, a: o.alpha * (0.45 + r() * 0.55) }));
  }
  function drawSnow(ctx, env, flakes, t, sprite) {
    const img = sprites(env)[sprite || 'flake'];
    for (const f of flakes) {
      const y = ((f.y + f.v * t) % (H + 80)) - 40;
      const x = f.x + Math.sin(t * 0.7 + f.p) * f.d;
      ctx.globalAlpha = f.a;
      ctx.drawImage(img, x - f.s, y - f.s, f.s * 2, f.s * 2);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- letter designs ---------- */
  /* bg: background painter; env: envelope colours; paper: letter look; ink: handwriting colour */
  const DESIGNS = {
    tong: { price: 0, env: '#FFFDF7', envEdge: '#E7E1D3', liner: 'snow', seal: '#C9253A', paper: '#FFFEFA', rule: 'rgba(80,120,180,0.16)', ink: '#22304F', accent: '#C9253A' },
    kraft: { price: 0, env: '#C9A06B', envEdge: '#A9814F', liner: 'kraft', seal: '#B01E2E', paper: '#FBF6EC', rule: 'rgba(120,90,40,0.14)', ink: '#3A2A1A', accent: '#B01E2E', twine: true },
    adras: { price: 0, env: '#FFFDF7', envEdge: '#E7E1D3', liner: 'adras', seal: '#C2185B', paper: '#FFFDF8', rule: 'rgba(194,24,91,0.12)', ink: '#2A1F5C', accent: '#C2185B' },
    rishton: { price: 4900, env: '#FFFFFF', envEdge: '#DCE3EE', liner: 'rishton', seal: '#1C4FA0', paper: '#FFFFFF', rule: 'rgba(28,79,160,0.13)', ink: '#163F86', accent: '#2BA3B5' },
    oltin: { price: 4900, env: '#17130F', envEdge: '#E3B24F', liner: 'gold', seal: '#E3B24F', paper: '#FFFBF0', rule: 'rgba(160,120,40,0.14)', ink: '#1E1810', accent: '#B8862B' },
    anor: { price: 4900, env: '#FFF8EE', envEdge: '#E9D6BC', liner: 'anor', seal: '#D4A23A', paper: '#FFFAF2', rule: 'rgba(142,22,38,0.12)', ink: '#6E1020', accent: '#B01E2E' },
    qorbobo: { price: 0, hidden: true, env: '#8E1626', envEdge: '#E3B24F', liner: 'gold', seal: '#E3B24F', paper: '#FFF7E6', rule: 'rgba(142,22,38,0.10)', ink: '#5A1A10', accent: '#B01E2E' },
  };

  function paintBackground(ctx, env, id) {
    const sp = sprites(env);
    const r = rng(hash(id));
    switch (id) {
      case 'kraft': {
        ctx.fillStyle = grad(ctx, 0, 0, 0, H, ['#D9DDD3', '#B9C3B5']); ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
        for (let y = 0; y < H; y += 6) { ctx.beginPath(); ctx.moveTo(0, y + r() * 2); ctx.lineTo(W, y + r() * 2); ctx.stroke(); }
        ctx.fillStyle = 'rgba(30,60,40,0.55)';
        for (const [x, y, s] of [[70, 140, 1], [650, 1120, 1.2], [600, 170, 0.8], [110, 1150, 0.9]]) {
          ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
          for (let i = 0; i < 7; i++) { ctx.rotate(0.9); ctx.beginPath(); ctx.ellipse(0, -38, 8, 30, 0, 0, TAU); ctx.fill(); }
          ctx.restore();
        }
        break;
      }
      case 'adras': {
        /* ikat: big diamonds with ragged, dyed edges */
        ctx.fillStyle = '#1F2A6B'; ctx.fillRect(0, 0, W, H);
        const tw = 180, th = 220;
        for (let row = -1; row < H / th + 1; row++) for (let col = -1; col < W / tw + 1; col++) {
          const cx = col * tw + (row % 2 ? tw / 2 : 0) + tw / 2, cy = row * th + th / 2;
          const layers = [[1, '#C2185B'], [0.72, '#F2B705'], [0.46, '#1E8A5A'], [0.22, '#FFF6E5']];
          for (const [k, c] of layers) {
            ctx.fillStyle = c; ctx.beginPath();
            const steps = 18;
            for (let i = 0; i <= steps; i++) { const yy = cy - (th / 2) * k + (th * k * i) / steps; const half = (tw / 2) * k * (1 - Math.abs((yy - cy) / ((th / 2) * k))); ctx.lineTo(cx + half + (r() - 0.5) * 10 * k, yy); }
            for (let i = steps; i >= 0; i--) { const yy = cy - (th / 2) * k + (th * k * i) / steps; const half = (tw / 2) * k * (1 - Math.abs((yy - cy) / ((th / 2) * k))); ctx.lineTo(cx - half + (r() - 0.5) * 10 * k, yy); }
            ctx.closePath(); ctx.fill();
          }
        }
        ctx.fillStyle = 'rgba(20,16,40,0.28)'; ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'rishton': {
        ctx.fillStyle = '#F4F1EA'; ctx.fillRect(0, 0, W, H);
        for (let y = 0; y < H + 120; y += 120) for (let x = 0; x < W + 120; x += 120) {
          ctx.save(); ctx.translate(x + ((y / 120) % 2 ? 60 : 0), y);
          ctx.fillStyle = '#1C4FA0'; disc(ctx, 0, 0, 34);
          ctx.fillStyle = '#F4F1EA'; for (let a = 0; a < 8; a++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.ellipse(0, -18, 6, 13, 0, 0, TAU); ctx.fill(); }
          ctx.fillStyle = '#2BA3B5'; disc(ctx, 0, 0, 8);
          ctx.restore();
        }
        ctx.fillStyle = 'rgba(244,241,234,0.25)'; ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'oltin': {
        ctx.fillStyle = grad(ctx, 0, 0, 0, H, ['#0E0C0A', '#1E1914', '#0E0C0A']); ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#E3B24F';
        for (let k = 0; k < 90; k++) { ctx.globalAlpha = 0.15 + r() * 0.6; spark(ctx, r() * W, r() * H, 2 + r() * 7); }
        ctx.globalAlpha = 1;
        break;
      }
      case 'anor': {
        ctx.fillStyle = grad(ctx, 0, 0, W, H, ['#9C1A2C', '#6E1020']); ctx.fillRect(0, 0, W, H);
        for (let k = 0; k < 14; k++) {
          const x = r() * W, y = r() * H, s = 0.6 + r() * 0.8;
          ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(r() * 0.8 - 0.4); ctx.globalAlpha = 0.28;
          ctx.fillStyle = '#E04A5A'; disc(ctx, 0, 0, 40);
          ctx.fillStyle = '#F2C14E'; ctx.beginPath(); ctx.moveTo(-14, -36); ctx.lineTo(-8, -54); ctx.lineTo(0, -40); ctx.lineTo(8, -54); ctx.lineTo(14, -36); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'qorbobo': {
        ctx.fillStyle = grad(ctx, 0, 0, 0, H, ['#16205C', '#2B3FBE']); ctx.fillRect(0, 0, W, H);
        break;
      }
      default: { /* tong: winter morning */
        ctx.fillStyle = grad(ctx, 0, 0, 0, H, ['#BCD3EA', '#E7EEF6', '#F7F5F1']); ctx.fillRect(0, 0, W, H);
        const g = ctx.createRadialGradient(560, 180, 0, 560, 180, 420); g.addColorStop(0, 'rgba(255,244,220,0.85)'); g.addColorStop(1, 'rgba(255,244,220,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.moveTo(0, 1110); ctx.bezierCurveTo(200, 1060, 420, 1140, 720, 1080); ctx.lineTo(720, H); ctx.lineTo(0, H); ctx.fill();
        ctx.fillStyle = 'rgba(160,185,215,0.5)';
        ctx.beginPath(); ctx.moveTo(0, 1150); ctx.bezierCurveTo(260, 1110, 480, 1190, 720, 1140); ctx.lineTo(720, H); ctx.lineTo(0, H); ctx.fill();
      }
    }
    ctx.globalAlpha = 0.6; ctx.fillStyle = ctx.createPattern(sp.noise, 'repeat'); ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }

  function linerFill(ctx, env, kind, w, h) {
    const c = env.makeCanvas(w, h), x = c.getContext('2d'), r = rng(hash(kind));
    switch (kind) {
      case 'kraft': x.fillStyle = '#E9DCC3'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(176,30,46,0.5)'; x.lineWidth = 6; for (let i = -h; i < w; i += 28) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke(); } break;
      case 'adras': { const cols = ['#C2185B', '#F2B705', '#1E8A5A', '#1F2A6B', '#FFF6E5']; let xx = 0, i = 0; while (xx < w) { const ww = 14 + r() * 26; x.fillStyle = cols[i++ % 5]; x.fillRect(xx, 0, ww + 1, h); xx += ww; } break; }
      case 'rishton': x.fillStyle = '#1C4FA0'; x.fillRect(0, 0, w, h); for (let yy = 20; yy < h; yy += 56) for (let xx = 20; xx < w; xx += 56) { x.fillStyle = '#F4F1EA'; disc(x, xx, yy, 12); x.fillStyle = '#2BA3B5'; disc(x, xx, yy, 5); } break;
      case 'gold': x.fillStyle = grad(x, 0, 0, w, h, ['#F6D98A', '#C9952E', '#F1CF72', '#A87420']); x.fillRect(0, 0, w, h); break;
      case 'anor': x.fillStyle = '#8E1626'; x.fillRect(0, 0, w, h); x.fillStyle = '#D4A23A'; for (let yy = 16; yy < h; yy += 40) for (let xx = 16; xx < w; xx += 40) disc(x, xx + ((yy / 40) % 2 ? 20 : 0), yy, 3); break;
      default: x.fillStyle = '#CFE0F2'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 2.4;
        for (let k = 0; k < 26; k++) { const cx = r() * w, cy = r() * h, s = 6 + r() * 10; x.save(); x.translate(cx, cy); for (let a = 0; a < 3; a++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(-s, 0); x.lineTo(s, 0); x.stroke(); } x.restore(); }
    }
    return c;
  }

  /* ---------- the letter ---------- */
  const EW = 560, EH = 372; /* envelope size */
  const PW = 600, PH = 860; /* open letter size */

  function prepareLetter(data, env) {
    const d = DESIGNS[data.design] || DESIGNS.tong;
    const id = DESIGNS[data.design] ? data.design : 'tong';
    const F = env.fonts || { hand: 'Caveat', serif: 'Prata', ui: 'Onest' };
    const bg = env.makeCanvas(W, H); paintBackground(bg.getContext('2d'), env, id);
    const liner = linerFill(env.makeCanvas(1, 1).getContext('2d'), env, d.liner, EW, EH);
    const m = env.makeCanvas(4, 4).getContext('2d');

    /* lines of the letter */
    const pad = 64, maxW = PW - pad * 2;
    const greet = String(data.greeting || '').trim();
    let size = 56, body = [];
    const room = PH - 190;
    for (; size >= 30; size -= 2) {
      m.font = `500 ${size}px ${F.hand}`;
      body = wrap(m, data.text || '', maxW);
      const total = (greet ? 84 : 0) + body.length * size * 1.22 + 110;
      if (total <= room) break;
    }
    const lh = size * 1.22;
    const lines = [];
    const blockH = (greet ? 84 : 0) + body.length * lh + (data.from ? 110 : 0);
    let y = 150 + Math.max(0, Math.round((room - blockH) / 2 / lh) * lh);
    if (greet) { m.font = `600 62px ${F.hand}`; lines.push({ text: greet, font: `600 62px ${F.hand}`, x: pad, y, w: Math.min(m.measureText(greet).width, maxW) }); y += 84; }
    m.font = `500 ${size}px ${F.hand}`;
    body.forEach((ln) => { lines.push({ text: ln, font: `500 ${size}px ${F.hand}`, x: pad, y, w: m.measureText(ln).width }); y += lh; });
    const sign = String(data.from || '').trim();
    if (sign) {
      m.font = `600 50px ${F.hand}`;
      const sw = m.measureText(sign).width;
      lines.push({ text: sign, font: `600 50px ${F.hand}`, x: PW - pad - sw, y: y + 34, w: sw, sign: true });
    }
    /* writing speed: whole letter in 4.6 s at most, never faster than a hand would look natural */
    const chars = lines.reduce((s, l) => s + l.text.length, 0);
    const cps = Math.max(34, chars / 4.6);
    let t = T.write;
    lines.forEach((l) => { l.t0 = t; l.t1 = t + Math.max(0.25, l.text.length / cps); t = l.t1 + 0.08; });
    const end = t + 1.6;
    const toName = String(data.to || '').trim();
    m.font = `600 58px ${F.hand}`;
    const bodyLine = lines.find((l) => !l.sign && l !== lines[0]) || lines[0];
    const ruleStep = Math.round(lh);
    let ruleFrom = (bodyLine ? bodyLine.y : 200) + 12;
    while (ruleFrom - ruleStep > 120) ruleFrom -= ruleStep;
    return { d, id, F, bg, liner, lines, ruleStep, ruleFrom, toName, toW: m.measureText(toName).width, end, flakes: snowField(hash(id) + 3, 46, { min: 3, max: 9 }), front: snowField(9, 10, { min: 14, max: 26, vmin: 70, vmax: 140, alpha: 0.5 }), confetti: confettiField(hash(toName + sign)) };
  }
  const T = { arrive: 0, seal: 1.6, crack: 2.15, flap: 2.35, rise: 2.95, drop: 3.85, unfold: 4.45, write: 5.15 };

  function confettiField(seed) {
    const r = rng(seed);
    return Array.from({ length: 44 }, () => ({ x: r() * W, y: -40 - r() * 500, v: 160 + r() * 200, rot: r() * TAU, vr: (r() - 0.5) * 6, w: 8 + r() * 10, h: 4 + r() * 6, c: r() }));
  }

  function drawEnvelope(ctx, st, k) {
    /* k: { y, rot, alpha, flap (1 closed .. -1 open), seal (0..1 visible), crack (0..1), paperRise (0..1) } */
    const { d, F } = st;
    ctx.save();
    ctx.globalAlpha = k.alpha;
    ctx.translate(W / 2, k.y);
    ctx.rotate(k.rot);
    ctx.translate(-EW / 2, -EH / 2);
    /* shadow */
    ctx.fillStyle = 'rgba(20,30,60,0.16)'; rr(ctx, 10, 22, EW, EH, 14); ctx.fill();
    const flapOpen = k.flap < 0;
    const flapTip = EH * 0.62;
    const drawFlap = (inside) => {
      ctx.save();
      ctx.scale(1, k.flap);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(EW, 0); ctx.lineTo(EW / 2, flapTip); ctx.closePath();
      if (inside) { ctx.save(); ctx.clip(); ctx.drawImage(st.liner, 0, 0); ctx.restore(); }
      else { ctx.fillStyle = d.env; ctx.fill(); ctx.strokeStyle = d.envEdge; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.restore();
    };
    if (flapOpen) drawFlap(true);
    /* inside back with liner */
    ctx.save(); rr(ctx, 0, 0, EW, EH, 12); ctx.clip(); ctx.drawImage(st.liner, 0, 0); ctx.restore();
    /* folded letter rising out */
    if (k.paperRise > 0) {
      const ph = 300, pw = EW - 70;
      const py = lerp(40, -ph - 30, k.paperRise);
      ctx.fillStyle = d.paper; rr(ctx, 35, py, pw, ph, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.06)'; ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.05)'; ctx.fillRect(35, py + ph / 2, pw, 2);
    }
    /* front pocket */
    ctx.beginPath();
    ctx.moveTo(0, 6); ctx.lineTo(EW / 2, EH * 0.6); ctx.lineTo(EW, 6); ctx.lineTo(EW, EH - 12);
    ctx.arcTo(EW, EH, EW - 12, EH, 12); ctx.lineTo(12, EH); ctx.arcTo(0, EH, 0, EH - 12, 12); ctx.closePath();
    ctx.fillStyle = d.env; ctx.fill();
    ctx.strokeStyle = d.envEdge; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(EW / 2, EH * 0.6); ctx.lineTo(EW, 6); ctx.moveTo(0, EH); ctx.lineTo(EW * 0.4, EH * 0.52); ctx.moveTo(EW, EH); ctx.lineTo(EW * 0.6, EH * 0.52); ctx.stroke();
    ctx.strokeStyle = d.envEdge; ctx.lineWidth = 3; rr(ctx, 1.5, 1.5, EW - 3, EH - 3, 12); ctx.stroke();
    if (d.twine) { ctx.strokeStyle = '#8C6A3E'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(EW * 0.5, 0); ctx.lineTo(EW * 0.5, EH); ctx.moveTo(0, EH * 0.55); ctx.lineTo(EW, EH * 0.55); ctx.stroke(); }
    /* the name on the envelope, written in */
    if (st.toName && k.nameK > 0) {
      ctx.save();
      ctx.beginPath(); ctx.rect(EW / 2 - st.toW / 2 - 10, EH * 0.68, (st.toW + 20) * k.nameK, 90); ctx.clip();
      ctx.fillStyle = d.id === 'oltin' ? '#E3B24F' : d.ink; ctx.font = `600 58px ${F.hand}`; ctx.textAlign = 'center';
      ctx.fillText(st.toName, EW / 2, EH * 0.68 + 62);
      ctx.restore();
    }
    if (!flapOpen) drawFlap(false);
    /* wax seal at the flap tip */
    if (k.seal > 0) {
      const sx = EW / 2, sy = flapTip - 4;
      const pulse = 1 + 0.08 * Math.max(0, Math.sin(k.pulse * TAU));
      const split = k.crack;
      ctx.save();
      ctx.globalAlpha *= k.seal;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(sx + side * split * 46, sy + split * 30);
        ctx.rotate(side * split * 0.7);
        ctx.scale(pulse, pulse);
        ctx.beginPath(); ctx.arc(0, 0, 40, side < 0 ? Math.PI / 2 : -Math.PI / 2, side < 0 ? Math.PI * 1.5 : Math.PI / 2); ctx.closePath();
        ctx.fillStyle = d.seal; ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.arc(0, 0, 26, side < 0 ? Math.PI / 2 : -Math.PI / 2, side < 0 ? Math.PI * 1.5 : Math.PI / 2); ctx.fill();
        ctx.restore();
      }
      if (split < 0.05) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = `48px ${F.serif}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('S', sx, sy + 3);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawPaper(ctx, st, t, k) {
    /* k: { cx, cy, scale, unfold (0..1) } */
    const { d } = st;
    const fullH = PH, foldH = 367;
    const h = lerp(foldH, fullH, outCubic(k.unfold));
    ctx.save();
    ctx.translate(k.cx, k.cy);
    ctx.scale(k.scale, k.scale);
    ctx.translate(-PW / 2, -h / 2);
    ctx.fillStyle = 'rgba(20,30,60,0.18)'; rr(ctx, 8, 18, PW, h, 10); ctx.fill();
    ctx.fillStyle = d.paper; rr(ctx, 0, 0, PW, h, 10); ctx.fill();
    ctx.save(); rr(ctx, 0, 0, PW, h, 10); ctx.clip();
    ctx.globalAlpha = 0.5; ctx.fillStyle = ctx.createPattern(sprites(st.env).noise, 'repeat'); ctx.fillRect(0, 0, PW, h); ctx.globalAlpha = 1;
    /* fold creases fade as the letter flattens */
    const crease = 1 - k.unfold * 0.75;
    ctx.fillStyle = `rgba(0,0,0,${0.05 * crease})`; ctx.fillRect(0, h / 3, PW, 2); ctx.fillRect(0, (2 * h) / 3, PW, 2);
    if (k.unfold > 0 && k.unfold < 1) { const sh = ctx.createLinearGradient(0, 0, 0, h / 3); sh.addColorStop(0, `rgba(0,0,0,${0.06 * (1 - k.unfold)})`); sh.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = sh; ctx.fillRect(0, 0, PW, h / 3); }
    if (k.unfold >= 0.98) {
      /* rules and the top ornament */
      ctx.strokeStyle = d.rule; ctx.lineWidth = 1.5;
      for (let y = st.ruleFrom; y < h - 60; y += st.ruleStep) { ctx.beginPath(); ctx.moveTo(56, y); ctx.lineTo(PW - 56, y); ctx.stroke(); }
      ornament(ctx, st, PW / 2, 70);
      for (const l of st.lines) writeLine(ctx, st, l, t);
    }
    ctx.restore();
    ctx.restore();
  }

  function ornament(ctx, st, x, y) {
    const { d, id } = st;
    ctx.save();
    if (id === 'adras' || id === 'kraft') { ctx.fillStyle = d.accent; for (let i = -2; i <= 2; i++) { ctx.save(); ctx.translate(x + i * 34, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-7, -7, 14, 14); ctx.restore(); } }
    else if (id === 'rishton') rosette(ctx, x, y, 30, ['#1C4FA0', '#FFFFFF', '#2BA3B5', '#1C4FA0']);
    else if (id === 'oltin') { ctx.fillStyle = '#C9952E'; spark(ctx, x, y, 22); spark(ctx, x - 46, y + 6, 10); spark(ctx, x + 46, y + 6, 10); }
    else if (id === 'anor' || id === 'qorbobo') rosette(ctx, x, y, 30, ['#8E1626', '#E3B24F', '#C9253A', '#FFF7E6']);
    else { ctx.strokeStyle = d.accent; ctx.lineWidth = 3; ctx.lineCap = 'round'; for (let a = 0; a < 3; a++) { ctx.beginPath(); const ang = (a * Math.PI) / 3; ctx.moveTo(x - Math.cos(ang) * 22, y - Math.sin(ang) * 22); ctx.lineTo(x + Math.cos(ang) * 22, y + Math.sin(ang) * 22); ctx.stroke(); } }
    ctx.restore();
  }

  function writeLine(ctx, st, l, t) {
    const k = seg(t, l.t0, l.t1);
    if (k <= 0) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(l.x - 12, l.y - 70, (l.w + 24) * k, 100); ctx.clip();
    ctx.fillStyle = l.sign ? st.d.accent : st.d.ink;
    ctx.font = l.font;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(l.text, l.x, l.y);
    ctx.restore();
    if (k < 1) { ctx.fillStyle = st.d.ink; ctx.globalAlpha = 0.65; disc(ctx, l.x + l.w * k + 2, l.y - 10, 3.5); ctx.globalAlpha = 1; }
    if (l.sign && k >= 1) {
      const kk = seg(t, l.t1, l.t1 + 0.5);
      ctx.save(); ctx.translate(l.x + l.w + 30, l.y - 18); ctx.scale(kk, kk); ctx.fillStyle = st.d.accent;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.bezierCurveTo(-16, -6, -8, -18, 0, -8); ctx.bezierCurveTo(8, -18, 16, -6, 0, 8); ctx.fill();
      ctx.restore();
    }
  }

  function watermark(ctx, st, dark) {
    ctx.save();
    ctx.font = `600 24px ${st.F.ui}`; ctx.textAlign = 'center';
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.7)' : 'rgba(30,28,36,0.55)';
    ctx.fillText('t.me/sandiq_app', W / 2, H - 46);
    ctx.restore();
  }

  function drawLetter(ctx, t, st, opts) {
    const o = opts || {};
    const tt = o.hold != null ? Math.min(t, o.hold) : t;
    ctx.save();
    ctx.globalAlpha = seg(t, 0, 0.35);
    ctx.drawImage(st.bg, 0, 0);
    ctx.globalAlpha = 1;
    const darkBg = st.id === 'oltin' || st.id === 'adras' || st.id === 'anor' || st.id === 'qorbobo';
    drawSnow(ctx, st.env, st.flakes, t);

    /* envelope */
    const arrive = outBack(seg(tt, 0.1, 1.0));
    const drop = inCubic(seg(tt, T.drop, T.drop + 0.7));
    if (drop < 1) {
      drawEnvelope(ctx, st, {
        y: lerp(H + 300, H * 0.5, arrive) + drop * 900,
        rot: lerp(-0.14, -0.03, arrive) * (1 - seg(tt, T.flap, T.rise)) + drop * 0.12,
        alpha: 1 - drop * 0.6,
        nameK: seg(tt, 0.75, 1.45),
        pulse: o.hold != null && t > o.hold ? (t - o.hold) * 0.9 : seg(tt, T.seal, T.crack) * 0.99,
        seal: 1 - seg(tt, T.crack + 0.25, T.crack + 0.55),
        crack: outCubic(seg(tt, T.crack, T.crack + 0.4)),
        flap: Math.cos(Math.PI * inOut(seg(tt, T.flap, T.flap + 0.55))),
        paperRise: outCubic(seg(tt, T.rise, T.drop)) * (drop > 0 ? 0 : 1),
      });
    }
    /* confetti after the signature */
    const cf = seg(t, st.end - 1.4, st.end + 2);
    if (cf > 0) {
      const cols = [st.d.accent, st.d.seal, '#F2B705', '#2BA3B5', '#FFFFFF'];
      const tc = t - (st.end - 1.4);
      for (const c of st.confetti) {
        const y = c.y + c.v * tc; if (y > H + 20) continue;
        ctx.save(); ctx.translate(c.x + Math.sin(tc * 2 + c.rot) * 20, y); ctx.rotate(c.rot + c.vr * tc);
        ctx.fillStyle = cols[Math.floor(c.c * cols.length)]; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }
    }
    /* the letter, once it is out */
    if (tt >= T.drop) {
      const mv = outCubic(seg(tt, T.drop, T.unfold));
      const startY = H * 0.5 - EH / 2 - 180;
      drawPaper(ctx, st, tt, {
        cx: W / 2,
        cy: lerp(startY, H * 0.47, mv),
        scale: lerp((EW - 70) / PW, 1, mv),
        unfold: seg(tt, T.unfold, T.write - 0.05),
      });
    }
    drawSnow(ctx, st.env, st.front, t, 'bokeh');
    if (!o.noMark) watermark(ctx, st, darkBg);
    ctx.restore();
  }

  function letter(data, env) {
    const st = prepareLetter(data, env);
    st.env = env;
    return { duration: st.end + 0.4, sealAt: T.crack - 0.05, draw: (ctx, t, o) => drawLetter(ctx, t, st, o) };
  }

  /* ---------- Qorbobo videos ---------- */
  const QORBOBO = [
    { id: 'ism', price: 0 },
    { id: 'guvohnoma', price: 9900 },
    { id: 'sovga', price: 14900 },
    { id: 'xat', price: 19900 },
    { id: 'qongiroq', price: 49900, soon: true },
  ];

  const QT = {
    uz: { hello: 'Assalomu alaykum,', knows: 'Qorbobo seni taniydi!', book: 'Yaxshi bolalar kitobi', year: '2026', cert: 'Yaxshi bola guvohnomasi', given: 'Ushbu guvohnoma beriladi:', reason: "2026-yil davomida eng yaxshi bola bo'lgani uchun", sign: 'Qorbobo', gift: 'uchun', onway: "Sovg'ang yo'lda!", happy: (n) => `Yangi yil muborak, ${n}!`, letterGreet: (n) => `Aziz ${n}!`,
      letterText: (n) => `Men seni butun yil kuzatib turdim. Sen mehribon, aqlli va jasur bo'lding. Ota-onangni xursand qilding. Shuning uchun sening isming mening kitobimda eng yuqorida turibdi. Yangi yilda orzularing ushalsin!` },
    ru: { hello: 'Здравствуй,', knows: 'Корбобо знает тебя!', book: 'Книга хороших детей', year: '2026', cert: 'Грамота хорошего ребёнка', given: 'Эта грамота вручается:', reason: 'за то, что весь 2026 год был самым хорошим', sign: 'Корбобо', gift: 'для', onway: 'Твой подарок уже в пути!', happy: (n) => `С Новым годом, ${n}!`, letterGreet: (n) => `Дорогой(ая) ${n}!`,
      letterText: () => 'Я весь год наблюдал за тобой. Ты был добрым, умным и смелым. Ты радовал родителей. Поэтому твоё имя стоит в моей книге на самом верху. Пусть в новом году сбудутся все твои мечты!' },
    en: { hello: 'Hello,', knows: 'Qorbobo knows you!', book: 'The book of good children', year: '2026', cert: 'Good child certificate', given: 'This certificate is given to:', reason: 'for being the best child all through 2026', sign: 'Qorbobo', gift: 'for', onway: 'Your gift is on its way!', happy: (n) => `Happy New Year, ${n}!`, letterGreet: (n) => `Dear ${n}!`,
      letterText: () => 'I watched you all year. You were kind, clever and brave. You made your parents happy. That is why your name is at the very top of my book. May your dreams come true in the new year!' },
  };

  function portrait(ctx, img, k, zoom, panY) {
    /* cover the frame with the portrait, slowly pushing in */
    const s = Math.max(W / img.width, H / img.height) * zoom;
    const w = img.width * s, h = img.height * s;
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2 + panY, w, h);
  }

  function writeIn(ctx, text, x, y, font, color, k, align) {
    ctx.save();
    ctx.font = font; ctx.textAlign = align || 'center';
    const w = ctx.measureText(text).width;
    const left = align === 'left' ? x : x - w / 2;
    ctx.beginPath(); ctx.rect(left - 14, y - 120, (w + 28) * clamp(k, 0, 1), 170); ctx.clip();
    ctx.fillStyle = color; ctx.fillText(text, x, y);
    ctx.restore();
  }

  function parchment(ctx, env, x, y, w, h) {
    ctx.fillStyle = 'rgba(20,10,0,0.25)'; rr(ctx, x + 8, y + 16, w, h, 18); ctx.fill();
    ctx.fillStyle = grad(ctx, x, y, x, y + h, ['#FFF6DE', '#F3E2B8']); rr(ctx, x, y, w, h, 18); ctx.fill();
    ctx.save(); rr(ctx, x, y, w, h, 18); ctx.clip();
    ctx.globalAlpha = 0.7; ctx.fillStyle = ctx.createPattern(sprites(env).noise, 'repeat'); ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(x + w / 2, y + h / 2, w * 0.3, x + w / 2, y + h / 2, w * 0.85); g.addColorStop(0, 'rgba(160,110,40,0)'); g.addColorStop(1, 'rgba(160,110,40,0.28)');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  function sealStamp(ctx, F, x, y, k, color) {
    if (k <= 0) return;
    const s = k < 0.6 ? lerp(2.2, 0.9, outCubic(k / 0.6)) : lerp(0.9, 1, outBack((k - 0.6) / 0.4));
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha = clamp(k * 3, 0, 1);
    ctx.fillStyle = color || '#B01E2E';
    ctx.beginPath(); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, r = i % 2 ? 52 : 58; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; disc(ctx, 0, 0, 40);
    ctx.fillStyle = '#FFE7A8'; ctx.font = `44px ${F.serif}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Q', 0, 3);
    ctx.restore();
  }

  function qorboboBase(data, env) {
    const kind = (QORBOBO.find((q) => q.id === data.kind) || QORBOBO[0]).id;
    const L = QT[data.lang] || QT.uz;
    const name = String(data.name || '').trim() || 'Madina';
    const F = env.fonts || { hand: 'Caveat', serif: 'Prata', ui: 'Onest' };
    const img = env.images && env.images.qorbobo;
    const snowBack = snowField(11, 60, { min: 2, max: 5, vmin: 50, vmax: 110 });
    const snowFront = snowField(12, 12, { min: 16, max: 30, vmin: 90, vmax: 170, alpha: 0.55 });
    const st = { F, env, id: 'qorbobo' };
    const twinkle = snowField(13, 14, { min: 0, max: 0 });

    if (kind === 'xat') {
      const inner = letter({ design: 'qorbobo', to: name, from: L.sign, greeting: L.letterGreet(name), text: L.letterText(name) }, env);
      const intro = 2.4;
      return {
        duration: intro + inner.duration,
        draw(ctx, t) {
          if (t < intro + 0.4) {
            if (img) portrait(ctx, img, 0, lerp(1.04, 1.12, t / intro), 0); else { ctx.fillStyle = '#16205C'; ctx.fillRect(0, 0, W, H); }
            drawSnow(ctx, env, snowBack, t);
            ctx.fillStyle = grad(ctx, 0, H * 0.55, 0, H, ['rgba(10,12,40,0)', 'rgba(10,12,40,0.85)']); ctx.fillRect(0, H * 0.55, W, H * 0.45);
            writeIn(ctx, L.happy(name), W / 2, H - 200, `600 64px ${F.hand}`, '#FFF1C9', seg(t, 0.4, 1.8));
          }
          if (t >= intro) {
            ctx.save(); ctx.globalAlpha = seg(t, intro, intro + 0.4);
            inner.draw(ctx, t - intro);
            ctx.restore();
          }
        },
      };
    }

    const duration = { ism: 12.5, guvohnoma: 12, sovga: 11 }[kind] || 12;
    return {
      duration,
      draw(ctx, t) {
        if (kind === 'ism') {
          const flash = seg(t, 5.6, 6.2) - seg(t, 6.2, 6.9);
          if (t < 6.2) {
            if (img) portrait(ctx, img, 0, lerp(1.02, 1.16, outCubic(seg(t, 0, 6.2))), lerp(0, -30, seg(t, 0, 6.2))); else { ctx.fillStyle = '#16205C'; ctx.fillRect(0, 0, W, H); }
            const glowA = 0.18 + 0.06 * Math.sin(t * 7) + 0.04 * Math.sin(t * 13);
            const g = ctx.createRadialGradient(120, 900, 0, 120, 900, 520); g.addColorStop(0, `rgba(255,170,80,${glowA})`); g.addColorStop(1, 'rgba(255,170,80,0)');
            ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
            for (const s of twinkle) { const a = 0.5 + 0.5 * Math.sin(t * 3 + s.p * 5); ctx.fillStyle = `rgba(255,236,180,${a * 0.9})`; spark(ctx, s.x, s.y * 0.45, 4 + a * 6); }
            drawSnow(ctx, env, snowBack, t);
            ctx.fillStyle = grad(ctx, 0, H * 0.5, 0, H, ['rgba(10,12,40,0)', 'rgba(10,12,40,0.88)']); ctx.fillRect(0, H * 0.5, W, H * 0.5);
            writeIn(ctx, L.hello, W / 2, H - 300, `500 52px ${F.hand}`, '#FFFFFF', seg(t, 1.0, 2.0));
            const nk = seg(t, 2.1, 3.4);
            const big = `700 ${name.length > 9 ? 110 : 140}px ${F.hand}`;
            writeIn(ctx, name + '!', W / 2, H - 150, big, '#F6CF6A', nk);
            if (nk >= 1) { for (let i = 0; i < 6; i++) { const a = seg(t, 3.4 + i * 0.12, 4.2 + i * 0.12); ctx.fillStyle = `rgba(255,236,180,${(1 - a) * 0.9})`; spark(ctx, W / 2 + Math.cos(i) * (140 + a * 120), H - 200 + Math.sin(i * 2) * (40 + a * 60), 10 * (1 - a) + 2); } }
          } else {
            ctx.fillStyle = grad(ctx, 0, 0, 0, H, ['#1B1730', '#3A1E1E']); ctx.fillRect(0, 0, W, H);
            const g = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, 700); g.addColorStop(0, 'rgba(255,200,120,0.35)'); g.addColorStop(1, 'rgba(255,200,120,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
            const bk = outCubic(seg(t, 6.2, 7.0));
            ctx.save(); ctx.translate(W / 2, H * 0.47); ctx.scale(lerp(0.85, 1, bk), lerp(0.85, 1, bk)); ctx.translate(-W / 2, -H * 0.47);
            parchment(ctx, env, 70, 260, 580, 760);
            ctx.fillStyle = '#8E1626'; ctx.font = `34px ${F.serif}`; ctx.textAlign = 'center'; ctx.fillText(L.book, W / 2, 340);
            ctx.fillStyle = '#B08A4A'; ctx.fillText(L.year, W / 2, 386);
            ctx.strokeStyle = 'rgba(140,100,40,0.35)'; ctx.lineWidth = 2;
            const r = rng(5);
            for (let i = 0; i < 9; i++) { const y = 450 + i * 56; if (i === 4) continue; ctx.beginPath(); ctx.moveTo(130, y); ctx.lineTo(130 + 200 + r() * 200, y); ctx.stroke(); }
            writeIn(ctx, name, W / 2, 450 + 4 * 56 + 8, `700 84px ${F.hand}`, '#B0831E', seg(t, 7.2, 8.4));
            const ck = seg(t, 8.5, 9.0);
            if (ck > 0) { ctx.strokeStyle = '#1E8A5A'; ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(560, 672); ctx.lineTo(560 + 18 * Math.min(1, ck * 2), 672 + 18 * Math.min(1, ck * 2)); if (ck > 0.5) ctx.lineTo(578 + 44 * (ck - 0.5) * 2, 690 - 52 * (ck - 0.5) * 2); ctx.stroke(); }
            ctx.restore();
            writeIn(ctx, L.happy(name), W / 2, 1130, `600 58px ${F.hand}`, '#FFF1C9', seg(t, 9.2, 10.6));
            drawSnow(ctx, env, snowBack, t);
          }
          if (flash > 0) { ctx.fillStyle = `rgba(255,246,225,${flash})`; ctx.fillRect(0, 0, W, H); }
          drawSnow(ctx, env, snowFront, t, 'bokeh');
          watermark(ctx, st, true);
          return;
        }
        if (kind === 'guvohnoma') {
          ctx.fillStyle = grad(ctx, 0, 0, 0, H, ['#0F1A45', '#23307E']); ctx.fillRect(0, 0, W, H);
          drawSnow(ctx, env, snowBack, t);
          const ak = outBack(seg(t, 0.2, 1.2));
          ctx.save(); ctx.translate(W / 2, H / 2 + (1 - ak) * 900); ctx.rotate((1 - ak) * 0.2); ctx.translate(-W / 2, -H / 2);
          parchment(ctx, env, 50, 170, 620, 940);
          ctx.strokeStyle = '#B0831E'; ctx.lineWidth = 4; rr(ctx, 74, 194, 572, 892, 12); ctx.stroke(); ctx.lineWidth = 1.5; rr(ctx, 86, 206, 548, 868, 8); ctx.stroke();
          for (const [x, y] of [[96, 216], [624, 216], [96, 1064], [624, 1064]]) rosette(ctx, x, y, 26, ['#8E1626', '#E3B24F', '#C9253A', '#FFF7E6']);
          if (img) {
            ctx.save(); ctx.beginPath(); ctx.arc(W / 2, 330, 84, 0, TAU); ctx.clip();
            const s = 200 / img.width; ctx.drawImage(img, W / 2 - 100, 330 - 100 - 20, img.width * s, img.height * s); ctx.restore();
            ctx.strokeStyle = '#B0831E'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(W / 2, 330, 86, 0, TAU); ctx.stroke();
          }
          ctx.textAlign = 'center'; ctx.fillStyle = '#8E1626'; ctx.font = `40px ${F.serif}`; ctx.fillText(L.cert, W / 2, 490);
          ctx.fillStyle = '#B08A4A'; ctx.font = `30px ${F.serif}`; ctx.fillText(L.year, W / 2, 536);
          ctx.fillStyle = '#5A4A30'; ctx.font = `500 30px ${F.ui}`; ctx.fillText(L.given, W / 2, 610);
          writeIn(ctx, name, W / 2, 730, `700 ${name.length > 9 ? 96 : 120}px ${F.hand}`, '#2A1F5C', seg(t, 1.6, 3.0));
          ctx.strokeStyle = 'rgba(140,100,40,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(150, 760); ctx.lineTo(570, 760); ctx.stroke();
          ctx.fillStyle = '#5A4A30'; ctx.font = `500 28px ${F.ui}`;
          const rs = wrap(ctx, L.reason, 470); rs.forEach((l, i) => { ctx.globalAlpha = seg(t, 3.1 + i * 0.2, 3.6 + i * 0.2); ctx.fillText(l, W / 2, 820 + i * 40); }); ctx.globalAlpha = 1;
          writeIn(ctx, L.sign, 470, 990, `600 64px ${F.hand}`, '#8E1626', seg(t, 4.4, 5.4));
          sealStamp(ctx, F, 210, 960, seg(t, 5.8, 6.5));
          ctx.restore();
          const shake = seg(t, 6.15, 6.45); if (shake > 0 && shake < 1) { /* thump */ ctx.fillStyle = `rgba(255,255,255,${0.12 * (1 - shake)})`; ctx.fillRect(0, 0, W, H); }
          if (t > 6.5) for (let i = 0; i < 10; i++) { const a = seg(t, 6.5 + i * 0.08, 7.6 + i * 0.08); if (a <= 0 || a >= 1) continue; ctx.fillStyle = `rgba(255,226,140,${1 - a})`; spark(ctx, 210 + Math.cos(i * 0.63 * TAU / 6) * (70 + a * 140), 960 + Math.sin(i * 0.63 * TAU / 6) * (70 + a * 140), 12 * (1 - a) + 3); }
          writeIn(ctx, L.happy(name), W / 2, 1200, `600 52px ${F.hand}`, '#FFF1C9', seg(t, 7.6, 9.0));
          drawSnow(ctx, env, snowFront, t, 'bokeh');
          watermark(ctx, st, true);
          return;
        }
        /* sovga: a gift with a name tag shakes and bursts open */
        ctx.fillStyle = grad(ctx, 0, 0, 0, H, ['#2A0F18', '#5E1424']); ctx.fillRect(0, 0, W, H);
        const g = ctx.createRadialGradient(W / 2, 760, 0, W / 2, 760, 600); g.addColorStop(0, 'rgba(255,190,120,0.35)'); g.addColorStop(1, 'rgba(255,190,120,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        drawSnow(ctx, env, snowBack, t);
        const open = seg(t, 5.0, 5.6);
        const shakeA = t < 5 ? Math.sin(t * 38) * 0.06 * (seg(t, 2.6, 3.0) - seg(t, 3.4, 3.6) + seg(t, 3.9, 4.2) - seg(t, 4.5, 4.7) + seg(t, 4.75, 4.95)) : 0;
        const bx = W / 2, by = 820, bw = 380, bh = 300;
        if (open > 0) {
          const beams = outCubic(open);
          ctx.save(); ctx.translate(bx, by - bh / 2); ctx.globalAlpha = 0.7 * beams;
          for (let i = 0; i < 9; i++) { ctx.rotate(TAU / 9 + t * 0.02); ctx.fillStyle = 'rgba(255,232,170,0.35)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-60, -900 * beams); ctx.lineTo(60, -900 * beams); ctx.closePath(); ctx.fill(); }
          ctx.restore();
        }
        ctx.save(); ctx.translate(bx, by); ctx.rotate(shakeA);
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, bh / 2 + 18, bw * 0.6, 22, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = grad(ctx, -bw / 2, 0, bw / 2, 0, ['#A9182B', '#D7384A', '#A9182B']); ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
        ctx.fillStyle = '#E3B24F'; ctx.fillRect(-26, -bh / 2, 52, bh);
        const lidUp = outBack(open) * 520, lidRot = open * -0.5;
        ctx.save(); ctx.translate(0, -bh / 2 - lidUp); ctx.rotate(lidRot);
        ctx.fillStyle = grad(ctx, -bw / 2, 0, bw / 2, 0, ['#B81C30', '#E04A5A', '#B81C30']); ctx.fillRect(-bw / 2 - 20, -70, bw + 40, 74);
        ctx.fillStyle = '#E3B24F'; ctx.fillRect(-26, -70, 52, 74);
        ctx.beginPath(); ctx.ellipse(-50, -88, 60, 30, -0.4, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.ellipse(50, -88, 60, 30, 0.4, 0, TAU); ctx.fill(); disc(ctx, 0, -80, 20);
        ctx.restore();
        /* the tag with the name */
        if (open < 1) {
          ctx.save(); ctx.translate(bw / 2 - 150, -bh / 2 + 30); ctx.rotate(0.22 + shakeA * 2);
          ctx.strokeStyle = '#E3B24F'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(40, 60); ctx.stroke();
          ctx.translate(40, 60);
          ctx.fillStyle = '#FFF6DE'; rr(ctx, -10, 0, 250, 120, 14); ctx.fill();
          ctx.fillStyle = '#5E1424'; ctx.font = `500 30px ${F.ui}`; ctx.textAlign = 'left';
          ctx.restore();
          ctx.save(); ctx.translate(bw / 2 - 150, -bh / 2 + 30); ctx.rotate(0.22 + shakeA * 2); ctx.translate(40, 60);
          writeIn(ctx, name, 115, 78, `700 ${name.length > 7 ? 48 : 62}px ${F.hand}`, '#8E1626', seg(t, 1.0, 2.2));
          ctx.restore();
        }
        ctx.restore();
        if (open > 0) {
          const r = rng(31), tc = t - 5.0;
          for (let i = 0; i < 70; i++) {
            const a = r() * TAU, sp = 300 + r() * 700, x = bx + Math.cos(a) * sp * tc * 0.7, y = by - bh / 2 + Math.sin(a) * sp * tc * 0.6 - 260 * tc + 380 * tc * tc;
            if (y > H) continue;
            ctx.fillStyle = ['#F2B705', '#FFFFFF', '#E04A5A', '#2BA3B5'][i % 4]; ctx.save(); ctx.translate(x, y); ctx.rotate(r() * 6 + tc * 5); ctx.fillRect(-6, -3, 12, 6); ctx.restore();
          }
        }
        writeIn(ctx, `${name}, ${L.onway.charAt(0).toLowerCase() + L.onway.slice(1)}`, W / 2, 300, `600 ${name.length > 8 ? 50 : 60}px ${F.hand}`, '#FFF1C9', seg(t, 6.0, 7.6));
        writeIn(ctx, L.happy(name), W / 2, 1180, `600 50px ${F.hand}`, '#F6CF6A', seg(t, 7.8, 9.2));
        drawSnow(ctx, env, snowFront, t, 'bokeh');
        watermark(ctx, st, true);
      },
    };
  }

  /* A talking Qorbobo in front: data.talk = seconds of the lip-synced clip. The server feeds its frames
     through env.images.talk (a canvas it repaints every frame), then the usual animation follows. */
  function charLib(env) {
    if (env && env.Character) return env.Character;
    if (typeof SandiqCharacter !== 'undefined') return SandiqCharacter; /* eslint-disable-line no-undef */
    if (typeof require === 'function') { try { return require('./character.js'); } catch (e) { return null; } }
    return null;
  }

  /* Qorbobo drawn in code talks first: data.look picks one of six looks; data.speech carries the voice timing
     { start, dur, vis: [[t, shape]...], env: '0123..' loudness per 1/30 s }. Then the chosen video type follows. */
  function qorboboCharacter(data, env, Char) {
    const base = qorboboBase(data, env);
    const kind = (QORBOBO.find((q) => q.id === data.kind) || QORBOBO[0]).id;
    const L = QT[data.lang] || QT.uz;
    const name = String(data.name || '').trim() || 'Madina';
    const F = env.fonts || { hand: 'Caveat', serif: 'Prata', ui: 'Onest' };
    const st = { F, env, id: 'qorbobo' };
    const sp = data.speech && Array.isArray(data.speech.vis) ? data.speech : null;
    const start = sp ? Number(sp.start) || 0.6 : 0.6;
    const end = sp ? start + (Number(sp.dur) || 0) : 0;
    const talk = Number(data.talk) || (sp ? end + 0.9 : 4.2);
    const skip = { ism: 6.2, xat: 2.4 }[kind] || 0;
    const r = rng(hash(name + data.look));
    const blinks = []; for (let b = 0.9 + r(); b < talk + 1; b += 2.6 + r() * 2.4) { blinks.push(b); if (r() < 0.2) blinks.push(b + 0.32); }
    const bump = (t, at, w) => { const x = (t - at) / w; return x < 0 || x > 1 ? 0 : Math.sin(x * Math.PI); };
    function pose(t) {
      let shape = 'rest', open = 0;
      if (sp && t >= start && t <= end + 0.1) {
        shape = Char.shapeAt(sp.vis, t);
        if (sp.env) { const i = Math.floor((t - start) * 30); open = i >= 0 && i < sp.env.length ? Number(sp.env[i]) / 9 : 0; if (open < 0.06 && shape !== 'm') shape = 'rest'; }
        else open = 0.8;
      }
      let blink = 0; for (const b of blinks) { const d = Math.abs(t - b); if (d < 0.07) blink = Math.max(blink, 1 - d / 0.07); }
      const speaking = shape !== 'rest' ? 1 : 0;
      return {
        t, shape, open, blink, breath: t * 0.28,
        arm: clamp(seg(t, 0.15, 0.6) - seg(t, 2.5, 3.0) + seg(t, talk - 1.9, talk - 1.5), 0, 1), wave: t * 7,
        brow: 0.7 * bump(t, start - 0.2, 1.0) + 0.5 * bump(t, end - 1.3, 1.1),
        smile: (sp ? (t < start ? 0.5 : 0.22) : 0.5) + 0.55 * seg(t, end - 0.3, end + 0.4),
        tilt: 0.45 * Math.sin(t * 0.8) + 0.18 * Math.sin(t * 2.1), sway: 0.6 * Math.sin((t - 0.3) * 0.8),
        nod: speaking * 0.5 * Math.sin(t * 4.3) * (0.4 + open), look: 0.15 * Math.sin(t * 0.37),
        glow: 0.35 + 0.65 * Math.max(bump(t, start, 1.2), bump(t, end - 1.3, 1.3)),
        zoom: lerp(1, 1.1, inOut(seg(t, 1.8, 3.6))), lang: data.lang, fontHand: F.hand,
      };
    }
    return {
      duration: talk + base.duration - skip,
      talk,
      pose,
      draw(ctx, t) {
        if (t < talk) {
          Char.draw(ctx, data.look, pose(t));
          const textA = 1 - seg(t, 3.8, 4.4);
          if (textA > 0) {
            ctx.save(); ctx.globalAlpha = textA;
            ctx.fillStyle = grad(ctx, 0, H * 0.74, 0, H, ['rgba(10,12,40,0)', 'rgba(10,12,40,0.7)']); ctx.fillRect(0, H * 0.74, W, H * 0.26);
            writeIn(ctx, L.hello, W / 2, H - 210, `500 46px ${F.hand}`, '#FFFFFF', seg(t, 0.3, 1.1));
            writeIn(ctx, name + '!', W / 2, H - 100, `700 ${name.length > 9 ? 92 : 112}px ${F.hand}`, '#F6CF6A', seg(t, start + 0.4, start + 1.4));
            ctx.restore();
          }
          watermark(ctx, st, true);
          return;
        }
        base.draw(ctx, t - talk + skip);
        if (kind !== 'ism') {
          const flash = 1 - seg(t, talk, talk + 0.6);
          if (flash > 0) { ctx.fillStyle = `rgba(255,246,225,${flash * 0.9})`; ctx.fillRect(0, 0, W, H); }
        }
      },
    };
  }

  function qorbobo(data, env) {
    if (data.look) { const Char = charLib(env); if (Char) return qorboboCharacter(data, env, Char); }
    const base = qorboboBase(data, env);
    const talk = Number(data.talk) || 0;
    if (!talk || !env.images || !env.images.talk) return base;
    const kind = (QORBOBO.find((q) => q.id === data.kind) || QORBOBO[0]).id;
    const L = QT[data.lang] || QT.uz;
    const name = String(data.name || '').trim() || 'Madina';
    const F = env.fonts || { hand: 'Caveat', serif: 'Prata', ui: 'Onest' };
    const st = { F, env, id: 'qorbobo' };
    const snowBack = snowField(21, 50, { min: 2, max: 5, vmin: 50, vmax: 110 });
    const snowFront = snowField(22, 10, { min: 16, max: 30, vmin: 90, vmax: 170, alpha: 0.45 });
    const skip = { ism: 6.2, xat: 2.4 }[kind] || 0;
    return {
      duration: talk + base.duration - skip,
      draw(ctx, t) {
        if (t < talk) {
          portrait(ctx, env.images.talk, 0, lerp(1.0, 1.05, t / talk), 0);
          const glowA = 0.14 + 0.05 * Math.sin(t * 7) + 0.03 * Math.sin(t * 13);
          const g = ctx.createRadialGradient(120, 900, 0, 120, 900, 520); g.addColorStop(0, `rgba(255,170,80,${glowA})`); g.addColorStop(1, 'rgba(255,170,80,0)');
          ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
          drawSnow(ctx, env, snowBack, t);
          ctx.fillStyle = grad(ctx, 0, H * 0.62, 0, H, ['rgba(10,12,40,0)', 'rgba(10,12,40,0.82)']); ctx.fillRect(0, H * 0.62, W, H * 0.38);
          writeIn(ctx, L.hello, W / 2, H - 250, `500 50px ${F.hand}`, '#FFFFFF', seg(t, 0.2, 1.0));
          writeIn(ctx, name + '!', W / 2, H - 130, `700 ${name.length > 9 ? 100 : 124}px ${F.hand}`, '#F6CF6A', seg(t, 1.0, 2.1));
          drawSnow(ctx, env, snowFront, t, 'bokeh');
          watermark(ctx, st, true);
          return;
        }
        base.draw(ctx, t - talk + skip);
        if (kind !== 'ism') {
          const flash = 1 - seg(t, talk, talk + 0.6);
          if (flash > 0) { ctx.fillStyle = `rgba(255,246,225,${flash * 0.9})`; ctx.fillRect(0, 0, W, H); }
        }
      },
    };
  }

  /* the text of Qorbobo's letter, so a voice service can read the same words */
  function letterTextFor(data) { return (QT[data.lang] || QT.uz).letterText(String(data.name || '')); }

  return { W, H, DESIGNS, QORBOBO, letter, qorbobo, letterTextFor };
});
