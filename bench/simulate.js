// How often would an honest, moving count be accused by bad luck?
//
//   node bench/simulate.js [trials]
//
// This is a simulation, not real use: no browser and no shop. It plays an honest server-side
// count that wanders up and down, lets the visits load at slightly different moments, and asks
// the judge. The right number of accusations is zero.
import '../extension/lib/judge.js';

const NH = globalThis.NoHurry;
const trials = Number(process.argv[2]) || 20000;
const T0 = Date.UTC(2030, 0, 1);

function walk(every, seconds) { // changes on average once per `every` seconds
  const changes = [{ t: 0, v: 20 + Math.floor(Math.random() * 30) }];
  for (let t = 0; t < seconds;) {
    t += -Math.log(1 - Math.random()) * every;
    changes.push({ t, v: Math.max(1, changes.at(-1).v + (Math.random() < 0.5 ? 1 : -1)) });
  }
  return t => { let lo = 0, hi = changes.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (changes[m].t <= t) lo = m; else hi = m - 1; } return changes[lo].v; };
}

function trial(every, polls) {
  const count = walk(every, 80);
  const visits = [];
  for (let round = 1; round <= NH.MAX_ROUNDS; round++) {
    const begin = [0, 20, 29, 38, 47][round - 1];
    [1, 2, 2, 1].forEach((s, i) => {
      const start = begin + Math.random() * 1.5; // pages do not load in the same instant
      const samples = [];
      for (let t = start; t <= begin + 8; t += 0.25) {
        const asked = polls ? start + Math.floor(t - start) : start; // asks the server every second, or only once
        const v = count(asked);
        if (samples.at(-1)?.v !== v) samples.push({ t: T0 + t * 1000, v });
      }
      visits.push({ round, seed: round * 10 + s, bust: i > 1, claims: { k: { kind: 'viewers', text: '', shown: '', samples, lastSeen: T0 + (begin + 8) * 1000 } } });
    });
    if (round === 1) continue;
    const [f] = NH.judge(visits);
    if (!f.more) return f.caught;
  }
  return false;
}

console.log(`Simulated honest counts, ${trials} checks per row\n`);
console.log('| The count changes about every | Page asks the server | Wrongly accused |\n|---|---|---|');
let worst = 0;
for (const every of [0.3, 1, 3, 10, 30]) {
  for (const polls of [false, true]) {
    let wrong = 0;
    for (let i = 0; i < trials; i++) wrong += trial(every, polls);
    worst = Math.max(worst, wrong / trials);
    console.log(`| ${every} s | ${polls ? 'every second' : 'once'} | ${wrong} (${(100 * wrong / trials).toFixed(3)}%) |`);
  }
}
process.exitCode = worst > 0.001 ? 1 : 0;
