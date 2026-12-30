import { request } from 'node:http';
import { connect as openSocket } from 'node:net';
import { signMeetingSession } from '@eara/channels';
import { startVoiceServer } from '@voice-app/server/routes.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SECRET = 'test-secret-test-secret-test-secret';
const NOW = new Date('2026-12-12T10:00:00Z');
const session = signMeetingSession(
  {
    workspaceId: '00000000-0000-4000-8000-000000000001',
    joinerId: '00000000-0000-4000-8000-000000000002',
    title: 'Fernway weekly',
    seriesKey: null,
  },
  SECRET,
  NOW,
);

let server: Awaited<ReturnType<typeof startVoiceServer>>;
const opened: string[] = [];
/** Setting up the first meeting after a start takes a while. */
let clock = NOW;
const connectedAt: Date[] = [];
beforeAll(async () => {
  server = await startVoiceServer({
    port: 0,
    sessionSecret: SECRET,
    now: () => clock,
    pingEveryMs: 50,
    openMeeting: (meeting) => {
      opened.push(meeting.title);
      clock = new Date(clock.getTime() + 4_000);
      return {
        page: () => ({ audio: () => {}, message: () => {}, closed: () => {} }),
        recall: () => {},
        recallConnected: (at) => connectedAt.push(at),
        recallLost: () => {},
        close: () => {},
      };
    },
  });
});
afterAll(() => server.close());

/** The status the server answers a WebSocket upgrade with: 101 when it lets the page in. */
const connect = (query: string, path = '/page') =>
  new Promise<number>((resolve, reject) => {
    const upgrade = request({
      host: '127.0.0.1',
      port: server.port,
      path: `${path}?${query}`,
      headers: {
        connection: 'Upgrade',
        upgrade: 'websocket',
        'sec-websocket-version': '13',
        'sec-websocket-key': Buffer.from('0123456789abcdef').toString('base64'),
      },
    });
    upgrade.on('upgrade', (response, socket) => {
      socket.destroy();
      resolve(response.statusCode ?? 0);
    });
    upgrade.on('response', (response) => resolve(response.statusCode ?? 0));
    upgrade.on('error', reject);
    upgrade.end();
  });

describe('voice server', () => {
  it('refuses a meeting session that was changed, and opens a signed one', async () => {
    const [payload, signature] = session.split('.');
    const forged = `${Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(payload ?? '', 'base64url').toString()),
        title: 'x',
      }),
    ).toString('base64url')}.${signature}`;
    expect(await connect(`session=${forged}`)).toBe(401);
    expect(await connect(`session=${session}`)).toBe(101);
    expect(opened).toEqual(['Fernway weekly']);
  });

  it('goes on after a malformed address, a cut connection and a damaged message', async () => {
    const upgrade = (query: string) =>
      `GET /page?${query} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n` +
      'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: MDEyMzQ1Njc4OWFiY2RlZg==\r\n\r\n';
    const open = () =>
      new Promise<ReturnType<typeof openSocket>>((resolve) => {
        const socket = openSocket(server.port, '127.0.0.1', () => resolve(socket));
        socket.on('error', () => {});
      });

    const malformed = await open();
    malformed.write('GET // HTTP/1.1\r\nHost: x\r\n\r\n');
    const cut = await open();
    cut.write(upgrade('session=bad'), () => cut.resetAndDestroy());
    const damaged = await open();
    damaged.write(upgrade(`session=${session}`));
    damaged.once('data', () => damaged.write(Buffer.from([0xff, 0xff, 0xff, 0xff])));
    await new Promise((resolve) => damaged.once('close', resolve));

    malformed.destroy();
    expect(await connect(`session=${session}`)).toBe(101);
  });

  it('closes a connection that went silent, so nobody counts on it', async () => {
    const silent = openSocket(server.port, '127.0.0.1');
    // It never answers a ping.
    silent.write(
      `GET /recall?session=${session} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\n` +
        'Upgrade: websocket\r\nSec-WebSocket-Version: 13\r\n' +
        'Sec-WebSocket-Key: MDEyMzQ1Njc4OWFiY2RlZg==\r\n\r\n',
    );
    silent.on('error', () => {});
    silent.resume();
    await new Promise((resolve) => silent.once('close', resolve));
    expect(silent.destroyed).toBe(true);
  });

  it('counts Recall as connected when it called, not once the meeting is set up', async () => {
    const calledAt = clock;
    await connect(`session=${session}`, '/recall');
    await expect.poll(() => connectedAt.at(-1)).toEqual(calledAt);
  });
});
