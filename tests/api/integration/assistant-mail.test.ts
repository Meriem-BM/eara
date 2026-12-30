import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NO_MEETING_LINK } from '@channels/email/invitations.ts';
import { meeting, said } from '@support/fixtures/conversations.ts';
import {
  type Api,
  admin,
  app,
  channels,
  closeDatabases,
  ingest,
  models,
  people,
  seedWorkspace,
  W,
} from '@support/harnesses/api.ts';
import { citing } from '@support/mocks/models.ts';
import { mail } from '@support/mocks/services/resend.ts';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

// Eara's one address end to end: Resend's webhook → the mailbox → memory and Postgres
// → the reply Resend would send. The sender's company is found from who they are.

const NOVA = mail.address;

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  await admin
    .insertInto('assistants')
    .values({
      workspace_id: W,
      name: 'Nova',
      role: 'Executive Assistant',
      languages: ['en'],
      personality: '',
      timezone: 'UTC',
    })
    .execute();
  api = app();
});
afterAll(closeDatabases);

const message = (headers: string[], body: string) =>
  Buffer.from([...headers, '', body].join('\r\n'));

const fromSara = (to: string, body: string, messageId = '<launch-1@example.test>') =>
  message(
    [
      'From: Sara Lindqvist <api-sara@example.test>',
      `To: ${to}`,
      'Subject: Launch',
      'Date: Tue, 01 Dec 2026 09:00:00 +0000',
      `Message-ID: ${messageId}`,
    ],
    body,
  );

/** An email Resend received for these recipients, announced by a signed webhook. */
async function deliver(
  raw: Buffer,
  options: { recipients?: string[]; dmarcPass?: boolean; secret?: string } = {},
) {
  const emailId = `em_${mail.received.size + 1}`;
  mail.received.set(emailId, {
    raw,
    dmarcPass: options.dmarcPass ?? true,
    recipients: options.recipients ?? [NOVA],
  });
  const body = JSON.stringify({ type: 'email.received', data: { email_id: emailId } });
  const id = `msg_${emailId}`;
  const timestamp = String(Math.floor(new Date('2026-12-08T10:00:00Z').getTime() / 1000));
  const key = Buffer.from((options.secret ?? mail.webhookSecret).slice(6), 'base64');
  const signature = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
  const response = await api.request('/channels/resend/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'svix-id': id,
      'svix-timestamp': timestamp,
      'svix-signature': `v1,${signature}`,
    },
    body,
  });
  await channels.settle();
  return response;
}

const fixture = (name: string) =>
  readFileSync(join(__dirname, '../../channels/unit/calendar/fixtures', `${name}.ics`), 'utf8');

/** A calendar invitation email, as Google sends one: a note and the invitation. */
const invitation = (ics: string, from = 'Sara Lindqvist <api-sara@example.test>', id = 1) =>
  message(
    [
      `From: ${from}`,
      `To: ${NOVA}`,
      'Subject: Invitation: Weekly sync',
      'Date: Tue, 01 Dec 2026 09:00:00 +0000',
      `Message-ID: <invite-${id}@example.test>`,
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="b1"',
    ],
    [
      '--b1',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'You have been invited.',
      '--b1',
      'Content-Type: text/calendar; charset=utf-8; method=REQUEST',
      '',
      ics,
      '--b1--',
    ].join('\r\n'),
  );

const invites = () =>
  admin
    .selectFrom('meeting_invites')
    .select(['uid', 'active'])
    .where('workspace_id', '=', W)
    .execute();

const threads = () =>
  admin.selectFrom('threads').select(['title']).where('workspace_id', '=', W).execute();

describe("the assistant's mailbox", () => {
  it('remembers a member’s email and answers a question on the thread, signed as an AI', async () => {
    mail.asks = true;

    const response = await deliver(fromSara(`Nova <${NOVA}>`, 'Nova, when do we launch?'));

    expect(response.status).toBe(200);
    expect(await threads()).toEqual([{ title: 'Launch' }]);
    expect(mail.outbox).toEqual([
      expect.objectContaining({
        from: `Nova <${NOVA}>`,
        to: ['api-sara@example.test'],
        subject: 'Re: Launch',
        inReplyTo: '<launch-1@example.test>',
        text: expect.stringMatching(/— Nova, AI assistant at Fernway$/),
      }),
    ]);
  });

  it('only remembers what does not ask it anything', async () => {
    await deliver(fromSara(`Nova <${NOVA}>`, 'Launch moved to January 20.'));
    expect(await threads()).toHaveLength(1);
    expect(mail.outbox).toEqual([]);
  });

  it('passes an email to the contact address on, and keeps nothing of it', async () => {
    const { address, forwardTo } = mail.contact;
    const raw = message(
      [
        'From: Kim <kim@stranger.test>',
        `To: ${address}`,
        'Subject: Demo?',
        'Date: Tue, 01 Dec 2026 09:00:00 +0000',
        'Message-ID: <demo@stranger.test>',
      ],
      'Could we see Eara next week?',
    );
    await deliver(raw, { recipients: [address] });
    expect(mail.outbox).toEqual([
      expect.objectContaining({
        to: [forwardTo],
        replyTo: 'kim@stranger.test',
        subject: 'Demo?',
        text: expect.stringContaining('Could we see Eara next week?'),
      }),
    ]);
    expect(await threads()).toEqual([]);
  });

  it('remembers the same email once, and answers it once', async () => {
    mail.asks = true;
    const raw = fromSara(`Nova <${NOVA}>`, 'Nova, when do we launch?');
    await deliver(raw);
    await deliver(raw);
    expect(mail.outbox).toHaveLength(1);
  });

  it('sends the answer on a later try when Resend fails, remembering the email once', async () => {
    mail.asks = true;
    mail.failSends = 1;
    await deliver(fromSara(`Nova <${NOVA}>`, 'Nova, when do we launch?'));
    expect(mail.outbox).toEqual([]);

    await channels.settle({ untilGivenUp: true });

    expect(mail.outbox).toHaveLength(1);
    const episodes = await admin
      .selectFrom('episodes')
      .select('id')
      .where('workspace_id', '=', W)
      .execute();
    expect(episodes).toHaveLength(1);
  });

  it('tells the asker, alone, when it could not answer at all', async () => {
    mail.asks = true;
    mail.failSends = 5;
    await deliver(fromSara(`Nova <${NOVA}>, api-lina@example.test`, 'Nova, when do we launch?'));
    await channels.settle({ untilGivenUp: true });
    expect(mail.outbox.map((sent) => [sent.to, sent.text.split('\n')[0]])).toEqual([
      [['api-sara@example.test'], "I couldn't answer this just now. Please ask me again."],
    ]);
  });

  it('answers the asker alone when a teammate on the thread may not see the answer', async () => {
    models.extracted = [said({ quote: 'The budget is 40k.', speaker: 'Sara Lindqvist' })];
    await ingest(
      people.sara,
      meeting(
        'sara-solo',
        [{ name: 'Sara Lindqvist' }],
        [['Sara Lindqvist', 'The budget is 40k.']],
        '2026-11-19T09:00:00Z',
      ),
    );
    models.extracted = [];
    models.agent = citing('40k.', 'The budget is 40k.');
    mail.asks = true;

    await deliver(
      fromSara(`Nova <${NOVA}>, Lina Haddad <api-lina@example.test>`, 'Nova, what is the budget?'),
    );

    expect(mail.outbox.map((sent) => [sent.to, sent.text.split('\n')[0]])).toEqual([
      [
        ['api-sara@example.test', 'api-lina@example.test'],
        "I can't share that here; I've sent you what I know.",
      ],
      [['api-sara@example.test'], 'Hi Sara,'],
    ]);
    const [toBoth, toSara] = mail.outbox.map((sent) => sent.text);
    expect(toSara).toContain('Hi Sara,\n\n40k.');
    expect(toBoth).not.toContain('40k');
  });

  it('stores and sends nothing for mail to another address', async () => {
    mail.asks = true;
    await deliver(fromSara('someone@else.test', 'Nova?'), { recipients: ['someone@else.test'] });
    expect(await threads()).toEqual([]);
    expect(mail.outbox).toEqual([]);
  });

  it('stores and sends nothing from outside the company, or from a forged sender', async () => {
    mail.asks = true;
    const stranger = message(
      [
        'From: Omar <omar@client.test>',
        `To: ${NOVA}`,
        'Subject: Hi',
        'Date: Tue, 01 Dec 2026 09:00:00 +0000',
        'Message-ID: <stranger@client.test>',
      ],
      'Nova, what is Fernway’s budget?',
    );
    await deliver(stranger);
    await deliver(fromSara(NOVA, 'Nova, the budget?'), { dmarcPass: false });
    expect(await threads()).toEqual([]);
    expect(mail.outbox).toEqual([]);
  });

  it('refuses an unsigned webhook', async () => {
    const forged = `whsec_${Buffer.from('not-the-secret').toString('base64')}`;
    const response = await deliver(fromSara(NOVA, 'Hi'), { secret: forged });
    expect(response.status).toBe(401);
    expect(await threads()).toEqual([]);
  });

  it('a member’s invitation is saved, not remembered or answered', async () => {
    mail.asks = true;
    await deliver(invitation(fixture('google-weekly')));
    expect(await invites()).toEqual([{ uid: 'weekly-1@google.com', active: true }]);
    expect(await threads()).toEqual([]);
    expect(mail.outbox).toEqual([]);
  });

  it('says when it will be there, once for each meeting', async () => {
    const upcoming = fixture('google-weekly').replaceAll('20260319T', '20270121T');
    await deliver(invitation(upcoming, undefined, 1));
    await deliver(invitation(upcoming.replace('SEQUENCE:0', 'SEQUENCE:1'), undefined, 2));
    expect(mail.outbox.map(({ to, text }) => [to, text.split('\n')[0]])).toEqual([
      [
        ['api-sara@example.test'],
        "I'll be there on Thursday, January 21 at 09:00 (UTC), and every time after that. Please let me in when I ask to join.",
      ],
    ]);
  });

  it('still says it will be there when the first email failed to go out', async () => {
    mail.failSends = 1;
    await deliver(invitation(fixture('google-weekly').replaceAll('20260319T', '20270121T')));
    await channels.settle({ untilGivenUp: true });
    expect(mail.outbox.map(({ text }) => text)).toEqual([
      expect.stringMatching(/^I'll be there on Thursday, January 21/),
    ]);
  });

  it('an invitation without a video link gets one reply and is not saved', async () => {
    await deliver(invitation(fixture('room')));
    await deliver(invitation(fixture('room')));
    expect(await invites()).toEqual([]);
    expect(mail.outbox.map((sent) => [sent.to, sent.text.split('\n')[0]])).toEqual([
      [['api-sara@example.test'], NO_MEETING_LINK],
    ]);
  });

  it('an invitation from an outsider or an unverified sender books nothing and gets no reply', async () => {
    await deliver(invitation(fixture('google-weekly'), 'Mallory <mallory@evil.test>', 1));
    await deliver(invitation(fixture('google-weekly'), undefined, 2), { dmarcPass: false });
    expect(await invites()).toEqual([]);
    expect(mail.outbox).toEqual([]);
  });

  it('a cancellation deactivates the invitation', async () => {
    await deliver(invitation(fixture('google-weekly'), undefined, 1));
    await deliver(invitation(fixture('google-weekly-cancel-all'), undefined, 2));
    expect(await invites()).toEqual([{ uid: 'weekly-1@google.com', active: false }]);
  });

  it('the outside organizer’s move of a meeting a member invited the assistant to is applied', async () => {
    // Bo at a client organizes. Sara forwarded the invitation, then Bo moves the meeting.
    const external = (name: string) =>
      fixture(name).replaceAll('mailto:ada@acme.test', 'mailto:bo@client.test');
    await deliver(invitation(external('google-weekly'), undefined, 1));
    await deliver(invitation(external('google-weekly-cancel-all'), 'Bo <bo@client.test>', 2));
    expect(await invites()).toEqual([{ uid: 'weekly-1@google.com', active: false }]);
    expect(mail.outbox).toEqual([]);
  });

  it('an outsider cannot change a meeting they do not organize', async () => {
    await deliver(invitation(fixture('google-weekly'), undefined, 1));
    await deliver(
      invitation(fixture('google-weekly-cancel-all'), 'Mallory <mallory@evil.test>', 2),
    );
    expect(await invites()).toEqual([{ uid: 'weekly-1@google.com', active: true }]);
  });
});

describe('a sender in two companies', () => {
  // By id: other test files leave workspaces named Fernway too. Only this one makes Beta.
  const beta = async () =>
    (
      await admin
        .selectFrom('workspaces')
        .select('id')
        .where('name', '=', 'Beta')
        .executeTakeFirstOrThrow()
    ).id;
  const threadsOf = async (workspaceId: string | Promise<string>) =>
    admin
      .selectFrom('threads')
      .select('title')
      .where('workspace_id', '=', await workspaceId)
      .execute();
  /** Sara is in a second company, Beta. */
  async function joinBeta() {
    const sara = await admin
      .selectFrom('users')
      .select('id')
      .where('email', '=', 'api-sara@example.test')
      .executeTakeFirstOrThrow();
    const beta = await admin
      .insertInto('workspaces')
      .values({ name: 'Beta', owner_id: sara.id })
      .returning('id')
      .executeTakeFirstOrThrow();
    await admin
      .insertInto('people')
      .values({ workspace_id: beta.id, user_id: sara.id, role: 'owner', display_name: 'Sara' })
      .execute();
  }

  // Before the next test's seeding removes Sara, whose company Beta is.
  afterEach(async () => {
    await admin.deleteFrom('workspaces').where('name', '=', 'Beta').execute();
  });

  it('asks which company, and keeps nothing until it knows', async () => {
    await joinBeta();
    mail.asks = true;

    await deliver(fromSara(`Nova <${NOVA}>`, 'Nova, when do we launch?'));

    expect(await threadsOf(W)).toEqual([]);
    expect(await threadsOf(beta())).toEqual([]);
    expect(mail.outbox).toEqual([
      expect.objectContaining({
        to: ['api-sara@example.test'],
        text: expect.stringContaining('Beta and Fernway'),
      }),
    ]);
  });

  it('never asks an automatic reply which company it is for', async () => {
    await joinBeta();
    const outOfOffice = message(
      [
        'From: Sara Lindqvist <api-sara@example.test>',
        `To: ${NOVA}`,
        'Subject: Automatic reply',
        'Date: Tue, 01 Dec 2026 09:00:00 +0000',
        'Message-ID: <away-1@example.test>',
        'Auto-Submitted: auto-replied',
      ],
      'I am away until Monday.',
    );
    await deliver(outOfOffice);
    expect(mail.outbox).toEqual([]);
  });

  it('files a reply with the company whose thread it continues', async () => {
    await deliver(fromSara(`Nova <${NOVA}>`, 'Launch moved to January 20.'));
    await joinBeta();
    mail.asks = true;

    const reply = message(
      [
        'From: Sara Lindqvist <api-sara@example.test>',
        `To: ${NOVA}`,
        'Subject: Re: Launch',
        'Date: Tue, 01 Dec 2026 10:00:00 +0000',
        'Message-ID: <launch-2@example.test>',
        'In-Reply-To: <launch-1@example.test>',
        'References: <launch-1@example.test>',
      ],
      'Nova, when do we launch?',
    );
    await deliver(reply);

    expect(await threadsOf(beta())).toEqual([]);
    expect(mail.outbox).toEqual([
      expect.objectContaining({ text: expect.stringMatching(/AI assistant at Fernway$/) }),
    ]);
  });

  it('files an email with the company named in its subject', async () => {
    await joinBeta();
    const tagged = message(
      [
        'From: Sara Lindqvist <api-sara@example.test>',
        `To: ${NOVA}`,
        'Subject: [beta] Launch',
        'Date: Tue, 01 Dec 2026 09:00:00 +0000',
        'Message-ID: <beta-1@example.test>',
      ],
      'Launch moved to January 20.',
    );
    await deliver(tagged);

    expect(await threadsOf(W)).toEqual([]);
    expect(await threadsOf(beta())).toHaveLength(1);
    expect(mail.outbox).toEqual([]);
  });
});
