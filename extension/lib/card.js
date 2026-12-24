// Draws a finding as a picture to share (SVG, 1200 x 630).
// The card shows what was observed and how. It never says why, and never calls anybody a liar.
(() => {
  'use strict';
  const NH = (globalThis.NoHurry ??= {});
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`).replace(/[\u0000-\u0008\u000b-\u001f]/g, '');
  const cut = (s, n) => ([...s].length > n ? [...s].slice(0, n - 1).join('').trimEnd() + '\u2026' : s);
  const wrap = (text, width, max) => {
    const lines = [''];
    for (const word of text.split(' ')) {
      if ((lines.at(-1) + ' ' + word).trim().length > width) lines.push('');
      lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
    }
    if (lines.length > max) lines[max - 1] = cut(lines.slice(max - 1).join(' '), width);
    return lines.slice(0, max);
  };
  const two = n => String(n).padStart(2, '0');
  NH.formatLeft = s => {
    const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
    return (d ? `${d}d ` : '') + (d || h ? `${two(h)}:` : '') + `${two(m)}:${two(s % 60)}`;
  };
  NH.formatTime = t => new Date(t).toISOString().slice(11, 19);
  // Query strings can hold personal details, so only the site and the path are ever shown.
  NH.pageName = url => { const u = new URL(url); return u.host + (u.pathname === '/' ? '' : u.pathname); };

  NH.drawCard = (finding, url) => {
    const timer = finding.kind === 'timer';
    const tone = finding.caught ? '#c2341d' : finding.code === 'unclear' ? '#6b6455' : '#1f7a4d';
    const text = (x, y, size, fill, s, extra = '') =>
      `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${esc(s)}</text>`;
    const letters = new Map();
    const letter = seed => { if (!letters.has(seed)) letters.set(seed, String.fromCharCode(65 + letters.size)); return letters.get(seed); };
    const rows = finding.table.slice(0, 8).map(r => ({ ...r, set: letter(r.seed) }));
    const TINTS = ['#fdeccf', '#dfeaf5', '#e6f1dd', '#f3e1ee'];
    const first = rows[0];
    const boxW = 258, boxes = rows.map((r, i) => {
      const x = 60 + (i % 4) * (boxW + 16), y = 268 + Math.floor(i / 4) * 126;
      const value = timer ? NH.formatLeft(r.values[0]) : r.values.slice(0, 3).join(' \u2192 ');
      const later = Math.round((r.at - first.at) / 1000);
      const under = timer ? `arrived ${NH.formatTime(r.at)}` : `random set ${r.set}`;
      const extra = finding.code === 'restarts' && later > 5 ? `one shared deadline: ${NH.formatLeft(first.values[0] - later)}` : '';
      return `<rect x="${x}" y="${y}" width="${boxW}" height="112" rx="10" fill="${timer ? '#fff' : TINTS[(r.set.charCodeAt(0) - 65) % 4]}" stroke="#ddd5c3"/>`
        + text(x + 18, y + 44, value.length > 13 ? 24 : 32, '#1d1b16', value, 'font-weight="700"')
        + text(x + 18, y + 72, 17, '#6b6455', `Visitor ${r.visit}, ${under}`)
        + (extra ? text(x + 18, y + 96, 17, tone, extra) : '');
    }).join('');
    const date = new Date(finding.table[0].at).toISOString().slice(0, 10);
    const headline = [cut(finding.headline, 48)];
    const quoteY = 150;
    const detail = wrap(finding.detail, 108, 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="'Segoe UI', 'Helvetica Neue', Arial, 'Liberation Sans', sans-serif">`
      + `<rect width="1200" height="630" fill="#faf6ec"/><rect width="1200" height="12" fill="${tone}"/>`
      + text(60, 58, 22, '#6b6455', cut(NH.pageName(url), 62))
      + text(1140, 58, 22, '#1d1b16', 'NoHurry', 'text-anchor="end" font-weight="700"')
      + headline.map(l => text(60, 118, 46, tone, l, 'font-weight="700"')).join('')
      + text(60, quoteY + 16, 24, '#1d1b16', `The page said: \u201c${cut(finding.text, 74)}\u201d`)
      + detail.map((l, i) => text(60, quoteY + 56 + i * 26, 20, '#6b6455', l)).join('')
      + boxes
      + text(60, 560, 18, '#6b6455', `${finding.table.length} first-time visits on ${date}${finding.table.length > 8 ? ', first 8 shown' : ''}, times in UTC. The test only set the browser\u2019s random numbers.`)
      + text(60, 588, 18, '#6b6455', 'This card shows what the page did in these visits. It does not say why, or who decided it.')
      + '</svg>';
  };

  NH.describe = (finding, url) => {
    const lines = [`${finding.headline}.`, `It said: "${cut(finding.text, 160)}"`, finding.detail];
    const groups = new Map();
    for (const r of finding.table) {
      const id = `${r.round}|${r.seed}`;
      groups.set(id, [...(groups.get(id) || []), r]);
    }
    let set = 65;
    for (const rows of groups.values()) {
      const show = r => (finding.kind === 'timer' ? `${NH.formatLeft(r.values[0])} left` : cut(r.values.join(' > '), 40));
      lines.push(`  ${NH.formatTime(rows[0].at)} UTC, random set ${String.fromCharCode(set++)}: `
        + rows.map(r => `visitor ${r.visit} saw ${show(r)}`).join(', '));
    }
    return [...lines, `Page: ${NH.pageName(url)}. This shows what the page did in these visits, not why.`].join('\n');
  };
})();
