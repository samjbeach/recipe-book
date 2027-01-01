// Everything that understands recipe text. No DOM in here, so it can be tested in Node.
// A recipe is: { id, folder, title, yield, intro, sections[], log[] }
//   section: { id, type:'ing',   title, lines:['800 g bread flour', …] }
//            { id, type:'steps', title, steps:[{ id, title, text }] }
//            { id, type:'text',  title, text }
//   log:     { id, t:'2026-12-20T18:04', text, step?, changes?, before? }

export const uid = () => Math.random().toString(36).slice(2, 10);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- numbers and units ---------- */

const VULGAR = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 };
const NUM = String.raw`(?:\d+\s+\d\s*[/⁄]\s*\d+|\d+\s*[/⁄]\s*\d+|\d*\s?[½¼¾⅓⅔⅛⅜⅝⅞]|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d*\.\d+|\d+)`;
const UNIT = String.raw`(?:grams?|gr|g|kilograms?|kilos?|kg|milligrams?|mg|millilit(?:er|re)s?|ml|lit(?:er|re)s?|l|ounces?|oz|pounds?|lbs?|tablespoons?|tbsps?|teaspoons?|tsps?|cups?)(?![\p{L}\d])\.?`;
const TO = String.raw`\s*(?:–|—|-|to)\s*`;
const UNITS = [[/^(g|gr|grams?)$/, 'g'], [/^(kg|kilos?|kilograms?)$/, 'kg'], [/^(mg|milligrams?)$/, 'mg'], [/^(ml|millilit(er|re)s?)$/, 'ml'],
  [/^(l|lit(er|re)s?)$/, 'l'], [/^(oz|ounces?)$/, 'oz'], [/^(lbs?|pounds?)$/, 'lb'], [/^(tbsps?|tablespoons?)$/, 'tbsp'], [/^(tsps?|teaspoons?)$/, 'tsp'], [/^cups?$/, 'cup']];
const unitOf = s => { const u = (s || '').toLowerCase().replace(/\.$/, ''); return (UNITS.find(([re]) => re.test(u)) || [, ''])[1]; };

export function toNum(s) {
  s = s.replace(/,/g, '').trim();
  const v = s.match(/^(\d*)\s?([½¼¾⅓⅔⅛⅜⅝⅞])$/);
  if (v) return (+v[1] || 0) + VULGAR[v[2]];
  const f = s.match(/^(?:(\d+)\s+)?(\d+)\s*[/⁄]\s*(\d+)$/);
  if (f) return (+f[1] || 0) + f[2] / f[3];
  return parseFloat(s);
}

const trim0 = (n, d) => String(+n.toFixed(d));
function fraction(n) {
  const whole = Math.floor(n + 1 / 16), rest = n - whole;
  const near = [[0, ''], ...Object.entries(VULGAR).map(([k, v]) => [v, k])].reduce((a, b) => Math.abs(b[0] - rest) < Math.abs(a[0] - rest) ? b : a);
  if (!whole && !near[1]) return trim0(n, 2);
  return (whole || '') + near[1];
}
export function fmtNum(n, unit) {
  if (['g', 'ml', 'mg'].includes(unit)) return trim0(n, n >= 10 ? 0 : n >= 1 ? 1 : 2);
  if (['kg', 'l', 'lb'].includes(unit)) return trim0(n, 2);
  if (unit === 'oz') return trim0(n, 1);
  return fraction(n);
}
export function fmtQty(q, q2, unit, scale = 1) {
  const a = fmtNum(q * scale, unit), b = q2 ? '–' + fmtNum(q2 * scale, unit) : '';
  const u = unit === 'cup' && (q2 || q) * scale > 1 ? 'cups' : unit;
  return a + b + (u ? ' ' + u : '');
}

/* ---------- one ingredient line ---------- */

const reFirst = new RegExp(`^(~|about |approx\\.? )?(${NUM})(?:${TO}(${NUM}))?\\s*(${UNIT})?(?=\\s|\\(|,|$)\\s*(?:of\\s+)?(.*)$`, 'iu');
const reLast = new RegExp(`^(.*?\\p{L}.*?)\\s*(?::|—|–|\\s-)\\s*(~|about )?(${NUM})(?:${TO}(${NUM}))?\\s*(${UNIT})?(?=\\s|\\(|,|$)\\s*(.*)$`, 'iu');
const plain = s => s.replace(/\*\*|__|`/g, '').replace(/(^|\s)[*_](\S[^*_]*)[*_]/g, '$1$2');
export const cleanLine = s => plain(s.replace(/^\s*(?:[-*+•]\s+)?(?:\[[ xX]\]\s+)?/, '')).replace(/\s+/g, ' ').trim();

export function parseIng(line) {
  const raw = cleanLine(line);
  let m = raw.match(reFirst), q, q2, unit = '', rest;
  if (m) [, , q, q2, unit, rest] = m;
  else if ((m = raw.match(reLast))) { [, , , q, q2, unit, rest] = m; rest = m[1] + (rest ? (/^[(,]/.test(rest) ? ' ' : ', ') + rest : ''); }
  else rest = raw;
  let note = '', name = rest;
  const lead = name.match(/^\(([^)]*)\)\s*(.+)$/);
  if (lead) { note = lead[1]; name = lead[2]; }
  const cut = name.search(/\s*[,(]/);
  if (cut > 0) { const tail = name.slice(cut).replace(/^\s*,\s*/, '').trim().replace(/^\(([^()]*)\)$/, '$1'); note = [note, tail].filter(Boolean).join(', '); name = name.slice(0, cut); }
  return { raw, qty: q ? toNum(q) : null, qty2: q2 ? toNum(q2) : null, unit: unitOf(unit), name: name.trim(), note };
}

/* ---------- dough maths ---------- */

const isFlour = i => /\b(flour|semolina|wholemeal)\b/i.test(i.name) && !/\b(almond|coconut|rice) flour/i.test(i.name) && !/dust|bench/i.test(i.raw);
const isStarter = i => /\b(starter|levain|leaven)\b/i.test(i.name);
const isLiquid = i => /\b(water|milk|buttermilk|whey|beer)\b/i.test(i.name) && !/powder|dry milk|dried/i.test(i.name);
const isEgg = i => /\beggs?\b|\byolks?\b/i.test(i.name);
const MASS = { g: 1, kg: 1000, mg: .001, oz: 28.35, lb: 453.6 };
function mass(i) {
  if (i.qty == null) return null;
  if (MASS[i.unit]) return i.qty * MASS[i.unit];
  if (isLiquid(i) && i.unit === 'ml') return i.qty;
  if (isLiquid(i) && i.unit === 'l') return i.qty * 1000;
  return null;
}
const groupKey = t => (t || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/^for\b/, '').replace(/\b(the|build|stiff|young|overnight|day \d+|ingredients?)\b/g, '').replace(/[^\p{L}\s]/gu, '').replace(/\s+/g, ' ').trim();
const hasWord = (s, w) => w && new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'iu').test(s);

// Groups, which of them feed another group (a levain, a tangzhong), and overall numbers that count what is inside those.
export function analyse(r) {
  const groups = r.sections.filter(s => s.type === 'ing').map(s => ({ id: s.id, title: s.title, key: groupKey(s.title), items: s.lines.filter(l => l.trim()).map(parseIng) }));
  for (const g of groups) {
    g.feeds = groups.some(o => o !== g && o.items.some(i => g.key && g.key !== 'dough' && hasWord(i.name, g.key)));
    for (const i of g.items) i.from = groups.find(o => o !== g && o.key && o.key !== 'dough' && hasWord(i.name, o.key)) || null;
    g.flour = g.items.filter(isFlour).reduce((a, i) => a + (mass(i) || 0), 0);
  }
  const sum = (g, seen = []) => {
    const out = { flour: 0, water: 0, total: 0, whole: true };
    for (const i of g.items) {
      let m = mass(i);
      if (i.from && !seen.includes(i.from)) {
        const c = sum(i.from, [...seen, g]), f = m == null ? 1 : c.total ? m / c.total : 0;
        out.flour += c.flour * f; out.water += c.water * f; out.total += m ?? c.total; out.whole &&= c.whole; continue;
      }
      if (m == null) { if (i.qty != null && !['tsp', 'tbsp'].includes(i.unit)) out.whole = false; continue; }
      out.total += m;
      if (isStarter(i)) { out.flour += m / 2; out.water += m / 2; } else if (isFlour(i)) out.flour += m; else if (isLiquid(i)) out.water += m;
    }
    return out;
  };
  const main = groups.filter(g => !g.feeds && g.flour).sort((a, b) => b.flour - a.flour)[0];
  const s = main && sum(main), dough = s && s.water > 0 ? s : null;
  for (const g of groups) g.pct = !!dough && g.flour > 0 && (g === main || g.feeds);
  const eggs = main && main.items.some(isEgg);
  return { groups, dough: dough && { total: dough.whole ? dough.total : null, hydration: eggs ? null : dough.water / dough.flour * 100, prefermented: main.items.some(i => i.from || isStarter(i)) } };
}
export const pctOf = (g, i) => g.pct && mass(i) != null ? mass(i) / g.flour * 100 : null;

/* ---------- reading prose: timers, amounts, ingredient names ---------- */

const SECS = u => /^h/i.test(u) ? 3600 : /^m/i.test(u) ? 60 : 1;
const TU = '(hours?|hrs?|h|minutes?|mins?|seconds?|secs?)';
const reTime = new RegExp(`(?:(\\d+)\\s*[×x]\\s*)?(?<![\\d.,/])(${NUM})(?:${TO}(${NUM}))?[\\s-]*${TU}(?![\\p{L}])(?:\\s*(?:and\\s+)?(${NUM})\\s*(minutes?|mins?)(?![\\p{L}]))?(?:${TO}(${NUM})\\s*${TU}(?![\\p{L}]))?`, 'giu');
const reAmt = new RegExp(`(?<![\\d.,/\\p{L}])(${NUM})(?:${TO}(${NUM}))?\\s?(${UNIT.slice(0, -3)})`, 'giu');
const reCount = /\b(?:into|form|shape|make)\s+(\d+)\s+(?=(?:equal |even |roughly equal )?(?:pieces|balls|portions|rounds|loaves|buns|rolls|strands|logs|tortillas|squares)\b)/gi;

export function findTimes(text) {
  const out = [];
  for (const m of text.matchAll(reTime)) {
    if (/^\s*(old|ago|ahead|before|in advance)\b/i.test(text.slice(m.index + m[0].length))) continue;
    let lo = toNum(m[2]) * SECS(m[4]) + (m[5] ? toNum(m[5]) * 60 : 0), hi = m[3] ? toNum(m[3]) * SECS(m[4]) : 0;
    if (m[7]) hi = toNum(m[7]) * SECS(m[8]);
    if (!(lo > 0) || lo > 96 * 3600) continue;
    out.push({ k: 'time', at: m.index, end: m.index + m[0].length, text: m[0], secs: Math.round(lo), max: hi > lo ? Math.round(hi) : 0, reps: Math.min(+m[1] || 1, 24) });
  }
  return out;
}
// Amounts in prose scale with the recipe, except the size of a piece: more loaves means more pieces, not bigger ones.
export function findAmounts(text) {
  const out = [];
  for (const m of text.matchAll(reAmt)) {
    const before = text.slice(Math.max(0, m.index - 32), m.index), after = text.slice(m.index + m[0].length);
    const fixed = /(\b(pieces?|balls?|portions?|rounds?|each|per|at|lots|batches)\b[^.;]*|[×x]\s*)$/i.test(before) || /^\s*(each|apiece|per|pieces?|balls?|portions?|rounds?|loaf|loaves|tins?|pans?)\b/i.test(after);
    out.push({ k: 'amt', at: m.index, end: m.index + m[0].length, text: m[0], qty: toNum(m[1]), qty2: m[2] ? toNum(m[2]) : null, unit: unitOf(m[3]), fixed });
  }
  for (const m of text.matchAll(reCount)) { const at = m.index + m[0].indexOf(m[1]); out.push({ k: 'amt', at, end: at + m[1].length, text: m[1], qty: +m[1], qty2: null, unit: '', fixed: false }); }
  return out;
}

// For each step, which ingredients it can name without ambiguity. First mention only, never "the remaining water".
export function ingredientFinder(groups) {
  const used = new Set(), finals = groups.filter(g => !g.feeds);
  const aliases = i => { const w = i.name.toLowerCase().split(/\s+/); return w.map((_, n) => w.slice(n).join(' ')).filter(a => a.length > 2); };
  return function begin(stepTitle, sectionTitle) {
    const t = (stepTitle || '').toLowerCase();
    let pool = groups.filter(g => g.key && (groupKey(sectionTitle) === g.key || (hasWord(t, g.key) && (g.feeds ? t.trim() === g.key || new RegExp(`^(build|make|feed|prepare|cook|refresh|start|mix)\\s+(the\\s+|your\\s+)?${g.key}`).test(t) : true))));
    if (!pool.length) pool = finals;
    const items = pool.flatMap(g => g.items), count = {};
    for (const i of items) for (const a of new Set(aliases(i))) count[a] = (count[a] || 0) + 1;
    const names = items.filter(i => i.qty != null).flatMap(i => aliases(i).filter(a => count[a] === 1).map(a => [a, i])).sort((a, b) => b[0].length - a[0].length);
    return text => {
      const out = [], low = text.toLowerCase();
      for (const [a, i] of names) {
        if (used.has(i)) continue;
        const m = low.match(new RegExp(`(?<![\\p{L}\\d-])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}-])`, 'u'));
        if (!m || out.some(o => m.index < o.end && m.index + a.length > o.at)) continue;
        const before = low.slice(0, m.index), after = low.slice(m.index + a.length);
        if (new RegExp(`${NUM}\\s?(${UNIT})\\s+(of\\s+)?(the\\s+)?(\\p{L}+\\s+)?$`, 'iu').test(before) || /^\s*[(:–—]?\s*(about |~)?\d/.test(after)) { used.add(i); continue; }
        if (/\b(remaining|reserved|rest of|last of|more|extra|some|little|splash|pinch|most|half|third|quarter|dust\w*|lightly|bit of|wet|no|without|except|dry|all but|like)\b[^.,;]{0,14}$/.test(before)) continue;
        if (/^\s+(the|a|an|your|it|both|each|bath)\b/.test(after)) continue;
        used.add(i);
        out.push({ k: 'ing', at: m.index, end: m.index + a.length, text: text.slice(m.index, m.index + a.length), ing: i, of: i.unit ? '' : i.name.slice(0, i.name.length - a.length).trim() });
      }
      return out;
    };
  };
}

// Splits text into ordered, non-overlapping pieces.
export function pieces(text, finds) {
  const found = finds.flat().sort((a, b) => a.at - b.at || b.end - a.end), out = [];
  let p = 0;
  for (const f of found) { if (f.at < p) continue; if (f.at > p) out.push({ k: 'text', text: text.slice(p, f.at) }); out.push(f); p = f.end; }
  if (p < text.length) out.push({ k: 'text', text: text.slice(p) });
  return out;
}

/* ---------- small Markdown renderer for prose ---------- */

export function inline(text, leaf = esc) {
  const m = text.match(/\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`|\[([^\]]+)\]\((https?:[^)\s]+)\)|(?<![\p{L}\d*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\p{L}\d*])|(?<![\p{L}\d_])_(?!\s)([^_\n]+?)(?<!\s)_(?![\p{L}\d_])/u);
  if (!m) return text ? leaf(text) : '';
  const a = text.slice(0, m.index), z = text.slice(m.index + m[0].length), bold = m[1] || m[2], em = m[6] || m[7];
  const mid = bold ? c => `<strong>${inline(bold, c)}</strong>` : m[3] ? () => `<code>${esc(m[3])}</code>` : m[4] ? () => `<a href="${esc(m[5])}" target="_blank" rel="noopener">${esc(m[4])}</a>` : c => `<em>${inline(em, c)}</em>`;
  return (a ? leaf(a) : '') + mid(leaf) + inline(z, leaf);
}
export function blocksHtml(text, leaf = esc) {
  const lines = (text || '').split('\n'), out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    const list = l.match(/^\s*([-*+•]|\d+[.)])\s+/);
    if (list) {
      const tag = /\d/.test(list[1]) ? 'ol' : 'ul', items = [];
      for (; i < lines.length && /^\s*([-*+•]|\d+[.)])\s+/.test(lines[i]); i++) items.push(`<li>${inline(lines[i].replace(/^\s*([-*+•]|\d+[.)])\s+/, ''), leaf)}</li>`);
      i--; out.push(`<${tag}>${items.join('')}</${tag}>`);
    } else if (/^\s*\|/.test(l)) {
      const rows = [];
      for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) if (!/^[\s|:-]+$/.test(lines[i])) rows.push(cells(lines[i]));
      i--; out.push(`<div class="scroll"><table>${rows.map((r, n) => `<tr>${r.map(c => n ? `<td>${inline(c, leaf)}</td>` : `<th>${inline(c, leaf)}</th>`).join('')}</tr>`).join('')}</table></div>`);
    } else out.push(`<p>${inline(l.replace(/^\s*>\s?/, ''), leaf)}</p>`);
  }
  return out.join('');
}
const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());

/* ---------- Markdown in ---------- */

const H_ING = /^(ingredients?|formula|what you('ll)? need)\b/i, H_STEPS = /^(method|instructions?|directions?|steps|procedure|process|preparation|how to make( it)?)\b/i, H_LOG = /^(log|bake log|baking log)$/i;
const Y = /^[*_]*(makes|yields?|serves|servings)[*_]*\s*:?\s*[*_]*\s*(.+?)[*_]*$/i;
const headText = s => plain(s).replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/[\s:]+$/, '').trim();
const asYield = (k, v) => /^serv/i.test(k) && /^\d+([–-]\d+)?$/.test(v.trim()) ? v.trim() + ' servings' : v.trim().replace(/\.$/, '');

function readBlocks(text) {
  const nodes = [{ level: 0, h: '', blocks: [] }], lines = text.split('\n');
  let item = null, gap = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/\t/g, '    '), cur = nodes[nodes.length - 1], push = b => { cur.blocks.push(b); item = null; };
    if (!l.trim()) { gap = true; continue; }
    if (/^\s*([-*_]\s*){3,}$/.test(l)) { item = null; continue; }
    const h = l.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*$/), b = !h && l.match(/^\*\*([^*]+)\*\*\s*:?\s*$/), w = !h && !b && l.match(/^([A-Z][\p{L}' ]{2,40}):?\s*$/u);
    if (h || b || (w && (H_ING.test(w[1]) || H_STEPS.test(w[1]) || (/:\s*$/.test(l) && !item)))) {
      nodes.push({ level: h ? h[1].length : w && (H_ING.test(w[1]) || H_STEPS.test(w[1])) || b && (H_ING.test(b[1]) || H_STEPS.test(b[1])) ? 2 : 6, h: headText(h ? h[2] : (b || w)[1]), blocks: [] });
      item = null; gap = false; continue;
    }
    const indent = l.match(/^\s*/)[0].length;
    if (item && indent >= 2) { item.kids.push(l.slice(Math.min(indent, item.pad))); gap = false; continue; }
    if (/^\s*\|/.test(l)) {
      const rows = []; for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) rows.push(lines[i].trim());
      i--; push({ k: 'table', rows }); gap = false; continue;
    }
    const o = l.match(/^(\s*\d+[.)]\s+)(.*)/), u = !o && l.match(/^(\s*[-*+•]\s+)(.*)/);
    if (o || u) { const m = o || u; push(item = { k: o ? 'ol' : 'ul', text: m[2], kids: [], pad: m[1].length }); item = cur.blocks[cur.blocks.length - 1]; }
    else if (item && !gap) item.text += ' ' + l.trim();
    else { const last = cur.blocks[cur.blocks.length - 1]; if (last?.k === 'p' && !gap) last.text += '\n' + l.trim(); else push({ k: 'p', text: l.trim() }); }
    gap = false;
  }
  return nodes;
}
const backToText = bl => bl.map(b => b.k === 'table' ? b.rows.join('\n') : b.k === 'p' ? b.text : (b.k === 'ol' ? '1. ' : '- ') + [b.text, ...b.kids].join('\n')).reduce((a, t, i) => a + (i ? (/^(- |1\. )/.test(t) && /^(- |1\. )/.test(a.split('\n').pop()) ? '\n' : '\n\n') : '') + t, '').replace(/\n{3,}/g, '\n\n');
function renumber(t) { let n = 0; return t.split('\n').map(l => /^1\. /.test(l) ? `${++n}. ${l.slice(3)}` : (/^\S/.test(l) && !/^- /.test(l) && (n = 0), l)).join('\n'); }

function tableLines(rows) {
  const body = rows.filter(r => !/^[\s|:-]+$/.test(r)).map(cells), head = body.shift() || [];
  const isQty = c => new RegExp(`^(~|about )?${NUM}(${TO}${NUM})?\\s*(${UNIT})?$`, 'iu').test(plain(c));
  const col = head.findIndex((_, c) => c && body.filter(r => isQty(r[c] || '')).length >= body.length / 2);
  const unit = col > 0 && /\b(g|grams?|ml)\b/i.test(head[col]) ? ' g' : '';
  if (col < 0) return body.map(r => r.filter(Boolean).join(', '));
  return body.filter(r => !/^\W*total\b/i.test(r[0])).map(r => { const q = plain(r[col] || ''), others = r.filter((c, n) => n && n !== col && c && !/^[\d.,~–\s-]+%?$/.test(plain(c)) && c !== '—').map(plain); return [`${q}${/^[\d.,]+$/.test(q) ? unit : ''} ${plain(r[0])}`.trim(), ...others].join(', '); });
}
const qtyShare = bl => { const t = bl.flatMap(b => b.k === 'ul' ? [b.text] : b.k === 'table' ? tableLines(b.rows) : b.k === 'p' ? b.text.split('\n') : []); return t.length ? t.filter(x => parseIng(x).qty != null).length / t.length : 0; };
const looksIng = bl => !bl.some(b => b.k === 'ol') && bl.some(b => b.k !== 'p') && qtyShare(bl) >= .5;

const DATED = /^\*\*(\d{4}-\d\d-\d\d)\*\*\s*(?:—|–|-|:)?\s*([\s\S]*)$/;
function readEntry(t, step) {
  const m = t.match(DATED); if (!m) return null;
  const e = { id: uid(), t: m[1], text: m[2].trim() }; if (step) e.step = step;
  const c = e.text.match(/^Changed: (.+?)(?:\n([\s\S]*))?$/);
  if (c) { e.changes = c[1].replace(/\.$/, '').split('; ').map(x => { const a = x.match(/^(.+?): (.+) → (.+)$/); return a ? { l: a[1], a: a[2], b: a[3] } : { l: x }; }); e.text = (c[2] || '').trim(); }
  return e;
}

export function fromMarkdown(src, fallback = '') {
  let text = src.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim();
  // A whole Claude reply, chat and all: the recipe is the code block that has a heading in it.
  const fence = [...text.matchAll(/^(`{3,})\w*[ \t]*\n([\s\S]*?)\n\1[ \t]*$/gm)].find(m => /^#{1,3} \S/m.test(m[2])); if (fence) text = fence[2].trim();
  const r = { title: '', yield: '', intro: '', front: '', sections: [], log: [] };
  const fm = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (fm) {
    text = text.slice(fm[0].length);
    r.front = fm[1].split('\n').filter(l => { const m = l.match(/^(yield|makes|serves|servings):\s*["']?(.+?)["']?\s*$/i); if (m) r.yield = asYield(m[1], m[2]); return !m; }).join('\n').trim();
  }
  const nodes = readBlocks(text);
  let ctx = null, intro = [];
  const last = t => { const s = r.sections[r.sections.length - 1]; return s?.type === t ? s : null; };
  const addText = (title, bl) => { const t = renumber(backToText(bl)); if (t || title) r.sections.push({ id: uid(), type: 'text', title, text: t }); };
  const addIng = (title, bl) => {
    const lines = [];
    for (const b of bl) {
      if (b.k === 'table') lines.push(...tableLines(b.rows));
      else if (b.k === 'p') for (const l of b.text.split('\n')) parseIng(l).qty == null && l.length > 60 ? intro.push({ k: 'p', text: l }) : lines.push(cleanLine(l));
      else lines.push(cleanLine(b.text), ...b.kids.map(cleanLine).filter(Boolean));
    }
    r.sections.push({ id: uid(), type: 'ing', title, lines });
  };
  const mkStep = (t, kids = []) => {
    const s = { id: uid(), title: '', text: t };
    const m = t.match(/^\*\*(.+?)\*\*\s*[:.—–]?\s*([\s\S]*)$/), n = !m && t.match(/^([A-Z][^.:*\n]{2,40}):\s+(\S[\s\S]*)$/);
    if (m && (m[2] || m[1].length < 60)) { s.title = m[1].replace(/[\s:.]+$/, ''); s.text = m[2]; }
    else if (n && n[1].split(/\s+/).length <= 5) { s.title = n[1]; s.text = n[2]; }
    const body = [];
    for (const k of kids) { const q = k.match(/^\s*>\s?(.*)$/), e = q && readEntry(q[1], s.id); if (e) r.log.push(e); else if (q && r.log.at(-1)?.step === s.id) r.log.at(-1).text += '\n' + q[1]; else body.push(k); }
    if (body.length) s.text = [s.text, ...body].filter((x, i) => i || x).join('\n');
    return s;
  };
  const addSteps = (title, bl) => {
    const s = { id: uid(), type: 'steps', title, steps: [] }, has = k => bl.some(b => b.k === k), main = has('ol') ? 'ol' : has('ul') ? 'ul' : 'p', pre = [];
    for (const b of bl) {
      if (b.k === main) s.steps.push(mkStep(b.text, b.kids || []));
      else if (!s.steps.length) pre.push(b);
      else s.steps.at(-1).text += '\n' + backToText([b]);
    }
    if (pre.length) addText('', pre);
    r.sections.push(s);
  };
  const sub = (h, bl) => {
    const n = h.match(/^(?:step\s*)?\d+\s*[.:)–—-]\s*(.+)$/i);
    if (!bl.length && !n) r.sections.push({ id: uid(), type: 'steps', title: h, steps: [] });
    else if (bl.some(b => b.k === 'ol') && !n) addSteps(h, bl);
    else { let s = last('steps'); if (!s) r.sections.push(s = { id: uid(), type: 'steps', title: '', steps: [] }); s.steps.push({ id: uid(), title: n ? n[1] : h, text: renumber(backToText(bl)) }); }
  };
  nodes.forEach((n, i) => {
    let { h, blocks: bl, level } = n;
    if (i && !r.title && !H_ING.test(h) && !H_STEPS.test(h) && !r.sections.length && (level === 1 || i === 1)) { r.title = h; h = ''; level = 0; }
    if (!h) { // before any section: intro, unless it is plainly a list of ingredients or steps
      const rest = [];
      for (const b of bl) {
        if (b.k === 'p' || b.k === 'ul') { const keep = b.text.split(/\n|\s+\|\s+/).filter(l => { const m = cleanLine(l).match(Y); if (m && !r.yield) { r.yield = asYield(m[1], m[2]); return false; } return true; }); if (!keep.length) continue; b.text = keep.join('\n'); }
        rest.push(b);
      }
      const lists = rest.filter(b => b.k !== 'p'), ol = rest.findIndex(b => b.k === 'ol');
      const a = ol < 0 ? rest : rest.slice(0, ol);
      if (lists.length && looksIng(a.filter(b => b.k !== 'p'))) { intro.push(...a.filter(b => b.k === 'p')); addIng('', a.filter(b => b.k !== 'p')); } else intro.push(...a);
      if (ol >= 0) addSteps('', rest.slice(ol));
      return;
    }
    if (H_LOG.test(h)) { const other = bl.filter(b => { const e = b.k === 'ul' && readEntry([b.text, ...b.kids].join('\n')); if (e) r.log.push(e); return !e; }); if (other.length) addText(h, other); ctx = null; return; }
    if (H_ING.test(h) || /\bingredients$/i.test(h)) {
      const y = h.match(/\((?:makes|serves|for)\s+(.+?)\)/i); if (y && !r.yield) r.yield = asYield(/serves/i.test(y[0]) ? 'serves' : '', y[1]);
      const t = h.replace(/\(.*?\)/g, '').replace(/\bingredients?\b|\bformula\b|^what you('ll)? need/gi, '').replace(/^\s*(for\s+)?(the\s+)?|[\s:–—-]+$/gi, '').trim();
      ctx = { m: 'ing', level }; if (bl.length) addIng(t && t[0].toUpperCase() + t.slice(1), bl); return;
    }
    if (H_STEPS.test(h)) { ctx = { m: 'steps', level }; if (bl.length) addSteps('', bl); return; }
    if (ctx && level > ctx.level) {
      if (ctx.m === 'steps') return sub(h, bl);
      if (looksIng(bl) || (bl.length && !bl.some(b => b.k === 'ol') && (bl.some(b => b.k === 'ul') || qtyShare(bl) >= .5))) return addIng(h.replace(/^for (the )?/i, '').replace(/^./, c => c.toUpperCase()), bl);
    }
    if (looksIng(bl)) { ctx = null; return addIng(h, bl); }
    if (/^((day|step|phase|stage|part)\s*\d|\d+[.)]\s)/i.test(h)) { ctx = { m: 'steps', level: level - 1 }; return sub(h, bl); }
    if (bl.some(b => b.k === 'ol')) { ctx = { m: 'steps', level }; return addSteps(h, bl); }
    ctx = null; addText(h, bl);
  });
  r.intro = backToText(intro);
  if (!r.title) { r.title = fallback; if (!r.title && intro[0]?.k === 'p' && intro[0].text.length < 70 && !/\n/.test(intro[0].text)) { r.title = headText(intro[0].text); r.intro = backToText(intro.slice(1)); } }
  r.sections = r.sections.filter(s => s.type !== 'steps' || s.steps.length || s.title);
  return r;
}

/* ---------- Markdown out ---------- */

// Newest first. Entries read from a file carry only a date and are already newest first; ones made here carry a time.
export const sortLog = log => log.filter(e => !e.step).map((e, i) => [e, i]).sort(([x, i], [y, j]) => y.t.localeCompare(x.t) || (x.t.length > 10 ? j - i : i - j)).map(x => x[0]);
export function changeText(c) { return c.a != null ? `${c.l}: ${c.a} → ${c.b}` : c.l; }
export function toMarkdown(r) {
  const out = [], front = [r.yield && `yield: ${r.yield}`, r.front].filter(Boolean).join('\n');
  if (front) out.push(`---\n${front}\n---`);
  out.push(`# ${r.title || 'Untitled recipe'}`); if (r.intro) out.push(r.intro);
  let prev = '', n = 0;
  const dated = (e, br) => `**${e.t.slice(0, 10)}** ${[e.changes?.length && `Changed: ${e.changes.map(changeText).join('; ')}`, e.text].filter(Boolean).join('\n').replace(/\n/g, br)}`;
  r.sections.forEach((s, i) => {
    if (s.type === 'text') {
      const before = !s.title && r.sections[i + 1]?.type === 'steps' && prev !== 'steps';
      if (before) { out.push('## Method'); prev = 'steps'; } else { out.push(`## ${s.title || 'Notes'}`); prev = 'text'; }
      out.push(s.text); return;
    }
    if (prev !== s.type) out.push(s.type === 'ing' ? '## Ingredients' : '## Method');
    prev = s.type;
    if (s.title) out.push(`### ${s.title}`);
    if (s.type === 'ing') out.push(s.lines.map(l => `- ${l}`).join('\n'));
    else out.push(s.steps.map(p => {
      const lead = `${++n}. `, pad = ' '.repeat(lead.length), notes = r.log.filter(e => e.step === p.id).map(e => `\n${pad}> ${dated(e, `\n${pad}> `)}`).join('');
      return lead + [p.title && `**${p.title}.**`, p.text.replace(/\n+/g, '\n').replace(/\n/g, '\n' + pad)].filter(Boolean).join(' ') + notes;
    }).join('\n'));
  });
  const log = sortLog(r.log);
  if (log.length) out.push('## Log', log.map(e => `- ${dated(e, '\n  ')}`).join('\n'));
  return out.filter(Boolean).join('\n\n') + '\n';
}

/* ---------- what changed between two versions ---------- */

function phrase(a, b) { // the words that differ, if they sit together
  const x = a.split(/\s+/), y = b.split(/\s+/); let i = 0, j = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  while (j < x.length - i && j < y.length - i && x.at(-1 - j) === y.at(-1 - j)) j++;
  const p = x.slice(i, x.length - j), q = y.slice(i, y.length - j);
  return p.length && q.length && p.length <= 5 && q.length <= 5 ? [p.join(' '), q.join(' ')].map(s => plain(s).replace(/[.,;:]+$/, '')) : null;
}
const cap = s => s && s[0].toUpperCase() + s.slice(1);
export function diff(a, b) {
  const out = [], secs = (r, t) => r.sections.filter(s => s.type === t);
  if (a.title !== b.title) out.push({ l: 'Title', a: a.title, b: b.title });
  if (a.yield !== b.yield) out.push({ l: 'Makes', a: a.yield || 'not set', b: b.yield || 'not set' });
  const ings = r => secs(r, 'ing').flatMap(s => s.lines.filter(l => l.trim()).map(l => ({ s, ...parseIng(l) })));
  const A = ings(a), B = ings(b), same = (x, y) => x.s.id === y.s.id && x.name.toLowerCase() === y.name.toLowerCase();
  const multi = i => [...A, ...B].some(o => o.s.id !== i.s.id && o.name.toLowerCase() === i.name.toLowerCase()) && i.s.title ? ` (${i.s.title.toLowerCase()})` : '';
  const q = i => i.qty == null ? i.note || 'no amount' : fmtQty(i.qty, i.qty2, i.unit), left = [...B];
  for (const x of A) {
    const n = left.findIndex(y => same(x, y));
    if (n < 0) { out.push({ l: `Removed ${x.raw}`, gone: x }); continue; }
    const y = left.splice(n, 1)[0];
    if (q(x) !== q(y)) out.push({ l: cap(x.name) + multi(x), a: q(x), b: q(y) }); else if (x.raw !== y.raw) out.push({ l: cap(x.name) + multi(x), a: x.note || 'no note', b: y.note || 'no note' });
  }
  for (const y of left) { // same line, different name: a swap rather than a removal and an addition
    const k = out.findIndex(o => o.gone && o.gone.s.id === y.s.id && o.gone.qty === y.qty && o.gone.unit === y.unit);
    if (k >= 0) out[k] = { l: 'Swapped', a: out[k].gone.raw, b: y.raw }; else out.push({ l: `Added ${y.raw}` });
  }
  const steps = r => secs(r, 'steps').flatMap(s => s.steps), P = steps(a), Q = steps(b), nm = (p, all) => p.title || `Step ${all.indexOf(p) + 1}`;
  for (const p of P) {
    const s = Q.find(x => x.id === p.id);
    if (!s) out.push({ l: `Removed step “${nm(p, P)}”` });
    else if (p.text !== s.text) { const w = phrase(p.text, s.text); out.push(w ? { l: nm(s, Q), a: w[0], b: w[1] } : { l: `Reworded “${nm(s, Q)}”` }); }
    else if (p.title !== s.title) out.push({ l: 'Step name', a: nm(p, P), b: nm(s, Q) });
  }
  for (const s of Q) if (!P.some(p => p.id === s.id)) out.push({ l: `Added step “${nm(s, Q)}”` });
  const keep = P.filter(p => Q.some(s => s.id === p.id)).map(p => p.id).join(), now = Q.filter(s => P.some(p => p.id === s.id)).map(s => s.id).join();
  if (keep !== now) out.push({ l: 'Reordered steps' });
  for (const s of secs(b, 'text')) { const o = secs(a, 'text').find(x => x.id === s.id); if (!o) out.push({ l: `Added “${s.title}”` }); else if (o.text !== s.text || o.title !== s.title) out.push({ l: `Edited “${s.title}”` }); }
  for (const s of secs(a, 'text')) if (!b.sections.some(x => x.id === s.id)) out.push({ l: `Removed “${s.title}”` });
  return out.map(({ gone, ...c }) => c);
}
