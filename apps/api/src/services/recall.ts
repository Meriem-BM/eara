import { createRecallClient } from '@eara/channels';
import type { ApiEnv } from '../config/env.ts';

/** Recall's meeting bots and the voice page they open. Null until both are set up. */
export function connectRecall(env: ApiEnv) {
  const {
    RECALL_API_KEY: apiKey,
    RECALL_REGION: region,
    RECALL_WEBHOOK_SECRET: webhookSecret,
    VOICE_PAGE_URL: pageUrl,
    VOICE_REALTIME_URL: realtimeUrl,
    VOICE_SESSION_SECRET: sessionSecret,
  } = env;
  if (!apiKey || !region || !webhookSecret) return null;
  if (!pageUrl || !realtimeUrl || !sessionSecret) return null;
  return {
    recall: createRecallClient({ apiKey, region, fetch }),
    webhookSecret,
    sessionSecret,
    dailyMinutes: env.DAILY_MEETING_MINUTES_PER_COMPANY,
    voice: { pageUrl, realtimeUrl },
  };
}
