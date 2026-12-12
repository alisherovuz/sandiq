/* Sandiq mini app: one chest, one button. Everything else happens in the bot. */
(function () {
  const S = window.Sandiq;
  const t = S.t, esc = S.esc, api = S.api, Chest = window.SandiqChest, Anim = window.SandiqAnim;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const app = $('#app'), view = $('#view'), layer = $('#layer'), sheet = $('#sheet'), sheetBox = $('#sheet-box'), toastEl = $('#toast');
  const A = { view: 'loading', me: null, chest: null, wasOpen: false, demoOpen: false, onb: { name: '', region: '' }, friend: null, storyUrl: '' };
  let uid = 0;

  const I = {
    share: '<svg viewBox="0 0 24 24"><path d="M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    lock: '<svg viewBox="0 0 12 12"><rect x="2.5" y="5.5" width="7" height="5" rx="1"/><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7 2.4C19 15.6 12 20 12 20z"/></svg>',
  };
  const sealColor = (id) => (S.SEALS.find((s) => s.id === id) || S.SEALS[0]).color;

  /* ---------- small tools ---------- */
  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 2600);
  }
  function haptic(kind) {
    try {
      const h = S.tg && S.tg.HapticFeedback;
      if (!h) return;
      if (kind === 'ok') h.notificationOccurred('success'); else h.impactOccurred(kind || 'light');
    } catch (e) { /* not available */ }
  }
  const ERR = { network: 'common.offline', bad_auth: 'common.reopen', rate: 'common.slow', limit: 'friend.limit', link: 'friend.link', blocked: 'friend.blocked', short: 'friend.short', no_name: 'friend.needName', closed: 'friend.closed', not_found: 'friend.gone' };
  const errText = (e) => t((e && ERR[e.code]) || 'common.error');
  function showErr(id, msg) { const el = $('#' + id); if (el) { el.textContent = msg; el.hidden = !msg; } }
  function copyText(text) {
    const done = () => { toast(t('share.copied')); haptic('light'); };
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      if (ok) done(); else toast(text.replace(/^https?:\/\//, ''));
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback); else fallback();
  }
  function openBot(payload) {
    const url = S.botLink(payload);
    if (S.tg && S.tg.openTelegramLink) { try { S.tg.openTelegramLink(url); return; } catch (e) { /* fall through */ } }
    window.open(url, '_blank', 'noopener');
  }
  function chestHTML(skin, count, open, extraClass) {
    return `<div class="chest-wrap ${extraClass || ''}">${Chest.svg(skin || 'qizil', { count, open, id: 'c' + ++uid })}</div>`;
  }

  /* ---------- snow on the sky ---------- */
  const snow = (function () {
    const c = $('#snow'), ctx = c.getContext('2d');
    let w = 0, h = 0, raf = 0, last = 0, flakes = [];
    function size() {
      const r = c.getBoundingClientRect();
      if (!r.width) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width; h = r.height; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = Array.from({ length: 60 }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.6, v: 12 + Math.random() * 36, p: Math.random() * 6.3, a: 0.5 + Math.random() * 0.5 }));
      return true;
    }
    function draw(dt, time) {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#FFFFFF';
      for (const f of flakes) {
        f.y += f.v * dt; if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        ctx.globalAlpha = f.a * Math.max(0.15, 1 - f.y / h);
        ctx.beginPath(); ctx.arc(f.x + Math.sin(time * 0.0006 + f.p) * 12, f.y, f.r, 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    function loop(time) { const dt = Math.min((time - last) / 1000, 0.05); last = time; draw(dt, time); raf = requestAnimationFrame(loop); }
    return {
      start() { this.stop(); if (!size()) return; if (reduced) { draw(0, 0); return; } last = performance.now(); raf = requestAnimationFrame(loop); },
      stop() { if (raf) cancelAnimationFrame(raf); raf = 0; },
    };
  })();

  /* ---------- sheet ---------- */
  function openSheet(html) { toastEl.classList.remove('is-on'); sheetBox.innerHTML = html; sheet.hidden = false; sheetBox.scrollTop = 0; syncBack(); }
  function closeSheet() { sheet.hidden = true; sheetBox.innerHTML = ''; syncBack(); }
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });

  /* ---------- navigation ---------- */
  function go(v) {
    A.view = v;
    app.dataset.view = v;
    render();
    view.scrollTop = 0;
    syncBack();
  }
  function render() {
    ({ onboarding: renderOnboarding, home: renderHome, friend: renderFriend }[A.view] || (() => {}))();
    renderTop();
  }
  function renderTop() {
    $('#lang').textContent = S.lang.toUpperCase();
    $('#demo-btn').hidden = !api.demo || A.view === 'live';
    $('#demo-btn').textContent = t('demo.btn');
  }

  /* ---------- first screen for someone without a chest ---------- */
  function renderOnboarding() {
    view.innerHTML = `<section class="home">
      <div class="stage">${chestHTML('qizil', 0, false)}</div>
      <div class="info"><h1 class="title">${t('onb.title')}</h1><p class="sub">${t('onb.sub')}</p></div>
      <div class="form">
        <input class="in" id="onb-name" maxlength="24" autocomplete="given-name" placeholder="${esc(t('onb.name'))}" aria-label="${esc(t('onb.name'))}" value="${esc(A.onb.name)}">
        <p class="err" id="onb-err" hidden></p>
        <button type="button" class="btn" data-act="onb-go">${t('onb.go')}</button>
      </div></section>`;
  }

  /* ---------- home: my chest ---------- */
  function clock() {
    let s = Math.max(0, Math.floor((S.UNLOCK_AT - S.now()) / 1000));
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    const p = (n) => String(n).padStart(2, '0');
    return t('home.left', { d, hms: `${p(h)}:${p(m)}:${p(s)}` });
  }
  function renderHome() {
    const me = A.me, open = S.isOpen(), n = me.count;
    const names = t('skin.names');
    const sw = Chest.SKINS.map((k) => {
      const locked = !me.skins.includes(k.id);
      return `<button type="button" class="sw${k.id === me.skin ? ' is-on' : ''}" style="--a:${k.swatch[0]};--b:${k.swatch[1]}" data-act="skin" data-id="${k.id}" aria-label="${esc(names[k.id])}" aria-pressed="${k.id === me.skin}">${locked ? `<span class="lock">${I.lock}</span>` : ''}</button>`;
    }).join('');
    view.innerHTML = `<section class="home">
      <div class="stage"><div style="position:relative;width:100%">${chestHTML(me.skin, n, open, 'is-home')}${n > 0 && !open ? `<span class="seal-count" id="seal-n">${n}</span>` : ''}</div></div>
      <div class="info">
        <h1 class="title">${esc(t('home.title', me.name))}</h1>
        <p class="count">${open ? esc(t('home.opened', n)) : n > 0 ? t('home.count', n) : esc(t('home.empty'))}</p>
        ${open ? '' : `<p class="clock" id="clock">${esc(clock())}</p>`}
      </div>
      <div class="actions">
        ${open ? (n > 0 ? `<button type="button" class="btn btn-red" data-act="read">${I.mail}${t('home.read')}</button>` : '') : `<button type="button" class="btn" data-act="share">${I.share}${t('home.share')}</button>`}
      </div>
      <div class="skins"><span class="label">${t('home.skins')}</span><div class="swatches" role="group" aria-label="${esc(t('home.skins'))}">${sw}</div></div>
      <div class="foot"><button type="button" class="link" data-act="delete">${t('home.delete')}</button></div>
    </section>`;
  }
  function tick() {
    const c = $('#clock');
    if (c) c.textContent = clock();
    if (!A.wasOpen && S.isOpen()) {
      A.wasOpen = true;
      if (A.view === 'home') { render(); autoReveal(); }
      if (A.view === 'friend') render();
    }
  }

  /* ---------- sharing ---------- */
  function shareButtons(link) {
    const text = t('share.text');
    const tgUrl = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(text);
    if (S.tg) {
      let h = '';
      /* newer Telegram apps send a picture of the chest with a button; older ones get the plain link */
      const rich = S.tg.shareMessage && S.config.apiBase && !S.config.demo;
      h += `<button type="button" class="btn" data-act="${rich ? 'tg-card' : 'tg-send'}" data-url="${esc(tgUrl)}">${t('share.send')}</button>`;
      if (S.tg.shareToStory && S.config.apiBase) h += `<button type="button" class="btn btn-soft" data-act="story">${t('share.story')}</button>`;
      return h;
    }
    if (S.config.demo) return '';
    const wa = 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + link);
    return `<a class="btn" href="${esc(tgUrl)}" target="_blank" rel="noopener">${t('share.send')}</a><a class="btn btn-soft" href="${esc(wa)}" target="_blank" rel="noopener">${t('share.wa')}</a>`;
  }
  async function openShare() {
    const me = A.me, link = S.linkFor(me.slug);
    openSheet(`<div class="center"><h2 class="title" style="font-size:24px">${t('share.title')}</h2><p class="sub">${t('share.sub')}</p></div>
      <div class="story-img story-ph" id="story"></div><p class="label center">${t('share.hint')}</p>
      <div class="link-box"><code>${esc(link.replace(/^https?:\/\//, ''))}</code><button type="button" class="btn" data-act="copy" data-text="${esc(link)}">${t('share.copy')}</button></div>
      ${shareButtons(link)}`);
    try {
      A.storyUrl = await S.storyCard({ name: me.name, skin: me.skin, count: me.count, open: S.isOpen() && me.count > 0 });
      const ph = $('#story');
      if (ph) ph.outerHTML = `<img class="story-img" id="story" src="${A.storyUrl}" alt="${esc(t('card.top'))}" width="1080" height="1920">`;
    } catch (e) { /* the link still works without the picture */ }
  }

  /* ---------- a friend's chest ---------- */
  function renderFriend() {
    const c = A.chest, f = A.friend;
    if (S.isOpen()) {
      view.innerHTML = `<section class="home"><div class="stage">${chestHTML(c.skin, c.count, true)}</div><div class="info"><p class="sub">${t('friend.closed')}</p></div><div class="actions">${ownButton()}</div></section>`;
      return;
    }
    if (f.step === 'done') {
      view.innerHTML = `<section class="home"><div class="stage">${chestHTML(c.skin, c.count, false, 'is-bump')}</div>
        <div class="info"><h1 class="title">${t('friend.done')}</h1><p class="sub">${esc(t('friend.doneSub', c.name))}</p></div>
        <div class="actions">${ownButton()}</div></section>`;
      return;
    }
    if (f.step === 'intro') {
      view.innerHTML = `<section class="home"><div class="stage">${chestHTML(c.skin, c.count, false)}</div>
        <div class="info"><h1 class="title">${esc(t('friend.wait', c.name))}</h1><p class="sub">${esc(t('friend.waitSub', c.name))}</p></div>
        <div class="actions"><button type="button" class="btn" data-act="fr-start">${I.mail}${t('friend.write')}</button></div></section>`;
      return;
    }
    const prompts = t('friend.prompts');
    view.innerHTML = `<section class="write" style="--seal:${sealColor(f.seal)}">
      <button type="button" class="back" data-act="fr-back">${I.back}${esc(t('friend.to', c.name))}</button>
      <div class="prompts" role="group">${prompts.map((p, i) => `<button type="button" class="pchip${i === f.prompt ? ' is-on' : ''}" data-act="fr-prompt" data-i="${i}">${esc(p)}</button>`).join('')}</div>
      <div class="paper" id="paper">
        <textarea id="fr-body" maxlength="600" aria-label="${esc(prompts[f.prompt])}" placeholder="${esc(prompts[f.prompt])}…">${esc(f.body)}</textarea>
        <div class="sig">—<input id="fr-name" maxlength="40" autocomplete="given-name" placeholder="${esc(t('friend.signPh'))}" aria-label="${esc(t('friend.signPh'))}" value="${esc(f.name)}"></div>
        <span class="cnt" id="fr-cnt">${f.body.length}/600</span>
      </div>
      <div class="seals" role="group">${S.SEALS.map((s) => `<button type="button" class="wax${s.id === f.seal ? ' is-on' : ''}" style="--c:${s.color}" data-act="fr-seal" data-id="${s.id}" aria-label="${s.id}" aria-pressed="${s.id === f.seal}"></button>`).join('')}</div>
      <p class="err" id="fr-err" hidden></p>
      <button type="button" class="btn" id="fr-send" data-act="fr-send">${t('friend.send')}</button>
    </section>`;
  }
  function ownButton() {
    if (A.me) return `<button type="button" class="btn" data-act="home">${t('friend.home')}</button>`;
    return `<button type="button" class="btn" data-act="own">${t('friend.own')}</button><p class="label center">${t('friend.ownSub')}</p>`;
  }

  /* the letter folds into an envelope, the seal drops, it flies into the chest */
  async function sealScene(c, f) {
    layer.hidden = false;
    layer.innerHTML = `<div class="seal-scene"><div class="sheet-paper" id="sp"></div>
      <div class="env" id="env" style="--c:${sealColor(f.seal)}"><div class="flap"></div><div class="wax-s" id="wx"></div><div class="to">${esc(c.name)}</div></div>
      ${chestHTML(c.skin, Math.max(1, c.count), false)}</div>`;
    const sp = $('#sp'), env = $('#env'), wx = $('#wx'), chest = $('.seal-scene .chest-wrap');
    const chestSvg = chest.querySelector('.chest');
    if (reduced || !env.animate) { await wait(300); return; }
    env.style.opacity = '0';
    await sp.animate([{ transform: 'none' }, { transform: 'scaleY(.32) translateY(140px)', opacity: 1 }, { transform: 'scaleY(.32) translateY(140px)', opacity: 0 }], { duration: 650, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished;
    env.style.opacity = '1';
    await env.animate([{ transform: 'scale(.9)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 220, fill: 'forwards' }).finished;
    haptic('medium');
    await wx.animate([{ transform: 'scale(2.4)', opacity: 0 }, { transform: 'scale(.92)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'forwards' }).finished;
    haptic('heavy');
    await wait(250);
    chestSvg.dataset.state = 'full';
    const er = env.getBoundingClientRect(), cr = chest.getBoundingClientRect();
    const dx = cr.left + cr.width / 2 - (er.left + er.width / 2), dy = cr.top + cr.height * 0.32 - (er.top + er.height / 2);
    await env.animate([{ transform: 'none' }, { transform: `translate(${dx * 0.4}px, ${dy * 0.35 - 60}px) rotate(-8deg) scale(.8)`, offset: 0.45 }, { transform: `translate(${dx}px, ${dy}px) rotate(4deg) scale(.32)`, opacity: 1, offset: 0.9 }, { transform: `translate(${dx}px, ${dy + 20}px) scale(.2)`, opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'forwards' }).finished;
    chestSvg.dataset.state = 'ajar';
    chest.classList.add('is-bump');
    haptic('ok');
    await wait(700);
  }

  async function sendLetter() {
    const f = A.friend;
    if (f.busy) return;
    showErr('fr-err', '');
    const verdict = S.moderate(f.body);
    if (verdict !== 'ok') return showErr('fr-err', errText({ code: verdict }));
    if (!f.name.trim()) { showErr('fr-err', t('friend.needName')); const el = $('#fr-name'); if (el) el.focus(); return; }
    f.busy = true;
    $('#fr-send').disabled = true;
    try {
      const r = await api.sendLetter(A.chest.slug, { prompt: t('friend.prompts')[f.prompt], body: f.body, fromName: f.name, seal: f.seal });
      await sealScene(A.chest, f);
      A.chest.count = r.count;
      if (A.me && A.chest.mine) A.me.count = r.count;
      f.step = 'done'; f.body = ''; f.busy = false;
      layer.hidden = true; layer.innerHTML = '';
      render();
      if (S.tg && S.tg.requestWriteAccess) { try { S.tg.requestWriteAccess(); } catch (e) { /* older clients */ } }
    } catch (e) {
      f.busy = false;
      layer.hidden = true; layer.innerHTML = '';
      const b = $('#fr-send'); if (b) b.disabled = false;
      showErr('fr-err', errText(e));
    }
  }

  /* ---------- 1 January: letters as stories ---------- */
  let stories = null;
  function closeLayer() {
    if (live) { live.stop(); live = null; }
    stories = null;
    layer.hidden = true;
    layer.innerHTML = '';
    syncBack();
  }
  async function showReveal() {
    let letters;
    try { letters = await api.getLetters(); } catch (e) { toast(e.code === 'locked' ? clock() : errText(e)); return; }
    api.revealSeen(true);
    stories = { letters, i: -1 };
    layer.hidden = false;
    syncBack();
    drawStory();
  }
  function drawStory() {
    const st = stories;
    if (!st) return;
    const n = st.letters.length;
    const bars = st.letters.map((_, k) => `<i class="${k < st.i ? 'done' : ''}"><b style="${k === st.i ? 'width:100%;transition:width .4s' : ''}"></b></i>`).join('');
    const top = (who) => `<div class="bars">${bars}</div><div class="st-top">${who || '<span></span>'}<button type="button" class="x" data-act="layer-close" aria-label="${t('common.close')}">${I.x}</button></div>`;
    if (st.i < 0) {
      layer.innerHTML = `<div class="stories" style="--bg:#E9EEF5">${top('')}<div class="st-body"><div class="st-open">${chestHTML(A.me.skin, n, false, '')}<h2 class="title">${t('reveal.title')}</h2><p class="sub">${n ? esc(t('reveal.sub', n)) : t('reveal.none')}</p><p class="label">${n ? t('reveal.start') : ''}</p></div><button type="button" class="st-tap r" style="width:100%" data-act="st-next" aria-label="${t('reveal.start')}"></button></div></div>`;
      const ch = $('.st-open .chest');
      setTimeout(() => { if (ch) { ch.parentNode.classList.add('is-shake'); } }, 300);
      setTimeout(() => { if (ch) { ch.parentNode.classList.remove('is-shake'); ch.dataset.state = 'open'; haptic('ok'); } }, 1700);
      return;
    }
    if (st.i >= n) {
      layer.innerHTML = `<div class="stories" style="--bg:#E9EEF5">${top('')}<div class="st-body"><div class="st-open">${chestHTML(A.me.skin, n, true, '')}<h2 class="title">${t('reveal.end')}</h2><p class="sub">${esc(t('reveal.sub', n))}</p></div></div>
        <div class="st-foot"><button type="button" class="btn" data-act="reveal-share">${I.share}${t('reveal.share')}</button></div></div>`;
      return;
    }
    const l = st.letters[st.i], c = sealColor(l.seal);
    const tint = { anor: '#F6E3E3', zar: '#F6EEDC', baxmal: '#E2E9F6', archa: '#E1F0E8', tun: '#E9E4F2' }[l.seal] || '#EEF1F5';
    layer.innerHTML = `<div class="stories" style="--bg:${tint};--c:${c}">${top(`<span class="st-who"><i></i>${esc(l.fromName)}</span>`)}
      <div class="st-body"><article class="st-letter">${l.sample ? `<span class="st-sample">${t('reveal.sample')}</span>` : ''}<p class="st-q">${esc(l.prompt || '')}</p><p class="st-text">${esc(l.body)}</p><p class="st-sign">${esc(l.fromName)}</p></article>
        <button type="button" class="st-tap l" data-act="st-prev" aria-label="${t('back')}"></button><button type="button" class="st-tap r" data-act="st-next" aria-label="→"></button></div>
      <div class="st-foot"><button type="button" class="btn btn-soft" data-act="st-hide" style="flex:1">${t('reveal.hide')}</button><button type="button" class="btn btn-red" data-act="st-thank" style="flex:2"${l.thanked ? ' disabled' : ''}>${I.heart}${l.thanked ? t('reveal.thanked') : t('reveal.thank')}</button></div></div>`;
  }
  function autoReveal() {
    if (A.me && S.isOpen() && A.me.count > 0 && !api.revealSeen() && layer.hidden) showReveal();
  }

  /* ---------- the live card ---------- */
  let live = null;
  async function showLive(card) {
    A.view = 'live'; app.dataset.view = 'live'; renderTop();
    layer.hidden = false;
    const BG = { tong: 'linear-gradient(#BCD3EA,#DCE7F1)', kraft: 'linear-gradient(#D9DDD3,#B9C3B5)', adras: '#1F2A6B', rishton: '#E9E5DC', oltin: '#0E0C0A', anor: 'linear-gradient(#9C1A2C,#6E1020)' };
    layer.innerHTML = `<div class="live" style="--live-bg:${BG[card.design] || BG.tong}"><canvas width="720" height="1280" aria-label="${esc(card.to || '')}"></canvas><p class="hint" id="hint">${t('live.tap')}</p><button type="button" class="x" data-act="live-close" aria-label="${t('common.close')}">${I.x}</button></div>`;
    syncBack();
    await S.loadFonts();
    const cv = $('.live canvas'), ctx = cv.getContext('2d');
    const env = { makeCanvas: (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }, fonts: { hand: 'Caveat', serif: 'Prata', ui: 'Onest' } };
    const a = Anim.letter({ design: card.design, to: card.to, from: card.from, greeting: card.greeting, text: card.text }, env);
    let raf = 0, start = performance.now(), opened = false, holdAt = a.sealAt, offset = 0, ended = false;
    const frame = (now) => {
      let tt = (now - start) / 1000;
      if (!opened) { a.draw(ctx, tt, { hold: holdAt }); }
      else {
        const t2 = holdAt + (now - offset) / 1000;
        a.draw(ctx, Math.min(t2, a.duration));
        if (t2 >= a.duration && !ended) { ended = true; afterLive(); }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const open = () => { if (opened) return; opened = true; offset = performance.now(); const h = $('#hint'); if (h) h.remove(); haptic('medium'); };
    cv.addEventListener('click', open);
    if (reduced) open();
    live = { stop() { cancelAnimationFrame(raf); }, replay() { ended = false; opened = false; start = performance.now(); const old = $('.live .after'); if (old) old.remove(); layer.querySelector('.live').insertAdjacentHTML('beforeend', `<p class="hint" id="hint">${t('live.tap')}</p>`); } };
  }
  function afterLive() {
    const box = layer.querySelector('.live');
    if (!box) return;
    box.insertAdjacentHTML('beforeend', `<div class="after"><button type="button" class="btn" data-act="live-make">${t('live.make')}</button><button type="button" class="btn btn-soft" data-act="live-replay">${t('live.replay')}</button></div>`);
  }

  /* ---------- sample tools ---------- */
  function demoSheet() {
    openSheet(`<div><h2 class="title" style="font-size:22px">${t('demo.title')}</h2><p class="sub">${t('demo.note')}</p></div>
      <div class="menu-list">
        <button type="button" data-act="demo-add">${t('demo.add')}</button>
        <button type="button" data-act="demo-friend">${t('demo.friend')}</button>
        <button type="button" data-act="demo-card">${t('demo.card')}</button>
        <button type="button" data-act="demo-jump">${api.demo.jumped() ? t('demo.back') : t('demo.jump')}</button>
        <button type="button" data-act="demo-reset">${t('demo.reset')}</button>
      </div>`);
  }
  async function demoAdd() {
    if (S.isOpen()) { api.demo.setJump(false); A.wasOpen = false; }
    const r = api.demo.addLetter();
    if (!r) return;
    A.me.count = r.count;
    if (A.view !== 'home') go('home'); else render();
    const w = $('.chest-wrap.is-home');
    if (w) { w.classList.remove('is-bump'); void w.offsetWidth; w.classList.add('is-bump'); }
    const s = $('#seal-n'); if (s) s.classList.add('is-pop');
    haptic('ok');
    toast(t('toast.letter'));
  }

  /* ---------- actions ---------- */
  const ACT = {
    'lang-cycle'() {
      const order = ['uz', 'ru', 'en'];
      S.lang = order[(order.indexOf(S.lang) + 1) % 3];
      document.documentElement.lang = S.lang;
      if (A.me) { A.me.lang = S.lang; api.updateMe({ lang: S.lang }).catch(() => {}); }
      if (A.view === 'live') return;
      render();
    },
    async 'onb-go'(el) {
      const name = A.onb.name.trim();
      if (name.length < 2) { showErr('onb-err', t('friend.needName')); return; }
      el.disabled = true;
      try { A.me = await api.createMe({ name, lang: S.lang, ref: A.chest && !A.chest.mine ? A.chest.slug : undefined }); }
      catch (e) { el.disabled = false; showErr('onb-err', errText(e)); return; }
      go('home');
      haptic('ok');
      toast(t('toast.ready'));
    },
    share() { haptic('light'); openShare(); },
    copy(el) { copyText(el.dataset.text); },
    'tg-send'(el) { try { S.tg.openTelegramLink(el.dataset.url); } catch (e) { copyText(S.linkFor(A.me.slug)); } },
    async 'tg-card'(el) {
      el.disabled = true;
      try {
        const r = await api.share();
        S.tg.shareMessage(r.id, (sent) => { if (sent) { haptic('ok'); toast(t('toast.sent')); } });
      } catch (e) {
        try { S.tg.openTelegramLink(el.dataset.url); } catch (e2) { copyText(S.linkFor(A.me.slug)); }
      }
      el.disabled = false;
    },
    async story(el) {
      el.disabled = true;
      try {
        const r = await api.uploadCard(A.storyUrl, 'story');
        const link = S.linkFor(A.me.slug);
        S.tg.shareToStory(r.url, { text: t('share.text') + ' ' + link, widget_link: { url: link, name: 'Sandiq' } });
      } catch (e) { toast(errText(e)); }
      el.disabled = false;
    },
    async skin(el) {
      const id = el.dataset.id, me = A.me;
      if (id === me.skin) return;
      if (!me.skins.includes(id)) {
        const k = Chest.SKINS.find((x) => x.id === id);
        openSheet(`<div class="stage" style="padding:0">${chestHTML(id, me.count, false)}</div><div class="center"><h2 class="title" style="font-size:24px">${esc(t('skin.buy', { name: t('skin.names')[id], price: k.price }))}</h2><p class="sub">${t('skin.buySub')}</p></div>
          <button type="button" class="btn" data-act="buy-skin" data-id="${id}">${t('skin.buyBtn')}</button>`);
        return;
      }
      haptic('light');
      const prev = me.skin;
      me.skin = id;
      render();
      try { A.me = await api.updateMe({ skin: id }); } catch (e) { me.skin = prev; render(); toast(errText(e)); }
    },
    'buy-skin'(el) { closeSheet(); openBot('buy_skin_' + el.dataset.id); },
    read() { showReveal(); },
    delete() {
      openSheet(`<div class="center"><h2 class="title" style="font-size:24px">${t('home.delete')}</h2><p class="sub">${t('delete.ask')}</p></div>
        <button type="button" class="btn btn-red" data-act="delete-yes">${t('delete.yes')}</button><button type="button" class="btn btn-soft" data-act="sheet-close">${t('delete.no')}</button>`);
    },
    async 'delete-yes'() {
      try { await api.deleteMe(); } catch (e) { toast(errText(e)); return; }
      closeSheet();
      A.me = null; A.chest = null;
      go('onboarding');
    },
    'sheet-close'() { closeSheet(); },
    home() { go('home'); },
    own() { A.onb.name = A.onb.name || (A.friend && A.friend.name.trim().slice(0, 24)) || ''; go('onboarding'); },
    'fr-start'() { A.friend.step = 'write'; render(); const ta = $('#fr-body'); if (ta && !('ontouchstart' in window)) ta.focus(); },
    'fr-back'() { A.friend.step = 'intro'; render(); },
    'fr-prompt'(el) {
      A.friend.prompt = Number(el.dataset.i);
      $$('[data-act="fr-prompt"]').forEach((b) => b.classList.toggle('is-on', b === el));
      const ta = $('#fr-body'), p = t('friend.prompts')[A.friend.prompt];
      ta.placeholder = p + '…'; ta.setAttribute('aria-label', p); ta.focus();
    },
    'fr-seal'(el) {
      A.friend.seal = el.dataset.id;
      $$('[data-act="fr-seal"]').forEach((b) => { b.classList.toggle('is-on', b === el); b.setAttribute('aria-pressed', String(b === el)); });
      $('.write').style.setProperty('--seal', sealColor(el.dataset.id));
      haptic('light');
    },
    'fr-send'() { sendLetter(); },
    'layer-close'() { closeLayer(); if (A.view === 'home') render(); },
    'st-next'() { stories.i += 1; if (stories.i > stories.letters.length) { closeLayer(); render(); return; } haptic('light'); drawStory(); },
    'st-prev'() { stories.i = Math.max(-1, stories.i - 1); drawStory(); },
    async 'st-thank'(el) {
      const l = stories.letters[stories.i];
      l.thanked = true; el.disabled = true; el.lastChild.textContent = t('reveal.thanked');
      haptic('ok');
      try { await api.thank(l.id); } catch (e) { /* stays marked here */ }
    },
    async 'st-hide'() {
      const l = stories.letters[stories.i];
      try {
        const r = await api.hide(l.id);
        stories.letters.splice(stories.i, 1);
        if (r && typeof r.count === 'number') A.me.count = r.count;
        toast(t('reveal.hidden'));
        drawStory();
      } catch (e) { toast(errText(e)); }
    },
    'reveal-share'() { closeLayer(); render(); openShare(); },
    'live-close'() { closeLayer(); if (A.me) go('home'); else go('onboarding'); },
    'live-replay'() { if (live) live.replay(); },
    'live-make'() { if (api.demo) { closeLayer(); go(A.me ? 'home' : 'onboarding'); return; } openBot(''); },
    'demo-toggle'() { demoSheet(); },
    'demo-add'() { closeSheet(); if (A.me) demoAdd(); else toast(t('onb.title')); },
    async 'demo-friend'() {
      closeSheet();
      if (!A.me) { toast(t('onb.title')); return; }
      if (S.isOpen()) { api.demo.setJump(false); A.wasOpen = false; }
      A.chest = await api.getChest(A.me.slug);
      A.friend = { step: 'intro', prompt: 0, body: '', name: '', seal: 'anor', busy: false };
      go('friend');
    },
    'demo-card'() { closeSheet(); showLive(S.sampleCard()); },
    'demo-jump'() {
      closeSheet();
      if (!A.me) { toast(t('onb.title')); return; }
      api.demo.setJump(!api.demo.jumped());
      A.wasOpen = S.isOpen();
      go('home');
      autoReveal();
    },
    'demo-reset'() {
      closeSheet(); closeLayer();
      api.demo.reset();
      A.me = null; A.chest = null; A.friend = null; A.wasOpen = false; A.onb = { name: '', region: '' };
      go('onboarding');
    },
    reload() { location.reload(); },
  };

  app.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = ACT[el.dataset.act];
    if (fn) fn(el, e);
  });
  view.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'onb-name') A.onb.name = el.value;
    if (el.id === 'fr-body') { A.friend.body = el.value; $('#fr-cnt').textContent = el.value.length + '/600'; }
    if (el.id === 'fr-name') A.friend.name = el.value;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (!layer.hidden) ACT['layer-close'](); else if (!sheet.hidden) closeSheet(); }
    if (stories && !layer.hidden && e.key === 'ArrowRight') ACT['st-next']();
    if (stories && !layer.hidden && e.key === 'ArrowLeft') ACT['st-prev']();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) snow.stop(); else snow.start(); });
  window.addEventListener('resize', () => snow.start());

  /* ---------- Telegram chrome ---------- */
  function syncBack() {
    const bb = S.tg && S.tg.BackButton;
    if (!bb) return;
    if (!sheet.hidden || !layer.hidden || (A.view === 'friend' && A.me)) bb.show(); else bb.hide();
  }
  function setupTelegram() {
    if (!S.tg) return;
    try {
      S.tg.ready(); S.tg.expand();
      if (S.tg.setHeaderColor) S.tg.setHeaderColor('#BED3EA');
      if (S.tg.setBackgroundColor) S.tg.setBackgroundColor('#EEF1F5');
      if (S.tg.disableVerticalSwipes) S.tg.disableVerticalSwipes();
      if (S.tg.BackButton) S.tg.BackButton.onClick(() => { if (!layer.hidden) ACT['layer-close'](); else if (!sheet.hidden) closeSheet(); else if (A.view === 'friend' && A.me) go('home'); });
    } catch (e) { /* older clients miss some calls */ }
  }

  /* ---------- start ---------- */
  async function boot() {
    setupTelegram();
    snow.start();
    S.loadFonts();
    const tgUser = S.tg && S.tg.initDataUnsafe && S.tg.initDataUnsafe.user;
    S.lang = /^ru/i.test((tgUser && tgUser.language_code) || '') ? 'ru' : 'uz';
    if (tgUser && tgUser.first_name) A.onb.name = String(tgUser.first_name).slice(0, 24);
    let r;
    const entry = S.entry();
    if (api.demo && new URLSearchParams(location.search).get('t') === 'demo') entry.tabrik = 'demo';
    try { r = await api.init(entry); }
    catch (e) {
      app.dataset.view = 'home';
      view.innerHTML = `<section class="home"><div class="info" style="margin-top:30vh"><p class="sub">${errText(e)}</p></div><div class="actions"><button type="button" class="btn" data-act="reload">${t('common.retry')}</button></div></section>`;
      return;
    }
    A.me = r.me;
    if (A.me && A.me.lang) S.lang = A.me.lang;
    document.documentElement.lang = S.lang;
    A.wasOpen = S.isOpen();
    if (r.tabrik) { A.view = A.me ? 'home' : 'onboarding'; render(); showLive(r.tabrik); }
    else if (entry.tabrik) { go(A.me ? 'home' : 'onboarding'); toast(t('live.gone')); }
    else if (r.chest && !r.chest.mine) {
      A.chest = r.chest;
      A.friend = { step: 'intro', prompt: 0, body: '', name: A.me ? A.me.name : A.onb.name, seal: 'anor', busy: false };
      go('friend');
    } else if (entry.chest && !r.chest) { go(A.me ? 'home' : 'onboarding'); toast(t('friend.gone')); }
    else go(A.me ? 'home' : 'onboarding');
    if (!r.tabrik) autoReveal();
    setInterval(tick, 1000);
  }
  boot();
})();
