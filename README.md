# Bench

A recipe notebook for bread and dough. Static files, no build step, no dependencies.

- `npm start` serves it on http://localhost:8080. `npm test` runs the parser tests.
- `js/parse.js` reads and writes Markdown, does the dough maths, finds times and amounts in prose, and diffs versions. No DOM.
- `js/prompt.js` is the text to give Claude so a recipe comes out ready to import.
- `js/app.js` is the interface. `js/store.js` is the only file that touches storage.
- `sw.js` makes it work offline and receives text from Android's share sheet. It serves one fixed version, so run `npm run stamp` after any change or installed copies will not update. The tests check this.

To install on Android, open the hosted address in Chrome and choose "Add to Home screen". Recipes stay in that browser on that phone. None of them are in this repository except the samples in `js/samples.js`.

The typeface is Atkinson Hyperlegible Next, under the SIL Open Font License (`fonts/OFL.txt`).
