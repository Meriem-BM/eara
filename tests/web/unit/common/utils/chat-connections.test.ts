import { chatConnections } from '@web/common/utils/chat-connections.ts';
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
