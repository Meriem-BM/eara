import { type RecallClient, toTranscriptInput } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { MemoryWriter } from '@eara/memory';
import type { JobHandler } from '../../common/types/jobs.ts';

/**
 * A finished meeting's transcript, remembered in the name of who brought the bot. It
 * arrives whole, so ingesting it again changes nothing.
 */
export function meetingTranscriptHandler(
  recall: RecallClient,
  write: MemoryWriter,
): JobHandler<'meeting_transcript'> {
  return {
    run: async (job) => {
      const { botId, title, startedAt, seriesKey, scope } = job.payload;
      const meeting = { title, startedAt: new Date(startedAt), seriesKey, invitees: [] };
      const transcript = toTranscriptInput(botId, meeting, await recall.transcript(botId));
      const nobodySpoke = transcript.turns.length === 0;
      if (nobodySpoke) return;
      const { episodes } = await write.ingestTranscript(scope, transcript);
      logInfo('meeting ingested', { jobId: job.id, episodes });
    },
  };
}
