// Runs inside the page, before any of the page's own code.
//
// It does two things for a test visit, and nothing at all on a normal visit:
//   1. Seeds Math.random, so two visits with the same seed get the same "random" numbers.
//   2. With `fresh`, hides cookies and storage, so the page treats the visit as a first one.
//
// The command line tool passes its settings in a global. The extension puts them in the
// URL fragment (#nohurry:...), which never reaches the server and is removed right here.
(() => {
  'use strict';
  let cfg = globalThis.__NOHURRY__;
  if (cfg) {
    delete globalThis.__NOHURRY__;
  } else {
    const m = /^#nohurry:(\d+):(.*)$/.exec(location.hash);
    if (!m || window.top !== window) return;
    cfg = { seed: Number(m[1]), fresh: true };
    history.replaceState(history.state, '', location.pathname + location.search + decodeURIComponent(m[2]));
  }

  // ---- 1. Seeded random numbers -------------------------------------------------------
  // Each place in the code that calls Math.random gets its own stream. Otherwise two widgets
  // that happen to run in a different order would swap numbers, and equal seeds would stop
  // giving equal pages.
  const hash = (text, h) => {
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  const stream = state => () => { // mulberry32
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const streams = new Map();
  const shared = stream(hash('shared', cfg.seed ^ 0x811c9dc5));
  const MAX_TRACED = 20000; // reading the call stack is slow, so stop after this many calls
  let calls = 0;
  const callSite = () => {
    const old = Error.stackTraceLimit;
    Error.stackTraceLimit = 5;
    const lines = (new Error().stack || '').split('\n').slice(3, 6);
    Error.stackTraceLimit = old;
    return lines.join('|').replace(/\?[^:)|]*/g, ''); // ignore query strings in script URLs
  };
  const random = function random() {
    if (++calls > MAX_TRACED) return shared();
    const site = callSite();
    let next = streams.get(site);
    if (!next) streams.set(site, next = stream(hash(site, cfg.seed ^ 0x811c9dc5)));
    return next();
  };
  Object.defineProperty(Math, 'random', { value: random, writable: true, configurable: true });

  if (!cfg.fresh) return;

  // ---- 2. A first-time visitor --------------------------------------------------------
  const emptyStorage = () => {
    const data = new Map();
    const api = {
      getItem: k => (data.has(String(k)) ? data.get(String(k)) : null),
      setItem: (k, v) => { data.set(String(k), String(v)); },
      removeItem: k => { data.delete(String(k)); },
      clear: () => data.clear(),
      key: i => [...data.keys()][i] ?? null,
    };
    return new Proxy(api, {
      get: (t, k) => (k === 'length' ? data.size : k in t ? t[k] : typeof k === 'string' ? data.get(k) : undefined),
      set: (t, k, v) => { data.set(String(k), String(v)); return true; },
      has: (t, k) => k in t || data.has(k),
      deleteProperty: (t, k) => { data.delete(k); return true; },
      ownKeys: () => [...data.keys()],
      getOwnPropertyDescriptor: (t, k) =>
        (data.has(k) ? { value: data.get(k), writable: true, enumerable: true, configurable: true } : undefined),
    });
  };
  for (const name of ['localStorage', 'sessionStorage']) {
    const store = emptyStorage();
    Object.defineProperty(window, name, { get: () => store, configurable: true });
  }

  const jar = new Map();
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
    set: line => {
      const [pair, ...attrs] = String(line).split(';');
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq < 0 ? 0 : eq).trim();
      const attr = n => attrs.map(a => a.trim()).find(a => a.toLowerCase().startsWith(n + '='))?.slice(n.length + 1);
      const maxAge = attr('max-age');
      const expires = attr('expires');
      const gone = maxAge !== undefined ? Number(maxAge) <= 0 : expires !== undefined && Date.parse(expires) <= Date.now();
      if (gone) jar.delete(name); else jar.set(name, pair.slice(eq + 1).trim());
    },
  });

  // The extension opens its visits in background tabs. Some timers wait for a visible page.
  const reallyHidden = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden').get.bind(document);
  Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
  Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = fn => (reallyHidden() ? setTimeout(() => fn(performance.now()), 50) : frame(fn));
})();
