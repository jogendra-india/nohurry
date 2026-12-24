'use strict';
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LOAD_LIMIT = 30; // seconds
const PROBE_ID = `nohurry-${crypto.randomUUID()}`; // several checks may run at once

const url = decodeURIComponent(location.hash.slice(1));
const ready = /^https?:\/\//.test(url);
$('page').textContent = ready ? NoHurry.pageName(url) : 'Open a shop page first, then click the NoHurry icon there.';
$('start').hidden = $('intro').hidden = !ready;
const status = text => { $('status').textContent = text; };

// ---- One visit as a new visitor ---------------------------------------------------------
function visitor(open) {
  return async ({ seed, bust, watch }) => {
    // Rules first, page second: the very first request must already go out without cookies.
    const tab = await chrome.tabs.create({ url: 'about:blank', active: false });
    open.add(tab.id);
    try {
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [tab.id],
        addRules: [{
          id: tab.id,
          condition: { tabIds: [tab.id], resourceTypes: Object.values(chrome.declarativeNetRequest.ResourceType) },
          action: {
            type: 'modifyHeaders',
            requestHeaders: [{ header: 'cookie', operation: 'remove' }],
            responseHeaders: [{ header: 'set-cookie', operation: 'remove' }],
          },
        }],
      });
      const target = new URL(url);
      const hash = target.hash;
      if (bust) target.searchParams.set('nohurry', Math.random().toString(36).slice(2));
      target.hash = `nohurry:${seed}:${encodeURIComponent(hash)}`;
      await chrome.tabs.update(tab.id, { url: target.href });

      const run = (func, files) => chrome.scripting.executeScript({ target: { tabId: tab.id }, injectImmediately: true, ...(files ? { files } : { func }) });
      const deadline = Date.now() + LOAD_LIMIT * 1000;
      let until = 0, claims = {}, lastError = '';
      while (Date.now() < (until || deadline)) {
        try {
          const [{ result }] = await run(() => {
            if (!/^https?:$/.test(location.protocol) || !document.body) return { wait: true };
            if (!globalThis.nohurryLog) return { load: true };
            return { claims: globalThis.nohurryLog.sample() };
          });
          if (result.load) {
            await run(null, ['lib/patterns.js', 'lib/reader.js']);
            await run(() => { globalThis.nohurryLog ??= NoHurry.createLog(); });
            until ||= Date.now() + watch * 1000;
            continue;
          }
          if (result.claims) claims = result.claims;
        } catch (e) {
          lastError = e.message; // the page is between two addresses, or did not load
        }
        await sleep(250);
      }
      return until ? { claims } : { error: `The page did not load. ${lastError}` };
    } finally {
      open.delete(tab.id);
      await chrome.tabs.remove(tab.id).catch(() => {});
      await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [tab.id] });
    }
  };
}

async function check(options) {
  const site = `${new URL(url).protocol}//${new URL(url).hostname}/*`;
  if (!await chrome.permissions.request({ origins: [site] })) {
    status('Without access to this site there is nothing to compare. No check was made.');
    return null;
  }
  const clear = () => chrome.scripting.unregisterContentScripts({ ids: [PROBE_ID] }).catch(() => {});
  await clear();
  await chrome.scripting.registerContentScripts([{
    id: PROBE_ID, matches: [site], js: ['lib/probe.js'], runAt: 'document_start', world: 'MAIN', persistAcrossSessions: false,
  }]);
  const open = new Set();
  const closeTabs = () => chrome.tabs.remove([...open]);
  addEventListener('pagehide', closeTabs); // the report was closed in the middle of a check
  try {
    return await NoHurry.runExperiment(visitor(open), {
      ...options,
      onProgress: e => status(e.type === 'round'
        ? `Round ${e.round}: four new visitors are looking at the page.`
        : `Waiting ${e.seconds} seconds. A real deadline moves on in that time.`),
    });
  } finally {
    await clear();
    removeEventListener('pagehide', closeTabs);
    // Give the access back, unless another check is still using it.
    if (!(await chrome.scripting.getRegisteredContentScripts()).length) {
      await chrome.permissions.remove({ origins: [site] }).catch(() => {});
    }
  }
}

// ---- Results ----------------------------------------------------------------------------
async function toPng(svg) {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 630 });
  canvas.getContext('2d').drawImage(img, 0, 0);
  return new Promise(r => canvas.toBlob(r, 'image/png'));
}

function show(finding) {
  const svg = NoHurry.drawCard(finding, url);
  const card = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const article = document.createElement('article');
  const buttons = document.createElement('div');
  const button = (label, work) => {
    const b = Object.assign(document.createElement('button'), { className: 'light', textContent: label });
    b.onclick = async () => {
      try { await work(); b.textContent = 'Done'; } catch { b.textContent = 'That did not work'; }
      setTimeout(() => { b.textContent = label; }, 1500);
    };
    buttons.append(b);
  };
  button('Save picture', async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await toPng(svg));
    a.download = `nohurry-${finding.code}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  });
  button('Copy picture', async () => navigator.clipboard.write([new ClipboardItem({ 'image/png': await toPng(svg) })]));
  button('Copy text', () => navigator.clipboard.writeText(NoHurry.describe(finding, url)));
  article.append(card, buttons);
  $('findings').append(article);
}

$('start').onclick = async () => {
  $('start').disabled = true;
  $('findings').replaceChildren();
  try {
    const result = await check();
    if (!result) return;
    globalThis.nohurryResult = result;
    if (result.error) status(result.error);
    else if (!result.findings.length) status('No timers or "people viewing" style numbers were found on this page.');
    else {
      const caught = result.findings.filter(f => f.caught).length;
      status(caught ? `Done. ${caught} of ${result.findings.length} did not hold up.` : 'Done. Nothing was caught on this page.');
      result.findings.forEach(show);
    }
  } catch (e) {
    status(`The check stopped: ${e.message}`);
  } finally {
    $('start').disabled = false;
    $('start').textContent = 'Check again';
  }
};
