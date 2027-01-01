import {
  type AgentLog,
  type AgentOperations,
  type ChatRef,
  type Clock,
  type Ids,
  nameKey,
  PersonHere,
  type Scope,
} from '@eara/core';
import { z } from 'zod';
import { wordingFor } from '../../wording/wording.ts';
import { liveItem } from '../citable.ts';
import { defineActionTool } from '../definition.ts';

// Anyone can type a teammate's name to join a call, so Eara asks whoever brought it if the people
// there are who they say. The yes or no comes in their own private chat, where we know who writes.
// The call waits for it, with memory closed.

const ConfirmChange = z.object({
  botId: z.string(),
  title: z.string(),
  people: z.array(PersonHere),
});

/** The call is over by then. */
const ANSWER_WITHIN_MS = 3 * 60 * 60_000;

/** Only settles the answer. Eara asks by itself, so no run is ever offered this. */
export const confirmPeopleTool = defineActionTool({
  name: 'confirm_people',
  description: 'Settles whether the people in a call are who they say.',
  input: ConfirmChange,
  change: ConfirmChange,
  surfaces: [],
  approval: 'ask',
  prepare: async (ctx, change) => ({ description: ctx.wording.whoIsHere.ask(change), change }),
  run: async (ctx, { title }, key) => ({
    receipts: [liveItem(key, ctx.wording.whoIsHere.confirmed(title))],
  }),
});

interface AskDeps {
  log: Pick<AgentLog, 'findRun' | 'startRun' | 'finishRun'>;
  operations: Pick<AgentOperations, 'get' | 'propose'>;
  clock: Clock;
  ids: Ids;
}

interface WhoIsHere extends z.infer<typeof ConfirmChange> {
  /** The operation the answer is saved on. */
  id: string;
  channel: ChatRef['channel'];
  /** Their private chat, as its channel names it to the agent. */
  channelRef: string;
  /** The company's languages, the first one first. */
  languages: readonly string[];
}

/**
 * Sends the question, then saves it as the last thing said in that chat. In that order, so a yes can't
 * answer a question that never arrived. False when it didn't.
 */
export async function askWhoIsHere(
  { log, operations, clock, ids }: AskDeps,
  scope: Scope,
  { id, channel, channelRef, languages, ...change }: WhoIsHere,
  send: (text: string) => Promise<boolean>,
): Promise<boolean> {
  if ((await operations.get(scope, id)) !== null) return true;

  const words = wordingFor(languages).whoIsHere;
  const text = words.ask(change);
  if (!(await send(text))) return false;
  const now = clock.now();
  const requestKey = `confirm_people:${id}`;
  // A job that was cut off goes on with the run it started.
  const started = await log.findRun(scope, requestKey);
  const runId = started?.id ?? ids.uuid();
  if (started === null) {
    await log.startRun(scope, {
      id: runId,
      surface: 'chat',
      origin: channel,
      channelRef,
      question: words.question(change.title),
      model: 'none',
      createdAt: now,
      requestKey,
    });
  }
  await log.finishRun(scope, runId, {
    status: 'completed',
    outcome: 'answered',
    answer: text,
    citations: [],
    steps: 0,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: null,
    latencyMs: 0,
    finishedAt: now,
  });
  await operations.propose(scope, {
    id,
    runId,
    tool: confirmPeopleTool.name,
    input: change,
    description: text,
    createdAt: now,
    expiresAt: new Date(now.getTime() + ANSWER_WITHIN_MS),
  });
  return true;
}

/**
 * The names whoever brought Eara said no to, unless they said yes to them later in that call. Their
 * own name only counts when it was the only one they were asked about.
 */
export async function turnedAwayIn(
  operations: Pick<AgentOperations, 'aboutMeeting'>,
  scope: Scope,
  botId: string,
): Promise<string[]> {
  /** By their key, since a name may be typed another way the next time. */
  const turnedAway = new Map<string, string>();
  for (const { input, status } of await operations.aboutMeeting(
    scope,
    confirmPeopleTool.name,
    botId,
  )) {
    const people = ConfirmChange.safeParse(input).data?.people ?? [];
    const others = people.filter(({ isInviter }) => !isInviter);
    for (const { name } of others.length === 0 ? people : others) {
      if (status === 'declined') turnedAway.set(nameKey(name), name);
      if (status === 'applied') turnedAway.delete(nameKey(name));
    }
  }
  return [...turnedAway.values()];
}
