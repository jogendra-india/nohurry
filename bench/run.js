// Measures NoHurry on the made-up pages in demo/pages.js, where the truth is known.
//
//   node bench/run.js [runs]     default 1 run of every page, about a minute on 4 cores
//
// Everything here is made up. The numbers say how the method behaves on these pages,
// not how often real shops do this.
import { availableParallelism } from 'node:os';
import { PAGES } from '../demo/pages.js';
import { startShop } from '../demo/server.js';
import { launch } from '../src/browser.js';
import { check } from '../src/check.js';

const runs = Number(process.argv[2]) || 1;
const shop = await startShop();
const browser = await launch();
const jobs = Array.from({ length: runs }, () => Object.keys(PAGES)).flat();
const results = Object.fromEntries(Object.keys(PAGES).map(n => [n, []]));
const started = Date.now();
try {
  const worker = async () => {
    for (let name; (name = jobs.shift());) {
      const { findings, error } = await check(browser, `${shop.url}/${name}`);
      results[name].push(error ? 'error' : findings.find(f => f.caught)?.code ?? findings[0]?.code ?? 'nothing found');
    }
  };
  await Promise.all(Array.from({ length: Math.max(4, availableParallelism() * 6) }, worker));
} finally {
  await browser.close();
  shop.close();
}

const CAUGHT = new Set(['restarts', 'random-timer', 'random-count']);
const totals = {};
console.log('| Page | Truth | Answers |\n|---|---|---|');
for (const [name, codes] of Object.entries(results)) {
  const { truth } = PAGES[name];
  const t = (totals[truth] ??= { caught: 0, all: 0 });
  t.all += codes.length;
  t.caught += codes.filter(c => CAUGHT.has(c)).length;
  const counts = Object.entries(Object.groupBy(codes, c => c)).map(([c, xs]) => `${c} x${xs.length}`).join(', ');
  console.log(`| ${name} | ${truth} | ${counts} |`);
}
console.log(`\nMade up, provable:     caught ${totals.caught.caught} of ${totals.caught.all}`);
console.log(`Honest:                accused ${totals.honest.caught} of ${totals.honest.all}`);
console.log(`Made up, not provable: caught ${totals.unprovable.caught} of ${totals.unprovable.all}`);
console.log(`${runs} runs of each page in ${Math.round((Date.now() - started) / 1000)} seconds.`);
process.exitCode = totals.honest.caught || totals.caught.caught < totals.caught.all ? 1 : 0;
