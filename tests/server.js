// A stand-in for Azure Static Web Apps: serves public/ with the headers and 404 page from staticwebapp.config.json.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };
const port = Number(process.env.PORT) || 4173;

http.createServer((request, response) => {
  // Read on every request, so an edit shows without a restart.
  const config = JSON.parse(fs.readFileSync(path.join(root, 'staticwebapp.config.json'), 'utf8'));
  let url;
  try { url = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); } catch { url = '/404.html'; }
  let file = path.join(root, url.endsWith('/') ? `${url}index.html` : url);
  let stat = fs.statSync(file, { throwIfNoEntry: false });
  if (stat?.isDirectory()) {
    file = path.join(file, 'index.html');
    stat = fs.statSync(file, { throwIfNoEntry: false });
  }
  let status = 200;
  // Azure never serves its own settings file.
  if (!file.startsWith(root + path.sep) || url === '/staticwebapp.config.json' || !stat?.isFile()) {
    status = 404;
    file = path.join(root, config.responseOverrides['404'].rewrite);
  }
  response.writeHead(status, { ...config.globalHeaders, 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).on('error', () => response.end()).pipe(response);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
