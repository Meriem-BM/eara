'use server';

import { InterviewAnswer, InterviewStatus } from '@eara/core';
import { redirect } from 'next/navigation';
import { ApiError, api } from '../../../lib/api.ts';
import { requireMembership } from '../../../lib/membership.ts';
import { messageFor } from '../../../lib/messages.ts';

export interface AnswerState {
  error: string | null;
}

/** One answer; then the page shows the next question. */
export async function answer(_: AnswerState, form: FormData): Promise<AnswerState> {
  const { workspaceId } = await requireMembership();
  const parsed = InterviewAnswer.safeParse({
    step: Number(form.get('step')),
    text: String(form.get('text') ?? ''),
  });
  if (!parsed.success) return { error: 'Write an answer first, or skip for now.' };
  try {
    await api(InterviewStatus, '/interview/answer', {
      method: 'POST',
      workspaceId,
      body: parsed.data,
    });
  } catch (error) {
    // Already answered (a double click, another tab): show where the interview is now.
    if (!(error instanceof ApiError && error.code === 'conflict')) {
      return { error: messageFor(error) };
    }
  }
  redirect('/start/interview');
}
