import { request } from 'node:http';
import { signMeetingSession } from '@eara/channels';
import { startVoiceServer } from '@voice/server/routes.ts';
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
beforeAll(async () => {
  server = await startVoiceServer({
    port: 0,
    sessionSecret: SECRET,
    now: () => NOW,
    openMeeting: (meeting) => {
      opened.push(meeting.title);
      return {
        page: () => ({ audio: () => {}, message: () => {}, closed: () => {} }),
        recall: () => {},
        close: () => {},
      };
    },
  });
});
afterAll(() => server.close());

/** The status the server answers a WebSocket upgrade with: 101 when it lets the page in. */
const connect = (query: string) =>
  new Promise<number>((resolve, reject) => {
    const upgrade = request({
      host: '127.0.0.1',
      port: server.port,
      path: `/page?${query}`,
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
});
