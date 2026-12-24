// Drives the real extension in a real Chrome against the made-up shop.
//
// Chrome's own permission prompt cannot be pressed from a test, so a temporary copy of the
// extension gets its access to localhost from the manifest. Nothing else is different.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startShop } from '../demo/server.js';
import { launch } from '../src/browser.js';

let shop, browser, dir, id;
const sleep = ms => new Promise(r => setTimeout(r, ms));

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nohurry-ext-'));
  cpSync(fileURLToPath(new URL('../extension', import.meta.url)), dir, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json')));
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, host_permissions: ['http://localhost/*'] }));
  shop = await startShop();
  browser = await launch({ args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`] });
  for (let i = 0; !id && i < 50; i++) {
    const { targetInfos } = await browser.send('Target.getTargets');
    id = targetInfos.map(t => /^chrome-extension:\/\/(\w+)\/open-report\.js/.exec(t.url)?.[1]).find(Boolean);
    if (!id) await sleep(200);
  }
  assert.ok(id, 'the extension did not load. Branded Chrome no longer accepts --load-extension: use Chrome for Testing or Chromium');
});
after(async () => { await browser?.close(); shop?.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

const open = async url => {
  const { targetId } = await browser.send('Target.createTarget', { url });
  const page = await browser.attach(targetId);
  for (let i = 0; i < 100; i++) { // a new tab starts out as about:blank
    if (await page.evaluate(`location.href !== 'about:blank' && document.readyState === 'complete'`).catch(() => false)) break;
    await sleep(100);
  }
  return page;
};
const report = async path => {
  const page = await open(`chrome-extension://${id}/report.html#${encodeURIComponent(shop.url + path)}`);
  await page.send('Runtime.evaluate', { expression: `document.getElementById('start').click()`, userGesture: true });
  for (let i = 0; i < 300; i++) {
    const done = await page.evaluate(`document.getElementById('start').disabled ? null : JSON.stringify({ result: globalThis.nohurryResult, status: document.getElementById('status').textContent, cards: document.querySelectorAll('article svg').length })`);
    if (done) return { page, ...JSON.parse(done) };
    await sleep(500);
  }
  throw new Error('the check did not finish');
};

describe('checks, two at the same time', { concurrency: true }, () => {
test('the shop page, four claims at once', async () => {
  const { page, result, status, cards } = await report('/');
  const codes = Object.fromEntries(result.findings.map(f => [f.text.split(' ')[0].replace(/\d+/, '#'), f.code]));
  assert.deepEqual(codes, { Flash: 'restarts', '#': 'random-count', 'Hurry,': 'random-count', Order: 'same-deadline' }, status);
  assert.equal(cards, 4);
  const png = await page.evaluate(`toPng(NoHurry.drawCard(nohurryResult.findings[0], url)).then(b => [b.type, b.size])`);
  assert.equal(png[0], 'image/png');
  assert.ok(png[1] > 20000, `the picture is only ${png[1]} bytes`);

  // Press the three buttons under the first card.
  const downloads = join(dir, 'downloads');
  mkdirSync(downloads);
  await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await page.send('Page.bringToFront');
  for (const [i, label] of ['Save picture', 'Copy picture', 'Copy text'].entries()) {
    const button = `document.querySelectorAll('article button')[${i}]`;
    assert.equal(await page.evaluate(`${button}.textContent`), label);
    await page.send('Runtime.evaluate', { expression: `${button}.click()`, userGesture: true });
    let now = label;
    for (let n = 0; now === label && n < 30; n++) { await sleep(50); now = await page.evaluate(`${button}.textContent`); }
    assert.equal(now, 'Done', label);
  }
  for (let n = 0; !readdirSync(downloads).includes('nohurry-restarts.png') && n < 50; n++) await sleep(100);
  assert.equal(readFileSync(join(downloads, 'nohurry-restarts.png')).subarray(1, 4).toString(), 'PNG');
});

test('a returning visitor is still tested as a new one, and keeps their cookies and storage', async () => {
  // The user has been here before: the server gave them a cookie with their own deadline.
  const mine = await open(`${shop.url}/timer-from-server`);
  const before = await mine.evaluate(`document.querySelector('script').textContent.match(/run\\((\\d+)/)[1]`);
  await mine.evaluate(`localStorage.setItem('note', 'mine')`);
  const { result, status } = await report('/timer-from-server');
  assert.equal(result.findings[0]?.code, 'restarts', status);
  const again = await open(`${shop.url}/timer-from-server`);
  assert.equal(await again.evaluate(`document.querySelector('script').textContent.match(/run\\((\\d+)/)[1]`), before);
  assert.equal(await again.evaluate(`localStorage.getItem('note')`), 'mine');
  assert.equal(await again.evaluate(`Math.random.toString().includes('native code')`), true);
});
});

test('nothing is left behind after a check', async () => {
  const page = await open(`chrome-extension://${id}/report.html#`);
  assert.deepEqual(await page.evaluate('chrome.scripting.getRegisteredContentScripts()'), []);
  assert.deepEqual(await page.evaluate('chrome.declarativeNetRequest.getSessionRules()'), []);
});
