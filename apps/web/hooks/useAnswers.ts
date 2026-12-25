import { useState } from 'react';
import { type Given, problemWith, readAnswer } from '@web/components/onboarding/hire/answers.ts';
import {
  type Answers,
  type Field,
  NO_ANSWERS,
  questions,
} from '@web/components/onboarding/hire/questions.ts';

/** Where the founder is in the questions, and what they answered so far. */
export function useAnswers() {
  const [answers, setAnswers] = useState<Answers>(NO_ANSWERS);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const question = questions[step];

  const change = (field: Field, value: string) =>
    setAnswers((current) => ({ ...current, [field]: value }));

  return {
    answers,
    change,
    step,
    /** Undefined once every question is answered. */
    question,
    error,
    setError,

    /** False when the text doesn't answer the question. */
    answer: (text: string, given: Given): boolean => {
      if (question === undefined) return false;
      const value = readAnswer(question, text, given);
      if (value === null) {
        setError(problemWith(question));
        return false;
      }
      change(question.field, value);
      setStep((current) => current + 1);
      setError('');
      return true;
    },

    startOver: () => {
      setAnswers(NO_ANSWERS);
      setStep(0);
      setError('');
    },
  };
}
