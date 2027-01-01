import { turnedAwayIn } from '@eara/agent';
import { type RecallClient, toTranscriptInput } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AgentOperations, Clock, JobQueue } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import type { JobHandler } from '../../common/types/jobs.ts';
import type { MeetingEmails } from '../../meetings/emails.ts';
import { withoutTurnedAway } from '../../meetings/turned-away.ts';

interface TranscriptDeps {
  recall: RecallClient;
  write: MemoryWriter;
  operations: Pick<AgentOperations, 'aboutMeeting'>;
  /** Null when no email can be sent. */
  emails: MeetingEmails | null;
  jobs: JobQueue;
  clock: Clock;
}

/**
 * A finished meeting's transcript, remembered in the name of who brought the bot. It
 * arrives whole, so ingesting it again changes nothing, and each note is emailed once.
 */
export function meetingTranscriptHandler({
  recall,
  write,
  operations,
  emails,
  jobs,
  clock,
}: TranscriptDeps): JobHandler<'meeting_transcript'> {
  return {
    run: async (job) => {
      const { botId, title, startedAt, seriesKey, scope } = job.payload;
      const meeting = { title, startedAt: new Date(startedAt), seriesKey };
      const recorded = toTranscriptInput(botId, meeting, await recall.transcript(botId));
      const nobodySpoke = recorded.turns.length === 0;
      if (nobodySpoke) return;
      const turnedAway = await turnedAwayIn(operations, scope, botId);
      const transcript = withoutTurnedAway(recorded, turnedAway);
      const { episodes, threadId } = await write.ingestTranscript(scope, transcript);
      logInfo('meeting ingested', { jobId: job.id, episodes });

      // Before the notes, so a mail that fails doesn't hold it up.
      await jobs.enqueue(
        {
          kind: 'follow_up',
          dedupeKey: threadId,
          workspaceId: scope.workspaceId,
          payload: { scope, threadId },
        },
        clock.now(),
      );

      const participants = transcript.attendees.map(({ name, email = null }) => ({ name, email }));
      const finished = { botId, threadId, title, startedAt: meeting.startedAt, participants };
      const notes = await emails?.recap(scope, finished);
      logInfo('meeting notes sent', { jobId: job.id, people: notes ?? 0 });
    },
  };
}

/** Eara never got into a meeting: whoever asked it there is told, and why. */
export const meetingMissedHandler = (emails: MeetingEmails): JobHandler<'meeting_missed'> => ({
  run: (job) => emails.missed(job.payload),
});
