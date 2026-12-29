import { createServer, type IncomingMessage } from 'node:http';
import { type MeetingSession, verifyMeetingSession } from '@eara/channels';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import type { PageLink, PageMessage } from '../common/messages.ts';
import { pageFile } from './page.ts';

// The bot opens GET /page as its camera, the page opens /page as a WebSocket, and Recall
// streams its events to /recall. All three carry the signed meeting session: the only
// way in, and the only source of whose meeting it is.

export interface MeetingHandle {
  page(link: PageLink): {
    audio(pcm: Uint8Array): void;
    message(message: PageMessage): void;
    closed(): void;
  };
  recallConnected(at: Date): void;
  recall(json: unknown): void;
  recallLost(): void;
  close(): void;
}

export interface VoiceServerOptions {
  port: number;
  sessionSecret: string;
  now: () => Date;
  /** A connection silent for two of these is closed. */
  pingEveryMs?: number;
  openMeeting(session: MeetingSession): MeetingHandle;
}

const PING_EVERY_MS = 15_000;

const PageMessageWire = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('playback'), event: z.enum(['started', 'ended', 'stopped']) }),
  z.object({ kind: z.literal('talkedOver'), voicedMs: z.number().nonnegative() }),
]);

export async function startVoiceServer(options: VoiceServerOptions) {
  const meetings = new Map<string, { handle: MeetingHandle; sockets: number }>();

  const sessionOf = (request: IncomingMessage) => {
    // Anyone can send any address, and one that doesn't parse is just not found.
    const url = URL.parse(request.url ?? '/', 'http://voice');
    const token = url?.searchParams.get('session') ?? '';
    const session = verifyMeetingSession(token, options.sessionSecret, options.now());
    return { path: url?.pathname ?? '', token, session };
  };

  const server = createServer((request, response) => {
    const { path, session } = sessionOf(request);
    const file = request.method === 'GET' ? pageFile(path) : undefined;
    if (file === undefined) {
      response.writeHead(404).end();
      return;
    }
    // The page's scripts and styles hold nothing private. The page itself needs a meeting.
    if (path === '/page' && session === null) {
      response.writeHead(401).end();
      return;
    }
    response.writeHead(200, { 'content-type': file.type }).end(file.body);
  });

  const sockets = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => {
    // Without a listener, a connection cut here would stop the whole process.
    socket.on('error', ignore);
    const { path, token, session } = sessionOf(request);
    if (session === null || (path !== '/page' && path !== '/recall')) {
      socket.end(`HTTP/1.1 ${session === null ? '401 Unauthorized' : '404 Not Found'}\r\n\r\n`);
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => {
      // A damaged message closes this connection, and 'close' does the rest.
      ws.on('error', ignore);
      keepAlive(ws, options.pingEveryMs ?? PING_EVERY_MS);
      const meeting = meetingFor(token, session);
      if (path === '/page') attachPage(ws, meeting.handle);
      else attachRecall(ws, meeting.handle);
      ws.on('close', () => release(token));
    });
  });

  function meetingFor(token: string, session: MeetingSession) {
    let meeting = meetings.get(token);
    if (meeting === undefined) {
      meeting = { handle: options.openMeeting(session), sockets: 0 };
      meetings.set(token, meeting);
    }
    meeting.sockets += 1;
    return meeting;
  }

  /** The meeting ends when the bot's page and its event stream are both gone. */
  function release(token: string) {
    const meeting = meetings.get(token);
    if (meeting === undefined) return;
    meeting.sockets -= 1;
    if (meeting.sockets > 0) return;
    meeting.handle.close();
    meetings.delete(token);
  }

  function attachPage(ws: WebSocket, meeting: MeetingHandle) {
    const page = meeting.page({
      audio: (pcm) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(pcm);
      },
      send: (message) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
      },
    });
    ws.on('message', (data, isBinary) => {
      const bytes = toBytes(data);
      if (isBinary) {
        page.audio(bytes);
        return;
      }
      const message = PageMessageWire.safeParse(parseJson(bytes));
      if (message.success) page.message(message.data);
    });
    ws.on('close', () => page.closed());
  }

  function attachRecall(ws: WebSocket, meeting: MeetingHandle) {
    meeting.recallConnected(options.now());
    ws.on('message', (data) => meeting.recall(parseJson(toBytes(data))));
    ws.on('close', () => meeting.recallLost());
  }

  await new Promise<void>((resolve) => server.listen(options.port, resolve));
  const address = server.address();
  return {
    port: typeof address === 'object' && address !== null ? address.port : options.port,
    close: () =>
      new Promise<void>((resolve) => {
        for (const meeting of meetings.values()) meeting.handle.close();
        meetings.clear();
        for (const client of sockets.clients) client.terminate();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

const ignore = () => {};

/**
 * A network can drop a connection without closing it. Anything we get back shows it works, and
 * closing a dead one turns memory off, since people could join without us hearing of it.
 */
function keepAlive(ws: WebSocket, everyMs: number) {
  let alive = true;
  const heard = () => {
    alive = true;
  };
  ws.on('pong', heard);
  ws.on('message', heard);
  const timer = setInterval(() => {
    if (!alive) return ws.terminate();
    alive = false;
    ws.ping();
  }, everyMs);
  ws.on('close', () => clearInterval(timer));
}

const toBytes = (data: WebSocket.RawData): Uint8Array =>
  Buffer.isBuffer(data)
    ? new Uint8Array(data)
    : Array.isArray(data)
      ? new Uint8Array(Buffer.concat(data))
      : new Uint8Array(data);

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(Buffer.from(bytes).toString('utf8'));
  } catch {
    return null;
  }
}
