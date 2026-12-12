/* The sandiq: a real Uzbek dowry chest, drawn as SVG, in six skins.
   Works in the browser (window.SandiqChest) and in Node (require), so the bot's pictures use the same drawing. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SandiqChest = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  /* price: 0 = free; otherwise so'm */
  const SKINS = [
    { id: 'qizil', price: 0, swatch: ['#B8222E', '#E7B04A'] },
    { id: 'rishton', price: 0, swatch: ['#F4F1EA', '#1C4FA0'] },
    { id: 'adras', price: 0, swatch: ['#F2B705', '#C2185B'] },
    { id: 'yongoq', price: 0, swatch: ['#6B3E26', '#D9A441'] },
    { id: 'qor', price: 0, swatch: ['#E6EEF7', '#9FB6CF'] },
    { id: 'zar', price: 9900, swatch: ['#1B1714', '#E3B24F'] },
  ];

  const METAL = {
    brass: ['#FBE3A2', '#E3B24F', '#A8761E'],
    silver: ['#FFFFFF', '#C9D3DE', '#8D9AAA'],
    cobalt: ['#5E8EDB', '#1C4FA0', '#0F2D66'],
    dark: ['#8A5A3A', '#4A2A1A', '#2A160C'],
    gold: ['#FFF0B8', '#E3B24F', '#8F5E12'],
  };

  function patterns(skin, p) {
    switch (skin) {
      case 'rishton':
        return `<pattern id="${p}body" width="48" height="48" patternUnits="userSpaceOnUse">
          <rect width="48" height="48" fill="#F6F3EC"/>
          <g transform="translate(24 24)"><circle r="13" fill="#1C4FA0"/>
            <g fill="#F6F3EC">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<ellipse cy="-7" rx="2.600" ry="5" transform="rotate(${a})"/>`).join('')}</g>
            <circle r="3.400" fill="#2BA3B5"/></g>
          <g fill="#2BA3B5">${[[0, 0], [48, 0], [0, 48], [48, 48]].map(([x, y]) => `<path transform="translate(${x} ${y}) rotate(45)" d="M0 -9 Q5 0 0 9 Q-5 0 0 -9 Z"/>`).join('')}</g>
          <g fill="#1C4FA0" opacity=".55"><circle cx="24" cy="2" r="1.600"/><circle cx="24" cy="46" r="1.600"/><circle cx="2" cy="24" r="1.600"/><circle cx="46" cy="24" r="1.600"/></g>
        </pattern>
        <pattern id="${p}lid" href="#${p}body" patternTransform="translate(12 6)"/>`;
      case 'adras':
        return `<pattern id="${p}body" width="56" height="64" patternUnits="userSpaceOnUse">
          <rect width="56" height="64" fill="#F2B705"/>
          <path d="M28 2 L48 32 L28 62 L8 32 Z" fill="#C2185B"/>
          <path d="M28 2 L31 8 L26 10 L33 16 L28 20 L36 26 L30 30 L38 32 L30 34 L36 38 L28 44 L33 48 L26 54 L31 56 L28 62" fill="none" stroke="#F2B705" stroke-width="2.400" opacity=".8"/>
          <path d="M28 18 L38 32 L28 46 L18 32 Z" fill="#1E8A5A"/>
          <path d="M28 25 L33 32 L28 39 L23 32 Z" fill="#FFF6E5"/>
          <path d="M0 0 L8 12 L0 24 M56 0 L48 12 L56 24 M0 40 L8 52 L0 64 M56 40 L48 52 L56 64" fill="none" stroke="#1F2A6B" stroke-width="5"/>
        </pattern>
        <pattern id="${p}lid" href="#${p}body" patternTransform="translate(28 0)"/>`;
      case 'yongoq':
        return `<pattern id="${p}body" width="120" height="40" patternUnits="userSpaceOnUse">
          <rect width="120" height="40" fill="#6B3E26"/>
          <g fill="none" stroke="#4E2A17" stroke-width="2" stroke-linecap="round" opacity=".85">
            <path d="M0 8 C30 4 50 12 80 8 S110 4 120 8"/><path d="M0 20 C25 24 55 16 85 21 S112 24 120 20"/><path d="M0 32 C35 28 60 36 90 31 S115 29 120 32"/></g>
          <g fill="none" stroke="#8A5534" stroke-width="1.200" opacity=".7"><path d="M0 14 C40 12 70 18 120 14"/><path d="M0 27 C30 30 80 24 120 27"/></g>
          <ellipse cx="62" cy="21" rx="7" ry="3" fill="none" stroke="#4E2A17" stroke-width="1.500" opacity=".7"/>
        </pattern>
        <pattern id="${p}lid" href="#${p}body" patternTransform="translate(40 7)"/>`;
      case 'qor':
        return `<pattern id="${p}body" width="52" height="52" patternUnits="userSpaceOnUse">
          <rect width="52" height="52" fill="#E9F0F8"/>
          <g transform="translate(26 26)" stroke="#A9BFD6" stroke-width="1.800" stroke-linecap="round" fill="none">
            ${[0, 60, 120].map((a) => `<g transform="rotate(${a})"><path d="M0 -12 V12"/><path d="M0 -8 L-4 -11 M0 -8 L4 -11 M0 8 L-4 11 M0 8 L4 11"/></g>`).join('')}</g>
          <g fill="#C4D4E6"><circle cx="2" cy="2" r="1.800"/><circle cx="50" cy="50" r="1.400"/><circle cx="2" cy="50" r="1.200"/><circle cx="50" cy="2" r="1.600"/></g>
        </pattern>
        <pattern id="${p}lid" href="#${p}body" patternTransform="translate(13 10)"/>`;
      case 'zar':
        return `<pattern id="${p}body" width="40" height="40" patternUnits="userSpaceOnUse">
          <rect width="40" height="40" fill="#1B1714"/>
          <path d="M20 0 L40 20 L20 40 L0 20 Z" fill="none" stroke="#E3B24F" stroke-width="1.600"/>
          <path d="M20 10 L30 20 L20 30 L10 20 Z" fill="none" stroke="#B88A2E" stroke-width="1"/>
          <circle cx="20" cy="20" r="2.400" fill="#E3B24F"/>
          <g fill="#E3B24F"><circle cx="0" cy="0" r="2"/><circle cx="40" cy="0" r="2"/><circle cx="0" cy="40" r="2"/><circle cx="40" cy="40" r="2"/></g>
        </pattern>
        <pattern id="${p}lid" href="#${p}body" patternTransform="translate(20 0)"/>`;
      default: /* qizil: red tin, stamped lattice */
        return `<pattern id="${p}body" width="36" height="36" patternUnits="userSpaceOnUse">
          <rect width="36" height="36" fill="#B8222E"/>
          <path d="M18 0 L36 18 L18 36 L0 18 Z" fill="#C92E37"/>
          <path d="M18 0 L36 18 L18 36 L0 18 Z" fill="none" stroke="#E25A4E" stroke-width="1.400" opacity=".75"/>
          <path d="M18 8 L28 18 L18 28 L8 18 Z" fill="none" stroke="#8E1622" stroke-width="1.200"/>
          <circle cx="18" cy="18" r="2.600" fill="#E7B04A"/>
          <g fill="#E7B04A"><circle cx="0" cy="0" r="1.800"/><circle cx="36" cy="0" r="1.800"/><circle cx="0" cy="36" r="1.800"/><circle cx="36" cy="36" r="1.800"/></g>
        </pattern>
        <pattern id="${p}lid" href="#${p}body" patternTransform="translate(18 4)"/>`;
    }
  }

  const LOOK = {
    qizil: { metal: 'brass', lining: '#7A1420', liningLine: '#9C2230', stud: '#FFE7A8' },
    rishton: { metal: 'silver', lining: '#1C4FA0', liningLine: '#2C62B8', stud: '#FFFFFF' },
    adras: { metal: 'dark', lining: '#C2185B', liningLine: '#D7377A', stud: '#F2B705' },
    yongoq: { metal: 'brass', lining: '#2D4A3A', liningLine: '#3B5C49', stud: '#FFE7A8' },
    qor: { metal: 'silver', lining: '#9FB6CF', liningLine: '#B4C7DC', stud: '#FFFFFF' },
    zar: { metal: 'gold', lining: '#5B1222', liningLine: '#741A2D', stud: '#FFF0B8' },
  };

  const STATIC = {
    shut: { beam: 'opacity="0"', lining: 'opacity="0"', inside: 'opacity="0"', lid: '' },
    ajar: { beam: 'opacity="0"', lining: 'opacity="0"', inside: '', lid: 'transform="translate(0 -16) rotate(-3 30 150)"' },
    full: { beam: 'opacity="0"', lining: 'opacity="0"', inside: '', lid: 'transform="translate(0 -26) rotate(-6 30 150)"' },
    open: { beam: 'opacity=".85"', lining: '', inside: '', lid: 'opacity="0"' },
  };

  const envelope = (x, y, r, seal) =>
    `<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-26" y="-18" width="52" height="36" rx="3" fill="#FFFDF7"/><path d="M-26 -16 L0 4 L26 -16" fill="none" stroke="#E4D6B8" stroke-width="2"/><circle cy="3" r="5.200" fill="${seal}"/></g>`;

  /* opts: { count, open, id } -> SVG markup. count decides how far the lid lifts and how many letters show. */
  function svg(skinId, opts) {
    const o = opts || {};
    const skin = LOOK[skinId] ? skinId : 'qizil';
    const L = LOOK[skin];
    const M = METAL[L.metal];
    const p = (o.id || 'ch') + '-';
    const n = Math.max(0, Math.min(5, o.count || 0));
    const state = o.open ? 'open' : n >= 5 ? 'full' : n > 0 ? 'ajar' : 'shut';
    const seals = ['#C9253A', '#D9A12B', '#1C4FA0', '#1E8A5A', '#C9253A'];
    const envs = [[132, 128, -14], [184, 120, 6], [230, 128, -6], [104, 136, 18], [258, 136, 16]]
      .map((e, i) => `<g class="c-env" data-i="${i}" ${i < n || o.open ? '' : 'opacity="0"'}>${envelope(e[0], e[1], e[2], seals[i])}</g>`).join('');
    const strap = (x) => `<rect x="${x}" width="16" fill="url(#${p}metal)"/>`;
    const studs = (y, from, to, step) => { let s = ''; for (let x = from; x <= to; x += step) s += `<circle cx="${x}" cy="${y}" r="2.300" fill="${L.stud}"/>`; return s; };
    const corner = (x, flip) => `<path transform="translate(${x} 286) scale(${flip ? -1 : 1} 1)" d="M0 0 V-34 Q0 -38 4 -38 H10 V-10 H38 V-4 Q38 0 34 0 Z" fill="url(#${p}metal)"/>`;

    /* static: bake the state into attributes, for drawing outside a browser (bot pictures, videos) */
    const st = o.static ? STATIC[state] : null;
    const at = (part) => (st ? ' ' + st[part] : '');
    return `<svg xmlns="http://www.w3.org/2000/svg" class="chest" data-skin="${skin}" data-state="${state}" viewBox="${o.static ? '-20 -130 400 460' : '0 0 360 320'}"${o.static ? ' width="' + (o.width || 800) + '" height="' + Math.round((o.width || 800) * 1.15) + '"' : ''} overflow="visible">
  <defs>
    ${patterns(skin, p)}
    <linearGradient id="${p}metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${M[0]}"/><stop offset=".5" stop-color="${M[1]}"/><stop offset="1" stop-color="${M[2]}"/></linearGradient>
    <linearGradient id="${p}shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset=".14" stop-color="#000" stop-opacity="0"/><stop offset=".86" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></linearGradient>
    <linearGradient id="${p}top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient>
    <linearGradient id="${p}beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FFE7A8" stop-opacity=".9"/><stop offset="1" stop-color="#FFE7A8" stop-opacity="0"/></linearGradient>
    <radialGradient id="${p}glow"><stop offset="0" stop-color="#FFE2A0" stop-opacity=".95"/><stop offset="1" stop-color="#FFE2A0" stop-opacity="0"/></radialGradient>
    <pattern id="${p}quilt" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="22" height="22" fill="${L.lining}"/><path d="M0 0 H22 M0 0 V22" stroke="${L.liningLine}" stroke-width="2"/><circle cx="0" cy="0" r="2.200" fill="${M[1]}"/></pattern>
    <clipPath id="${p}lidclip"><path d="M30 154 L30 106 Q180 66 330 106 L330 154 Z"/></clipPath>
  </defs>
  <ellipse cx="180" cy="300" rx="156" ry="13" fill="#1B2440" opacity=".16"/>
  <path class="c-beam"${at('beam')} d="M56 126 L-10 -120 L370 -120 L304 126 Z" fill="url(#${p}beam)"/>
  <g class="c-lining"${at('lining')}><path d="M42 128 L318 128 L300 20 L60 20 Z" fill="url(#${p}quilt)"/><path d="M42 128 L318 128 L300 20 L60 20 Z" fill="url(#${p}top)"/><rect x="56" y="10" width="248" height="14" rx="5" fill="url(#${p}metal)"/></g>
  <g class="c-inside"${at('inside')}><rect x="40" y="122" width="280" height="36" rx="4" fill="#1A1216"/><ellipse class="c-glow" cx="180" cy="138" rx="120" ry="20" fill="url(#${p}glow)"/>${envs}</g>
  <g class="c-body">
    <rect x="36" y="150" width="288" height="136" rx="8" fill="url(#${p}body)"/>
    <rect x="36" y="150" width="288" height="136" rx="8" fill="url(#${p}shade)"/>
    <rect x="44" y="282" width="34" height="12" rx="3" fill="url(#${p}metal)"/><rect x="282" y="282" width="34" height="12" rx="3" fill="url(#${p}metal)"/>
    <g transform="translate(0 150)">${strap(84).replace('<rect', '<rect height="136"')}${strap(260).replace('<rect', '<rect height="136"')}</g>
    <rect x="36" y="150" width="288" height="14" rx="5" fill="url(#${p}metal)"/>
    <rect x="36" y="270" width="288" height="16" rx="6" fill="url(#${p}metal)"/>
    ${corner(36, false)}${corner(324, true)}
    <g>${studs(157, 50, 312, 22)}${studs(278, 50, 312, 22)}</g>
    <path d="M158 156 H202 V194 Q202 204 180 214 Q158 204 158 194 Z" fill="url(#${p}metal)" stroke="${M[2]}" stroke-width="1.500"/>
    <circle class="c-key" cx="180" cy="180" r="18" fill="url(#${p}glow)" opacity="0"/>
    <circle cx="180" cy="176" r="5.400" fill="#1A1216"/><path d="M177 178 H183 L185 192 H175 Z" fill="#1A1216"/>
    <rect x="36" y="150" width="288" height="136" rx="8" fill="none" stroke="#000" stroke-opacity=".12"/>
  </g>
  <g class="c-lid"${at('lid')}>
    <path d="M30 154 L30 106 Q180 66 330 106 L330 154 Z" fill="url(#${p}lid)"/>
    <g clip-path="url(#${p}lidclip)"><rect x="84" y="60" width="16" height="100" fill="url(#${p}metal)"/><rect x="260" y="60" width="16" height="100" fill="url(#${p}metal)"/>
      <path d="M30 154 L30 106 Q180 66 330 106 L330 154 Z" fill="url(#${p}top)"/><rect x="30" y="60" width="300" height="100" fill="url(#${p}shade)"/></g>
    <path d="M30 108 Q180 68 330 108" fill="none" stroke="url(#${p}metal)" stroke-width="7" stroke-linecap="round"/>
    <rect x="26" y="144" width="308" height="13" rx="5" fill="url(#${p}metal)"/>
    <g>${studs(150, 44, 318, 22)}</g>
    <rect x="170" y="148" width="20" height="28" rx="4" fill="url(#${p}metal)" stroke="${M[2]}" stroke-width="1.200"/>
    <circle cx="180" cy="168" r="3" fill="${M[2]}"/>
  </g>
</svg>`;
  }

  return { SKINS, svg };
});
