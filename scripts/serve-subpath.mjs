import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const port = Number(process.env.PORT ?? 4488);
const prefix = process.env.PREFIX ?? '/workout-log';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
  if (url.pathname === prefix) {
    res.writeHead(302, { Location: `${prefix}/` });
    res.end();
    return;
  }
  if (url.pathname !== prefix && !url.pathname.startsWith(`${prefix}/`)) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  let rel = '';
  try {
    rel = decodeURIComponent(url.pathname.slice(prefix.length + 1));
  } catch {
    res.writeHead(400);
    res.end('bad path');
    return;
  }
  const filePath = rel === '' || rel.endsWith('/') ? path.join(root, 'index.html') : path.join(root, rel);
  const normalized = path.normalize(filePath);
  if (normalized !== root && !normalized.startsWith(root + path.sep)) {
    res.writeHead(400);
    res.end('bad path');
    return;
  }
  fs.stat(normalized, (error, stat) => {
    if (error || !stat.isFile()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': types[path.extname(normalized)] ?? 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
      'Service-Worker-Allowed': prefix + '/',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(normalized).pipe(res);
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Iron Log at http://127.0.0.1:${port}${prefix}/`);
});
