import type { AddressChecker, Turn } from '@eara/core';
import { FLOOR, NAME_AFTER_WITHIN_MS } from '../common/constants/limits.ts';
import type { MeetingLog } from '../common/log.ts';
import type { AnswerFlow } from './answer/flow.ts';
import { createAddressCheck } from './hearing/address-check.ts';
import { isFiller } from './hearing/small-talk.ts';
import { isAsking, isForAColleague, isOnlyTheName, saysStop } from './hearing/wake-word.ts';
import { createFloor, type FloorAction, type FloorEvent } from './turn-taking.ts';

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
  let lastLine = { speakerId: '', text: '', at: 0 };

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
    }
  }

  /** The person who asked goes on talking, and not all of it is for Eara. */
  const isQuestion = (text: string) =>
    !isFiller(text) && !saysStop(text) && !isForAColleague(text, deps.participantNames);

  /** "What did we agree?", then "Eara?" as a line of its own: the question is the first line. */
  function questionIn(speakerId: string, text: string): string {
    const { participantNames } = deps;
    const follows =
      lastLine.speakerId === speakerId && Date.now() - lastLine.at < NAME_AFTER_WITHIN_MS;
    const isCall = follows && isOnlyTheName(text, { participantNames });
    return isCall && isAsking(lastLine.text) ? lastLine.text : text;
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
      const question = final ? questionIn(speakerId, text) : text;
      if (final || event === 'StartOfTurn' || event === 'Update') {
        tellFloor({ kind: 'line', speakerId, text, final });
      }
      if (final) {
        if (!floor.isOpen()) void openIfAddressed(speakerId, text);
        addressCheck.remember(speakerId, text);
        lastLine = { speakerId, text, at: Date.now() };
      }
      if (floor.mayAnswer(speakerId) && isQuestion(text)) answer.turn(event, question);
    },

    speech: (speakerId: string, speaking: boolean) => {
      if (speaking) talker = speakerId;
      tellFloor({ kind: 'speech', speakerId, speaking });
    },

    playback: (speaking: boolean) => {
      tellFloor({ kind: 'agentSpeaking', speaking });
    },

    talkedOver: (voicedMs: number) => {
      tellFloor({ kind: 'talkedOver', voicedMs });
    },

    close: () => {
      clearInterval(ticker);
      answer.cancel();
    },
  };
}
