import { ConversationInput, InboundMessage } from '@eara/core';
import { describe, expect, it } from 'vitest';

const sara = { name: 'Sara Lindqvist', handles: [{ kind: 'telegram', value: '1001' }] };
const message = {
  externalId: '1001:7',
  sender: sara,
  at: '2026-12-01T09:00:00Z',
  text: 'I will send Ana the deck on Friday.',
};

describe('ConversationInput', () => {
  it('accepts an email thread and a telegram chat', () => {
    const email = {
      channel: 'email',
      externalId: '<root@example.test>',
      title: 'Budget review',
      audience: [
        { name: 'Sara Lindqvist', handles: [{ kind: 'email', value: 'sara@example.test' }] },
      ],
      messages: [{ ...message, externalId: '<root@example.test>' }],
    };
    const chat = {
      channel: 'telegram',
      externalId: '1001',
      title: null,
      audience: [sara],
      messages: [message],
    };
    expect(ConversationInput.parse(email).channel).toBe('email');
    expect(ConversationInput.parse(chat).title).toBeNull();
  });

  it('rejects meetings and no messages', () => {
    const chat = {
      channel: 'telegram',
      externalId: '1001',
      title: null,
      audience: [sara],
      messages: [message],
    };
    expect(ConversationInput.safeParse({ ...chat, channel: 'meeting' }).success).toBe(false);
    expect(ConversationInput.safeParse({ ...chat, messages: [] }).success).toBe(false);
  });
});

describe('InboundMessage', () => {
  it('survives a round trip through JSON, as it is stored in jsonb', () => {
    const inbound = InboundMessage.parse({
      channel: 'telegram',
      threadExternalId: '1001',
      title: 'Notes to Eara',
      audience: [sara],
      message,
    });
    expect(InboundMessage.parse(JSON.parse(JSON.stringify(inbound)))).toEqual(inbound);
  });
});
