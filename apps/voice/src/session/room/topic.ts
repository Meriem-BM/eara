// "And who owns it?" can't be searched alone: it leans on the questions before it.

const REFERS_BACK =
  /^(and|but|so|then|why|how come|what about)\b|\b(it|that|this|they|them|those|these|he|she|him|his|her|their)\b/i;

/** A follow-up of a follow-up still needs the question that named the subject. */
const REMEMBERED_QUESTIONS = 3;

export function createTopic() {
  let questions: string[] = [];

  const withEarlier = (question: string) =>
    REFERS_BACK.test(question) ? [...questions, question] : [question];

  return {
    asked: (question: string): void => {
      questions = withEarlier(question).slice(-REMEMBERED_QUESTIONS);
    },

    forget: (): void => {
      questions = [];
    },

    /** The question with those it leans on, when it doesn't stand alone. */
    inFull: (question: string): string => withEarlier(question).join(' '),
  };
}
