import { type RecallClient, toTranscriptInput } from '@eara/channels';
import { MeetingTranscriptJob } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { logInfo } from '../log.ts';
import { payloadOf } from './payload.ts';
import type { JobHandler } from './runner.ts';

/**
 * A meeting Recall finished: its transcript, remembered in the name of who brought
 * the bot. A transcript arrives whole, so ingesting it again changes nothing.
 */
export function meetingTranscriptJobs(recall: RecallClient, write: MemoryWriter): JobHandler {
  return {
    run: async (job) => {
      const meeting = payloadOf(MeetingTranscriptJob, job);
      const input = toTranscriptInput(
        meeting.botId,
        {
          title: meeting.title,
          startedAt: new Date(meeting.startedAt),
          seriesKey: meeting.seriesKey,
          invitees: [],
        },
        await recall.transcript(meeting.botId),
      );
      // Nobody spoke: nothing to remember.
      if (input.turns.length === 0) return;
      const result = await write.ingestTranscript(meeting.scope, input);
      logInfo('meeting ingested', { jobId: job.id, episodes: result.episodes });
    },
  };
}
