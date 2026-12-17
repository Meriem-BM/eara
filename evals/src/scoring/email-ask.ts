/** One labelled email: whether it asks the assistant something, and what the check said. */
export interface EmailAskRun {
  id: string;
  expected: boolean;
  said: boolean;
}

export interface EmailAskScore {
  /** Of the replies it would send, the share someone asked for. */
  precision: number;
  /** Of the questions, the share it would answer. */
  recall: number;
  accuracy: number;
  unwantedReplies: string[];
  missedQuestions: string[];
}

export function scoreEmailAsk(runs: readonly EmailAskRun[]): EmailAskScore {
  const replied = runs.filter((run) => run.said);
  const questions = runs.filter((run) => run.expected);
  const unwantedReplies = replied.filter((run) => !run.expected).map((run) => run.id);
  const missedQuestions = questions.filter((run) => !run.said).map((run) => run.id);
  const share = (part: number, whole: number) => (whole === 0 ? 1 : part / whole);
  return {
    precision: share(replied.length - unwantedReplies.length, replied.length),
    recall: share(questions.length - missedQuestions.length, questions.length),
    accuracy: share(runs.filter((run) => run.said === run.expected).length, runs.length),
    unwantedReplies,
    missedQuestions,
  };
}
