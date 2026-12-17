import type { ConversationMessage, ConversationParticipant, InboundMessage } from '@eara/core';

export const interviewRef = (workspaceId: string) => `interview:${workspaceId}`;

/** An answer as everyone in the company will know it: kept with the question it answers. */
export const interviewMessage = (
  channel: 'telegram' | 'web',
  workspaceId: string,
  founder: ConversationParticipant,
  question: string,
  message: ConversationMessage,
): InboundMessage => ({
  channel,
  threadExternalId: interviewRef(workspaceId),
  title: 'Company interview',
  audience: [founder],
  sharedWithCompany: true,
  message: { ...message, text: `Q: ${question}\nA: ${message.text}` },
});
