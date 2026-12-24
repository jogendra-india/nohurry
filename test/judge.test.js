// The judge on hand-written observations, above all the ones where it must stay quiet.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../extension/lib/judge.js';
import '../extension/lib/card.js';

const NH = globalThis.NoHurry;
const T0 = Date.UTC(2030, 0, 1);

// Builds the visits of a check. `show({ round, seed, t })` says what the page shows at time t (seconds).
const visits = (show, { kind = 'viewers', rounds = 2, gap = 20, hold = false, smallest = 1, late = () => 0 } = {}) => {
  const out = [];
  for (let round = 1; round <= rounds; round++) {
    [1, 2, 2, 1].forEach((s, i) => {
      const spec = { round, seed: round * 10 + s, bust: round > 1 && i >= 2 };
      const start = (round - 1) * gap + late(i);
      const samples = [];
      for (let t = start; t <= start + 8; t += 0.5) {
        const v = show({ ...spec, t, start, visit: i });
        if (samples.at(-1)?.v !== v) samples.push({ t: T0 + t * 1000, v });
      }
      out.push({ ...spec, claims: { k: { kind, text: 'claim', shown: 'claim', hold, smallest, samples, lastSeen: T0 + (start + 8) * 1000 } } });
    });
  }
  return out;
};
const judge = (show, options) => NH.judge(visits(show, options))[0];
const timer = { kind: 'timer' };

test('timers', () => {
  assert.equal(judge(({ t, start }) => Math.round(900 - (t - start)), timer).code, 'restarts');
  assert.equal(judge(({ t }) => Math.round(5000 - t), timer).code, 'same-deadline');
  assert.equal(judge(({ t, start, seed }) => Math.round(900 + seed * 40 - (t - start)), timer).code, 'random-timer');
});

test('timers that must not be accused', () => {
  const evergreen = ({ t, start }) => Math.round(900 - (t - start));
  assert.equal(judge(evergreen, { ...timer, hold: true }).code, 'unclear');
  assert.equal(judge(evergreen, { ...timer, gap: 9 }).code, 'unclear');
  assert.equal(judge(({ t, start }) => Math.round(45 - (t - start)), timer).code, 'unclear', 'a short loop');
  assert.equal(judge(() => 900, timer).code, 'unclear', 'a timer that stands still');
  assert.equal(judge(({ t }) => Math.round(t < 20 ? 15 - t + 100 : 86400 + 115 - t), timer).code, 'unclear', 'a daily deadline that rolled over in between');
  // The cache gave round 1 and half of round 2 an old copy. The uncached copies show the truth.
  assert.equal(judge(({ t, start, bust }) => Math.round(bust ? 5000 - t : 5000 - (t - start)), timer).code, 'unclear');
});

test('counts', () => {
  assert.equal(judge(({ seed }) => seed * 3, { rounds: 3 }).code, 'random-count');
  assert.equal(judge(({ seed, t, start }) => seed * 3 + Math.floor((t - start) / 2) % 3, { rounds: 3 }).code, 'random-count');
  assert.equal(judge(() => 23).code, 'steady');
});

test('counts that must not be accused', () => {
  assert.equal(judge(({ t }) => 20 + Math.floor(t / 3) % 5).code, 'unclear', 'a live count that moves');
  assert.equal(judge(({ t }) => (t < 20 ? 23 : 25)).code, 'unclear', 'a live count that moved between the rounds');
  assert.equal(judge(({ round, visit }) => round * 4 + visit).code, 'unclear', 'every visit raises the count');
  // The count changes while the visits are loading, and the load order happens to match the seeds.
  assert.equal(judge(({ t }) => 20 + (t > 0.7) + (t > 20.7), { late: i => (i === 1 || i === 2 ? 1 : 0) }).caught, false);
});

test('a suspicion asks for more rounds before it becomes a finding', () => {
  const v = judge(({ seed }) => seed * 3);
  assert.equal(v.code, 'unclear');
  assert.equal(v.more, true);
  const tie = ({ round, seed }) => (round === 1 ? 5 : seed); // equal once, by luck
  assert.equal(judge(tie, { rounds: 3 }).more, true);
  assert.equal(judge(tie, { rounds: 4 }).code, 'random-count');
  assert.equal(judge(() => 23).more, undefined);
});

test('a claim that is missing from one visit is never judged', () => {
  const all = visits(({ seed }) => seed * 3, { rounds: 3 });
  all[3].claims = {};
  assert.equal(NH.judge(all)[0].code, 'unclear');
  const failed = visits(({ seed }) => seed * 3, { rounds: 3 });
  failed[3] = { ...failed[3], claims: {}, error: 'timeout' };
  assert.equal(NH.judge(failed)[0].code, 'unclear');
});

test('the card escapes page text and leaves the query string out', () => {
  const [f] = NH.judge(visits(({ seed }) => seed * 3, { rounds: 3 }));
  const svg = NH.drawCard({ ...f, text: '<img src=x onerror=alert(1)> & "co"' }, 'https://shop.example/mug?token=secret#x');
  assert.ok(!svg.includes('<img'));
  assert.ok(!svg.includes('secret'));
  assert.ok(svg.includes('shop.example/mug'));
  assert.ok(!NH.describe(f, 'https://shop.example/mug?token=secret').includes('secret'));
});
