import assert from 'node:assert/strict';
import test from 'node:test';
import { fromMarkdown, toMarkdown, parseIng, analyse, findTimes, findAmounts, ingredientFinder, sortLog, diff, fmtQty } from '../js/parse.js';
import { samples } from '../js/samples.js';
import { PROMPT } from '../js/prompt.js';
import { want, have, listed } from '../tools/stamp.mjs';
import { readdirSync } from 'node:fs';

const strip = r => JSON.parse(JSON.stringify({ t: r.title, y: r.yield, i: r.intro, s: r.sections, l: r.log }, (k, v) => ['id', 'before', 'step'].includes(k) ? undefined : v));
const ing = l => { const i = parseIng(l); return [i.qty, i.qty2, i.unit, i.name, i.note]; };

test('ingredient lines, however they are written', () => {
  assert.deepEqual(ing('- **800 g** bread flour'), [800, null, 'g', 'bread flour', '']);
  assert.deepEqual(ing('800g (6⅔ cups) bread flour'), [800, null, 'g', 'bread flour', '6⅔ cups']);
  assert.deepEqual(ing('Bread flour: 800 g (80%)'), [800, null, 'g', 'Bread flour', '80%']);
  assert.deepEqual(ing('Water — 1,050 g, warm'), [1050, null, 'g', 'Water', 'warm']);
  assert.deepEqual(ing('1 1/2 cups milk'), [1.5, null, 'cup', 'milk', '']);
  assert.deepEqual(ing('2–3 Tbsp. honey, to taste'), [2, 3, 'tbsp', 'honey', 'to taste']);
  assert.deepEqual(ing('2 large eggs'), [2, null, '', 'large eggs', '']);
  assert.deepEqual(ing('[ ] Salt, to taste'), [null, null, '', 'Salt', 'to taste']);
  assert.deepEqual(ing('00 flour, 500 g').slice(3), ['flour', '500 g']);
});
test('scaling formats', () => {
  assert.equal(fmtQty(1.2, null, 'g', .5), '0.6 g'); assert.equal(fmtQty(1.5, null, 'cup', 1.5), '2¼ cups'); assert.equal(fmtQty(675, null, 'g', 1.5), '1013 g');
  assert.equal(fmtQty(1, null, 'tsp', 1 / 3), '⅓ tsp'); assert.equal(fmtQty(3, null, '', 1 / 3), '1');
});
test('hydration counts the flour and water inside the levain', () => {
  const a = analyse(samples()[0]);
  assert.equal(a.dough.total, 1795); assert.ok(Math.abs(a.dough.hydration - 77.5) < .01);
  const milk = analyse(samples()[2]); assert.equal(milk.dough.total, 717); assert.equal(milk.dough.hydration, null);
  assert.equal(analyse(samples()[5]).dough, null);
});
test('times', () => {
  const t = s => findTimes(s).map(x => [x.secs, x.max, x.reps]);
  assert.deepEqual(t('Rest 45 min, then 2–3 hours'), [[2700, 0, 1], [7200, 10800, 1]]);
  assert.deepEqual(t('4 × 30 min'), [[1800, 0, 4]]); assert.deepEqual(t('1 hour and 15 minutes'), [[4500, 0, 1]]);
  assert.deepEqual(t('45 min to 1 hour'), [[2700, 3600, 1]]); assert.deepEqual(t('a 30-minute rest; 1½ h'), [[1800, 0, 1], [5400, 0, 1]]);
  assert.deepEqual(t('24–26 °C, 5 mm thick, 2 humps'), []);
});
test('piece weights do not scale, other amounts do', () => {
  const f = s => findAmounts(s).map(x => [x.text, x.fixed]);
  assert.deepEqual(f('divide into 2 pieces of about 895 g'), [['895 g', true], ['2', false]]); assert.deepEqual(f('with the last 25 g of water'), [['25 g', false]]);
  assert.deepEqual(f('3 pieces, about 235 g each.'), [['235 g', true]]); assert.deepEqual(f('4 × 250 g'), [['250 g', true]]);
});
test('ingredient amounts appear once, and only when unambiguous', () => {
  const r = samples()[0], begin = ingredientFinder(analyse(r).groups), got = [];
  for (const s of r.sections.filter(s => s.type === 'steps')) for (const p of s.steps) for (const f of begin(p.title, s.title)(p.text)) got.push([p.title, f.text, f.ing.qty]);
  assert.deepEqual(got, [['Build the levain', 'starter', 25], ['Build the levain', 'water', 100], ['Add levain and salt', 'levain', 200], ['Add levain and salt', 'salt', 20]]);
});
test('samples survive a round trip through Markdown', () => { for (const s of samples()) assert.deepEqual(strip(fromMarkdown(toMarkdown(s))), strip(s), s.title); });

const CLAUDE = [`# 🍞 Seeded Rye Sandwich Loaf

A sturdy loaf. **Makes:** 1 loaf

**Yield:** 1 large loaf | **Total time:** ~20 hours

---

## Ingredients

**For the rye sour:**
- 100g whole rye flour
- 100g water (30°C)
- 10g rye starter

**For the dough:**
| Ingredient | Weight | Baker's % |
|---|---|---|
| Bread flour | 400 g | 80% |
| Rye sour | 200 g | 40% |
| Water | 250 g | 50% |
| Salt | 10 g | 2% |

## Instructions

### Step 1: Make the rye sour (the night before)
Mix everything and leave for 12–14 hours.

- It should smell fruity
- Bubbles on top

### Step 2: Mix
Combine flour and water. Rest for 30 minutes.

## Tips
- Use a scraper.

## Why this works
Rye has **pentosans**.`,
`Quick pita

Serves 4

Ingredients:
300 g flour
190 g water
6 g salt

Method:
1. Mix and rest 10 min.
2) Roll: to 5 mm thick
   keep them floured
3. Bake 3 min`,
`## Cinnamon knots
## Dough
* 500 g flour
* 300 g milk
## Filling
* 100 g butter
## Method
#### Day 1
1. **Mix the dough** – 10 min.
   - scrape the bowl
2. Chill overnight.

Let it go longer if the fridge is cold.
#### Day 2
1. **Shape:** Roll out. Spread the butter.
## Notes
Freeze well.`];
const words = s => s.replace(/\p{Extended_Pictographic}|\|[\s|:-]+\|/gu, ' ').toLowerCase().match(/[\p{L}]{3,}/gu);
test('imports keep every word', () => {
  for (const c of CLAUDE) {
    const r = fromMarkdown(c), out = new Set(words(toMarkdown(r)));
    const lost = words(c).filter(w => !out.has(w) && !['ingredients', 'ingredient', 'instructions', 'method', 'step', 'for', 'the', 'weight', 'baker', 'makes', 'serves', 'yield'].includes(w));
    assert.deepEqual(lost, [], r.title);
  }
});
test('import structure', () => {
  const shape = r => r.sections.map(s => `${s.type}:${s.title}:${(s.lines || s.steps || [1]).length}`);
  const [a, b, c] = CLAUDE.map(x => fromMarkdown(x));
  assert.deepEqual([a.title, a.yield], ['Seeded Rye Sandwich Loaf', '1 large loaf']); assert.deepEqual(shape(a), ['ing:Rye sour:3', 'ing:Dough:4', 'steps::2', 'text:Tips:1', 'text:Why this works:1']);
  assert.ok(Math.abs(analyse(a).dough.hydration - (250 + 200 * 105 / 210) / (400 + 200 * 105 / 210) * 100) < .01);
  assert.deepEqual([b.title, b.yield], ['Quick pita', '4 servings']); assert.deepEqual(shape(b), ['ing::3', 'steps::3']);
  assert.equal(c.title, 'Cinnamon knots'); assert.deepEqual(shape(c), ['ing:Dough:2', 'ing:Filling:1', 'steps:Day 1:2', 'steps:Day 2:1', 'text:Notes:1']);
});
test('diff reads like a lab note', () => {
  const a = samples()[0], b = structuredClone(a), d = b.sections.find(s => s.title === 'Final dough');
  d.lines[2] = '700 g water, 30 °C'; d.lines.push('10 g honey'); b.sections[2].steps[4].text = b.sections[2].steps[4].text.replace('2–3 hours', '3–4 hours');
  assert.deepEqual(diff(a, b), [{ l: 'Water (final dough)', a: '675 g', b: '700 g' }, { l: 'Added 10 g honey' }, { l: 'Finish bulk', a: '2–3', b: '3–4' }]);
  assert.deepEqual(diff(a, structuredClone(a)), []);
});
test('log order: newest first, including two entries made moments apart', () => {
  const order = l => sortLog(l.map(([t, text]) => ({ t, text }))).map(e => e.text).join('');
  assert.equal(order([['2026-12-20', 'b'], ['2026-12-13', 'c'], ['2027-01-01T09:00:00', 'a']]), 'abc');
  assert.equal(order([['2027-01-01T09:00:00', 'b'], ['2027-01-01T09:00:00', 'a']]), 'ab');
});
test('the format the Claude prompt asks for imports cleanly, even with chat around it', () => {
  const reply = `Here's the recipe book version:\n\n${PROMPT.match(/```markdown[\s\S]*?\n```/)[0]}\n\nWant me to adjust the schedule?`, r = fromMarkdown(reply), a = analyse(r);
  assert.deepEqual([r.title, r.yield, r.intro], ['Weekday sourdough', '1 loaf', "One or two lines on what it is and what it's good for."]);
  assert.deepEqual(r.sections.map(s => `${s.type}:${s.title}:${(s.lines || s.steps || [1]).length}`), ['ing:Levain:3', 'ing:Final dough:4', 'steps:Day 1:4', 'steps:Day 2:1', 'text:If it goes wrong:1']);
  assert.equal(a.dough.total, 860); assert.ok(Math.abs(a.dough.hydration - 70) < .01);
  const steps = r.sections.flatMap(s => s.steps || []), begin = ingredientFinder(a.groups);
  assert.ok(steps.every(p => p.title)); assert.deepEqual(steps.map(p => findTimes(p.text).length), [1, 1, 1, 1, 2]);
  assert.deepEqual(steps.map(p => begin(p.title, '')(p.text).map(f => `${f.text} ${f.ing.qty}`).sort().join()), ['bread flour 50,starter 10,water 50', 'bread flour 450,fine salt 10,levain 100', '', '', '']);
  assert.ok(!/adjust the schedule|Here's/.test(toMarkdown(r)));
});
test('a Log that Claude passes back keeps its dates', () => {
  const s = samples()[0], r = fromMarkdown('```markdown\n' + toMarkdown(s) + '```');
  assert.equal(r.log.length, s.log.length); assert.equal(r.log.filter(e => e.step).length, 1); assert.deepEqual(r.log.find(e => e.changes).changes, s.log.find(e => e.changes).changes);
});
test('the offline cache lists every file and is stamped with the current version', () => {
  for (const d of ['js', 'icons']) for (const f of readdirSync(new URL(`../${d}`, import.meta.url))) assert.ok(listed.includes(`${d}/${f}`), `${d}/${f} missing from sw.js`);
  assert.equal(have, want, 'run npm run stamp');
});
