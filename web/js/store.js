/* Sandiq data layer.
   LocalApi keeps everything in this browser (sample mode, no server needed).
   HttpApi talks to the real server. Both expose the same methods, so the screens never care which one runs. */
(function () {
  const S = (window.Sandiq = window.Sandiq || {});
  const given = window.SANDIQ_CONFIG || {};
  const CFG = (S.config = Object.assign(
    { apiBase: '', webBase: '', botUsername: 'sandiq_app', demo: !given.apiBase, linkMode: 'startapp', unlockAt: '2027-01-01T00:00:00+05:00' },
    given
  ));

  const twa = window.Telegram && window.Telegram.WebApp;
  S.tg = twa && twa.initData ? twa : null;

  S.UNLOCK_AT = Date.parse(CFG.unlockAt);
  let skew = 0;
  S.now = () => Date.now() + skew;
  S.isOpen = () => S.now() >= S.UNLOCK_AT;

  /* ---------- small shared helpers ---------- */
  S.linkFor = function (slug) {
    if (!S.tg && CFG.webBase) return CFG.webBase.replace(/\/$/, '') + '/c/' + slug;
    return 'https://t.me/' + CFG.botUsername + (CFG.linkMode === 'start' ? '?start=c_' : '?startapp=c_') + slug;
  };
  S.liveLinkFor = function (id) {
    if (!S.tg && CFG.webBase) return CFG.webBase.replace(/\/$/, '') + '/t/' + id;
    return 'https://t.me/' + CFG.botUsername + (CFG.linkMode === 'start' ? '?start=t_' : '?startapp=t_') + id;
  };

  /* Where did this visit come from: a friend's chest link, a live card link, or nothing. */
  S.entry = function () {
    const out = {};
    const sp = S.tg && S.tg.initDataUnsafe && S.tg.initDataUnsafe.start_param;
    const path = location.pathname.match(/\/(c|t)\/([A-Za-z0-9]{4,24})\/?$/);
    const q = new URLSearchParams(location.search);
    let kind = null, id = null;
    if (sp && /^[ct]_[A-Za-z0-9]{4,24}$/.test(sp)) { kind = sp[0]; id = sp.slice(2); }
    else if (path) { kind = path[1]; id = path[2]; }
    else if (q.get('c')) { kind = 'c'; id = q.get('c'); }
    else if (q.get('t')) { kind = 't'; id = q.get('t'); }
    if (kind === 'c') out.chest = String(id).toLowerCase();
    if (kind === 't') out.tabrik = String(id);
    return out;
  };

  S.botLink = function (payload) {
    return 'https://t.me/' + CFG.botUsername + (payload ? '?start=' + payload : '');
  };

  /* First line of defence against abuse. The server runs the same check again. */
  const BAD_PREFIX = ['хуй', 'хуе', 'хуи', 'хуя', 'хую', 'наху', 'поху', 'оху', 'ниху', 'пизд', 'ебат', 'ебан', 'ебал', 'ебуч', 'ебла', 'ебну', 'заеб', 'уеб', 'выеб', 'долбоеб', 'бляд', 'блят', 'мудак', 'мудил', 'гандон', 'пидор', 'пидар', 'шлюх',
    'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'whore', 'slut', 'jalab', 'qanjiq', 'dalbayob', 'dolboyob', 'pidaras', 'pidor', 'gandon', 'blyad', 'blyat', 'haromi', 'xaromi', 'sika', 'siki', 'sikd', 'qotoq', 'naxuy', 'nahuy', 'poxuy', 'pizd'];
  const BAD_EXACT = ['бля', 'сука', 'суки', 'сучка', 'suka', 'blya'];
  const BAD_PHRASE = ['oldiraman', 'убью', 'убить тебя', 'kill you', 'сдохни'];
  const LINK = /(https?:\/\/|www\.|t\.me\/|@[a-z0-9_]{4,}|\b[a-z0-9-]{2,}\.(com|ru|uz|kz|kg|net|org|io|me|xyz|top|site|click|link)\b)/i;
  S.moderate = function (text) {
    const raw = String(text || '').replace(/\s+/g, ' ').trim();
    if (raw.length < 8) return 'short';
    if (LINK.test(raw)) return 'link';
    const norm = raw.toLowerCase().replace(/[ʻʼ’‘`']/g, '').replace(/ё/g, 'е').replace(/0/g, 'o').replace(/@/g, 'a').replace(/\$/g, 's');
    const tokens = norm.split(/[^a-zа-яўқғҳ]+/).filter(Boolean).map((w) => w.replace(/(.)\1{2,}/g, '$1'));
    for (const w of tokens) {
      if (BAD_EXACT.includes(w)) return 'blocked';
      for (const p of BAD_PREFIX) if (w.startsWith(p)) return 'blocked';
    }
    const flat = tokens.join(' ');
    for (const p of BAD_PHRASE) if (flat.includes(p)) return 'blocked';
    return 'ok';
  };

  function fail(code, data) {
    const e = new Error(code);
    e.code = code;
    e.data = data || null;
    return e;
  }
  function rnd(n) {
    const a = 'abcdefghjkmnpqrstuvwxyz23456789';
    const buf = new Uint8Array(n);
    (window.crypto || window.msCrypto).getRandomValues(buf);
    let s = '';
    for (let i = 0; i < n; i++) s += a[buf[i] % a.length];
    return s;
  }

  /* ---------- sample mode: everything lives in this browser ---------- */
  function LocalApi() {
    const KEY = 'sandiq.v2';
    const fresh = () => ({ v: 2, me: null, letters: [], jump: false, sampleIdx: 0, seen: false });
    let st = null;
    try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { st = null; }
    if (!st || st.v !== 2) st = fresh();
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode: keep in memory */ } };
    const applyJump = () => { skew = st.jump ? S.UNLOCK_AT - Date.now() + 60000 : 0; };
    const shown = () => st.letters.filter((l) => !l.hidden);
    const freeSkins = () => (window.SandiqChest ? window.SandiqChest.SKINS.filter((k) => !k.price).map((k) => k.id) : ['qizil']);
    const pub = () => st.me && { slug: st.me.slug, name: st.me.name, region: st.me.region, lang: st.me.lang, skin: st.me.skin, skins: freeSkins(), count: shown().length };
    applyJump();

    return {
      async init(entry) {
        applyJump();
        let tabrik = null;
        if (entry && entry.tabrik === 'demo') tabrik = S.sampleCard();
        return { me: pub(), chest: null, tabrik };
      },
      async createMe(d) {
        st.me = { slug: rnd(6), name: d.name, region: d.region, lang: d.lang, skin: 'qizil' };
        save();
        return pub();
      },
      async updateMe(d) {
        if (!st.me) throw fail('no_me');
        if (d.skin && !freeSkins().includes(d.skin)) throw fail('locked_skin');
        ['name', 'region', 'lang', 'skin'].forEach((k) => { if (d[k]) st.me[k] = d[k]; });
        save();
        return pub();
      },
      async getChest(slug) {
        if (!st.me || slug !== st.me.slug) throw fail('not_found');
        return { slug: st.me.slug, name: st.me.name, region: st.me.region, skin: st.me.skin, count: shown().length, mine: true };
      },
      async sendLetter(slug, d) {
        if (!st.me || slug !== st.me.slug) throw fail('not_found');
        const verdict = S.moderate(d.body);
        if (verdict !== 'ok') throw fail(verdict);
        if (!String(d.fromName || '').trim()) throw fail('no_name');
        st.letters.push({ id: rnd(8), prompt: d.prompt, body: String(d.body).trim().slice(0, 600), fromName: String(d.fromName).trim().slice(0, 40), seal: d.seal, sample: false, thanked: false, hidden: false, at: S.now() });
        save();
        return { count: shown().length };
      },
      async getLetters() {
        if (!S.isOpen()) throw fail('locked');
        return shown().map((l) => Object.assign({}, l));
      },
      async thank(id) { const l = st.letters.find((x) => x.id === id); if (l) { l.thanked = true; save(); } return { ok: true }; },
      async hide(id) { const l = st.letters.find((x) => x.id === id); if (l) { l.hidden = true; save(); } return { count: shown().length }; },
      async deleteMe() { st = fresh(); save(); applyJump(); return { ok: true }; },
      async uploadCard() { return { url: null }; },
      async share() { throw new Error('sample'); },
      revealSeen(set) { if (set) { st.seen = true; save(); } return st.seen; },
      demo: {
        jumped: () => st.jump,
        setJump(on) { st.jump = !!on; if (!on) st.seen = false; save(); applyJump(); },
        addLetter() {
          if (!st.me) return null;
          const list = S.SAMPLE_LETTERS[S.lang] || S.SAMPLE_LETTERS.uz;
          const row = list[st.sampleIdx % list.length];
          st.sampleIdx += 1;
          const prompts = S.t('friend.prompts');
          st.letters.push({ id: rnd(8), prompt: prompts[row[1]], body: row[2], fromName: row[0], seal: S.SEALS[st.sampleIdx % S.SEALS.length].id, sample: true, thanked: false, hidden: false, at: S.now() });
          save();
          return { count: shown().length };
        },
        reset() { st = fresh(); save(); applyJump(); },
      },
    };
  }

  S.sampleCard = function () {
    return { design: 'tong', to: S.t('demo.cardTo'), from: 'Nurbek', greeting: S.t('demo.cardTo') + ',', text: S.t('demo.cardText') };
  };

  /* ---------- production: the real server ---------- */
  function HttpApi() {
    const base = CFG.apiBase.replace(/\/$/, '');
    let token = null;
    let seen = false;
    try { token = localStorage.getItem('sandiq.token'); seen = localStorage.getItem('sandiq.seen') === '1'; } catch (e) { /* no storage */ }
    async function call(method, path, body) {
      const headers = {};
      if (body) headers['Content-Type'] = 'application/json';
      if (S.tg) headers.Authorization = 'tma ' + S.tg.initData;
      else if (token) headers.Authorization = 'web ' + token;
      let res;
      try { res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined }); }
      catch (e) { throw fail('network'); }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw fail(json.code || 'http_' + res.status, json);
      if (json.token) { token = json.token; try { localStorage.setItem('sandiq.token', token); } catch (e) { /* no storage */ } }
      if (typeof json.now === 'number') skew = json.now - Date.now();
      return json;
    }
    return {
      async init(entry) {
        const q = new URLSearchParams();
        if (entry && entry.chest) q.set('c', entry.chest);
        if (entry && entry.tabrik) q.set('t', entry.tabrik);
        const r = await call('GET', '/api/init' + (q.toString() ? '?' + q : ''));
        if (r.unlockAt) S.UNLOCK_AT = r.unlockAt;
        return { me: r.me || null, chest: r.chest || null, tabrik: r.tabrik || null };
      },
      async createMe(d) { return (await call('POST', '/api/me', d)).me; },
      async updateMe(d) { return (await call('POST', '/api/me', d)).me; },
      async getChest(slug) { return (await call('GET', '/api/chest/' + encodeURIComponent(slug))).chest; },
      async sendLetter(slug, d) { return call('POST', '/api/chest/' + encodeURIComponent(slug) + '/letters', d); },
      async getLetters() { return (await call('GET', '/api/letters')).letters; },
      async thank(id) { return call('POST', '/api/letters/' + encodeURIComponent(id) + '/thank'); },
      async hide(id) { return call('POST', '/api/letters/' + encodeURIComponent(id) + '/hide'); },
      async deleteMe() { const r = await call('DELETE', '/api/me'); token = null; try { localStorage.removeItem('sandiq.token'); localStorage.removeItem('sandiq.seen'); } catch (e) { /* no storage */ } return r; },
      async uploadCard(dataUrl, kind) { return call('POST', '/api/cards', { image: dataUrl, kind: kind || 'story' }); },
      async share() { return call('POST', '/api/share', {}); },
      revealSeen(set) { if (set) { seen = true; try { localStorage.setItem('sandiq.seen', '1'); } catch (e) { /* no storage */ } } return seen; },
      demo: null,
    };
  }

  S.api = CFG.apiBase ? HttpApi() : LocalApi();
  S.fail = fail;
})();
