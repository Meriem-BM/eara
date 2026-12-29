import { createRecallClient, type RecallClient, type VoiceConfig } from '@eara/channels';
import type { WorkerEnv } from '../config/env.ts';

/** Sends bots to meetings and fetches transcripts. Null until the API key and region are set. */
export function connectRecall(env: WorkerEnv): RecallClient | null {
  const { RECALL_API_KEY: apiKey, RECALL_REGION: region } = env;
  return apiKey && region ? createRecallClient({ apiKey, region, fetch }) : null;
}

/** The voice page a bot opens in a meeting. Null until it's set up. */
export function voiceConfig(env: WorkerEnv): VoiceConfig | null {
  const {
    VOICE_PAGE_URL: pageUrl,
    VOICE_REALTIME_URL: realtimeUrl,
    VOICE_SESSION_SECRET: sessionSecret,
  } = env;
  if (!pageUrl || !realtimeUrl || !sessionSecret) return null;
  const dailyMinutes = env.DAILY_MEETING_MINUTES_PER_COMPANY;
  return { voice: { pageUrl, realtimeUrl }, sessionSecret, dailyMinutes };
}
