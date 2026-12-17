import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import type { Session } from './session.ts';

const PAGE = readFileSync(new URL('./page.html', import.meta.url), 'utf8');

/** The bot's page, its audio socket, and Recall's event socket. Every path needs the token. */
export function startServer(port: number, token: string, session: Session) {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://local');
    if (url.searchParams.get('t') !== token) {
      response.writeHead(404).end();
      return;
    }
    if (url.pathname === '/page/') {
      response
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        .end(PAGE);
      return;
    }
    response.writeHead(404).end();
  });
  const pageSockets = new WebSocketServer({ noServer: true });
  const recallSockets = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://local');
    if (url.searchParams.get('t') !== token) {
      socket.destroy();
      return;
    }
    const target =
      url.pathname === '/page/' ? pageSockets : url.pathname === '/recall/' ? recallSockets : null;
    if (target === null) {
      socket.destroy();
      return;
    }
    target.handleUpgrade(request, socket, head, (ws) => target.emit('connection', ws));
  });

  pageSockets.on('connection', (ws) => {
    const pings = new Map<number, number>();
    let next = 0;
    session.attachPage({
      sendAudio: (pcm) => ws.readyState === ws.OPEN && ws.send(pcm),
      sendJson: (message) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(message)),
    });
    const timer = setInterval(() => {
      pings.set(++next, Date.now());
      ws.send(JSON.stringify({ kind: 'ping', id: next }));
    }, 3000);
    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        session.pageAudio(Buffer.from(data as Buffer));
        return;
      }
      const message = JSON.parse(String(data));
      if (message.kind === 'pong') {
        const sentAt = pings.get(message.id);
        if (sentAt !== undefined) session.rtt(Date.now() - sentAt);
      }
      session.pageMessage(message);
    });
    ws.on('close', () => clearInterval(timer));
  });

  recallSockets.on('connection', (ws) => {
    ws.on('message', (data) => {
      try {
        session.recallMessage(JSON.parse(String(data)));
      } catch {
        session.recallMessage(null);
      }
    });
  });

  return new Promise<{ close: () => void }>((resolve) => {
    server.listen(port, () => resolve({ close: () => server.close() }));
  });
}
