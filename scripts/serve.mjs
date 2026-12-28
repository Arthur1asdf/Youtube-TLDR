import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const host = '127.0.0.1',
  port = Number(process.env.PORT || 4173);
createServer(async (req, res) => {
  if (req.url !== '/' && req.url !== '/Preview.html') {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(await readFile('dist/Preview.html'));
}).listen(port, host, () => console.log('Preview at http://' + host + ':' + port));
