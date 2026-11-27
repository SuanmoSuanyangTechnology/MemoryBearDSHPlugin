import { request } from 'node:http';
import { duplexPair, Readable } from 'node:stream';

// Keep the native HTTP parser and SSE lifecycle without opening a network socket.
export function createTestClient(server, { host = '127.0.0.1:64400' } = {}) {
  return (path, { method, headers, body } = {}) => new Promise((resolve, reject) => {
    const [client, peer] = duplexPair();
    peer.remoteAddress = '127.0.0.1';
    peer.setTimeout = () => {};
    const close = () => peer.destroy();
    server.once('close', close);
    client.once('close', close);
    peer.once('close', () => {
      server.off('close', close);
      client.destroy();
    });
    server.emit('connection', peer);

    const requestHeaders = new Headers(headers);
    if (!requestHeaders.has('host')) requestHeaders.set('host', host);
    requestHeaders.set('connection', 'close');
    const req = request({
      path,
      method,
      headers: Object.fromEntries(requestHeaders),
      createConnection: () => client,
    }, res => resolve(new Response(Readable.toWeb(res), { status: res.statusCode, headers: res.headers })));
    req.once('error', reject);
    req.end(body);
  });
}
