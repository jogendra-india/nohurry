// Made-up shop pages with a known truth. No real shop is copied or named here.
//
//   caught     the page makes the urgency up in a way NoHurry should catch
//   honest     the urgency is real, so any accusation is a mistake
//   unprovable the urgency is made up, but in a way NoHurry cannot see: "could not tell" is right
const page = (body, script = '') => `<!doctype html><meta charset="utf-8"><title>Made-up shop</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;color:#1d1b16}
.box{border:1px solid #ddd5c3;border-radius:10px;padding:16px;margin:16px 0}</style>
<h1>Blue enamel mug</h1><p>A made-up product in a made-up shop.</p>${body}<script>${script}</script>`;

const TICK = `
const two = n => String(n).padStart(2, '0');
const fmt = s => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(two).join(':');
const run = (end, draw) => { const f = () => draw(Math.max(0, Math.round((end - Date.now()) / 1000))); f(); setInterval(f, 250); };
const put = s => { document.getElementById('t').textContent = fmt(s); };`;
const timerBox = '<p class="box">Sale ends in <b id="t"></b></p>';
const between = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// Server-side state for the pages that need a server. One walk per page name.
const boot = Date.now();
const live = { viewers: 23, at: Date.now() };
const liveViewers = () => { // drifts by one every second or so, like a small real audience
  while (live.at < Date.now()) { live.at += between(500, 1800); live.viewers = Math.max(3, live.viewers + between(-1, 1)); }
  return live.viewers;
};
let arrivals = 40;
const cache = { at: 0, html: '' };

export const PAGES = {
  // ---- made up, and provable ----------------------------------------------------------
  'timer-in-storage': { truth: 'caught', html: () => page(timerBox, `${TICK}
    let end = Number(localStorage.getItem('end')); if (!end) { end = Date.now() + 15 * 60e3; localStorage.setItem('end', end); } run(end, put);`) },
  'timer-in-cookie': { truth: 'caught', html: () => page(timerBox, `${TICK}
    let m = /end=(\\d+)/.exec(document.cookie); let end = m ? Number(m[1]) : Date.now() + 2 * 3600e3;
    document.cookie = 'end=' + end + '; max-age=86400; path=/'; run(end, put);`) },
  'timer-from-server': { truth: 'caught', html: (req, res) => {
    const m = /shopend=(\d+)/.exec(req.headers.cookie || '');
    const end = m ? Number(m[1]) : Date.now() + 30 * 60e3;
    res.setHeader('set-cookie', `shopend=${end}; Path=/; HttpOnly`);
    return page(timerBox, `${TICK} run(${end}, put);`);
  } },
  'timer-every-load': { truth: 'caught', html: () => page('<p class="box">Hurry! 20% off ends in <span id="t"></span></p>', `
    let s = 600; setInterval(() => { s--; draw(); }, 1000);
    const draw = () => { t.textContent = Math.floor(s / 60) + ' minutes ' + (s % 60) + ' seconds'; }; draw();`) },
  'timer-digit-boxes': { truth: 'caught', html: () => page(`<div class="box"><h3>Flash deal</h3><div id="d"></div></div>`, `${TICK}
    run(Date.now() + 3 * 3600e3, s => { d.innerHTML = fmt(s).split('').map(c => '<span>' + c + '</span>').join(''); });`) },
  'timer-random-start': { truth: 'caught', html: () => page(timerBox, `${TICK}
    run(Date.now() + (300 + Math.floor(Math.random() * 3000)) * 1000, put);`) },
  'viewers-random': { truth: 'caught', html: () => page('<p class="box"><b id="v"></b> people are viewing this right now</p>', `
    let n = 12 + Math.floor(Math.random() * 30); v.textContent = n;
    setInterval(() => { n = Math.max(8, n + Math.floor(Math.random() * 7) - 3); v.textContent = n; }, 2000);`) },
  'stock-random': { truth: 'caught', html: () => page('<p class="box">Hurry, only <b id="n"></b> left in stock!</p>', `
    n.textContent = 2 + Math.floor(Math.random() * 7);`) },
  'viewers-widget': { truth: 'caught', html: () => page('<shop-proof></shop-proof>', `
    customElements.define('shop-proof', class extends HTMLElement { connectedCallback() {
      const root = this.attachShadow({ mode: 'open' }); root.innerHTML = '<div><span>?</span> shoppers are looking at this</div>';
      setTimeout(() => { root.querySelector('span').textContent = Math.round(20 + Math.random() * 60); }, 1200); } });`) },
  'sold-random': { truth: 'caught', html: () => page('<p class="box" id="s"></p>', `
    s.textContent = (30 + Math.floor(Math.random() * 90)) + ' sold in the last 24 hours';`) },

  // ---- honest -------------------------------------------------------------------------
  'fixed-deadline': { truth: 'honest', html: () => page(timerBox, `${TICK} run(${boot + 5 * 3600e3}, put);`) },
  'daily-cutoff': { truth: 'honest', html: () => page('<p class="box">Order within <b id="t"></b> for dispatch today</p>', `${TICK}
    const end = new Date(); end.setUTCHours(24, 0, 0, 0); run(end.getTime(), put);`) },
  'hourly-deal': { truth: 'honest', html: () => page('<p class="box">This deal changes in <b id="t"></b></p>', `${TICK}
    run(Math.ceil(Date.now() / 3600e3) * 3600e3, put);`) },
  'cart-hold': { truth: 'honest', html: () => page('<p class="box">Your cart is reserved for <b id="t"></b></p>', `${TICK} run(Date.now() + 10 * 60e3, put);`) },
  'cached-deadline': { truth: 'honest', html: (req, res, url) => { // a cache hands out a copy with an old "time left"
    const left = () => Math.round((boot + 5 * 3600e3 - Date.now()) / 1000);
    const make = () => page(timerBox, `${TICK} run(Date.now() + ${left()} * 1000, put);`);
    if (url.search) return make();
    if (Date.now() - cache.at > 120e3) { cache.at = Date.now(); cache.html = make(); }
    res.setHeader('age', Math.round((Date.now() - cache.at) / 1000));
    return cache.html;
  } },
  'viewers-live': { truth: 'honest', html: () => page('<p class="box"><b id="v"></b> people are viewing this right now</p>', `
    const get = async () => { v.textContent = await (await fetch('/api/viewers?x=' + Math.random())).text(); }; get(); setInterval(get, 1000);`) },
  'viewers-arrivals': { truth: 'honest', html: () => page(`<p class="box">${++arrivals} people are viewing this right now</p>`) },
  'stock-real': { truth: 'honest', html: () => page('<p class="box">Only 3 left in stock</p>') },
  'stock-shuffled': { truth: 'honest', html: () => page('<h2>You may also like</h2><div id="g"></div>', `
    const items = [['Red teapot', 2], ['Oak tray', 5], ['Linen towel', 7], ['Glass jug', 4], ['Copper pan', 9]];
    items.sort(() => Math.random() - 0.5);
    g.innerHTML = items.slice(0, 3).map(([n, c]) => '<div class="box"><h3>' + n + '</h3><p>Only ' + c + ' left</p></div>').join('');`) },
  'count-up-animation': { truth: 'honest', html: () => page('<p class="box"><b id="v">0</b> people have bought this in the last 24 hours</p>', `
    let n = 0; const i = setInterval(() => { n = Math.min(57, n + 1 + Math.floor(Math.random() * 4)); v.textContent = n; if (n === 57) clearInterval(i); }, 40);`) },
  'video-player': { truth: 'honest', html: () => page('<div class="player"><p>Sale video, <span id="t"></span> left</p></div>', `${TICK} run(Date.now() + 200e3, put);`) },

  // ---- made up, but not provable this way ------------------------------------------------
  'viewers-server-random': { truth: 'unprovable', html: () => page(`<p class="box">${between(10, 60)} people are viewing this right now</p>`) },
  'viewers-crypto-random': { truth: 'unprovable', html: () => page('<p class="box"><b id="v"></b> people are viewing this right now</p>', `
    v.textContent = 10 + crypto.getRandomValues(new Uint8Array(1))[0] % 50;`) },
  'viewers-from-clock': { truth: 'unprovable', html: () => page('<p class="box"><b id="v"></b> people are viewing this right now</p>', `
    const f = () => { v.textContent = 10 + Math.floor(Date.now() / 3000) % 40; }; f(); setInterval(f, 500);`) },
  'timer-without-seconds': { truth: 'unprovable', html: () => page('<p class="box">Offer ends in <b id="t"></b></p>', `
    const end = Date.now() + 2 * 3600e3; const f = () => { const m = Math.ceil((end - Date.now()) / 60e3); t.textContent = Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; }; f(); setInterval(f, 1000);`) },
};

export const api = { '/api/viewers': () => String(liveViewers()) };
