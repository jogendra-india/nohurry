// Finds urgency claims in a page and writes down what they show. It only reads.
(() => {
  'use strict';
  const NH = (globalThis.NoHurry ??= {});
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'OPTION', 'CODE', 'PRE']);

  function* textNodes(root) {
    for (let node = root.firstChild; node; node = node.nextSibling) {
      if (node.nodeType === 3) { if (node.data.trim()) yield node; }
      else if (node.nodeType === 1 && !SKIP.has(node.tagName)) {
        if (node.shadowRoot) yield* textNodes(node.shadowRoot);
        yield* textNodes(node);
      }
    }
  }
  const parentOf = node => node.parentElement || node.getRootNode().host || null;
  const textOf = (el, limit) => {
    let out = '';
    if (el.shadowRoot) for (const n of textNodes(el.shadowRoot)) { out += ' ' + n.data; if (out.length > limit * 2) return null; }
    for (const n of textNodes(el)) { out += ' ' + n.data; if (out.length > limit * 2) return null; }
    out = out.replace(/\s+/g, ' ').trim();
    return out.length > limit ? null : out;
  };
  const shown = el => el.getClientRects().length > 0;
  const mask = text => text.replace(/\d[\d,.]*/g, '#').replace(/\s+/g, ' ').trim();
  const inPlayer = el => !!el.closest?.('video,audio,[class*="player" i],[class*="video" i]');

  // The words around a claim say what it is about. A shop may show the same sentence for many
  // products and shuffle them, so "only 3 left" must be matched by product, not by position.
  const contextOf = el => {
    for (let p = el, i = 0; p && i < 8; p = parentOf(p), i++) {
      const text = textOf(p, 1200);
      if (text === null) break;
      let rest = text;
      for (const { re } of NH.COUNTS) rest = rest.replace(re, ' ');
      rest = mask(rest);
      if (rest.replace(/[^\p{L}]/gu, '').length >= 12) {
        const link = p.closest('a[href]') || p.querySelector('a[href]');
        return rest.slice(0, 160) + (link ? '|' + link.pathname : '');
      }
    }
    return '';
  };

  NH.read = (doc = document) => {
    const claims = [];
    const usedTimer = new Set(), usedCount = new Set();
    if (!doc.body) return claims;
    for (const node of textNodes(doc.body)) {
      if (!/\d/.test(node.data)) continue;
      // Timer: climb while that finds more units, so split-up digit boxes are read as one.
      let best = null;
      for (let el = parentOf(node), i = 0; el && i < 7; el = parentOf(el), i++) {
        const text = textOf(el, 120);
        if (text === null) break;
        const d = NH.parseDuration(text);
        if (d && (!best || d.seconds > best.seconds)) best = { el, text, ...d };
      }
      if (best && !usedTimer.has(best.el) && shown(best.el) && !inPlayer(best.el)) {
        usedTimer.add(best.el);
        let label = null;
        for (let el = best.el, i = 0; el && i < 6; el = parentOf(el), i++) {
          const text = textOf(el, 240);
          if (text === null) break;
          if (NH.URGENT.test(text) || NH.HOLD.test(text)) { label = text; break; }
        }
        const again = claims.some(c => c.kind === 'timer' && c.value === best.seconds && (c.el.contains(best.el) || best.el.contains(c.el)));
        if (label && !again) {
          claims.push({
            el: best.el,
            kind: 'timer', key: 'timer|' + mask(label), text: label, value: best.seconds,
            shown: best.text, smallest: best.smallest, hold: NH.HOLD.test(label),
          });
        }
      }
      // Count: the smallest element that holds the whole sentence.
      for (let el = parentOf(node), i = 0; el && i < 5; el = parentOf(el), i++) {
        const text = textOf(el, 200);
        if (text === null) break;
        const c = NH.findCount(text);
        if (!c) continue;
        if (!usedCount.has(el) && shown(el)) {
          usedCount.add(el);
          claims.push({ kind: c.kind, key: `${c.kind}|${mask(c.match)}|${contextOf(el)}`, text, value: c.value, shown: c.match });
        }
        break;
      }
    }
    const seen = new Map();
    for (const c of claims) { // two identical claims on one page: number them
      const n = (seen.get(c.key) || 0) + 1;
      seen.set(c.key, n);
      if (n > 1) c.key += `|${n}`;
      delete c.el;
    }
    return claims;
  };

  // Keeps every change of every claim, with the time it was seen.
  NH.createLog = () => {
    const claims = {};
    return {
      claims,
      sample(now = Date.now()) {
        for (const c of NH.read()) {
          const log = (claims[c.key] ??= { kind: c.kind, text: c.text, shown: c.shown, hold: !!c.hold, smallest: c.smallest, samples: [] });
          const last = log.samples.at(-1);
          if (!last || last.v !== c.value) log.samples.push({ t: now, v: c.value });
          log.lastSeen = now;
        }
        return claims;
      },
    };
  };
})();
