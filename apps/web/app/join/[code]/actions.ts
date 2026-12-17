'use server';

import { JoinBody, WorkspaceCreated } from '@eara/core';
import { redirect } from 'next/navigation';
import { api } from '../../../lib/api.ts';
import { messageFor } from '../../../lib/messages.ts';

export interface JoinState {
  error: string | null;
}

/** Joins the company behind the invite, then home. */
export async function join(_: JoinState, form: FormData): Promise<JoinState> {
  const code = String(form.get('code') ?? '');
  const parsed = JoinBody.safeParse({ yourName: String(form.get('yourName') ?? '') });
  if (!parsed.success || code === '') return { error: 'Write your name first.' };
  try {
    await api(WorkspaceCreated, `/join/${encodeURIComponent(code)}`, {
      method: 'POST',
      body: parsed.data,
    });
  } catch (error) {
    return {
      error: messageFor(error, {
        not_found: 'This invite link has expired or was reset. Ask for a new one.',
      }),
    };
  }
  redirect('/home');
}
