import { botRequest, meetingBot } from '@channels/recall/bot.ts';
import { createRecallClient } from '@channels/recall/client.ts';
import { parseRecallEvent, toTranscriptInput } from '@eara/channels';
import { describe, expect, it } from 'vitest';

const participant = {
  id: 7,
  name: 'Sara Lindqvist',
  is_host: true,
  platform: 'google_meet',
  email: null,
};
const words = (...items: Array<[string, number, number]>) =>
  items.map(([text, start, end]) => ({
    text,
    start_timestamp: { relative: start },
    end_timestamp: { relative: end },
  }));
const event = (name: string, data: Record<string, unknown>) => ({
  event: name,
  data: { data, bot: { id: 'bot-1', metadata: {} } },
});

describe('parseRecallEvent', () => {
  it('reads a finished line with its speaker', () => {
    const line = event('transcript.data', {
      participant,
      words: words(['Eara,', 12.5, 12.9], ['what', 13, 13.2], ['changed?', 13.3, 13.8]),
    });
    expect(parseRecallEvent(line)).toEqual({
      kind: 'line',
      participantId: '7',
      speaker: 'Sara Lindqvist',
      text: 'Eara, what changed?',
      startSeconds: 12.5,
      final: true,
    });
  });

  it('reads when someone starts speaking', () => {
    const speech = event('participant_events.speech_on', {
      participant,
      timestamp: { absolute: '2026-12-12T10:00:05Z', relative: 5 },
      data: null,
    });
    expect(parseRecallEvent(speech)).toEqual({
      kind: 'speech',
      participantId: '7',
      speaking: true,
      at: new Date('2026-12-12T10:00:05Z'),
    });
  });

  it('ignores events it has no use for', () => {
    expect(parseRecallEvent(event('participant_events.webcam_on', { participant }))).toBeNull();
    expect(parseRecallEvent({ unexpected: true })).toBeNull();
  });
});

describe('toTranscriptInput', () => {
  it('keys the meeting by bot id and times turns from the first word', () => {
    const input = toTranscriptInput(
      'bot-1',
      {
        title: 'Fernway weekly',
        startedAt: new Date('2026-12-12T10:00:00Z'),
        seriesKey: null,
      },
      {
        transcript: [
          { participant, words: words(['Launch', 4, 4.4], ['moves.', 4.5, 5]) },
          {
            participant: { ...participant, id: 8, name: 'Lina Haddad' },
            words: words(['Agreed.', 6, 6.5]),
          },
        ],
        participants: [participant, { ...participant, id: 9, name: 'Omar Said' }],
      },
    );
    expect(input.externalId).toBe('bot-1');
    expect(input.turns).toEqual([
      { speaker: 'Sara Lindqvist', startMs: 0, endMs: 1000, text: 'Launch moves.' },
      { speaker: 'Lina Haddad', startMs: 2000, endMs: 2500, text: 'Agreed.' },
    ]);
    // Omar was there and never spoke.
    const names = ['Sara Lindqvist', 'Lina Haddad', 'Omar Said'];
    expect(input.attendees.map((a) => a.name)).toEqual(names);
  });
});

describe('creating a bot', () => {
  it('asks for the 4-core page, participant events, an English live transcript, leaving once everyone has gone or the time is up, and the recording deleted after 3 days', async () => {
    const bodies: unknown[] = [];
    const client = createRecallClient({
      apiKey: 'key',
      region: 'us-west-2',
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ id: 'bot-1' }), { status: 201 });
      },
    });
    await client.createBot({
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      botName: 'Eara',
      outputMediaUrl: 'https://voice.example/page?session=s',
      realtimeUrl: 'wss://voice.example/recall?session=s',
      metadata: {},
      maxMinutes: 120,
    });
    expect(bodies[0]).toMatchObject({
      variant: { google_meet: 'web_4_core', zoom: 'web_4_core', microsoft_teams: 'web_4_core' },
      automatic_leave: {
        everyone_left_timeout: { timeout: 30 },
        in_call_recording_timeout: 7_200,
      },
      recording_config: {
        retention: { type: 'timed', hours: 72 },
        participant_events: {},
        // Recall refuses low latency without English named.
        transcript: {
          provider: { recallai_streaming: { mode: 'prioritize_low_latency', language_code: 'en' } },
        },
      },
    });
  });
});

it('says hello in the meeting chat, where people who come late see it too', () => {
  const bot = meetingBot(
    {
      sessionSecret: 'a-session-secret-of-at-least-32-chars!',
      dailyMinutes: 120,
      voice: { pageUrl: 'https://voice.example/page', realtimeUrl: 'wss://voice.example/recall' },
    },
    {
      scope: { workspaceId: 'w', personId: 'p' },
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      botName: 'Eara',
      title: 'Launch sync',
    },
    new Date('2026-12-08T10:00:00Z'),
  );
  expect(botRequest(bot).chat).toEqual({
    on_bot_join: {
      send_to: 'everyone',
      pin: true,
      message: expect.stringMatching(/I'm Eara, an AI.*taking notes.*host can remove me/s),
    },
  });
});

describe('fetching the final transcript', () => {
  it('downloads it from the signed link without the API key, which storage refuses', async () => {
    const download = 'https://bot-data.s3.amazonaws.com/transcript.json?X-Amz-Signature=abc';
    const sentKey: Record<string, boolean> = {};
    const client = createRecallClient({
      apiKey: 'key',
      region: 'us-west-2',
      fetch: async (url, init) => {
        const headers = new Headers(init.headers);
        sentKey[String(url)] = headers.has('authorization');
        if (String(url) === download) {
          if (headers.has('authorization')) return new Response('', { status: 400 });
          return new Response(JSON.stringify([]), { status: 200 });
        }
        const bot = {
          id: 'bot-1',
          recordings: [{ media_shortcuts: { transcript: { data: { download_url: download } } } }],
        };
        return new Response(JSON.stringify(bot), { status: 200 });
      },
    });
    await expect(client.transcript('bot-1')).resolves.toEqual({
      transcript: [],
      participants: [],
    });
    expect(sentKey).toEqual({
      'https://us-west-2.recall.ai/api/v1/bot/bot-1/': true,
      [download]: false,
    });
  });
});

describe('scheduling a bot', () => {
  it('schedules a bot with join_at', async () => {
    const bodies: unknown[] = [];
    const client = createRecallClient({
      apiKey: 'key',
      region: 'us-west-2',
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ id: 'bot-1' }), { status: 201 });
      },
    });
    await client.createBot({
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      botName: 'Nova',
      outputMediaUrl: 'https://voice.example/page?session=s',
      realtimeUrl: 'wss://voice.example/recall?session=s',
      metadata: {},
      maxMinutes: 120,
      joinAt: new Date('2026-03-19T09:00:00Z'),
    });
    expect(bodies[0]).toMatchObject({ join_at: '2026-03-19T09:00:00.000Z', bot_name: 'Nova' });
  });

  it('deleting a bot that already left is not an error', async () => {
    const calls: string[] = [];
    const client = createRecallClient({
      apiKey: 'key',
      region: 'us-west-2',
      fetch: async (url, init) => {
        calls.push(`${init.method} ${url}`);
        return new Response('', { status: 404 });
      },
      sleep: async () => {},
    });
    await client.deleteBot('bot-1');
    expect(calls).toEqual(['DELETE https://us-west-2.recall.ai/api/v1/bot/bot-1/']);
  });

  it('says whether a bot can no longer be taken back, or Recall is only down', async () => {
    const answering = (status: number) =>
      createRecallClient({
        apiKey: 'key',
        region: 'us-west-2',
        fetch: async () => new Response(null, { status }),
        sleep: async () => {},
      });
    await expect(answering(405).deleteBot('bot-1')).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(answering(503).deleteBot('bot-1')).rejects.toMatchObject({
      code: 'channel_unavailable',
    });
  });

  it('finds a bot by its booking, or says there is none', async () => {
    const calls: string[] = [];
    let results: { id: string }[] = [{ id: 'bot-1' }];
    const client = createRecallClient({
      apiKey: 'key',
      region: 'us-west-2',
      fetch: async (url) => {
        calls.push(String(url));
        return Response.json({ next: null, previous: null, results });
      },
      sleep: async () => {},
    });
    expect(await client.findBot('ref-1')).toEqual({ botId: 'bot-1' });
    expect(calls).toEqual(['https://us-west-2.recall.ai/api/v1/bot/?metadata__booking_ref=ref-1']);
    results = [];
    expect(await client.findBot('ref-1')).toBeNull();
  });

  it('asks for a bot once when Recall does not answer: it may have made one', async () => {
    let calls = 0;
    const client = createRecallClient({
      apiKey: 'key',
      region: 'us-west-2',
      fetch: async () => {
        calls += 1;
        throw new Error('timeout');
      },
      sleep: async () => {},
    });
    await expect(
      client.createBot({
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        botName: 'Nova',
        outputMediaUrl: 'https://voice.example/page',
        realtimeUrl: 'wss://voice.example/recall',
        metadata: {},
        maxMinutes: 120,
      }),
    ).rejects.toMatchObject({ code: 'channel_unavailable' });
    expect(calls).toBe(1);
  });

  it('a bot Recall refuses is an invalid_input error', async () => {
    const client = createRecallClient({
      apiKey: 'key',
      region: 'us-west-2',
      fetch: async () => new Response('{}', { status: 400 }),
      sleep: async () => {},
    });
    await expect(
      client.createBot({
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        botName: 'Nova',
        outputMediaUrl: 'https://voice.example/page',
        realtimeUrl: 'wss://voice.example/recall',
        metadata: {},
        maxMinutes: 120,
      }),
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });
});
