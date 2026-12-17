import type { AssistantStore } from '@eara/core';
import type { InterviewStore } from '../common/types/interview.ts';

export function createInterviewStore(assistants: AssistantStore): InterviewStore {
  return {
    load: async (scope) => {
      const { canEdit, name, role, company, interview } = await assistants.get(scope);
      return { canEdit, assistant: { name, role, company }, state: interview };
    },
    save: assistants.setInterview,
    advance: assistants.advanceInterview,
  };
}
