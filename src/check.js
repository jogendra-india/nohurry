// Runs the experiment with a local Chrome.
import { readFileSync } from 'node:fs';
import '../extension/lib/patterns.js';
import '../extension/lib/reader.js';
import '../extension/lib/judge.js';
import '../extension/lib/experiment.js';
import '../extension/lib/card.js';

export const NoHurry = globalThis.NoHurry;
const lib = name => readFileSync(new URL(`../extension/lib/${name}.js`, import.meta.url), 'utf8');
const PROBE = lib('probe');
const READER = `${lib('patterns')}\n${lib('reader')}\nglobalThis.nohurryLog = NoHurry.createLog();`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const LOAD_LIMIT = 30; // seconds

export function visitWith(browser, url) {
  return async ({ seed, bust, watch }) => {
    const page = await browser.freshPage();
    try {
      let status = 0, failure = '';
      page.on(({ method, params }) => {
        if (method === 'Network.responseReceived' && params.type === 'Document' && !status) status = params.response.status;
        if (method === 'Page.javascriptDialogOpening') page.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
      });
      await Promise.all([page.send('Page.enable'), page.send('Network.enable'), page.send('Runtime.enable')]);
      await page.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `globalThis.__NOHURRY__ = ${JSON.stringify({ seed })};\n${PROBE}`,
      });
      const target = new URL(url);
      if (bust) target.searchParams.set('nohurry', Math.random().toString(36).slice(2));
      const nav = await Promise.race([
        page.send('Page.navigate', { url: target.href }),
        sleep(LOAD_LIMIT * 1000).then(() => ({ errorText: `no answer within ${LOAD_LIMIT} seconds` })),
      ]);
      failure = nav.errorText;
      if (failure) return { error: `The page did not load: ${failure}` };

      // Our reader lives in its own world: the page cannot see it or change it.
      const world = async () => {
        const { frameTree } = await page.send('Page.getFrameTree');
        const { executionContextId } = await page.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id });
        await page.evaluate(READER, executionContextId);
        return executionContextId;
      };
      let context = await world(), claims = {};
      const until = Date.now() + watch * 1000;
      while (Date.now() < until) {
        try {
          claims = await page.evaluate('nohurryLog.sample()', context);
        } catch (e) {
          if (!/context|navigat/i.test(e.message)) throw e;
          context = await world(); // the page moved on to another address: start reading again
        }
        await sleep(250);
      }
      if (status >= 400) return { error: `The page answered with error ${status}. Some sites turn automated browsers away.` };
      return { claims };
    } finally {
      await page.close();
    }
  };
}

export const check = (browser, url, options) => NoHurry.runExperiment(visitWith(browser, url), options);

export async function toPng(browser, svg) {
  const page = await browser.freshPage();
  try {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
    await page.evaluate(`document.body.style.margin = 0; document.body.innerHTML = ${JSON.stringify(svg)}; 1`);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  } finally {
    await page.close();
  }
}
