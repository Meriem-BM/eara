import type { LiveMeeting, SpokenAnswer } from '@eara/core';
import { startObservation } from '@langfuse/tracing';
import { traceAttributes } from './traces.ts';
import type { Score } from './types/traces.ts';

export const LIVE_MEETING = 'live meeting';

/** One session per meeting: its answers, and the model calls made for them. */
export const meetingSession = ({ botId }: LiveMeeting): { sessionId?: string } =>
  botId === null ? {} : { sessionId: `meeting:${botId}` };

/** An answer in a live meeting, as its own trace, and its times as scores to chart. */
export function recordSpokenAnswer(answer: SpokenAnswer, sendScore: (score: Score) => void): void {
  const { workspaceId, outcome, askedAt, endedAt, found } = answer;
  const span = startObservation(
    'spoken answer',
    { metadata: { outcome, found }, ...(outcome === 'failed' ? { level: 'ERROR' as const } : {}) },
    { startTime: askedAt },
  );
  span.otelSpan.setAttributes(
    traceAttributes({
      name: LIVE_MEETING,
      tags: [LIVE_MEETING, outcome],
      ...meetingSession(answer),
      workspaceId,
    }),
  );
  span.end(endedAt);

  const { traceId } = span;
  sendScore({ traceId, name: 'voice_outcome', value: outcome, dataType: 'CATEGORICAL' });
  sendScore({
    traceId,
    name: 'voice_said_one_sec',
    value: answer.saidOneSec ? 1 : 0,
    dataType: 'BOOLEAN',
  });
  const times = {
    voice_first_sound_ms: answer.firstSoundMs,
    voice_search_ms: answer.searchMs,
    voice_first_words_ms: answer.firstWordsMs,
  };
  for (const [name, value] of Object.entries(times)) {
    if (value !== null) sendScore({ traceId, name, value, dataType: 'NUMERIC' });
  }
}
