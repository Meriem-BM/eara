import type { AddressChecker, Turn } from '@eara/core';
import { FLOOR } from '../common/constants/limits.ts';
import type { MeetingLog } from '../common/log.ts';
import type { AnswerFlow } from './answer/flow.ts';
import { createFloor } from './floor/floor.ts';
import type { FloorAction, FloorEvent } from './floor/types.ts';
import { createAddressCheck } from './hearing/address-check.ts';
import { isFiller } from './hearing/filler.ts';

export interface ConversationDeps {
  answer: Pick<AnswerFlow, 'turn' | 'cancel'>;
  addressChecker: AddressChecker;
  participantNames: ReadonlySet<string>;
  log: MeetingLog;
}

export function createConversation({ answer, log, ...deps }: ConversationDeps) {
  const floor = createFloor(FLOOR, { participantNames: deps.participantNames });
  const addressCheck = createAddressCheck(deps.addressChecker, log);
  const ticker = setInterval(() => tellFloor({ kind: 'tick' }), FLOOR.tickMs);

  /** The latest person heard to start talking: turns come without a speaker. */
  let talker = 'unknown';

  function tellFloor(event: FloorEvent) {
    for (const action of floor.handle(event, new Date())) act(action);
  }

  function act(action: FloorAction) {
    switch (action.kind) {
      case 'open':
        log('floor open');
        break;
      case 'close':
        answer.cancel();
        log('floor close');
        break;
      case 'stopSpeaking':
        answer.cancel();
        log('stopped speaking');
        break;
      case 'postInChat':
        break; // speaking up unasked is not built yet
    }
  }

  async function openIfAddressed(speakerId: string, text: string) {
    const line = await addressCheck.lineForEara(speakerId, text);
    if (line === null || !floor.isFree()) return;
    tellFloor({ kind: 'addressedByCheck', speakerId });
    // Its turn is already over: nothing else will start the answer.
    answer.turn('EndOfTurn', line);
  }

  return {
    turn: ({ event, transcript: text }: Turn) => {
      const speakerId = talker;
      const final = event === 'EndOfTurn';
      if (final || event === 'StartOfTurn' || event === 'Update') {
        tellFloor({ kind: 'line', speakerId, text, final });
      }
      if (final) {
        if (!floor.isOpen()) void openIfAddressed(speakerId, text);
        addressCheck.remember(speakerId, text);
      }
      if (floor.mayAnswer(speakerId) && !isFiller(text)) answer.turn(event, text);
    },

    speech: (speakerId: string, speaking: boolean) => {
      if (speaking) talker = speakerId;
      tellFloor({ kind: 'speech', speakerId, speaking });
    },

    playback: (speaking: boolean) => {
      tellFloor({ kind: 'agentSpeaking', speaking });
    },

    talkedOver: (voicedMs: number) => {
      tellFloor({ kind: 'talkedOver', speakerId: talker, voicedMs });
    },

    close: () => {
      clearInterval(ticker);
      answer.cancel();
    },
  };
}
