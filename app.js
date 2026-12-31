/* ABSITE and oral boards trainer.
   Plain JavaScript, no build step, no network calls. Progress stays in this browser.
   Data files in /data call ABS.chapter() and ABS.chart() before this file runs. */
'use strict';
{
/* ---------- small helpers ---------- */
const $ = id => document.getElementById(id);
const h = (tag, at, ...kids) => {
  const e = document.createElement(tag);
  for (const k in at || {}) {
    const v = at[k];
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v; // only used for drawings that ship with the app
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const plural = (n, w, ws) => `${n.toLocaleString('en-US')} ${n === 1 ? w : ws || w + 's'}`;
const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
const DAY = 864e5;
const today = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 6e4) / DAY); };
const now = () => Math.floor(Date.now() / 1000);
const clock = s => { s = Math.max(0, Math.round(s)); const H = Math.floor(s / 3600), M = Math.floor(s % 3600 / 60), S = String(s % 60).padStart(2, '0'); return H ? `${H}:${String(M).padStart(2, '0')}:${S}` : `${M}:${S}`; };
const dateOf = ts => new Date(ts * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/* Long answers read better as a list. Split on sentence ends, not on "vs." or "E. coli". */
const NOSPLIT = /(?:\b(?:vs|Dr|St|No|approx|etc|al|e\.g|i\.e|Fig|sp|spp)|\b[A-Z])\.$/;
const lines = text => text.split('\n').flatMap(l => {
  if (l.length < 90) return [l];
  const out = []; let cur = '';
  for (const p of l.replace(/([a-z0-9%)\]"'.]{2}[.?!]) (?=[A-Z0-9<>≤≥"'(])/g, '$1\u0001').split('\u0001')) {
    cur = cur ? cur + ' ' + p : p;
    if (!NOSPLIT.test(cur)) { out.push(cur); cur = ''; }
  }
  if (cur) out.push(cur);
  return out;
}).filter(Boolean);
const prose = text => { const L = lines(text); return L.length < 2 ? h('p', null, text) : h('ul', { class: 'pts' }, L.map(x => h('li', null, x))); };

/* ---------- content ---------- */
const CH = ABS.chapters.slice().sort((a, b) => a.id - b.id);
const IX = new Map();
for (const c of CH) {
  for (const x of c.cards) IX.set(x.id, { k: 'card', c, x });
  for (const x of c.questions) IX.set(x.id, { k: 'q', c, x });
  for (const x of c.cases) IX.set(x.id, { k: 'case', c, x });
}
const chOf = id => CH.find(c => c.id === id);
/* Share of the exam per chapter, from the ABS content outline (percent). */
const W = { 1: 1, 2: 1.7, 3: 1.1, 4: 2.5, 5: 2.5, 6: 1, 7: 7, 8: 1.2, 9: 3.5, 10: 5.5, 11: 2, 12: 4, 13: 2, 14: 4, 15: 3, 16: 5, 17: 7, 18: 1, 19: 4.5, 20: 3.5, 21: 3, 22: 3, 23: 2, 24: 1, 25: 1, 26: 2, 27: 5, 28: 1, 29: 2, 30: 5.5, 31: 3, 32: 3.5, 33: 3, 34: 1.5, 35: 0 };

/* ---------- saved progress ---------- */
const PRE = 'absite5.';
let canSave = true;
const LS = {
  get(k, d) { try { const v = localStorage.getItem(PRE + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(PRE + k, JSON.stringify(v)); } catch (e) { canSave = false; } },
  del(k) { try { localStorage.removeItem(PRE + k); } catch (e) { /* nothing saved */ } }
};
const raw = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
/* cards {id:[level,dueDay,time]}  qs {id:[tries,right,time]}  redo {id:[level,dueDay,time]}
   cases {id:[tries,last%,best%,passed,dueDay,time]}  days {day:[answered,right,cards,cases]} */
const DB = {};
const empty = () => ({ cards: {}, qs: {}, redo: {}, cases: {}, days: {}, mocks: [], rooms: [], newc: [0, 0], cfg: { cap: 20, deep: 0, end: 0, say: 0 } });
const PARTS = Object.keys(empty());
for (const k of PARTS) DB[k] = LS.get(k, null);
if (!DB.cards && !DB.qs) { // first run: bring over progress from version 1 of this trainer
  const srs = raw('pk4_srs', null);
  if (srs) {
    DB.cards = srs; DB.qs = raw('pk4_qs', {}); DB.redo = raw('pk4_qr', {}); DB.days = raw('pk4_day', {});
    DB.mocks = raw('pk4_mock', []); DB.newc = raw('pk4_new', [0, 0]);
    const cap = raw('pk4_cfg', {}).cap; if (Number.isFinite(cap)) DB.cfg = { cap };
  }
}
{ const e = empty(); for (const k of PARTS) DB[k] = k === 'cfg' ? { ...e.cfg, ...DB.cfg } : DB[k] || e[k]; }
const save = (...ks) => ks.forEach(k => LS.set(k, DB[k]));
save(...PARTS);
const tally = (i, n = 1) => { const t = today(), d = (DB.days[t] || [0, 0, 0, 0]).slice(); while (d.length < 4) d.push(0); d[i] += n; DB.days[t] = d; save('days'); };

const shown = x => DB.cfg.deep || !x.d;
const cardsOf = c => c.cards.filter(shown), qsOf = c => c.questions.filter(shown);

/* cards: again = back today; got it = 1, 3, 7, 21, 60, 120 days */
const GAP = [1, 3, 7, 21, 60, 120];
const lvl = id => { const e = DB.cards[id]; return e && e[0] >= 0 ? e[0] : -1; };
const cardState = id => { const e = DB.cards[id]; return !e || e[0] < 0 ? 'new' : e[1] <= today() ? 'due' : 'later'; };
const newLeft = () => DB.cfg.cap ? Math.max(0, DB.cfg.cap - (DB.newc[0] === today() ? DB.newc[1] : 0)) : Infinity;
/* missed questions come back after 1, 3, 7 and 21 days */
const RGAP = [1, 3, 7, 21];
const redoDue = id => { const e = DB.redo[id]; return !!e && e[0] >= 0 && e[1] <= today(); };
const tries = id => (DB.qs[id] || [0])[0];
const solid = id => tries(id) > 0 && !(DB.redo[id] && DB.redo[id][0] >= 0);
function record(id, ok) {
  const e = DB.qs[id] || [0, 0, 0], r = DB.redo[id], t = today();
  DB.qs[id] = [e[0] + 1, e[1] + (ok ? 1 : 0), now()];
  if (!ok) DB.redo[id] = [0, t + RGAP[0], now()];
  else if (r && r[0] >= 0 && r[1] <= t) { const l = r[0] + 1; DB.redo[id] = l >= RGAP.length ? [-1, 0, now()] : [l, t + RGAP[l], now()]; }
  save('qs', 'redo'); tally(0); if (ok) tally(1);
}
const caseDue = id => { const e = DB.cases[id]; return !!e && e[4] <= today(); };
const known = c => {
  const a = cardsOf(c), b = qsOf(c), k = a.filter(x => lvl(x.id) >= 2).length + b.filter(x => solid(x.id)).length + c.cases.filter(x => (DB.cases[x.id] || [])[3]).length;
  return k / Math.max(1, a.length + b.length + c.cases.length);
};
const allCards = () => CH.flatMap(cardsOf), allQs = () => CH.flatMap(qsOf), allCases = () => CH.flatMap(c => c.cases);
const dueCards = L => L.filter(x => cardState(x.id) === 'due').sort((a, b) => DB.cards[a.id][1] - DB.cards[b.id][1]);
const newCards = L => L.filter(x => cardState(x.id) === 'new');

/* Pick n items so that chapters show up as often as they do on the exam. */
function spread(n, pool) {
  const P = shuffle(CH.filter(c => W[c.id])).map(c => ({ w: W[c.id], p: pool(c) })).filter(z => z.p.length);
  const tot = P.reduce((s, z) => s + z.w, 0), out = []; if (!tot) return out;
  const start = Math.random(); let i = 0, acc = P[0].w;
  for (let k = 0; k < n; k++) { const u = (k + start) * tot / n; while (u >= acc && i < P.length - 1) { i++; acc += P[i].w; } if (P[i].p.length) out.push(P[i].p.shift()); }
  const rest = shuffle(P.flatMap(z => z.p)); while (out.length < n && rest.length) out.push(rest.pop());
  return shuffle(out);
}
/* Unseen first, then missed, then the ones answered longest ago. */
const fresh = L => shuffle(L).map(x => [x, tries(x.id) ? (solid(x.id) ? 1e10 + DB.qs[x.id][2] : 1e6) : x.v ? 0 : Math.random() < .5 ? 0 : 1]).sort((a, b) => a[1] - b[1]).map(z => z[0]);

/* ---------- reading aloud (works offline on most phones) ---------- */
const voice = 'speechSynthesis' in window;
const hush = () => { if (voice) speechSynthesis.cancel(); };
const say = t => { if (!voice) return; hush(); const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = 1; speechSynthesis.speak(u); };

/* ---------- pieces used on several screens ---------- */
const field = $('field'), dock = $('dock');
const ICON = {
  cards: '<rect x="3" y="7" width="13" height="14" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12"/>',
  list: '<path d="M10 6h11M10 12h11M10 18h11"/><path d="m3 6 1.5 1.5L7 4.5M3 12l1.5 1.5L7 10.5M3 18l1.5 1.5L7 16.5"/>',
  talk: '<path d="M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>',
  clock: '<circle cx="12" cy="14" r="7.5"/><path d="M12 10v4l2.5 2M9.5 2.5h5M12 2.5v4"/>',
  again: '<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><path d="M4 3.5v5h5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'
};
const icon = k => h('span', { class: 'ic', 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24">${ICON[k]}</svg>` });
const btn = (label, fn, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick: fn }, label);
const link = (label, fn) => h('button', { type: 'button', class: 'link', onclick: fn }, label);
const marks = st => h('div', { class: 'marks', 'aria-hidden': 'true' }, st.map(s => h('i', { class: s || null })));
const meter = r => h('i', { class: 'mt', style: `--w:${r > 0 ? Math.max(2, Math.round(r * 100)) : 0}%` });
const closeBtn = fn => h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: fn }, icon('close'));
/* Session header: close, where you are, one extra control. */
const head = (close, mid, extra) => h('div', { class: 'hd' }, close, mid, extra || h('span'));
const pick = (label, opts, val, fn) => { const s = h('select', { onchange: e => fn(e.target.value) }, opts.map(([v, t]) => h('option', { value: v, selected: String(v) === String(val) }, t))); return h('label', { class: 'f' }, label, s); };
const sw = (label, on, fn) => h('label', { class: 'sw' }, h('span', null, label), h('input', { type: 'checkbox', role: 'switch', checked: !!on, onchange: e => fn(e.target.checked) }));
let keys = {}, tick = 0;
/* Two taps for anything that erases. */
const sure = (label, ask, fn, cls = 'no') => { const b = btn(label, () => { if (b.dataset.on) { fn(); return; } b.dataset.on = 1; b.firstChild.data = ask; setTimeout(() => { delete b.dataset.on; if (b.firstChild) b.firstChild.data = label; }, 4000); }, cls); return b; };
const tell = t => { $('live').textContent = ''; setTimeout(() => { $('live').textContent = t; }, 30); };

function show(title, body, opt = {}) {
  clearInterval(tick); hush(); keys = opt.keys || {};
  field.replaceChildren(...body.flat(9).filter(Boolean));
  if (!field.querySelector('h1')) field.prepend(h('h1', { class: 'sr' }, title)); // screen readers still get a heading
  dock.replaceChildren(...(opt.dock || []).flat(9).filter(Boolean)); dock.hidden = !dock.children.length;
  document.body.classList.toggle('run', !!opt.run); document.body.classList.toggle('bare', dock.hidden);
  document.title = title + ' | ABSITE and oral boards';
  document.querySelectorAll('#nav a').forEach(a => { const on = a.hash === '#' + (opt.nav || ''); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  if (!opt.keep) { scrollTo(0, 0); field.focus({ preventScroll: true }); }
}
let mine = 0; // hash changes made here are drawn at once, so their event can be ignored
const go = name => { if (location.hash !== '#' + name) { mine++; location.hash = name; } route(); };

/* ---------- study ---------- */
let run = LS.get('run', null), exam = LS.get('exam', null);
const keepRun = () => run ? LS.set('run', run) : LS.del('run');
const runName = r => r.t === 'cards' ? (r.title === 'Cards' ? 'Cards' : `${r.title}: cards`) : r.t === 'questions' ? `${/questions$/.test(r.title) ? r.title : r.title + ': questions'}, ${Math.min(r.i + 1, r.ids.length)} of ${r.ids.length}` : r.t === 'room' ? `Exam room: case ${r.k + 1} of ${r.ids.length}` : 'Oral boards';
const act = (ic, title, sub, label, fn, main) => { const b = btn(label, fn, main ? 'go' : ''); b.setAttribute('aria-label', `${label}: ${title}`); return h('div', { class: 'act' }, icon(ic), h('h2', null, title), b, sub && h('p', { class: 'sub' }, sub)); };

function vStudy() {
  if (run && run.t === 'case' && run.cur.done) { run = null; keepRun(); }
  const C = allCards(), due = dueCards(C).length, fr = Math.min(newLeft(), newCards(C).length), miss = allQs().filter(x => redoDue(x.id)).length;
  const cs = allCases().filter(x => caseDue(x.id)).length, d = DB.days[today()] || [0, 0, 0, 0];
  const did = [d[2] && plural(d[2], 'card'), d[0] && plural(d[0], 'question'), d[3] && plural(d[3], 'case')].filter(Boolean).join(', ');
  show('Study', [
    h('h1', null, 'Today'),
    did && h('p', { class: 'sub', style: 'margin-top:6px' }, `Done: ${did}`),
    exam && act('clock', 'Mock exam', `${Object.keys(exam.ans).length} of ${exam.ids.length} answered, ${clock(exam.ids.length * 72 - exam.used)} left`, 'Resume', () => go('exam'), true),
    run && act('again', 'Continue', runName(run), 'Resume', () => go(run.t === 'room' ? 'case' : run.t), !exam),
    act('cards', 'Cards', due || fr ? [due && `${due} due`, fr && `${fr} new`].filter(Boolean).join(', ') : 'Done for today', due || fr ? 'Start' : '20 more', () => startCards('Cards', C, !(due || fr) && 20), !run && !exam),
    miss > 0 && act('again', 'Missed questions', `${miss}`, 'Start', () => startQs('Missed questions', shuffle(allQs().filter(x => redoDue(x.id))).slice(0, 20))),
    act('list', 'Questions', '10 mixed', 'Start', () => startQs('Mixed questions', spread(10, c => fresh(qsOf(c))))),
    act('talk', 'Oral boards', cs ? `${plural(cs, 'case')} to repeat` : '1 case', 'Start', () => startCase(cs ? shuffle(allCases().filter(x => caseDue(x.id)))[0] : nextCase())),
    h('section', { class: 'blk' }, h('h2', null, 'Chapters'),
      h('ul', { class: 'lst cols' }, CH.filter(c => qsOf(c).length).map(c => { const k = known(c), n = cardsOf(c).filter(x => cardState(x.id) === 'due').length; return h('li', null, h('a', { href: '#chapter-' + c.id }, h('span', null, c.title), h('span', { class: 'sub num' }, n ? `${n} due` : k ? `${Math.max(1, Math.round(k * 100))}%` : ''), meter(k))); })),
      sw('Subspecialty topics', DB.cfg.deep, v => { DB.cfg.deep = v ? 1 : 0; save('cfg'); const y = scrollY; route(); scrollTo(0, y); }))
  ], { nav: 'study' });
}
/* Untried cases first, weighted by the exam. */
const nextCase = () => { const un = c => shuffle(c.cases.filter(x => !DB.cases[x.id])); return spread(1, c => un(c))[0] || shuffle(allCases()).sort((a, b) => DB.cases[a.id][4] - DB.cases[b.id][4])[0]; };

const chView = {};
function vChapter(id) {
  const c = chOf(id); if (!c) return go('study');
  const o = chView[id] = chView[id] || { t: '', k: '' }, C = cardsOf(c), Q = qsOf(c), top = [...new Set([...C, ...Q].map(x => x.t))].sort((a, b) => (a === 'Other') - (b === 'Other') || (a === 'Numbers') - (b === 'Numbers') || a.localeCompare(b));
  if (o.t && !top.includes(o.t)) o.t = '';
  const inT = x => !o.t || x.t === o.t, cs = C.filter(inT), qs = Q.filter(inT).filter(x => !o.k || (o.k === 'v') === !!x.v);
  const due = dueCards(cs).length, nw = newCards(cs).length, seen = qs.filter(x => tries(x.id)), R = seen.reduce((s, x) => s + DB.qs[x.id][1], 0), T = seen.reduce((s, x) => s + DB.qs[x.id][0], 0);
  const name = c.title + (o.t ? `, ${o.t.toLowerCase()}` : ''), charts = ABS.charts.filter(z => z.ch === id);
  show(c.title, [
    h('h1', null, c.title),
    h('div', { class: 'pr' }, meter(known(c)), h('span', { class: 'sub num' }, `${Math.round(known(c) * 100)}%`)),
    h('div', { class: 'two', style: 'margin-top:16px' },
      pick('Topic', [['', 'All topics'], ...top.map(t => [t, t])], o.t, v => { o.t = v; vChapter(id); }),
      pick('Questions', [['', 'All'], ['v', 'Vignettes'], ['s', 'Quick']], o.k, v => { o.k = v; vChapter(id); })),
    cs.length > 0 && act('cards', 'Cards', due || nw ? [due && `${due} due`, nw && `${nw} new`].filter(Boolean).join(', ') : 'Done for today', due || nw ? 'Start' : 'Repeat', () => due || nw ? startCards(name, cs) : startCards(name, cs, 0, true), true),
    cs.length > 0 && (due || nw) && due + nw < cs.length && act('again', 'All cards', `${cs.length}`, 'Start', () => startCards(name, cs, 0, true)),
    qs.length > 0 && act('list', 'Questions', T ? `${seen.length} of ${qs.length} done, ${pct(R, T)}% right` : `${qs.length}`, 'Start', () => startQs(name, fresh(qs).slice(0, 10))),
    c.cases.length > 0 && h('section', { class: 'blk' }, h('h2', null, 'Oral boards'), h('ul', { class: 'lst' }, c.cases.map(caseRow))),
    charts.length > 0 && h('section', { class: 'blk' }, h('h2', null, 'Charts'), h('ul', { class: 'lst' }, charts.map(chartRow)))
  ], { nav: 'study' });
}
const chartRow = z => h('li', null, h('a', { href: '#chart-' + z.id }, h('span', null, z.title), h('span', { class: 'sub' }, z.model ? '3D' : z.svg ? 'Drawing' : 'Table')));
const caseRow = x => { const e = DB.cases[x.id]; return h('li', null, h('button', { type: 'button', class: 'r', onclick: () => startCase(x) }, h('span', null, x.title), h('span', { class: e ? 'num ' + (e[3] ? 'pass' : 'fail') : 'sub' }, e ? `${e[1]}%` : 'New'), e && h('span', { class: 'sub all' }, x.t + (caseDue(x.id) ? ', due again' : '')))); };

/* ---------- cards ---------- */
function startCards(title, L, extra = 0, all = false) {
  if (!L.length) return;
  const q = all ? shuffle(L) : [...dueCards(L), ...shuffle(newCards(L)).slice(0, extra || newLeft())];
  run = { t: 'cards', title, q: q.map(x => x.id), all: all ? 1 : 0, set: [], n: 0 }; keepRun(); go('cards');
}
const SET = 20;
function vCards(open) {
  if (!run || run.t !== 'cards') return go('study');
  run.q = run.q.filter(id => IX.has(id));
  const over = !run.q.length || run.set.length >= SET;
  if (over) return vCardsDone();
  const id = run.q[0], { x, c } = IX.get(id), st = cardState(id), l = Math.max(0, lvl(id)), gap = GAP[Math.min(l + 1, GAP.length) - 1];
  const size = Math.min(SET, run.set.length + run.q.length), hold = run.all && st === 'later';
  const rate = ok => {
    run.undo = { id, e: DB.cards[id] || null, newc: DB.newc.slice(), q: run.q.slice(), set: run.set.slice(), n: run.n };
    if (st === 'new') { DB.newc = [today(), (DB.newc[0] === today() ? DB.newc[1] : 0) + 1]; save('newc'); }
    run.q.shift(); run.set.push(ok ? 1 : 0); run.n++;
    if (ok) { if (!hold) DB.cards[id] = [Math.min(l + 1, GAP.length), today() + gap, now()]; }
    else { DB.cards[id] = [0, today(), now()]; run.q.splice(Math.min(run.q.length, 4), 0, id); }
    save('cards'); tally(2); keepRun(); vCards();
  };
  show(run.title, [
    head(closeBtn(() => go('study')), h('span', { class: 'num' }, `${run.set.length + 1} of ${size}`), run.undo && link('Undo', undoCard)),
    marks(Array.from({ length: size }, (_, i) => i < run.set.length ? (run.set[i] ? 'y' : 'n') : i === run.set.length ? 'c' : '')),
    h('p', { class: 'sub', style: 'margin-top:14px' }, `${c.title}: ${x.t}`),
    h('div', { class: 'q', id: 'cardQ' }, x.q),
    open && h('div', { class: 'a' }, prose(x.a))
  ], {
    run: true, keep: open,
    dock: open ? [btn('Missed it', () => rate(false), 'no'), btn('Got it', () => rate(true), 'go')] : [btn('Show answer', () => vCards(true), 'go')],
    keys: open ? { 1: () => rate(false), 2: () => rate(true), ' ': () => rate(true), Enter: () => rate(true) } : { ' ': () => vCards(true), Enter: () => vCards(true) }
  });
  if (open) { tell(x.a); const r = field.querySelector('.a').getBoundingClientRect(); if (r.bottom > innerHeight - 90) scrollBy({ top: Math.min(r.top - 90, r.bottom - innerHeight + 110), behavior: 'smooth' }); }
}
function undoCard() {
  const u = run && run.undo; if (!u) return;
  if (u.e) DB.cards[u.id] = u.e; else delete DB.cards[u.id];
  DB.newc = u.newc; run.q = u.q; run.set = u.set; run.n = u.n; delete run.undo; save('cards', 'newc'); tally(2, -1); keepRun(); vCards(true);
}
function vCardsDone() {
  const set = run.set, y = set.filter(Boolean).length, left = run.q.length, title = run.title;
  const next = () => { run.set = []; delete run.undo; keepRun(); vCards(); }, end = () => { run = null; keepRun(); go('study'); };
  if (!left) { run = null; keepRun(); }
  show(title, [
    h('h1', null, left ? `${y} of ${set.length} right` : 'All done'),
    set.length > 0 && h('div', { style: 'margin-top:18px' }, marks(set.map(v => v ? 'y' : 'n'))),
    left ? h('p', { class: 'sub', style: 'margin-top:14px' }, `${plural(left, 'card')} left`) : set.length > 0 && h('p', { class: 'sub', style: 'margin-top:14px' }, `${y} of ${set.length} right`)
  ], { run: true, dock: left ? [btn('Done', () => go('study')), btn(left > 1 ? `Next ${Math.min(SET, left)}` : 'Next', next, 'go')] : [btn('Done', end, 'go')], keys: left ? { Enter: next } : { Enter: end } });
}

/* ---------- questions ---------- */
const order = q => shuffle(q.o.map((_, i) => i));
function startQs(title, L) {
  if (!L.length) return;
  run = { t: 'questions', title, ids: L.map(x => x.id), i: 0, ans: {}, ord: {} }; keepRun(); go('questions');
}
const optList = (x, ord, sel, done, fn) => h('ol', { class: 'opts' }, ord.map((o, j) => {
  const cls = done ? (o === x.k ? 'ok' : o === sel ? 'no' : 'dim') : o === sel ? 'pick' : null;
  return h('li', null, h('button', { type: 'button', class: cls, disabled: !!done, 'aria-pressed': !done && fn && sel !== undefined ? String(o === sel) : null, onclick: () => fn(o) },
    h('b', { 'aria-hidden': 'true' }, 'ABCDE'[j]), h('span', null, x.o[o], done && (o === x.k || o === sel) && h('span', { class: 'sr' }, o === x.k ? ' (correct answer)' : ' (your answer)')),
    done && o !== x.k && x.w && x.w[o] && h('small', null, x.w[o])));
}));
function vQuestions() {
  if (!run || run.t !== 'questions') return go('study');
  run.ids = run.ids.filter(id => IX.has(id)); if (!run.ids.length) { run = null; keepRun(); return go('study'); }
  if (run.i >= run.ids.length) return vQsDone();
  const id = run.ids[run.i], { x, c } = IX.get(id), ord = run.ord[id] = run.ord[id] || order(x), sel = run.ans[id], done = sel !== undefined, ok = sel === x.k;
  const choose = o => { if (run.ans[id] !== undefined) return; run.ans[id] = o; record(id, o === x.k); keepRun(); vQuestions(); tell(o === x.k ? 'Correct.' : 'Incorrect. The answer is ' + x.o[x.k]); const v = field.querySelector('.verdict').getBoundingClientRect(); if (v.top < 60 || v.top > innerHeight - 220) scrollBy({ top: v.top - 90, behavior: 'smooth' }); };
  const next = () => { run.i++; keepRun(); vQuestions(); };
  const ks = {}; if (!done) ord.forEach((o, j) => { ks[j + 1] = ks['abcde'[j]] = () => choose(o); }); else ks.Enter = ks[' '] = next;
  keepRun();
  show(run.title, [
    head(closeBtn(() => go('study')), h('span', { class: 'num' }, `${run.i + 1} of ${run.ids.length}`)),
    marks(run.ids.map((q, i) => i < run.i || (i === run.i && done) ? (run.ans[q] === IX.get(q).x.k ? 'y' : 'n') : i === run.i ? 'c' : '')),
    done && h('p', { class: 'sub', style: 'margin-top:14px' }, `${c.title}: ${x.t}`),
    h('div', { class: 'q' + (x.q.length > 150 ? ' v' : '') }, x.q),
    done && h('div', { class: 'verdict ' + (ok ? 'y' : 'n') }, h('h2', null, ok ? 'Correct' : `Answer: ${'ABCDE'[ord.indexOf(x.k)]}`), prose(x.e)),
    optList(x, ord, sel, done, choose)
  ], { run: true, keep: done, dock: done ? [btn(run.i + 1 < run.ids.length ? 'Next' : 'See score', next, 'go')] : [], keys: ks });
}
const reviewItem = (id, sel, ord) => { const { x, c } = IX.get(id), od = ord || x.o.map((_, i) => i); return h('details', { class: 'blk', style: 'margin-top:0;padding-top:4px' }, h('summary', null, h('span', null, x.q.length > 110 ? x.q.slice(0, 105).replace(/\s\S*$/, '') + ' ...' : x.q)), h('p', { class: 'sub' }, `${c.title}: ${x.t}`), h('p', { style: 'margin-top:8px' }, x.q), h('div', { class: 'verdict' }, prose(x.e)), optList(x, od, sel, true)); };
function vQsDone() {
  const r = run, bad = r.ids.filter(id => r.ans[id] !== IX.get(id).x.k), good = r.ids.length - bad.length;
  run = null; keepRun();
  const again = () => startQs(r.title, shuffle(bad).map(id => IX.get(id).x));
  show(r.title, [
    h('h1', null, `${good} of ${r.ids.length} right`),
    h('div', { style: 'margin-top:18px' }, marks(r.ids.map(id => r.ans[id] === IX.get(id).x.k ? 'y' : 'n'))),
    bad.length > 0 && h('section', { class: 'blk' }, h('h2', null, 'Missed'), bad.map(id => reviewItem(id, r.ans[id], r.ord[id])))
  ], { run: true, dock: [btn('Done', () => go('study'), bad.length ? '' : 'go'), bad.length > 0 && btn('Retry missed', again, 'go')], keys: { Enter: bad.length ? again : () => go('study') } });
}

/* ---------- oral boards ---------- */
let bf = { ch: '', st: '' };
function vBoards() {
  const all = allCases(), e = x => DB.cases[x.id], done = all.filter(e), ok = done.filter(x => e(x)[3]);
  const fit = x => !bf.st || (bf.st === 'new' ? !e(x) : bf.st === 'due' ? caseDue(x.id) : e(x) && !e(x)[3]);
  const L = CH.filter(c => c.cases.length && (!bf.ch || String(c.id) === bf.ch)).map(c => [c, c.cases.filter(fit)]).filter(z => z[1].length);
  show('Oral boards', [
    h('h1', null, 'Oral boards'),
    h('div', { class: 'pr' }, meter(ok.length / all.length), h('span', { class: 'sub num' }, `${ok.length} of ${all.length} passed`)),
    act('talk', 'Random case', '', 'Start', () => startCase(nextCase()), true),
    act('clock', 'Exam room', '4 cases, 30 minutes', 'Start', startRoom),
    h('div', { class: 'opt' },
      sw('Grade at the end of the case', DB.cfg.end, v => { DB.cfg.end = v ? 1 : 0; save('cfg'); }),
      voice && sw('Read questions aloud', DB.cfg.say, v => { DB.cfg.say = v ? 1 : 0; save('cfg'); if (!v) hush(); })),
    h('section', { class: 'blk' },
      h('h2', null, 'All cases'),
      h('div', { class: 'two' }, pick('Chapter', [['', 'All'], ...CH.filter(c => c.cases.length).map(c => [c.id, c.title])], bf.ch, v => { bf.ch = v; vBoards(); }), pick('Show', [['', 'All'], ['new', 'New'], ['fail', 'Not passed'], ['due', 'Due again']], bf.st, v => { bf.st = v; vBoards(); })),
      L.length ? L.map(([c, a]) => h('div', { style: 'margin-top:20px' }, h('h3', null, c.title), h('ul', { class: 'lst', style: 'margin-top:6px' }, a.map(caseRow)))) : h('p', { class: 'sub' }, 'None'))
  ], { nav: 'boards' });
}
const blank = x => ({ id: x.id, i: 0, open: 0, tick: x.st.map(s => s.c.map(() => 0)), note: x.st.map(() => ''), bad: x.x.map(() => 0) });
function startCase(x) { if (!x) return; run = { t: 'case', ids: [x.id], k: 0, end: DB.cfg.end, cur: blank(x), res: [] }; keepRun(); go('case'); }
function startRoom() { const L = spread(4, c => shuffle(c.cases).sort((a, b) => !!DB.cases[a.id] - !!DB.cases[b.id])); run = { t: 'room', ids: L.map(x => x.id), k: 0, end: 1, left: 1800, cur: blank(L[0]), res: [] }; keepRun(); go('case'); }
/* Key points count double. 70% passes unless something on the unsafe list was done. */
function grade(x, cur) {
  let got = 0, all = 0; const miss = [];
  x.st.forEach((s, i) => s.c.forEach(([t, key], j) => { const w = key ? 2 : 1; all += w; if (cur.tick[i][j]) got += w; else if (key) miss.push([i, t]); }));
  const p = pct(got, all), unsafe = cur.bad.some(Boolean); return { p, miss, unsafe, ok: p >= 70 && !unsafe };
}
const checks = (list, vals, fn, cls = '') => h('ul', { class: 'chk ' + cls }, list.map(([t, key], j) => h('li', null, h('label', null, h('input', { type: 'checkbox', checked: !!vals[j], onchange: e => fn(j, e.target.checked) }), h('span', { class: key ? 'key' : null }, t), key ? h('span', { class: 'x2' }, '×2') : null))));
function vCase() {
  if (!run || (run.t !== 'case' && run.t !== 'room')) return go('boards');
  const cur = run.cur, it = IX.get(cur.id); if (!it) { run = null; keepRun(); return go('boards'); }
  const x = it.x, n = x.st.length, room = run.t === 'room', i = cur.i, s = x.st[i], grading = i >= n;
  const top = head(closeBtn(() => go('study')), h('span', { class: 'num', id: 'clk' }, room ? clock(run.left) : grading ? '' : `${i + 1} of ${n}`), voice && !grading && h('button', { type: 'button', class: 'x', 'aria-label': 'Read aloud', onclick: () => say((i ? '' : x.s + ' ') + s.q) }, icon('sound')));
  const line = marks(Array.from({ length: n }, (_, j) => j < i ? 'f' : j === i ? 'c' : ''));
  const setTick = (a, j, v) => { cur.tick[a][j] = v ? 1 : 0; keepRun(); };
  if (grading) return vGrade(top, x, cur);
  const back = () => { cur.i--; cur.open = !run.end; keepRun(); vCase(); };
  const onward = () => { const t = field.querySelector('textarea'); if (t) cur.note[i] = t.value; cur.i++; cur.open = 0; keepRun(); vCase(); };
  const open = () => { const t = field.querySelector('textarea'); if (t) cur.note[i] = t.value; cur.open = 1; keepRun(); vCase(); };
  const reveal = cur.open && !run.end, last = i + 1 >= n;
  show('Oral boards', [
    top, line, room && h('p', { class: 'sub', style: 'margin-top:12px' }, `Case ${run.k + 1} of ${run.ids.length}, question ${i + 1} of ${n}`),
    i ? h('details', { style: 'margin-top:12px' }, h('summary', null, 'Patient'), h('p', null, x.s), x.st.slice(1, i + 1).length > 1 && h('ul', { class: 'pts', style: 'margin-top:8px' }, x.st.slice(1, i).map(z => h('li', null, z.q)))) : h('p', { class: 'q v', style: 'margin-top:16px' }, x.s),
    h('div', { class: 'q' }, s.q),
    reveal ? [
      cur.note[i] && h('div', { class: 'say' }, h('p', { class: 'sub' }, 'Your answer'), h('p', null, cur.note[i])),
      h('section', { class: 'blk' }, h('h2', null, 'Checklist'), checks(s.c, cur.tick[i], (j, v) => setTick(i, j, v))),
      h('section', { class: 'blk' }, h('h2', null, 'Model answer'), h('p', null, s.a))
    ] : h('div', { style: 'margin-top:18px' }, h('label', { class: 'f' }, 'Your answer', h('textarea', { id: 'note', rows: 4, oninput: e => { cur.note[i] = e.target.value; } }, cur.note[i])))
  ], {
    run: true, dock: [i > 0 && btn('Back', back), reveal ? btn(last ? 'Finish' : 'Next', onward, 'go') : run.end ? btn(last ? 'Finish' : 'Next', onward, 'go') : btn('Show checklist', open, 'go')],
    keys: { Enter: reveal || run.end ? onward : open }
  });
  if (!reveal && DB.cfg.say) say((i ? '' : x.s + ' ') + s.q);
  if (room) tick = setInterval(() => { if (document.hidden) return; run.left--; const c = $('clk'); if (c) c.textContent = clock(run.left); if (run.left % 5 === 0) keepRun(); if (run.left <= 0) { clearInterval(tick); cur.i = n; keepRun(); vCase(); } }, 1000);
}
function vGrade(top, x, cur) {
  const setTick = (a, j, v) => { cur.tick[a][j] = v ? 1 : 0; keepRun(); };
  const fin = () => {
    const g = grade(x, cur), e = DB.cases[x.id] || [0, 0, 0, 0, 0, 0], t = today(), gap = !g.ok ? 1 : g.p < 85 ? 7 : e[3] && e[2] >= 85 ? 60 : 21;
    DB.cases[x.id] = [e[0] + 1, g.p, Math.max(e[2], g.p), g.ok ? 1 : 0, t + gap, now()]; save('cases'); tally(3);
    run.res.push({ id: x.id, p: g.p, ok: g.ok, miss: g.miss, unsafe: x.x.filter((_, j) => cur.bad[j]) }); cur.done = 1; keepRun(); vCaseDone();
  };
  if (cur.done) return vCaseDone();
  show('Checklist', [
    top, h('h1', null, run.end ? 'Checklist' : 'Did you do any of these?'),
    run.end && x.st.map((s, i) => h('section', { class: 'blk' }, h('h2', null, s.q), cur.note[i] && h('div', { class: 'say' }, h('p', { class: 'sub' }, 'Your answer'), h('p', null, cur.note[i])), checks(s.c, cur.tick[i], (j, v) => setTick(i, j, v)), h('p', { class: 'sub', style: 'color:var(--ink)' }, h('b', null, 'Model answer: '), s.a))),
    x.x.length > 0 && h('section', { class: run.end ? 'blk' : null }, run.end ? h('h2', null, 'Did you do any of these?') : null, checks(x.x.map(t => [t, 0]), cur.bad, (j, v) => { cur.bad[j] = v ? 1 : 0; keepRun(); }, 'bad'))
  ], { run: true, dock: [btn('Back', () => { cur.i--; cur.open = 1; keepRun(); vCase(); }), btn('See result', fin, 'go')], keys: { Enter: fin } });
}
function vCaseDone() {
  const r = run.res[run.res.length - 1], x = IX.get(r.id).x, room = run.t === 'room', more = room && run.k + 1 < run.ids.length && run.left > 0;
  const next = () => { run.k++; run.cur = blank(IX.get(run.ids[run.k]).x); keepRun(); vCase(); };
  const stop = () => { if (room) return vRoomDone(); run = null; keepRun(); go('boards'); };
  const redo = () => startCase(x);
  show('Result', [
    h('h1', null, x.t), h('p', { class: 'sub', style: 'margin-top:6px' }, x.title),
    h('p', { class: 'big num ' + (r.ok ? 'pass' : 'fail'), style: 'margin-top:18px' }, `${r.p}%`),
    h('p', { style: 'margin-top:6px;font-weight:700', class: r.ok ? 'pass' : 'fail' }, r.ok ? 'Passed' : 'Not passed'),
    r.unsafe.length > 0 && h('section', { class: 'blk' }, h('h2', { class: 'fail' }, 'Unsafe'), h('ul', { class: 'pts' }, r.unsafe.map(t => h('li', null, t)))),
    r.miss.length > 0 && h('section', { class: 'blk' }, h('h2', null, 'Missed'), h('ul', { class: 'pts' }, r.miss.map(m => h('li', null, m[1])))),
    x.p && h('section', { class: 'blk' }, h('h2', null, 'Remember'), h('p', null, x.p)),
    h('section', { class: 'blk' }, h('details', null, h('summary', null, 'Full case'), h('p', null, x.s), x.st.map(s => h('div', { style: 'margin-top:14px' }, h('h3', null, s.q), h('p', { style: 'margin-top:4px' }, s.a)))))
  ], { run: true, dock: [more ? btn('Next case', next, 'go') : [!room && btn('Try again', redo), btn(room ? 'See result' : 'Done', stop, 'go')]], keys: { Enter: more ? next : stop } });
}
function vRoomDone() {
  const R = run.res, ok = R.filter(r => r.ok).length, n = run.ids.length, av = R.length ? Math.round(R.reduce((s, r) => s + r.p, 0) / n) : 0;
  if (!run.logged) { DB.rooms.push([now(), n, ok, av, 1800 - Math.max(0, run.left)]); DB.rooms = DB.rooms.slice(-20); save('rooms'); }
  const L = run.ids.map(id => [IX.get(id).x, R.find(r => r.id === id)]), used = 1800 - Math.max(0, run.left);
  run = null; keepRun();
  show('Exam room', [
    h('h1', null, `${ok} of ${n} cases passed`), h('p', { class: 'sub num', style: 'margin-top:8px' }, `Average ${av}%, time ${clock(used)}`),
    h('ul', { class: 'lst', style: 'margin-top:18px' }, L.map(([x, r]) => h('li', null, h('button', { type: 'button', class: 'r', onclick: () => startCase(x) }, h('span', null, x.t), h('span', { class: r ? 'num ' + (r.ok ? 'pass' : 'fail') : 'sub' }, r ? `${r.p}%` : 'Not reached'), h('span', { class: 'sub all' }, x.title)))))
  ], { run: true, dock: [btn('Done', () => go('boards'), 'go')], keys: { Enter: () => go('boards') } });
}

/* ---------- timed mock ---------- */
function vMock() {
  const best = DB.mocks.slice().reverse();
  show('Mock exam', [
    h('h1', null, 'Mock exam'),
    exam && act('clock', 'In progress', `${Object.keys(exam.ans).length} of ${exam.ids.length} answered, ${clock(exam.ids.length * 72 - exam.used)} left`, 'Resume', () => go('exam'), true),
    exam ? h('div', { class: 'row', style: 'margin-top:12px' }, sure('Delete', 'Tap again to delete', () => { exam = null; LS.del('exam'); vMock(); })) :
      h('ul', { class: 'lst', style: 'margin-top:18px' }, [[25, '30 minutes'], [50, '1 hour'], [100, '2 hours'], [250, '5 hours']].map(([n, t]) => h('li', null, h('button', { type: 'button', class: 'r', onclick: () => startMock(n) }, h('span', null, `${n} questions`), h('span', { class: 'sub' }, t))))),
    best.length > 0 && h('section', { class: 'blk' }, h('h2', null, 'Past exams'), h('ul', { class: 'lst' }, best.map(m => h('li', null, h('div', { style: 'display:grid;grid-template-columns:1fr auto;padding:12px 0' }, h('span', null, `${dateOf(m[0])}: ${m[1]} questions`), h('b', { class: 'num' }, `${pct(m[2], m[1])}%`), h('span', { class: 'sub' }, `${m[2]} right in ${clock(m[3])}`)))))),
    LS.get('last', null) && h('div', null, link('Review last exam', () => go('results')))
  ], { nav: 'mock' });
}
function startMock(n) {
  const ids = spread(n, c => fresh(c.questions.filter(x => !x.d))).map(x => x.id), ord = {}; ids.forEach(id => { ord[id] = order(IX.get(id).x); });
  exam = { ids, ord, ans: {}, flag: {}, i: 0, used: 0 }; LS.set('exam', exam); go('exam');
}
let grid = false;
function vExam(keep) {
  if (!exam) return go('mock');
  const n = exam.ids.length, lim = n * 72; if (exam.used >= lim) return finishMock();
  const id = exam.ids[exam.i], { x } = IX.get(id), put = LS.set.bind(null, 'exam');
  const to = j => { exam.i = Math.max(0, Math.min(n - 1, j)); grid = false; put(exam); vExam(); };
  const choose = o => { if (exam.ans[id] === o) delete exam.ans[id]; else exam.ans[id] = o; put(exam); vExam(true); };
  const flag = () => { if (exam.flag[id]) delete exam.flag[id]; else exam.flag[id] = 1; put(exam); vExam(true); };
  const left = n - Object.keys(exam.ans).length, fl = Object.keys(exam.flag).length, ks = { ArrowLeft: () => to(exam.i - 1), ArrowRight: () => to(exam.i + 1), Enter: () => to(exam.i + 1), f: flag };
  exam.ord[id].forEach((o, j) => { ks[j + 1] = ks['abcde'[j]] = () => choose(o); });
  show('Mock exam', [
    head(link('Pause', () => { put(exam); go('mock'); }), h('b', { class: 'num', id: 'clk' }, clock(lim - exam.used)), link(grid ? 'Back' : 'All questions', () => { grid = !grid; vExam(); })),
    marks(Array.from({ length: Math.min(n, 50) }, (_, k) => { const a = Math.floor(k * n / Math.min(n, 50)), b = Math.floor((k + 1) * n / Math.min(n, 50)); return exam.i >= a && exam.i < b ? 'c' : exam.ids.slice(a, b).every(q => exam.ans[q] !== undefined) ? 'f' : ''; })),
    grid ? [
      h('h1', { style: 'margin-top:18px' }, `${n - left} of ${n} answered`), fl > 0 && h('p', { class: 'sub', style: 'margin-top:6px' }, `${fl} flagged`),
      h('div', { class: 'grid' }, exam.ids.map((q, j) => h('button', { type: 'button', class: [exam.ans[q] !== undefined && 'done', j === exam.i && 'now', exam.flag[q] && 'flag'].filter(Boolean).join(' '), 'aria-label': `Question ${j + 1}${exam.ans[q] !== undefined ? ', answered' : ', blank'}${exam.flag[q] ? ', flagged' : ''}`, onclick: () => to(j) }, j + 1))),
          ] : [
      h('div', { class: 'row', style: 'justify-content:space-between;margin-top:8px' }, h('span', { class: 'sub num' }, `Question ${exam.i + 1} of ${n}`), h('button', { type: 'button', class: 'link', 'aria-pressed': String(!!exam.flag[id]), onclick: flag }, exam.flag[id] ? 'Flagged' : 'Flag')),
      h('div', { class: 'q' + (x.q.length > 150 ? ' v' : ''), style: 'margin-top:8px' }, x.q), optList(x, exam.ord[id], exam.ans[id], false, choose)]
  ], { run: true, keep, dock: grid ? [btn('Back', () => { grid = false; vExam(); }), sure('Finish', left ? `${left} blank. Finish?` : 'Tap again to finish', finishMock, 'go')] : [btn('Previous', () => to(exam.i - 1)), exam.i + 1 < n ? btn('Next', () => to(exam.i + 1), 'go') : btn('Finish', () => { grid = true; vExam(); }, 'go')], keys: grid ? {} : ks });
  if (exam.i === 0 && !grid) dock.firstChild.disabled = true;
  let t0 = performance.now();
  tick = setInterval(() => { const t = performance.now(), dt = (t - t0) / 1000; t0 = t; if (document.hidden || dt > 20) return; exam.used += dt; const c = $('clk'); if (c) c.textContent = clock(lim - exam.used); if (Math.round(exam.used) % 5 === 0) put(exam); if (exam.used >= lim) finishMock(); }, 1000);
}
function finishMock() {
  clearInterval(tick); const E = exam; let right = 0;
  E.ids.forEach(id => { const x = IX.get(id).x, a = E.ans[id]; if (a === undefined) return; if (a === x.k) right++; record(id, a === x.k); });
  DB.mocks.push([now(), E.ids.length, right, Math.round(E.used)]); DB.mocks = DB.mocks.slice(-20); save('mocks');
  LS.set('last', { ids: E.ids, ord: E.ord, ans: E.ans, flag: E.flag, used: E.used }); exam = null; LS.del('exam'); grid = false; go('results');
}
let rf = 'miss';
function vResults() {
  const E = LS.get('last', null); if (!E) return go('mock');
  E.ids = E.ids.filter(id => IX.has(id));
  const good = id => E.ans[id] === IX.get(id).x.k, right = E.ids.filter(good).length, blankN = E.ids.filter(id => E.ans[id] === undefined).length, per = new Map();
  E.ids.forEach(id => { const c = IX.get(id).c, p = per.get(c) || [0, 0]; p[1]++; if (good(id)) p[0]++; per.set(c, p); });
  const miss = E.ids.filter(id => !good(id)), L = rf === 'miss' ? miss : rf === 'flag' ? E.ids.filter(id => E.flag[id]) : E.ids;
  show('Mock exam result', [
    h('h1', null, 'Result'), h('p', { class: 'big num', style: 'margin-top:16px' }, `${pct(right, E.ids.length)}%`),
    h('p', { class: 'sub num', style: 'margin-top:8px' }, `${right} of ${E.ids.length} right${blankN ? `, ${blankN} blank` : ''}, ${Math.round(E.used / Math.max(1, E.ids.length - blankN))} seconds a question`),
    miss.length > 0 && h('div', { style: 'margin-top:16px' }, btn('Retry missed', () => startQs('Missed questions', shuffle(miss).map(id => IX.get(id).x)), 'go')),
    h('section', { class: 'blk' }, h('h2', null, 'By chapter'), [...per].sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1] || b[1][1] - a[1][1]).map(([c, p]) => bar(c, p[0], p[1]))),
    h('section', { class: 'blk' }, h('h2', null, 'Review'), pick('Show', [['miss', `Missed (${miss.length})`], ['flag', `Flagged (${Object.keys(E.flag).length})`], ['all', `All (${E.ids.length})`]], rf, v => { rf = v; vResults(); }), L.length ? L.map(id => reviewItem(id, E.ans[id], E.ord[id])) : h('p', { class: 'sub' }, 'None'))
  ], { nav: 'mock' });
}
const bar = (c, a, b) => h('button', { type: 'button', class: 'bar', onclick: () => go('chapter-' + c.id) }, h('span', null, c.title), h('b', { class: 'num' }, `${pct(a, b)}%`), h('i', { style: `--w:${pct(a, b)}%` }), h('span', { class: 'sub' }, `${a} of ${b} right`));

/* ---------- find ---------- */
let SI = null, fq = '';
function index() {
  if (SI) return SI; SI = [];
  for (const c of CH) {
    for (const x of c.cards) SI.push({ k: 'card', c, x, t: x.q, b: x.a });
    for (const x of c.questions) SI.push({ k: 'q', c, x, t: x.q, b: x.o[x.k] + ' ' + x.e });
    for (const x of c.cases) SI.push({ k: 'case', c, x, t: x.title + ' ' + x.t, b: x.s + ' ' + x.st.map(s => s.a + ' ' + s.c.map(z => z[0]).join(' ')).join(' ') });
  }
  for (const z of ABS.charts) SI.push({ k: 'chart', c: chOf(z.ch), x: z, t: z.title, b: z.rows ? z.rows.flat().join(' ') : '' });
  SI.forEach(z => { z.lt = z.t.toLowerCase(); z.lb = z.b.toLowerCase(); }); return SI;
}
const hl = (t, ws) => { if (!ws.length) return t; const rx = new RegExp('(' + ws.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'ig'); return t.split(rx).map((p, i) => i % 2 ? h('mark', null, p) : p); };
function vFind() {
  const out = h('div', { id: 'out' }), inp = h('input', { type: 'search', id: 'fq', placeholder: 'Search', 'aria-label': 'Search', autocomplete: 'off', enterkeyhint: 'search', oninput: e => { fq = e.target.value; clearTimeout(vFind.t); vFind.t = setTimeout(list, 160); } }); inp.value = fq;
  function list() {
    const ws = fq.toLowerCase().split(/\s+/).filter(w => w.length > 1);
    if (!ws.length) { out.replaceChildren(h('section', { class: 'blk' }, h('h2', null, 'Charts'), h('ul', { class: 'lst' }, ABS.charts.slice().sort((a, b) => a.ch - b.ch).filter(z => DB.cfg.deep || z.ch !== 35).map(chartRow)))); return; }
    const R = index().filter(z => (DB.cfg.deep || !z.x.d) && ws.every(w => z.lt.includes(w) || z.lb.includes(w))).map(z => [ws.filter(w => z.lt.includes(w)).length * 2 + (z.k === 'chart' ? 3 : z.k === 'card' ? 1 : 0), z]).sort((a, b) => b[0] - a[0]).map(z => z[1]);
    const N = { chart: 'Charts', card: 'Cards', q: 'Questions', case: 'Oral boards' };
    out.replaceChildren(h('p', { class: 'sub', style: 'margin-top:14px', role: 'status' }, R.length ? plural(R.length, 'result') : 'No results'), ...Object.keys(N).map(k => {
      const a = R.filter(z => z.k === k); if (!a.length) return ''; let n = 8;
      const ul = h('ul', { class: 'lst' }), fill = () => { ul.replaceChildren(...a.slice(0, n).map(z => k === 'chart' ? chartRow(z.x) : k === 'case' ? caseRow(z.x) : h('li', null, h('details', null, h('summary', null, h('span', null, hl(k === 'q' && z.t.length > 130 ? z.t.slice(0, 125).replace(/\s\S*$/, '') + ' ...' : z.t, ws))), k === 'card' ? h('div', { style: 'padding:0 0 14px 22px' }, h('p', { class: 'sub' }, z.c.title), h('ul', { class: 'pts' }, lines(z.b).map(l => h('li', null, hl(l, ws))))) : h('div', { style: 'padding:0 0 14px 22px' }, h('p', { class: 'sub' }, z.c.title), btn('Answer', () => startQs(z.c.title, [z.x]))))))); more.hidden = n >= a.length; };
      const more = link(`Show all ${a.length}`, () => { n = a.length; fill(); }); fill();
      return h('section', { class: 'blk' }, h('h2', null, N[k]), ul, more);
    }).filter(Boolean));
  }
  show('Search', [h('h1', null, 'Search'), h('div', { style: 'margin-top:14px' }, inp), out], { nav: 'find' }); list();
}
function vChart(id) {
  const z = ABS.charts.find(c => c.id === id); if (!z) return go('find'); const c = chOf(z.ch);
  show(z.title, [
    h('h1', null, z.title), h('p', { class: 'sub', style: 'margin-top:6px' }, h('a', { href: '#chapter-' + c.id }, c.title)),
    z.model && h('iframe', { class: 'model', src: z.model, title: z.title, loading: 'lazy' }),
    z.svg && h('figure', { class: 'dg', html: z.svg }),
    z.rows && h('div', { class: 'tw' }, h('table', { class: z.head.length > 3 || z.rows.some(r => r.some(t => t.length > 55)) ? 'stack' : null }, h('thead', null, h('tr', null, z.head.map(t => h('th', { scope: 'col' }, t)))), h('tbody', null, z.rows.map(r => h('tr', null, r.map((t, i) => h('td', { 'data-l': z.head[i] }, t))))))),
    z.notes && z.notes.length > 0 && h('ul', { class: 'pts', style: 'margin-top:18px' }, z.notes.map(t => h('li', null, t)))
  ], { nav: 'find' });
}

/* ---------- progress ---------- */
function vProgress(msg) {
  const t = today(), act1 = d => { const x = DB.days[d]; return x && (x[0] || x[2] || x[3]); }; let streak = 0, d = act1(t) ? t : t - 1; while (act1(d)) { streak++; d--; }
  const last = Array.from({ length: 14 }, (_, i) => { const x = DB.days[t - 13 + i] || [0, 0, 0, 0]; return [t - 13 + i, x[0] + x[2] + (x[3] || 0)]; }), mx = Math.max(1, ...last.map(z => z[1]));
  const per = CH.map(c => { let a = 0, b = 0; c.questions.forEach(x => { const e = DB.qs[x.id]; if (e) { a += e[1]; b += e[0]; } }); return [c, a, b]; }).filter(z => z[2]).sort((a, b) => a[1] / a[2] - b[1] / b[2]);
  const tq = per.reduce((s, z) => [s[0] + z[1], s[1] + z[2]], [0, 0]), started = allCards().filter(x => lvl(x.id) >= 0).length, cs = Object.values(DB.cases);
  const stat = (n, t) => h('div', null, h('b', { class: 'num' }, n), h('span', { class: 'sub' }, t));
  const box = h('textarea', { id: 'code', rows: 3, 'aria-label': 'Code' }), note = h('p', { class: 'sub', role: 'status' }, msg || '');
  const add = btn('Add', () => { try { merge(unpack(box.value)); vProgress('Added'); $('move').scrollIntoView({ block: 'center' }); } catch (e) { note.textContent = 'That code is not complete'; } }, 'go'), drawer = h('div', { class: 'row', hidden: true }, box, add);
  const copy = btn('Copy code', async () => { const c = pack(); try { await navigator.clipboard.writeText(c); note.textContent = 'Copied'; } catch (e) { drawer.hidden = false; box.value = c; box.focus(); box.select(); note.textContent = ''; } });
  show('Progress', [
    h('h1', null, 'Progress'),
    !canSave && h('p', { class: 'verdict n', style: 'margin-top:14px' }, 'This browser window cannot save your progress.'),
    h('div', { class: 'stats' }, stat(streak, streak === 1 ? 'day in a row' : 'days in a row'), stat(tq[1] ? `${pct(tq[0], tq[1])}%` : 0, tq[1] ? `right, ${plural(tq[1], 'question')}` : 'questions'), stat(started.toLocaleString('en-US'), started === 1 ? 'card started' : 'cards started'), stat(cs.filter(e => e[3]).length, 'oral cases passed')),
    h('section', { class: 'blk' }, h('h2', null, 'Last 14 days'), h('div', { class: 'days' }, last.map(([k, n]) => h('div', null, n || '', h('i', { style: `height:${n ? Math.max(3, Math.round(n / mx * 74)) : 1}px` }), new Date(k * DAY).getUTCDate())))),
    per.length > 0 && h('section', { class: 'blk' }, h('h2', null, 'By chapter'), per.map(z => bar(...z))),
    DB.rooms.length > 0 && h('section', { class: 'blk' }, h('h2', null, 'Exam rooms'), h('ul', { class: 'pts' }, DB.rooms.slice().reverse().map(r => h('li', null, `${dateOf(r[0])}: ${r[2]} of ${r[1]} passed, average ${r[3]}%`)))),
    h('section', { class: 'blk' }, pick('New cards a day', [[10, '10'], [20, '20'], [30, '30'], [50, '50'], [100, '100'], [0, 'No limit']], DB.cfg.cap, v => { DB.cfg.cap = +v; save('cfg'); })),
    h('section', { class: 'blk', id: 'move' }, h('h2', null, 'Move to another device'), h('div', { class: 'row' }, copy, btn('Enter code', () => { drawer.hidden = !drawer.hidden; if (!drawer.hidden) { box.value = ''; box.focus(); } })), drawer, note),
    h('section', { class: 'blk' }, sure('Erase my progress', 'Tap again to erase everything', () => { ['run', 'exam', 'last'].forEach(LS.del); Object.assign(DB, empty()); run = exam = null; save(...PARTS); vProgress(); }))
  ], { nav: 'progress' });
}
/* Transfer code: base-36 numbers only, so it survives chat and email. */
const n36 = v => v.map(x => Math.round(x).toString(36)).join('.'), obj = o => Object.entries(o).map(([k, v]) => k + '.' + n36(v)).join(',');
const pack = () => ['ABS2', obj(DB.cards), obj(DB.qs), obj(DB.redo), obj(DB.cases), obj(DB.days), DB.mocks.map(n36).join(','), DB.rooms.map(n36).join(',')].join('|');
function unpack(s) {
  const p = s.replace(/\s+/g, '').split('|'), rd = (x, lo, hi) => { const o = {}; (x || '').split(',').filter(Boolean).forEach(e => { const a = e.split('.'), v = a.slice(1).map(y => parseInt(y, 36)); if (v.length < lo || v.length > hi || !v.every(Number.isFinite)) throw new Error('code'); o[a[0]] = v; }); return o; }, li = x => (x || '').split(',').filter(Boolean).map(e => e.split('.').map(y => parseInt(y, 36)));
  if (p[0] === 'ABS2' && p.length === 8) return { cards: rd(p[1], 3, 3), qs: rd(p[2], 3, 3), redo: rd(p[3], 3, 3), cases: rd(p[4], 6, 6), days: rd(p[5], 3, 4), mocks: li(p[6]), rooms: li(p[7]) };
  if (p[0] === 'ABS1' && [4, 6, 8].includes(p.length)) return { cards: rd(p[2], 3, 3), qs: rd(p[4], 3, 3), days: rd(p[5], 3, 3), redo: rd(p[6], 3, 3), mocks: li(p[7]), cases: {}, rooms: [] }; // codes from version 1
  throw new Error('code');
}
function merge(d) {
  for (const k of ['cards', 'qs', 'redo', 'cases']) for (const id in d[k]) { const a = d[k][id], b = DB[k][id]; if (!b || a[a.length - 1] > b[b.length - 1]) DB[k][id] = a; }
  for (const k in d.days) { const a = d.days[k], b = DB.days[k] || []; DB.days[k] = [0, 1, 2, 3].map(i => Math.max(a[i] || 0, b[i] || 0)); }
  for (const k of ['mocks', 'rooms']) { const have = new Set(DB[k].map(m => m[0])); DB[k] = DB[k].concat(d[k].filter(m => !have.has(m[0]))).sort((a, b) => a[0] - b[0]).slice(-20); }
  save(...PARTS);
}

/* ---------- routes, keys, updates ---------- */
function route() {
  const r = location.hash.slice(1); let m;
  if (exam) LS.set('exam', exam);
  if ((m = /^chapter-(\d+)$/.exec(r))) return vChapter(+m[1]);
  if ((m = /^chart-([a-z0-9]+)$/.exec(r))) return vChart(m[1]);
  ({ cards: vCards, questions: vQuestions, case: vCase, boards: vBoards, mock: vMock, exam: vExam, results: vResults, find: vFind, progress: vProgress }[r] || vStudy)();
}
addEventListener('hashchange', () => { if (mine) mine--; else route(); });
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if ((e.key === 'Enter' || e.key === ' ') && /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName)) return;
  const f = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (f) { e.preventDefault(); f(); }
});
$('skip').addEventListener('click', e => { e.preventDefault(); field.focus(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { keepRun(); if (exam) LS.set('exam', exam); hush(); } });
if ('serviceWorker' in navigator && isSecureContext && location.protocol !== 'file:') {
  let wanted = false;
  navigator.serviceWorker.register('sw.js').then(reg => {
    // Offer the reload only while the new copy is waiting; version 2 replaces version 1 by itself.
    const ask = w => { if (w && navigator.serviceWorker.controller) setTimeout(() => { if (w.state !== 'installed') return; $('fresh').hidden = false; $('freshBtn').onclick = () => { wanted = true; w.postMessage('go'); setTimeout(() => location.reload(), 2000); }; }, 900); };
    ask(reg.waiting); reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') ask(w); }); });
  }).catch(() => { /* offline copy not available here */ });
  navigator.serviceWorker.addEventListener('controllerchange', () => { $('fresh').hidden = true; if (wanted) { wanted = false; location.reload(); } });
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { /* the browser decides */ });
route();
}
