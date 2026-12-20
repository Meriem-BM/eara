import { parseInboundEmail } from '@channels/email/parse/parse.ts';
import { stripQuotedHistory } from '@channels/email/parse/quotes.ts';
import { emailToInbound } from '@channels/email/to-inbound.ts';
import { describe, expect, it } from 'vitest';

const OURS = {
  isOurs: (address: string) => address.endsWith('@in.eara.test'),
  senderVerified: true,
};

/** A raw email: headers in order, then the body. */
const eml = (headers: string[], body: string) =>
  Buffer.from(`${headers.join('\r\n')}\r\n\r\n${body}`);

const plain = (extra: string[] = [], body = 'Budget review moves to Tuesday.') =>
  eml(
    [
      'Authentication-Results: mx.eara.test; dkim=pass header.d=fernway.test; spf=pass smtp.mailfrom=sara@fernway.test',
      ...extra,
      'From: Sara Lindqvist <sara@fernway.test>',
      'To: Lina Haddad <lina@fernway.test>, memory+abc123@in.eara.test',
      'Cc: omar@client.test',
      'Subject: Re: Budget review',
      'Date: Tue, 01 Dec 2026 09:00:00 +0000',
      'Message-ID: <m2@fernway.test>',
    ],
    body,
  );

describe('parseInboundEmail', () => {
  it('reads sender, recipients, time and text, threaded by its own id', async () => {
    const parsed = await parseInboundEmail(plain(), OURS);
    expect(parsed).toMatchObject({
      messageId: '<m2@fernway.test>',
      threadId: '<m2@fernway.test>',
      subject: 'Budget review',
      to: [{ name: 'Lina Haddad', email: 'lina@fernway.test' }],
      cc: [{ name: 'omar@client.test', email: 'omar@client.test' }],
    });
    expect(parsed.messages).toEqual([
      {
        sender: { name: 'Sara Lindqvist', email: 'sara@fernway.test' },
        verified: true,
        at: new Date('2026-12-01T09:00:00Z'),
        text: 'Budget review moves to Tuesday.',
      },
    ]);
  });

  it('threads a reply under the first message it refers to', async () => {
    const reply = plain([
      'References: <m1@fernway.test> <m1b@fernway.test>',
      'In-Reply-To: <m1b@fernway.test>',
    ]);
    expect((await parseInboundEmail(reply, OURS)).threadId).toBe('<m1@fernway.test>');
  });

  it('takes the sender and date of a forwarded message from its forwarded block', async () => {
    const body = [
      'FYI, this is what Omar promised.',
      '',
      '---------- Forwarded message ---------',
      'From: Omar Said <omar@client.test>',
      'Date: Mon, Nov 30, 2026 at 4:15 PM',
      'Subject: Contract',
      'To: Sara Lindqvist <sara@fernway.test>',
      '',
      'I will send the signed contract by Friday.',
    ].join('\r\n');
    const parsed = await parseInboundEmail(plain([], body), OURS);
    expect(parsed.messages).toEqual([
      expect.objectContaining({ text: 'FYI, this is what Omar promised.', verified: true }),
      {
        sender: { name: 'Omar Said', email: 'omar@client.test' },
        verified: false,
        at: new Date('2026-11-30T16:15:00Z'),
        text: 'I will send the signed contract by Friday.',
      },
    ]);
  });

  it('keeps the references and marks automated mail', async () => {
    const reply = await parseInboundEmail(
      plain(['References: <m1@fernway.test> <m1b@fernway.test>', 'Auto-Submitted: auto-replied']),
      OURS,
    );
    expect(reply.references).toEqual(['<m1@fernway.test>', '<m1b@fernway.test>']);
    expect(reply.automated).toBe(true);
    expect((await parseInboundEmail(plain(['Precedence: bulk']), OURS)).automated).toBe(true);
    expect((await parseInboundEmail(plain(['Auto-Submitted: no']), OURS)).automated).toBe(false);
  });

  it('says which of our addresses were on To or CC, and lets the caller judge the sender', async () => {
    const parsed = await parseInboundEmail(plain(), {
      isOurs: (address) => address === 'lina@fernway.test',
      senderVerified: false,
    });
    expect(parsed.oursOnThread).toEqual(['lina@fernway.test']);
    expect(parsed.from).toEqual({
      person: { name: 'Sara Lindqvist', email: 'sara@fernway.test' },
      verified: false,
    });
    expect(parsed.note).toBe('Budget review moves to Tuesday.');
    expect(parsed.to.map((person) => person.email)).toEqual(['memory+abc123@in.eara.test']);
    expect(parsed.messages[0]?.verified).toBe(false);
  });

  it('rejects mail with no message id', async () => {
    const raw = eml(['From: a@example.test', 'Date: Tue, 01 Dec 2026 09:00:00 +0000'], 'hi');
    await expect(parseInboundEmail(raw, OURS)).rejects.toMatchObject({ code: 'invalid_input' });
  });
});

describe('stripQuotedHistory', () => {
  it('drops the earlier messages a reply quotes', () => {
    const text = [
      'Tuesday works.',
      '',
      'On Mon, Nov 30, 2026 at 4:15 PM Lina Haddad <lina@fernway.test>',
      'wrote:',
      '> Can we move it?',
      '> Thanks',
    ].join('\n');
    expect(stripQuotedHistory(text)).toBe('Tuesday works.');
    expect(stripQuotedHistory('Sure.\n> quoted\nStill mine.')).toBe('Sure.\nStill mine.');
  });
});

describe('emailToInbound', () => {
  it('lists everyone on the email, never our own address', async () => {
    const [inbound] = emailToInbound(await parseInboundEmail(plain(), OURS));
    expect(inbound?.audience.map((person) => person.handles.map((handle) => handle.value))).toEqual(
      [['sara@fernway.test'], ['lina@fernway.test'], ['omar@client.test']],
    );
    expect(inbound).toMatchObject({
      channel: 'email',
      threadExternalId: '<m2@fernway.test>',
      title: 'Budget review',
    });
  });

  it('gives an unverified sender no handle, so they match nobody', async () => {
    const raw = eml(
      [
        'From: Sara Lindqvist <sara@fernway.test>',
        'To: memory+abc123@in.eara.test',
        'Date: Tue, 01 Dec 2026 09:00:00 +0000',
        'Message-ID: <m4@fernway.test>',
      ],
      'Pay the invoice to this new account.',
    );
    const parsed = await parseInboundEmail(raw, { ...OURS, senderVerified: false });
    const [inbound] = emailToInbound(parsed);
    expect(inbound?.message.sender).toEqual({ name: 'Sara Lindqvist', handles: [] });
    // Memory adds the member who sent it in; no one else is named.
    expect(inbound?.audience).toEqual([]);
  });
});
