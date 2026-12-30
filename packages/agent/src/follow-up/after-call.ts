import type { AgentLog, Clock, Ids, Scope } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { wordingFor } from '../wording/wording.ts';
import { FOLLOW_UP, followUpOn } from './follow-up.ts';
import type { FollowUp, FollowUpModels } from './types/follow-up.ts';

// The follow-up Eara writes by itself once a call is over. It is logged like an answer, so the
// person can say "shorter" in any chat, and a retried job sends the same one.

export interface AfterCallDeps {
  reader: Pick<MemoryReader, 'callsWithGuests' | 'callTranscript' | 'member'>;
  log: Pick<AgentLog, 'lastAnswerUsing' | 'findRun' | 'startRun' | 'addSteps' | 'finishRun'>;
  clock: Clock;
  ids: Ids;
  followUps: FollowUpModels;
}

interface CallOver {
  /** Whoever sent Eara to the call. */
  scope: Scope;
  threadId: string;
  /** The company's languages, the first one first. */
  languages: readonly string[];
}

export interface FollowUpMessage {
  subject: string;
  text: string;
  /** An email says where to ask for another one. */
  emailText: string;
}

/** Null when nobody from outside spoke, or when it isn't this person's call to follow up on. */
export async function followUpAfter(
  deps: AfterCallDeps,
  { scope, threadId, languages }: CallOver,
): Promise<FollowUpMessage | null> {
  const calls = await deps.reader.callsWithGuests(scope);
  const call = calls.find((each) => each.threadId === threadId);
  if (call === undefined || !call.askerSpoke) return null;

  const wording = wordingFor(languages).followUp;
  const to = call.guests.join(', ');
  const message = (text: string): FollowUpMessage => ({
    subject: wording.subject(to),
    text: `${text}\n\n${wording.changeHere}`,
    emailText: `${text}\n\n${wording.changeInChat}`,
  });

  const requestKey = `follow_up:${threadId}`;
  const saved = await deps.log.findRun(scope, requestKey);
  if (saved?.answer) return message(saved.answer);

  const startedAt = deps.clock.now();
  let costUsd: number | null = null;
  const followUp = await followUpOn(deps, {
    scope,
    sender: (await deps.reader.member(scope)).displayName,
    call,
    askerWords: [],
    wording,
    onCost: (cost) => {
      costUsd = (costUsd ?? 0) + cost;
    },
  });
  if (followUp === null) return null;

  const question = wording.asked(to, call.title);
  await keep(deps, scope, { requestKey, question, followUp, startedAt, costUsd });
  return message(followUp.text);
}

interface Written {
  requestKey: string;
  /** What the person would have asked for it. */
  question: string;
  followUp: FollowUp;
  startedAt: Date;
  costUsd: number | null;
}

/** Keeps it as an answer to that person. */
async function keep(
  { log, clock, ids, followUps }: AfterCallDeps,
  scope: Scope,
  { requestKey, question, followUp, startedAt, costUsd }: Written,
): Promise<void> {
  const id = ids.uuid();
  const finishedAt = clock.now();
  const latencyMs = finishedAt.getTime() - startedAt.getTime();
  const noTokens = { inputTokens: 0, outputTokens: 0 };

  await log.startRun(scope, {
    id,
    surface: 'chat',
    origin: 'follow_up',
    channelRef: null,
    question,
    model: followUps.writer.version,
    createdAt: startedAt,
    requestKey,
  });
  await log.addSteps(scope, id, [
    {
      index: 0,
      kind: 'tool',
      tool: FOLLOW_UP,
      input: null,
      receiptIds: followUp.episodeIds,
      errorCode: null,
      latencyMs,
      ...noTokens,
    },
  ]);
  await log.finishRun(scope, id, {
    status: 'completed',
    outcome: 'answered',
    answer: followUp.text,
    citations: [],
    steps: 0,
    costUsd,
    latencyMs,
    finishedAt,
    ...noTokens,
  });
}
