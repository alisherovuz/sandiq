/* Qorbobo drawn entirely in code. One rig, three looks. Every moving part takes a value from `pose`,
   so the same drawing becomes animation: mouth (0 closed .. 1 wide), shape (a, o, e, m, f), blink (0..1),
   look (-1..1), brow (-1..1), wave (hand angle), breath, tilt. Works in the browser and on the server. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SandiqCharacter = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const W = 720, H = 1280;
  const P = (d) => new (globalThis.Path2D)(d);
  const lerp = (a, b, t) => a + (b - a) * t;

  function lin(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((c, i) => g.addColorStop(Array.isArray(c) ? c[0] : i / (stops.length - 1), Array.isArray(c) ? c[1] : c));
    return g;
  }
  function rad(ctx, x, y, r0, r1, stops, x1, y1) {
    const g = ctx.createRadialGradient(x, y, r0, x1 ?? x, y1 ?? y, r1);
    stops.forEach((c, i) => g.addColorStop(Array.isArray(c) ? c[0] : i / (stops.length - 1), Array.isArray(c) ? c[1] : c));
    return g;
  }
  function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); }
  function rng(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }

  /* a fluffy outline: bumps along an ellipse, used for fur, beard edges and clouds */
  function fluff(ctx, cx, cy, rx, ry, bumps, depth, phase = 0, from = 0, to = Math.PI * 2) {
    ctx.beginPath();
    const n = bumps;
    for (let i = 0; i <= n; i++) {
      const a0 = from + ((to - from) * i) / n;
      const x = cx + Math.cos(a0 + phase) * rx, y = cy + Math.sin(a0 + phase) * ry;
      if (i === 0) { ctx.moveTo(x, y); continue; }
      const am = from + ((to - from) * (i - 0.5)) / n;
      const mx = cx + Math.cos(am + phase) * (rx + depth), my = cy + Math.sin(am + phase) * (ry + depth);
      ctx.quadraticCurveTo(mx, my, x, y);
    }
    ctx.closePath();
  }

  /* ---------- mouth: the part that speaks ---------- */
  /* shapes are [width, open, round]: how wide, how far open, how round the lips are */
  const SHAPES = { rest: [1, 0, 0], a: [1, 1, 0.1], e: [1.15, 0.55, 0], i: [1.1, 0.35, 0], o: [0.62, 0.85, 1], u: [0.5, 0.5, 1], m: [0.95, 0, 0], f: [1, 0.18, 0], smile: [1.2, 0.25, 0] };
  function mouthGeom(pose) {
    const s = SHAPES[pose.shape] || SHAPES.rest;
    const open = (pose.mouth ?? 0) * (pose.shape ? 1 : 1);
    return { w: s[0], o: Math.max(s[1] * (pose.shape ? 1 : open), pose.shape ? 0 : open), r: s[2] };
  }
  function drawMouth(ctx, x, y, scale, pose, pal) {
    const g = mouthGeom(pose);
    const w = 44 * scale * g.w, h = 6 + 56 * scale * g.o;
    ctx.save();
    ctx.translate(x, y);
    const lips = new (globalThis.Path2D)();
    if (g.r > 0.5) lips.ellipse(0, h / 2 - 2, w * 0.72, h / 2 + 5, 0, 0, Math.PI * 2);
    else {
      lips.moveTo(-w, 0);
      lips.bezierCurveTo(-w * 0.55, -7 * scale, w * 0.55, -7 * scale, w, 0);
      lips.bezierCurveTo(w * 0.85, h * 1.05, -w * 0.85, h * 1.05, -w, 0);
      lips.closePath();
    }
    if (g.o >= 0.05) {
      ctx.fillStyle = pal.mouth; ctx.fill(lips);
      ctx.save(); ctx.clip(lips);
      ell(ctx, 0, h * 0.95, w * 0.62, h * 0.42); ctx.fillStyle = pal.tongue; ctx.fill();
      if (g.r < 0.5) { ctx.beginPath(); ctx.ellipse(0, -2, w * 0.62, Math.min(9 * scale, h * 0.28) + 3, 0, 0, Math.PI); ctx.fillStyle = pal.teeth; ctx.fill(); }
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-w, -10, w * 2, 6);
      ctx.restore();
      ctx.lineWidth = 3.5 * scale; ctx.lineJoin = 'round'; ctx.strokeStyle = pal.lip; ctx.stroke(lips);
    } else {
      /* closed: a warm smile line, pressed for m, b, p */
      const press = pose.shape === 'm' ? 0.35 : 1;
      ctx.beginPath(); ctx.moveTo(-w * 0.9, -3); ctx.quadraticCurveTo(0, 12 * scale * press, w * 0.9, -3);
      ctx.lineWidth = 6 * scale; ctx.lineCap = 'round'; ctx.strokeStyle = pal.lip; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-w * 0.5, 14 * scale); ctx.quadraticCurveTo(0, 22 * scale, w * 0.5, 14 * scale);
      ctx.lineWidth = 3 * scale; ctx.strokeStyle = 'rgba(160,70,70,0.35)'; ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- eyes ---------- */
  function drawEye(ctx, x, y, s, pose, pal, side, kind) {
    const blink = Math.min(1, Math.max(0, pose.blink || 0));
    const look = (pose.look || 0) * 6 * s;
    ctx.save();
    ctx.translate(x, y);
    if (kind === 'dot') {
      const ry = 17 * s * (1 - blink * 0.92);
      ell(ctx, look, 0, 13 * s, Math.max(ry, 2)); ctx.fillStyle = pal.iris; ctx.fill();
      if (blink < 0.6) { ell(ctx, look + 4 * s, -6 * s, 4.5 * s, 4.5 * s); ctx.fillStyle = '#FFFFFF'; ctx.fill(); }
      ctx.restore();
      return;
    }
    const ew = kind === 'big' ? 34 * s : 30 * s, eh = kind === 'big' ? 38 * s : 27 * s;
    const open = 1 - blink;
    const lidDrop = kind === 'big' ? 0.05 : 0.2; /* a kind, slightly lowered upper lid */
    ctx.save();
    ell(ctx, 0, 0, ew, Math.max(eh * open, 1.5)); ctx.fillStyle = pal.white; ctx.fill();
    ctx.clip();
    const ir = kind === 'big' ? 24 * s : 19 * s;
    const iy = (kind === 'big' ? 4 : 3) * s;
    ell(ctx, look, iy, ir, ir); ctx.fillStyle = rad(ctx, look - 4 * s, iy - 4 * s, 1, ir, [pal.irisLight, pal.iris]); ctx.fill();
    ell(ctx, look, iy, ir * 0.5, ir * 0.5); ctx.fillStyle = '#140C10'; ctx.fill();
    ell(ctx, look + ir * 0.38, iy - ir * 0.35, ir * 0.28, ir * 0.28); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    ell(ctx, look - ir * 0.32, iy + ir * 0.38, ir * 0.12, ir * 0.12); ctx.fill();
    /* the upper lid comes down over the top of the eye */
    const lidY = -eh * open + eh * 2 * open * (lidDrop + blink * 0);
    ctx.beginPath(); ctx.moveTo(-ew - 2, -eh - 2); ctx.lineTo(ew + 2, -eh - 2); ctx.lineTo(ew + 2, lidY); ctx.quadraticCurveTo(0, lidY - eh * 0.35, -ew - 2, lidY); ctx.closePath();
    ctx.fillStyle = pal.lidSkin || pal.skin; ctx.fill();
    ctx.fillStyle = 'rgba(110,50,40,0.18)'; ctx.fillRect(-ew, lidY - 2, ew * 2, 8);
    ctx.restore();
    /* lid line and lashes */
    ctx.beginPath();
    const ly = -eh * open + eh * 2 * open * lidDrop;
    ctx.moveTo(-ew - 3, ly + 4); ctx.quadraticCurveTo(0, ly - eh * 0.45, ew + 3, ly + 4);
    ctx.lineWidth = 4.5 * s; ctx.lineCap = 'round'; ctx.strokeStyle = pal.lid; ctx.stroke();
    /* lower lid, smiling */
    ctx.beginPath(); ctx.moveTo(-ew * 0.8, eh * open * 0.75); ctx.quadraticCurveTo(0, eh * open * 1.05, ew * 0.8, eh * open * 0.75);
    ctx.lineWidth = 2.5 * s; ctx.strokeStyle = 'rgba(150,80,60,0.4)'; ctx.stroke();
    /* smile crinkles */
    ctx.beginPath();
    const cx = side * (ew + 10 * s);
    ctx.moveTo(cx, -2 * s); ctx.quadraticCurveTo(cx + side * 10 * s, 2 * s, cx + side * 16 * s, -6 * s);
    ctx.moveTo(cx, 8 * s); ctx.quadraticCurveTo(cx + side * 10 * s, 10 * s, cx + side * 16 * s, 16 * s);
    ctx.lineWidth = 2.5 * s; ctx.strokeStyle = 'rgba(150,80,60,0.45)'; ctx.stroke();
    ctx.restore();
  }

  /* ============ 1. Nuroniy: warm, soft, film-like ============ */
  const NUR = {
    skin: '#F3C3A0', skinDark: '#D88F6E', cheek: 'rgba(232,96,92,0.42)', nose: '#E58C74',
    beard: '#F7F8FB', beardShade: '#C4CEE0', beardLine: 'rgba(120,138,170,0.55)',
    coat: '#1F4BA8', coatDark: '#102A6B', coatLight: '#3E6FD1', gold: '#E2B34E', goldDark: '#9C7424', red: '#C42A3A',
    fur: '#FBFBFD', furShade: '#CBD3E2', iris: '#3D2416', irisLight: '#8A5A36', white: '#FFFDF8', lid: '#8A4E3E',
    mouth: '#5A1622', tongue: '#D45C68', teeth: '#FFFDF6', lip: '#9E3B3B', brow: '#F4F5F9',
  };

  function bgRoom(ctx, t) {
    ctx.fillStyle = lin(ctx, 0, 0, 0, H, ['#1A2350', '#232B5C', '#120F2A']); ctx.fillRect(0, 0, W, H);
    /* window with snow outside */
    ctx.save();
    ctx.fillStyle = lin(ctx, 0, 120, 0, 640, ['#2E4D8F', '#5F86C4']); ctx.beginPath(); ctx.roundRect(470, 120, 210, 420, [105, 105, 8, 8]); ctx.fill();
    ctx.clip();
    const r = rng(5);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 40; i++) { const x = 470 + r() * 210, y = ((120 + r() * 420 + (t || 0) * (30 + r() * 30)) % 420) + 120; ell(ctx, x, y, 2 + r() * 2.5, 2 + r() * 2.5); ctx.fill(); }
    ctx.restore();
    ctx.lineWidth = 14; ctx.strokeStyle = '#6B3F2A'; ctx.beginPath(); ctx.roundRect(470, 120, 210, 420, [105, 105, 8, 8]); ctx.stroke();
    ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(575, 125); ctx.lineTo(575, 540); ctx.moveTo(475, 330); ctx.lineTo(675, 330); ctx.stroke();
    /* tree lights, out of focus */
    const r2 = rng(11);
    for (let i = 0; i < 26; i++) {
      const x = 20 + r2() * 220, y = 140 + r2() * 760, rr = 14 + r2() * 26;
      const col = ['255,190,90', '255,120,110', '140,220,170', '255,230,150'][i % 4];
      const a = 0.35 + 0.25 * Math.sin((t || 0) * 2 + i);
      ctx.fillStyle = rad(ctx, x, y, 0, rr, [`rgba(${col},${a})`, `rgba(${col},0)`]); ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    /* fireplace glow from the left */
    ctx.fillStyle = rad(ctx, 40, 1180, 0, 700, ['rgba(255,150,70,0.45)', 'rgba(255,150,70,0)']); ctx.fillRect(0, 0, W, H);
  }

  function nuroniy(ctx, pose) {
    const p = NUR;
    const br = Math.sin((pose.breath || 0) * Math.PI * 2) * 4;
    const tilt = (pose.tilt || 0) * 0.05;
    const HX = 360, HY = 610; /* face centre */

    /* ---- body ---- */
    ctx.save();
    ctx.translate(0, br * 0.5);
    ctx.beginPath();
    ctx.moveTo(30, H); ctx.bezierCurveTo(30, 1020, 110, 900, 250, 870); ctx.lineTo(470, 870); ctx.bezierCurveTo(610, 900, 690, 1020, 690, H); ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, 870, 0, H, [p.coatLight, p.coat, p.coatDark]); ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = rad(ctx, 170, 990, 0, 280, ['rgba(140,175,255,0.4)', 'rgba(140,175,255,0)']); ctx.fillRect(0, 840, W, 440);
    ctx.fillStyle = rad(ctx, 580, 1060, 0, 280, ['rgba(5,10,40,0.55)', 'rgba(5,10,40,0)']); ctx.fillRect(0, 840, W, 440);
    ctx.fillStyle = p.gold; ctx.fillRect(328, 870, 64, 410);
    ctx.fillStyle = p.goldDark; ctx.fillRect(328, 870, 5, 410); ctx.fillRect(387, 870, 5, 410);
    ctx.fillStyle = p.red;
    for (let y = 880; y < H; y += 46) { ctx.beginPath(); ctx.moveTo(360, y); ctx.lineTo(380, y + 22); ctx.lineTo(360, y + 44); ctx.lineTo(340, y + 22); ctx.closePath(); ctx.fill(); }
    const ros = (x, y, s) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
      for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ell(ctx, 0, -22, 9, 18); ctx.fillStyle = k % 2 ? p.red : p.gold; ctx.fill(); }
      ell(ctx, 0, 0, 12, 12); ctx.fillStyle = p.gold; ctx.fill(); ell(ctx, 0, 0, 6, 6); ctx.fillStyle = p.red; ctx.fill();
      ctx.restore();
    };
    ros(150, 1110, 1.3); ros(585, 1150, 1.2); ros(95, 1250, 0.9);
    ctx.restore();
    ctx.fillStyle = p.furShade; fluff(ctx, 360, 890, 250, 50, 22, 12); ctx.fill();
    ctx.fillStyle = p.fur; fluff(ctx, 360, 882, 240, 42, 22, 12, 0.1); ctx.fill();
    ctx.restore();

    /* ---- the waving arm, raised beside the face ---- */
    if (pose.wave !== undefined && pose.wave !== null) {
      const a = 0.35 + Math.sin(pose.wave) * 0.22;
      ctx.save();
      ctx.translate(565, 960 + br);
      ctx.rotate(a);
      ctx.fillStyle = lin(ctx, -50, 0, 50, 0, [p.coatLight, p.coat, p.coatDark]); ctx.beginPath(); ctx.roundRect(-52, -250, 104, 280, 48); ctx.fill();
      ctx.fillStyle = p.furShade; fluff(ctx, 0, -244, 64, 26, 12, 9); ctx.fill();
      ctx.fillStyle = p.fur; fluff(ctx, 0, -250, 60, 22, 12, 9, 0.2); ctx.fill();
      ctx.fillStyle = lin(ctx, -40, -370, 40, -260, ['#E8525B', p.red, '#9C1C2B']);
      ctx.beginPath(); ctx.ellipse(4, -312, 50, 62, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-44, -300, 18, 34, -0.7, 0, Math.PI * 2); ctx.fill();
      ell(ctx, -6, -336, 16, 10, -0.4); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill();
      ctx.restore();
    }

    /* ---- head ---- */
    ctx.save();
    ctx.translate(HX, HY + 60 + br); ctx.rotate(tilt); ctx.translate(-HX, -HY - 60);
    /* hair at the temples, behind the face */
    for (const side of [-1, 1]) {
      ctx.fillStyle = p.beardShade; fluff(ctx, HX + side * 128, 590, 56, 92, 9, 10); ctx.fill();
      ctx.fillStyle = p.beard; fluff(ctx, HX + side * 124, 582, 50, 84, 9, 9); ctx.fill();
    }
    /* face */
    ell(ctx, HX, HY, 136, 150); ctx.fillStyle = rad(ctx, HX - 20, HY - 40, 20, 175, [p.skin, p.skin, p.skinDark]); ctx.fill();
    /* shadow from the fur band onto the forehead */
    ctx.save(); ell(ctx, HX, HY, 136, 150); ctx.clip();
    ctx.fillStyle = lin(ctx, 0, 490, 0, 540, ['rgba(120,60,50,0.35)', 'rgba(120,60,50,0)']); ctx.fillRect(200, 480, 320, 70);
    ctx.restore();

    /* beard */
    const beardPath = new (globalThis.Path2D)();
    beardPath.moveTo(226, 610);
    beardPath.bezierCurveTo(186, 700, 150, 800, 166, 900);
    const tips = [[204, 1000], [262, 1052], [326, 1082], [394, 1082], [458, 1052], [516, 1000]];
    let px = 166, py = 900;
    for (const [x, y] of tips) { beardPath.quadraticCurveTo((px + x) / 2 - 4, Math.max(py, y) + 36, x, y); px = x; py = y; }
    beardPath.quadraticCurveTo(566, 970, 554, 900);
    beardPath.bezierCurveTo(570, 800, 534, 700, 494, 610);
    beardPath.bezierCurveTo(470, 690, 420, 712, HX, 714);
    beardPath.bezierCurveTo(300, 712, 250, 690, 226, 610);
    beardPath.closePath();
    ctx.save();
    ctx.fillStyle = 'rgba(10,15,40,0.25)'; ctx.translate(8, 14); ctx.fill(beardPath); ctx.translate(-8, -14);
    ctx.fillStyle = lin(ctx, 0, 610, 0, 1090, [p.beard, p.beard, '#E3E8F1', p.beardShade]); ctx.fill(beardPath);
    ctx.clip(beardPath);
    /* soft locks: long S curves, light and shadow, flowing outwards */
    const lr = rng(21);
    const locks = [-160, -122, -95, -58, -30, 4, 36, 70, 98, 132, 166];
    for (const dx0 of locks) {
      const dx = dx0 + (lr() - 0.5) * 14;
      const x0 = HX + dx * 0.7, y0 = 724 + Math.abs(dx) * 0.15 + lr() * 40;
      const x1 = HX + dx * 1.15 + (lr() - 0.5) * 20, y1 = 1060 - Math.abs(dx) * 0.55 - lr() * 70;
      const sway = (lr() - 0.5) * 70;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.bezierCurveTo(x0 + sway, y0 + 110, x1 - sway, y1 - 150, x1, y1);
      ctx.lineWidth = 10 + lr() * 10; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(150,165,195,0.22)'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x0 + 9, y0 + 6); ctx.bezierCurveTo(x0 + sway + 9, y0 + 110, x1 - sway + 9, y1 - 150, x1 + 9, y1 - 10);
      ctx.lineWidth = 3 + lr() * 4; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    }

    /* the scallops at the bottom: each tip a darker curl */
    for (const [x, y] of tips) { ctx.fillStyle = rad(ctx, x, y + 6, 0, 60, ['rgba(140,155,190,0.45)', 'rgba(140,155,190,0)']); ctx.fillRect(x - 60, y - 60, 120, 120); }
    ctx.fillStyle = rad(ctx, 300, 790, 0, 240, ['rgba(255,255,255,0.75)', 'rgba(255,255,255,0)']); ctx.fillRect(150, 600, 420, 500);
    ctx.fillStyle = rad(ctx, 110, 960, 0, 230, ['rgba(255,170,90,0.4)', 'rgba(255,170,90,0)']); ctx.fillRect(150, 600, 420, 500);
    /* shadow under the moustache and mouth */
    ctx.fillStyle = rad(ctx, HX, 730, 0, 150, ['rgba(110,125,160,0.4)', 'rgba(110,125,160,0)']); ctx.fillRect(HX - 150, 580, 300, 300);
    ctx.restore();

    drawMouth(ctx, HX, 734, 1, pose, p);

    /* cheeks */
    ell(ctx, HX - 92, 650, 44, 32); ctx.fillStyle = p.cheek; ctx.fill();
    ell(ctx, HX + 92, 650, 44, 32); ctx.fill();
    /* moustache: two soft lobes curling up at the ends */
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(HX, 682);
      ctx.bezierCurveTo(HX + side * 34, 650, HX + side * 96, 652, HX + side * 134, 690);
      ctx.bezierCurveTo(HX + side * 156, 712, HX + side * 170, 692, HX + side * 160, 670);
      ctx.bezierCurveTo(HX + side * 186, 690, HX + side * 170, 742, HX + side * 120, 740);
      ctx.bezierCurveTo(HX + side * 76, 738, HX + side * 32, 724, HX, 716);
      ctx.closePath();
      ctx.save(); ctx.translate(0, 6); ctx.fillStyle = 'rgba(90,100,140,0.25)'; ctx.fill(); ctx.restore();
      ctx.fillStyle = lin(ctx, 0, 650, 0, 742, ['#FFFFFF', p.beard, p.beardShade]); ctx.fill();
      ctx.beginPath(); ctx.moveTo(HX + side * 20, 690); ctx.bezierCurveTo(HX + side * 60, 680, HX + side * 110, 690, HX + side * 150, 700);
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(140,155,190,0.45)'; ctx.stroke();
    }
    /* nose */
    ctx.fillStyle = 'rgba(110,50,40,0.2)'; ell(ctx, HX + 4, 670, 34, 14); ctx.fill();
    ell(ctx, HX, 648, 36, 32); ctx.fillStyle = rad(ctx, HX - 10, 636, 2, 42, ['#F7AE97', p.nose, '#C1624F']); ctx.fill();
    ell(ctx, HX - 11, 634, 11, 8, -0.3); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();

    /* eyes and brows */
    const pe = Object.assign({}, p, { lidSkin: '#EDB592' });
    drawEye(ctx, HX - 62, 580, 1, pose, pe, -1, 'soft');
    drawEye(ctx, HX + 62, 580, 1, pose, pe, 1, 'soft');
    /* hat: a wide rounded crown in blue velvet, an embroidered gold band, a thick fur rim */
    ctx.save(); ctx.translate(0, -26);
    const crown = new (globalThis.Path2D)();
    crown.moveTo(184, 500); crown.bezierCurveTo(168, 318, 262, 262, HX, 260); crown.bezierCurveTo(458, 262, 552, 318, 536, 500); crown.closePath();
    ctx.fillStyle = lin(ctx, 184, 0, 536, 0, [p.coatDark, p.coatLight, p.coat, p.coatDark]); ctx.fill(crown);
    ctx.save(); ctx.clip(crown);
    ctx.fillStyle = rad(ctx, 290, 320, 0, 170, ['rgba(170,200,255,0.55)', 'rgba(170,200,255,0)']); ctx.fillRect(170, 250, 380, 260);
    ctx.fillStyle = rad(ctx, 520, 470, 0, 160, ['rgba(5,10,40,0.45)', 'rgba(5,10,40,0)']); ctx.fillRect(170, 250, 380, 260);
    /* gold band with red and white flowers */
    ctx.fillStyle = lin(ctx, 0, 408, 0, 462, ['#F2CB6A', p.gold, p.goldDark]); ctx.fillRect(170, 408, 380, 54);
    for (let k = -4; k <= 4; k++) {
      const fx = HX + k * 44, fy = 435;
      ctx.save(); ctx.translate(fx, fy);
      for (let j = 0; j < 6; j++) { ctx.rotate(Math.PI / 3); ell(ctx, 0, -9, 5, 9); ctx.fillStyle = k % 2 ? p.red : '#FFF4DC'; ctx.fill(); }
      ell(ctx, 0, 0, 4.5, 4.5); ctx.fillStyle = k % 2 ? '#FFF4DC' : p.red; ctx.fill(); ctx.restore();
    }
    /* tiny gold stars sewn on the crown */
    const sr = rng(8);
    ctx.fillStyle = 'rgba(255,225,140,0.9)';
    for (let i = 0; i < 22; i++) { const x = 200 + sr() * 320, y = 290 + sr() * 110; ctx.beginPath(); for (let j = 0; j < 8; j++) { const a = (j * Math.PI) / 4, rr = j % 2 ? 2 : 6; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.fill(); }
    ctx.restore();
    ell(ctx, HX, 262, 22, 22); ctx.fillStyle = rad(ctx, HX - 6, 256, 2, 24, ['#FFE6A0', p.gold, p.goldDark]); ctx.fill();
    ctx.fillStyle = p.furShade; fluff(ctx, HX, 502, 188, 46, 26, 12); ctx.fill();
    ctx.fillStyle = p.fur; fluff(ctx, HX, 494, 180, 40, 26, 12, 0.12); ctx.fill();
    ctx.fillStyle = rad(ctx, 300, 480, 0, 120, ['rgba(255,255,255,0.9)', 'rgba(255,255,255,0)']); ctx.fillRect(180, 440, 360, 120);
    ctx.restore();
    /* bushy brows sit over the fur, so they get a soft shadow to stand out */
    const by = 548 - (pose.brow || 0) * 12;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(HX + side * 22, by + 2);
      ctx.bezierCurveTo(HX + side * 46, by - 26, HX + side * 104, by - 26, HX + side * 140, by + 14);
      ctx.bezierCurveTo(HX + side * 156, by + 30, HX + side * 146, by + 44, HX + side * 128, by + 34);
      ctx.bezierCurveTo(HX + side * 100, by + 6, HX + side * 56, by - 2, HX + side * 22, by + 2);
      ctx.closePath();
      ctx.translate(0, 6); ctx.fillStyle = 'rgba(90,60,70,0.3)'; ctx.fill(); ctx.translate(0, -6);
      ctx.fillStyle = lin(ctx, 0, by - 24, 0, by + 30, ['#FFFFFF', p.beardShade]); ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  /* ============ 2. Shirin: round, playful, for little children ============ */
  const SHI = {
    skin: '#FFD2B3', skinDark: '#F2A987', cheek: 'rgba(255,110,120,0.5)', nose: '#FF8C82',
    beard: '#FFFFFF', beardShade: '#D6E0F0', coat: '#E0313F', coatDark: '#A81C2E', coatLight: '#FF5A5F',
    fur: '#FFFFFF', furShade: '#D9E2F1', gold: '#FFC94A', iris: '#2A1A40', irisLight: '#6B4FA0', white: '#FFFFFF', lid: '#5A2E3A',
    mouth: '#6E1A2C', tongue: '#FF7A88', teeth: '#FFFFFF', lip: '#B0324A',
  };
  function bgNight(ctx, t) {
    ctx.fillStyle = lin(ctx, 0, 0, 0, H, ['#0B1E4A', '#173A7A', '#2E5FA8']); ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = rad(ctx, 560, 210, 0, 260, ['rgba(255,246,214,0.5)', 'rgba(255,246,214,0)']); ctx.fillRect(300, 0, 420, 480);
    ell(ctx, 560, 210, 74, 74); ctx.fillStyle = '#FFF4D6'; ctx.fill();
    ell(ctx, 538, 196, 14, 12); ctx.fillStyle = 'rgba(230,214,170,0.7)'; ctx.fill(); ell(ctx, 584, 236, 9, 8); ctx.fill();
    const r = rng(17);
    for (let i = 0; i < 70; i++) {
      const x = r() * W, y = r() * 700, a = 0.5 + 0.5 * Math.sin((t || 0) * 3 + i * 1.7), sz = 1.5 + r() * 3.5;
      ctx.fillStyle = `rgba(255,255,255,${0.35 + a * 0.6})`;
      ctx.beginPath(); for (let j = 0; j < 8; j++) { const ang = (j * Math.PI) / 4, rr = j % 2 ? sz * 0.4 : sz * 1.6; ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); } ctx.fill();
    }
    /* snowy hills and little houses with warm windows */
    ctx.fillStyle = '#C9DDF5'; ctx.beginPath(); ctx.moveTo(0, 860); ctx.bezierCurveTo(200, 790, 420, 880, 720, 800); ctx.lineTo(720, H); ctx.lineTo(0, H); ctx.fill();
    const house = (x, y, s) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
      ctx.fillStyle = '#3A4F8F'; ctx.fillRect(-40, -50, 80, 60);
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.moveTo(-52, -48); ctx.lineTo(0, -92); ctx.lineTo(52, -48); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#FFC94A'; ctx.fillRect(-22, -34, 18, 18); ctx.fillRect(6, -34, 18, 18);
      ctx.fillStyle = rad(ctx, 0, -25, 0, 70, ['rgba(255,200,90,0.35)', 'rgba(255,200,90,0)']); ctx.fillRect(-70, -95, 140, 140);
      ctx.restore();
    };
    house(80, 830, 0.9); house(660, 800, 0.8);
    ctx.fillStyle = '#E8F1FC'; ctx.beginPath(); ctx.moveTo(0, 920); ctx.bezierCurveTo(240, 860, 480, 960, 720, 890); ctx.lineTo(720, H); ctx.lineTo(0, H); ctx.fill();
    const r2 = rng(4);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 50; i++) { const x = (r2() * W + Math.sin((t || 0) + i) * 10) % W, y = ((r2() * H + (t || 0) * (40 + r2() * 40)) % H); ell(ctx, x, y, 2 + r2() * 3, 2 + r2() * 3); ctx.fill(); }
  }
  function puffs(ctx, list, fill, shade) {
    for (const [x, y, r0] of list) { ell(ctx, x + 3, y + 6, r0, r0); ctx.fillStyle = shade; ctx.fill(); }
    for (const [x, y, r0] of list) { ell(ctx, x, y, r0, r0); ctx.fillStyle = fill; ctx.fill(); }
  }
  function shirin(ctx, pose) {
    const p = SHI;
    const br = Math.sin((pose.breath || 0) * Math.PI * 2) * 5;
    const bob = Math.sin((pose.breath || 0) * Math.PI * 4) * 3;
    const HX = 360, HY = 560;
    /* body: a round red coat with a white trim and a gold belt */
    ctx.save(); ctx.translate(0, br * 0.4);
    ctx.beginPath(); ctx.moveTo(110, H); ctx.bezierCurveTo(100, 1000, 200, 860, HX, 860); ctx.bezierCurveTo(520, 860, 620, 1000, 610, H); ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, 860, 0, H, [p.coatLight, p.coat, p.coatDark]); ctx.fill();
    ctx.fillStyle = p.furShade; ctx.beginPath(); ctx.roundRect(326, 860, 68, 420, 30); ctx.fill();
    ctx.fillStyle = p.fur; ctx.beginPath(); ctx.roundRect(330, 860, 60, 420, 28); ctx.fill();
    ctx.fillStyle = p.gold; ctx.fillRect(120, 1120, 480, 40); ctx.fillStyle = '#E0A82E'; ctx.beginPath(); ctx.roundRect(326, 1110, 68, 60, 10); ctx.fill();
    ctx.fillStyle = p.gold; ctx.beginPath(); ctx.roundRect(340, 1122, 40, 36, 6); ctx.fill();
    ctx.restore();
    /* waving mitten */
    if (pose.wave !== undefined && pose.wave !== null) {
      ctx.save(); ctx.translate(560, 990 + br); ctx.rotate(0.5 + Math.sin(pose.wave) * 0.3);
      ctx.fillStyle = lin(ctx, -40, 0, 40, 0, [p.coatLight, p.coatDark]); ctx.beginPath(); ctx.roundRect(-40, -190, 80, 220, 40); ctx.fill();
      puffs(ctx, [[-30, -188, 20], [-8, -196, 22], [16, -196, 22], [36, -186, 19]], p.fur, p.furShade);
      ctx.fillStyle = p.gold; ell(ctx, 0, -246, 44, 50); ctx.fill(); ell(ctx, -40, -238, 15, 26, -0.6); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ell(ctx, -10, -266, 14, 9, -0.4); ctx.fill();
      ctx.restore();
    }
    ctx.save(); ctx.translate(0, bob + br * 0.6);
    /* head: a big round face */
    ell(ctx, HX, HY, 182, 172); ctx.fillStyle = rad(ctx, HX - 40, HY - 50, 20, 200, [p.skin, p.skin, p.skinDark]); ctx.fill();
    /* ears */
    for (const side of [-1, 1]) { ell(ctx, HX + side * 180, HY + 10, 30, 40); ctx.fillStyle = p.skinDark; ctx.fill(); ell(ctx, HX + side * 178, HY + 10, 18, 26); ctx.fillStyle = p.skin; ctx.fill(); }
    /* beard: a cloud of puffs */
    const B = [[HX - 165, 640, 52], [HX - 150, 720, 62], [HX - 110, 800, 70], [HX - 45, 850, 74], [HX + 45, 850, 74], [HX + 110, 800, 70], [HX + 150, 720, 62], [HX + 165, 640, 52], [HX, 880, 66], [HX - 70, 760, 70], [HX + 70, 760, 70], [HX, 790, 72]];
    puffs(ctx, B, p.beard, p.beardShade);
    drawMouth(ctx, HX, 712, 1.05, pose, p);
    /* cheeks */
    ell(ctx, HX - 112, 640, 40, 28); ctx.fillStyle = p.cheek; ctx.fill(); ell(ctx, HX + 112, 640, 40, 28); ctx.fill();
    /* moustache: two round puffs */
    puffs(ctx, [[HX - 52, 668, 40], [HX - 100, 660, 30], [HX + 52, 668, 40], [HX + 100, 660, 30]], p.beard, p.beardShade);
    /* nose */
    ell(ctx, HX, 632, 30, 26); ctx.fillStyle = rad(ctx, HX - 8, 622, 2, 34, ['#FFB3A8', p.nose, '#E2645E']); ctx.fill();
    ell(ctx, HX - 9, 621, 9, 6); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
    /* big shiny eyes */
    drawEye(ctx, HX - 74, 560, 1, pose, p, -1, 'big');
    drawEye(ctx, HX + 74, 560, 1, pose, p, 1, 'big');
    const by = 496 - (pose.brow || 0) * 14;
    puffs(ctx, [[HX - 104, by, 18], [HX - 76, by - 8, 20], [HX - 48, by - 2, 16], [HX + 104, by, 18], [HX + 76, by - 8, 20], [HX + 48, by - 2, 16]], p.beard, p.beardShade);
    /* hat: a soft round cap with a pompom that bounces */
    ctx.beginPath(); ctx.moveTo(176, 470); ctx.bezierCurveTo(170, 300, 280, 240, HX + 40, 250); ctx.bezierCurveTo(520, 262, 560, 360, 548, 470); ctx.closePath();
    ctx.fillStyle = lin(ctx, 176, 0, 548, 0, [p.coatLight, p.coat, p.coatDark]); ctx.fill();
    ctx.save(); ctx.clip();
    const qal = (x, y, a, sc) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(sc, sc);
      ctx.beginPath(); ctx.moveTo(0, -34); ctx.bezierCurveTo(22, -30, 26, 0, 10, 22); ctx.bezierCurveTo(4, 30, -2, 36, -8, 38); ctx.bezierCurveTo(-2, 24, -14, 8, -14, -8); ctx.bezierCurveTo(-14, -24, -8, -34, 0, -34); ctx.closePath();
      ctx.fillStyle = '#FFF3E6'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-4, -24); ctx.bezierCurveTo(6, -20, 8, 0, 0, 14); ctx.lineWidth = 4; ctx.strokeStyle = p.coat; ctx.stroke();
      ctx.restore();
    };
    qal(250, 410, -0.5, 0.9); qal(318, 360, -0.2, 1); qal(400, 360, 0.2, 1); qal(470, 410, 0.5, 0.9); qal(HX, 300, 0, 0.7);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ell(ctx, 260, 320, 50, 24, -0.5); ctx.fill();
    puffs(ctx, [[200, 470, 30], [250, 476, 32], [305, 480, 33], [360, 482, 34], [415, 480, 33], [470, 476, 32], [524, 470, 30]], p.fur, p.furShade);
    const pom = Math.sin((pose.breath || 0) * Math.PI * 4) * 6;
    puffs(ctx, [[HX + 52, 244 + pom, 34]], p.fur, p.furShade);
    ctx.restore();
  }

  /* ============ 3. Naqsh: paper-cut, ornament, the colours of Samarkand ============ */
  const NAQ = {
    paper: '#F6ECDB', paperDark: '#E7D6B8', indigo: '#22306B', indigoDark: '#151E48', turq: '#1E9A9A', turqDark: '#127272',
    red: '#C9253A', saffron: '#E9A23B', skin: '#F0B48C', skinDark: '#D99170', cheek: 'rgba(201,37,58,0.35)',
    beard: '#FFFDF7', beardShade: '#E9DFCC', iris: '#22306B', white: '#FFFFFF', lid: '#22306B',
    mouth: '#4A1420', tongue: '#C9253A', teeth: '#FFFDF7', lip: '#8E1E2E',
  };
  function paperShadow(ctx, draw, dx = 0, dy = 10, a = 0.22) { ctx.save(); ctx.translate(dx, dy); ctx.globalAlpha = a; draw('#2B1E1A'); ctx.restore(); }
  function bgNaqsh(ctx, t) {
    const p = NAQ;
    ctx.fillStyle = p.paper; ctx.fillRect(0, 0, W, H);
    /* ikat diamonds along the sides */
    for (let row = 0; row < 14; row++) for (const x0 of [0, 640]) {
      const y = row * 96 + 20;
      ctx.save(); ctx.translate(x0 + 40, y);
      ctx.fillStyle = row % 2 ? p.turq : p.red; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(34, 44); ctx.lineTo(0, 88); ctx.lineTo(-34, 44); ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.saffron; ctx.beginPath(); ctx.moveTo(0, 22); ctx.lineTo(16, 44); ctx.lineTo(0, 66); ctx.lineTo(-16, 44); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    /* a large medallion behind the head, slowly turning */
    ctx.save(); ctx.translate(360, 540); ctx.rotate((t || 0) * 0.05);
    const ring = (r0, n, col, petal) => { for (let k = 0; k < n; k++) { ctx.save(); ctx.rotate((k * Math.PI * 2) / n); ell(ctx, 0, -r0, petal * 0.55, petal); ctx.fillStyle = col; ctx.fill(); ctx.restore(); } };
    ell(ctx, 0, 0, 300, 300); ctx.fillStyle = p.saffron; ctx.fill();
    ring(300, 24, p.saffron, 30);
    ell(ctx, 0, 0, 270, 270); ctx.fillStyle = p.red; ctx.fill();
    ring(232, 16, p.paper, 26);
    ell(ctx, 0, 0, 200, 200); ctx.fillStyle = p.indigo; ctx.fill();
    ring(170, 12, p.turq, 22);
    ctx.restore();
    /* paper snowflakes */
    const r = rng(9);
    for (let i = 0; i < 16; i++) {
      const x = 90 + r() * 540, y = ((r() * H + (t || 0) * 30) % H), sz = 8 + r() * 10;
      ctx.save(); ctx.translate(x, y); ctx.rotate((t || 0) * 0.5 + i);
      ctx.strokeStyle = 'rgba(34,48,107,0.35)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let k = 0; k < 6; k++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -sz); ctx.moveTo(0, -sz * 0.6); ctx.lineTo(sz * 0.3, -sz * 0.85); ctx.stroke(); }
      ctx.restore();
    }
  }
  function naqsh(ctx, pose) {
    const p = NAQ;
    const br = Math.sin((pose.breath || 0) * Math.PI * 2) * 4;
    const HX = 360, HY = 600;
    /* coat: an indigo chapan with a suzani medallion and saffron trim */
    const coat = (col) => { ctx.beginPath(); ctx.moveTo(60, H); ctx.lineTo(130, 900); ctx.quadraticCurveTo(HX, 840, 590, 900); ctx.lineTo(660, H); ctx.closePath(); ctx.fillStyle = col || p.indigo; ctx.fill(); };
    ctx.save(); ctx.translate(0, br * 0.5);
    paperShadow(ctx, coat); coat();
    ctx.save(); coat(); ctx.clip();
    ctx.fillStyle = p.saffron; ctx.beginPath(); ctx.moveTo(HX - 40, 860); ctx.lineTo(HX + 40, 860); ctx.lineTo(HX + 70, H); ctx.lineTo(HX - 70, H); ctx.closePath(); ctx.fill();
    for (const [x, y] of [[190, 1120], [530, 1120]]) {
      ctx.save(); ctx.translate(x, y);
      ell(ctx, 0, 0, 70, 70); ctx.fillStyle = p.red; ctx.fill();
      for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ell(ctx, 0, -48, 12, 20); ctx.fillStyle = p.paper; ctx.fill(); }
      ell(ctx, 0, 0, 26, 26); ctx.fillStyle = p.saffron; ctx.fill(); ell(ctx, 0, 0, 10, 10); ctx.fillStyle = p.indigo; ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    ctx.restore();
    /* arm */
    if (pose.wave !== undefined && pose.wave !== null) {
      ctx.save(); ctx.translate(540, 990 + br); ctx.rotate(0.32 + Math.sin(pose.wave) * 0.2);
      const arm = (col) => { ctx.beginPath(); ctx.moveTo(-44, 30); ctx.lineTo(-36, -210); ctx.lineTo(36, -210); ctx.lineTo(44, 30); ctx.closePath(); ctx.fillStyle = col || p.indigo; ctx.fill(); };
      paperShadow(ctx, arm, 6, 8); arm();
      ctx.fillStyle = p.saffron; ctx.fillRect(-40, -226, 80, 26);
      const hand = (col) => { ctx.beginPath(); ctx.arc(0, -262, 40, 0, Math.PI * 2); ctx.fillStyle = col || p.red; ctx.fill(); ctx.beginPath(); ctx.ellipse(-38, -258, 14, 24, -0.6, 0, Math.PI * 2); ctx.fill(); };
      paperShadow(ctx, hand, 5, 7); hand();
      ctx.restore();
    }
    ctx.save(); ctx.translate(0, br);
    /* face */
    const face = (col) => { ell(ctx, HX, HY, 128, 136); ctx.fillStyle = col || p.skin; ctx.fill(); };
    paperShadow(ctx, face); face();
    /* beard: three layers of cut paper, each with a scalloped edge, ending in a point */
    const layer = (y0, w, depth, col, n) => (c) => {
      ctx.beginPath(); ctx.moveTo(HX - w, y0);
      ctx.lineTo(HX - w * 0.9, y0 + depth * 0.55);
      const pts = n;
      for (let i = 0; i <= pts; i++) {
        const t = i / pts, x = HX - w * 0.9 + w * 1.8 * t, y = y0 + depth * (0.55 + 0.45 * Math.sin(Math.PI * t));
        if (i === 0) ctx.lineTo(x, y); else { const tm = (i - 0.5) / pts, xm = HX - w * 0.9 + w * 1.8 * tm, ym = y0 + depth * (0.55 + 0.45 * Math.sin(Math.PI * tm)) + 30; ctx.quadraticCurveTo(xm, ym, x, y); }
      }
      ctx.lineTo(HX + w, y0); ctx.closePath(); ctx.fillStyle = c || col; ctx.fill();
    };
    const L1 = layer(650, 158, 420, p.beardShade, 7), L2 = layer(650, 144, 330, p.beard, 6), L3 = layer(650, 122, 230, '#FFFFFF', 5);
    for (const L of [L1, L2, L3]) { paperShadow(ctx, L, 0, 9, 0.18); L(); }
    drawMouth(ctx, HX, 716, 0.95, pose, p);
    ell(ctx, HX - 84, 652, 30, 20); ctx.fillStyle = p.cheek; ctx.fill(); ell(ctx, HX + 84, 652, 30, 20); ctx.fill();
    /* moustache: one symmetrical cut shape, like a leaf on a tile */
    const tache = (c) => {
      ctx.beginPath(); ctx.moveTo(HX, 676);
      for (const side of [1, -1]) { ctx.bezierCurveTo(HX + side * 50, 640, HX + side * 140, 660, HX + side * 150, 700); ctx.bezierCurveTo(HX + side * 130, 690, HX + side * 110, 712, HX + side * 80, 712); ctx.bezierCurveTo(HX + side * 50, 712, HX + side * 20, 702, HX, 700); }
      ctx.closePath(); ctx.fillStyle = c || p.beard; ctx.fill();
    };
    paperShadow(ctx, tache, 0, 7); tache();
    /* nose and eyes: simple shapes */
    const nose = (c) => { ell(ctx, HX, 644, 26, 24); ctx.fillStyle = c || p.red; ctx.fill(); };
    paperShadow(ctx, nose, 0, 5); nose();
    drawEye(ctx, HX - 56, 590, 1.1, pose, p, -1, 'dot');
    drawEye(ctx, HX + 56, 590, 1.1, pose, p, 1, 'dot');
    const by = 548 - (pose.brow || 0) * 12;
    for (const side of [-1, 1]) {
      const brow = (c) => { ctx.beginPath(); ctx.moveTo(HX + side * 24, by + 6); ctx.quadraticCurveTo(HX + side * 70, by - 26, HX + side * 116, by + 10); ctx.quadraticCurveTo(HX + side * 70, by - 6, HX + side * 24, by + 6); ctx.closePath(); ctx.fillStyle = c || p.beard; ctx.fill(); };
      paperShadow(ctx, brow, 0, 5, 0.3); brow();
    }
    /* hat: a ribbed turquoise dome, like Gur-i Amir, with a saffron band */
    const dome = (c) => { ctx.beginPath(); ctx.moveTo(214, 520); ctx.bezierCurveTo(196, 420, 250, 330, HX, 270); ctx.bezierCurveTo(470, 330, 524, 420, 506, 520); ctx.closePath(); ctx.fillStyle = c || p.turq; ctx.fill(); };
    paperShadow(ctx, dome); dome();
    ctx.save(); dome(); ctx.clip();
    for (let k = -4; k <= 4; k++) { ctx.beginPath(); ctx.moveTo(HX + k * 38, 530); ctx.quadraticCurveTo(HX + k * 30, 380, HX, 270); ctx.lineWidth = 9; ctx.strokeStyle = k % 2 ? p.turqDark : '#5CC2C0'; ctx.stroke(); }
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(HX, 236); ctx.lineTo(HX + 12, 274); ctx.lineTo(HX - 12, 274); ctx.closePath(); ctx.fillStyle = p.saffron; ctx.fill();
    ell(ctx, HX, 232, 10, 10); ctx.fill();
    const band = (c) => { ctx.beginPath(); ctx.roundRect(196, 496, 328, 62, 31); ctx.fillStyle = c || p.beard; ctx.fill(); };
    paperShadow(ctx, band, 0, 8); band();
    ctx.fillStyle = p.saffron;
    for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(HX + k * 42, 512); ctx.lineTo(HX + k * 42 + 12, 527); ctx.lineTo(HX + k * 42, 542); ctx.lineTo(HX + k * 42 - 12, 527); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }

  function draw(ctx, style, pose = {}) {
    if (style === 'nuroniy') { bgRoom(ctx, pose.t || 0); nuroniy(ctx, pose); }
    else if (style === 'shirin') { bgNight(ctx, pose.t || 0); shirin(ctx, pose); }
    else if (style === 'naqsh') { bgNaqsh(ctx, pose.t || 0); naqsh(ctx, pose); }
  }

  return { W, H, SHAPES, draw };
});
