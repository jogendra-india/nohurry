// A very small Chrome driver over the DevTools protocol. No dependencies.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

export function findChrome() {
  if (process.env.CHROME_PATH) {
    if (existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
    throw new Error(`CHROME_PATH does not exist: ${process.env.CHROME_PATH}`);
  }
  const { PROGRAMFILES, 'PROGRAMFILES(X86)': X86, LOCALAPPDATA, HOME = '' } = process.env;
  const spots = {
    darwin: ['/Applications', join(HOME, 'Applications')].flatMap(d => [
      join(d, 'Google Chrome.app/Contents/MacOS/Google Chrome'),
      join(d, 'Chromium.app/Contents/MacOS/Chromium'),
      join(d, 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge')]),
    win32: [PROGRAMFILES, X86, LOCALAPPDATA].filter(Boolean).flatMap(d => [
      join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')]),
  }[process.platform] ?? (process.env.PATH || '').split(delimiter).filter(Boolean).flatMap(d =>
    ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].map(n => join(d, n)));
  const found = spots.find(p => existsSync(p));
  if (!found) throw new Error('No Chrome, Chromium or Edge found. Install one, or set CHROME_PATH to its program file.');
  return found;
}

export async function launch({ headless = true, args = [], chrome = findChrome() } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'nohurry-'));
  const child = spawn(chrome, [
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-sync', '--mute-audio', '--window-size=1280,900',
    ...(headless ? ['--headless=new'] : []),
    ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), // Chrome refuses its sandbox for root (containers)
    ...args, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const endpoint = await new Promise((resolve, reject) => {
    let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Chrome did not start within 30 seconds.')); }, 30000);
    child.stderr.on('data', d => {
      err += d;
      const m = /DevTools listening on (ws:\S+)/.exec(err);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('exit', code => { clearTimeout(timer); reject(new Error(`Chrome stopped (code ${code}). ${err.trim().split('\n').at(-1)}`)); });
  });

  const ws = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('Could not connect to Chrome.')); });
  let id = 0;
  const waiting = new Map(), listeners = new Set();
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id) {
      const w = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(`${w.method}: ${msg.error.message}`)); else w.resolve(msg.result);
    } else for (const l of listeners) l(msg);
  };
  ws.onclose = () => { for (const w of waiting.values()) w.reject(new Error('Chrome closed.')); waiting.clear(); };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (ws.readyState !== 1) return reject(new Error('Chrome closed.'));
    waiting.set(++id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const on = fn => { listeners.add(fn); return () => listeners.delete(fn); };

  const attach = async targetId => {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    return {
      targetId,
      send: (method, params) => send(method, params, sessionId),
      on: fn => on(m => { if (m.sessionId === sessionId) fn(m); }),
      async evaluate(expression, contextId) {
        const r = await send('Runtime.evaluate', { expression, contextId, awaitPromise: true, returnByValue: true }, sessionId);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      },
    };
  };

  return {
    send, on, attach,
    // A new page with no cookies, storage or cache of its own.
    async freshPage() {
      const { browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach: true });
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
      const page = await attach(targetId);
      return { ...page, close: () => send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}) };
    },
    async close() {
      const gone = new Promise(r => child.once('exit', r));
      await send('Browser.close').catch(() => {});
      const force = setTimeout(() => child.kill('SIGKILL'), 5000);
      await gone;
      clearTimeout(force);
      ws.close();
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}
