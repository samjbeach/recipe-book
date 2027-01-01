import { fromMarkdown, uid } from './parse.js';

const S = [['Bread/Sourdough', `---
yield: 2 loaves
---
# Country sourdough

Mostly white, open but sliceable. Start the levain by 9 to shape in the evening and bake the next morning.

## Ingredients
### Levain
- 25 g mature starter
- 50 g bread flour
- 50 g whole wheat flour
- 100 g water, 26 °C
### Final dough
- 800 g bread flour
- 100 g whole wheat flour
- 675 g water, 30 °C
- 200 g levain
- 20 g fine sea salt

## Method
### Day 1
1. **Build the levain.** Stir the starter, both flours and the water until no dry flour is left. Cover and keep at 24–26 °C for 4–5 hours, until domed and a little past doubled.
2. **Autolyse.** Mix both flours with 650 g of the water until there are no dry patches. It will look rough. Cover and rest 45 min.
3. **Add levain and salt.** Dimple the levain into the dough and rest 20 min. Sprinkle over the salt with the last 25 g of water, then squeeze it through until the dough comes back together.
4. **Fold.** 4 × 30 min. Each round, lift and fold all four sides over the middle with wet hands. Skip the last round if the dough already holds its shape.
5. **Finish bulk.** Leave it alone for 2–3 hours. Look for a 50–60% rise, a domed edge and bubbles against the glass. Go by the dough, not the clock.
   > **2026-12-20** Kitchen was 20 °C. Took nearly 4 hours to get to 50%.
6. **Preshape.** Tip out and divide into 2 pieces of about 895 g. Round loosely and rest 25 min, uncovered.
7. **Shape.** Flip, fold the sides in, roll up tight and seal. Into floured bannetons, seam up.
8. **Cold proof.** 12–16 hours in the fridge, covered.
### Day 2
9. **Preheat.** Dutch oven in, 250 °C, 45 min.
10. **Bake.** Score and load. Covered for 20 min, then uncover, drop to 230 °C and give it another 20–25 min. You want deep brown and 97 °C inside.
11. **Cool.** At least 1 hour on a rack before cutting.

## If it goes wrong
- **Spreads flat when turned out:** bulk went too long, or the shaping was loose. Cut bulk short next time before changing the flour.
- **Dense with a few big holes:** underproofed. Wait for the rise, whatever the clock says.
- **Pale base:** preheat the pot for longer, and bake one shelf lower.

## Log
- **2026-12-20** Best crumb so far, and both opened along the score. Base a bit pale.
- **2026-12-13** Changed: Water (final dough): 650 g → 675 g
  Felt stiff at 75%.
- **2026-12-12** First go. Tight crumb. Pulled bulk at 4 hours because the recipe said so, should have waited for the rise.
`], ['Bread', `---
yield: 1 tray
---
# Overnight focaccia

Wet, no kneading. Mixed after dinner, baked for lunch. Fits a 23 × 33 cm tin.

## Ingredients
### Dough
- 500 g bread flour
- 400 g water, cool
- 10 g fine salt
- 2 g instant yeast
- 15 g olive oil
### To finish
- 45 g olive oil
- 1 tsp flaky salt
- 2 sprigs rosemary

## Method
1. **Mix.** Stir the flour, yeast and fine salt, then add the water and olive oil. Mix until shaggy with no dry bits.
2. **Folds.** 3 × 20 min. Wet hands, four folds each round.
3. **Chill.** Cover and refrigerate 12–18 hours.
4. **Pan.** Pour 30 g of olive oil into the tin, tip in the dough and turn it over once. Prove for 2–3 hours, until puffy and jiggly.
5. **Dimple.** Spread the last 15 g of oil over the top, press fingers right to the bottom, then scatter with flaky salt and rosemary.
6. **Bake.** 230 °C for 22–25 min, until the base is brown. Lift out of the tin after 5 min so it stays crisp.

## Log
- **2026-11-28** Two hours in the tin wasn't enough with a cold kitchen. Gave it three.
`], ['Bread', `---
yield: 1 loaf
---
# Milk bread

Tangzhong loaf that stays soft for four days. Fits a 9 × 5 in tin.

## Ingredients
### Tangzhong
- 20 g bread flour
- 100 g whole milk
### Dough
- 330 g bread flour
- 120 g whole milk, lukewarm
- 50 g egg, about 1 large
- 40 g sugar
- 6 g instant yeast
- 6 g fine salt
- 45 g butter, soft
- Tangzhong, all of it

## Method
1. **Cook the tangzhong.** Whisk the flour into the milk over medium heat until a whisk leaves tracks, about 3 min. Cool to lukewarm.
2. **Mix.** Everything except the butter, 4 min on low.
3. **Knead.** Add the butter in three goes, then 8–10 min on medium until it pulls a thin window.
4. **First rise.** 60–90 min, until doubled.
5. **Shape.** Divide into 3 pieces, about 235 g each. Rest 15 min, roll each out long, fold in thirds, roll up and line up in the tin.
6. **Second rise.** 45–60 min, until the dough reaches the rim.
7. **Bake.** 175 °C for 30–35 min, to 93 °C inside. Tent with foil if it browns early.
`], ['Pizza', `---
yield: 4 balls
---
# 48-hour pizza dough

63% hydration, for a home oven with a steel.

## Ingredients
- 600 g bread flour
- 378 g water, cold
- 17 g fine salt
- 1.2 g instant yeast

## Method
1. **Mix.** Dissolve the salt in the water. Add the flour and yeast and bring together. Rest 20 min, then knead for 5 min until smooth.
2. **Bulk.** 2 hours at room temperature, covered.
3. **Ball.** Divide into 4 balls of 248 g. Into an oiled tub, lid on.
4. **Cold ferment.** 48 hours in the fridge.
5. **Temper.** Out of the fridge 2–3 hours before stretching.
6. **Bake.** Steel on the top shelf at full heat for 45 min, then each pizza takes 6–8 min.
`], ['Flatbreads', `---
yield: 12 tortillas
---
# Flour tortillas

## Ingredients
- 300 g plain flour
- 160 g hot water
- 60 g lard or butter
- 6 g fine salt
- 3 g baking powder

## Method
1. **Rub in.** Mix the flour, fine salt and baking powder. Rub in the lard until it disappears.
2. **Knead.** Add the hot water and knead 3 min until smooth.
3. **Rest.** Divide into 12 pieces, about 44 g each. Cover and rest 30 min. Don't skip it, they fight back otherwise.
4. **Cook.** Roll thin. Dry pan, high heat, 45 seconds a side. Stack in a towel.
`], ['Dinners', `---
yield: 4 servings
---
# Weeknight dal

## Ingredients
- 1½ cups red lentils, rinsed
- 1 tsp turmeric
- 3 tbsp ghee
- 2 tsp cumin seeds
- 1 onion, sliced
- 4 cloves garlic, sliced
- 1½ tsp salt

## Method
1. **Simmer.** Lentils, turmeric and 5 cups of water. Simmer 20 min, stirring now and then, until they collapse.
2. **Temper.** Heat the ghee, crackle the cumin seeds, then fry the onion for 10 min until brown. Garlic in for the last 1 min.
3. **Finish.** Tip it all into the dal with the salt.
`]];

export function samples() {
  const list = S.map(([folder, md]) => ({ id: uid(), folder, sample: true, ...fromMarkdown(md) }));
  const s = list[0], e = s.log.find(x => x.changes);
  e.before = structuredClone({ title: s.title, yield: s.yield, intro: s.intro, sections: s.sections });
  const dough = e.before.sections.find(x => x.title === 'Final dough');
  dough.lines = dough.lines.map(l => l.replace('675 g water', '650 g water'));
  const auto = e.before.sections.find(x => x.type === 'steps').steps[1];
  auto.text = auto.text.replace('650 g of the water', '625 g of the water');
  return list;
}
