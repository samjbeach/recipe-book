import { uid, esc, parseIng, cleanLine, fmtNum, fmtQty, analyse, pctOf, findTimes, findAmounts, ingredientFinder, pieces, blocksHtml, fromMarkdown, toMarkdown, sortLog, diff } from './parse.js';
import { loadAll, put, del, persistent } from './store.js';
import { samples } from './samples.js';
import { PROMPT } from './prompt.js';

const $ = id => document.getElementById(id), root = document.documentElement;
const icon = n => `<svg aria-hidden="true"><use href="#${n}"/></svg>`;
const framed = self !== top, wide = matchMedia('(min-width:900px)');
const now = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 19); }; // local time
const acts = {}, submits = {};

/* ---------- state ---------- */

let recipes = [], folders = [], timers = [], bake = {}, draft = null;
let ui = { open: null, shut: [], notes: {}, paste: '', folder: '' };
const cur = () => recipes.find(r => r.id === ui.open);
const bk = (id = ui.open) => bake[id] ||= { scale: 1, ing: {}, step: {}, at: 0 };
const later = {};
const save = (k, v) => { clearTimeout(later[k]); later[k] = setTimeout(() => put(k, v()).catch(() => snack('This browser is not letting the app save. Copy anything you want to keep.')), 120); };
const saveRecipe = r => save('r:' + r.id, () => r), saveUi = () => save('ui', () => ui), saveBake = () => save('bake', () => bake), saveTimers = () => save('timers', () => timers), saveFolders = () => save('folders', () => folders), saveDraft = () => save('draft', () => draft);

/* ---------- small helpers ---------- */

const day = t => { const d = new Date(t.length > 10 ? t : t + 'T12:00'), y = d.getFullYear() === new Date().getFullYear(); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(y ? {} : { year: 'numeric' }) }); };
const clock = ms => {
  const d = new Date(ms), t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), off = Math.round((new Date(ms).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  return off === 0 ? t : off === 1 ? `tomorrow ${t}` : `${d.toLocaleDateString([], { weekday: 'short' })} ${t}`;
};
const left = ms => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, z = n => String(n).padStart(2, '0'); return h ? `${h}:${z(m)}:${z(s % 60)}` : `${m}:${z(s % 60)}`; };
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
let snackT, snackFn;
function snack(text, label, fn) {
  snackFn = fn; $('snack').innerHTML = `<span>${esc(text)}</span>${label ? `<button data-do="snack">${esc(label)}</button>` : ''}`; $('snack').classList.add('show');
  clearTimeout(snackT); snackT = setTimeout(() => $('snack').classList.remove('show'), label ? 7000 : 2200 + text.length * 45);
}
const hush = () => $('snack').classList.remove('show');
acts.snack = () => { hush(); snackFn?.(); };
// Android's back gesture closes whatever is on top.
const onBack = fn => { if (!self.CloseWatcher) return () => {}; const w = new CloseWatcher(); w.onclose = fn; return () => w.destroy(); };
async function copy(text, said) { try { await navigator.clipboard.writeText(text); snack(said); } catch { sheet(`<div class="in"><h2>Copy this</h2><textarea class="area tall" readonly>${esc(text)}</textarea><div class="acts"><button class="btn" data-do="sheet-close">Done</button></div></div>`); $('sheet').querySelector('textarea').select(); } }

const sheetEl = $('sheet');
function sheet(html, focus) { hush(); sheetEl.innerHTML = html; if (!sheetEl.open) sheetEl.showModal(); sheetEl.scrollTop = 0; const f = focus && $(focus); if (f) { f.focus(); f.select?.(); } }
acts['sheet-close'] = () => sheetEl.close();
sheetEl.addEventListener('click', e => { if (e.target === sheetEl) sheetEl.close(); });

/* ---------- reading view ---------- */

const yieldOf = r => { const m = (r.yield || '').match(/^(\d+(?:\.\d+)?)(\s*[–-]\s*\d+)?\s*(.*)$/); return m ? { n: +m[1], word: m[3], range: !!m[2] } : null; };
function yieldText(r, k) {
  const y = yieldOf(r); if (!y) return k === 1 && r.yield ? r.yield : `× ${+k.toFixed(2)}`;
  if (k === 1) return r.yield;
  const n = +(y.n * k).toFixed(2); let w = y.word;
  if (w && !/\d/.test(w)) { if (n === 1) w = w.replace(/loaves$/, 'loaf').replace(/([^s])s$/, '$1'); else if (y.n === 1) w = /loaf$/.test(w) ? w.replace(/loaf$/, 'loaves') : /s$/.test(w) ? w : w + 's'; }
  return `${n} ${w}`.trim();
}

const chip = (f, key) => `<button class="time" data-do="time" data-key="${key}" data-secs="${f.secs}" data-max="${f.max}" data-reps="${f.reps}" aria-label="Start timer, ${esc(f.text)}">${icon('clock')}<span data-was="${esc(f.text)}">${esc(f.text)}</span></button>`;
const amtHtml = (f, k) => f.fixed || k === 1 ? esc(f.text).replace(/ /g, '\u00a0') : `<span class="amt">${fmtQty(f.qty, f.qty2, f.unit, k)}</span>`;
function stepLeaf(id, k, find) {
  let n = 0;
  return text => pieces(text, [findTimes(text), findAmounts(text), find(text)]).map(f => f.k === 'text' ? esc(f.text) : f.k === 'time' ? chip(f, `${id}:${n++}`) : f.k === 'amt' ? amtHtml(f, k)
    : `${esc(f.text)} <span class="amt">${fmtQty(f.ing.qty, f.ing.qty2, f.ing.unit, k)}${f.of ? ' ' + esc(f.of) : ''}</span>`).join('');
}
const slip = e => e.changes?.length
  ? `<button class="slip chg" data-do="entry" data-id="${e.id}"><time>${day(e.t)}, recipe changed</time>${e.changes.map(c => `<span class="row">${c.a != null ? `${esc(c.l)} <s>${esc(c.a)} →</s> <b>${esc(c.b)}</b>` : esc(c.l)}</span>`).join('')}${e.text ? `<span class="why">${esc(e.text)}</span>` : ''}</button>`
  : `<button class="slip" data-do="entry" data-id="${e.id}"><time>${day(e.t)}</time><span>${esc(e.text)}</span></button>`;

function renderReader() {
  const r = cur(), keep = document.activeElement?.id;
  for (const b of ['b-edit', 'b-more']) $(b).hidden = !r;
  $('tabs').hidden = !r; $('bar-title').textContent = r?.title || '';
  if (!r) {
    $('reader').innerHTML = `<div class="blank"><h1>${recipes.length ? 'Pick a recipe' : 'No recipes yet'}</h1><p class="intro">Write one from scratch, or paste one in from Claude or Obsidian.</p><div><button class="btn" data-do="new">${icon('plus')}New recipe</button><button class="btn soft" data-do="import">${icon('in')}Import</button></div></div>`;
    return;
  }
  const b = bk(), k = b.scale, a = analyse(r), begin = ingredientFinder(a.groups), ticked = Object.keys(b.ing).length, seen = {};
  const head = (type, label, id, aside = '') => seen[type] ? '' : (seen[type] = 1, `<h2 id="${id}">${label}${aside}</h2>`);
  const groupG = s => a.groups.find(g => g.id === s.id);
  const all = r.sections.filter(s => s.type === 'steps').flatMap(s => s.steps), firstOpen = all.find(p => !b.step[p.id]), started = all.some(p => b.step[p.id]);
  let n = 0;
  const html = r.sections.map((s, i) => {
    if (s.type === 'ing') {
      const g = groupG(s);
      return head('ing', 'Ingredients', 's-ing', ticked ? '<button class="aside" data-do="untick" id="b-untick">Clear ticks</button>' : '') + `<div>${s.title ? `<h3>${esc(s.title)}${g.pct ? '<span class="aside">% of flour</span>' : ''}</h3>` : ''}<ul class="ings">${g.items.map(x => {
        const p = pctOf(g, x), key = s.id + '|' + x.raw, on = !!b.ing[key];
        return `<li data-do="ing" data-key="${esc(key)}" class="${on ? 'on' : ''}"><button class="box" role="checkbox" aria-checked="${on}" aria-label="${esc(x.name)}">${icon('tick')}</button>${x.qty != null ? `<button class="q" data-do="by" data-q="${x.qty}" data-u="${x.unit}" data-n="${esc(x.name)}" aria-label="Scale by ${esc(x.name)}">${fmtQty(x.qty, x.qty2, x.unit, k)}</button>` : '<span class="q"></span>'}<span class="n">${esc(x.name)}${x.note ? `<small>${pieces(x.note, [findAmounts(x.note)]).map(f => f.k === 'amt' ? amtHtml(f, k) : esc(f.text)).join('')}</small>` : ''}</span><span class="p">${p != null ? (p >= 10 ? Math.round(p) : +p.toFixed(1)) + '%' : ''}</span></li>`;
      }).join('')}</ul></div>`;
    }
    if (s.type === 'steps') return head('steps', 'Method', 's-steps') + `<div>${s.title ? `<h3>${esc(s.title)}</h3>` : ''}<ol class="steps">${s.steps.map(p => {
      const num = ++n, on = !!b.step[p.id], leaf = stepLeaf(p.id, k, begin(p.title, s.title)), name = p.title || `Step ${num}`;
      const title = p.title ? `<div class="t">${pieces(p.title, [findTimes(p.title)]).map(f => f.k === 'time' ? chip(f, p.id + ':t') : esc(f.text)).join('')}</div>` : '', body = p.text ? `<div class="body">${blocksHtml(p.text, leaf)}</div>` : '';
      const add = `<button class="ic add" data-do="note" data-step="${p.id}" id="n-${p.id}" aria-label="Add a note to ${esc(name)}">${icon('note')}</button>`;
      return `<li id="p-${p.id}" class="${on ? 'on' : ''}${started && p === firstOpen ? ' now' : ''}"><button class="no" data-do="step" data-id="${p.id}" id="t-${p.id}" role="checkbox" aria-checked="${on}" aria-label="${esc(name)} done"><i><span>${num}</span>${icon('tick')}</i></button><div><div class="head">${title || body.replace('class="body"', 'class="body" style="flex:1"')}${add}</div>${title ? body : ''}${r.log.filter(e => e.step === p.id).map(slip).join('')}</div></li>`;
    }).join('')}</ol></div>`;
    const leadIn = !s.title && r.sections[i + 1]?.type === 'steps';
    return (leadIn ? head('steps', 'Method', 's-steps') : `<h2>${esc(s.title || 'Notes')}</h2>`) + `<div class="prose">${blocksHtml(s.text, t => pieces(t, [findAmounts(t)]).map(f => f.k === 'amt' ? amtHtml(f, k) : esc(f.text)).join(''))}</div>`;
  });
  const cut = r.sections.findIndex(s => s.type !== 'ing'), lead = cut < 0 ? r.sections.length : cut;
  const finished = all.length && !firstOpen ? `<div class="done"><p>That's every step. How did it turn out?</p><div><button class="btn" data-do="note" id="b-how">Write it down</button><button class="btn ghost" data-do="untick">Clear ticks</button></div></div>` : '';
  const log = sortLog(r.log);
  const hyd = a.dough?.hydration, pre = a.groups.find(g => g.feeds), facts = [a.dough?.total && `<button data-do="total" data-q="${a.dough.total}" id="b-total">${fmtNum(a.dough.total * k, 'g')} g dough</button>`, hyd && `${+hyd.toFixed(1)}% hydration${a.dough.prefermented ? `, ${esc(pre ? pre.title.toLowerCase() : 'starter')} included` : ''}`].filter(Boolean);
  if (k !== 1) facts.push(`× ${+k.toFixed(2)} <button class="reset" data-do="rescale" id="b-reset">Reset</button>`);
  const marks = html.slice(lead).join('');
  $('reader').innerHTML = `<article class="${k !== 1 ? 'scaled' : ''}"><h1>${esc(r.title)}</h1>${r.intro ? `<div class="intro">${blocksHtml(r.intro)}</div>` : ''}
    <div class="cols"><div class="a"><div class="scale"><div class="step-er" role="group" aria-label="Scale"><button class="ic" data-do="less" id="b-less" aria-label="Make less">${icon('minus')}</button><b class="num" aria-live="polite">${esc(yieldText(r, k))}</b><button class="ic" data-do="moar" id="b-moar" aria-label="Make more">${icon('plus')}</button></div><div class="facts num">${facts.join('<br>')}</div></div>${html.slice(0, lead).join('')}</div>
    <div class="b">${marks}${finished}<h2 id="s-log">Log<button class="aside" data-do="note" id="b-addlog">Add a note</button></h2>${log.length ? `<div class="log">${log.map(slip).join('')}</div>` : '<p class="empty">Nothing yet. Notes you add and changes you make to the recipe are kept here by date.</p>'}</div></div></article>`;
  $('tabs').innerHTML = [['s-ing', 'Ingredients'], ['s-steps', 'Method'], ['s-log', 'Log']].filter(([id]) => $(id)).map(([id, t]) => `<button data-do="tab" data-to="${id}" id="tab-${id}">${t}</button>`).join('') + `<button class="pen" data-do="note" id="b-pen">${icon('note')}Note</button>`;
  if (keep) $(keep)?.focus({ preventScroll: true });
  spy(); tick();
}

function spy() {
  root.classList.toggle('stuck', scrollY > 70);
  const marks = ['s-ing', 's-steps', 's-log'].map($).filter(Boolean), line = innerHeight * .45, end = scrollY + innerHeight > document.body.scrollHeight - 30;
  let on = marks[0]; for (const m of marks) if (m.getBoundingClientRect().top < line) on = m; if (end && scrollY > 200) on = marks.at(-1);
  for (const b of $('tabs').querySelectorAll('[data-to]')) b.classList.toggle('here', b.dataset.to === on?.id);
}
addEventListener('scroll', spy, { passive: true }); addEventListener('resize', spy);
new ResizeObserver(() => root.style.setProperty('--footh', $('foot').offsetHeight + 'px')).observe($('foot'));

const smooth = matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth';
acts.tab = el => { // Method goes back to the step you are on
  const to = el.dataset.to, here = to === 's-steps' && document.querySelector('.steps .now'), t = here || $(to);
  scrollTo({ top: to === 's-ing' ? 0 : t.getBoundingClientRect().top + scrollY - (here ? 110 : 72), behavior: smooth });
};
function openRecipe(id, step) { const same = ui.open === id; ui.open = id; saveUi(); const b = bk(id); if (b.at && Date.now() - b.at > 5 * 864e5) bake[id] = { scale: 1, ing: {}, step: {}, at: 0 }; renderReader(); renderTree(); if (!same) scrollTo(0, 0); if (step) $('p-' + step)?.scrollIntoView({ block: 'center', behavior: smooth }); }

/* ---------- ticks and scaling ---------- */

const touch = () => { bk().at = Date.now(); saveBake(); };
acts.ing = el => { const b = bk(), key = el.dataset.key, first = !Object.keys(b.ing).length; if (b.ing[key]) delete b.ing[key]; else b.ing[key] = 1; touch(); el.classList.toggle('on', !!b.ing[key]); el.firstElementChild.setAttribute('aria-checked', !!b.ing[key]); if (first || !Object.keys(b.ing).length) renderReader(); };
acts.step = el => { const b = bk(), id = el.dataset.id; if (b.step[id]) delete b.step[id]; else b.step[id] = 1; touch(); renderReader(); };
acts.untick = () => { const b = bk(), old = [b.ing, b.step], id = ui.open; b.ing = {}; b.step = {}; touch(); renderReader(); snack('Ticks cleared', 'Undo', () => { [bk(id).ing, bk(id).step] = old; saveBake(); renderReader(); }); };
function setScale(k) { bk().scale = Math.abs(k - 1) < 1e-6 ? 1 : k; touch(); renderReader(); }
acts.rescale = () => setScale(1);
const stepSize = n => n <= 4 ? 1 : n <= 8 ? 2 : n % 4 ? 2 : n / 4;
const bump = d => { const y = yieldOf(cur()), base = y?.n || 1, s = y ? stepSize(base) : .5, n = base * bk().scale; let to = d > 0 ? Math.floor(n / s + 1e-6) * s + s : Math.ceil(n / s - 1e-6) * s - s; if (to <= 0) to = n / 2; if (d > 0 && n < s) to = s; if (to / base >= .05) setScale(to / base); };
acts.moar = () => bump(1); acts.less = () => bump(-1);
let by;
function scaleSheet(label, q, unit) {
  const k = bk().scale; by = { q, unit, k };
  sheet(`<form id="f-scale"><h2>${esc(label)}</h2><p class="lead">Type what you have and everything else follows.</p><div class="big"><input class="inp" id="i-scale" inputmode="decimal" autocomplete="off" aria-label="Amount" value="${unit && !['tsp', 'tbsp', 'cup'].includes(unit) ? fmtNum(q * k, unit) : +(q * k).toFixed(2)}"><span>${unit}</span></div>
    <div class="chips">${[.5, 1, 1.5, 2, 3].map(x => `<button type="button" data-do="preset" data-k="${x}" class="${x === k ? 'cur' : ''}">× ${x === .5 ? '½' : x === 1.5 ? '1½' : x}</button>`).join('')}</div><p class="got" id="g-scale"></p><div class="acts"><button type="button" class="btn ghost" data-do="sheet-close">Cancel</button><button class="btn">Scale recipe</button></div></form>`, 'i-scale');
  scaleGot();
}
function scaleGot() { const d = analyse(cur()).dough, k = by.k; $('g-scale').innerHTML = k > 0 ? `<b>${esc(yieldText(cur(), k))}</b>${d?.total ? `, ${fmtNum(d.total * k, 'g')} g dough` : ''}${k !== 1 && yieldOf(cur()) ? ` (× ${+k.toFixed(2)})` : ''}` : 'Enter a number above zero.'; }
acts.by = el => scaleSheet(`Scale by ${el.dataset.n}`, +el.dataset.q, el.dataset.u);
acts.total = el => scaleSheet('Scale by total dough', +el.dataset.q, 'g');
acts.preset = el => { by.k = +el.dataset.k; $('i-scale').value = +(by.q * by.k).toFixed(2); for (const b of el.parentNode.children) b.classList.toggle('cur', b === el); scaleGot(); };
submits['f-scale'] = () => { if (!(by.k > 0)) return; sheetEl.close(); setScale(by.k); };

/* ---------- timers ---------- */

let audio, loop;
function beep() {
  if (!audio) return; const t = audio.currentTime;
  [0, .22, .44].forEach((d, i) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = i === 2 ? 1175 : 880; o.type = 'triangle'; g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.5, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .2); o.connect(g).connect(audio.destination); o.start(t + d); o.stop(t + d + .22); });
  navigator.vibrate?.([180, 90, 180]);
}
acts.time = el => {
  const d = el.dataset, old = timers.find(t => t.key === d.key && t.recipe === ui.open);
  if (old) return old.due ? acts['t-stop']({ dataset: { id: old.id } }) : snack(old.left ? 'Paused' : `Rings ${clock(old.end)}`);
  const r = cur(), step = d.key.split(':')[0], all = r.sections.flatMap(s => s.steps || []), p = all.find(x => x.id === step);
  const t = { id: uid(), key: d.key, recipe: r.id, step, label: p.title || `Step ${all.indexOf(p) + 1}`, secs: +d.secs, max: +d.max, reps: +d.reps, rep: 1, end: Date.now() + d.secs * 1000 };
  timers.push(t); wake(); saveTimers(); renderDock(); touch();
  if (t.secs >= 600 && !ui.hint) { ui.hint = 1; saveUi(); snack('Keep this app on screen to hear it. Chrome can silence it once the phone locks.'); }
  if (!framed && self.Notification?.permission === 'default') Notification.requestPermission().catch(() => {});
};
const wake = () => { try { audio ||= new (self.AudioContext || self.webkitAudioContext)(); audio.resume(); } catch {} };
const T = el => timers.find(t => t.id === el.dataset.id);
const drop = t => { timers = timers.filter(x => x !== t); saveTimers(); renderDock(); };
acts['t-stop'] = el => { const t = T(el); drop(t); if (!t.due) snack(`${t.label} timer removed`, 'Undo', () => { timers.push(t); saveTimers(); renderDock(); }); };
acts['t-pause'] = el => { const t = T(el); if (t.left) { t.end = Date.now() + t.left; t.left = 0; wake(); } else t.left = Math.max(1, t.end - Date.now()); saveTimers(); renderDock(); };
acts['t-next'] = el => { const t = T(el); t.rep++; t.due = false; t.end = Date.now() + t.secs * 1000; wake(); saveTimers(); renderDock(); };
acts['t-go'] = el => { const t = T(el); t.quiet = true; openRecipe(t.recipe, t.step); };
const subOf = t => { const round = t.reps > 1 ? `Round ${t.rep} of ${t.reps}, ` : '', from = t.recipe !== ui.open ? (recipes.find(r => r.id === t.recipe)?.title || '') + ', ' : '';
  return from + (t.due ? t.max ? `${round}check it, up to ${clock(t.end + (t.max - t.secs) * 1000)}` : `${round}rang ${clock(t.end)}` : t.left ? round + 'paused' : `${round}rings ${clock(t.end)}`); };
function renderDock() {
  timers.sort((a, b) => (a.left ? Infinity : a.end) - (b.left ? Infinity : b.end));
  $('dock').innerHTML = timers.map(t => `<div class="${t.due ? 'due' : ''}"><span class="left" data-left="${t.id}"></span><button class="what" data-do="t-go" data-id="${t.id}"><span>${esc(t.label)}</span><span class="sub">${esc(cap(subOf(t)))}</span></button>${t.due ? t.rep < t.reps ? `<button class="go" data-do="t-next" data-id="${t.id}">Round ${t.rep + 1}</button><button class="ic" data-do="t-stop" data-id="${t.id}" aria-label="End timer">${icon('x')}</button>` : `<button class="go" data-do="t-stop" data-id="${t.id}">Stop</button>` : `<button class="ic" data-do="t-pause" data-id="${t.id}" aria-label="${t.left ? 'Resume' : 'Pause'}">${icon(t.left ? 'play' : 'pause')}</button><button class="ic" data-do="t-stop" data-id="${t.id}" aria-label="Remove timer">${icon('x')}</button>`}</div>`).join('');
  tick();
}
const cap = s => s && s[0].toUpperCase() + s.slice(1);
function tick() {
  const n = Date.now(); let rang = false;
  for (const t of timers) if (!t.due && !t.left && n >= t.end) { t.due = true; rang = true; t.quiet = n - t.end > 6e5; if (!t.quiet) ring(t); }
  if (rang) { saveTimers(); return renderDock(); }
  for (const c of document.querySelectorAll('.time.run,.time.due')) if (!timers.some(t => t.key === c.dataset.key && t.recipe === ui.open)) { c.classList.remove('run', 'due'); c.lastElementChild.textContent = c.lastElementChild.dataset.was; }
  for (const t of timers) {
    const s = t.due ? '+' + left(n - t.end) : left(t.left || t.end - n), el = document.querySelector(`[data-left="${t.id}"]`); if (el && el.textContent !== s) el.textContent = s;
    if (t.recipe === ui.open) { const c = document.querySelector(`.time[data-key="${t.key}"]`); if (c) { c.classList.toggle('run', !t.due); c.classList.toggle('due', !!t.due); c.lastElementChild.textContent = s; } }
  }
  clearTimeout(loop); if (timers.length) loop = setTimeout(tick, 250);
}
function ring(t) {
  let n = 0; const go = () => { if (t.quiet || !t.due || !timers.includes(t) || n++ > 14) return; beep(); setTimeout(go, 3000); }; go();
  if (document.hidden && self.Notification?.permission === 'granted') navigator.serviceWorker?.ready.then(r => r.showNotification(`${t.label} is ready`, { body: recipes.find(x => x.id === t.recipe)?.title, tag: t.id, icon: 'icons/icon-192.png', requireInteraction: true })).catch(() => {});
}

/* ---------- keep the screen on ---------- */

let lock = null, want = false;
const canWake = 'wakeLock' in navigator && document.featurePolicy?.allowsFeature?.('screen-wake-lock') !== false;
$('b-awake').hidden = !canWake;
async function setWake() { try { if (want && !lock && !document.hidden) { lock = await navigator.wakeLock.request('screen'); lock.onrelease = () => { lock = null; }; } else if (!want && lock) await lock.release(); return true; } catch { return false; } }
acts.awake = async () => { want = !want; const ok = await setWake(); if (!ok) want = false; $('b-awake').setAttribute('aria-pressed', want); snack(!ok ? 'The phone refused. Battery saver can block this.' : want ? 'Screen stays on while this is open' : 'Screen can sleep again'); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) { setWake(); tick(); if (timers.length) renderDock(); } });

/* ---------- notes and history ---------- */

acts.note = el => {
  const step = el.dataset.step || '', r = cur(), p = step && r.sections.flatMap(s => s.steps || []).find(x => x.id === step), key = r.id + ':' + step;
  sheet(`<form id="f-note" data-step="${step}"><h2>${p ? `Note on ${esc((p.title || 'this step').replace(/^./, c => c.toLowerCase()))}` : 'Add to the log'}</h2><p class="lead">${p ? 'Stays with this step.' : esc(r.title)}</p><textarea class="area yellow" id="i-note" data-key="${key}" placeholder="${p ? 'What you saw, what to do differently' : 'How it went, what to try next'}">${esc(ui.notes[key] || '')}</textarea><div class="acts"><button type="button" class="btn ghost" data-do="sheet-close">Cancel</button><button class="btn">Save note</button></div></form>`);
  const t = $('i-note'); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
};
submits['f-note'] = f => {
  const t = $('i-note'), text = t.value.trim(), r = cur(), step = f.dataset.step; if (!text) return sheetEl.close();
  const e = { id: uid(), t: now(), text, ...(step && { step }) }; r.log.push(e); delete ui.notes[t.dataset.key]; saveUi(); saveRecipe(r); sheetEl.close();
  const b = bk(), all = r.sections.flatMap(s => s.steps || []), over = !step && all.length && all.every(p => b.step[p.id]); if (over) { b.ing = {}; b.step = {}; touch(); }
  renderReader(); snack(over ? 'Note saved, ticks cleared for next time' : 'Note saved'); if (!step) document.querySelector(`[data-id="${e.id}"]`)?.scrollIntoView({ block: 'center', behavior: smooth });
};
const entry = id => cur().log.find(e => e.id === id);
acts.entry = el => editEntry(el.dataset.id);
function editEntry(id, focus) {
  const e = entry(id), c = e.changes?.length;
  sheet(`<form id="f-entry" data-id="${id}"><h2>${day(e.t)}</h2>${c ? `<div class="chg">${e.changes.map(c => `<span class="row">${c.a != null ? `${esc(c.l)} <s>${esc(c.a)} →</s> <b>${esc(c.b)}</b>` : esc(c.l)}</span>`).join('')}</div>` : ''}<textarea class="area yellow" id="i-entry" aria-label="Note" placeholder="${c ? 'Why you changed it' : ''}">${esc(e.text)}</textarea>${e.before ? `<div class="opts"><button type="button" data-do="restore" data-id="${id}">Go back to the version before this</button></div>` : ''}<div class="acts"><button type="button" class="btn ghost push" data-do="entry-del" data-id="${id}">Delete</button><button type="button" class="btn ghost" data-do="sheet-close">Cancel</button><button class="btn">Save</button></div></form>`, focus && 'i-entry');
}
submits['f-entry'] = f => { const e = entry(f.dataset.id), v = $('i-entry').value.trim(); if (!v && !e.changes?.length) return acts['entry-del']({ dataset: { id: e.id } }); e.text = v; saveRecipe(cur()); sheetEl.close(); renderReader(); };
acts['entry-del'] = el => { const r = cur(), i = r.log.findIndex(e => e.id === el.dataset.id), [e] = r.log.splice(i, 1); saveRecipe(r); sheetEl.close(); renderReader(); snack('Entry deleted', 'Undo', () => { r.log.splice(i, 0, e); saveRecipe(r); renderReader(); }); };
const shot = r => structuredClone({ title: r.title, yield: r.yield, intro: r.intro, sections: r.sections });
acts.restore = el => { const r = cur(), old = shot(r), to = structuredClone(entry(el.dataset.id).before), ch = diff(old, to), e = { id: uid(), t: now(), text: '', changes: ch.length ? ch : [{ l: 'Went back to an earlier version' }], before: old }; Object.assign(r, to); r.log.push(e); saveRecipe(r); sheetEl.close(); renderReader(); renderTree(); snack('Earlier version restored', 'Undo', () => { Object.assign(r, old); r.log = r.log.filter(x => x !== e); saveRecipe(r); renderReader(); renderTree(); }); };
function logChange(r, before) {
  const last = r.log.filter(e => !e.step).at(-1), merge = last?.changes && last.before && !last.text && Date.now() - new Date(last.t) < 18e5;
  const from = merge ? last.before : before, ch = diff(from, r);
  if (merge) r.log = r.log.filter(e => e !== last);
  if (!ch.length) return null;
  const e = { id: uid(), t: now(), text: '', changes: ch, before: from }; r.log.push(e); return e;
}

/* ---------- drawer ---------- */

const allFolders = () => { const s = new Set(); for (const f of [...folders, ...recipes.map(r => r.folder)]) { const p = (f || '').split('/').filter(Boolean); p.forEach((_, i) => s.add(p.slice(0, i + 1).join('/'))); } return [...s].sort((a, b) => a.localeCompare(b)); };
const byTitle = (a, b) => a.title.localeCompare(b.title);
function renderDrawer() {
  $('drawer').innerHTML = `<div class="top"><label class="seek">${icon('find')}<input id="q" type="search" placeholder="Search recipes" aria-label="Search recipes" autocomplete="off" enterkeyhint="search"></label><button class="ic" data-do="folder-new" aria-label="New folder">${icon('folder')}</button></div><div id="tree"></div><div class="bottom"><div class="hintline" id="hintline"></div><button class="line" data-do="prompt">${icon('copy')}Prompt for Claude</button><button class="btn soft" data-do="import">${icon('in')}Import</button><button class="btn" data-do="new">${icon('plus')}New recipe</button></div>`;
  renderTree();
}
function renderTree() {
  const q = $('q').value.trim().toLowerCase(), tree = $('tree'), row = r => `<button class="rec${r.id === ui.open ? ' here' : ''}" data-do="open" data-id="${r.id}"${r.id === ui.open ? ' aria-current="page"' : ''}>${esc(r.title)}</button>`;
  if (q) {
    const hits = recipes.map(r => { if (r.title.toLowerCase().includes(q)) return [0, r, r.folder || 'No folder']; const line = [...r.sections.flatMap(s => s.lines || s.steps?.flatMap(p => [p.title, ...p.text.split('\n')]) || s.text.split('\n')), ...r.log.map(e => e.text)].find(l => l.toLowerCase().includes(q)); return line && [1, r, line.replace(/\*\*/g, '').slice(Math.max(0, line.toLowerCase().indexOf(q) - 18))]; }).filter(Boolean).sort((a, b) => a[0] - b[0] || byTitle(a[1], b[1]));
    tree.innerHTML = hits.map(([, r, l]) => `<button class="rec hit${r.id === ui.open ? ' here' : ''}" data-do="open" data-id="${r.id}">${esc(r.title)}<small>${esc(l)}</small></button>`).join('') || `<p class="none">Nothing mentions “${esc($('q').value.trim())}”.</p>`;
  } else {
    const all = allFolders(), draw = base => all.filter(f => base ? f.startsWith(base + '/') && !f.slice(base.length + 1).includes('/') : !f.includes('/')).map(f => { const shut = ui.shut.includes(f), n = recipes.filter(r => r.folder === f || r.folder?.startsWith(f + '/')).length; return `<button class="fold" data-do="fold" data-f="${esc(f)}" aria-expanded="${!shut}">${icon('chev')}<span>${esc(f.split('/').pop())}</span><em>${n}</em></button>${shut ? '' : `<div class="kids">${draw(f)}</div>`}`; }).join('') + recipes.filter(r => (r.folder || '') === base).sort(byTitle).map(row).join('');
    tree.innerHTML = draw('') || '<p class="none">Recipes you add show up here.</p>';
  }
  const n = recipes.filter(r => r.sample).length; $('hintline').hidden = !n; $('hintline').innerHTML = `<span>${plural(n, 'sample recipe')} to try it with</span><button data-do="unsample">Remove</button>`;
}
let unback = () => {};
function drawer(open) { if (wide.matches) return; $('drawer').classList.toggle('open', open); $('scrim').classList.toggle('open', open); $('scrim').style.opacity = ''; $('drawer').style.transform = ''; $('drawer').inert = !open; $('page').inert = open; $('foot').inert = open; unback(); unback = open ? onBack(() => drawer(false)) : () => {}; if (!open && $('drawer').contains(document.activeElement)) document.activeElement.blur(); }
const fitDrawer = () => { $('drawer').inert = !wide.matches; $('page').inert = $('foot').inert = false; $('scrim').classList.remove('open'); $('drawer').classList.remove('open'); };
wide.addEventListener('change', fitDrawer);
acts['drawer-open'] = () => drawer(true); acts['drawer-close'] = () => drawer(false);
acts.open = el => { drawer(false); openRecipe(el.dataset.id); };
acts.fold = el => { const f = el.dataset.f; ui.shut = ui.shut.includes(f) ? ui.shut.filter(x => x !== f) : [...ui.shut, f]; saveUi(); renderTree(); [...document.querySelectorAll('.fold')].find(x => x.dataset.f === f)?.focus(); };
acts.unsample = () => { const gone = recipes.filter(r => r.sample), was = ui.open; recipes = recipes.filter(r => !r.sample); gone.forEach(r => del('r:' + r.id)); if (!cur()) ui.open = recipes[0]?.id || null; saveUi(); renderReader(); renderTree(); snack(`${plural(gone.length, 'sample')} removed`, 'Undo', () => { recipes.push(...gone); gone.forEach(saveRecipe); ui.open = was; saveUi(); renderReader(); renderTree(); }); };

let sw = null; // drag the drawer with a finger, from anywhere on the page
document.addEventListener('touchstart', e => { const open = $('drawer').classList.contains('open'), t = e.touches[0]; sw = wide.matches || e.touches.length > 1 || sheetEl.open || !$('editor').hidden || e.target.closest('.scroll,input,textarea') || (!open && !e.target.closest('#page')) ? null : { x: t.clientX, y: t.clientY, open, w: $('drawer').offsetWidth, t: Date.now() }; }, { passive: true });
document.addEventListener('touchmove', e => {
  if (!sw) return; const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
  if (!sw.on) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } if (Math.abs(dx) < 14) return; if (sw.open ? dx > 0 : dx < 0) { sw = null; return; } sw.on = true; $('drawer').classList.add('drag'); }
  sw.p = Math.min(0, Math.max(-sw.w, sw.open ? dx : dx - sw.w)); sw.dx = dx; $('drawer').style.transform = `translateX(${sw.p}px)`; $('scrim').style.opacity = 1 + sw.p / sw.w;
}, { passive: true });
const swEnd = () => { if (!sw?.on) return sw = null; const fast = Math.abs(sw.dx) / (Date.now() - sw.t) > .45, open = fast ? sw.dx > 0 : sw.p > -sw.w / 2; $('drawer').classList.remove('drag'); sw = null; drawer(open); };
document.addEventListener('touchend', swEnd); document.addEventListener('touchcancel', swEnd);

/* ---------- folders, recipe menu ---------- */

let picked, naming;
function pickFolder(now, fn) { picked = fn; sheet(`<div class="in"><h2>Choose a folder</h2><div class="opts">${['', ...allFolders()].map(f => `<button data-do="pick" data-f="${esc(f)}" class="${f === now ? 'cur' : ''}" style="padding-left:${20 + 20 * (f.split('/').length - 1)}px">${esc(f.split('/').pop() || 'No folder')}</button>`).join('')}<button data-do="pick-new">${icon('plus')}New folder</button></div></div>`); }
acts.pick = el => { sheetEl.close(); picked(el.dataset.f); };
acts['pick-new'] = () => nameFolder('New folder', '', f => { folders.push(f); saveFolders(); picked(f); });
function nameFolder(title, value, fn) { naming = fn; sheet(`<form id="f-folder"><h2>${title}</h2><p class="lead">Use a slash for a folder inside a folder.</p><input class="inp" id="i-folder" autocomplete="off" aria-label="Folder name" placeholder="Bread/Rye" value="${esc(value)}"><div class="acts"><button type="button" class="btn ghost" data-do="sheet-close">Cancel</button><button class="btn">Save</button></div></form>`, 'i-folder'); }
submits['f-folder'] = () => { const v = $('i-folder').value.split('/').map(s => s.trim()).filter(Boolean).join('/'); sheetEl.close(); if (v) { naming(v); renderTree(); } };
acts['folder-new'] = () => nameFolder('New folder', '', f => { folders.push(f); saveFolders(); });
const inF = (f, x) => x === f || x?.startsWith(f + '/');
function folderMenu(f) { sheet(`<div class="in"><h2>${esc(f)}</h2><div class="opts"><button data-do="folder-add" data-f="${esc(f)}">New recipe here</button><button data-do="folder-name" data-f="${esc(f)}">Rename or move</button><button data-do="folder-del" data-f="${esc(f)}" class="bad">Remove folder<small>recipes move up a level</small></button></div></div>`); }
function refolder(f, to) { const fix = x => inF(f, x) ? [to, x.slice(f.length + 1)].filter(Boolean).join('/') : x; folders = [...new Set(folders.map(fix).filter(Boolean))]; recipes.forEach(r => { const n = fix(r.folder || ''); if (n !== r.folder) { r.folder = n; saveRecipe(r); } }); saveFolders(); renderTree(); }
acts['folder-add'] = el => { sheetEl.close(); newRecipe(el.dataset.f); };
acts['folder-name'] = el => nameFolder('Rename folder', el.dataset.f, to => refolder(el.dataset.f, to));
acts['folder-del'] = el => { const f = el.dataset.f; sheetEl.close(); refolder(f, f.split('/').slice(0, -1).join('/')); };
document.addEventListener('contextmenu', e => { const f = e.target.closest('.fold'), r = e.target.closest('.rec'); if (f) { e.preventDefault(); folderMenu(f.dataset.f); } else if (r) { e.preventDefault(); recipeMenu(r.dataset.id); } });

function recipeMenu(id) { const r = recipes.find(x => x.id === id), d = `data-id="${id}"`; sheet(`<div class="in"><h2>${esc(r.title)}</h2><div class="opts"><button data-do="move" ${d}>Move to folder<small>${esc(r.folder || 'No folder')}</small></button><button data-do="dupe" ${d}>Duplicate as a variation</button><button data-do="copymd" ${d}>Copy as Markdown<small>for Obsidian or Claude</small></button>${framed ? '' : `<button data-do="savemd" ${d}>Save as .md file</button>`}<button data-do="remove" ${d} class="bad">Delete</button></div></div>`); }
acts.menu = () => recipeMenu(ui.open);
const R = el => recipes.find(r => r.id === el.dataset.id);
acts.move = el => { const r = R(el); pickFolder(r.folder, f => { r.folder = f; saveRecipe(r); renderTree(); snack(`Moved to ${f || 'the top level'}`); }); };
acts.dupe = el => { const o = R(el), r = { ...structuredClone(o), id: uid(), title: o.title + ' (variation)', sample: false }; r.log = r.log.filter(e => e.step); recipes.push(r); saveRecipe(r); sheetEl.close(); drawer(false); openRecipe(r.id); snack('Copied, with a fresh log', 'Edit', () => startEdit(r)); };
acts.copymd = el => { sheetEl.close(); copy(toMarkdown(R(el)), 'Copied as Markdown'); };
acts.savemd = el => { const r = R(el), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toMarkdown(r)], { type: 'text/markdown' })); a.download = r.title.replace(/[\\/:*?"<>|]/g, '-') + '.md'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); sheetEl.close(); };
acts.remove = el => { const r = R(el), was = ui.open; recipes = recipes.filter(x => x !== r); del('r:' + r.id); timers = timers.filter(t => t.recipe !== r.id); saveTimers(); renderDock(); if (ui.open === r.id) ui.open = [...recipes].sort(byTitle)[0]?.id || null; saveUi(); sheetEl.close(); renderReader(); renderTree(); scrollTo(0, 0); snack(`Deleted ${r.title}`, 'Undo', () => { recipes.push(r); saveRecipe(r); ui.open = was; saveUi(); renderReader(); renderTree(); }); };

/* ---------- import ---------- */

acts.prompt = () => { drawer(false); sheet(`<div class="in"><h2>Prompt for Claude</h2><p class="lead">Paste it into a conversation, or into a project's instructions so every recipe comes out ready to import.</p><div class="area tall prompt" tabindex="0" role="region" aria-label="Prompt text">${esc(PROMPT)}</div><div class="acts"><button class="btn ghost" data-do="sheet-close">Close</button><button class="btn" data-do="prompt-copy" id="b-prompt">${icon('copy')}Copy prompt</button></div></div>`, 'b-prompt'); };
acts['prompt-copy'] = () => { sheetEl.close(); copy(PROMPT, 'Prompt copied'); };
acts.import = () => { drawer(false); ui.folder = cur()?.folder || ''; importSheet(); };
function importSheet() {
  sheet(`<form id="f-import"><h2>Import a recipe</h2><p class="lead">Paste a reply from Claude, an Obsidian note or plain text.</p><textarea class="area tall" id="i-import" placeholder="# Country loaf&#10;&#10;## Ingredients&#10;- 800 g bread flour…" aria-label="Recipe text">${esc(ui.paste)}</textarea><p class="got" id="g-import"></p>
    <div class="opts"><button type="button" data-do="import-folder">Folder<small>${esc(ui.folder || 'No folder')}</small></button><button type="button" data-do="import-files">Choose .md files instead</button><button type="button" data-do="prompt">Prompt for Claude<small>gets the format right</small></button></div><input type="file" id="i-files" multiple accept=".md,.markdown,.txt,text/markdown,text/plain" hidden><div class="acts"><button type="button" class="btn ghost" data-do="sheet-close">Cancel</button><button class="btn" id="b-import">Import</button></div></form>`);
  importGot();
}
const tally = r => { const ing = r.sections.filter(s => s.type === 'ing'), st = r.sections.flatMap(s => s.steps || []), tx = r.sections.filter(s => s.type === 'text').length; return [plural(ing.reduce((a, s) => a + s.lines.length, 0), 'ingredient') + (ing.length > 1 ? ` in ${ing.length} groups` : ''), plural(st.length, 'step'), plural(st.reduce((a, p) => a + findTimes(p.text).length + findTimes(p.title).length, 0), 'timer'), tx && plural(tx, 'other section')].filter(Boolean).join(', '); };
function importGot() { const t = ui.paste.trim(), r = t && fromMarkdown(t); $('b-import').disabled = !t; $('g-import').innerHTML = r ? `<b>${esc(r.title || 'Untitled recipe')}</b>: ${tally(r)}` : ''; }
acts['import-folder'] = () => pickFolder(ui.folder, f => { ui.folder = f; importSheet(); });
acts['import-files'] = () => $('i-files').click();
const addImported = (text, name = '') => { const r = { id: uid(), folder: ui.folder, ...fromMarkdown(text, name) }; r.title ||= 'Untitled recipe'; recipes.push(r); saveRecipe(r); return r; };
submits['f-import'] = () => { if (!ui.paste.trim()) return; const r = addImported(ui.paste); ui.paste = ''; sheetEl.close(); openRecipe(r.id); keepData(); snack('Imported', 'Edit', () => startEdit(r)); };
async function importFiles(list) { const files = [...list], got = []; for (const f of files) got.push(addImported(await f.text(), f.name.replace(/\.\w+$/, ''))); if (!got.length) return; sheetEl.close(); openRecipe(got[0].id); keepData(); snack(got.length > 1 ? `Imported ${got.length} recipes` : 'Imported'); }
const keepData = () => { if (!framed) navigator.storage?.persist?.(); };

/* ---------- editor ---------- */

const ed = $('editor'), E = () => draft.r;
const secOf = id => E().sections.find(s => s.id === id), stepsOf = id => E().sections.find(s => s.steps?.some(p => p.id === id));
const newStep = () => ({ id: uid(), title: '', text: '' });
const marked = (text, kind) => kind === 'ing' ? text.split('\n').map(l => { const m = l.match(/^(\s*(?:[-*•]\s+)?)(.*)$/), i = parseIng(l); if (i.qty == null) return esc(l); const q = m[2].match(/^[~\d\s.,/⁄½¼¾⅓⅔⅛⅜⅝⅞–-]+(?:(?:to\s+\d+\s*)?(?:grams?|kilos?|kg|g|mg|ml|l|oz|ounces?|lbs?|pounds?|tablespoons?|tbsps?|teaspoons?|tsps?|cups?)\b)?/i); return q ? esc(m[1]) + `<mark>${esc(q[0])}</mark>` + esc(m[2].slice(q[0].length)) : esc(l); }).join('\n') : kind === 'step' ? pieces(text, [findTimes(text)]).map(f => f.k === 'time' ? `<mark>${esc(f.text)}</mark>` : esc(f.text)).join('') : esc(text);
const ghost = (v, ph, kind) => (v ? marked(v, kind) : esc(ph)) + '\u200b';
const mir = (f, v, ph, kind, cls, label) => `<div class="mir ${kind ? 'hi' : ''} ${cls}"><pre aria-hidden="true" class="${kind && v ? 'show' : ''}">${ghost(v, ph, kind)}</pre><textarea rows="1" id="e-${f}" data-f="${f}" data-kind="${kind}" placeholder="${esc(ph)}" aria-label="${label}"${kind === 'ing' ? ' autocapitalize="none"' : ''}>${esc(v)}</textarea></div>`;
function renderEditor(focus) {
  const r = E(), top = ed.scrollTop; let n = 0;
  const KIND = { ing: 'Ingredients', steps: 'Method', text: 'Text' }, PH = { ing: 'Group name', steps: 'Part name', text: 'Section title' };
  ed.innerHTML = `<div class="ebar"><button class="ic" data-do="e-cancel" aria-label="Discard and close">${icon('x')}</button><b>${draft.isNew ? 'New recipe' : 'Edit'}</b><button class="btn" data-do="e-save">Save</button></div><div class="sheet-body">
    ${mir('title', r.title, 'Recipe name', '', 'etitle', 'Recipe name')}${mir('intro', r.intro, 'A line or two about it', '', 'eintro', 'Introduction')}
    <div class="meta"><label for="e-yield">Makes</label><input id="e-yield" data-f="yield" value="${esc(r.yield)}" placeholder="2 loaves" autocomplete="off" autocapitalize="none"><span class="l">Folder</span><button data-do="e-folder" id="e-folder">${esc(r.folder || 'No folder')}</button></div>
    ${r.sections.map(s => `<div class="esec" id="e-sec-${s.id}"><div class="eh"><input id="e-s:${s.id}:title" data-f="s:${s.id}:title" value="${esc(s.title)}" placeholder="${PH[s.type]}" aria-label="Section name" autocomplete="off"><small>${KIND[s.type]}</small><button class="ic" data-do="e-sec" data-id="${s.id}" aria-label="Section options">${icon('more')}</button></div>
      ${s.type === 'ing' ? mir(`s:${s.id}:lines`, s.lines.join('\n'), '800 g bread flour\n600 g water, 30 °C\n16 g fine salt', 'ing', 'lines', 'Ingredients, one per line') + '<p class="hint">One per line, amount first. Blue means it will scale.</p>'
      : s.type === 'text' ? mir(`s:${s.id}:text`, s.text, 'Storage, troubleshooting, a schedule. Start a line with - for a bullet.', '', 'lines', 'Section text')
      : s.steps.map(p => `<div class="est" id="e-step-${p.id}"><b>${++n}</b><div><input class="tt" id="e-p:${p.id}:title" data-f="p:${p.id}:title" value="${esc(p.title)}" placeholder="Step name" aria-label="Step ${n} name" autocomplete="off" enterkeyhint="next">${mir(`p:${p.id}:text`, p.text, n === 1 ? 'What to do. Times like 45 min turn into timers.' : 'What to do', 'step', '', `Step ${n}`)}</div><button class="ic" data-do="e-step" data-id="${p.id}" aria-label="Step ${n} options">${icon('more')}</button></div>`).join('') + `<div class="addrow"><button class="btn soft" data-do="e-addstep" data-id="${s.id}">${icon('plus')}Step</button></div>`}</div>`).join('')}
    <div class="newsec"><p>Add a section</p><div class="addrow"><button class="btn soft" data-do="e-add" data-type="ing">${icon('plus')}Ingredients</button><button class="btn soft" data-do="e-add" data-type="steps">${icon('plus')}Method</button><button class="btn soft" data-do="e-add" data-type="text">${icon('plus')}Text</button></div></div></div>`;
  ed.scrollTop = top; if (focus) { const f = $('e-' + focus); f?.focus({ preventScroll: true }); f?.scrollIntoView({ block: 'center' }); }
}
function setField(f, v) {
  const r = E(), [a, id, k] = f.split(':');
  if (a === 's') { const s = secOf(id); if (k === 'lines') s.lines = v.split('\n'); else s[k] = v; } else if (a === 'p') stepsOf(id).steps.find(p => p.id === id)[k] = v; else r[a] = v;
  saveDraft();
}
ed.addEventListener('input', e => { const t = e.target, f = t.dataset.f; if (!f) return; if (f === 'title' && /\n/.test(t.value)) t.value = t.value.replace(/\n/g, ' '); setField(f, t.value); const pre = t.previousElementSibling; if (pre?.tagName === 'PRE') { pre.innerHTML = ghost(t.value, t.placeholder, t.dataset.kind); pre.classList.toggle('show', !!(t.dataset.kind && t.value)); } });
ed.addEventListener('keydown', e => { const f = e.target.dataset.f; if (e.key !== 'Enter' || e.isComposing || !f) return; if (f === 'title') { e.preventDefault(); $('e-intro').focus(); } else if (/^p:.*:title$/.test(f)) { e.preventDefault(); $('e-' + f.replace(/title$/, 'text')).focus(); } });
ed.addEventListener('paste', e => { // a pasted numbered list becomes separate steps
  const f = e.target.dataset.f, t = e.clipboardData?.getData('text/plain') || ''; if (!/^p:.*:text$/.test(f || '') || (t.match(/^\s*\d+[.)]\s/gm) || []).length < 2) return;
  const got = fromMarkdown('## Method\n' + t).sections.flatMap(s => s.steps || []); if (got.length < 2) return; e.preventDefault();
  const id = f.split(':')[1], s = stepsOf(id), i = s.steps.findIndex(p => p.id === id), here = s.steps[i]; s.steps.splice(here.text || here.title ? i + 1 : i, here.text || here.title ? 0 : 1, ...got); saveDraft(); renderEditor(`p:${got.at(-1).id}:text`);
});
let edBack = () => {};
function showEditor(focus) { hush(); ed.hidden = false; $('page').inert = $('foot').inert = $('drawer').inert = true; document.body.style.overflow = 'hidden'; edBack(); edBack = onBack(() => acts['e-cancel']()); renderEditor(focus); if (!focus) ed.scrollTop = 0; }
function hideEditor() { ed.hidden = true; ed.innerHTML = ''; document.body.style.overflow = ''; fitDrawer(); edBack(); edBack = () => {}; draft = null; clearTimeout(later.draft); del('draft'); }
const startEdit = r => { draft = { id: r.id, r: structuredClone({ ...shot(r), folder: r.folder || '' }) }; showEditor(); };
function newRecipe(folder) { drawer(false); draft = { id: uid(), isNew: true, r: { title: '', yield: '', intro: '', folder: folder ?? cur()?.folder ?? '', sections: [{ id: uid(), type: 'ing', title: '', lines: [''] }, { id: uid(), type: 'steps', title: '', steps: [newStep()] }] } }; showEditor('title'); }
acts.edit = () => startEdit(cur()); acts.new = () => newRecipe();
const tidy = r => { r.title = r.title.trim(); r.yield = r.yield.trim(); r.intro = r.intro.trim(); r.sections = r.sections.map(s => ({ ...s, title: s.title.trim(), ...(s.lines && { lines: s.lines.map(cleanLine).filter(Boolean) }), ...(s.steps && { steps: s.steps.map(p => ({ ...p, title: p.title.trim(), text: p.text.trim() })).filter(p => p.title || p.text) }), ...(s.type === 'text' && { text: s.text.trim() }) })).filter(s => s.title || s.lines?.length || s.steps?.length || s.text); return r; };
acts['e-cancel'] = () => {
  const d = draft, old = recipes.find(r => r.id === d.id), before = old ? { ...shot(old), folder: old.folder || '' } : null, a = tidy(structuredClone(d.r));
  const dirty = before ? JSON.stringify(tidy(structuredClone(before))) !== JSON.stringify(a) : a.title || a.intro || a.sections.length;
  hideEditor(); if (dirty) snack(d.isNew ? 'Recipe discarded' : 'Changes discarded', 'Undo', () => { draft = d; saveDraft(); showEditor(); });
};
acts['e-save'] = () => {
  const d = draft, r = tidy(d.r); if (d.isNew && !r.title && !r.sections.length) return acts['e-cancel'](); r.title ||= 'Untitled recipe';
  let e = null, rec = recipes.find(x => x.id === d.id);
  if (rec) { const before = shot(rec); Object.assign(rec, r); e = logChange(rec, before); delete rec.sample; } else { rec = { id: d.id, front: '', log: [], ...r }; recipes.push(rec); }
  const ids = new Set(rec.sections.flatMap(s => s.steps || []).map(p => p.id)); // notes on a deleted step move to the log rather than vanish
  rec.log.forEach(x => { if (x.step && !ids.has(x.step)) delete x.step; });
  saveRecipe(rec); hideEditor(); openRecipe(rec.id); keepData();
  if (e) snack(`Saved. ${plural(e.changes.length, 'change')} logged`, 'Add why', () => editEntry(e.id, true)); else snack('Saved');
};
acts['e-folder'] = () => pickFolder(E().folder, f => { E().folder = f; saveDraft(); $('e-folder').textContent = f || 'No folder'; });
acts['e-add'] = el => { const t = el.dataset.type, s = { id: uid(), type: t, title: '', ...(t === 'ing' ? { lines: [''] } : t === 'steps' ? { steps: [newStep()] } : { text: '' }) }, S = E().sections, at = S.findLastIndex(x => x.type === t); S.splice(at < 0 || t === 'text' ? t === 'ing' ? 0 : S.length : at + 1, 0, s); saveDraft(); renderEditor(`s:${s.id}:title`); };
function addStep(s, at) { const p = newStep(); s.steps.splice(at, 0, p); saveDraft(); renderEditor(`p:${p.id}:title`); }
acts['e-addstep'] = el => { const s = secOf(el.dataset.id); addStep(s, s.steps.length); };
const mover = (what, id, first, last, extra = '') => sheet(`<div class="in"><h2>${what}</h2><div class="opts">${first ? '' : `<button data-do="e-up" data-id="${id}">Move up</button>`}${last ? '' : `<button data-do="e-down" data-id="${id}">Move down</button>`}${extra}<button data-do="e-del" data-id="${id}" class="bad">Delete</button></div></div>`);
acts['e-sec'] = el => { const S = E().sections, i = S.findIndex(s => s.id === el.dataset.id); mover('Section', S[i].id, !i, i === S.length - 1); };
acts['e-step'] = el => { const all = E().sections.filter(s => s.steps).flatMap(s => s.steps), i = all.findIndex(p => p.id === el.dataset.id); mover(`Step ${i + 1}`, all[i].id, !i, i === all.length - 1, `<button data-do="e-below" data-id="${all[i].id}">Add a step below</button>`); };
acts['e-below'] = el => { sheetEl.close(); const s = stepsOf(el.dataset.id); addStep(s, s.steps.findIndex(p => p.id === el.dataset.id) + 1); };
function shift(id, d) {
  sheetEl.close(); const S = E().sections; let i = S.findIndex(s => s.id === id);
  if (i >= 0) { const [s] = S.splice(i, 1); S.splice(i + d, 0, s); }
  else { const s = stepsOf(id), M = S.filter(x => x.steps), j = s.steps.findIndex(p => p.id === id), [p] = s.steps.splice(j, 1), to = j + d; if (to >= 0 && to <= s.steps.length) s.steps.splice(to, 0, p); else { const o = M[M.indexOf(s) + d]; d > 0 ? o.steps.unshift(p) : o.steps.push(p); } }
  saveDraft(); renderEditor(); ($('e-step-' + id) || $('e-sec-' + id)).scrollIntoView({ block: 'center' });
}
acts['e-up'] = el => shift(el.dataset.id, -1); acts['e-down'] = el => shift(el.dataset.id, 1);
acts['e-del'] = el => { sheetEl.close(); const id = el.dataset.id, old = structuredClone(E().sections), S = E().sections, i = S.findIndex(s => s.id === id); if (i >= 0) S.splice(i, 1); else { const s = stepsOf(id); s.steps = s.steps.filter(p => p.id !== id); } saveDraft(); renderEditor(); snack(i >= 0 ? 'Section deleted' : 'Step deleted', 'Undo', () => { if (!draft) return; E().sections = old; saveDraft(); renderEditor(); }); };

/* ---------- events ---------- */

document.addEventListener('click', e => { const el = e.target.closest('[data-do]'); if (el && acts[el.dataset.do]) acts[el.dataset.do](el, e); });
document.addEventListener('submit', e => { e.preventDefault(); submits[e.target.id]?.(e.target); });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') renderTree();
  else if (t.id === 'i-scale') { by.k = parseFloat(t.value.replace(',', '.')) / by.q || 0; for (const b of sheetEl.querySelectorAll('.chips button')) b.classList.toggle('cur', +b.dataset.k === by.k); scaleGot(); }
  else if (t.id === 'i-note') { ui.notes[t.dataset.key] = t.value; saveUi(); }
  else if (t.id === 'i-import') { ui.paste = t.value; saveUi(); importGot(); }
});
document.addEventListener('change', e => { if (e.target.id === 'i-files') importFiles(e.target.files); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !self.CloseWatcher && !sheetEl.open) { if (!ed.hidden) acts['e-cancel'](); else drawer(false); } if ((e.ctrlKey || e.metaKey) && e.key === 's' && !ed.hidden) { e.preventDefault(); acts['e-save'](); } });

/* ---------- start ---------- */

const db = await loadAll();
recipes = [...db].filter(([k]) => k.startsWith('r:')).map(([, v]) => v);
folders = db.get('folders') || []; timers = db.get('timers') || []; bake = db.get('bake') || {}; draft = db.get('draft') || null; Object.assign(ui, db.get('ui'));
if (!db.has('ui')) { recipes = samples(); recipes.forEach(saveRecipe); ui.open = recipes[0].id; ui.shut = ['Flatbreads', 'Dinners']; saveUi(); }
if (!cur()) ui.open = recipes[0]?.id || null;
renderDrawer(); fitDrawer(); renderReader(); renderDock();
if (draft) showEditor();
persistent.then(ok => ok || snack('This browser is blocking storage, so nothing here will be kept after you close it.'));
if (!framed && 'serviceWorker' in navigator) { // an installed app can stay open for days, so look for a new version whenever it comes back into view
  let had = !!navigator.serviceWorker.controller; const look = () => document.hidden || navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {});
  navigator.serviceWorker.register('sw.js').then(look).catch(() => {}); document.addEventListener('visibilitychange', look);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) snack('A new version is ready', 'Reload', () => location.reload()); had = true; }); // the first one is just the install
}
if (new URLSearchParams(location.search).has('shared')) { // text shared from another Android app
  history.replaceState(null, '', location.pathname);
  try { const c = await caches.open('bench-shared'), m = await c.match('text'); if (m) { ui.paste = await m.text(); await c.delete('text'); ui.folder = cur()?.folder || ''; importSheet(); } } catch {}
}
