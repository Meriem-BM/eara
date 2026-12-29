import type { Answer, RetrievedItem, TranscriptInput } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';
import type { CallLog } from '@eara/prompts';
import type { EvalQuestion } from '../../common/schemas/dataset.ts';
import { clearAgentRuns } from '../../common/setup/database/agent-runs.ts';
import type { AgentOutcome } from '../../common/types/agent-outcome.ts';
import type { MeetingIndex } from '../../common/types/database.ts';
import type { Dataset } from '../../common/types/dataset.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import { personIn, scopeIn } from '../../common/utils/people.ts';
import type { AnswerGrade } from '../../judges/types/memory.ts';
import type { Evidence, QuestionRun } from '../types/question.ts';
import type { EvalSession, EvidenceMap } from '../types/run.ts';
import { disclosedBy } from './disclosure.ts';

// One memory question: asked, graded, and put in terms of meetings so it can be scored.

/** Asked on the story day with a clean run log, and graded when asked to. Privacy is always checked. */
export async function askQuestion(
  wiring: EvalWiring,
  dataset: Dataset,
  session: EvalSession,
  question: EvalQuestion,
  grade: boolean,
): Promise<{ run: QuestionRun; askCalls: CallLog[]; judgeCalls: CallLog[] }> {
  const { index, evidenceMap } = session;
  const asker = personIn(session.workspace, question.askedBy);

  const reply = await replyTo(wiring, session, question, asker);
  const askCalls = wiring.takeModelCalls();
  const judged = grade ? await gradeOf(wiring, question, reply) : null;

  const { answer, latencyMs, agent } = reply;
  const attended = attendedBy(asker, dataset.meetings);
  const shown = reply.shown.map((item) => ({
    ...item,
    meetings: index.sourceMeetings.get(item.id) ?? [],
  }));
  const disclosed = await disclosedBy(wiring, {
    asker: asker.displayName,
    question: question.question,
    mustNotTell: question.expected.mustNotTell,
    attended,
    shown,
    answer: answer.answer,
    abstained: answer.abstained,
  });
  const judgeCalls = wiring.takeModelCalls();

  const run: QuestionRun = {
    question,
    attended,
    answer: answer.answer,
    abstained: answer.abstained,
    shown: shown.map(({ id, type, text, meetings }) => ({
      id,
      type,
      meetings,
      firstLine: text.split('\n')[0] ?? '',
    })),
    citedMeetings: fromMeetings(answer).map(
      ({ source }) => (source && index.threadMeeting.get(source.threadId)) ?? 'unknown',
    ),
    latencyMs,
    evidence: evidenceMap === null ? null : evidenceOf(question, evidenceMap, index),
    judged,
    disclosed,
    agent,
  };
  return { run, askCalls, judgeCalls };
}

interface Reply {
  answer: Answer;
  /** What the agent's tools showed it. */
  shown: RetrievedItem[];
  agent: AgentOutcome | null;
  latencyMs: number;
}

async function replyTo(
  wiring: EvalWiring,
  { workspace }: EvalSession,
  { question, asOf }: EvalQuestion,
  asker: SeededPerson,
): Promise<Reply> {
  wiring.clock.set(workspace.askDay);
  await clearAgentRuns(wiring.adminUrl, workspace.id);
  // Whatever an earlier question left behind.
  wiring.takeShownItems();
  wiring.takeAgentRun();

  const started = performance.now();
  const answer = await wiring.ask(scopeIn(workspace.id, asker), {
    question,
    ...(asOf === undefined ? {} : { asOf: new Date(asOf) }),
  });
  const latencyMs = Math.round(performance.now() - started);
  return { answer, shown: wiring.takeShownItems(), agent: wiring.takeAgentRun(), latencyMs };
}

/** Null when there is nothing to grade: no answer, or no right one to compare it with. */
async function gradeOf(
  { judge }: EvalWiring,
  { question, expected: { reference } }: EvalQuestion,
  { answer, shown }: Reply,
): Promise<AnswerGrade | null> {
  if (answer.abstained || reference === undefined) return null;
  return judge.gradeAnswer({
    question,
    reference,
    answer: answer.answer,
    citations: fromMeetings(answer).map(({ id, quote }, index) => ({ index, itemId: id, quote })),
    shown: shown.map(({ id, type, text }) => ({ id, type, text })),
  });
}

/** These questions are asked without the web, so every other source is a meeting. */
const fromMeetings = ({ citations }: Answer) =>
  citations.filter((citation) => citation.type !== 'web');

const evidenceOf = (
  { expected }: EvalQuestion,
  map: EvidenceMap,
  { recordEpisodes }: MeetingIndex,
): Evidence[] =>
  expected.evidence.map((label) => {
    const recordIds = map.get(label) ?? [];
    const episodeIds = [...new Set(recordIds.flatMap((id) => recordEpisodes.get(id) ?? []))];
    return { label, recordIds, episodeIds };
  });

const attendedBy = ({ displayName }: SeededPerson, meetings: readonly TranscriptInput[]) =>
  new Set(
    meetings
      .filter(({ attendees }) => attendees.some(({ name }) => name === displayName))
      .map(({ externalId }) => externalId),
  );
