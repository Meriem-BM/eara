import type { MeetingOptions } from '../types/live.ts';

/** How late the platform reports that someone stopped, and what they said. */
const SPEECH_OFF_LATE_MS = 1_500;
const LINE_LATE_MS = 1_200;

/** Recall's side of the meeting: who is there, who talks, and what they said. */
export async function connectPlatform({ one, origin, session, fullNameOf }: MeetingOptions) {
  const socket = new WebSocket(`${origin.replace('http', 'ws')}/recall?session=${session}`);
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onerror = () => reject(new Error('the voice server refused the meeting'));
  });

  const startedAt = Date.now();
  const participantOf = (name: string) => ({
    id: one.room.indexOf(name) + 1,
    // Google Meet gives names, not addresses.
    name: fullNameOf(name),
    email: null,
  });
  const timestamp = () => ({
    absolute: new Date().toISOString(),
    relative: (Date.now() - startedAt) / 1_000,
  });
  const send = (event: string, data: object) =>
    socket.send(JSON.stringify({ event, data: { data } }));
  const presence = (event: string, name: string) =>
    send(`participant_events.${event}`, {
      participant: participantOf(name),
      timestamp: timestamp(),
    });

  for (const name of one.room) presence('join', name);

  return {
    said: (name: string, text: string, ms: number) => {
      const relative = (Date.now() - startedAt) / 1_000;
      setTimeout(() => presence('speech_on', name), one.speechOnLateMs);
      setTimeout(() => presence('speech_off', name), ms + SPEECH_OFF_LATE_MS);
      setTimeout(
        () =>
          send('transcript.data', {
            participant: participantOf(name),
            words: [
              {
                text,
                start_timestamp: { relative },
                end_timestamp: { relative: relative + ms / 1_000 },
              },
            ],
          }),
        ms + LINE_LATE_MS,
      );
    },
    close: () => socket.close(),
  };
}
