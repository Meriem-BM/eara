import type { ChannelSetup } from '@eara/core';
import { chatConnections, firstChannels, telegramWebUrl } from '@web/common/utils/channels.ts';
import { expect, it } from 'vitest';

it('combines workspace Slack status with the current member’s own chat links', () => {
  const member = { discord: true, telegram: false };
  const connected = (slack: { teamName: string | null } | null) =>
    chatConnections(member, slack)
      .filter((chat) => chat.connected)
      .map((chat) => chat.id);

  expect(connected(null)).toEqual(['discord']);
  expect(connected({ teamName: null })).toEqual(['discord']);
  expect(connected({ teamName: 'Fernway' })).toEqual(['slack', 'discord']);
});

const setup = (...ready: Array<keyof ChannelSetup>): ChannelSetup => {
  const state = (name: keyof ChannelSetup) => ready.includes(name);
  return {
    telegram: state('telegram'),
    slack: state('slack'),
    discord: state('discord'),
    email: state('email'),
    meetings: state('meetings'),
    calendar: state('calendar'),
    github: state('github'),
  };
};

it('offers only the channels that work here, and none that cannot start a conversation', () => {
  const owner = { isOwner: true, slackAdded: false };
  expect(firstChannels(setup('slack', 'email', 'meetings', 'calendar'), owner)).toEqual([
    'slack',
    'email',
  ]);
  expect(firstChannels(setup('meetings'), owner)).toEqual([]);
});

it('offers a teammate Slack only once the owner has added it', () => {
  const ready = setup('slack', 'telegram');
  expect(firstChannels(ready, { isOwner: false, slackAdded: false })).toEqual(['telegram']);
  expect(firstChannels(ready, { isOwner: false, slackAdded: true })).toEqual(['slack', 'telegram']);
});

it('opens the same Telegram chat in the browser, with the code that links it', () => {
  const link = telegramWebUrl('https://t.me/useearai?start=a-code_1');
  expect(link).toMatch(/^https:\/\/web\.telegram\.org\/k\/#\?tgaddr=/);
  expect(decodeURIComponent(link.split('tgaddr=')[1] ?? '')).toBe(
    'tg://resolve?domain=useearai&start=a-code_1',
  );
});
