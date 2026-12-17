import { occurrencesBetween, type RecallClient, signMeetingSession } from '@eara/channels';
import {
  type ActiveInvitation,
  type AssistantStore,
  type Clock,
  isEaraError,
  type MeetingBotStore,
  type MeetingInviteDirectory,
} from '@eara/core';
import { logError } from '../log.ts';

// Meetings the assistant was invited to get a Recall bot, booked within the hour before
// each occurrence. Booking late means a recurring meeting never has to be expanded far
// ahead, a change made before then needs no call to Recall, and the bot's signed
// session (a day) is still valid when it joins.

/** How far ahead an occurrence is booked. */
const AHEAD_MS = 60 * 60_000;
/** An occurrence that started this recently still gets a bot (the worker was down). */
const LATE_MS = 15 * 60_000;

export interface BookMeetingsDeps {
  invites: MeetingInviteDirectory;
  bots: MeetingBotStore;
  assistants: AssistantStore;
  recall: RecallClient;
  /** The voice worker's page and live endpoint, as for a manual join. */
  voice: { pageUrl: string; realtimeUrl: string };
  sessionSecret: string;
  clock: Clock;
}

/**
 * One pass: books the occurrences coming up, and takes back bots whose occurrence moved,
 * changed link or was cancelled. An invitation that fails is logged; the others go ahead.
 */
export async function bookMeetings(
  deps: BookMeetingsDeps,
): Promise<{ booked: number; removed: number }> {
  const now = deps.clock.now();
  const total = { booked: 0, removed: 0 };
  for (const invite of await deps.invites.invitesToBook(now)) {
    try {
      const done = await bookInvite(deps, invite, now);
      total.booked += done.booked;
      total.removed += done.removed;
    } catch (error) {
      logError('meeting booking failed', {
        inviteId: invite.inviteId,
        error: error instanceof Error ? error.name : 'unknown',
      });
    }
  }
  return total;
}

const keyOf = (start: Date, link: string) => `${start.getTime()} ${link}`;

async function bookInvite(
  deps: BookMeetingsDeps,
  invite: ActiveInvitation,
  now: Date,
): Promise<{ booked: number; removed: number }> {
  const scope = { workspaceId: invite.workspaceId, personId: invite.inviterId };
  const coming = occurrencesBetween(
    invite.ics,
    new Date(now.getTime() - LATE_MS),
    new Date(now.getTime() + AHEAD_MS),
  ).flatMap((occurrence) =>
    occurrence.link === null ? [] : [{ ...occurrence, link: occurrence.link }],
  );
  const wanted = new Set(coming.map((occurrence) => keyOf(occurrence.start, occurrence.link)));
  let booked = await deps.bots.list(scope, invite.inviteId);
  let removed = 0;
  let added = 0;

  // A bot for an occurrence that hasn't started and is no longer wanted at that time
  // and link: moved, relinked or cancelled.
  for (const bot of booked) {
    if (bot.occurrence <= now || wanted.has(keyOf(bot.occurrence, bot.link))) continue;
    if (bot.botId !== null) await takeBack(deps, bot.botId);
    await deps.bots.remove(scope, invite.inviteId, bot.occurrence);
    removed += 1;
  }
  if (removed > 0) booked = await deps.bots.list(scope, invite.inviteId);
  if (coming.length === 0) return { booked: 0, removed };

  const name = (await deps.assistants.get(scope)).name;
  for (const occurrence of coming) {
    // Claimed before: booked, refused, or Recall never answered (it may have made a
    // bot); never asked for twice.
    if (booked.some((bot) => bot.occurrence.getTime() === occurrence.start.getTime())) continue;
    const claimed = await deps.bots.claim(
      scope,
      invite.inviteId,
      occurrence.start,
      occurrence.link,
    );
    if (claimed === 'taken') continue;
    const session = signMeetingSession(
      {
        workspaceId: scope.workspaceId,
        joinerId: scope.personId,
        title: occurrence.title,
        seriesKey: null,
      },
      deps.sessionSecret,
      now,
    );
    let botId: string;
    try {
      ({ botId } = await deps.recall.createBot({
        meetingUrl: occurrence.link,
        botName: name,
        outputMediaUrl: `${deps.voice.pageUrl}?session=${session}`,
        realtimeUrl: `${deps.voice.realtimeUrl}?session=${session}`,
        metadata: {
          workspace_id: scope.workspaceId,
          joiner_id: scope.personId,
          title: occurrence.title,
          started_at: occurrence.start.toISOString(),
        },
        joinAt: occurrence.start,
      }));
    } catch (error) {
      // Refused (a link Recall can't join): the claim stays, so it isn't asked again.
      // Recall down or rate-limited: the claim goes, so the next pass asks again.
      if (!isEaraError(error) || error.code !== 'invalid_input') {
        await deps.bots.remove(scope, invite.inviteId, occurrence.start);
      }
      throw error;
    }
    await deps.bots.setBot(scope, invite.inviteId, occurrence.start, botId);
    added += 1;
  }
  return { booked: added, removed };
}

/**
 * Takes a scheduled bot back. Recall refuses once a bot is on its way in; it then finds
 * the old meeting empty and leaves by itself, so the booking goes on.
 */
async function takeBack(deps: BookMeetingsDeps, botId: string): Promise<void> {
  try {
    await deps.recall.deleteBot(botId);
  } catch (error) {
    if (!isEaraError(error)) throw error;
    logError('meeting bot not taken back', { botId, error: error.code });
  }
}
