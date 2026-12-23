'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    if (pathname === '/favicon.ico') { response.writeHead(204); response.end(); return; }
    if (pathname === '/tests/fixture/popup-preview.html') {
      const popup = fs.readFileSync(path.join(root, 'extension/popup.html'), 'utf8')
        .replace('href="popup.css"', 'href="/extension/popup.css"')
        .replace('src="presentation.js"', 'src="/extension/presentation.js"')
        .replace('<script src="popup.js"></script>', '<script src="/tests/fixture/popup-preview.js"></script><script src="/extension/popup.js"></script>');
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(popup); return;
    }
    const routes = { '/': '/tests/fixture/index.html', '/student/wspj_tjzbpj_wjdcb_pj.jsp': '/tests/fixture/form.html', '/frame/errors/406.jsp': '/tests/fixture/rate-limit.html' };
    const filename = path.resolve(root, '.' + (routes[pathname] || pathname));
    if (!filename.startsWith(root + path.sep) || !['extension', 'tests'].includes(path.relative(root, filename).split(path.sep)[0])) {
      response.writeHead(403); response.end(); return;
    }
    response.setHeader('Content-Type', types[path.extname(filename)] || 'application/octet-stream');
    response.setHeader('Cache-Control', 'no-store');
    fs.createReadStream(filename).on('error', () => { if (!response.headersSent) response.writeHead(404); response.end('Not found'); }).pipe(response);
  } catch { response.writeHead(400); response.end(); }
});
server.listen(17321, '127.0.0.1', () => console.log('Fixture ready: http://127.0.0.1:17321/tests/fixture/index.html?scenario=retry'));
