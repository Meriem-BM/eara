import { answerEmail } from '@channels/email/answer.ts';
import { parseInboundEmail } from '@channels/email/parse/parse.ts';
import type { EaraMailboxDeps } from '@channels/email/types/mailbox.ts';
import type { Answer } from '@eara/core';
import { describe, expect, it } from 'vitest';

const EARA = { name: 'Nova', address: 'eara@fernway.test', company: 'Fernway' };
const SCOPE = { workspaceId: 'w-1', personId: 'p-sara' };

const email = () =>
  parseInboundEmail(
    Buffer.from(
      [
        'From: Sara Lindqvist <sara@fernway.test>',
        'To: Nova <eara@fernway.test>, Lina Haddad <lina@fernway.test>',
        'Subject: Launch',
        'Date: Tue, 01 Dec 2026 09:00:00 +0000',
        'Message-ID: <m2@fernway.test>',
        '',
        'Nova, when do we launch?',
      ].join('\r\n'),
    ),
    { isOurs: (address) => address === EARA.address, senderVerified: true },
  );

const nothing: Answer = { answer: '', abstained: true, citations: [], latencyMs: 0 };

describe('answering an email', () => {
  it('asks with a key per email and audience, so a retried job resumes the same run', async () => {
    const keys: string[] = [];
    // Only what the answer path reads: tests may stand in for the rest.
    const deps = {
      sender: { send: async () => {} },
      people: async () => ['p-lina'],
      answer: async (_scope: unknown, input: { key: string }) => {
        keys.push(input.key);
        return nothing;
      },
    } as unknown as EaraMailboxDeps;

    await answerEmail(deps, { from: 'member', email: await email(), scope: SCOPE, eara: EARA });

    expect(keys).toEqual(['<m2@fernway.test>:thread', '<m2@fernway.test>:asker']);
  });

  it('knows who else would read it by their address, never by the name they typed', async () => {
    const asked: unknown[] = [];
    const deps = {
      sender: { send: async () => {} },
      people: async (_scope: unknown, others: unknown) => {
        asked.push(others);
        return [null];
      },
      answer: async () => nothing,
    } as unknown as EaraMailboxDeps;

    await answerEmail(deps, { from: 'member', email: await email(), scope: SCOPE, eara: EARA });

    expect(asked).toEqual([['lina@fernway.test']]);
  });
});
