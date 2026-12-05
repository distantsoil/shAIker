'use strict';
/* Drink illustrations. When a drink has no photo, shAIker draws its glass, filled with the drink's color,
   with the right ice and a hint of the garnish. Everything is plain SVG so it follows light and dark mode. */
const Glass = (() => {
  let uid = 0;
  const hex = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); const n = parseInt(m ? m[1] : 'D9A441', 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mix = (c, t, k) => { const a = hex(c), b = hex(t); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
  const lum = (c) => { const [r, g, b] = hex(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  const rng = (seed) => { let h = 2166136261; for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } let a = h >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  const STEM_BASE = (y) => `<path d="M100 ${y}V171" class="gl-s"/><path d="M72 176c8-6 48-6 56 0z" class="gl-b"/>`;
  // A straight-sided tumbler: rim y, rim half-width, bottom half-width, thickness of the glass base.
  const tumbler = (ry, rw, bw, base, fill) => {
    const B = 177, x1 = 100 - rw, x2 = 100 + rw, b1 = 100 - bw, b2 = 100 + bw, k = (rw - bw) / (B - ry), ib = B - base;
    const ix = (y) => rw - k * (y - ry) - 2.5;
    return { rim: [x1, x2, ry], fill, bot: ib, hw: ix,
      bowl: `M${100 - ix(ry)} ${ry}L${100 - ix(ib) + 2} ${ib - 2}q.4 2 3 2H${100 + ix(ib) - 5}q2.6 0 3-2L${100 + ix(ry)} ${ry}z`,
      out: `<path d="M${x1} ${ry}L${b1} ${B - 5}q.6 5 6 5H${b2 - 6}q5.4 0 6-5L${x2} ${ry}" class="gl-o"/>`,
      shine: `M${x1 + 7} ${ry + 12}L${b1 + 7 - (rw - bw) * 0.2} ${ib - 14}` };
  };
  const G = {
    coupe: { rim: [46, 154, 64], fill: 72, bot: 108, hw: (y) => 54 - Math.pow((y - 64) / 46, 2.2) * 54, bowl: 'M46 64C46 98 76 110 100 110S154 98 154 64z',
      out: '<path d="M46 64C46 98 76 110 100 110S154 98 154 64" class="gl-o"/>' + STEM_BASE(110), shine: 'M56 76c4 12 14 20 26 24' },
    martini: { rim: [44, 156, 58], fill: 67, bot: 112, hw: (y) => 56 * (116 - y) / 58, bowl: 'M44 58L100 116 156 58z',
      out: '<path d="M44 58L100 116 156 58" class="gl-o"/>' + STEM_BASE(116), shine: 'M60 70L84 95' },
    'nick-and-nora': { rim: [67, 133, 58], fill: 67, bot: 112, hw: (y) => 33 - Math.pow(Math.max(0, y - 72) / 42, 2.4) * 33, bowl: 'M67 58C64 96 82 114 100 114S136 96 133 58z',
      out: '<path d="M67 58C64 96 82 114 100 114S136 96 133 58" class="gl-o"/>' + STEM_BASE(114), shine: 'M75 72c1 14 6 24 14 31' },
    wine: { rim: [70, 130, 48], fill: 68, bot: 116, hw: (y) => y < 84 ? 30 + (y - 48) / 36 * 8 : 38 - Math.pow((y - 84) / 34, 2) * 38, bowl: 'M70 48C60 84 72 118 100 118S140 84 130 48z',
      out: '<path d="M70 48C60 84 72 118 100 118S140 84 130 48" class="gl-o"/>' + STEM_BASE(118), shine: 'M73 66c-2 16 2 30 12 40' },
    flute: { rim: [83, 117, 32], fill: 44, bot: 122, hw: (y) => y < 90 ? 17 : 17 - Math.pow((y - 90) / 36, 1.6) * 17, bowl: 'M83 32C81 80 88 122 100 126 112 122 119 80 117 32z',
      out: '<path d="M83 32C81 80 88 122 100 126 112 122 119 80 117 32" class="gl-o"/>' + STEM_BASE(126), shine: 'M89 48c0 24 2 44 6 58' },
    hurricane: { rim: [74, 126, 36], fill: 48, bot: 150, hw: (y) => y < 76 ? 26 - (y - 36) / 40 * 8 : y < 120 ? 18 + Math.sin((y - 76) / 44 * Math.PI / 2) * 16 : 34 - Math.pow((y - 120) / 34, 1.5) * 30,
      bowl: 'M74 36C74 58 82 64 82 76 82 92 66 100 66 120 66 140 84 150 96 154H104C116 150 134 140 134 120 134 100 118 92 118 76 118 64 126 58 126 36z',
      out: '<path d="M74 36C74 58 82 64 82 76 82 92 66 100 66 120 66 140 84 150 96 154H104C116 150 134 140 134 120 134 100 118 92 118 76 118 64 126 58 126 36" class="gl-o"/><path d="M100 154V171" class="gl-s"/><path d="M74 176c8-6 44-6 52 0z" class="gl-b"/>', shine: 'M74 110c-2 14 6 24 16 32' },
    rocks: tumbler(98, 45, 39, 9, 116),
    'double-rocks': tumbler(84, 50, 43, 9, 102),
    highball: tumbler(48, 32, 28, 7, 62),
    collins: tumbler(30, 27, 24, 7, 44),
    shot: tumbler(124, 22, 17, 11, 133),
    mug: (() => { const t = tumbler(80, 36, 32, 8, 94); t.out += '<path d="M134 98c22 0 22 44-2 44" class="gl-o" style="stroke-width:5"/>'; return t; })(),
    'copper-mug': { opaque: 'copper', rim: [56, 144, 90], fill: 90, body: 'M56 90L60 168q.6 9 9 9h62q8.400 0 9-9L144 90z', handle: 'M143 106c26 0 26 46-2 46' },
    'julep-cup': { opaque: 'silver', rim: [60, 140, 86], fill: 86, body: 'M60 86L68 170q.7 7 7 7h50q6.300 0 7-7L140 86z' },
    tiki: { opaque: 'tiki', rim: [66, 134, 62], fill: 62, body: 'M66 62C61 100 62 142 68 171q1.200 6 7 6h50q5.800 0 7-6C138 142 139 100 134 62z' },
  };
  const SCALE = { rocks: 1.28, 'double-rocks': 1.18, shot: 1.35, coupe: 1.14, martini: 1.12, 'nick-and-nora': 1.14, mug: 1.2, 'copper-mug': 1.2, 'julep-cup': 1.18, wine: 1.05 };
  const FRUIT = [[/grapefruit/, '#F08E7A', '#F9C9BC'], [/blood orange/, '#D9452B', '#F08A6B'], [/orange|clementine|tangerine|mandarin/, '#F08A1C', '#FDC27A'], [/lemon|citrus/, '#F2C92E', '#FBEB9A'], [/lime/, '#7DB53A', '#D6E8A4'], [/cucumber/, '#4E9B4A', '#D9EDC0'], [/apple|pear/, '#C7403A', '#F6E7C3'], [/pineapple/, '#F2C037', '#F9E08A']];
  const fruitOf = (g, d1 = '#F2C92E', d2 = '#FBEB9A') => { for (const [re, a, b] of FRUIT) if (re.test(g)) return [a, b]; return [d1, d2]; };

  function garnishes(g, s, o) {
    // g: garnish text, s: shape, o: {opaque, stemmed, rand}
    const [x1, x2, ry] = s.rim, fy = s.fill, out = { back: '', front: '', rim: '' };
    const parts = String(g || '').toLowerCase().split(/,|\band\b|&|\+/).map((x) => x.trim()).filter(Boolean);
    let n = 0, side = 1;
    const at = () => { const x = side > 0 ? x2 - 8 : x1 + 8; side = -side; return x; };
    for (const p of parts) {
      if (/\b(salt|sugar|tajin|taj[ií]n|chili|chile|cinnamon sugar|cocoa)\b.*\brim|rim/.test(p) && /rim/.test(p)) {
        const c = /sugar/.test(p) ? '#FFFFFF' : /taj|chil/.test(p) ? '#C2532D' : '#FFFFFF';
        out.rim = `<path d="M${x1 - 1} ${ry}H${x2 + 1}" stroke="${c}" stroke-width="6" stroke-linecap="round" stroke-dasharray=".1 5.2"/><path d="M${x1 + 2} ${ry + 3}H${x2 - 2}" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-dasharray=".1 6.1" opacity=".8"/>`;
        continue;
      }
      if (n >= 2) continue;
      if (/mint|basil|sage|shiso/.test(p)) {
        const x = o.opaque ? 100 + 16 : at() - side * -6, y = ry - (o.opaque ? 8 : 2);
        const leaf = (dx, dy, r, a) => `<g transform="translate(${x + dx} ${y + dy}) rotate(${a})"><path d="M0 0C-${r * .62} -${r * .5} -${r * .5} -${r * 1.5} 0 -${r * 2}C${r * .5} -${r * 1.5} ${r * .62} -${r * .5} 0 0z" fill="#3E9A4C"/><path d="M0 -1V-${r * 1.7}" stroke="#2A7438" stroke-width="1" fill="none"/></g>`;
        out.front += leaf(-7, 2, 8, -38) + leaf(7, 2, 8, 34) + leaf(0, 0, 10, -2) + leaf(-3, 4, 6, -70) + leaf(4, 5, 6, 68); n++;
      } else if (/rosemary|thyme|lavender|dill|sprig/.test(p)) {
        const x = at(), y = ry + 6; let s2 = `<path d="M${x} ${y}L${x + 4} ${y - 40}" stroke="#2F7D3E" stroke-width="2" stroke-linecap="round"/>`;
        for (let k = 0; k < 6; k++) s2 += `<path d="M${x + k * .7} ${y - 6 - k * 6}l-7 -5M${x + k * .7} ${y - 6 - k * 6}l8 -4" stroke="#3E9A4C" stroke-width="2" stroke-linecap="round"/>`;
        out.front += s2; n++;
      } else if (/olive/.test(p)) {
        const ax = x2 - 4, ay = ry - 12, bx = 92, by = fy + 20;
        const pt = (t) => [ax + (bx - ax) * t, ay + (by - ay) * t];
        const [o1x, o1y] = pt(.55), [o2x, o2y] = pt(.8);
        out.front += `<path d="M${ax} ${ay}L${bx} ${by}" stroke="var(--gl-pick)" stroke-width="1.6" stroke-linecap="round"/>` + [[o1x, o1y], [o2x, o2y]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="7" ry="5.6" transform="rotate(-38 ${x} ${y})" fill="#7E9440"/><circle cx="${x + 3.4}" cy="${y - 2.6}" r="1.8" fill="#C8372D"/>`).join(''); n++;
      } else if (/onion/.test(p)) {
        const ax = x2 - 4, ay = ry - 12, bx = 92, by = fy + 20;
        out.front += `<path d="M${ax} ${ay}L${bx} ${by}" stroke="var(--gl-pick)" stroke-width="1.6" stroke-linecap="round"/><circle cx="${ax + (bx - ax) * .6}" cy="${ay + (by - ay) * .6}" r="5.5" fill="#F4F1E4" stroke="#CFCBB8"/><circle cx="${ax + (bx - ax) * .85}" cy="${ay + (by - ay) * .85}" r="5.5" fill="#F4F1E4" stroke="#CFCBB8"/>`; n++;
      } else if (/cherr/.test(p)) {
        const x = o.opaque ? 86 : o.stemmed ? 106 : x1 + 22, y = o.opaque ? ry - 6 : fy + (o.stemmed ? 15 : 12);
        out.front += `<path d="M${x + 1} ${y - 6}c2 -12 8 -20 16 -24" stroke="#5B3A1E" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="7.5" fill="#A5182D"/><circle cx="${x - 2.4}" cy="${y - 2.6}" r="2" fill="#fff" opacity=".45"/>`; n++;
      } else if (/berr|grapes?\b|currant/.test(p)) {
        const x = o.opaque ? 88 : at(), y = ry - 4, c = /rasp|straw|currant/.test(p) ? '#C2263E' : '#3B2A5C';
        out.front += `<path d="M${x - 10} ${y + 12}L${x + 12} ${y - 14}" stroke="var(--gl-pick)" stroke-width="1.6" stroke-linecap="round"/><circle cx="${x - 3}" cy="${y + 3}" r="6" fill="${c}"/><circle cx="${x + 5}" cy="${y - 6}" r="6" fill="${c}"/><circle cx="${x - 5}" cy="${y + 1}" r="1.6" fill="#fff" opacity=".4"/>`; n++;
      } else if (/pineapple/.test(p)) {
        const x = at(), y = ry;
        out.front += `<path d="M${x - 2} ${y - 20}l-7 -13M${x + 1} ${y - 21}l0 -16M${x + 4} ${y - 20}l8 -12" stroke="#3E9A4C" stroke-width="3.4" stroke-linecap="round"/><path d="M${x - 12} ${y + 8}L${x + 1} ${y - 22}L${x + 14} ${y + 8}z" fill="#F2C037" stroke="#C98F1B" stroke-width="1.4" stroke-linejoin="round"/><path d="M${x - 5} ${y + 2}l4 -8M${x + 3} ${y + 2}l-3 -9" stroke="#C98F1B" stroke-width="1" opacity=".6"/>`; n++;
      } else if (/coffee bean|espresso bean/.test(p)) {
        out.front += [-9, 0, 9].map((dx, k) => `<g transform="rotate(${[-25, 10, 35][k]} ${100 + dx} ${fy + 2})"><ellipse cx="${100 + dx}" cy="${fy + 2}" rx="4.2" ry="2.8" fill="#4A2C17"/><path d="M${100 + dx - 3.4} ${fy + 2}h6.8" stroke="#2B180C" stroke-width=".8"/></g>`).join(''); n++;
      } else if (/nutmeg|cinnamon|cocoa|chocolate|grated|dust|pepper|bitters|paprika|matcha/.test(p) && !/stick/.test(p)) {
        const r = o.rand, w = s.hw ? s.hw(fy + 3) - 6 : (x2 - x1) / 2 - 10, c = /matcha/.test(p) ? '#6A8F2E' : /bitters/.test(p) ? '#8E2F1C' : '#6B4423';
        let dots = ''; for (let k = 0; k < 12; k++) dots += `<circle cx="${(100 + (r() * 2 - 1) * w * .8).toFixed(1)}" cy="${(fy + 1 + r() * 4).toFixed(1)}" r="${(0.7 + r() * .8).toFixed(1)}" fill="${c}"/>`;
        out.front += dots; n++;
      } else if (/cinnamon stick|vanilla|celery|lemongrass|sugarcane|cane/.test(p)) {
        const x = x2 - 14, c = /celery/.test(p) ? '#7FB45A' : /lemongrass|cane/.test(p) ? '#C9C77A' : '#8A5A33';
        out.back += `<path d="M${x - 8} ${fy + 26}L${x + 8} ${ry - 30}" stroke="${c}" stroke-width="${/celery/.test(p) ? 8 : 5}" stroke-linecap="round"/>` + (/celery/.test(p) ? `<path d="M${x + 8} ${ry - 30}c-10 -8 -12 -16 -6 -20M${x + 8} ${ry - 30}c8 -6 14 -6 16 -14" stroke="#4E9B4A" stroke-width="5" stroke-linecap="round" fill="none"/>` : ''); n++;
      } else if (/wheel|slice|round|half|moon|ribbon|coin|disc/.test(p) && !/peel|twist/.test(p)) {
        const [a, b] = fruitOf(p), x = at(), y = ry - 2, r = 14;
        let spokes = ''; for (let k = 0; k < 8; k++) { const t = k * Math.PI / 4; spokes += `M${x} ${y}L${(x + Math.cos(t) * (r - 3.5)).toFixed(1)} ${(y + Math.sin(t) * (r - 3.5)).toFixed(1)}`; }
        out.front += `<circle cx="${x}" cy="${y}" r="${r}" fill="${a}"/><circle cx="${x}" cy="${y}" r="${r - 3}" fill="${b}"/><path d="${spokes}" stroke="${mix(a, '#ffffff', .25)}" stroke-width="1.1" opacity=".85"/>`; n++;
      } else if (/wedge|shell|quarter/.test(p)) {
        const [a, b] = fruitOf(p, '#7DB53A', '#D6E8A4'), x = at(), y = ry - 3;
        out.front += `<g transform="rotate(${side > 0 ? 24 : -24} ${x} ${y})"><path d="M${x - 15} ${y}a15 15 0 0 0 30 0z" fill="${a}"/><path d="M${x - 11.500} ${y}a11.500 11.500 0 0 0 23 0z" fill="${b}"/><path d="M${x} ${y}v11M${x} ${y}l-7 8M${x} ${y}l7 8" stroke="${mix(a, '#ffffff', .3)}" stroke-width="1"/></g>`; n++;
      } else if (/peel|twist|zest|swath|expressed|orange|lemon|grapefruit|lime/.test(p)) {
        const [a] = fruitOf(p), dk = mix(a, '#000000', .14);
        if (o.stemmed || o.opaque) { const x = side > 0 ? x2 - 16 : x1 + 16, f = side; side = -side;
          out.front += `<path d="M${x} ${ry + 8}c${6 * f} -14 ${22 * f} -16 ${22 * f} -2c0 12 -${14 * f} 12 -${13 * f} 1c1 -8 ${12 * f} -8 ${14 * f} 2" stroke="${a}" stroke-width="5.5" fill="none" stroke-linecap="round"/><path d="M${x} ${ry + 8}c${6 * f} -14 ${22 * f} -16 ${22 * f} -2" stroke="${dk}" stroke-width="1" fill="none" opacity=".5"/>`;
        } else { const x = x2 - 12;
          out.front += `<path d="M${x - 34} ${fy + 20}C${x - 26} ${fy - 4} ${x - 4} ${ry - 8} ${x + 10} ${ry - 16}" stroke="${a}" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M${x - 33} ${fy + 17}C${x - 25} ${fy - 6} ${x - 4} ${ry - 10} ${x + 8} ${ry - 17}" stroke="${mix(a, '#ffffff', .45)}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".8"/>`; }
        n++;
      } else if (/flower|orchid|blossom|petal|rose/.test(p)) {
        const x = at(), y = ry - 6, c = /orchid/.test(p) ? '#B565C7' : '#E86A8A';
        let pet = ''; for (let k = 0; k < 5; k++) pet += `<ellipse cx="${x}" cy="${y - 7}" rx="4.4" ry="7" fill="${c}" transform="rotate(${k * 72} ${x} ${y})"/>`;
        out.front += pet + `<circle cx="${x}" cy="${y}" r="3" fill="#F6D24A"/>`; n++;
      } else if (/umbrella/.test(p)) {
        const x = x2 - 18, y = ry - 26;
        out.back += `<path d="M${x} ${y}L${x - 12} ${fy + 22}" stroke="var(--gl-pick)" stroke-width="1.6"/><path d="M${x - 22} ${y + 6}Q${x} ${y - 22} ${x + 22} ${y + 6}z" fill="#E4572E"/><path d="M${x - 22} ${y + 6}Q${x - 8} ${y - 4} ${x} ${y - 9}Q${x + 8} ${y - 4} ${x + 22} ${y + 6}" stroke="#fff" stroke-width="1" fill="none" opacity=".5"/>`; n++;
      }
    }
    return out;
  }

  function ice(kind, s, r, opaque) {
    const [x1, x2, ry] = s.rim, fy = s.fill;
    if (!kind || kind === 'none') return { inside: '', above: '' };
    if (opaque) {
      if (kind === 'crushed' || kind === 'pebble') { let m = ''; const w = (x2 - x1) / 2 - 6;
        for (let k = 0; k < 46; k++) { const a = r() * Math.PI, d = Math.sqrt(r()), x = 100 + Math.cos(a) * d * w, y = ry - Math.sin(a) * d * 20 + 2; m += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(3.2 + r() * 2.6).toFixed(1)}" class="gl-ice2"/>`; }
        return { inside: '', above: m }; }
      const n = kind === 'large cube' ? 1 : 3; let m = '';
      for (let k = 0; k < n; k++) { const sz = n === 1 ? 30 : 20, x = n === 1 ? 100 : 76 + k * 24, y = ry - sz * .42; m += `<rect x="${x - sz / 2}" y="${y - sz / 2}" width="${sz}" height="${sz}" rx="4" transform="rotate(${(r() * 30 - 15).toFixed(0)} ${x} ${y})" class="gl-ice2"/>`; }
      return { inside: '', above: m };
    }
    const hw = s.hw || (() => (x2 - x1) / 2 - 4);
    if (kind === 'large cube') { const sz = Math.min(46, hw(s.bot - 20) * 1.5), y = s.bot - sz / 2 - 3, a = (r() * 14 - 7).toFixed(0);
      return { inside: `<rect x="${100 - sz / 2}" y="${y - sz / 2}" width="${sz}" height="${sz}" rx="6" transform="rotate(${a} 100 ${y})" class="gl-ice"/><path d="M${100 - sz / 2 + 7} ${y - sz / 2 + 8}v${sz * .45}" transform="rotate(${a} 100 ${y})" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".55"/>`, above: '' }; }
    if (kind === 'cubes') { let m = ''; const sz = Math.max(13, Math.min(21, hw(fy + 10) * .8));
      let y = fy + sz * .1, row = 0;
      while (y < s.bot - sz * .3 && row < 7) { const w = hw(y + sz / 2) - 2, cnt = Math.max(1, Math.floor((w * 2) / (sz + 3)));
        for (let k = 0; k < cnt; k++) { const x = 100 - w + (w * 2) * ((k + .5) / cnt) + (r() * 5 - 2.5), yy = y + sz / 2 + (r() * 4 - 2); m += `<rect x="${(x - sz / 2).toFixed(1)}" y="${(yy - sz / 2).toFixed(1)}" width="${sz}" height="${sz}" rx="3.5" transform="rotate(${(r() * 44 - 22).toFixed(0)} ${x.toFixed(1)} ${yy.toFixed(1)})" class="gl-ice"/>`; }
        y += sz + 4; row++; }
      return { inside: m, above: '' }; }
    // crushed or pebble: speckle the drink and heap a little above the rim
    let m = '', top = ''; const rad = kind === 'pebble' ? 4.2 : 3.4;
    for (let y = fy + 2; y < s.bot - 2; y += rad * 2.1) { const w = hw(y) - 1; for (let x = 100 - w + rad; x < 100 + w; x += rad * 2.3) m += `<circle cx="${(x + r() * 3 - 1.5).toFixed(1)}" cy="${(y + r() * 3).toFixed(1)}" r="${(rad * (.75 + r() * .5)).toFixed(1)}" class="gl-ice"/>`; }
    const w = hw(ry) - 2;
    for (let k = 0; k < 26; k++) { const a = r() * Math.PI, d = Math.sqrt(r()), x = 100 + Math.cos(a) * d * w, y = fy + 2 - Math.sin(a) * d * (fy - ry + 9); top += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(rad * (.8 + r() * .5)).toFixed(1)}" class="gl-ice2"/>`; }
    return { inside: m, above: top };
  }

  function vessel(kind, s, color, r) {
    const [x1, x2, ry] = s.rim, id = 'gv' + (++uid);
    const pal = { copper: ['#9A5630', '#E2A06E', '#B86E3F', '#7C4223'], silver: ['#98A6AD', '#F1F5F6', '#C5D0D5', '#7E8C93'], tiki: [['#6E4A2E', '#A8754A', '#8B5E3C', '#4A2F1B'], ['#1F6F78', '#49A6AE', '#2F8A93', '#134B52'], ['#5C6B2E', '#93A555', '#778A3C', '#3D481C']][Math.floor(r() * 3)] }[kind];
    let s2 = `<defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="${pal[0]}"/><stop offset=".3" stop-color="${pal[1]}"/><stop offset=".62" stop-color="${pal[2]}"/><stop offset="1" stop-color="${pal[3]}"/></linearGradient></defs>`;
    if (s.handle) s2 += `<path d="${s.handle}" fill="none" stroke="${pal[2]}" stroke-width="8" stroke-linecap="round"/><path d="${s.handle}" fill="none" stroke="${pal[1]}" stroke-width="2" stroke-linecap="round" opacity=".7"/>`;
    s2 += `<path d="${s.body}" fill="url(#${id})"/>`;
    if (kind === 'copper') s2 += `<path d="M${x1 + 1} ${ry + 9}H${x2 - 1}" stroke="${pal[3]}" stroke-width="1.2" opacity=".5"/><path d="M${x1 + 4} 164H${x2 - 4}" stroke="${pal[3]}" stroke-width="1.2" opacity=".45"/>`;
    if (kind === 'silver') { s2 += `<path d="M${x1 + 1} ${ry + 8}H${x2 - 1}M${x1 + 1.500} ${ry + 12}H${x2 - 1.500}M70 166H130M70.500 170H129.500" stroke="${pal[3]}" stroke-width="1.1" opacity=".55"/>`;
      for (let k = 0; k < 16; k++) s2 += `<circle cx="${(72 + r() * 56).toFixed(1)}" cy="${(106 + r() * 52).toFixed(1)}" r="${(1 + r() * 1.6).toFixed(1)}" fill="#fff" opacity=".55"/>`; }
    if (kind === 'tiki') s2 += `<g fill="none" stroke="${pal[3]}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M76 92l14 5M124 92l-14 5"/><path d="M78 104h12M110 104h12"/><path d="M100 104v16l-6 5h12"/><path d="M80 142h40v14H80zM90 142v14M100 142v14M110 142v14"/><path d="M70 76h60M72 168h56" stroke-width="2" opacity=".7"/></g>`;
    // the opening, with the drink showing
    s2 += `<ellipse cx="100" cy="${ry}" rx="${(x2 - x1) / 2}" ry="7" fill="${pal[3]}"/><ellipse cx="100" cy="${ry + .5}" rx="${(x2 - x1) / 2 - 3}" ry="5" fill="${color}"/><ellipse cx="100" cy="${ry}" rx="${(x2 - x1) / 2}" ry="7" fill="none" stroke="${pal[1]}" stroke-width="1.6"/>`;
    return s2;
  }

  /* d: {id, glass, color, ice, garnish, foam, cream, fizz, family} */
  function svg(d, cls = '') {
    const s = G[d.glass] || G.rocks, r = rng(d.id || d.name || 'x'), id = 'gc' + (++uid), color = /^#[0-9a-f]{6}$/i.test(d.color || '') ? d.color : '#D9A441';
    const [x1, x2, ry] = s.rim, stemmed = ['coupe', 'martini', 'nick-and-nora', 'wine', 'flute'].includes(d.glass);
    const crushed = d.ice === 'crushed' || d.ice === 'pebble';
    const g = garnishes(d.garnish, s, { opaque: !!s.opaque, stemmed, rand: r });
    const ic = ice(d.ice, s, r, !!s.opaque);
    const straw = crushed || ['hurricane', 'tiki'].includes(d.glass) || (d.family === 'tiki' && !stemmed);
    const sx = s.opaque ? 100 - 14 : x1 + (x2 - x1) * .34;
    const strawSvg = straw ? `<path d="M${sx + 6} ${s.opaque ? ry + 2 : Math.min(s.bot - 6, s.fill + 60)}L${sx - 12} ${ry - 34}" stroke="var(--gl-straw)" stroke-width="5" stroke-linecap="round"/><path d="M${sx + 6} ${s.opaque ? ry + 2 : Math.min(s.bot - 6, s.fill + 60)}L${sx - 12} ${ry - 34}" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="5 7" opacity=".75"/>` : '';
    const steam = d.family === 'hot' ? `<path d="M88 ${ry - 10}c-6 -8 6 -12 0 -22M102 ${ry - 14}c-6 -8 6 -12 0 -22M116 ${ry - 10}c-6 -8 6 -12 0 -22" class="gl-steam"/>` : '';
    let body;
    if (s.opaque) {
      body = `${g.back}${vessel(s.opaque, s, color, r)}${ic.above}${strawSvg}${g.front}`;
    } else {
      const top = mix(color, '#ffffff', lum(color) > .75 ? .1 : .22), deep = mix(color, '#000000', .16);
      const band = d.cream ? 12 : d.foam ? 7 : 0;
      let bub = '';
      if (d.fizz) for (let k = 0; k < 11; k++) { const y = s.fill + 8 + r() * (s.bot - s.fill - 14), w = (s.hw ? s.hw(y) : 20) - 5; bub += `<circle cx="${(100 + (r() * 2 - 1) * Math.max(2, w)).toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.2 + r() * 1.6).toFixed(1)}" class="gl-bub"/>`; }
      body = `<defs><clipPath id="${id}"><path d="${s.bowl}"/></clipPath><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${deep}"/></linearGradient></defs>
      <path d="${s.bowl}" class="gl-f"/>${g.back}
      <g clip-path="url(#${id})"><rect x="20" y="${s.fill}" width="160" height="${180 - s.fill}" fill="url(#${id}g)"/>${ic.inside}${bub}
        ${band ? `<rect x="20" y="${s.fill}" width="160" height="${band}" fill="${d.cream ? '#FBF6EA' : '#FFFBF2'}" opacity=".95"/>` : `<rect x="20" y="${s.fill}" width="160" height="2.4" fill="#fff" opacity=".35"/>`}
        <rect x="20" y="${s.fill}" width="${100 - 20 - (s.hw ? s.hw(s.fill + 20) : 30) + 9}" height="160" fill="#fff" opacity=".1"/></g>
      ${ic.above}${strawSvg}${s.out}${s.shine ? `<path d="${s.shine}" class="gl-sh"/>` : ''}${g.rim}${g.front}`;
    }
    return `<svg class="gl ${cls}" viewBox="0 0 320 200" role="img" aria-label="${String(d.name || 'Drink').replace(/"/g, '&quot;')}, drawn in a ${String(d.glass || 'glass').replace(/-/g, ' ')}" preserveAspectRatio="xMidYMid meet"><g transform="translate(160 184) scale(${SCALE[d.glass] || 1}) translate(-100 -180)"><ellipse cx="100" cy="180" rx="${s.opaque ? 50 : stemmed || d.glass === 'hurricane' ? 40 : (x2 - x1) / 2 + 6}" ry="5" class="gl-shadow"/>${steam}${body}</g></svg>`;
  }
  return { svg, kinds: Object.keys(G), mix };
})();
if (typeof module !== 'undefined') module.exports = Glass;
