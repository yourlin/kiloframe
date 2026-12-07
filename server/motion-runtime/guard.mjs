// Network guard for every process that launches a render browser. Load it first (`node --import ./guard.mjs …`, or
// as the first import of the worker).
//
// Chrome is started (through chrome-wrapper.sh) with `--proxy-server=$MOTION_PROXY --proxy-bypass-list=<-loopback>`,
// so every request, loopback included, goes through the proxy below. The proxy forwards only to loopback ports
// that THIS process is listening on (the renderer's own file / bundle server, recorded by patching
// net.Server.prototype.listen) and refuses everything else: the internet, the instance metadata endpoint, and other
// local services such as Studio itself. If the guard is not loaded, the wrapper points Chrome at a dead proxy
// (127.0.0.1:9), so the render fails closed instead of running unguarded.
import http from 'node:http';
import net from 'node:net';

const allowed = new Set();
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const origListen = net.Server.prototype.listen;
let proxyServer = null;

net.Server.prototype.listen = function (...args) {
  if (this !== proxyServer)
    this.once('listening', () => {
      const a = this.address();
      if (a && typeof a === 'object') allowed.add(a.port);
    });
  return origListen.apply(this, args);
};

const permitted = (host, port) => LOOPBACK.has(String(host).toLowerCase()) && allowed.has(Number(port));
export const stats = { allowed: 0, denied: 0, deniedTargets: new Set() };
const deny = (target) => {
  stats.denied++;
  if (stats.deniedTargets.size < 20) stats.deniedTargets.add(target);
};

proxyServer = http.createServer((req, res) => {
  let u;
  try {
    u = new URL(req.url);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
  if (u.protocol !== 'http:' || !permitted(u.hostname, port)) {
    deny(`${u.hostname}:${port}`);
    req.socket.destroy(); // a network error for the page (a 403 would still look like a response to no-cors fetches)
    return;
  }
  stats.allowed++;
  const up = http.request({ host: '127.0.0.1', port, method: req.method, path: u.pathname + u.search, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on('error', () => res.headersSent || res.writeHead(502).end());
  req.pipe(up);
});
// CONNECT (https / wss tunnels): only to an allowed loopback port
proxyServer.on('connect', (req, sock, head) => {
  const [host, port] = String(req.url).split(/:(?=\d+$)/);
  if (!permitted(host, port)) {
    deny(`${host}:${port}`);
    sock.destroy();
    return;
  }
  stats.allowed++;
  const up = net.connect(Number(port), '127.0.0.1', () => {
    sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    up.write(head);
    up.pipe(sock);
    sock.pipe(up);
  });
  up.on('error', () => sock.destroy());
  sock.on('error', () => up.destroy());
});
proxyServer.on('clientError', (_e, sock) => sock.destroy());

await new Promise((resolve) => origListen.call(proxyServer, 0, '127.0.0.1', resolve));
proxyServer.unref();
process.env.MOTION_PROXY = `127.0.0.1:${proxyServer.address().port}`;
