const base = () => `https://${process.env.RECALL_REGION}.recall.ai/api/v1`;

async function call(method: string, path: string, body?: object) {
  const response = await fetch(`${base()}${path}`, {
    method,
    headers: {
      Authorization: `Token ${process.env.RECALL_API_KEY}`,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (!response.ok)
    throw new Error(`recall ${method} ${path} ${response.status} ${text.slice(0, 300)}`);
  return text === '' ? {} : JSON.parse(text);
}

const leaveWhenAlone = {
  everyone_left_timeout: { timeout: 30 },
  noone_joined_timeout: 600,
};

/** Eara: its camera is our page; live transcript and speaker events stream to our socket. */
export async function createEaraBot(meetingUrl: string, pageUrl: string, eventsUrl: string) {
  const bot = await call('POST', '/bot/', {
    meeting_url: meetingUrl,
    bot_name: 'Eara',
    variant: { google_meet: 'web_4_core', zoom: 'web_4_core', microsoft_teams: 'web_4_core' },
    output_media: { camera: { kind: 'webpage', config: { url: pageUrl } } },
    automatic_leave: leaveWhenAlone,
    recording_config: {
      participant_events: {},
      transcript: {
        provider: { recallai_streaming: { mode: 'prioritize_low_latency', language_code: 'en' } },
      },
      realtime_endpoints: [
        {
          type: 'websocket',
          url: eventsUrl,
          events: [
            'transcript.data',
            'transcript.partial_data',
            'participant_events.join',
            'participant_events.leave',
            'participant_events.speech_on',
            'participant_events.speech_off',
          ],
        },
      ],
    },
  });
  return String(bot.id);
}

/** A fake participant: plays the clips we send it. */
export async function createActorBot(meetingUrl: string, name: string, silentMp3: Buffer) {
  const bot = await call('POST', '/bot/', {
    meeting_url: meetingUrl,
    bot_name: name,
    automatic_leave: leaveWhenAlone,
    automatic_audio_output: {
      in_call_recording: { data: { kind: 'mp3', b64_data: silentMp3.toString('base64') } },
    },
  });
  return String(bot.id);
}

export const playClip = (botId: string, mp3: Buffer) =>
  call('POST', `/bot/${botId}/output_audio/`, { kind: 'mp3', b64_data: mp3.toString('base64') });

export const leave = (botId: string) =>
  call('POST', `/bot/${botId}/leave_call/`).catch(() => undefined);

/** The bot's latest status code, e.g. in_waiting_room, in_call_recording. */
export async function status(botId: string): Promise<string> {
  const bot = await call('GET', `/bot/${botId}/`);
  const changes: Array<{ code: string }> = bot.status_changes ?? [];
  return changes.at(-1)?.code ?? 'unknown';
}
