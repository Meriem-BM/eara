import { welcome } from '@channels/onboarding/welcome.ts';
import { INTERVIEW } from '@eara/channels';
import { describe, expect, it } from 'vitest';

const view = (step: number, canEdit = true) => ({
  canEdit,
  assistant: { name: 'Nova', role: 'Executive Assistant', company: 'Fernway' },
  state: { step, active: false },
});
const finished = INTERVIEW.questions.length;

describe('welcome', () => {
  it('suggests a first question Eara can answer from the finished interview', () => {
    const text = welcome(view(finished, false), '/onboard');
    expect(text).toMatch(/^Hi! I'm Nova, the Executive Assistant at Fernway\./);
    expect(text).toContain(INTERVIEW.firstQuestion);
    expect(text).not.toContain('/onboard');
  });

  it('before that, sends the owner to the interview and suggests no question it cannot answer', () => {
    const text = welcome(view(2), '/onboard');
    expect(text).toContain('/onboard');
    expect(text).not.toContain(INTERVIEW.firstQuestion);
    expect(welcome(view(2, false), '/onboard')).not.toContain('/onboard');
  });
});
