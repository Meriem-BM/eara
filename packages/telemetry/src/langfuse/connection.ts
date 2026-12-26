import type { Telemetry } from '@eara/core';
import { LangfuseClient } from '@langfuse/client';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { BasicTracerProvider, type SpanExporter } from '@opentelemetry/sdk-trace-base';
import { recordModelCall, recordModelFailure } from './model-calls.ts';
import { followSave } from './saves.ts';
import { feedbackScore, type Score, scoresOf } from './scores.ts';
import { LIVE_MEETING, meetingSession, recordSpokenAnswer } from './spoken.ts';
import { recordRun } from './traces.ts';
import { runWithin } from './within.ts';

/** Whether traces carry words (questions, answers, what tools read) or only ids, counts and times. */
export type TraceContent = 'full' | 'metadata';

export interface LangfuseSettings {
  publicKey: string;
  secretKey: string;
  baseUrl: string;
  /** Lowercase: `dev`, `eval`, `production`. */
  environment: string;
  content: TraceContent;
}

export interface LangfuseConnection {
  telemetry: Telemetry;
  /** A score from outside the run, on its trace: an eval's checks and judges. */
  score(score: Score): void;
  /** Sends what is queued now. */
  flush(): Promise<void>;
  /** Sends what is queued and stops; a short-lived command calls it before exiting. */
  shutdown(): Promise<void>;
}

/**
 * Sends runs and model calls to Langfuse, in the background. A run's trace id is its
 * run id without dashes, so a trace and its `agent_runs` row are found from each other.
 */
export function connectLangfuse(
  settings: LangfuseSettings,
  options: { exporter?: SpanExporter; sendScore?: (score: Score) => void } = {},
): LangfuseConnection {
  const processor = new LangfuseSpanProcessor({
    publicKey: settings.publicKey,
    secretKey: settings.secretKey,
    baseUrl: settings.baseUrl,
    environment: settings.environment,
    ...(options.exporter === undefined ? {} : { exporter: options.exporter }),
  });
  const provider = new BasicTracerProvider({ spanProcessors: [processor] });
  setLangfuseTracerProvider(provider);
  const client =
    options.sendScore === undefined
      ? new LangfuseClient({
          publicKey: settings.publicKey,
          secretKey: settings.secretKey,
          baseUrl: settings.baseUrl,
        })
      : null;
  const sendScore =
    options.sendScore ??
    ((score: Score) => client?.score.create({ ...score, environment: settings.environment }));
  const words = <T>(value: T): T | undefined => (settings.content === 'full' ? value : undefined);
  // The client's flush() hands back a batch already on its way and leaves what queued
  // behind it for a timer: a second flush, once that batch is sent, sends the rest.
  const flushScores = async () => {
    await client?.score.flush();
    await client?.score.flush();
  };

  return {
    telemetry: {
      recordRun: (run) => {
        recordRun(run, words);
        for (const score of scoresOf(run)) sendScore(score);
      },
      recordModelCall,
      recordModelFailure,
      followSave: (save, run) => followSave(save, run, sendScore),
      inMeeting: (meeting, run) =>
        runWithin(
          {
            trace: {
              tags: [LIVE_MEETING],
              workspaceId: meeting.workspaceId,
              ...meetingSession(meeting),
            },
          },
          run,
        ),
      recordSpokenAnswer: (answer) => recordSpokenAnswer(answer, sendScore),
      recordFeedback: (feedback) => sendScore(feedbackScore(feedback)),
    },
    score: sendScore,
    flush: async () => {
      await Promise.all([provider.forceFlush(), flushScores()]);
    },
    shutdown: async () => {
      await Promise.all([provider.shutdown(), flushScores()]);
    },
  };
}
