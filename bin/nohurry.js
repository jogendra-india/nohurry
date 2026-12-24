#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { launch } from '../src/browser.js';
import { check, NoHurry, toPng } from '../src/check.js';
import { startShop } from '../demo/server.js';

const HELP = `NoHurry checks whether a shop page's urgency holds up.

  nohurry <address>     check one product page
  nohurry demo          check a made-up shop on this computer

  --cards <folder>      save a proof card (PNG) for each finding
  --json                print everything as JSON
  --watch <seconds>     how long to watch each visit (default ${NoHurry.DEFAULTS.watch})
  --gap <seconds>       time between the rounds (default ${NoHurry.DEFAULTS.gap}, at least 15)
  --headed              show the browser window

A check opens the page 8 times as a first-time visitor, and 12 to 20 times when a number
looks made up. It never signs in, clicks or buys anything.
Exit code: 0 nothing caught, 1 something caught, 2 the check could not run.`;

const fail = message => { console.error(`nohurry: ${message}`); process.exit(2); };

let args;
try {
  args = parseArgs({ allowPositionals: true, options: {
    cards: { type: 'string' }, json: { type: 'boolean' }, headed: { type: 'boolean' },
    watch: { type: 'string' }, gap: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } });
} catch (e) { fail(e.message); }
const { values: opt, positionals } = args;
if (opt.help || positionals.length !== 1) { console.log(HELP); process.exit(opt.help ? 0 : 2); }

const number = (name, min, max) => {
  if (opt[name] === undefined) return NoHurry.DEFAULTS[name];
  const n = Number(opt[name]);
  if (!(n >= min && n <= max)) fail(`--${name} must be a number from ${min} to ${max}`);
  return n;
};
const watch = number('watch', 4, 60), gap = number('gap', 15, 600);

const demo = positionals[0] === 'demo';
let url;
if (!demo) {
  try { url = new URL(positionals[0].includes('://') ? positionals[0] : `https://${positionals[0]}`); } catch { fail(`not an address: ${positionals[0]}`); }
  if (!/^https?:$/.test(url.protocol)) fail('only http and https pages can be checked');
  url = url.href;
}

const say = opt.json ? () => {} : s => process.stderr.write(`${s}\n`);
let shop, browser, code = 2;
try {
  if (demo) { shop = await startShop(); url = `${shop.url}/`; say(`Made-up shop running at ${url}`); }
  browser = await launch({ headless: !opt.headed });
  const result = await check(browser, url, { watch, gap, onProgress: e =>
    say(e.type === 'round' ? `Round ${e.round}: four fresh visitors open the page` : `Waiting ${e.seconds} seconds so that a real deadline can move on`) });
  if (result.error) throw new Error(result.error);
  code = result.findings.some(f => f.caught) ? 1 : 0;

  if (opt.json) console.log(JSON.stringify({ url, ...result }, null, 2));
  else if (!result.findings.length) console.log('\nNo timers or "people viewing" style numbers found on this page.');
  else {
    const color = process.stdout.isTTY && !process.env.NO_COLOR ? (c, s) => `\x1b[${c}m${s}\x1b[0m` : (c, s) => s;
    for (const f of result.findings) {
      const mark = f.caught ? color(31, '[did not hold up]') : f.code === 'unclear' ? color(33, '[not sure]') : color(32, '[holds up]');
      console.log(`\n${mark} ${NoHurry.describe(f, url)}`);
    }
  }
  if (opt.cards) {
    mkdirSync(opt.cards, { recursive: true });
    for (const [i, f] of result.findings.entries()) {
      const file = join(opt.cards, `nohurry-${i + 1}-${f.code}.png`);
      writeFileSync(file, await toPng(browser, NoHurry.drawCard(f, url)));
      say(`Saved ${file}`);
    }
  }
} catch (e) {
  console.error(`nohurry: ${e.message}`);
  code = 2;
} finally {
  await browser?.close();
  shop?.close();
}
process.exitCode = code;
