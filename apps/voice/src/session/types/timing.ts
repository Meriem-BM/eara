import type { SpokenAnswer } from '@eara/core';

/** What the answer itself knows. The meeting adds whose it is. */
export type AnswerTiming = Omit<SpokenAnswer, 'workspaceId' | 'botId'>;
