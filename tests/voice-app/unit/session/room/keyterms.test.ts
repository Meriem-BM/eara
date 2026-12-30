import { keytermsFor } from '@voice-app/session/room/keyterms.ts';
import { describe, expect, it } from 'vitest';

describe('names the transcriber expects', () => {
  it('lists Eara, the people in the call, the meeting title and names in loaded records, once each', () => {
    expect(
      keytermsFor({
        participants: ['Omar Said', 'Lina Haddad', 'Omar Said'],
        title: 'Fernway weekly',
        records: [
          'The Fernway launch moved to 2027-01-20.',
          'Omar Said owns the Atlas billing migration.',
        ],
      }),
    ).toEqual(['Eara', 'Omar Said', 'Lina Haddad', 'Fernway weekly', 'Fernway', 'Atlas']);
  });
});
