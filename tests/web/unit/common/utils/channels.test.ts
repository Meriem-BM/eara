import type { ChannelSetup } from '@eara/core';
import { chatConnections, firstChannels } from '@web/common/utils/channels.ts';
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
  const state = (name: keyof ChannelSetup) => ({ ready: ready.includes(name), missing: [] });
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
