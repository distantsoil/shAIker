'use strict';
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (p, body) => {
  const r = await fetch('/api/' + p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  if (!r.ok) throw new Error(r.status >= 500 ? 'shAIker had a problem on the server' : r.status === 404 ? 'That page or drink no longer exists' : `shAIker said no (${r.status})`);
  return r.json();
};
window.addEventListener('unhandledrejection', (e) => { e.preventDefault(); toast(/fetch|network|load failed/i.test(String(e.reason && e.reason.message)) ? "Couldn't reach shAIker. Check the connection and try again." : `That didn't work: ${(e.reason && e.reason.message) || 'unknown error'}`); });
const S = { q: '', show: sessionStorage.getItem('show') || '', base: '', family: '', strength: '', mode: '', serv: 1, batchN: 8, party: new Set(), cfg: null };
const X = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';
const SWAP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>';
const LOGO = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 32 32" aria-hidden="true">${MARK}</svg>`;
const MARK = '<rect x="1" y="1" width="30" height="30" rx="8.5" fill="#0E5A64"/><g transform="rotate(-20 16 16)" fill="none" stroke="#F3F1EA" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="M13.800 5.500h4.400v2.700h-4.400z"/><path d="M11.300 12.200l1.700-4h6l1.700 4z"/><path d="M11.300 12.200h9.400l-1.300 11.600a1.600 1.600 0 0 1-1.600 1.400h-3.600a1.600 1.600 0 0 1-1.600-1.400z"/></g><path d="M11.100 17.300l8.800-3.200" stroke="#EBA43C" stroke-width="2.300" stroke-linecap="round"/><circle cx="25" cy="8.300" r="1.700" fill="#EBA43C"/><circle cx="26.300" cy="13.300" r="1" fill="#EBA43C"/>';
const NAME = 'sh<span class="ai">AI</span>ker';
const ago = (iso) => { if (!iso) return ''; const d = (Date.now() - new Date(iso)) / 60000; return d < 1 ? 'just now' : d < 60 ? `${Math.round(d)} min ago` : new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }); };
const savedNote = (stamp) => `<p class="saved small">${CHECK.replace('16" height="16', '14" height="14')} Saved automatically and shared with everyone in the house${stamp && +stamp ? ` · last change ${ago(new Date(+stamp * 1000).toISOString())}` : ''}</p>`;
function toast(m, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(m)}</span>` + (action ? (action.fn ? ` <button type="button" class="tact">${esc(action.label)}</button>` : ` <a href="${action.href}" class="tact">${esc(action.label)}</a>`) : '');
  t.classList.add('show'); t.classList.toggle('act', !!action);
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), action ? (action.fn ? 8000 : 5000) : 1800);
  if (action) t.querySelector('.tact').onclick = () => { t.classList.remove('show'); if (action.fn) action.fn(); };
}
// One-tap changes that remove or move things get an Undo in the toast (the server keeps a snapshot).
async function undoable(msg, fn) {
  const { token } = await api('snap', {});
  const r = await fn();
  toast(msg, { label: 'Undo', fn: async () => { const u = await api('undo', { token }); await refreshParty(); await route(); toast(u.ok ? 'Undone' : u.error); } });
  return r;
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
const cap = (s) => String(s || '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
function seg(name, opts, cur, attr = '') {
  return `<div class="seg" role="group" aria-label="${esc(name)}" ${attr}>` + opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${esc(l)}</button>`).join('') + '</div>';
}
const onSeg = (el, fn) => { if (el) el.onclick = (e) => { const b = e.target.closest('button[data-v]'); if (b) fn(b.dataset.v, b); }; };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const dayLabel = (s) => { if (!s) return ''; const d = new Date(s + 'T12:00'); return s === today() ? 'today' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };
const confirmBox = (m) => window.confirm(m);

async function loadCfg() { S.cfg = await api('settings'); return S.cfg; }
async function refreshParty() {
  try { const s = await api('stamp'); const el = $('#party-count'); if (el) { el.hidden = !s.party; el.textContent = s.party; el.setAttribute('aria-label', `${s.party} drinks picked`); } lastStamp = s.stamp; } catch (e) {}
}

// ---------- amounts and units ----------
const U = () => (S.cfg && S.cfg.units) || 'oz';
const FR = [[0, ''], [0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.375, '⅜'], [0.5, '½'], [0.625, '⅝'], [2 / 3, '⅔'], [0.75, '¾'], [0.875, '⅞'], [1, '']];
const asFrac = (n) => { let w = Math.floor(n + 1e-9); const f = n - w; let best = FR[0]; for (const x of FR) if (Math.abs(x[0] - f) < Math.abs(best[0] - f)) best = x; if (best[0] === 1) { w += 1; best = FR[0]; } return (w ? w : '') + best[1] || '0'; };
const fmtN = (n) => { if (!isFinite(n)) return ''; if (n >= 100) return Math.round(n).toLocaleString(); if (n >= 10) return String(Math.round(n * 10) / 10); return String(Math.round(n * 100) / 100); };
const WORD = { dash: ['dash', 'dashes'], barspoon: ['barspoon', 'barspoons'], tsp: ['tsp', 'tsp'], tbsp: ['tbsp', 'tbsp'], drop: ['drop', 'drops'], leaf: ['leaf', 'leaves'], sprig: ['sprig', 'sprigs'], slice: ['slice', 'slices'], wedge: ['wedge', 'wedges'], splash: ['splash', 'splashes'], cup: ['cup', 'cups'], scoop: ['scoop', 'scoops'], piece: ['', ''] };
function vol(ml, u = U()) {
  if (u === 'oz') { const oz = ml / 30; return oz >= 12 ? `${fmtN(Math.round(oz * 2) / 2)} oz` : `${asFrac(oz >= 3 ? Math.round(oz * 4) / 4 : Math.round(oz * 24) / 24)} oz`; }
  if (ml >= 1000) return `${fmtN(Math.round(ml / 10) / 100)} l`;
  if (u === 'cl') return `${fmtN(Math.round(ml / 2.5) * 0.25)} cl`;
  return `${fmtN(ml < 60 ? Math.round(ml / 2.5) * 2.5 : Math.round(ml / 5) * 5)} ml`;
}
/* One ingredient amount in the household's units, scaled by k. */
function amt(i, k = 1) {
  if (i.unit === 'top') return 'Top';
  if (i.amount == null) return '';
  if (i.unit === 'oz' || i.unit === 'ml') return vol(i.amount * (i.unit === 'oz' ? 30 : 1) * k);
  if (i.unit === 'cup' && U() !== 'oz') return vol(i.amount * 240 * k);
  const n = i.amount * k, w = WORD[i.unit] || [i.unit, i.unit + 's'];
  const num = ['leaf', 'sprig', 'slice', 'wedge', 'piece', 'drop', 'dash'].includes(i.unit) && n >= 3 ? String(Math.round(n)) : asFrac(Math.round(n * 8) / 8);
  return `${num} ${n > 1 ? w[1] : w[0]}`.trim();
}

// ---------- shared drink bits ----------
const TIER = [['now', 'Can make now'], ['swap', 'With a swap'], ['one', 'One bottle away'], ['', '']];
const STRENGTH = { none: 'Zero-proof', light: 'Light', medium: 'Medium', strong: 'Strong' };
const art = (d, cls = '') => d.image ? `<img src="${esc(d.image)}" alt="" loading="lazy">` : `<span class="art ${cls}" style="--c:${esc(d.color)}">${Glass.svg(d)}</span>`;
const HEART = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.500s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.600a4.300 4.300 0 0 1 7.500 2.700c0 5.600-7.500 10.200-7.500 10.200z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>';
const heart = (id, on, title, cls = '') => `<button type="button" class="heart ${cls}" data-fav="${esc(id)}" aria-pressed="${!!on}" aria-label="${on ? 'Remove from favorites' : 'Add to favorites'}: ${esc(title)}">${HEART}</button>`;
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-fav]');
  if (!b) return;
  e.preventDefault();
  const on = b.getAttribute('aria-pressed') !== 'true';
  await api('fav', { id: b.dataset.fav, on });
  document.querySelectorAll(`[data-fav="${CSS.escape(b.dataset.fav)}"]`).forEach((x) => { x.setAttribute('aria-pressed', on); x.setAttribute('aria-label', x.getAttribute('aria-label').replace(/^(Remove from|Add to)/, on ? 'Remove from' : 'Add to')); });
  if (S.cards) { const c = S.cards.find((x) => x.id === b.dataset.fav); if (c) c.fav = on; }
  toast(on ? 'Added to favorites' : 'Removed from favorites');
});
function partyBtn(id, cls = '') {
  const on = S.party.has(id);
  return `<button type="button" class="btn sm ${on ? 'planned' : 'outline'} ${cls}" data-party="${esc(id)}" aria-pressed="${on}">${on ? CHECK + ' On the party list' : '+ Party list'}</button>`;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-party]');
  if (!b) return;
  e.preventDefault();
  const id = b.dataset.party, on = !S.party.has(id);
  if (on) { await api('party', { add: id }); S.party.add(id); toast('Added to the party list', { href: '#/party', label: 'Open list' }); }
  else { await undoable('Taken off the party list', () => api('party', { remove: id })); S.party.delete(id); }
  document.querySelectorAll(`[data-party="${CSS.escape(id)}"]`).forEach((x) => { x.outerHTML = partyBtn(id, x.classList.contains('wide') ? 'wide' : ''); });
  refreshParty();
});
function needLine(c) {
  if (c.tier === 0) return '<span class="ok">You have everything</span>';
  const sw = c.swaps.map((s) => s.kind === 'make' ? `make ${s.need.toLowerCase()}` : `${s.use} for ${s.need.toLowerCase()}`);
  if (c.tier === 1) return `<span class="swapl">${SWAP} ${esc(cap(sw.slice(0, 2).join(', ')))}${sw.length > 2 ? ` +${sw.length - 2}` : ''}</span>`;
  return `Need: ${esc(c.missing.slice(0, 3).join(', '))}${c.missing.length > 3 ? ` +${c.missing.length - 3}` : ''}`;
}
function drinkCard(c) {
  const t = TIER[c.tier];
  return `<article class="rc">
    <a class="ph" href="#/d/${esc(c.id)}" tabindex="-1" aria-hidden="true">${art(c)}</a>
    ${t[0] ? `<span class="tier ${t[0]}">${t[1]}</span>` : ''}
    ${heart(c.id, c.fav, c.name, 'onph')}
    <div class="bd">
      <h2 class="rct"><a href="#/d/${esc(c.id)}">${esc(c.name)}</a></h2>
      <div class="sub">${esc(cap(c.family))}${c.strength === 'none' ? ' · zero-proof' : c.base.length ? ' · ' + esc(c.base.slice(0, 2).join(', ')) : ''}${c.mine ? ' · yours' : ''}</div>
      <div class="meta"><span>Have ${c.have} of ${c.total}</span><span>${c.made ? `made ${c.made}×` : c.serves > 1 ? `serves ${c.serves}` : esc(STRENGTH[c.strength] || '')}</span></div>
      <div class="bar" aria-hidden="true"><i style="width:${c.total ? Math.round(100 * c.have / c.total) : 0}%"></i></div>
      <div class="need">${needLine(c)}</div>
      <div class="act">${partyBtn(c.id)}</div>
    </div></article>`;
}

// ---------- cocktails (home) ----------
async function browse() {
  const d = await api('drinks');
  S.cards = d.drinks; S.party = new Set(d.party);
  const strengths = [['', 'Any'], ['none', 'Zero-proof'], ['light', 'Light'], ['medium', 'Medium'], ['strong', 'Strong']];
  app.innerHTML = `
  <section class="hero">
    <div class="hero-top">
      <div><h1>What are we drinking?</h1>
      <p class="muted" style="margin:6px 0 0;max-width:62ch">${d.bar_count ? `Ranked by what your bar can make. ${plural(d.bar_count, 'item')} in the <a href="#/bar">bar</a>.` : 'Tell shAIker what bottles you own on the <a href="#/bar">Bar</a> page and it ranks every drink by what you can make.'}</p></div>
      <a class="btn" href="#/add">Add a drink</a>
      <form id="qf" role="search" class="sr" style="flex:1 1 280px;max-width:420px;margin:0"><label><span class="small muted">Search drinks, ingredients, tags</span>
        <input id="q" class="text" type="search" enterkeyhint="search" value="${esc(S.q)}" placeholder="e.g. negroni, mezcal, bitter" autocomplete="off"></label></form>
    </div>
  </section>
  <div class="filters">
    <label class="fsel"><span class="lbl">Base</span><select id="f-base" class="text sel"><option value="">Any spirit</option>${d.bases.map((b) => `<option value="${esc(b.id)}" ${S.base === b.id ? 'selected' : ''}>${esc(b.name)} (${b.n})</option>`).join('')}</select></label>
    <label class="fsel"><span class="lbl">Family</span><select id="f-fam" class="text sel"><option value="">Any style</option>${d.families.map((f) => `<option value="${esc(f.id)}" ${S.family === f.id ? 'selected' : ''}>${esc(cap(f.id))} (${f.n})</option>`).join('')}</select></label>
    <span class="fsel"><span class="lbl">Strength</span>${seg('Strength', strengths, S.strength, 'id="f-str"')}</span>
    <span class="fsel"><span class="lbl">Show</span>${seg('Show', [['', 'All'], ['can', 'Can make'], ['fav', 'Favorites'], ['mine', 'Mine']], S.show, 'id="f-show"')}</span>
    <span class="small muted" id="f-count" aria-live="polite"></span>
  </div>
  <div id="results"></div>`;
  const draw = () => {
    const q = S.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const rs = S.cards.filter((c) => (!S.base || c.base.includes(S.base)) && (!S.family || c.family === S.family) && (!S.strength || c.strength === S.strength)
      && (S.show !== 'can' || c.tier <= 1) && (S.show !== 'fav' || c.fav) && (S.show !== 'mine' || c.mine)
      && (!q.length || q.every((w) => (c.hay || (c.hay = [c.name, c.aka.join(' '), c.family, c.tags.join(' '), c.needs.join(' '), c.description, c.garnish, c.glass].join(' ').toLowerCase())).includes(w))));
    $('#f-count').textContent = rs.length === S.cards.length ? plural(rs.length, 'drink') : `${rs.length} of ${S.cards.length}`;
    const heads = ['You can make these now', 'With a swap from your bar', 'One bottle away', d.bar_count ? 'Everything else' : 'All drinks'];
    const subs = ['Everything is in your bar.', 'You own a good stand-in for what is missing.', 'Buy one thing and these open up.', ''];
    // Drinks holding the words as one phrase (a name, tag or ingredient such as "dry vermouth") come first in each group.
    const ph = q.join(' '), near = (c) => !!ph && [c.name, ...c.aka, ...c.tags, ...c.needs].some((x) => String(x).toLowerCase().includes(ph));
    const groups = [0, 1, 2, 3].map((t) => rs.filter((c) => c.tier === t).sort((a, b) => near(b) - near(a)));
    $('#results').innerHTML = rs.length ? groups.map((g, t) => g.length ? `<section class="tiersec"><div class="tierhead"><h2>${heads[t]} <span class="muted small">${g.length}</span></h2>${subs[t] ? `<p class="small muted">${subs[t]}</p>` : ''}</div><div class="grid">${g.map(drinkCard).join('')}</div></section>` : '').join('')
      : `<p class="empty">Nothing matches. Try a different search or filter${S.show === 'can' ? ', or add more bottles to the <a href="#/bar">bar</a>' : ''}.</p>`;
  };
  draw();
  $('#f-base').onchange = (e) => { S.base = e.target.value; draw(); };
  $('#f-fam').onchange = (e) => { S.family = e.target.value; draw(); };
  const press = (el, v) => el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.v === v));
  onSeg($('#f-str'), (v) => { S.strength = v; press($('#f-str'), v); draw(); });
  onSeg($('#f-show'), (v) => { S.show = v; sessionStorage.setItem('show', v); press($('#f-show'), v); draw(); });
  const q = $('#q');
  q.oninput = () => { clearTimeout(browse.h); browse.h = setTimeout(() => { S.q = q.value; draw(); }, 120); };
  // The keyboard's Search key runs the search, closes the keyboard and shows the results it was hiding.
  $('#qf').onsubmit = (e) => { e.preventDefault(); clearTimeout(browse.h); S.q = q.value; draw(); q.blur(); $('.filters')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
}

// ---------- drink ----------
const WATER_METHODS = ['stir', 'shake', 'throw', 'muddle-shake'];
const ICE = { cubes: 'ice cubes', 'large cube': 'a large cube', crushed: 'crushed ice', pebble: 'pebble ice' };
const VERB = { stir: 'stirring', shake: 'shaking', build: 'building', blend: 'blending', swizzle: 'swizzling', throw: 'throwing', 'muddle-shake': 'shaking', layer: 'layering' };
function batchPlan(r, n) {
  /* A party batch: everything scaled, bubbly things left for the glass, and the water that ice would have added. */
  const hold = r.ingredients.filter((i) => i.unit === 'top' || /egg|cream|soda|sparkling|champagne|prosecco|tonic|ginger beer|ginger ale|cola|beer/.test(i.id) && i.type !== 'liqueur' && i.type !== 'spirit');
  const mixed = r.ingredients.filter((i) => !hold.includes(i) && i.status !== 'optional' || (i.status === 'optional' && !hold.includes(i) && i.ml > 0));
  const ml = mixed.reduce((s, i) => s + i.ml, 0) * n;
  const pct = WATER_METHODS.includes(r.method) ? r.stats.dilution : 0;
  const water = ml * pct;
  return { hold, mixed, ml, pct, water, total: ml + water, pour: (ml + water) / n };
}
const statusDot = (st) => st === 'have' || st === 'same' || st === 'assumed' ? `<span class="dot on" title="In your bar">${''}</span>` : st === 'swap' || st === 'make' ? `<span class="dot sw" title="You have a stand-in">${SWAP}</span>` : st === 'optional' ? '<span class="dot opt" title="Optional"></span>' : '<span class="dot" title="Not in your bar"></span>';
function ingRow(i, k) {
  const q = amt(i, k);
  let extra = '';
  if (i.status === 'swap') extra = `<span class="subline sw">No ${esc(i.name)}? Use your <strong>${esc(i.sub.name.toLowerCase())}</strong>${i.sub.note ? `: ${esc(i.sub.note.replace(/^./, (c) => c.toLowerCase()))}` : '.'}</span>`;
  else if (i.status === 'same') extra = `<span class="subline">Your ${esc(i.sub.name.toLowerCase())} works the same here.</span>`;
  else if (i.status === 'make') extra = `<span class="subline sw">You can make it: <a href="#/s/${esc(i.sub.syrup)}">${esc(i.sub.name)} recipe</a></span>`;
  else if (i.status === 'missing') extra = `<span class="subline miss">Not in your bar. ${i.others.length ? `Would also work: ${esc(i.others.map((o) => o.name.toLowerCase()).join(', '))}. ` : ''}${i.homemade ? `<a href="#/s/${esc(i.homemade)}">Make it yourself</a> · ` : ''}<button type="button" class="skipbtn" data-have="${esc(i.id)}">I have this</button></span>`;
  else if (i.homemade && i.status === 'have') extra = `<span class="subline"><a href="#/s/${esc(i.homemade)}">House recipe</a></span>`;
  return `<li class="${i.status}">${statusDot(i.status)}<span class="inm"><span><span class="q">${esc(q)}</span> ${esc(i.name)}${i.note ? ` <span class="muted small">${esc(i.note)}</span>` : ''}</span>${extra}</span></li>`;
}
async function drinkPage(id) {
  const [r] = await Promise.all([api('drink/' + encodeURIComponent(id)), S.cfg ? null : loadCfg()]);
  S.party = r.in_party ? S.party.add(r.id) : (S.party.delete(r.id), S.party);
  const bowl = r.serves > 1;
  const isBatch = S.mode === 'batch' && !bowl;
  const k = bowl ? (S.bowl || 1) : isBatch ? S.batchN : S.serv;
  const bp = isBatch ? batchPlan(r, S.batchN) : null;
  const st = r.stats;
  const facts = [['Glass', cap(r.glass)], ['Method', cap(r.method)], ['Ice', cap(r.ice)], ['Strength', STRENGTH[r.strength] || '']].concat(bowl ? [['Serves', 'about ' + r.serves]] : []);
  const t = TIER[r.tier];
  const ingList = isBatch
    ? `<ul>${bp.mixed.map((i) => ingRow(i, k)).join('')}
        ${bp.water ? `<li class="waterrow"><span class="dot on"></span><span class="inm"><span><span class="q">${esc(vol(bp.water))}</span> Water</span><span class="subline">Stands in for the ice melt from ${r.method === 'stir' ? 'stirring' : 'shaking'} (about ${Math.round(bp.pct * 100)}%).</span></span></li>` : ''}</ul>
      ${bp.hold.length ? `<h3 class="aisle">Add to each glass</h3><ul>${bp.hold.map((i) => ingRow(i, 1)).join('')}</ul>` : ''}
      <div class="notes small" style="margin-top:12px"><strong>${esc(vol(bp.total))} in the jug</strong> for ${plural(S.batchN, 'drink')}. Chill it well, then pour <strong>${esc(vol(bp.pour))}</strong> per glass${r.ice !== 'none' ? ` over ${ICE[r.ice]}` : ''}${bp.hold.length ? `, then add ${esc(bp.hold.map((i) => i.name.toLowerCase()).join(' and '))}` : ''}.${bp.water ? '' : ' This one is built over ice in the glass, so no water is added.'}${r.ingredients.some((i) => /juice/.test(i.id)) ? ' Add fresh citrus on the day.' : ''}</div>`
    : `<ul>${r.ingredients.map((i) => ingRow(i, k)).join('')}</ul>`;
  app.innerHTML = `
  <a href="#/" class="small" style="text-decoration:none">← All cocktails</a>
  <section class="rtop">
    <div class="img${r.image ? '' : ' drawn'}" ${r.image ? '' : `style="--c:${esc(r.color)}"`}>${r.image ? `<img src="${esc(r.image)}" alt="${esc(r.name)}">` : Glass.svg(r)}</div>
    <div class="info">
      <div class="row" style="gap:8px">${t[0] ? `<span class="tier ${t[0]} inline">${t[1]}</span>` : `<span class="tier none inline">${plural(r.missing.length, 'thing')} to buy</span>`}${r.mine ? '<span class="pill">Your recipe</span>' : ''}${r.made ? `<span class="pill">Made ${r.made}×</span>` : ''}</div>
      <h1>${esc(r.name)}</h1>
      ${r.aka.length ? `<p class="muted small" style="margin:-8px 0 0">Also called ${esc(r.aka.join(', '))}</p>` : ''}
      ${r.description ? `<p style="margin:0;max-width:60ch;font-size:17px">${esc(r.description)}</p>` : ''}
      <dl class="facts">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}<div><dt>In the glass</dt><dd>${st.abv ? `about ${Math.round(st.abv)}% ABV` : 'no alcohol'}</dd></div></dl>
      <div class="row"><a class="btn primary" href="#/make/${esc(r.id)}">Make it</a>${partyBtn(r.id, 'wide')}${heart(r.id, r.fav, r.name)}
        <button type="button" class="btn sm" data-made="${esc(r.id)}" data-title="${esc(r.name)}">Made it</button></div>
    </div>
  </section>
  <div class="cols">
    <aside class="ing panel">
      <div class="row" style="justify-content:space-between;margin-bottom:10px"><h2>Ingredients</h2>${seg('Units', [['oz', 'oz'], ['ml', 'ml'], ['cl', 'cl']], U(), 'id="d-units"')}</div>
      <div class="row" style="margin-bottom:6px">${bowl ? `<span class="small muted">Makes</span>${seg('How much to make', [['0.5', `Half (${Math.round(r.serves / 2)})`], ['1', `${r.serves} servings`], ['2', `Double (${r.serves * 2})`]], S.bowl || 1, 'id="d-bowl"')}` : `<span class="small muted">Drinks</span>${seg('How many drinks', [['1', '1'], ['2', '2'], ['4', '4'], ['8', '8'], ['batch', 'Batch']], isBatch ? 'batch' : S.serv, 'id="d-serv"')}`}</div>
      ${isBatch ? `<label class="row small" style="margin:8px 0">Batch for a party of <input id="d-bn" class="amt" type="number" min="2" max="200" value="${S.batchN}" style="width:76px"> drinks</label>` : ''}
      ${ingList}
      <p class="small muted" style="margin:12px 0 0">${r.have} of ${r.total} in your bar${r.swaps.length ? `, ${plural(r.swaps.length, 'swap')}` : ''}. <a href="#/bar">Edit the bar</a></p>
    </aside>
    <div class="steps">
      <section class="panel stack"><h2>Method</h2>
        <ol class="mlist">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('') || '<li>Combine everything and serve.</li>'}</ol>
        ${r.garnish ? `<p style="margin:0"><strong>Garnish:</strong> ${esc(r.garnish)}</p>` : ''}</section>
      <section class="panel stack"><h2>In the glass</h2>
        <div class="statrow"><div><strong>${esc(vol(st.volume_ml))}</strong><span class="small muted">${bowl ? 'per serving' : `after ${VERB[r.method] || 'mixing'}`}</span></div>
          <div><strong>${st.abv ? fmtN(st.abv) + '%' : '0%'}</strong><span class="small muted">alcohol by volume</span></div>
          <div><strong>${st.standard_drinks ? fmtN(st.standard_drinks) : '0'}</strong><span class="small muted">US standard drinks${bowl ? ' per serving' : ''}</span></div></div>
        <p class="small muted" style="margin:0">Estimates. ${st.water_ml ? `About ${esc(vol(st.water_ml))} of that is water from the ice. ` : ''}Bottle strengths vary. <a href="#/measure">Work out your own</a></p></section>
      ${r.log.length ? `<section class="panel stack"><h2>When you made it</h2><ul class="loglist">${r.log.map((l) => `<li><span>${esc(dayLabel(l.date))}</span><span>${l.rating > 0 ? 'Loved it' : l.rating < 0 ? 'Not for us' : 'Fine'}${l.who ? ` · ${esc(l.who)}` : ''}</span><span class="muted">${esc(l.note || '')}</span></li>`).join('')}</ul></section>` : ''}
      ${r.similar.length ? `<section class="stack"><h2>More ${esc(cap(r.family).toLowerCase())} drinks</h2><div class="rel">${r.similar.map((x) => `<a href="#/d/${esc(x.id)}"><strong>${esc(x.name)}</strong><span class="small ${x.tier <= 1 ? 'ok' : 'muted'}">${x.tier === 0 ? 'Can make now' : x.tier === 1 ? 'With a swap' : `Need: ${esc(x.missing.slice(0, 2).join(', '))}${x.missing.length > 2 ? ' +' + (x.missing.length - 2) : ''}`}</span></a>`).join('')}</div></section>` : ''}
      ${r.sources.length ? `<p class="small muted" style="margin:0">Spec checked against: ${r.sources.map((s, n) => /^https?:\/\//.test(s) ? `<a href="${esc(s)}" target="_blank" rel="noopener">${esc((s.match(/^https?:\/\/(?:www\.)?([^/]+)/) || [])[1] || 'source ' + (n + 1))}</a>` : esc(s)).join(', ')}</p>` : ''}
      ${r.mine ? `<div class="row"><button type="button" class="btn sm" id="d-del">Delete this drink</button></div>` : ''}
    </div>
  </div>`;
  onSeg($('#d-units'), async (v) => { await api('settings', { units: v }); S.cfg.units = v; drinkPage(id); });
  onSeg($('#d-bowl'), (v) => { S.bowl = +v; drinkPage(id); });
  onSeg($('#d-serv'), (v) => { if (v === 'batch') S.mode = 'batch'; else { S.mode = ''; S.serv = +v; } drinkPage(id); });
  if ($('#d-bn')) $('#d-bn').onchange = (e) => { S.batchN = Math.max(2, Math.min(200, +e.target.value || 8)); drinkPage(id); };
  app.querySelectorAll('[data-have]').forEach((b) => b.onclick = async () => { await api('bar', { add: [b.dataset.have], exact: true }); toast('Added to your bar', { href: '#/bar', label: 'Bar' }); drinkPage(id); });
  if ($('#d-del')) $('#d-del').onclick = async () => { if (!confirmBox(`Delete ${r.name}? This can't be undone.`)) return; const x = await api(`drink/${encodeURIComponent(id)}/delete`, {}); if (x.ok) { toast('Deleted'); location.hash = '#/'; } else toast(x.error); };
}

// ---------- made-it dialog ----------
function madeDialog(id, title, after) {
  const d = document.createElement('dialog');
  d.className = 'dlg';
  const ppl = ((S.cfg && S.cfg.people) || '').split(',').map((n) => n.trim()).filter(Boolean);
  d.innerHTML = `<form method="dialog" class="stack">
    <h2>You made ${esc(title)}</h2>
    <fieldset class="stack" style="border:0;padding:0;margin:0"><legend class="small muted" style="margin-bottom:6px">How was it?</legend>
      <div class="seg" role="radiogroup" aria-label="Rating">
        <label><input type="radio" name="r" value="1"> Loved it</label><label><input type="radio" name="r" value="0" checked> Fine</label><label><input type="radio" name="r" value="-1"> Not for us</label></div></fieldset>
    ${ppl.length ? `<label class="small">Who's rating <select name="who" class="text sel"><option>Everyone</option>${ppl.map((n) => `<option>${esc(n)}</option>`).join('')}</select></label>` : '<input type="hidden" name="who" value="">'}
    <label class="small stack" style="gap:4px">Note (optional)<input name="note" class="text" placeholder="A touch less syrup next time"></label>
    <div class="row"><button class="btn primary" value="ok">Save</button><button class="btn" value="cancel">Cancel</button></div></form>`;
  document.body.appendChild(d);
  d.addEventListener('close', async () => {
    if (d.returnValue === 'ok') {
      const f = d.querySelector('form');
      await api('made', { drink_id: id, rating: +f.r.value, who: f.who.value === 'Everyone' ? '' : f.who.value, note: f.note.value, date: today() });
      toast('Logged. Cheers.');
      if (after) after();
    }
    d.remove();
  });
  d.showModal();
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-made]');
  if (b) { e.preventDefault(); madeDialog(b.dataset.made, b.dataset.title, () => { if (location.hash.startsWith('#/make')) location.hash = `#/d/${b.dataset.made}`; else route(); }); }
});

// ---------- make it (step mode) ----------
let wake = null;
async function makeMode(id) {
  const [r] = await Promise.all([api('drink/' + encodeURIComponent(id)), S.cfg ? null : loadCfg()]);
  const tp = $('#tpill'); if (tp) tp.href = `#/make/${id}`;
  let i = 0;
  const n = r.serves > 1 ? (S.bowl || 1) : S.mode === 'batch' ? 1 : S.serv;
  const steps = [{ setup: true }].concat((r.steps.length ? r.steps : ['Combine everything and serve.']).map((t) => ({ text: t })));
  if (r.garnish && !r.steps.some((s) => s.toLowerCase().includes(r.garnish.toLowerCase().split(/[ ,]/)[0]))) steps.push({ text: `Garnish with ${r.garnish.replace(/^./, (c) => c.toLowerCase())}.`, title: 'Garnish' });
  try { wake = await navigator.wakeLock?.request('screen'); } catch (e) { wake = null; }
  const timers = (txt) => { const out = []; const re = /(\d+)\s*(?:to|-|–)?\s*(\d+)?\s*(seconds?|secs?|minutes?|mins?|hours?)/gi; let m; while ((m = re.exec(txt))) { const v = +(m[2] || m[1]) * (/^s/i.test(m[3]) ? 1 : /^h/i.test(m[3]) ? 3600 : 60); if (v > 0 && v <= 4 * 3600 && !out.includes(v)) out.push(v); } return out; };
  const tl = (s) => s < 60 ? `${s} second` : s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s / 60} minute`;
  const draw = () => {
    const s = steps[i];
    const body = s.setup
      ? `<h1>Set up</h1><p class="muted" style="margin:0">${r.serves > 1 ? `Making about ${Math.round(r.serves * n)} servings. ` : n > 1 ? `Making ${n} drinks. ` : ''}${esc(cap(r.glass))} glass${r.ice !== 'none' ? `, ${ICE[r.ice]}` : ', chilled, no ice'}. ${esc(cap(r.method))}.</p>
        <ul class="mklines">${r.ingredients.map((x) => `<li><label><input type="checkbox"><span><strong>${esc(amt(x, n))}</strong> ${esc(x.status === 'swap' ? x.sub.name : x.name)}${x.status === 'swap' ? ` <span class="small swapl">in place of ${esc(x.name.toLowerCase())}</span>` : ''}${x.note ? ` <span class="small muted">${esc(x.note)}</span>` : ''}</span></label></li>`).join('')}</ul>`
      : `<h1>${s.title ? esc(s.title) : `Step ${i}`}</h1><ul class="mklines"><li><label><input type="checkbox"><span>${esc(s.text)}</span></label></li></ul>
        <div class="row">${timers(s.text).map((m) => `<button type="button" class="btn" data-timer="${m}">Start ${tl(m)} timer</button>`).join('')}</div>`;
    app.innerHTML = `<section class="mk">
      <div class="mkhead"><a href="#/d/${esc(r.id)}" class="btn sm">Exit</a><span class="small muted">${i ? `Step ${i} of ${steps.length - 1}` : 'Before you start'} · screen stays on</span></div>
      <p class="small muted" style="margin:0">${esc(r.name)}</p>
      <div class="mkbody"><div class="mkimg${r.image ? '' : ' drawn'}" ${r.image ? '' : `style="--c:${esc(r.color)}"`}>${r.image ? `<img src="${esc(r.image)}" alt="">` : Glass.svg(r)}</div>
        <div class="stack mktext">${body}</div></div>
      <div id="tmrs" class="row"></div>
      ${s.setup ? '' : `<details class="panel"><summary><strong>Ingredients</strong>${r.serves > 1 ? ` (about ${Math.round(r.serves * n)} servings)` : n > 1 ? ` (${n} drinks)` : ''}</summary><ul class="small" style="columns:2;margin:10px 0 0">${r.ingredients.map((x) => `<li>${esc(amt(x, n))} ${esc(x.status === 'swap' ? x.sub.name : x.name)}</li>`).join('')}</ul></details>`}
      <div class="mknav"><button type="button" class="btn" id="prev" ${i ? '' : 'disabled'}>Back</button>
        ${i < steps.length - 1 ? `<button type="button" class="btn primary" id="next">${i ? 'Next step' : 'Start'}</button>` : `<button type="button" class="btn primary" data-made="${esc(r.id)}" data-title="${esc(r.name)}">Made it</button>`}</div>
    </section>`;
    $('#prev').onclick = () => go(-1);
    if ($('#next')) $('#next').onclick = () => go(1);
    app.querySelectorAll('[data-timer]').forEach((b) => b.onclick = () => startTimer(+b.dataset.timer, s.title || `Step ${i}`));
    drawTimers();
  };
  const go = (d) => { const k = i + d; if (k < 0 || k >= steps.length) return; i = k; draw(); window.scrollTo(0, 0); };
  makeMode.key = (e) => { if (!location.hash.startsWith('#/make') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector('dialog[open]')) return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  let sx = null;
  makeMode.ts = (e) => { sx = location.hash.startsWith('#/make') ? [e.touches[0].clientX, e.touches[0].clientY] : null; };
  makeMode.te = (e) => { if (!sx) return; const dx = e.changedTouches[0].clientX - sx[0], dy = e.changedTouches[0].clientY - sx[1]; sx = null; if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1); };
  draw();
}
document.addEventListener('keydown', (e) => makeMode.key && makeMode.key(e));
document.addEventListener('touchstart', (e) => makeMode.ts && makeMode.ts(e), { passive: true });
document.addEventListener('touchend', (e) => makeMode.te && makeMode.te(e), { passive: true });
const TIMERS = [];
function startTimer(sec, label) { TIMERS.push({ end: Date.now() + sec * 1000, label, done: false }); drawTimers(); if (!startTimer.h) startTimer.h = setInterval(drawTimers, 500); }
function beep() { try { const a = new (window.AudioContext || window.webkitAudioContext)(); [0, .35, .7].forEach((t) => { const o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(a.currentTime + t); o.stop(a.currentTime + t + .2); }); } catch (e) {} navigator.vibrate?.([300, 150, 300]); }
function drawTimers() {
  const el = $('#tmrs');
  TIMERS.forEach((t) => { if (!t.done && Date.now() >= t.end) { t.done = true; beep(); toast(`Timer done: ${t.label}`); } });
  // A small pill on every other page so a running timer is never out of sight.
  const pill = $('#tpill'); const live = TIMERS.filter((t) => !t.done || Date.now() - t.end < 30000);
  if (pill) { const t = live.sort((a, b) => a.end - b.end)[0]; pill.hidden = !t || !!el;
    if (t) { const ms = Math.max(0, t.end - Date.now()); pill.textContent = t.done ? `Timer done: ${t.label}` : `${t.label}: ${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`; pill.classList.toggle('done', t.done); } }
  if (!el) return;
  el.innerHTML = TIMERS.map((t, k) => { const ms = Math.max(0, t.end - Date.now()); const mm = Math.floor(ms / 60000), ss = Math.ceil(ms / 1000) % 60;
    return `<span class="timer ${t.done ? 'done' : ''}">${esc(t.label)}: ${t.done ? 'done' : `${mm}:${String(ss).padStart(2, '0')}`} <button type="button" class="x" style="min-width:32px;min-height:32px" data-tx="${k}" aria-label="Dismiss timer">${X}</button></span>`; }).join('');
  el.querySelectorAll('[data-tx]').forEach((b) => b.onclick = () => { TIMERS.splice(+b.dataset.tx, 1); drawTimers(); });
}
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/make') && wake) { wake.release?.(); wake = null; } });

// ---------- bar ----------
const PLACE_HINT = { 'Bar shelf': 'Spirits, liqueurs, bitters, unopened wine', Fridge: 'Juices, opened vermouth, dairy, syrups', Freezer: 'Ice, frozen fruit, the gin you like cold', Pantry: 'Sugar, spices, coffee, cans' };
async function barPage(sugg) {
  const p = await api('bar');
  sugg = (sugg || []).filter((x) => !p.items.some((i) => i.item === x.id));
  const have = new Set(p.items.map((i) => i.item));
  const warn = p.items.filter((i) => i.state !== 'ok');
  const row = (i) => `<li class="prow" data-pname="${esc([i.name, i.item, i.category, i.type].join(' ').toLowerCase())}"><span class="pname"><span>${esc(i.name)}</span><span class="small muted">${esc(cap(i.category && i.category !== i.type ? i.category : i.type))} · in ${plural(i.uses, 'drink')}</span>
        ${i.shelf_days ? (i.use_by ? `<span class="soon ${i.state}">${i.state === 'past' ? `past its best since ${esc(dayLabel(i.use_by))}` : i.left === 0 ? 'use today' : `good until ${esc(dayLabel(i.use_by))}`}</span>` : '<span class="soon off">set an opened date</span>') : ''}</span>
      ${i.shelf_days ? `<label class="opened small"><span class="muted">${i.homemade ? 'Opened or made' : 'Opened'}</span><input type="date" class="amt" data-opened="${esc(i.item)}" value="${esc(i.opened || '')}" max="${today()}" aria-label="${esc(i.name)} opened on"></label>` : ''}
      <button type="button" class="x" data-rm="${esc(i.item)}" data-name="${esc(i.name)}" aria-label="Remove ${esc(i.name)}">${X}</button></li>`;
  app.innerHTML = `
  <div class="cols">
    <div class="mainc">
      <div><h1>Your bar</h1><p class="muted" style="margin:6px 0 0;max-width:62ch">Every bottle, juice and syrup you have right now. Drinks are ranked by this list, and party lists only ask you to buy what is missing. Water and ice are always assumed.</p>${savedNote(p.updated)}</div>
      ${warn.length ? `<section class="headsup" role="status"><h2>Check these</h2><p>${warn.map((i) => `<strong>${esc(i.name)}</strong> ${i.state === 'past' ? `was best by ${esc(dayLabel(i.use_by))}` : i.left === 0 ? 'should be used today' : `is good until ${esc(dayLabel(i.use_by))}`}`).join('; ')}. Taste before you pour, and remove anything that has turned.</p></section>` : ''}
      ${sugg.length ? `<section class="callout warn" role="alert"><div class="stack" style="gap:10px">${sugg.map((x) => `<div class="row"><span>Not sure about <strong>"${esc(x.typed)}"</strong>. Did you mean <strong>${esc(x.name)}</strong>?</span>
        <button type="button" class="btn sm primary" data-sugyes="${esc(x.id)}">Yes, add ${esc(x.name)}</button><button type="button" class="btn sm" data-sugno="${esc(x.typed)}">No, add it as typed</button></div>`).join('')}</div></section>` : ''}
      <form id="pff" role="search" class="row" style="margin:0"><label class="vh" for="pf">Search the bar</label><input id="pf" class="text" type="search" enterkeyhint="search" style="flex:1 1 240px;max-width:420px" placeholder="Find something in the bar" autocomplete="off"><span class="small muted" id="pfn" aria-live="polite"></span></form>
      <form class="panel stack" id="addf">
        <label for="add" style="font-weight:600">Add to the bar <span class="small muted" style="font-weight:400">(comma separated is fine)</span></label>
        <div class="row">
          <input id="add" class="text" list="known" style="flex:1 1 240px;width:auto" placeholder="e.g. gin, Campari, sweet vermouth" autocomplete="off">
          <datalist id="known">${p.all.map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>
          <button class="btn primary">Add</button>
        </div>
        <p class="small muted" style="margin:0">Each item goes to its usual place: bottles on the shelf, juice and vermouth in the fridge. Anything that goes off gets today as its opened date; change it if you opened it earlier.</p>
        ${Object.entries(p.quick).filter(([, v]) => v.length).map(([g, v]) => `<div class="row quick"><span class="small muted qlbl">${esc(g)}</span>${v.map((c) => `<button type="button" class="chip add" data-quick="${esc(c.id)}">+ ${esc(c.name)}</button>`).join('')}</div>`).join('')}
      </form>
      <div class="pgrid">${p.places.map((g) => { const its = p.items.filter((i) => i.place === g); return `
        <section class="panel pl stack" style="padding:18px" data-pgroup>
          <div class="row" style="justify-content:space-between"><h2 style="font-size:20px">${g}</h2><span class="small muted">${plural(its.length, 'item')}</span></div>
          ${its.length ? `<ul>${its.map(row).join('')}</ul>` : `<p class="small muted" style="margin:0">${esc(PLACE_HINT[g])}.</p>`}
        </section>`; }).join('')}</div>
    </div>
    <aside class="side">
      <section class="dark ready"><h2>You can make now</h2>
        <p style="margin:6px 0 0;opacity:.9">${plural(p.counts[0], 'drink')}${p.counts[1] ? `, plus ${p.counts[1]} with a swap` : ''}${p.counts[2] ? `. ${p.counts[2]} more are one bottle away` : ''}.</p>
        ${p.now.map((r) => `<a href="#/d/${esc(r.id)}">${esc(r.name)}</a>`).join('')}
        ${p.counts[0] > p.now.length ? `<a href="#/" style="background:none;text-decoration:underline;font-weight:500">See all ${p.counts[0]}</a>` : ''}
      </section>
      <section class="panel stack"><h2 style="font-size:20px">Best next buy</h2>
        ${p.next.length ? p.next.map((c) => `<div class="nextb"><span><strong>${esc(c.name)}</strong><span class="small" style="color:var(--need)">opens up ${esc(c.drinks.slice(0, 3).map((d) => d.name).join(', '))}${c.unlocks > 3 ? ` +${c.unlocks - 3}` : ''}</span></span><span class="tag">+${c.unlocks}</span></div>`).join('') : '<p class="small muted" style="margin:0">Add a few bottles to see which single purchase opens up the most drinks.</p>'}
      </section>
    </aside>
  </div>`;
  const add = async (names, exact) => { if (!names.length) return; const r = await api('bar', { add: names, exact: !!exact });
    const sg = r.suggest || []; if (r.added && r.added.length) toast(`Added ${r.added.join(', ')}`);
    await barPage(sg); if (!sg.length) $('#add').focus(); };
  app.querySelectorAll('[data-sugyes]').forEach((b) => b.onclick = () => add([b.dataset.sugyes], true));
  app.querySelectorAll('[data-sugno]').forEach((b) => b.onclick = () => add([b.dataset.sugno], true));
  // Bar search: hides what doesn't match (name, type or category, so "rum" finds every rum), keeps each place's heading.
  const pf = $('#pf'), pfFilter = () => { const ws = pf.value.toLowerCase().split(/\s+/).filter(Boolean); let n = 0;
    app.querySelectorAll('[data-pgroup]').forEach((sec) => { let k = 0; sec.querySelectorAll('[data-pname]').forEach((li) => { const on = ws.every((w) => li.dataset.pname.includes(w)); li.hidden = !on; k += on; }); sec.hidden = !!ws.length && !k; n += k; });
    $('#pfn').textContent = ws.length ? (n ? plural(n, 'match', 'matches') : 'Not in the bar') : ''; };
  pf.oninput = pfFilter; $('#pff').onsubmit = (e) => { e.preventDefault(); pfFilter(); pf.blur(); $('.pgrid')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
  $('#addf').onsubmit = (e) => { e.preventDefault(); add($('#add').value.split(',').map((s) => s.trim()).filter(Boolean)); };
  app.querySelectorAll('[data-quick]').forEach((b) => b.onclick = () => add([b.dataset.quick], true));
  app.querySelectorAll('[data-opened]').forEach((inp) => inp.onchange = async () => { await api('bar', { set_opened: inp.dataset.opened, opened: inp.value }); toast('Date saved'); barPage(); });
  app.querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => { await undoable(`Removed ${b.dataset.name}`, () => api('bar', { remove: [b.dataset.rm] })); barPage(); });
}

// ---------- party list ----------
async function shareText(t) {
  try { if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title: 'Party list', text: t }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(t); toast('List copied'); } catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('List copied'); }
}
async function partyPage() {
  const [p, all] = await Promise.all([api('party'), S.cards ? null : api('drinks').then((d) => { S.cards = d.drinks; })]);
  S.party = new Set(p.drinks.map((d) => d.id));
  const done = p.to_buy.filter((i) => i.checked).length + (p.ice && p.ice.checked ? 1 : 0) + p.extras.filter((e) => e.checked).length;
  const totalItems = p.to_buy.length + (p.ice ? 1 : 0) + p.extras.length;
  const sugg = S.cards.filter((c) => !S.party.has(c.id) && c.tier <= 2).slice(0, 8);
  const li = (i) => `<label class="li"><input type="checkbox" data-check="${esc(i.item)}" ${i.checked ? 'checked' : ''}><span class="nm"><span>${esc(i.name)}${i.optional ? ' <span class="small muted">(optional)</span>' : ''}</span>
      <span class="sub2">${esc(i.buy)}${i.why ? ` · ${esc(i.why)}` : ''}${i.status === 'swap' ? ` · <span class="swapl">or use your ${esc(i.sub.name.toLowerCase())}</span>` : ''}${i.status === 'make' || (i.homemade && i.status === 'missing') ? ` · <a href="#/s/${esc(i.homemade || i.sub.syrup)}">${i.status === 'make' ? 'you can make it' : 'or make it'}</a>` : ''}</span>
      <span class="sub2">for ${esc(i.drinks.join(', '))}</span></span></label>`;
  let cur = '';
  app.innerHTML = `
  <div class="cols">
    <div class="mainc">
      <div><h1>Party list</h1><p class="muted" style="margin:6px 0 0;max-width:62ch">Pick the drinks for an evening and say how many people are coming. shAIker adds everything up into one shopping list and leaves out what your bar already has.</p>${savedNote(p.updated)}</div>
      <section class="panel row" style="justify-content:space-between">
        <label class="row" style="gap:10px;font-weight:600">Guests
          <span class="stepper"><button type="button" class="x" id="g-dn" aria-label="One fewer guest">−</button><input id="guests" class="amt" type="number" min="1" max="200" value="${p.guests}" aria-label="Number of guests"><button type="button" class="x" id="g-up" aria-label="One more guest">+</button></span></label>
        <span class="small muted">${p.drinks.length ? `${plural(p.total_drinks, 'drink')} in all, about ${fmtN(p.total_drinks / p.guests)} each` : 'Each drink starts at one per guest. Change any of them below.'}</span>
      </section>
      ${p.drinks.length ? `<div class="stack" style="gap:10px">${p.drinks.map((d) => `<div class="pick">
          <a class="th" href="#/d/${esc(d.id)}" tabindex="-1" aria-hidden="true">${art(d, 'tiny')}</a>
          <div class="mi"><a href="#/d/${esc(d.id)}">${esc(d.name)}</a><span class="sub2">${esc(cap(d.glass))}${d.serves > 1 ? ` · one batch serves ${d.serves}` : ''} · ${d.tier === 0 ? 'you have everything' : d.tier === 1 ? 'needs a swap you own' : 'need ' + esc(d.missing.slice(0, 3).join(', ')) + (d.missing.length > 3 ? ` +${d.missing.length - 3}` : '')}</span></div>
          <div class="mbtns"><label class="small row" style="gap:6px"><span class="muted">Make</span><input class="amt" type="number" min="1" max="500" value="${d.count}" data-count="${esc(d.id)}" style="width:72px" aria-label="How many ${esc(d.name)}"></label>
            ${d.per_guest ? '<span class="small muted">one each</span>' : `<button type="button" class="skipbtn" data-reset="${esc(d.id)}">one each</button>`}
            <button type="button" class="x" data-drop="${esc(d.id)}" data-name="${esc(d.name)}" aria-label="Remove ${esc(d.name)}">${X}</button></div></div>`).join('')}</div>`
      : `<p class="empty">No drinks picked yet. Tap <strong>+ Party list</strong> on any drink, or start with one of these.</p>`}
      ${sugg.length ? `<section class="stack" style="gap:8px"><h2 style="font-size:20px">${p.drinks.length ? 'Add another' : 'Easy picks from your bar'}</h2>
        <div class="row">${sugg.map((c) => `<button type="button" class="chip add" data-pick="${esc(c.id)}">+ ${esc(c.name)}${c.tier === 0 ? '' : c.tier === 1 ? ' <span class="small muted">swap</span>' : ' <span class="small muted">1 to buy</span>'}</button>`).join('')}<a class="btn sm" href="#/">Browse all</a></div></section>` : '<p><a class="btn sm" href="#/">Browse cocktails</a></p>'}
      ${p.drinks.length ? `<section class="panel stack"><h2 style="font-size:20px">On the night</h2>
        <div class="statrow">${p.glasses.map((g) => `<div><strong>${g.count}</strong><span class="small muted">${esc(cap(g.glass))} ${g.glass === 'copper-mug' || g.glass === 'mug' || g.glass === 'julep-cup' ? '' : 'glasses'}</span></div>`).join('')}</div>
        ${p.garnishes.length ? `<p class="small" style="margin:0"><strong>Garnishes to prep:</strong> ${p.garnishes.map((g) => `${esc(g.name)} ×${g.count}`).join(', ')}</p>` : ''}
        <p class="small muted" style="margin:0">Batching a stirred or shaken drink ahead? Open the drink and choose <strong>Batch</strong> for amounts with the water already added.</p></section>` : ''}
    </div>
    <aside class="side listside" id="plist">
      <section class="panel stack">
        <div class="row" style="justify-content:space-between"><h2 style="font-size:22px">Shopping list</h2><span class="small muted">${totalItems ? `${done} of ${totalItems} ticked` : ''}</span></div>
        ${totalItems ? `<div class="bar" aria-hidden="true" style="height:8px"><i style="width:${Math.round(100 * done / totalItems)}%;background:var(--pri)"></i></div>` : ''}
        ${!p.drinks.length && !p.extras.length ? '<p class="small muted" style="margin:0">The list fills in as you pick drinks.</p>' : ''}
        ${p.drinks.length && !p.to_buy.length ? '<p class="allset panel small" style="margin:0;padding:12px 14px"><strong>Nothing to buy.</strong> Your bar covers every drink. Check there is enough in each bottle.</p>' : ''}
        <div>${p.to_buy.map((i) => { const h = i.group !== cur ? `<h3 class="aisle">${esc(i.group)}</h3>` : ''; cur = i.group; return h + li(i); }).join('')}
          ${p.ice ? `<h3 class="aisle">Ice</h3><label class="li"><input type="checkbox" data-check="ice" ${p.ice.checked ? 'checked' : ''}><span class="nm"><span>Ice</span><span class="sub2">about ${U() === 'oz' ? `${fmtN(p.ice.lb)} lb` : `${fmtN(p.ice.kg)} kg`} for shaking, stirring and serving · ${plural(p.ice.bags, 'bag')} of 5 lb</span></span></label>` : ''}
          ${p.extras.length ? `<h3 class="aisle">Also</h3>${p.extras.map((e) => `<div class="li"><input type="checkbox" id="ex-${esc(e.item)}" data-xcheck="${esc(e.item)}" ${e.checked ? 'checked' : ''}><label class="nm" for="ex-${esc(e.item)}">${esc(e.item)}${e.amount ? ` <span class="small muted">${esc(e.amount)}</span>` : ''}</label><button type="button" class="x sm" data-xrm="${esc(e.item)}" aria-label="Remove ${esc(e.item)}">${X}</button></div>`).join('')}` : ''}</div>
        <form id="exf" class="row"><label class="vh" for="exi">Something else to buy</label><input id="exi" class="text" style="flex:1 1 150px;width:auto;min-height:42px" placeholder="Add anything else, e.g. napkins"><button class="btn sm">Add</button></form>
        ${p.have.length ? `<details class="cart"><summary><strong>Already in your bar</strong> <span class="small muted">${plural(p.have.length, 'item')}; check there is enough</span></summary>
          <ul class="havelist small">${p.have.map((i) => `<li><span>${esc(i.name)}</span><span class="muted">${esc(i.buy.replace(' (750 ml)', ''))}${i.why ? ` · ${esc(i.why)}` : ''}</span></li>`).join('')}</ul></details>` : ''}
        <div class="row">${totalItems ? '<button type="button" class="btn sm primary" id="p-share">Share list</button>' : ''}${done ? '<button type="button" class="btn sm" id="p-bought">Bought: add ticked to bar</button>' : ''}${p.drinks.length || p.extras.length ? '<button type="button" class="btn sm" id="p-clear">Clear party</button>' : ''}</div>
      </section>
      ${p.next && p.next.length ? `<section class="panel stack"><h2 style="font-size:20px">Best next buy</h2>${p.next.map((c) => `<div class="nextb"><span><strong>${esc(c.name)}</strong><span class="small" style="color:var(--need)">opens up ${esc(c.drinks.slice(0, 3).map((d) => d.name).join(', '))}</span></span><button type="button" class="btn sm" data-want="${esc(c.name)}">+ List</button></div>`).join('')}</section>` : ''}
    </aside>
  </div>
  ${p.drinks.length ? '<a class="btn primary planlistbtn" href="#plist" id="jump">Jump to the shopping list</a>' : ''}`;
  const again = async () => { await partyPage(); refreshParty(); };
  const setG = async (n) => { await api('party', { guests: Math.max(1, Math.min(200, n || 1)) }); again(); };
  $('#guests').onchange = (e) => setG(+e.target.value);
  $('#g-dn').onclick = () => setG(p.guests - 1); $('#g-up').onclick = () => setG(p.guests + 1);
  app.querySelectorAll('[data-count]').forEach((i) => i.onchange = async () => { await api('party', { set_count: i.dataset.count, count: Math.max(1, +i.value || 1) }); again(); });
  app.querySelectorAll('[data-reset]').forEach((b) => b.onclick = async () => { await api('party', { set_count: b.dataset.reset, count: null }); again(); });
  app.querySelectorAll('[data-drop]').forEach((b) => b.onclick = async () => { await undoable(`${b.dataset.name} taken off the party list`, () => api('party', { remove: b.dataset.drop })); again(); });
  app.querySelectorAll('[data-pick]').forEach((b) => b.onclick = async () => { await api('party', { add: b.dataset.pick }); again(); });
  app.querySelectorAll('[data-check]').forEach((c) => c.onchange = async () => { await api('party', { check: c.dataset.check, on: c.checked }); again(); });
  app.querySelectorAll('[data-xcheck]').forEach((c) => c.onchange = async () => { await api('party', { extra_check: c.dataset.xcheck, on: c.checked }); again(); });
  app.querySelectorAll('[data-xrm]').forEach((b) => b.onclick = async () => { await undoable(`Removed ${b.dataset.xrm}`, () => api('party', { extra_remove: b.dataset.xrm })); again(); });
  app.querySelectorAll('[data-want]').forEach((b) => b.onclick = async () => { await api('party', { extra_add: b.dataset.want }); toast('Added to the list'); again(); });
  $('#exf').onsubmit = async (e) => { e.preventDefault(); const v = $('#exi').value.trim(); if (!v) return; await api('party', { extra_add: v }); await again(); $('#exi').focus(); };
  if ($('#p-share')) $('#p-share').onclick = () => shareText(p.text);
  if ($('#p-bought')) $('#p-bought').onclick = async () => { const r = await undoable('Ticked items moved to your bar', () => api('party', { bought: true })); if (r.moved && !r.moved.length) toast('Nothing ticked could go in the bar'); again(); };
  if ($('#p-clear')) $('#p-clear').onclick = async () => { await undoable('Party cleared', () => api('party', { clear: true })); again(); };
  if ($('#jump')) $('#jump').onclick = (e) => { e.preventDefault(); $('#plist').scrollIntoView({ behavior: 'smooth' }); };
}

// ---------- syrups ----------
const JAR = (c) => `<svg class="gl" viewBox="0 0 320 200" aria-hidden="true"><g transform="translate(60 4)"><ellipse cx="100" cy="180" rx="44" ry="5" class="gl-shadow"/><path d="M84 40h32v14l14 16v96q0 10-10 10H80q-10 0-10-10V70l14-16z" class="gl-f"/><path d="M72 92h56v74q0 8-8 8H80q-8 0-8-8z" fill="${esc(c)}"/><rect x="72" y="92" width="56" height="3" fill="#fff" opacity=".35"/><path d="M84 40h32v14l14 16v96q0 10-10 10H80q-10 0-10-10V70l14-16z" class="gl-o" stroke-linejoin="round"/><rect x="80" y="28" width="40" height="12" rx="3" fill="var(--gl-pick)"/><path d="M78 84v70" class="gl-sh"/><rect x="82" y="112" width="36" height="26" rx="3" fill="#fff" opacity=".8"/><path d="M88 121h24M88 128h16" stroke="#8A7A5A" stroke-width="2" stroke-linecap="round"/></g></svg>`;
const SYRUP_COLORS = [[/grenadine|raspberry|strawberry|hibiscus|cranberry/, '#B32441'], [/demerara|rich|brown|cinnamon|vanilla|coffee|maple|spice|allspice|falernum/, '#B4762F'], [/honey|ginger|passion|turmeric|agave|oleo/, '#E0A52E'], [/orgeat|almond|coconut|cream|horchata/, '#EFE4CB'], [/mint|basil|herb|cucumber|matcha|lime cordial/, '#A9C96A'], [/blueberr|blackberr|lavender|violet/, '#6A4C93']];
const syrupColor = (n) => { for (const [re, c] of SYRUP_COLORS) if (re.test(n.toLowerCase())) return c; return '#F3E9C6'; };
const keepsTxt = (d) => !d ? '' : d >= 60 ? `keeps about ${Math.round(d / 30)} months` : d >= 14 ? `keeps about ${Math.round(d / 7)} weeks` : `keeps ${plural(d, 'day')}`;
async function syrupsPage() {
  const list = await api('syrups');
  app.innerHTML = `
  <section class="hero"><div class="hero-top">
    <div><h1>Syrups &amp; infusions</h1><p class="muted" style="margin:6px 0 0;max-width:62ch">House recipes for the sweet and flavored things drinks call for. Make one, tap <strong>I made this</strong>, and it goes in your fridge with a use-by date.</p></div>
    <a class="btn" href="#/add?kind=syrup">Add a house syrup</a></div></section>
  ${list.length ? `<div class="grid">${list.map((s) => `<article class="rc">
    <a class="ph" href="#/s/${esc(s.id)}" tabindex="-1" aria-hidden="true"><span class="art" style="--c:${syrupColor(s.name)}">${JAR(syrupColor(s.name))}</span></a>
    ${s.in_bar ? `<span class="tier ${s.in_bar.state === 'past' ? 'one' : 'now'}">${s.in_bar.state === 'past' ? 'Past its best' : 'In your fridge'}</span>` : s.can_make ? '<span class="tier swap">Can make now</span>' : ''}
    <div class="bd"><h2 class="rct"><a href="#/s/${esc(s.id)}">${esc(s.name)}</a></h2>
      <div class="sub">${esc([s.makes ? 'makes ' + s.makes : '', keepsTxt(s.keeps_days)].filter(Boolean).join(' · '))}</div>
      <div class="need">${s.uses ? `Used in ${plural(s.uses, 'drink')}` : 'Not used by a drink yet'}${s.mine ? ' · yours' : ''}</div></div></article>`).join('')}</div>` : '<p class="empty">No house syrups yet.</p>'}`;
}
async function syrupPage(id) {
  const [s] = await Promise.all([api('syrup/' + encodeURIComponent(id)), S.cfg ? null : loadCfg()]);
  const c = syrupColor(s.name);
  app.innerHTML = `
  <a href="#/syrups" class="small" style="text-decoration:none">← All syrups</a>
  <section class="rtop">
    <div class="img drawn" style="--c:${c}">${JAR(c)}</div>
    <div class="info">
      <div class="row" style="gap:8px">${s.in_bar ? `<span class="tier ${s.in_bar.state === 'past' ? 'one' : 'now'} inline">${s.in_bar.state === 'past' ? 'Past its best' : `In your fridge${s.in_bar.use_by ? ', good until ' + esc(dayLabel(s.in_bar.use_by)) : ''}`}</span>` : s.can_make ? '<span class="tier swap inline">You have everything to make it</span>' : ''}${s.mine ? '<span class="pill">Your recipe</span>' : ''}</div>
      <h1>${esc(s.name)}</h1>
      <dl class="facts">${s.makes ? `<div><dt>Makes</dt><dd>${esc(s.makes)}</dd></div>` : ''}${s.keeps_days ? `<div><dt>In the fridge</dt><dd>${esc(keepsTxt(s.keeps_days))}</dd></div>` : ''}<div><dt>Used in</dt><dd>${plural(s.uses, 'drink')}</dd></div></dl>
      <div class="row"><button type="button" class="btn primary" id="s-made">${s.in_bar ? 'I made a fresh batch' : 'I made this'}</button></div>
      <p class="small muted" style="margin:0">Adds ${esc(s.name.toLowerCase())} to your Fridge${s.keeps_days ? ` with a use-by date ${plural(s.keeps_days, 'day')} from today` : ''}.</p>
    </div>
  </section>
  <div class="cols">
    <aside class="ing panel"><h2 style="margin-bottom:10px">Ingredients</h2>
      <ul>${s.ingredients.map((i) => `<li class="${i.status}">${statusDot(i.status)}<span class="inm"><span><span class="q">${esc(i.unit === 'cup' || !['oz', 'ml'].includes(i.unit) ? amt(i) : amt(i))}</span> ${esc(i.name)}${i.note ? ` <span class="muted small">${esc(i.note)}</span>` : ''}</span></span></li>`).join('')}</ul></aside>
    <div class="steps">
      <section class="panel stack"><h2>Method</h2><ol class="mlist">${s.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
        <p class="small muted" style="margin:0">Label the bottle with the date. If it turns cloudy or smells off, make a fresh batch.</p></section>
      ${s.used_in.length ? `<section class="stack"><h2>Drinks that use it</h2><div class="rel">${s.used_in.slice(0, 18).map((d) => `<a href="#/d/${esc(d.id)}"><strong>${esc(d.name)}</strong></a>`).join('')}</div></section>` : ''}
      ${s.mine ? '<div class="row"><button type="button" class="btn sm" id="s-del">Delete this recipe</button></div>' : ''}
    </div>
  </div>`;
  $('#s-made').onclick = async () => { await undoable(`${s.name} is in your fridge`, () => api(`syrup/${encodeURIComponent(id)}/made`, {})); syrupPage(id); };
  if ($('#s-del')) $('#s-del').onclick = async () => { if (!confirmBox(`Delete ${s.name}?`)) return; const x = await api(`syrup/${encodeURIComponent(id)}/delete`, {}); if (x.ok) { toast('Deleted'); location.hash = '#/syrups'; } else toast(x.error); };
}

// ---------- ask ----------
const CHAT = JSON.parse(sessionStorage.getItem('chat') || '[]');
function md(t) {
  let h = esc(t);
  h = h.replace(/\[([^\]]+)\]\((#\/[ds]\/[a-z0-9-]+)\)/g, '<a href="$2">$1</a>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const lines = h.split('\n'); let out = '', inList = false;
  for (const l of lines) {
    const m = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
    if (m) { if (!inList) { out += '<ul>'; inList = true; } out += `<li>${m[1]}</li>`; continue; }
    if (inList) { out += '</ul>'; inList = false; }
    if (l.trim()) out += `<p>${l.replace(/^#+\s*/, '')}</p>`;
  }
  return out + (inList ? '</ul>' : '');
}
async function askPage(pre) {
  const st = await api('ask/status').catch(() => ({ ok: false }));
  const chips = ['What can I make right now?', 'Something bitter and stirred with what I have', "I'm out of Cointreau. What can I use?", 'Suggest three drinks for a party of eight', 'Which one bottle would open up the most drinks?', 'A good zero-proof option for tonight'];
  app.innerHTML = `
  <div class="askwrap">
    <div><h1>Ask ${NAME}</h1>
    ${st.ok ? (localStorage.getItem('askIntro') === 'hidden' ? '' : `<section class="callout" role="note"><div><strong>Ask connects shAIker to your own AI model${st.model ? ` (${esc(st.model)})` : ''}.</strong>
        <p style="margin:4px 0 0">It reads your bar and the drink library before it answers, so you can ask "what can I make?" or "what can stand in for this?". It can add bottles to the bar or drinks to the party list when you ask it to.</p>
        <p class="small" style="margin:6px 0 0"><a href="#/help/ask">How Ask works</a> · <a href="#/settings">Change the model</a></p></div>
        <button type="button" class="x" id="askintro-x" aria-label="Dismiss">${X}</button></section>`)
      : `<section class="callout warn" role="alert"><div><strong>${st.reason === 'not configured' ? "Ask isn't set up yet." : "Ask can't reach its model server right now."}</strong>
        <p style="margin:4px 0 0">${st.reason === 'not configured' ? 'Ask is optional. Everything else in shAIker works without it. To use it, point it at an AI model server in Settings, such as Ollama, LM Studio or the Claude API.' : `The server didn't answer${st.reason ? ` (${esc(st.reason.slice(0, 140))})` : ''}. Check that the model server is running, or change it in Settings.`}</p>
        <p class="small" style="margin:6px 0 0"><a href="#/settings">Open Settings</a> · <a href="#/help/ask-setup">Setup help</a></p></div></section>`}</div>
    <div id="log" class="log" aria-live="polite">${CHAT.map((m) => `<div class="msg ${m.role}">${m.role === 'user' ? esc(m.content) : md(m.content)}</div>`).join('')}</div>
    ${st.ok || st.reason !== 'not configured' ? `<div class="row" id="chips">${chips.map((c) => `<button type="button" class="chip add" data-ask="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <form id="askf" class="askbar"><label for="askq" class="vh">Your question</label>
      <textarea id="askq" rows="2" placeholder="Ask about drinks, your bar or a swap"></textarea>
      <div class="row"><button class="btn primary">Ask</button>${CHAT.length ? '<button type="button" class="btn" id="newchat">New chat</button>' : ''}</div></form>`
    : '<p class="row"><a class="btn primary" href="#/settings">Set up Ask</a><a class="btn" href="#/help/ask-setup">How to set it up</a></p>'}
  </div>`;
  const log = $('#log'), q = $('#askq');
  const send = async (text) => {
    if (!text.trim()) return;
    CHAT.push({ role: 'user', content: text.trim() });
    log.insertAdjacentHTML('beforeend', `<div class="msg user">${esc(text)}</div><div class="msg assistant pending">Thinking<span class="dots">...</span></div>`);
    q.value = ''; log.lastElementChild.scrollIntoView({ block: 'nearest' });
    try {
      const r = await api('ask', { messages: CHAT });
      const a = r.error ? r.error : r.answer || '(no answer)';
      if (!r.error) CHAT.push({ role: 'assistant', content: a }); else CHAT.pop();
      log.lastElementChild.outerHTML = `<div class="msg assistant">${md(a)}${r.tools_used && r.tools_used.length ? `<div class="small muted">Looked up: ${esc([...new Set(r.tools_used.map((t) => t.replace(/_/g, ' ')))].join(', '))}</div>` : ''}</div>`;
      sessionStorage.setItem('chat', JSON.stringify(CHAT));
      refreshParty();
    } catch (e) { log.lastElementChild.outerHTML = `<div class="msg assistant">Something went wrong (${esc(e.message)}).</div>`; CHAT.pop(); }
  };
  if ($('#askintro-x')) $('#askintro-x').onclick = () => { localStorage.setItem('askIntro', 'hidden'); $('#askintro-x').closest('.callout').remove(); };
  if (!q) return;
  $('#askf').onsubmit = (e) => { e.preventDefault(); send(q.value); };
  q.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(q.value); } };
  $('#chips').onclick = (e) => { const b = e.target.closest('[data-ask]'); if (b) send(b.dataset.ask); };
  if ($('#newchat')) $('#newchat').onclick = () => { CHAT.length = 0; sessionStorage.removeItem('chat'); askPage(); };
  if (pre) send(pre); else if (!matchMedia('(pointer:coarse)').matches) q.focus();
}

// ---------- add a drink or a house syrup ----------
async function addPage() {
  const M = S.meta || (S.meta = await api('meta'));
  const kind = S.addKind || (/kind=syrup/.test(location.hash) ? 'syrup' : 'drink');
  const opt = (arr, cur) => arr.map((v) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(cap(v))}</option>`).join('');
  app.innerHTML = `<div class="askwrap" style="max-width:900px">
    <div><h1>${kind === 'syrup' ? 'Add a house syrup' : 'Add a drink'}</h1><p class="muted" style="margin:6px 0 0">Type or paste your own. It is saved with your data and backed up with it, and it ranks against your bar like every other drink.</p></div>
    <form class="panel stack" id="af"><div class="row" style="justify-content:space-between"><h2>${kind === 'syrup' ? 'The recipe' : 'The spec'}</h2>${seg('What are you adding', [['drink', 'A drink'], ['syrup', 'A syrup or infusion']], kind)}</div>
      <div class="row"><label class="stack grow" style="gap:4px"><span class="small">Name</span><input name="name" class="text" required placeholder="${kind === 'syrup' ? 'Chili honey syrup' : 'Garden Gimlet'}"></label>
        ${kind === 'syrup' ? `<label class="stack" style="gap:4px"><span class="small">Makes</span><input name="makes" class="text" placeholder="about 1 cup" style="width:170px"></label>
          <label class="stack" style="gap:4px"><span class="small">Keeps (days in the fridge)</span><input name="keeps_days" type="number" min="1" max="365" value="14" class="text" style="width:150px"></label>`
        : `<label class="stack" style="gap:4px"><span class="small">Family</span><select name="family" class="text sel">${opt(M.families, 'sour')}</select></label>
          <label class="stack" style="gap:4px"><span class="small">Strength</span><select name="strength" class="text sel"><option value="light">Light</option><option value="medium" selected>Medium</option><option value="strong">Strong</option><option value="none">Zero-proof</option></select></label>`}</div>
      ${kind === 'syrup' ? '' : `<div class="row"><label class="stack" style="gap:4px"><span class="small">Glass</span><select name="glass" class="text sel">${opt(M.glasses, 'coupe')}</select></label>
        <label class="stack" style="gap:4px"><span class="small">Method</span><select name="method" class="text sel">${opt(M.methods, 'shake')}</select></label>
        <label class="stack" style="gap:4px"><span class="small">Ice in the glass</span><select name="ice" class="text sel">${opt(M.ices, 'none')}</select></label>
        <label class="stack" style="gap:4px"><span class="small">Color of the drink</span><input name="color" type="color" value="#E3C86B" class="colorpick"></label>
        <div class="addprev" id="artprev" aria-hidden="true"></div></div>
      <label class="stack" style="gap:4px"><span class="small">One line about it (optional)</span><input name="description" class="text" placeholder="Gin, lime and a handful of basil."></label>`}
      <label class="stack" style="gap:4px"><span class="small">Ingredients, one per line, amount first</span><textarea name="ingredients" rows="6" class="text ta" placeholder="${kind === 'syrup' ? '1 cup honey&#10;1/2 cup water&#10;2 dried chilies' : '2 oz gin&#10;3/4 oz lime juice&#10;1/2 oz simple syrup&#10;6 basil leaves&#10;top with soda water'}"></textarea></label>
      <label class="stack" style="gap:4px"><span class="small">Steps, one per line</span><textarea name="steps" rows="4" class="text ta" placeholder="${kind === 'syrup' ? 'Warm everything gently for 5 minutes.&#10;Cool, strain and bottle.' : 'Shake everything with ice for 12 seconds.&#10;Strain into a chilled coupe.'}"></textarea></label>
      ${kind === 'syrup' ? '' : `<div class="row"><label class="stack grow" style="gap:4px"><span class="small">Garnish (optional)</span><input name="garnish" class="text" placeholder="lime wheel"></label>
        <label class="stack grow" style="gap:4px"><span class="small">Tags (comma separated, optional)</span><input name="tags" class="text" placeholder="herbal, summer"></label></div>
      <div class="stack" style="gap:4px"><span class="small">Photo (optional; without one shAIker draws the glass)</span><div class="row"><label class="btn sm filepick"><input type="file" name="photo" accept="image/png,image/jpeg,image/webp" class="vh"><span>Choose a photo</span></label><span class="small muted" id="phn">No photo chosen</span></div></div>`}
      <div id="prev" class="small"></div>
      <div class="row"><button type="button" class="btn" id="pv">Check ingredients</button><button class="btn primary">${kind === 'syrup' ? 'Save syrup' : 'Save drink'}</button></div></form></div>`;
  const f = $('#af');
  onSeg(app.querySelector('#af .seg'), (v) => { if (v !== kind) { S.addKind = v; addPage(); } });
  if (f.photo) f.photo.onchange = () => { $('#phn').textContent = f.photo.files[0] ? f.photo.files[0].name : 'No photo chosen'; };
  const body = () => kind === 'syrup'
    ? { kind: 'syrup', name: f.name.value, makes: f.makes.value, keeps_days: +f.keeps_days.value || 14, ingredients: f.ingredients.value, steps: f.steps.value }
    : { name: f.name.value, family: f.family.value, strength: f.strength.value, glass: f.glass.value, method: f.method.value, ice: f.ice.value, color: f.color.value, description: f.description.value, ingredients: f.ingredients.value, steps: f.steps.value, garnish: f.garnish.value, tags: f.tags.value };
  if (kind === 'drink') { const pv = () => { $('#artprev').innerHTML = `<span class="art" style="--c:${esc(f.color.value)}">${Glass.svg({ id: f.name.value || 'new', name: f.name.value || 'New drink', glass: f.glass.value, color: f.color.value, ice: f.ice.value, garnish: f.garnish.value, family: f.family.value, fizz: /top|soda|tonic|sparkling/i.test(f.ingredients.value), foam: /egg white|aquafaba/i.test(f.ingredients.value) })}</span>`; }; pv(); f.addEventListener('input', pv); }
  $('#pv').onclick = async () => { const r = await api('add', Object.assign(body(), { preview: 1 }));
    $('#prev').innerHTML = r.ingredients.length ? `<table class="itab"><thead><tr><th>Line</th><th>Amount</th><th>Matched to</th></tr></thead><tbody>${r.ingredients.map((i) => `<tr><td>${esc(i.raw)}</td><td>${esc(amt(i))}</td><td class="n">${esc(i.name)}${i.known ? '' : ' <span class="tag">new</span>'}</td></tr>`).join('')}</tbody></table><p class="small muted">${plural(r.steps.length, 'step')} found. Items marked new aren't in the ingredient list yet; they are added as you typed them.</p>` : '<p class="spoiltxt">Add at least one ingredient line.</p>'; };
  f.onsubmit = async (e) => { e.preventDefault(); const b = body(); const file = f.photo && f.photo.files[0];
    if (file) b.photo = await new Promise((res) => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.readAsDataURL(file); });
    const r = await api('add', b); if (r.ok) { S.cards = null; S.meta = null; toast(kind === 'syrup' ? 'Syrup saved' : 'Drink saved'); location.hash = kind === 'syrup' ? `#/s/${r.id}` : `#/d/${r.id}`; } else toast(r.error || 'Could not save'); };
}

// ---------- measure ----------
const MVOL = { oz: 29.5735, ml: 1, cl: 10, dash: 0.92, barspoon: 5, tsp: 4.92892, tbsp: 14.7868, cup: 236.588, 'bottle (750 ml)': 750 };
const DIL = [['stir', 'Stirred', 22], ['shake', 'Shaken', 25], ['build', 'Built over ice', 12], ['swizzle', 'Swizzled, crushed ice', 30], ['blend', 'Blended', 40], ['none', 'No ice (neat, layered)', 0]];
async function measurePage() {
  const M = S.meta || (S.meta = await api('meta'));
  if (!S.cfg) await loadCfg();
  const units = Object.keys(MVOL);
  const ings = M.ingredients.filter((i) => ['spirit', 'liqueur', 'fortified-wine', 'wine', 'beer', 'bitters', 'juice', 'syrup', 'mixer', 'dairy', 'egg'].includes(i.type));
  const abvOf = Object.fromEntries(ings.map((i) => [i.name.toLowerCase(), i.abv]));
  const R = S.abvRows || (S.abvRows = [['Gin', 1, 40], ['Campari', 1, 24], ['Sweet vermouth', 1, 16.5]].map(([n, a, v]) => ({ n, a, v: abvOf[n.toLowerCase()] ?? v })));
  const u = U() === 'oz' ? 'oz' : 'ml';
  app.innerHTML = `<div class="stack" style="gap:24px">
    <div><h1>Measure</h1><p class="muted" style="margin:6px 0 0;max-width:68ch">Bar measures, a converter, and calculators for strength, dilution, batching and syrup. Results are estimates: pours, ice and bottle strengths all vary.</p></div>
    <section class="panel stack conv"><h2>Converter</h2>
      <div class="row"><label class="stack" style="gap:4px"><span class="small">Amount</span><input id="cv-n" class="text" inputmode="decimal" value="1.5" style="width:120px"></label>
        <label class="stack" style="gap:4px"><span class="small">From</span><select id="cv-f" class="text sel">${units.map((x) => `<option ${x === 'oz' ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <button type="button" class="btn sm" id="cv-swap" aria-label="Swap units" style="align-self:end;min-height:48px">⇄</button>
        <label class="stack" style="gap:4px"><span class="small">To</span><select id="cv-t" class="text sel">${units.map((x) => `<option ${x === 'ml' ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
      <p class="cvout" id="cv-out" aria-live="polite"></p>
      <p class="small muted" style="margin:0">An ounce is 29.57 ml exactly. Bartenders pour it as 30 ml, and so do the recipes in shAIker.</p></section>
    <div class="calcgrid">
    <section class="panel stack" id="abv"><h2>Strength &amp; dilution</h2>
      <p class="small muted" style="margin:0">List what goes in and how you mix it. shAIker estimates the water the ice adds and the strength in the glass.</p>
      <div id="ab-rows" class="stack" style="gap:8px"></div>
      <datalist id="ab-ings">${ings.map((i) => `<option value="${esc(i.name)}">`).join('')}</datalist>
      <div class="row"><button type="button" class="btn sm" id="ab-add">+ Ingredient</button>
        <label class="small row" style="gap:6px">Method <select id="ab-m" class="text sel" style="min-height:40px">${DIL.map(([k, l, v]) => `<option value="${v}" ${k === (S.abvM || 'stir') ? 'selected' : ''} data-k="${k}">${l} (+${v}%)</option>`).join('')}</select></label></div>
      <div class="statrow" id="ab-out" aria-live="polite"></div></section>
    <section class="panel stack" id="batch"><h2>Batching</h2>
      <p class="small muted" style="margin:0">Mixing ahead for a crowd? A batch is not stirred or shaken with ice, so the water goes in the jug.</p>
      <div class="row"><label class="stack" style="gap:4px"><span class="small">One drink, before ice (${u})</span><input id="bt-v" class="text" inputmode="decimal" value="${u === 'oz' ? 3 : 90}" style="width:130px"></label>
        <label class="stack" style="gap:4px"><span class="small">Guests</span><input id="bt-g" class="text" type="number" min="1" value="${(S.cfg && S.cfg.guests) || 8}" style="width:100px"></label>
        <label class="stack" style="gap:4px"><span class="small">Drinks each</span><input id="bt-e" class="text" type="number" min="1" value="2" style="width:100px"></label>
        <label class="stack" style="gap:4px"><span class="small">Water for dilution</span><select id="bt-d" class="text sel"><option value="22">Stirred drink (22%)</option><option value="25">Shaken drink (25%)</option><option value="20">Lighter (20%)</option><option value="0">None (served over ice)</option></select></label></div>
      <div id="bt-out" class="notes" aria-live="polite"></div></section>
    <section class="panel stack" id="sugar"><h2>Syrup: 1:1 or 2:1?</h2>
      <p class="small muted" style="margin:0">Simple syrup is equal parts sugar and water. Rich syrup is two parts sugar to one of water, and sweeter. Swap one for the other here.</p>
      <div class="row"><label class="stack" style="gap:4px"><span class="small">The recipe calls for (${u})</span><input id="sg-v" class="text" inputmode="decimal" value="${u === 'oz' ? 0.75 : 22.5}" style="width:130px"></label>
        <label class="stack" style="gap:4px"><span class="small">of</span><select id="sg-f" class="text sel"><option value="1">1:1 simple syrup</option><option value="2">2:1 rich syrup</option></select></label></div>
      <p class="cvout" id="sg-out" aria-live="polite" style="font-size:19px"></p>
      <table class="mtab"><thead><tr><th>To make</th><th>Sugar</th><th>Water</th><th>Keeps (fridge)</th></tr></thead><tbody>
        <tr><td>1:1 simple, about 1½ cups</td><td>1 cup · 200 g</td><td>1 cup · 240 ml</td><td>about a month</td></tr>
        <tr><td>2:1 rich, about 2 cups</td><td>2 cups · 400 g</td><td>1 cup · 240 ml</td><td>several months</td></tr></tbody></table></section>
    <section class="panel stack"><h2>Jiggers</h2>
      <table class="mtab"><thead><tr><th>Jigger</th><th>Large side</th><th>Small side</th></tr></thead><tbody>
        <tr><td>Standard US</td><td>1 oz · 30 ml</td><td>½ oz · 15 ml</td></tr><tr><td>Classic double</td><td>1½ oz · 45 ml</td><td>¾ oz · 22.5 ml</td></tr>
        <tr><td>Japanese style</td><td>45 ml · 1½ oz</td><td>30 ml · 1 oz</td></tr><tr><td>UK</td><td>50 ml · 1⅔ oz</td><td>25 ml · ⅞ oz</td></tr></tbody></table>
      <p class="small muted" style="margin:0">Fill to the brim: the liquid should bulge slightly. Most Japanese-style jiggers have lines inside for ½ and ¾ oz.</p></section>
    </div>
    <div class="pgrid">
      <section class="panel stack"><h2>Bar measures</h2><table class="mtab"><thead><tr><th>Measure</th><th>oz</th><th>ml</th></tr></thead><tbody>
        <tr><td>1 dash</td><td>about 1⁄32</td><td>about 1</td></tr><tr><td>1 barspoon</td><td>about ⅙</td><td>5</td></tr><tr><td>1 tsp</td><td>⅙</td><td>5</td></tr>
        <tr><td>1 tbsp</td><td>½</td><td>15</td></tr><tr><td>1 pony</td><td>1</td><td>30</td></tr><tr><td>1 jigger or shot (US)</td><td>1½</td><td>45</td></tr>
        <tr><td>1 cup</td><td>8</td><td>240</td></tr></tbody></table></section>
      <section class="panel stack"><h2>Bottles</h2><table class="mtab"><thead><tr><th>Bottle</th><th>oz</th><th>1½ oz pours</th></tr></thead><tbody>
        <tr><td>375 ml (half)</td><td>12.7</td><td>8</td></tr><tr><td>700 ml (UK, EU)</td><td>23.7</td><td>15</td></tr><tr><td>750 ml (US)</td><td>25.4</td><td>16</td></tr><tr><td>1 liter</td><td>33.8</td><td>22</td></tr>
        <tr><td>Bitters, 4 oz</td><td>4</td><td>about 120 dashes</td></tr></tbody></table></section>
      <section class="panel stack"><h2>Fresh juice</h2><table class="mtab"><thead><tr><th>One fruit</th><th>Gives about</th></tr></thead><tbody>
        <tr><td>Lime</td><td>1 oz · 30 ml</td></tr><tr><td>Lemon</td><td>1½ oz · 45 ml</td></tr><tr><td>Orange</td><td>2½ oz · 75 ml</td></tr><tr><td>Grapefruit</td><td>6 oz · 180 ml</td></tr></tbody></table>
        <p class="small muted" style="margin:0">Roll the fruit hard on the counter first. Juice is best the day it's squeezed.</p></section>
      <section class="panel stack"><h2>Ice</h2><table class="mtab"><tbody>
        <tr><td>Per guest, for an evening</td><td>about 1 lb · 0.5 kg</td></tr><tr><td>Shaking or stirring one drink</td><td>a full tin or mixing glass</td></tr><tr><td>Stir</td><td>20 to 30 seconds</td></tr><tr><td>Shake</td><td>10 to 15 seconds, hard</td></tr></tbody></table></section>
    </div></div>`;
  // converter
  const n = $('#cv-n'), f = $('#cv-f'), tt = $('#cv-t'), out = $('#cv-out');
  const num = (v) => parseFloat(String(v).trim().replace(',', '.').replace(/^(\d+)\s+(\d+)\/(\d+)$/, (m, a, b, c) => +a + b / c).replace(/^(\d+)\/(\d+)$/, (m, a, b) => a / b));
  const calc = () => { const v = num(n.value); if (!isFinite(v)) { out.textContent = 'Enter a number, like 1.5 or 3/4.'; return; }
    const r = v * MVOL[f.value] / MVOL[tt.value]; const fr = ['oz', 'tsp', 'tbsp', 'cup'].includes(tt.value) && r < 20 ? asFrac(Math.round(r * 8) / 8) : null;
    out.innerHTML = `<strong>${esc(n.value)} ${esc(f.value)}</strong> = <strong>${fmtN(r)} ${esc(tt.value)}</strong>${fr && fr !== fmtN(r) && fr !== '0' ? ` <span class="muted">(about ${fr} ${esc(tt.value)})</span>` : ''}`; };
  [n, f, tt].forEach((el) => el.addEventListener('input', calc));
  $('#cv-swap').onclick = () => { const x = f.value; f.value = tt.value; tt.value = x; calc(); };
  calc();
  // strength & dilution
  const toMl = (v) => v * (u === 'oz' ? 30 : 1);
  const drawRows = () => { $('#ab-rows').innerHTML = R.map((r, k) => `<div class="row abrow"><input class="text" list="ab-ings" data-k="${k}" data-f="n" value="${esc(r.n)}" aria-label="Ingredient ${k + 1}" style="flex:2 1 150px;width:auto;min-height:42px">
      <label class="small row" style="gap:4px"><input class="amt" inputmode="decimal" data-k="${k}" data-f="a" value="${r.a}" aria-label="Amount of ingredient ${k + 1}" style="width:64px">${u}</label>
      <label class="small row" style="gap:4px"><input class="amt" inputmode="decimal" data-k="${k}" data-f="v" value="${r.v}" aria-label="Strength of ingredient ${k + 1}" style="width:64px">% ABV</label>
      <button type="button" class="x sm" data-abx="${k}" aria-label="Remove ingredient ${k + 1}">${X}</button></div>`).join('');
    $('#ab-rows').querySelectorAll('input').forEach((i) => i.oninput = () => { const r = R[+i.dataset.k]; if (i.dataset.f === 'n') { r.n = i.value; const a = abvOf[i.value.trim().toLowerCase()]; if (a != null) { r.v = a; i.parentElement.querySelector('[data-f=v]').value = a; } } else r[i.dataset.f] = i.value; ab(); });
    $('#ab-rows').querySelectorAll('[data-abx]').forEach((b) => b.onclick = () => { R.splice(+b.dataset.abx, 1); drawRows(); ab(); }); };
  const ab = () => { const m = +$('#ab-m').value; S.abvM = $('#ab-m').selectedOptions[0].dataset.k;
    const v0 = R.reduce((s, r) => s + toMl(num(r.a) || 0), 0), alc = R.reduce((s, r) => s + toMl(num(r.a) || 0) * (num(r.v) || 0) / 100, 0), w = v0 * m / 100, v1 = v0 + w;
    $('#ab-out').innerHTML = v0 ? `<div><strong>${fmtN(100 * alc / v1)}%</strong><span class="small muted">ABV in the glass</span></div><div><strong>${esc(vol(v1))}</strong><span class="small muted">final volume</span></div><div><strong>${esc(vol(w))}</strong><span class="small muted">water from ice</span></div><div><strong>${fmtN(alc / 17.7)}</strong><span class="small muted">US standard drinks</span></div><div><strong>${fmtN(100 * alc / v0)}%</strong><span class="small muted">ABV before ice</span></div>` : '<p class="small muted" style="margin:0">Add an ingredient and an amount.</p>'; };
  drawRows(); ab();
  $('#ab-add').onclick = () => { R.push({ n: '', a: u === 'oz' ? 1 : 30, v: 0 }); drawRows(); ab(); const ins = $('#ab-rows').querySelectorAll('[data-f=n]'); ins[ins.length - 1].focus(); };
  $('#ab-m').onchange = ab;
  // batching
  const bt = () => { const v = toMl(num($('#bt-v').value) || 0), g = +$('#bt-g').value || 1, e = +$('#bt-e').value || 1, d = +$('#bt-d').value, nDr = g * e, mix = v * nDr, w = mix * d / 100, tot = mix + w;
    $('#bt-out').innerHTML = v ? `<p style="margin:0"><strong>${plural(nDr, 'drink')}.</strong> Mix <strong>${esc(vol(mix))}</strong> of ingredients${w ? ` with <strong>${esc(vol(w))}</strong> of water` : ''} for <strong>${esc(vol(tot))}</strong> in all${tot >= 500 ? ` (${fmtN(Math.round(tot / 10) / 100)} l)` : ''}.</p>
      <p style="margin:6px 0 0">Pour <strong>${esc(vol(tot / nDr))}</strong> per drink. It fills ${plural(Math.ceil(tot / 750), 'bottle')} of 750 ml${w ? '; chill for at least two hours and serve without shaking' : '; pour over ice in the glass'}.</p>
      <p class="small muted" style="margin:6px 0 0">Multiply each ingredient in your recipe by ${nDr}. Leave anything fizzy, and egg white, out of the jug.</p>` : '<p style="margin:0">Enter the size of one drink.</p>'; };
  ['bt-v', 'bt-g', 'bt-e', 'bt-d'].forEach((id) => $('#' + id).addEventListener('input', bt)); bt();
  // sugar: grams of sugar per ml of syrup (1:1 about 0.615, 2:1 about 0.887)
  const sg = () => { const v = num($('#sg-v').value), from = $('#sg-f').value; if (!isFinite(v) || v <= 0) { $('#sg-out').textContent = 'Enter an amount.'; return; }
    const ml = toMl(v), k = 0.615 / 0.887;
    $('#sg-out').innerHTML = from === '1' ? `Use <strong>${esc(vol(ml * k))}</strong> of 2:1 rich syrup <span class="muted">(about two thirds as much)</span>. Add ${esc(vol(ml * (1 - k)))} of water if you want the same dilution.`
      : `Use <strong>${esc(vol(ml / k))}</strong> of 1:1 simple syrup <span class="muted">(about one and a half times as much)</span>. The drink will be a little more diluted.`; };
  ['sg-v', 'sg-f'].forEach((id) => $('#' + id).addEventListener('input', sg)); sg();
}

// ---------- help ----------
const RESP_URL = 'https://www.responsibility.org/drink-responsibly/';
const RESP = `Enjoy alcohol responsibly (<a href="${RESP_URL}" target="_blank" rel="noopener">tips from Responsibility.org</a>). There are zero-proof drinks in the library too: filter by <strong>Zero-proof</strong> on the Cocktails page.`;
const HELP_LINE = `Enjoy alcohol responsibly. If you feel you may have a problem with drinking, help is available: <a href="https://www.aa.org" target="_blank" rel="noopener">Alcoholics Anonymous (aa.org)</a>, or in the US the free, confidential SAMHSA National Helpline at <a href="tel:18006624357">1-800-662-4357</a>, open 24 hours a day.`;
const HELP = [
  ['start', 'Getting started', `<p>shAIker knows what is in your bar, ranks every drink by what you can make, and builds one shopping list for a party. It works in a loop:</p>
   <ol><li><strong>Bar:</strong> tell shAIker which bottles, juices and syrups you have. Tap the quick-add chips for common bottles.</li>
   <li><strong>Pick drinks:</strong> the Cocktails page puts what you can make now at the top, then drinks that work with a swap, then drinks one bottle away.</li>
   <li><strong>Shop:</strong> add drinks to the Party list, set the number of guests, and buy only what is missing.</li>
   <li><strong>Make:</strong> open a drink and tap <em>Make it</em> for one step at a time.</li></ol>
   <p>Everything saves on its own the moment you change it. There is no Save button, and every phone and laptop in the house sees the same bar.</p>
   <section class="callout" role="note"><div>${RESP}</div></section>`],
  ['cocktails', 'Cocktails', `<ul><li><strong>You can make these now</strong> means every ingredient is in your bar. Water and ice are always assumed, and garnishes never hold a drink back.</li>
   <li><strong>With a swap</strong> means something is missing but you own a good stand-in, or it needs a house syrup you can make from what you have.</li>
   <li><strong>One bottle away</strong> means a single purchase opens the drink up.</li>
   <li><strong>Base</strong> and <strong>Family</strong> narrow the list to a spirit or a style: sours, stirred drinks, highballs, tiki and so on.</li>
   <li><strong>Strength</strong> includes <strong>Zero-proof</strong> for drinks with no alcohol.</li>
   <li><strong>Show:</strong> only what you can make, your favorites (the heart), or drinks you added yourself.</li>
   <li>Search looks at names, ingredients and tags, so "mezcal" or "bitter" both work.</li></ul>
   <p>Drinks without a photo are drawn: the right glass, filled with the drink's color, with its ice and a hint of the garnish.</p>`],
  ['drink', 'A drink page', `<ul><li><strong>Drinks</strong> scales the amounts for 1, 2, 4 or 8. <strong>Batch</strong> is for mixing ahead; see below.</li>
   <li><strong>oz / ml / cl</strong> switches units everywhere, for everyone in the house.</li>
   <li>A filled dot means the ingredient is in your bar. An amber dot means you have a stand-in, and the line underneath says which and how it changes the drink. An empty dot means it is missing.</li>
   <li><strong>I have this</strong> adds a missing ingredient to your bar on the spot.</li>
   <li>Syrups link to their house recipe.</li>
   <li><strong>In the glass</strong> estimates the finished volume and strength, counting the water that ice adds.</li></ul>
   <h3>Batch for a party</h3>
   <p>A batch is mixed ahead and chilled, so it never meets ice in a shaker. For stirred and shaken drinks shAIker adds that water for you, about 20 to 25 percent, and tells you how much to pour per glass. Fizzy things and egg white are left out of the jug and added to each glass.</p>`],
  ['make', 'Make it', `<p><strong>Make it</strong> shows one step at a time in large type and keeps the screen on.</p>
   <ul><li>The first screen lists what to get out, in your units, with any swap already applied.</li>
   <li>Swipe, use the arrow keys, or tap <em>Next step</em>.</li>
   <li>When a step mentions a time ("stir for 20 seconds"), a timer button appears. A running timer follows you to other pages.</li>
   <li><strong>Made it</strong> at the end logs the drink with a rating and a note, so you remember what you would change.</li></ul>`],
  ['bar', 'Your bar', `<p>The bar has four places: <strong>Bar shelf</strong> for spirits, liqueurs and bitters; <strong>Fridge</strong> for juice, opened vermouth, dairy and syrups; <strong>Freezer</strong>; and <strong>Pantry</strong> for sugar and spices.</p>
   <ul><li>Type a name and pick from the list, or tap a quick-add chip. Each item goes to its usual place.</li>
   <li>Things that go off get an <strong>opened</strong> date, set to today when you add them. Change it if you opened the bottle earlier.</li>
   <li>shAIker warns you when something is near or past its best: vermouth about a month after opening, fresh juice the next day.</li>
   <li>The ✕ removes an item. A toast offers <em>Undo</em> for a few seconds.</li>
   <li><strong>Best next bottle</strong> shows which single purchase would open up the most new drinks.</li></ul>
   <p>A whole lime or lemon in the bar counts as its juice.</p>`],
  ['subs', 'Substitutes', `<p>When a drink needs something you don't have, shAIker looks for a stand-in that you do have.</p>
   <ul><li><strong>Same:</strong> interchangeable. The drink counts as "can make now".</li>
   <li><strong>Good:</strong> works well with a small change in flavor. The drink shows under "With a swap".</li>
   <li><strong>OK:</strong> works, but you'll notice. Also under "With a swap".</li></ul>
   <p>The drink page spells it out: <em>"No Cointreau? Use your triple sec: slightly sweeter."</em> Swaps only run in the direction that makes sense, so a rule for Cointreau doesn't mean Cointreau stands in for everything.</p>`],
  ['party', 'Party list', `<ol><li>Tap <strong>+ Party list</strong> on each drink you want to serve.</li>
   <li>Set the number of <strong>guests</strong>. Each drink starts at one per guest; change the number next to any drink.</li>
   <li>The <strong>shopping list</strong> adds everything up and leaves out what your bar has.</li></ol>
   <ul><li>Spirits are rounded up to whole 750 ml bottles.</li>
   <li>Fresh citrus is counted in fruit: about 1 oz of juice per lime and 1½ oz per lemon.</li>
   <li>Ice is estimated from how each drink is mixed and served.</li>
   <li>If you own a stand-in for something, the list says so, and you can skip that item.</li>
   <li>Tick things off as you shop. <strong>Share list</strong> sends it as plain text.</li>
   <li><strong>Bought</strong> moves everything ticked into your bar.</li></ul>`],
  ['syrups', 'Syrups & infusions', `<p>Simple syrup, grenadine, orgeat and friends, with amounts, steps and how long each keeps.</p>
   <ul><li><strong>Can make now</strong> means the ingredients are in your bar.</li>
   <li>Tap <strong>I made this</strong> and the syrup goes in your Fridge with a use-by date.</li>
   <li>Drinks that need a syrup link straight to its recipe.</li></ul>`],
  ['ask', 'Ask', `<p>Ask is optional. It connects shAIker to an AI model that <em>you</em> run or pay for, and answers from your own bar and drink library.</p>
   <ul><li>"What can I make right now?"</li><li>"I'm out of Cointreau. What can I use?"</li><li>"Three drinks for a party of eight, one of them zero-proof."</li></ul>
   <p>It can add bottles to the bar or drinks to the party list, but only when you ask. Specs come from the library; if a drink isn't there it says so.</p>`],
  ['add', 'Adding your own', `<p><strong>Add a drink</strong> takes a typed or pasted spec: one ingredient per line with the amount first, like <code>2 oz gin</code> or <code>top with soda water</code>. <em>Check ingredients</em> shows how each line was understood.</p>
   <p>Choose the glass and color and shAIker draws it, or add a photo. Your drinks rank against the bar like any other and are marked <em>yours</em>.</p>
   <p><strong>A syrup or infusion</strong> works the same way and shows up under Syrups.</p>`],
  ['data', 'Your data', `<p>shAIker runs on your own computer or server. Nothing is sent anywhere unless you set up Ask, which talks only to the model server you choose.</p>
   <ul><li>The drink library ships with the app and is refreshed when you update.</li>
   <li>Your bar, party list, history, favorites and settings are in one small database file.</li>
   <li>Drinks and syrups you add are kept separately, so updates never touch them.</li></ul>
   <p>All of it lives in the <code>data</code> folder next to <code>docker-compose.yml</code>.</p>`],
  ['settings', 'Settings', `<p>The gear icon opens Settings. They apply to everyone in the house, except light or dark mode, which each device keeps for itself.</p>
   <ul><li><strong>Units:</strong> ounces, milliliters or centiliters.</li><li><strong>Household:</strong> optional names, used when you rate a drink.</li>
   <li><strong>Ask:</strong> the AI model server. See <a href="#/help/ask-setup">Connecting an AI model</a>.</li><li><strong>Backup &amp; restore.</strong></li></ul>`],
  ['ask-setup', 'Connecting an AI model', `<p>In <a href="#/settings">Settings</a>, under <strong>Ask</strong>:</p>
   <ol><li>Pick the request type: <strong>OpenAI-compatible</strong> covers Ollama, LM Studio, vLLM, OpenRouter and OpenAI. <strong>Anthropic</strong> is the Claude API.</li>
   <li>Enter the server address, for example <code>http://localhost:11434/v1</code> for Ollama on the same machine, or <code>https://api.anthropic.com/v1</code> for Claude.</li>
   <li>Paste an API key if the server needs one.</li>
   <li>Tap <strong>Test connection</strong>, then choose a model.</li></ol>
   <p>Use a model that supports tool calling. If shAIker runs in Docker and the model runs on the same computer, use <code>http://host.docker.internal:11434/v1</code> instead of localhost.</p>`],
  ['mcp', 'Using shAIker from Claude', `<p>shAIker is also an MCP server, so Claude Desktop, Claude Code and other MCP clients on your network can search drinks, check the bar, find substitutes and build a party list.</p>
   <p>The address is shown in <a href="#/settings">Settings</a> under <em>Other assistants</em>. It ends in <code>/mcp</code>.</p>`],
  ['backup', 'Backup & restore', `<p>In <a href="#/settings">Settings</a>, <strong>Download a backup</strong> saves your bar, party list, history, favorites, settings and the drinks and syrups you added, as one zip file. <strong>Backup with photos</strong> adds photos you uploaded.</p>
   <p>To bring one back, choose the file under <strong>Restore</strong>. shAIker shows what is inside and asks before replacing anything, and it saves a copy of the current data first.</p>
   <p>The API key for Ask is never put in a backup.</p>`],
];
const IC = {
  start: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  cocktails: '<path d="M5 4h14c0 5-3 8-7 8s-7-3-7-8zM12 12v7M8 20h8"/>',
  drink: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  make: '<path d="M8 3h8v5l-1 2v9a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-9L8 8z"/><path d="M8 8h8"/>',
  bar: '<path d="M9 3h6v4l2 3v10a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V10l2-3z"/><path d="M7 13h10"/>',
  subs: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  party: '<path d="M3 4h2l2.4 11h11L21 7H6.200"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/>',
  syrups: '<path d="M10 3h4v4l3 4v9a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-9l3-4z"/><path d="M9.5 15h5"/>',
  measure: '<path d="M6 4h10l-1 16H7z"/><path d="M9 8h3M9 12h3M9 16h3"/>',
  ask: '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M8 10h8M8 13h5"/>',
  add: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M12 11v6M9 14h6"/>',
  data: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.700 3.100 3 7 3s7-1.300 7-3V6M5 12v6c0 1.700 3.100 3 7 3s7-1.300 7-3v-6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.900 4.900l2.100 2.100M17 17l2.100 2.100M4.900 19.100L7 17M17 7l2.100-2.100"/>',
  'ask-setup': '<path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0z"/><path d="M12 16v5"/>',
  mcp: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
  backup: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
};
const icon = (k, size = 24) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k] || IC.start}</svg>`;
const LOOP = [['bar', 'Bar', 'Note what you have'], ['cocktails', 'Pick drinks', 'Can-make first'], ['party', 'Shop', 'One combined list'], ['make', 'Make', 'Step by step']];
const loopViz = () => `<figure class="loop" aria-label="How shAIker works: stock the bar, pick drinks, shop, make">
  <ol>${LOOP.map(([k, t, d], i) => `<li><a href="#/help/${k}"><span class="lic">${icon(k, 26)}</span><strong>${t}</strong><span class="small muted">${d}</span></a>${i < LOOP.length - 1 ? '<span class="larr" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>' : ''}</li>`).join('')}</ol>
  <figcaption class="small"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.300-5.600M20 4v5h-5"/></svg> Back from the shop? Tap Bought and the new bottles join your bar.</figcaption></figure>`;
const subViz = () => `<figure class="pviz" aria-label="A Margarita needs Cointreau. You have triple sec, a good swap, so the drink shows under With a swap.">
  <div class="subviz"><span class="pill">Margarita needs <strong>Cointreau</strong></span><span class="larr" aria-hidden="true">${SWAP.replace('14" height="14', '22" height="22')}</span><span class="pill warn">You have <strong>triple sec</strong> · good swap</span></div>
  <figcaption class="small muted" style="margin-top:10px">The drink moves up to "With a swap", and its page says how the swap changes it.</figcaption></figure>`;
const VIZ = { start: loopViz, subs: subViz };
const HELP_GROUPS = [['Using the app', ['start', 'cocktails', 'drink', 'make', 'bar', 'subs', 'party', 'syrups', 'ask', 'add', 'data']], ['Settings', ['settings', 'ask-setup', 'mcp', 'backup']]];
const SUM = { cocktails: 'Ranking, filters and search', drink: 'Servings, batching, units and swaps', make: 'Step mode, timers and logging', bar: 'What you have and when it goes off', subs: 'Same, good and OK swaps', party: 'Guests, one list, citrus and ice', syrups: 'House recipes and use-by dates', ask: 'Questions answered from your bar', add: 'Typing or pasting your own', data: 'Where everything lives', settings: 'What the gear icon controls', 'ask-setup': 'Ollama, LM Studio or Claude', mcp: 'The MCP connector', backup: 'Download a copy, bring one back' };
function helpPage() {
  const id = (location.hash.match(/^#\/help\/([\w-]+)/) || [])[1];
  const H = Object.fromEntries(HELP.map((x) => [x[0], x]));
  const nav = `<nav class="helpnav" aria-label="Help topics">${HELP_GROUPS.map(([g, ids]) => `<h2 class="aisle" style="margin:10px 0 4px">${esc(g)}</h2>${ids.map((k) => `<a href="#/help/${k}" ${k === id ? 'aria-current="page" class="on"' : ''}><span class="hic">${icon(k, 18)}</span>${esc(H[k][1])}</a>`).join('')}`).join('')}
    <h2 class="aisle" style="margin:10px 0 4px">Tools</h2><a href="#/measure"><span class="hic">${icon('measure', 18)}</span>Measure &amp; calculators</a></nav>`;
  if (!id || !H[id]) {
    app.innerHTML = `<div class="helpwrap">${nav}<div class="helpbody">
      <h1>Help</h1><p class="muted" style="margin:0;max-width:60ch">shAIker works in a loop. Tap any step to read about it, or pick a topic below.</p>
      ${loopViz()}
      ${HELP_GROUPS.map(([g, ids]) => `<section class="hgroup"><h2>${esc(g)}</h2><ul class="hlist">${ids.filter((k) => k !== 'start').map((k) => `<li><a href="#/help/${k}"><span class="hic big">${icon(k, 22)}</span><span><strong>${esc(H[k][1])}</strong><span class="small muted">${esc(SUM[k] || '')}</span></span></a></li>`).join('')}</ul></section>`).join('')}
      <p class="small muted" style="margin:8px 0 0">${RESP}</p>
    </div></div>`;
    return;
  }
  const flat = HELP_GROUPS.flatMap((g) => g[1]);
  const k = flat.indexOf(id), prev = flat[k - 1], next = flat[k + 1];
  app.innerHTML = `<div class="helpwrap">${nav}<div class="helpbody"><a href="#/help" class="small" style="text-decoration:none">← All help</a>
    <section class="panel helpsec"><div class="htitle"><span class="hic big">${icon(id, 26)}</span><h1>${esc(H[id][1])}</h1></div>${VIZ[id] ? VIZ[id]() : ''}${H[id][2]}</section>
    <div class="row" style="justify-content:space-between">${prev ? `<a class="btn sm" href="#/help/${prev}">← ${esc(H[prev][1])}</a>` : '<span></span>'}${next ? `<a class="btn sm" href="#/help/${next}">${esc(H[next][1])} →</a>` : ''}</div></div></div>`;
}

// ---------- settings ----------
const APP = { version: '0.1', repo: 'https://github.com/distantsoil/shaiker' };
async function settingsPage() {
  const c = await loadCfg();
  const L = c.llm;
  app.innerHTML = `<div class="askwrap" style="max-width:860px">
    <div><h1>Settings</h1><p class="muted" style="margin:6px 0 0">These apply to everyone in the house, except light or dark mode, which each device keeps for itself.</p></div>
    <section class="panel stack"><h2>Units</h2>
      <p class="small muted" style="margin:0">How amounts appear on drinks, in Make it and on the party list. Recipes are written in ounces and converted at 30 ml to the ounce.</p>
      ${seg('Units', [['oz', 'Ounces (oz)'], ['ml', 'Milliliters (ml)'], ['cl', 'Centiliters (cl)']], c.units, 'id="s-units"')}
      <p class="small" style="margin:0" id="s-units-eg"></p></section>
    <section class="panel stack"><h2>Household <span class="small muted" style="font-weight:400">(optional)</span></h2>
      <label class="stack" style="gap:4px"><span class="small">Names, separated by commas. Used when you rate a drink.</span><input class="text" id="s-people" value="${esc(c.people)}" placeholder="Leave empty if you don't need it"></label></section>
    <section class="panel stack"><div class="row" style="justify-content:space-between"><h2>Ask: AI model server <span class="small muted" style="font-weight:400">(optional)</span></h2><a class="small" href="#/help/ask-setup">Help</a></div>
      <p class="small muted" style="margin:0">The Ask page sends questions to the AI model server you set here. Leave it empty and the rest of shAIker works the same.</p>
      <label class="stack" style="gap:4px"><span class="small">Request type</span><select id="s-prov" class="text sel">
        <option value="openai" ${L.provider === 'openai' ? 'selected' : ''}>OpenAI-compatible (Ollama, LM Studio, vLLM, OpenRouter, OpenAI)</option>
        <option value="anthropic" ${L.provider === 'anthropic' ? 'selected' : ''}>Anthropic (Claude API)</option></select></label>
      <label class="stack" style="gap:4px"><span class="small">Server address</span><input class="text" id="s-url" value="${esc(L.url)}" placeholder="http://localhost:11434/v1"></label>
      <label class="stack" style="gap:4px"><span class="small">API key ${L.key_set ? `<span class="muted">(saved, ends ${esc(L.key_hint)}; leave blank to keep it)</span>` : ''}</span><input class="text" id="s-key" type="password" autocomplete="off" placeholder="${L.key_set ? '••••••••' : 'Paste the key, if the server needs one'}"></label>
      <div class="row"><button type="button" class="btn sm" id="s-test">Test connection</button><span class="small" id="s-test-out" aria-live="polite"></span></div>
      <label class="stack" style="gap:4px"><span class="small">Model</span><select id="s-model" class="text sel"><option value="${esc(L.model)}">${esc(L.model || 'Use the server default')}</option></select></label>
      <label class="small row" style="gap:8px"><input type="checkbox" id="s-think" ${L.no_think ? 'checked' : ''}> Turn off "thinking" for faster answers (Qwen and similar models)</label>
      <p class="small muted" style="margin:0" id="s-llm-st">Changes here save on their own, like the rest of this page.</p>
      <h3 class="aisle">Other assistants</h3>
      <p class="small" style="margin:0">Claude Code, Claude Desktop and other MCP clients on your network can use your bar and the drink library at this address: <code class="cpy">${esc(location.origin)}/mcp</code>. <a href="#/help/mcp">How to connect</a></p></section>
    <section class="panel stack" id="backup"><div class="row" style="justify-content:space-between"><h2>Backup &amp; restore</h2><a class="small" href="#/help/backup">Help</a></div>
      <p class="small muted" style="margin:0">Download a copy to keep somewhere safe, or bring one back. The API key is never included.</p>
      <div class="bkgrid">
        <a class="bkopt" href="/api/backup" download><strong>Download a backup</strong><span class="small muted" id="bk-info">Your bar, party list, history, favorites, settings and the drinks and syrups you added. Small file.</span></a>
        <a class="bkopt" href="/api/backup?photos=1" download><strong>Backup with photos</strong><span class="small muted" id="bk-size">Everything above plus photos you uploaded.</span></a>
      </div>
      <h3 class="aisle">Restore</h3>
      <div class="row"><label class="btn sm filepick"><input type="file" id="rs-file" accept=".zip,application/zip" class="vh">Choose a backup file</label><label class="small row" style="gap:6px"><input type="checkbox" id="rs-rec" checked> Also restore the drinks, syrups and photos in the file</label></div>
      <div id="rs-out" class="small" aria-live="polite"></div>
    </section>
    <a class="panel aboutlink" href="#/about"><span><strong>About shAIker</strong><span class="small muted">Version ${APP.version}, license, credits and ways to support it</span></span><span aria-hidden="true">→</span></a></div>`;
  const eg = () => { const m = S.cfg.units; $('#s-units-eg').textContent = m === 'oz' ? 'Example: 2 oz gin, ¾ oz lime juice' : m === 'ml' ? 'Example: 60 ml gin, 22.5 ml lime juice' : 'Example: 6 cl gin, 2.25 cl lime juice'; };
  eg();
  onSeg($('#s-units'), async (v, b) => { await api('settings', { units: v }); S.cfg.units = v; $('#s-units').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); eg(); toast('Units saved'); });
  $('#s-people').onchange = async (e) => { await api('settings', { people: e.target.value }); toast('Names saved'); };
  const saveLlm = async (extra = {}) => { await api('settings', Object.assign({ llm_provider: $('#s-prov').value, llm_url: $('#s-url').value.trim(), llm_model: $('#s-model').value, llm_no_think: $('#s-think').checked }, extra)); $('#s-llm-st').textContent = 'Saved.'; };
  $('#s-prov').onchange = () => { if (!$('#s-url').value.trim() && $('#s-prov').value === 'anthropic') $('#s-url').value = 'https://api.anthropic.com/v1'; saveLlm({ llm_model: '' }); };
  $('#s-url').onchange = () => saveLlm();
  $('#s-model').onchange = () => saveLlm();
  $('#s-think').onchange = () => saveLlm();
  $('#s-key').onchange = async (e) => { if (e.target.value) { await saveLlm({ llm_key: e.target.value }); e.target.value = ''; e.target.placeholder = '••••••••'; toast('Key saved'); } };
  $('#s-test').onclick = async () => {
    const out = $('#s-test-out'); out.textContent = 'Testing...';
    const r = await api('settings/test', { provider: $('#s-prov').value, url: $('#s-url').value.trim(), key: $('#s-key').value || undefined });
    if (!r.ok) { out.innerHTML = `<span class="spoiltxt">Couldn't connect: ${esc(String(r.error).slice(0, 160))}</span>`; return; }
    out.innerHTML = `<span class="ok">Connected.</span> ${plural(r.models.length, 'model')} found.`;
    const cur = $('#s-model').value;
    $('#s-model').innerHTML = '<option value="">Use the server default</option>' + r.models.map((m) => `<option ${m === cur ? 'selected' : ''}>${esc(m)}</option>`).join('');
  };
  api('backup/info').then((i) => { if ($('#bk-size')) $('#bk-size').textContent = `Everything above plus photos you uploaded${i.photos_mb ? `, about ${i.photos_mb} MB` : ''}.`; if ($('#bk-info')) $('#bk-info').textContent = `Your bar (${plural(i.bar, 'item')}), party list, history, favorites, settings and the ${plural(i.my_drinks, 'drink')} you added. Small file.`; });
  $('#rs-file').onchange = async () => {
    const f = $('#rs-file').files[0]; if (!f) return;
    const out = $('#rs-out'); out.textContent = 'Checking the file...';
    const r = await (await fetch('/api/restore?check=1', { method: 'POST', body: f })).json();
    if (!r.ok) { out.innerHTML = `<span class="spoiltxt">${esc(r.error || "This file can't be restored.")}</span>`; return; }
    const m = r.manifest, k = m.counts || {};
    out.innerHTML = `<div class="callout warn" style="margin-top:4px"><div><strong>Restore the backup from ${esc(new Date(m.created).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))}?</strong>
      <p style="margin:4px 0 0">It holds ${plural(k.bar || 0, 'bar item')}, ${plural(k.party || 0, 'party drink')}, ${plural(k.made || 0, 'logged drink')} and ${plural(m.my_drinks || 0, 'drink')} you added${m.photos ? `, plus ${plural(m.photos, 'photo')}` : ''}. This replaces the bar, party list, history and settings you have now. A copy of the current data is saved first.</p>
      <div class="row" style="margin-top:8px"><button type="button" class="btn sm primary" id="rs-go">Restore</button><button type="button" class="btn sm" id="rs-no">Cancel</button></div></div></div>`;
    $('#rs-no').onclick = () => { out.innerHTML = ''; $('#rs-file').value = ''; };
    $('#rs-go').onclick = async () => {
      $('#rs-go').disabled = true; $('#rs-go').textContent = 'Restoring...';
      const res = await (await fetch('/api/restore?drinks=' + ($('#rs-rec').checked ? 1 : 0), { method: 'POST', body: f })).json();
      if (res.ok) { S.cards = null; S.meta = null; toast('Backup restored'); await refreshParty(); await loadCfg(); out.innerHTML = `<span class="ok">Restored.</span> ${plural((res.restored || {}).bar || 0, 'bar item')} and ${plural(res.my_drinks, 'drink')} of your own brought back. Your previous data was saved as ${esc(res.safety_copy)}.`; }
      else out.innerHTML = `<span class="spoiltxt">${esc(res.error)}</span>`;
    };
  };
}

// ---------- about and credits ----------
const SUPPORT = [['Support on Ko-fi', 'https://ko-fi.com/distantsoil', '<path d="M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 9h1.500a2.500 2.500 0 0 1 0 5H17M10 11.500c-1-1-2.500-.5-2.500.8 0 1.400 2.500 2.700 2.500 2.700s2.500-1.300 2.500-2.700c0-1.300-1.500-1.800-2.500-.8z"/>'],
  ['Sponsor on GitHub', 'https://github.com/sponsors/distantsoil', '<path d="M12 20.500s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.600a4.300 4.300 0 0 1 7.500 2.700c0 5.600-7.500 10.200-7.500 10.200z"/>'],
  ['Give via Stripe', 'https://donate.stripe.com/00wfZg3Hhgk3bV5eFw3Je00', '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>']];
const ext = (href, label) => `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;
async function aboutPage() {
  const M = S.meta || (S.meta = await api('meta'));
  const k = M.counts;
  app.innerHTML = `<div class="askwrap about" style="max-width:760px">
    <a href="#/settings" class="small" style="text-decoration:none">← Settings</a>
    <section class="abouthead">${LOGO(64)}
      <div><h1>${NAME}</h1><p class="muted" style="margin:4px 0 0">Version ${APP.version}</p></div></section>
    <section class="callout respcall" role="note"><div>${HELP_LINE}</div></section>
    <p class="lead">A home bar that knows what's on your shelf. Cocktails ranked by what you can make, smart substitutes, house syrups and one party shopping list, running on your own server. Your data stays with you.</p>
    <section class="panel stack"><h2>Made by</h2>
      <p style="margin:0">Mark Crowle-Groves. shAIker started as a way to answer "what can I actually make with these bottles?" without buying a new one every time.</p>
      <p class="small muted" style="margin:0">Built with AI assistance.</p></section>
    <section class="panel stack"><h2>Keep shAIker free</h2>
      <p style="margin:0">shAIker is free for home use. If it saves you a bottle or two, a contribution helps keep it going.</p>
      <div class="supgrid">${SUPPORT.map(([l, h, ic]) => `<a class="supbtn" href="${h}" target="_blank" rel="noopener"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ic}</svg>${l}</a>`).join('')}</div></section>
    <section class="panel stack"><h2>License</h2>
      <p style="margin:0">shAIker is released under the ${ext('https://polyformproject.org/licenses/noncommercial/1.0.0', 'PolyForm Noncommercial License 1.0.0')}.</p>
      <ul class="small" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:4px">
        <li>Free to use, change and share for personal, household, hobby, research and nonprofit use.</li>
        <li>Not for commercial use, such as selling it, hosting it as a paid service, or running it inside a business.</li>
        <li>For a commercial license, get in touch through ${ext(APP.repo, 'GitHub')}.</li></ul>
      <p class="small muted" style="margin:0">This is a plain-English summary. The license text is what counts.</p></section>
    <section class="panel stack"><h2>Links</h2>
      <div class="hlist" style="grid-template-columns:1fr">
        ${[['Source code', APP.repo, 'The code, and how to run your own copy with Docker', '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>'], ['Guides for setting up', APP.repo + '/wiki', 'Installing, updating, backups and connecting an AI model', '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M9 7h6"/>'], ['Report a problem or ask for a feature', APP.repo + '/issues', 'Opens GitHub Issues', '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.500v.5"/>']]
          .map(([t, h, d, ic]) => `<a href="${h}" target="_blank" rel="noopener"><span class="hic big"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ic}</svg></span><span><strong>${t}</strong><span class="small muted">${d}</span></span></a>`).join('')}</div></section>
    <section class="panel stack"><h2>Credits</h2>
      <p class="small" style="margin:0">The library holds ${plural(k.drinks, 'drink')}, ${plural(k.ingredients, 'ingredient')}, ${plural(k.substitutes, 'substitute')} and ${plural(k.syrups, 'house syrup')}. Specs are checked against published sources and written up in our own words. ${k.photos ? `${plural(k.photos, 'drink has', 'drinks have')} a photo; the rest are drawn.` : 'Every drink is drawn from its glass and color.'}</p>
      <a class="aboutlink bkopt" href="#/credits" style="flex-direction:row"><span><strong>Photo credits</strong><span class="small muted">Who took each photo, and its license</span></span><span aria-hidden="true">→</span></a>
      <p class="small" style="margin:0">Type set in Fraunces and Instrument Sans (SIL Open Font License). Built with Python, Starlette and the Model Context Protocol SDK.</p>
      <p class="small muted" style="margin:0">Brand names belong to their owners and are used only to say what goes in a drink. shAIker isn't affiliated with or endorsed by any of them.</p></section>
    <section class="callout" role="note"><div>${RESP}</div></section>
    <p class="small muted" style="text-align:center;margin:0">© 2026 M Crowle-Groves</p>
  </div>`;
}
function mdDoc(t) {
  /* Small renderer for the photo credits file: headings, paragraphs, lists, tables and links. */
  const inl = (s) => esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const L = String(t || '').split('\n'); let out = '', list = false, i = 0;
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  while (i < L.length) {
    const l = L[i];
    if (/^\s*\|/.test(l) && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(L[i + 1] || '')) {
      if (list) { out += '</ul>'; list = false; }
      const head = cells(l); i += 2; let rows = '';
      while (i < L.length && /^\s*\|/.test(L[i])) { rows += `<tr>${cells(L[i]).map((c) => `<td>${inl(c)}</td>`).join('')}</tr>`; i++; }
      out += `<div class="tscroll"><table class="itab credtab"><thead><tr>${head.map((c) => `<th>${inl(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`; continue;
    }
    const m = l.match(/^\s*[-*]\s+(.*)/);
    if (m) { if (!list) { out += '<ul>'; list = true; } out += `<li>${inl(m[1])}</li>`; i++; continue; }
    if (list) { out += '</ul>'; list = false; }
    const h = l.match(/^(#{1,4})\s+(.*)/);
    if (h) out += h[1].length === 1 ? '' : `<h${h[1].length}>${inl(h[2])}</h${h[1].length}>`;
    else if (l.trim()) out += `<p>${inl(l)}</p>`;
    i++;
  }
  return out + (list ? '</ul>' : '');
}
async function creditsPage() {
  const c = await api('credits');
  app.innerHTML = `<div class="askwrap" style="max-width:980px">
    <a href="#/about" class="small" style="text-decoration:none">← About</a>
    <div><h1>Photo credits</h1><p class="muted" style="margin:6px 0 0;max-width:68ch">${c.photos ? `${plural(c.photos, 'drink')} in the library ${c.photos === 1 ? 'has' : 'have'} a photo. Each one is used under a license that allows sharing, and is credited here. Photos were resized; nothing else was changed.` : 'The drinks in this library are drawn by shAIker, so there are no photos to credit yet.'} Every other drink is drawn by shAIker from its glass and color.</p></div>
    <section class="panel helpsec credits">${mdDoc(c.markdown) || '<p class="muted">No photo credits file was found.</p>'}</section></div>`;
}

// ---------- theme ----------
const ICON = { auto: '<path d="M12 3a9 9 0 1 0 0 18z" fill="currentColor"/><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/>',
  light: '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.900 4.900l1.400 1.400M17.700 17.700l1.400 1.400M4.900 19.100l1.400-1.400M17.700 6.300l1.400-1.400" stroke="currentColor" stroke-width="2"/>',
  dark: '<path d="M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' };
const LBL = { auto: 'follows device', light: 'light', dark: 'dark' };
function applyTheme(t) {
  localStorage.setItem('theme', t);
  const d = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = d ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = d ? '#0A1C21' : '#0B2F36';
  const b = $('#theme'); b.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">${ICON[t]}</svg>`;
  b.setAttribute('aria-label', `Theme: ${LBL[t]}. Change theme`); b.title = `Theme: ${LBL[t]}`;
}
$('#theme').onclick = () => { const order = ['auto', 'light', 'dark']; const cur = localStorage.getItem('theme') || 'auto'; const n = order[(order.indexOf(cur) + 1) % 3]; applyTheme(n); toast(`Theme: ${LBL[n]}`); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(localStorage.getItem('theme') || 'auto'));
applyTheme(localStorage.getItem('theme') || 'auto');

// ---------- router ----------
async function route() {
  const h = location.hash.slice(1) || '/';
  const nav = h.startsWith('/settings') || h.startsWith('/about') || h.startsWith('/credits') ? 'settings' : h.startsWith('/help') ? 'help' : h.startsWith('/measure') ? 'measure' : h.startsWith('/ask') ? 'ask'
    : h.startsWith('/party') ? 'party' : h.startsWith('/bar') ? 'bar' : h.startsWith('/syrups') || h.startsWith('/s/') ? 'syrups' : h.startsWith('/make') || h.startsWith('/add') ? '' : 'drinks';
  document.querySelectorAll('[data-nav]').forEach((a) => { const on = a.dataset.nav === nav; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const more = $('#morebtn'); if (more) more.classList.toggle('on', ['ask', 'measure', 'help', 'settings'].includes(nav));
  document.body.classList.toggle('making', h.startsWith('/make'));
  document.getElementById('moresheet')?.close?.();
  const bar = $('#loadbar'); clearTimeout(route.lb); route.lb = setTimeout(() => bar && bar.classList.add('on'), 150);
  try {
    if (!S.cfg) await loadCfg();
    const m = h.match(/^\/d\/([a-z0-9-]+)/), mk = h.match(/^\/make\/([a-z0-9-]+)/), sy = h.match(/^\/s\/([a-z0-9-]+)/);
    if (mk) await makeMode(mk[1]);
    else if (h.startsWith('/add')) await addPage();
    else if (m) await drinkPage(m[1]);
    else if (sy) await syrupPage(sy[1]);
    else if (nav === 'ask') { const pq = new URLSearchParams(h.split('?')[1] || '').get('q'); if (pq) history.replaceState(null, '', '#/ask'); await askPage(pq); }
    else if (nav === 'party') await partyPage();
    else if (nav === 'help') helpPage();
    else if (h.startsWith('/about')) await aboutPage();
    else if (h.startsWith('/credits')) await creditsPage();
    else if (nav === 'settings') await settingsPage();
    else if (nav === 'measure') await measurePage();
    else if (nav === 'bar') await barPage();
    else if (nav === 'syrups') await syrupsPage();
    else await browse();
    const h1 = app.querySelector('h1')?.textContent;
    document.title = h1 && h !== '/' ? `${h1} · shAIker` : 'shAIker';
  } catch (e) {
    const off = /fetch|network|load failed/i.test(e.message);
    app.innerHTML = `<section class="panel stack errbox" role="alert"><h1>${off ? "Couldn't reach shAIker" : "This page didn't load"}</h1>
      <p class="muted" style="margin:0">${off ? 'Check that this device is on the home network (or connected remotely), then try again.' : `${esc(e.message)}. Trying again usually fixes it.`}</p>
      <div class="row"><button type="button" class="btn primary" id="retry">Try again</button><a class="btn" href="#/">Go to Cocktails</a></div></section>`;
    $('#retry').onclick = route;
  }
  clearTimeout(route.lb); bar && bar.classList.remove('on');
  if (!route.first) { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
  route.first = false;
}
route.first = true;
// Keep devices in sync: when someone else changes the bar or the party list, refresh quietly.
let lastStamp = null;
async function syncCheck() {
  if (document.hidden) return;
  try {
    const { stamp, party } = await api('stamp');
    const el = $('#party-count'); if (el) { el.hidden = !party; el.textContent = party; }
    if (lastStamp && stamp !== lastStamp) {
      S.cards = null;
      const busy = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      const h = location.hash.split('?')[0];
      if (!busy && !document.querySelector('dialog[open]')) { if (h === '#/party') { await partyPage(); toast('Updated from another device'); } else if (h === '#/bar') { await barPage(); toast('Updated from another device'); } }
    }
    lastStamp = stamp;
  } catch (e) {}
}
setInterval(syncCheck, 15000);
document.addEventListener('visibilitychange', syncCheck);
window.addEventListener('focus', syncCheck);
window.addEventListener('hashchange', route);
const ms = document.getElementById('moresheet');
if (ms) { $('#morebtn').onclick = () => ms.showModal(); ms.addEventListener('click', (e) => { if (e.target === ms || e.target.closest('a,[data-close]')) ms.close(); }); }
refreshParty();
route();
