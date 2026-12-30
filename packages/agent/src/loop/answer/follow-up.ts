import { EaraError } from '@eara/core';
import { callWith, FOLLOW_UP, followUpOn } from '../../follow-up/follow-up.ts';
import { recordToolStep } from '../tracing/trace.ts';
import type { Run } from '../types/run.ts';

/** Writes the follow-up the asker wants. Its words go out as they were checked. */
export async function followUpReply(run: Run, who: string | null): Promise<string> {
  const { deps, ctx, state } = run;
  const { followUps } = ctx;
  if (followUps === null) throw new EaraError('forbidden', "That can't be done from here.");
  const wording = ctx.wording.followUp;

  const startedAt = deps.clock.now();
  const call = callWith(await deps.reader.callsWithGuests(ctx.scope), who);
  if (call === undefined) return wording.noCall(who);

  const followUp = await followUpOn(
    { ...deps, followUps: followUps.models },
    {
      scope: ctx.scope,
      sender: ctx.asker.displayName,
      call,
      askerWords: followUps.words,
      wording,
    },
  );
  if (followUp === null) return wording.noCall(who);

  recordToolStep(
    state.trace,
    { id: FOLLOW_UP, name: FOLLOW_UP, input: { who } },
    {
      output: null,
      found: followUp.episodeIds.length,
      receiptIds: followUp.episodeIds,
      errorCode: null,
      startedAt,
      latencyMs: deps.clock.now().getTime() - startedAt.getTime(),
      cached: false,
      retries: 0,
    },
  );
  return followUp.text;
}
