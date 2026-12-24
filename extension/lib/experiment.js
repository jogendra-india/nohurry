// The experiment itself, shared by the extension and the command line tool.
//
//   round 1   four fresh visitors arrive together   random numbers A B B A
//   (wait until `gap` seconds have passed)
//   round 2   four more fresh visitors              random numbers C D D C
//             the last two ask for an uncached copy of the page
//   round 3+  only when a number followed the random numbers so far: the same again,
//             until three rounds agree, five rounds at most
//
// `visit(spec)` opens the page once and resolves to { claims } or { error }.
(() => {
  'use strict';
  const NH = (globalThis.NoHurry ??= {});
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  NH.DEFAULTS = { watch: 8, gap: 20 };

  NH.runExperiment = async (visit, options = {}) => {
    const { watch, gap } = { ...NH.DEFAULTS, ...options };
    const log = options.onProgress || (() => {});
    const visits = [];
    let seed = Math.floor(Math.random() * 1e6) + 1;

    const round = async n => {
      const [a, b] = [seed++, seed++];
      const specs = [a, b, b, a].map((s, i) => ({ round: n, seed: s, bust: n > 1 && i >= 2, watch, fresh: true }));
      log({ type: 'round', round: n });
      const started = Date.now();
      const results = await Promise.all(specs.map(spec =>
        visit(spec).catch(e => ({ error: String(e?.message || e) }))));
      results.forEach((r, i) => visits.push({ ...specs[i], startedAt: started, claims: {}, ...r }));
      return started;
    };

    const started = Date.now();
    await round(1);
    const failed = visits.filter(v => v.error);
    if (failed.length === visits.length) return { visits, findings: [], error: failed[0].error };
    if (!visits.some(v => Object.keys(v.claims).length)) return { visits, findings: [] };

    for (let n = 2; n <= NH.MAX_ROUNDS; n++) {
      const wait = n === 2 ? started + gap * 1000 - Date.now() : 0;
      if (wait > 0) { log({ type: 'wait', seconds: Math.ceil(wait / 1000) }); await sleep(wait); }
      await round(n);
      if (!NH.judge(visits).some(f => f.more)) break;
    }
    return { visits, findings: NH.judge(visits) };
  };
})();
