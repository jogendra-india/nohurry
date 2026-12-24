import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startShop } from '../demo/server.js';

const BIN = fileURLToPath(new URL('../bin/nohurry.js', import.meta.url));
const run = (...args) => new Promise(resolve => {
  execFile(process.execPath, [BIN, ...args], { maxBuffer: 1e8 }, (e, stdout, stderr) => resolve({ code: e ? e.code : 0, stdout, stderr }));
});
let shop, dir;
before(async () => { shop = await startShop(); dir = mkdtempSync(join(tmpdir(), 'nohurry-cards-')); });
after(() => { shop.close(); rmSync(dir, { recursive: true, force: true }); });

describe('the command', { concurrency: true }, () => {
  test('demo: three of the four lines do not hold up, and each gets a card', async () => {
    const { code, stdout } = await run('demo', '--cards', dir);
    assert.equal(code, 1, stdout);
    assert.equal(stdout.match(/\[did not hold up\]/g).length, 3);
    assert.equal(stdout.match(/\[holds up\]/g).length, 1);
    const cards = readdirSync(dir);
    assert.equal(cards.length, 4);
    for (const c of cards) assert.equal(readFileSync(join(dir, c)).subarray(1, 4).toString(), 'PNG');
  });
  test('an honest page exits with 0', async () => {
    const { code, stdout } = await run(`${shop.url}/fixed-deadline`, '--json');
    assert.equal(code, 0);
    const { findings, visits } = JSON.parse(stdout);
    assert.equal(findings[0].code, 'same-deadline');
    assert.equal(visits.length, 8);
  });
  test('a page without claims stops after one round', async () => {
    const { code, stdout } = await run(`${shop.url}/video-player`, '--watch', '4');
    assert.equal(code, 0);
    assert.match(stdout, /No timers/);
  });
  test('problems exit with 2 and a plain message', async () => {
    for (const [args, message] of [
      [[`${shop.url}/missing`, '--watch', '4'], /error 404/],
      [['http://localhost:9/'], /did not load/],
      [['ftp://shop.example/'], /only http/],
      [['demo', '--gap', '3'], /--gap must be/],
      [['demo', '--wrong'], /Unknown option/],
    ]) {
      const { code, stderr } = await run(...args);
      assert.equal(code, 2, args.join(' '));
      assert.match(stderr, message);
    }
  });
});
