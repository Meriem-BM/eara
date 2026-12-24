import { createResendClient, receivedEmailId } from '@channels/email/resend.ts';
import { describe, expect, it } from 'vitest';

// Resend, faked at fetch: what we ask it, and what we make of its answers.

const RAW = 'From: Sara <sara@fernway.test>\r\n\r\nHello';

function fakeFetch(respond: (url: string, init: RequestInit) => Response) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetch = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return respond(url, init);
  };
  return { fetch, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const header = (init: RequestInit, name: string) => new Headers(init.headers).get(name);

describe('the Resend client', () => {
  it('fetches a received email and its raw message', async () => {
    const { fetch, calls } = fakeFetch((url) =>
      url === 'https://files.resend.test/raw.eml'
        ? new Response(RAW)
        : json({
            id: 'em_1',
            raw: {
              download_url: 'https://files.resend.test/raw.eml',
              expires_at: '2026-12-14T10:00:00Z',
            },
            authentication: { spf: 'pass', dkim: 'pass', dmarc: 'pass' },
            to: ['Sara <sara@fernway.test>'],
            cc: [],
            bcc: ['Nova <eara@fernway.test>'],
            received_for: ['Eara@Fernway.test'],
          }),
    );
    const resend = createResendClient({ apiKey: 're_test', fetch });

    const email = await resend.receivedEmail('em_1');

    expect(email).toEqual({
      raw: Buffer.from(RAW),
      dmarcPass: true,
      recipients: ['eara@fernway.test', 'sara@fernway.test'],
    });
    expect(calls[0]?.url).toBe('https://api.resend.com/emails/receiving/em_1');
    expect(header(calls[0]?.init ?? {}, 'authorization')).toBe('Bearer re_test');
    expect(header(calls[0]?.init ?? {}, 'user-agent')).toMatch(/^eara\//);
    // The download is a signed URL: our key never goes to it.
    expect(header(calls[1]?.init ?? {}, 'authorization')).toBeNull();
  });

  it('sends a reply in its thread, once per idempotency key', async () => {
    const { fetch, calls } = fakeFetch(() => json({ id: 'sent_1' }));
    const resend = createResendClient({ apiKey: 're_test', fetch });

    const sent = await resend.send({
      from: 'Nova <eara@fernway.test>',
      to: ['sara@fernway.test'],
      cc: ['lina@fernway.test'],
      subject: 'Re: Launch',
      text: 'January 20.',
      inReplyTo: '<m2@fernway.test>',
      references: ['<m1@fernway.test>', '<m2@fernway.test>'],
      idempotencyKey: 'reply:<m2@fernway.test>',
      attachments: [{ filename: 'notes.txt', content: 'Café' }],
    });

    expect(sent).toBe('sent');
    const call = calls[0];
    expect(call?.url).toBe('https://api.resend.com/emails');
    expect(header(call?.init ?? {}, 'idempotency-key')).toBe('reply:<m2@fernway.test>');
    expect(JSON.parse(String(call?.init.body))).toEqual({
      from: 'Nova <eara@fernway.test>',
      to: ['sara@fernway.test'],
      cc: ['lina@fernway.test'],
      subject: 'Re: Launch',
      text: 'January 20.',
      attachments: [{ filename: 'notes.txt', content: 'Q2Fmw6k=' }],
      headers: {
        'In-Reply-To': '<m2@fernway.test>',
        References: '<m1@fernway.test> <m2@fernway.test>',
      },
    });
  });

  it('takes a key already used for another body as sent: a retry wrote it again', async () => {
    const { fetch, calls } = fakeFetch(() =>
      json({ name: 'invalid_idempotent_request', message: 'used' }, 409),
    );
    const resend = createResendClient({ apiKey: 're_test', fetch, sleep: async () => {} });
    const email = {
      from: 'Nova <eara@fernway.test>',
      to: ['sara@fernway.test'],
      cc: [],
      subject: 'Re: Launch',
      text: 'January 20.',
      inReplyTo: null,
      references: [],
      idempotencyKey: 'reply-all:<m2@fernway.test>',
    };
    expect(await resend.send(email)).toBe('already_sent');
    expect(calls).toHaveLength(1);
  });

  it('turns a refusal into channel_unavailable without the body', async () => {
    const { fetch } = fakeFetch(() =>
      json({ name: 'daily_quota_exceeded', message: 'secret text' }, 429),
    );
    const resend = createResendClient({ apiKey: 're_test', fetch });

    const refused = resend.receivedEmail('em_1');

    await expect(refused).rejects.toMatchObject({ code: 'channel_unavailable' });
    await expect(refused).rejects.toThrow(/daily_quota_exceeded/);
    await expect(refused).rejects.not.toThrow(/secret text/);
  });
});

describe('receivedEmailId', () => {
  it('reads the email id of an email.received event, and nothing else', () => {
    expect(
      receivedEmailId({ type: 'email.received', created_at: 'x', data: { email_id: 'em_1' } }),
    ).toBe('em_1');
    expect(receivedEmailId({ type: 'email.sent', data: { email_id: 'em_1' } })).toBeNull();
    expect(receivedEmailId('nonsense')).toBeNull();
  });
});
