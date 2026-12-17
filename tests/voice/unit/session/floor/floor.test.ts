import { createFloor } from '@voice/session/floor/floor.ts';
import type { FloorEvent } from '@voice/session/floor/types.ts';
import { describe, expect, it } from 'vitest';

const limits = { yieldAfterMs: 8000, interruptAfterMs: 500, speakUpGapMs: 1500 };
const T0 = Date.parse('2026-12-12T10:00:00Z');

/** Feeds events at their times (ms after T0) and returns every action, in order. */
function run(events: Array<[ms: number, event: FloorEvent]>) {
  const floor = createFloor(limits);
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
const talkedOver = (speakerId: string, voicedMs: number): FloorEvent => ({
  kind: 'talkedOver',
  speakerId,
  voicedMs,
});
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
      { kind: 'close' },
    ]);
  });

  it('stops talking and gives up the floor once someone else has spoken over it for 500 ms', () => {
    const over = (voicedMs: number) =>
      [...addressed, [2000, agent(true)], [3000, talkedOver('omar', voicedMs)]] as Array<
        [number, FloorEvent]
      >;
    expect(run(over(400))).toEqual([{ kind: 'open', addresser: 'sara' }]);
    expect(run(over(500))).toEqual([
      { kind: 'open', addresser: 'sara' },
      { kind: 'stopSpeaking' },
      { kind: 'close' },
    ]);
  });

  it('keeps talking while someone has only been heard to start, however long ago', () => {
    // The platform's "stopped speaking" comes ~1.5 s late, so time since "started" proves nothing.
    expect(
      run([...addressed, [2000, agent(true)], [3000, speech('omar', true)], [5000, tick]]),
    ).toEqual([{ kind: 'open', addresser: 'sara' }]);
  });

  it('stops talking but keeps the floor when the asker cuts in', () => {
    expect(run([...addressed, [2000, agent(true)], [3000, talkedOver('sara', 600)]])).toEqual([
      { kind: 'open', addresser: 'sara' },
      { kind: 'stopSpeaking' },
    ]);
  });

  it('opens when the address check finds a line was for Eara', () => {
    expect(run([[0, { kind: 'addressedByCheck', speakerId: 'omar' }]])).toEqual([
      { kind: 'open', addresser: 'omar' },
    ]);
  });

  it('speaks up only into a pause, and otherwise posts in the chat', () => {
    expect(
      run([
        [0, { kind: 'speakUpReady' }],
        [1600, tick],
      ]),
    ).toEqual([{ kind: 'open', addresser: null }]);
    expect(
      run([
        [0, { kind: 'speakUpReady' }],
        [800, speech('omar', true)],
      ]),
    ).toEqual([{ kind: 'postInChat' }]);
  });
});
