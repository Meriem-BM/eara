import {
  type AgentRequest,
  type AssistantIdentity,
  ChatRef,
  ConversationChannel,
  DEFAULT_ASSISTANT,
  type MeetingAskedIn,
} from '@eara/core';
import { SERVICES } from '../../tools/constants/services.ts';
import { TOOLS, toolsetFor } from '../../tools/registry.ts';
import type { CitableItem } from '../../tools/types/citable.ts';
import type { MemoryChanges, ToolContext } from '../../tools/types/tool.ts';
import { wordingFor } from '../../wording/wording.ts';
import type { AgentDeps } from '../deps.ts';
import type { Toolset } from '../types/steps.ts';

// Works out what a request may use: who Eara speaks as, which tools it gets, and what those
// tools can reach.

/** Used when the company hasn't set up its assistant yet. */
export const UNNAMED_ASSISTANT: AssistantIdentity = {
  name: DEFAULT_ASSISTANT.name,
  role: DEFAULT_ASSISTANT.role,
  company: 'the team',
  reportsTo: DEFAULT_ASSISTANT.reportsTo,
  languages: DEFAULT_ASSISTANT.languages,
  personality: DEFAULT_ASSISTANT.personality,
};

/** Live meetings are in English only, whatever the company works in: Eara hears nothing else there. */
export function assistantOf({ assistant, surface }: AgentRequest): AssistantIdentity {
  const identity = assistant ?? UNNAMED_ASSISTANT;
  return surface === 'voice' ? { ...identity, languages: ['en'] } : identity;
}

/** The parts of the context that depend on where the run is. */
interface ContextParts extends Pick<ToolContext, 'asker' | 'now' | 'resolve' | 'signal'> {
  /** What the asker wrote. A correction must come from these words. */
  words: readonly string[];
  /** Everything the run has read so far. */
  found(): readonly CitableItem[];
}

/** Everything the tools of this request can reach. */
export function contextFor(
  deps: AgentDeps,
  request: AgentRequest,
  { words, found, ...parts }: ContextParts,
): ToolContext {
  return {
    ...parts,
    scope: request.scope,
    ...(request.asOf === undefined ? {} : { asOf: request.asOf }),
    reader: deps.reader,
    calendar: deps.calendar ?? null,
    booking: deps.booking ?? null,
    meetings: deps.meetings === undefined ? null : { service: deps.meetings, words },
    data: deps.data ?? null,
    web:
      deps.web === undefined
        ? null
        : { service: deps.web, mayLookUp: deps.mayLookUp ?? (async () => {}), words, found },
    github: deps.github ?? null,
    githubChanges: deps.githubChanges ?? null,
    teammates: deps.teammates ?? null,
    followUps: deps.followUps === undefined ? null : { models: deps.followUps, words },
    room: request.meeting === undefined ? null : roomOf(deps, request.meeting),
    changes: memoryChanges(deps, request, words),
    askedIn: askedIn(request),
    wording: wordingFor(assistantOf(request).languages),
  };
}

const roomOf = ({ operations }: AgentDeps, { roomRef, title }: MeetingAskedIn) => ({
  ref: roomRef,
  title,
  operations,
});

/** Null where memory can't be changed. */
function memoryChanges(
  { editor }: AgentDeps,
  { origin }: AgentRequest,
  words: readonly string[],
): MemoryChanges | null {
  if (editor === undefined) return null;
  const channel = ConversationChannel.safeParse(origin).data ?? 'web';
  return { editor, words, channel };
}

/** The asker's private chat, for news that comes later. Null in a group. */
function askedIn({ origin, channelRef, scope, repliesElsewhere }: AgentRequest): ChatRef | null {
  if (scope.listenerIds !== undefined || repliesElsewhere === true) return null;
  return ChatRef.safeParse({ channel: origin, ref: channelRef }).data ?? null;
}

/** The tools this request may use. */
export function toolsetOf(deps: AgentDeps, request: AgentRequest): Toolset {
  const tools = toolsetFor(
    request.surface,
    {
      // Private means only the asker will see the answer.
      private: request.scope.listenerIds === undefined,
      askBack: request.repliesElsewhere !== true,
      changesMemory: deps.editor !== undefined,
      asksFirst: request.asksFirst === true,
      has: SERVICES.filter((service) => deps[service] !== undefined),
    },
    deps.tools ?? TOOLS,
  );
  return {
    tools,
    byName: new Map(tools.map((tool) => [tool.name, tool])),
    finishing: tools.filter(({ effect }) => effect === 'terminal').map(({ name }) => name),
    actions: new Set(tools.filter(({ effect }) => effect === 'action').map(({ name }) => name)),
  };
}
