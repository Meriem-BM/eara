import { signLinkCode, verifyLinkCode } from '@channels/common/link-code.ts';
import { INTERVIEW } from '@channels/onboarding/constants/questions.ts';
import { answeredInterview, startInterview } from '@channels/onboarding/interview.ts';
import { createTelegramClient } from '@channels/telegram/client.ts';
import { classifyUpdate } from '@channels/telegram/events.ts';
import { TelegramUpdate } from '@channels/telegram/update.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

const BOT = 'EaraBot';
const sara = {
  id: 1001,
  is_bot: false,
  first_name: 'Sara',
  last_name: 'Lindqvist',
  username: 'sara',
};
const dm = { id: 1001, type: 'private' };
const group = { id: -5001, type: 'supergroup', title: 'Fernway team' };

const update = (message: Record<string, unknown>) =>
  TelegramUpdate.parse({
    update_id: 1,
    message: { message_id: 7, date: 1_796_115_600, ...message },
  });
const classify = (message: Record<string, unknown>) => classifyUpdate(update(message), BOT);

describe('classifyUpdate', () => {
  it('turns a note in a 1:1 chat into a message from its sender', () => {
    expect(classify({ chat: dm, from: sara, text: 'I owe Ana the deck by Friday.' })).toEqual({
      kind: 'message',
      chat: { id: '1001', private: true },
      from: { name: 'Sara Lindqvist', handles: [{ kind: 'telegram', value: '1001' }] },
      threadExternalId: '1001',
      title: 'Notes to Eara',
      message: {
        externalId: '1001:7',
        sender: { name: 'Sara Lindqvist', handles: [{ kind: 'telegram', value: '1001' }] },
        at: '2026-12-01T09:00:00.000Z',
        text: 'I owe Ana the deck by Friday.',
      },
      asked: null,
    });
  });

  it('keeps what is written under a photo or a file', () => {
    expect(classify({ chat: dm, from: sara, caption: 'The signed contract' })).toMatchObject({
      kind: 'message',
      message: { text: 'The signed contract' },
    });
  });

  it('keeps a forwarded message with its original author and date, but no handle', () => {
    const event = classify({
      chat: dm,
      from: sara,
      text: 'The lease ends in June.',
      forward_origin: {
        type: 'user',
        date: 1_795_000_000,
        sender_user: { id: 77, is_bot: false, first_name: 'Landlord' },
      },
    });
    expect(event).toMatchObject({
      kind: 'message',
      message: {
        sender: { name: 'Landlord', handles: [] },
        at: new Date(1_795_000_000_000).toISOString(),
      },
    });
    const hidden = classify({
      chat: dm,
      from: sara,
      text: 'See you then.',
      forward_origin: {
        type: 'hidden_user',
        date: 1_795_000_000,
        sender_user_name: 'Private Person',
      },
    });
    expect(hidden).toMatchObject({ message: { sender: { name: 'Private Person', handles: [] } } });
  });

  it('names a group thread after the group', () => {
    expect(classify({ chat: group, from: sara, text: 'Venue is booked.' })).toMatchObject({
      chat: { id: '-5001', private: false },
      threadExternalId: '-5001',
      title: 'Fernway team',
    });
  });

  it('reads commands, including ones addressed to this bot by name', () => {
    expect(classify({ chat: dm, from: sara, text: '/start abc_DEF-1' })).toMatchObject({
      kind: 'command',
      name: 'start',
      arg: 'abc_DEF-1',
    });
    expect(
      classify({ chat: group, from: sara, text: '/ask@EaraBot when is the offsite?' }),
    ).toMatchObject({
      kind: 'command',
      name: 'ask',
      arg: 'when is the offsite?',
    });
    expect(classify({ chat: group, from: sara, text: '/ask@OtherBot hi' })).toEqual({
      kind: 'ignore',
    });
    expect(classify({ chat: dm, from: sara, text: '/unknown' })).toEqual({ kind: 'ignore' });
  });

  it('ignores what is not text from a person', () => {
    expect(classify({ chat: dm, from: sara, sticker: { file_id: 'x' } })).toEqual({
      kind: 'ignore',
    });
    expect(classify({ chat: dm, from: { ...sara, is_bot: true }, text: 'beep' })).toEqual({
      kind: 'ignore',
    });
    expect(classify({ chat: dm, from: sara, text: '   ' })).toEqual({ kind: 'ignore' });
    expect(classifyUpdate(TelegramUpdate.parse({ update_id: 2, edited_message: {} }), BOT)).toEqual(
      {
        kind: 'ignore',
      },
    );
  });
});

describe('link codes', () => {
  const secret = 'a-secret-that-is-at-least-32-characters';
  const who = { workspaceId: testUuid(0xa0), personId: testUuid(0xa1) };
  const now = new Date('2026-12-01T09:00:00Z');
  const minutes = (n: number) => new Date(now.getTime() + n * 60_000);

  it('fits a Telegram start parameter and reads back who it was for', () => {
    const code = signLinkCode(who, secret, now);
    expect(code).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(verifyLinkCode(code, secret, minutes(14))).toEqual(who);
  });

  it('expires after 15 minutes', () => {
    expect(verifyLinkCode(signLinkCode(who, secret, now), secret, minutes(16))).toBeNull();
  });

  it('refuses a changed code or another secret', () => {
    const code = signLinkCode(who, secret, now);
    const changed = `${code.slice(0, 5)}${code[5] === 'A' ? 'B' : 'A'}${code.slice(6)}`;
    expect(verifyLinkCode(changed, secret, now)).toBeNull();
    expect(verifyLinkCode(code, 'another-secret-that-is-32-characters!', now)).toBeNull();
    expect(verifyLinkCode('not-a-code', secret, now)).toBeNull();
  });
});

describe('createTelegramClient', () => {
  const responses = (...statuses: number[]) => {
    const calls: string[] = [];
    const fetch = async (_url: string, init: RequestInit) => {
      calls.push(String(init?.body));
      return new Response('{}', { status: statuses[calls.length - 1] ?? 200 });
    };
    return { calls, fetch };
  };

  it('splits a message longer than Telegram allows at line breaks, in order', async () => {
    const { calls, fetch } = responses();
    const paragraph = `${'x'.repeat(3000)}\n`;
    await createTelegramClient({ token: 't0ken', fetch, sleep: async () => {} }).sendMessage(
      '1001',
      paragraph.repeat(3).trimEnd(),
    );
    const texts = calls.map((body) => String(JSON.parse(body).text));
    expect(texts).toHaveLength(3);
    expect(texts.every((text) => text.length <= 4096)).toBe(true);
    expect(texts.join('\n')).toBe(paragraph.repeat(3).trimEnd());
  });

  it('cuts a line longer than Telegram allows', async () => {
    const { calls, fetch } = responses();
    await createTelegramClient({ token: 't0ken', fetch, sleep: async () => {} }).sendMessage(
      '1001',
      'y'.repeat(5000),
    );
    expect(calls.map((body) => String(JSON.parse(body).text).length)).toEqual([4096, 904]);
  });

  it('sends a message', async () => {
    const { calls, fetch } = responses(200);
    await createTelegramClient({ token: 't0ken', fetch, sleep: async () => {} }).sendMessage(
      '1001',
      'Linked.',
    );
    expect(JSON.parse(calls[0] ?? '{}')).toEqual({
      chat_id: '1001',
      text: 'Linked.',
      link_preview_options: { is_disabled: true },
    });
  });

  it('retries twice when Telegram is busy, then gives up without leaking the token', async () => {
    const { calls, fetch } = responses(429, 502, 503);
    const send = createTelegramClient({ token: 't0ken', fetch, sleep: async () => {} }).sendMessage(
      '1001',
      'hi',
    );
    await expect(send).rejects.toMatchObject({ code: 'channel_unavailable' });
    await expect(send).rejects.not.toThrow(/t0ken/);
    expect(calls).toHaveLength(3);
  });

  it('does not retry a request Telegram refuses', async () => {
    const { calls, fetch } = responses(400);
    const send = createTelegramClient({ token: 't0ken', fetch, sleep: async () => {} }).sendMessage(
      '1001',
      'hi',
    );
    await expect(send).rejects.toMatchObject({ code: 'channel_unavailable' });
    expect(calls).toHaveLength(1);
  });
});

describe('the onboarding interview', () => {
  const assistant = { name: 'Nova', role: 'Executive Assistant', company: 'Fernway' };
  const owner = { canEdit: true, assistant };

  it('starts at the first question, resumes where it stopped, and ends after the last', () => {
    expect(startInterview({ ...owner, state: { step: 0, active: false } })).toEqual({
      kind: 'ask',
      next: { step: 0, active: true },
      text: `I'm Nova, Fernway's new Executive Assistant. I'll ask you 6 questions about the company. What you tell me here is shared with everyone at Fernway. Send /stop to pause.\n\n1/6. ${INTERVIEW.questions[0]}`,
    });
    expect(startInterview({ ...owner, state: { step: 2, active: false } })).toMatchObject({
      next: { step: 2, active: true },
      text: `Picking up where we left off.\n\n3/6. ${INTERVIEW.questions[2]}`,
    });
    expect(answeredInterview({ step: 0, active: true })).toEqual({
      kind: 'ask',
      next: { step: 1, active: true },
      text: `2/6. ${INTERVIEW.questions[1]}`,
    });
    expect(answeredInterview({ step: 5, active: true })).toEqual({
      kind: 'done',
      next: { step: 6, active: false },
      text: INTERVIEW.done,
    });
  });

  it('turns away a member who did not hire Eara', () => {
    expect(
      startInterview({ canEdit: false, assistant, state: { step: 0, active: false } }),
    ).toEqual({ kind: 'refuse', text: INTERVIEW.notOwner });
  });
});
