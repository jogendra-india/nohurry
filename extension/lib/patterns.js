// What counts as an urgency claim. English only for now: other languages are welcome here,
// and test/patterns.test.js shows how to add a sentence for each new rule.
(() => {
  'use strict';
  const NH = (globalThis.NoHurry ??= {});
  const N = '(\\d[\\d,.]*)\\+?';
  const PEOPLE = '(?:(?:other|more)\\s+)?(?:people|persons|shoppers|customers|visitors|users|others|guests|travell?ers|buyers)';
  const NOW = '(?:(?:are|is|have|just|currently|also|now|right now|actively)\\s+)*';

  NH.COUNTS = [
    { kind: 'viewers', re: new RegExp(`${N}\\s+${PEOPLE}\\s+${NOW}(?:viewing|looking|watching|browsing|checking)`, 'i') },
    { kind: 'viewers', re: new RegExp(`${N}\\s+(?:viewing|watching|looking)(?:\\s+(?:this|now|right now|at this))`, 'i') },
    { kind: 'viewers', re: new RegExp(`(?:viewed|watched|seen) by\\s+${N}\\s+${PEOPLE}`, 'i') },
    { kind: 'carts', re: new RegExp(`in\\s+${N}\\s+(?:other\\s+)?(?:carts|baskets|bags)`, 'i') },
    { kind: 'carts', re: new RegExp(`${N}\\s+${PEOPLE}\\s+${NOW}(?:(?:have|has|added)\\s+)*(?:this|it)\\s+(?:in|to)\\s+their\\s+(?:cart|basket|bag)`, 'i') },
    { kind: 'stock', re: new RegExp(`only\\s+${N}\\s+(?:\\w+\\s+){0,3}?(?:left|remaining|available|in stock)`, 'i') },
    { kind: 'stock', re: new RegExp(`${N}\\s+(?:items?\\s+|rooms?\\s+|seats?\\s+|units?\\s+|pieces?\\s+)?(?:left in stock|left at this price|remaining in stock)`, 'i') },
    { kind: 'sold', re: new RegExp(`${N}\\s+(?:${PEOPLE}\\s+)?(?:have\\s+)?(?:sold|bought|purchased|booked|ordered)(?:\\s+\\w+){0,3}?\\s+(?:in|within|over)\\s+the\\s+(?:last|past)`, 'i') },
  ];

  // A timer is only looked at when the words around it sell something.
  NH.URGENT = /\b(offer|sale|deal|discount|promo|price|save|savings|coupon|code|flash|ends?|ending|expires?|expiring|hurry|last chance|limited|order (?:with)?in|shipping|delivery|dispatch|dispatched|off)\b/i;
  // A countdown that holds something for one visitor is supposed to start fresh for each visitor.
  NH.HOLD = /\b(your (?:cart|basket|bag|order|seats?|tickets?|room|session|items?|spot|booking)|reserved|on hold|held for|holding|session (?:expires|ends)|complete your|time (?:left )?to (?:pay|check ?out))\b/i;

  const UNITS = [
    [86400, 'd|day|days'],
    [3600, 'h|hr|hrs|hour|hours'],
    [60, 'm|min|mins|minute|minutes'],
    [1, 's|sec|secs|second|seconds'],
  ].map(([size, names]) => [size, new RegExp(`(\\d+)\\s*:?\\s*(?:${names})(?![a-z])`, 'i')]);

  // Reads a time left as seconds. Returns null when the text is not clearly a time left.
  NH.parseDuration = raw => {
    let text = String(raw).replace(/\s+/g, ' ').trim();
    if (/\d\s*:\s*\d\d\s*(?:am|pm)\b/i.test(text)) return null; // a time of day
    const numbers = text.match(/\d+/g) || [];
    // One box per digit: "0 2 : 1 4 : 0 9"
    if (numbers.length >= 4 && numbers.length % 2 === 0 && numbers.every(n => n.length === 1)) {
      text = text.replace(/(\d) ?(\d)/g, '$1$2');
    }
    let total = 0, found = 0, smallest = 0;
    for (const [size, re] of UNITS) {
      const m = re.exec(text);
      if (m) { total += Number(m[1]) * size; found++; smallest = size; }
    }
    if (found >= 2) return { seconds: total, smallest };

    const clock = /(?:(\d+)\s*d(?:ays?)?\s*,?\s*)?(?<![\d:])(\d{1,3})\s*:\s*([0-5]?\d)(?:\s*:\s*([0-5]?\d))?(?:\s*:\s*([0-5]?\d))?(?!\s*:?\s*\d)/i.exec(text);
    const parts = clock
      ? [clock[1], ...clock.slice(2)].filter(p => p !== undefined).map(Number)
      : /^\d\d(?: \d\d){2,3}$/.test(text) ? text.split(' ').map(Number) : null;
    if (!parts || parts.length > 4) return null;
    const sizes = clock?.[1] !== undefined ? [86400, 3600, 60, 1].slice(0, parts.length) : [86400, 3600, 60, 1].slice(-parts.length);
    if (sizes.at(-1) !== 1) return null;
    return { seconds: parts.reduce((sum, p, i) => sum + p * sizes[i], 0), smallest: 1 };
  };

  // Finds the first count claim in a sentence.
  NH.findCount = text => {
    for (const { kind, re } of NH.COUNTS) {
      const m = re.exec(text);
      if (m) return { kind, match: m[0], value: Number(m[1].replace(/[,.]/g, '')) };
    }
    return null;
  };
})();
