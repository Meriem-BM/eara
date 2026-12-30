import { createNameMatcher } from '@voice/hearing/name.ts';
import { createFloor } from '@voice/turn-taking.ts';
import type { FloorEvent } from '@voice/types/hearing.ts';
import { describe, expect, it } from 'vitest';

const limits = { yieldAfterMs: 8000, interruptAfterMs: 500 };
const name = createNameMatcher({
  kind: 'group',
  assistant: { name: 'Eara' },
  names: new Set(),
});
const T0 = Date.parse('2026-12-12T10:00:00Z');

/** Feeds events at their times (ms after T0) and returns every action, in order. */
function run(events: Array<[ms: number, event: FloorEvent]>) {
  const floor = createFloor(limits, name, 'group');
  return events.flatMap(([ms, event]) => floor.handle(event, new Date(T0 + ms)));
}
const line = (speakerId: string, text: string): FloorEvent => ({
  kind: 'line',
  speakerId,
  text,
  final: true,
});
const speech = (speakerId: string, speaking: boolean): FloorEvent => ({
  kind: 'speech',
  speakerId,
  speaking,
});
const talkedOver = (voicedMs: number): FloorEvent => ({ kind: 'talkedOver', voicedMs });
const agent = (speaking: boolean): FloorEvent => ({ kind: 'agentSpeaking', speaking });
const tick: FloorEvent = { kind: 'tick' };
const addressed: Array<[number, FloorEvent]> = [
  [0, speech('sara', true)],
  [900, speech('sara', false)],
  [1000, line('sara', 'Eara, when is the launch?')],
];

describe('the floor', () => {
  it('opens for whoever addresses Eara', () => {
    expect(run(addressed)).toEqual([{ kind: 'open', addresser: 'sara' }]);
  });

  it('stays closed when Eara is only mentioned', () => {
    expect(run([[0, line('sara', 'I asked Eara yesterday about it.')]])).toEqual([]);
  });

  it('closes when the person who asked goes quiet', () => {
    expect(run([...addressed, [8000, tick], [9100, tick]])).toEqual([
      { kind: 'open', addresser: 'sara' },
      { kind: 'close' },
    ]);
  });

  it('closes when told to stop', () => {
    expect(run([...addressed, [3000, line('sara', 'Thanks, Eara.')]])).toEqual([
      { kind: 'open', addresser: 'sara' },
      { kind: 'toldToStop' },
      { kind: 'close' },
    ]);
  });

  it('stops talking for words said over it for 500 ms, whoever says them', () => {
    const over = (voicedMs: number): Array<[number, FloorEvent]> => [
      ...addressed,
      [2000, agent(true)],
      [3000, talkedOver(voicedMs)],
      [3100, line('omar', 'Oh right, I remember.')],
    ];
    expect(run(over(400))).toEqual([{ kind: 'open', addresser: 'sara' }]);
    expect(run(over(500))).toEqual([{ kind: 'open', addresser: 'sara' }, { kind: 'stopSpeaking' }]);
  });

  it('keeps talking while someone has only been heard to start, however long ago', () => {
    // The platform's "stopped speaking" comes ~1.5 s late, so time since "started" proves nothing.
    expect(
      run([...addressed, [2000, agent(true)], [3000, speech('omar', true)], [5000, tick]]),
    ).toEqual([{ kind: 'open', addresser: 'sara' }]);
  });

  it('opens when the address check finds a line was for Eara', () => {
    expect(run([[0, { kind: 'addressedByCheck', speakerId: 'omar' }]])).toEqual([
      { kind: 'open', addresser: 'omar' },
    ]);
  });
});
