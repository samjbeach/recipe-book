// What to tell Claude so a recipe comes out ready to import. The example is parsed by the tests, so keep it valid.
export const PROMPT = `I keep my recipes in an app that imports Markdown. Once we've settled on a recipe, or whenever I ask for the "recipe book version", give me the complete recipe in a single code block in the chat (not an artifact or a recipe card), laid out like this:

\`\`\`markdown
---
yield: 1 loaf
---
# Weekday sourdough

One or two lines on what it is and what it's good for.

## Ingredients
### Levain
- 10 g mature starter
- 50 g bread flour
- 50 g water
### Final dough
- 450 g bread flour
- 300 g water, 30 °C
- 100 g levain
- 10 g fine salt

## Method
### Day 1
1. **Build the levain.** Stir the starter, bread flour and water together. Cover for 4–5 hours, until domed and doubled.
2. **Mix.** Combine the bread flour with 275 g of the water. Rest 45 min, then work in the levain, the fine salt and the last 25 g of water.
3. **Fold.** 4 × 30 min. Each round, lift and fold all four sides with wet hands.
4. **Shape.** Shape tightly, then into a floured banneton. Refrigerate overnight, 12–16 hours.
### Day 2
5. **Bake.** 250 °C covered for 20 min, then 230 °C uncovered for 20–25 min, until deep brown.

## If it goes wrong
- **Spreads flat:** bulk went too long. Shorten it before changing the flour.
\`\`\`

How to fill it in:
- Ingredients go one per line: amount, name, then any note after a comma. Use grams, except for small seasonings.
- Give a levain, poolish, tangzhong or filling its own ### group. If it goes into the dough, list it there again under the same name, with the amount used.
- Leave out baker's percentages and hydration. The app works them out.
- In the steps, call each ingredient by its name in the list. The app shows the amount beside it, so only write an amount when a step uses part of it, like "275 g of the water".
- Write every time in digits (45 min, 2–3 hours, 4 × 30 min for repeats). The app turns them into timers.
- Write portions in digits with a weight, like "Divide into 2 pieces of about 430 g".
- Number the steps straight through, each with a short bold name. Say what to look or feel for, not just how long.
- Use ### headings in the method only when it spans days or has separate parts.
- Put anything else worth keeping (why it works, schedule, storage, troubleshooting) in its own ## section after the method. Keep the detail we worked out.
- If I gave you a recipe with dated notes or a Log section, keep those word for word.
- Inside the code block, include only the recipe: no emoji, links or citations.`;
