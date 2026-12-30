import type { OutgoingEmail } from '@eara/core';
import { exportHandler } from '@worker/jobs/handlers/export.ts';
import { expect, it } from 'vitest';

const scope = {
  workspaceId: '00000000-0000-4000-8000-0000000000a0',
  personId: '00000000-0000-4000-8000-0000000000a1',
};
const at = new Date('2026-12-01T09:00:00Z');

const CHAT = { channel: 'telegram', ref: 'ada-chat' } as const;

/** The handler over a mail service that works or not, and a member who left and is owed theirs. */
function exporting({ owed = true, mailDown = false } = {}) {
  const outbox: OutgoingEmail[] = [];
  const told: unknown[] = [];
  const sent: Date[] = [];
  const handler = exportHandler(
    {
      assistants: { get: async () => ({ name: 'Nova', company: 'Acme' }) },
      read: {
        personalExport: async () => ({
          remembered: [{ kind: 'claim', content: 'I like tea.', since: at, current: false }],
          conversations: [],
          saidToOthers: [{ title: 'Weekly', channel: 'meeting', at, text: 'Agreed.' }],
        }),
      },
      agentLog: { allTurns: async () => [{ question: 'When is lunch?', answer: null, at }] },
      owedExports: {
        isOwed: async () => owed,
        sent: async (_: unknown, when: Date) => {
          sent.push(when);
        },
      },
      clock: { now: () => at },
    } as unknown as Parameters<typeof exportHandler>[0],
    {
      address: 'eara@acme.test',
      client: {
        send: async (email: OutgoingEmail) => {
          if (mailDown) throw new Error('down');
          outbox.push(email);
          return 'sent';
        },
      },
    } as unknown as Parameters<typeof exportHandler>[1],
    async (chat, text) => {
      told.push([chat, text]);
      return true;
    },
  );
  const job = {
    id: 'job-1',
    kind: 'personal_export' as const,
    payload: { scope, email: 'bo@acme.test', removed: true, askedIn: CHAT },
    state: {},
  };
  return {
    handler,
    job,
    outbox,
    told,
    sent,
    run: () => handler.run(job, { save: async () => {} }),
  };
}

it('emails someone who left their data, and says when the rest goes', async () => {
  const { run, outbox, sent } = exporting();
  await run();

  expect(sent).toEqual([at]);
  expect(outbox).toMatchObject([
    {
      from: 'Nova <eara@acme.test>',
      to: ['bo@acme.test'],
      cc: [],
      idempotencyKey: 'export:job-1',
    },
  ]);
  expect(outbox[0]?.text).toContain('In 30 days');
  const file = outbox[0]?.attachments?.[0]?.content;
  expect(file).toContain('2026-12-01 (claim, replaced since): I like tea.');
  expect(file).toContain('2026-12-01, Weekly (meeting)\nAgreed.');
  expect(file).toContain('You: When is lunch?\nMe: (no answer)');
});

it('sends it once: not again when it was sent already, or they came back', async () => {
  const { run, outbox } = exporting({ owed: false });
  await run();
  expect(outbox).toEqual([]);
});

it("counts as sent only when it was, and whoever asked is told when it can't be", async () => {
  const { handler, job, run, sent, told } = exporting({ mailDown: true });
  await expect(run()).rejects.toThrow('down');
  expect(sent).toEqual([]);

  await handler.giveUp?.(job);
  await handler.giveUp?.({ ...job, payload: { ...job.payload, askedIn: null } });
  expect(told).toEqual([[CHAT, expect.stringContaining("couldn't email bo@acme.test")]]);
});
