// The service worker serves one complete version at a time, named after the contents of its files.
// Run `npm run stamp` after changing anything, or phones that installed the app will not see the change.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const at = f => new URL('../' + f, import.meta.url), sw = readFileSync(at('sw.js'), 'utf8');
export const listed = [...sw.match(/FILES = \[(.*?)\]/s)[1].matchAll(/'(.+?)'/g)].map(m => m[1]).filter(f => f !== './');
const h = createHash('sha256'); for (const f of listed) h.update(f).update(readFileSync(at(f)));
export const want = 'bench-' + h.digest('hex').slice(0, 10), have = sw.match(/V = '(.+?)'/)[1];
if (process.argv[2] === 'write' && want !== have) { writeFileSync(at('sw.js'), sw.replace(have, want)); console.log(`${have} -> ${want}`); }
