// Serves the made-up shop. Listens on this computer only.
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PAGES, api } from './pages.js';

export function startShop(port = 0) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    res.setHeader('cache-control', 'no-store');
    if (url.pathname in api) return res.end(api[url.pathname]());
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (url.pathname === '/') return res.end(readFileSync(new URL('./shop.html', import.meta.url)));
    const page = Object.hasOwn(PAGES, url.pathname.slice(1)) && PAGES[url.pathname.slice(1)];
    if (!page) { res.statusCode = 404; return res.end('Not found'); }
    res.end(page.html(req, res, url));
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({
      url: `http://localhost:${server.address().port}`,
      close: () => { server.closeAllConnections(); server.close(); },
    }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startShop(Number(process.argv[2]) || 8123);
  console.log(`Made-up shop: ${url}`);
}
