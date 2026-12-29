import type { AssistantStore, Clock, MeetingJoiner } from '@eara/core';
import { meetingLink } from '../calendar/meeting-link.ts';
import { meetingBot } from './bot.ts';
import { meetingTimeIsUp } from './time-limit.ts';
import type { VoiceConfig } from './types/bot.ts';
import type { RecallClient } from './types/client.ts';

interface JoinerDeps extends VoiceConfig {
  recall: Pick<RecallClient, 'createBot' | 'findBot' | 'callsSince'>;
  assistants: Pick<AssistantStore, 'get'>;
  clock: Clock;
}

/** Sends Eara to a meeting now, in the name of the member who asked. */
export function createMeetingJoiner(deps: JoinerDeps): MeetingJoiner {
  return {
    linkIn: meetingLink,
    join: async (scope, { link, title, key }) => {
      const { name } = await deps.assistants.get(scope);
      const meeting = { scope, meetingUrl: link, botName: name, title, bookingRef: key };
      await deps.recall.createBot(meetingBot(deps, meeting, deps.clock.now()));
    },
    timeIsUp: async ({ workspaceId }) => {
      const now = deps.clock.now();
      return meetingTimeIsUp(deps, workspaceId, now, now);
    },
    joined: async (key) => (await deps.recall.findBot(key)) !== null,
  };
}
