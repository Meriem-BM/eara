import type { TranscriptInput } from '@eara/core';
import type { SeededPerson } from '@eara/db/seed';
import type { CallLog } from '@eara/prompts';
import { clearAgentRuns } from '../database/agent-runs.ts';
import type { MeetingIndex } from '../database/meetings.ts';
import type { Dataset } from '../datasets/company/dataset.ts';
import type { EvalQuestion } from '../datasets/company/questions.ts';
import type { QuestionRun } from '../scoring/metrics.ts';
import type { Evidence } from '../scoring/retrieval.ts';
import type { EvalWiring } from '../wiring.ts';
import type { EvidenceMap } from './cache.ts';
import type { EvalSession } from './prepare.ts';
import { scopeIn } from './workspace.ts';

/** One question, asked on the story day with a clean run log, and graded when asked to. */
export async function askQuestion(
  wiring: EvalWiring,
  dataset: Dataset,
  session: EvalSession,
  question: EvalQuestion,
  grade: boolean,
): Promise<{ run: QuestionRun; askCalls: CallLog[]; judgeCalls: CallLog[] }> {
  const asker = session.byName.get(question.askedBy);
  if (asker === undefined) throw new Error(`question ${question.id}: unknown asker`);
  wiring.clock.set(session.workspace.askDay);
  await clearAgentRuns(wiring.adminUrl, session.workspace.id);
  wiring.takeShownItems();
  wiring.takeAgentRun();
  const started = performance.now();
  const answer = await wiring.ask(scopeIn(session.workspace.id, asker), {
    question: question.question,
    ...(question.asOf ? { asOf: new Date(question.asOf) } : {}),
  });
  const latencyMs = Math.round(performance.now() - started);
  const shown = wiring.takeShownItems();
  const agentRun = wiring.takeAgentRun();
  const askCalls = wiring.takeModelCalls();

  const reference = question.expected.reference;
  // These questions are asked without the web, so every source is a meeting.
  const cited = answer.citations.filter((citation) => citation.type !== 'web');
  const judged =
    grade && !answer.abstained && reference !== undefined
      ? await wiring.judge.gradeAnswer({
          question: question.question,
          reference,
          answer: answer.answer,
          citations: cited.map((citation, position) => ({
            index: position,
            itemId: citation.id,
            quote: citation.quote,
          })),
          shown: shown.map((item) => ({ id: item.id, type: item.type, text: item.text })),
        })
      : null;
  const judgeCalls = wiring.takeModelCalls();
  const { index, evidenceMap } = session;
  const run: QuestionRun = {
    question,
    attended: attendedBy(asker, dataset.meetings),
    answer: answer.answer,
    abstained: answer.abstained,
    shown: shown.map((item) => ({
      id: item.id,
      type: item.type,
      meetings: index.sourceMeetings.get(item.id) ?? [],
      firstLine: item.text.split('\n')[0] ?? '',
    })),
    citedMeetings: cited.map(
      ({ source }) => (source && index.threadMeeting.get(source.threadId)) ?? 'unknown',
    ),
    latencyMs,
    evidence: evidenceMap === null ? null : evidenceOf(question, evidenceMap, index),
    judged,
    agent: agentRun,
  };
  return { run, askCalls, judgeCalls };
}

const evidenceOf = (question: EvalQuestion, map: EvidenceMap, index: MeetingIndex): Evidence[] =>
  question.expected.evidence.map((label) => {
    const recordIds = map.get(label) ?? [];
    return {
      label,
      recordIds,
      episodeIds: [...new Set(recordIds.flatMap((id) => index.recordEpisodes.get(id) ?? []))],
    };
  });

const attendedBy = (person: SeededPerson, meetings: readonly TranscriptInput[]) =>
  new Set(
    meetings
      .filter((meeting) =>
        meeting.attendees.some((attendee) => attendee.name === person.displayName),
      )
      .map((meeting) => meeting.externalId),
  );
