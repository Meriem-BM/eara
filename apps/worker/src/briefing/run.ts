import {
  type Assistant,
  type AssistantDirectory,
  type AssistantStore,
  BriefingJob,
  type CalendarDay,
  type CalendarReader,
  type Clock,
  type JobQueue,
  type Scope,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { z } from 'zod';
import { payloadOf } from '../jobs/payload.ts';
import type { JobHandler } from '../jobs/runner.ts';
import { logError } from '../log.ts';
import { composeBriefing } from './compose.ts';
import { briefingDue, localTime } from './due.ts';

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
/** Promises due this many days ahead are worth a mention. */
const DUE_SOON_DAYS = 2;

/**
 * Queues the briefing of every founder whose hour has come, once per local day (the
 * day is the job's key): the job runner sends it, and retries it when it fails.
 */
export async function queueBriefings(deps: {
  directory: AssistantDirectory;
  jobs: JobQueue;
  clock: Clock;
}): Promise<number> {
  const now = deps.clock.now();
  let queued = 0;
  for (const candidate of await deps.directory.briefingCandidates()) {
    const due = briefingDue(candidate, now);
    if (!due.due || candidate.telegramChatId === null) continue;
    const payload: BriefingJob = {
      scope: { workspaceId: candidate.workspaceId, personId: candidate.founderId },
      chatId: candidate.telegramChatId,
      localDate: due.localDate,
    };
    const added = await deps.jobs.enqueue(
      {
        kind: 'briefing',
        dedupeKey: `${candidate.workspaceId}:${due.localDate}`,
        workspaceId: candidate.workspaceId,
        payload,
      },
      now,
    );
    if (added === 'queued') queued += 1;
  }
  return queued;
}

const Sent = z.object({ sent: z.literal(true) });

export interface BriefingDeps {
  directory: AssistantDirectory;
  assistants: AssistantStore;
  read: MemoryReader;
  /** Members' own calendars; null when calendars aren't set up. */
  calendar: CalendarReader | null;
  send(chatId: string, text: string): Promise<void>;
  clock: Clock;
}

/** The briefing itself, read in the founder's own scope, so it holds only what they may see. */
export function briefingJobs(deps: BriefingDeps): JobHandler {
  return {
    run: async (job, progress) => {
      const briefing = payloadOf(BriefingJob, job);
      if (!Sent.safeParse(job.state).success) {
        await deps.send(briefing.chatId, await writeBriefing(deps, briefing));
        // Retrying the date update must not send a second briefing.
        await progress.save({ sent: true }, briefing.scope.workspaceId);
      }
      await deps.directory.markBriefed(briefing.scope.workspaceId, briefing.localDate);
    },
  };
}

async function writeBriefing(
  deps: BriefingDeps,
  { scope, localDate }: BriefingJob,
): Promise<string> {
  const assistant = await deps.assistants.get(scope);
  const now = deps.clock.now();
  const [person, calendar, facts] = await Promise.all([
    deps.read.member(scope),
    calendarOn(deps.calendar, scope, localDate),
    deps.read.briefingFacts(scope, {
      dueBy: new Date(Date.parse(localDate) + DUE_SOON_DAYS * DAY_MS),
      changedSince: lastBriefingTime(now, assistant),
    }),
  ]);
  return composeBriefing({ person: person.displayName, assistant, localDate, calendar, facts });
}

/** A calendar that can't be read is said in the briefing; the rest of it still goes out. */
async function calendarOn(
  calendar: CalendarReader | null,
  scope: Scope,
  localDate: string,
): Promise<CalendarDay | 'failed'> {
  if (calendar === null) return { status: 'not_connected' };
  try {
    return await calendar.meetingsOn(scope, localDate);
  } catch (error) {
    logError('briefing calendar failed', {
      workspaceId: scope.workspaceId,
      error: error instanceof Error ? error.name : 'unknown',
    });
    return 'failed';
  }
}

/**
 * When yesterday's briefing was due, less up to an hour: a late briefing today still
 * covers everything since, and nothing falls between the two.
 */
function lastBriefingTime(
  now: Date,
  { timezone, briefingHour }: Pick<Assistant, 'timezone' | 'briefingHour'>,
): Date {
  const { hour } = localTime(now, timezone);
  const hoursLate = Math.max(0, hour - (briefingHour ?? hour));
  return new Date(now.getTime() - DAY_MS - (hoursLate + 1) * HOUR_MS);
}
