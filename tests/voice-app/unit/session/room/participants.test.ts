import { roomScope } from '@voice-app/session/room/participants.ts';
import { describe, expect, it } from 'vitest';

const W = '00000000-0000-4000-8000-000000000001';
const SARA = '00000000-0000-4000-8000-0000000000a1';
const LINA = '00000000-0000-4000-8000-0000000000a2';

describe('roomScope', () => {
  it('is the asker narrowed to everyone in the room', () => {
    expect(roomScope(W, SARA, [LINA, SARA, LINA])).toEqual({
      workspaceId: W,
      personId: SARA,
      listenerIds: [SARA, LINA],
    });
  });

  it('turns memory off when anyone in the room is unknown', () => {
    expect(roomScope(W, SARA, [SARA, null])).toBeNull();
  });
});
