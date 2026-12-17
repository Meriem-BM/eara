import { forwardingOptions } from '@channels/email/forwarding/options.ts';
import { privateReply, replyAll } from '@channels/email/mailbox/compose.ts';
import { parseInboundEmail } from '@channels/email/parse/parse.ts';
import { describe, expect, it } from 'vitest';

const EARA = { name: 'Nova', address: 'eara@fernway.test', company: 'Fernway' };

const email = () =>
  parseInboundEmail(
    Buffer.from(
      [
        'From: Sara Lindqvist <sara@fernway.test>',
        'To: Nova <eara@fernway.test>, Lina Haddad <lina@fernway.test>',
        'Cc: omar@client.test',
        'Subject: Re: Launch',
        'Date: Tue, 01 Dec 2026 09:00:00 +0000',
        'Message-ID: <m2@fernway.test>',
        'References: <m1@fernway.test>',
        '',
        'Nova, when do we launch?',
      ].join('\r\n'),
    ),
    {
      ...forwardingOptions({ ourDomain: 'in.eara.test', authservId: 'mx.eara.test' }),
      isOurs: (address) => address === EARA.address,
    },
  );

describe('replies', () => {
  it('answers everyone on the thread, in the thread, once', async () => {
    expect(replyAll(await email(), EARA, 'January 20.')).toEqual({
      from: 'Nova <eara@fernway.test>',
      to: ['sara@fernway.test', 'lina@fernway.test'],
      cc: ['omar@client.test'],
      subject: 'Re: Launch',
      text: 'January 20.\n\n— Nova, AI assistant at Fernway',
      inReplyTo: '<m2@fernway.test>',
      references: ['<m1@fernway.test>', '<m2@fernway.test>'],
      idempotencyKey: 'reply-all:<m2@fernway.test>',
    });
  });

  it('quotes a name with special characters in From', async () => {
    const sent = replyAll(await email(), { ...EARA, name: 'Nova, "the AI"' }, 'Hi.');
    expect(sent.from).toBe('"Nova, \\"the AI\\"" <eara@fernway.test>');
  });

  it('answers the asker alone, and signs every email as an AI assistant', async () => {
    expect(privateReply(await email(), EARA, 'Only for you.')).toMatchObject({
      to: ['sara@fernway.test'],
      cc: [],
      text: 'Only for you.\n\n— Nova, AI assistant at Fernway',
      idempotencyKey: 'private:<m2@fernway.test>',
    });
  });
});
