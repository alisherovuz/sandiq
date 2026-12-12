/* The 1080 x 1920 picture people post to their story: daylight, their own chest, one line of text. */
(function () {
  const S = (window.Sandiq = window.Sandiq || {});

  let fontsOnce = null;
  S.loadFonts = function () {
    if (fontsOnce) return fontsOnce;
    if (!document.fonts || !document.fonts.load) return (fontsOnce = Promise.resolve());
    fontsOnce = Promise.all([
      document.fonts.load('400 60px Prata', 'Aa Яя'), document.fonts.load('600 40px Onest', 'Aa Яя'), document.fonts.load('500 40px Onest', 'Aa Яя'),
      document.fonts.load('600 60px Caveat', "Aa Яя o'g'"), document.fonts.load('500 60px Caveat', 'Aa Яя'), document.fonts.load('700 60px Caveat', 'Aa Яя'),
    ]).catch(() => {});
    return fontsOnce;
  };

  function loadSvg(svg) {
    return new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('svg'));
      i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
  function wrap(x, text, maxW) {
    const out = []; let line = '';
    String(text).split(/\s+/).forEach((w) => { const t = line ? line + ' ' + w : w; if (line && x.measureText(t).width > maxW) { out.push(line); line = w; } else line = t; });
    if (line) out.push(line);
    return out;
  }

  /* o: { name, skin, count, open } -> JPEG data URL */
  S.storyCard = async function (o) {
    await S.loadFonts();
    const W = 1080, H = 1920;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    const sky = x.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#B9D0E8'); sky.addColorStop(0.55, '#E5ECF4'); sky.addColorStop(1, '#F7F5F1');
    x.fillStyle = sky; x.fillRect(0, 0, W, H);
    const sun = x.createRadialGradient(860, 220, 0, 860, 220, 700); sun.addColorStop(0, 'rgba(255,240,210,0.95)'); sun.addColorStop(1, 'rgba(255,240,210,0)');
    x.fillStyle = sun; x.fillRect(0, 0, W, H);
    let s = 9;
    const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    x.fillStyle = '#FFFFFF';
    for (let i = 0; i < 140; i++) { x.globalAlpha = 0.35 + r() * 0.6; x.beginPath(); x.arc(r() * W, r() * H * 0.8, 2 + r() * 5, 0, 6.283); x.fill(); }
    x.globalAlpha = 1;
    x.beginPath(); x.moveTo(0, 1560); x.bezierCurveTo(300, 1500, 700, 1600, 1080, 1530); x.lineTo(1080, H); x.lineTo(0, H); x.fill();
    x.fillStyle = 'rgba(160,185,215,0.45)';
    x.beginPath(); x.moveTo(0, 1640); x.bezierCurveTo(360, 1590, 760, 1680, 1080, 1620); x.lineTo(1080, H); x.lineTo(0, H); x.fill();

    try {
      const svg = window.SandiqChest.svg(o.skin, { count: o.count, open: o.open, static: true, width: 840, id: 'st' });
      const img = await loadSvg(svg);
      x.drawImage(img, 120, 700, 840, 966);
    } catch (e) { /* the card still reads without the chest */ }

    if (o.count > 0) {
      const cx = 880, cy = 1240;
      x.fillStyle = '#C9253A'; x.beginPath();
      for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.283, rad = i % 2 ? 84 : 92; x.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); }
      x.closePath(); x.fill();
      x.fillStyle = '#FFF6E5'; x.textAlign = 'center'; x.font = '700 66px Onest'; x.fillText(String(o.count), cx, cy + 22);
    }

    x.textAlign = 'center';
    x.fillStyle = '#1E1C24'; x.font = '400 64px Prata'; x.fillText('Sandiq', W / 2, 250);
    const head = o.open ? S.t('card.got', o.count) : S.t('card.top');
    let size = 104, lines = [];
    for (; size >= 70; size -= 4) { x.font = `700 ${size}px Caveat`; lines = wrap(x, head, 900); if (lines.length <= 2) break; }
    x.fillStyle = '#22304F';
    let y = 420;
    lines.forEach((l) => { x.fillText(l, W / 2, y); y += size * 1.05; });
    x.fillStyle = '#4A4D59'; x.font = '500 46px Onest'; x.fillText(o.open ? S.t('card.gotSub') : S.t('card.sub'), W / 2, y + 30);

    x.fillStyle = '#1E1C24'; x.font = '600 48px Onest';
    x.fillText(S.t('home.title', o.name), W / 2, 1760);
    const handle = '@' + S.config.botUsername;
    x.font = '600 40px Onest';
    const hw = x.measureText(handle).width + 72;
    rr(x, W / 2 - hw / 2, 1795, hw, 76, 38); x.fillStyle = '#1E1C24'; x.fill();
    x.fillStyle = '#FFFFFF'; x.fillText(handle, W / 2, 1847);
    return c.toDataURL('image/jpeg', 0.9);
  };
})();
