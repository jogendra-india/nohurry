// Turns what the visits saw into a finding. Pure functions, no browser needed.
//
// The rule behind every branch: say only what was observed, and when an honest page could have
// produced the same observations, answer "unclear".
(() => {
  'use strict';
  const NH = (globalThis.NoHurry ??= {});

  const TOLERANCE = 3;      // seconds two timers may differ and still count as equal
  const MIN_GAP = 15;       // seconds between two rounds before "it restarted" means anything
  const MIN_START = 60;     // a timer shorter than this may simply loop
  // An honest count that changes while the pages load can match the pattern by luck. With two
  // rounds that happened in up to 0.6% of simulated checks, so a third is needed (bench/simulate.js).
  const ROUNDS_NEEDED = 3;
  NH.MAX_ROUNDS = 5;
  const spread = xs => Math.max(...xs) - Math.min(...xs);
  const pairs = (visits, same) => {
    const out = [];
    for (let i = 0; i < visits.length; i++) {
      for (let j = i + 1; j < visits.length; j++) {
        if (visits[i].round === visits[j].round && (visits[i].seed === visits[j].seed) === same) out.push([visits[i], visits[j]]);
      }
    }
    return out;
  };

  const finding = (code, caught, headline, detail) => ({ code, caught, headline, detail });
  const unclear = detail => finding('unclear', false, 'Could not tell', detail);

  // ---- Countdown timers ---------------------------------------------------------------
  const readTimer = (visit, key) => {
    const log = visit.claims[key];
    const first = log.samples[0];
    let ticks = 0, wrong = 0;
    for (const s of log.samples.slice(1)) {
      const expected = (s.t - first.t) / 1000;
      if (Math.abs(first.v - s.v - expected) <= TOLERANCE) ticks++; else wrong++;
    }
    return {
      round: visit.round, seed: visit.seed, bust: visit.bust,
      at: first.t, left: first.v, deadline: first.t / 1000 + first.v,
      ticking: ticks >= 2 && wrong === 0,
    };
  };

  NH.judgeTimer = (visits, key) => {
    const { hold, smallest } = visits[0].claims[key];
    const reads = visits.map(v => readTimer(v, key));
    const rounds = [...new Set(reads.map(r => r.round))];
    if (hold) return unclear('This timer holds something for one visitor, such as a cart. It is supposed to start fresh for each visitor, so it was not judged.');
    if (smallest > 1) return unclear('This timer shows no seconds, so a short check cannot follow it.');
    if (!reads.every(r => r.ticking)) return unclear('This timer did not count down steadily while it was watched.');
    if (rounds.length < 2) return unclear('The timer was only seen in one round of visits.');

    const times = r => reads.filter(x => x.round === r).map(x => x.at);
    const gap = (Math.min(...times(rounds[1])) - Math.max(...times(rounds[0]))) / 1000;
    if (spread(reads.map(r => r.deadline)) <= TOLERANCE) {
      return finding('same-deadline', false, 'Every visitor got the same deadline',
        'Fresh visitors who arrived at different times were all counting down to the same moment. That is how a real deadline behaves. It does not show what happens to the price afterwards.');
    }
    if (gap < MIN_GAP) return unclear('The visits were too close together to compare deadlines.');

    const lefts = reads.map(r => r.left);
    if (spread(lefts) <= TOLERANCE) {
      if (Math.min(...lefts) < MIN_START) return unclear('This timer is so short that it may simply repeat.');
      return finding('restarts', true, 'The countdown restarted for every new visitor',
        `Visitors who arrived ${Math.round(gap)} seconds apart were given the same time left. With one shared deadline, the later ones would have had ${Math.round(gap)} seconds less.`);
    }
    const plain = reads.filter(r => !r.bust), busted = reads.filter(r => r.bust);
    if (busted.length && spread(plain.map(r => r.left)) <= TOLERANCE) {
      return unclear('The page came from a cache: a newer copy showed a different time left, so an old copy may explain the repeat.');
    }
    const views = reads.map(r => ({ round: r.round, seed: r.seed, v: r.left }));
    const same = pairs(views, true), cross = pairs(views, false);
    const byRound = rounds.map(r => cross.filter(([a]) => a.round === r));
    if (same.length >= 2 && same.every(([a, b]) => Math.abs(a.v - b.v) <= TOLERANCE)
      && byRound.filter(ps => ps.some(([a, b]) => Math.abs(a.v - b.v) > 10)).length >= 2) {
      return finding('random-timer', true, 'The deadline followed the random generator',
        'Visitors who arrived together were given different deadlines. Visits with the same random numbers got the same time left, visits with other random numbers did not.');
    }
    return unclear('Visitors saw different deadlines, but not in a pattern that shows where they come from.');
  };

  // ---- Counts: viewers, stock, carts, sold ----------------------------------------------
  const valueAt = (log, t) => log.samples.findLast(s => s.t <= t)?.v;
  // Two logs agree when one is the beginning of the other: a visit may just have been watched longer.
  const agree = (a, b) => {
    const n = Math.min(a.samples.length, b.samples.length);
    for (let i = 0; i < n; i++) if (a.samples[i].v !== b.samples[i].v) return false;
    return true;
  };
  // Were two visits showing different numbers at the same moments? A real live count can change
  // between two page loads, but at any one moment it is the same for everybody.
  const apart = (a, b) => {
    const from = Math.max(a.samples[0].t, b.samples[0].t);
    const to = Math.min(a.lastSeen, b.lastSeen);
    let differs = 0, total = 0;
    for (let t = from; t <= to; t += 250) { total++; if (valueAt(a, t) !== valueAt(b, t)) differs++; }
    return total >= 4 && differs / total >= 0.5;
  };

  NH.judgeCount = (visits, key) => {
    const views = visits.map(v => ({ round: v.round, seed: v.seed, log: v.claims[key] }));
    const rounds = [...new Set(views.map(v => v.round))];
    const values = new Set(views.flatMap(v => v.log.samples.map(s => s.v)));
    if (rounds.length < 2) return unclear('The number was only seen in one round of visits.');
    if (values.size === 1) {
      return finding('steady', false, 'Every visitor saw the same number',
        'The number did not change between visits. That fits a real number, but it does not prove one.');
    }
    const same = pairs(views, true), cross = pairs(views, false);
    if (!same.every(([a, b]) => agree(a.log, b.log))) {
      return unclear('The number also changed when the random numbers stayed the same, so it comes from somewhere this check cannot see, such as the shop\u2019s server.');
    }
    const roundsApart = rounds.filter(r => cross.some(([a, b]) => a.round === r && apart(a.log, b.log)));
    if (roundsApart.length >= ROUNDS_NEEDED) {
      return finding('random-count', true, 'The number followed the random generator',
        'Visits with the same set of random numbers showed the same count. Visits at the same moment with another set showed another count.');
    }
    return { ...unclear('The number changed too little to show where it comes from.'), more: roundsApart.length > 0 && rounds.length < NH.MAX_ROUNDS };
  };

  // visits: [{ round, seed, bust, startedAt, error, claims }]
  NH.judge = visits => {
    const good = visits.filter(v => !v.error);
    const keys = [...new Set(good.flatMap(v => Object.keys(v.claims)))];
    return keys.map(key => {
      const seen = good.filter(v => v.claims[key]);
      const { kind, text, shown } = seen[0].claims[key];
      const verdict = seen.length < visits.length
        ? unclear(`Seen in only ${seen.length} of ${visits.length} visits, so there was nothing to compare.`)
        : kind === 'timer' ? NH.judgeTimer(seen, key) : NH.judgeCount(seen, key);
      const table = seen.map(v => {
        const { samples } = v.claims[key];
        return { visit: visits.indexOf(v) + 1, round: v.round, seed: v.seed, at: samples[0].t, values: samples.map(s => s.v) };
      });
      return { key, kind, text, shown, ...verdict, table };
    }).sort((a, b) => b.caught - a.caught || (b.kind === 'timer') - (a.kind === 'timer'));
  };
})();
