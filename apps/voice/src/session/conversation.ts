import type { AddressChecker, Turn, TurnEvent } from '@eara/core';
import {
  BACKGROUND,
  FLOOR,
  HEARD_BEFORE_TURN_MS,
  NAME_AFTER_WITHIN_MS,
} from '../common/constants/limits.ts';
import type { MeetingLog } from '../common/types/log.ts';
import type { AnswerFlow } from './answer/flow.ts';
import type { Background } from './background/tasks.ts';
import { createAddressCheck } from './hearing/address-check.ts';
import { isFiller } from './hearing/small-talk.ts';
import {
  isAddressed,
  isAsking,
  isForAColleague,
  isNeverMind,
  isOnlyTheName,
  saysStop,
  withoutName,
} from './hearing/wake-word.ts';
import { createFloor } from './turn-taking.ts';
import type { FloorAction, FloorEvent } from './types/turn-taking.ts';

interface ConversationDeps {
  answer: Pick<AnswerFlow, 'turn' | 'cancel' | 'isAnswering'>;
  background: Pick<Background, 'awaits' | 'reply' | 'neverMind'>;
  addressChecker: AddressChecker;
  participantNames: ReadonlySet<string>;
  log: MeetingLog;
}

export function createConversation({ answer, background, log, ...deps }: ConversationDeps) {
  const names = { participantNames: deps.participantNames };
  const floor = createFloor(FLOOR, names);
  const addressCheck = createAddressCheck(deps.addressChecker, log);
  const ticker = setInterval(() => tellFloor({ kind: 'tick' }), FLOOR.tickMs);

  /** The latest person heard to start talking: turns come without a speaker. */
  let talker = 'unknown';
  /** What was asked, until Eara is heard: the person may go on, and it is one question. */
  let unheard: { asker: string; text: string } | null = null;
  let lastLine = { speakerId: '', text: '', at: 0 };
  const speaking = new Set<string>();
  /** When each person was last heard, to tell whose words a turn has. */
  const heardAt = new Map<string, number>();
  let turnStartedAt: number | null = null;
  let earaIsTalking = false;
  /** The last sound of anyone, and until when Eara's own is on its way. */
  let lastSoundAt = 0;
  let soundDueUntil = 0;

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
        unheard = null;
        log('floor close');
        break;
      case 'stopSpeaking':
        answer.cancel();
        unheard = null;
        log('stopped speaking');
        break;
    }
  }

  /** The person who asked goes on talking, and not all of it is for Eara. */
  const isQuestion = (text: string) =>
    !isFiller(text) && !saysStop(text) && !isForAColleague(text, deps.participantNames);

  /** Nobody else was heard during this turn, so its words are theirs. */
  function spokeAlone(speakerId: string): boolean {
    const since = turnStartedAt ?? Date.now() - HEARD_BEFORE_TURN_MS;
    return [...heardAt].every(([id, at]) => id === speakerId || (at < since && !speaking.has(id)));
  }

  /** What they say may be for the work in the background, and not a new question. */
  function forBackground(speakerId: string, text: string, final: boolean, wasOpen: boolean) {
    if (final && isNeverMind(text) && (wasOpen || isAddressed(text, true, names))) {
      if (background.neverMind(speakerId)) return true;
    }
    if (!floor.mayAnswer(speakerId) || !background.awaits(speakerId)) return false;
    if (isForAColleague(text, deps.participantNames)) return false;
    // Half a "yes" isn't one.
    return !final || background.reply(speakerId, withoutName(text), spokeAlone(speakerId));
  }

  function ask(event: TurnEvent, text: string, asker: string) {
    const goesOn = unheard?.asker === asker;
    const question = unheard !== null && goesOn ? `${unheard.text} ${text}` : text;
    // An answer to the first half would only talk over the second.
    if (event === 'StartOfTurn' && goesOn) answer.cancel();
    if (event === 'EndOfTurn') {
      unheard = isOnlyTheName(question, names) ? null : { asker, text: question };
    }
    answer.turn(event, question, asker);
  }

  /** "What did we agree?", then "Eara?" as a line of its own: the question is the first line. */
  function questionIn(speakerId: string, text: string): string {
    const follows =
      lastLine.speakerId === speakerId && Date.now() - lastLine.at < NAME_AFTER_WITHIN_MS;
    const isCall = follows && isOnlyTheName(text, names);
    return isCall && isAsking(lastLine.text) ? lastLine.text : text;
  }

  async function openIfAddressed(speakerId: string, text: string) {
    const line = await addressCheck.lineForEara(speakerId, text);
    if (line === null || !floor.isFree()) return;
    tellFloor({ kind: 'addressedByCheck', speakerId });
    // Its turn is already over: nothing else will start the answer.
    ask('EndOfTurn', line, speakerId);
  }

  return {
    turn: ({ event, transcript: text }: Turn) => {
      const speakerId = talker;
      const final = event === 'EndOfTurn';
      const question = final ? questionIn(speakerId, text) : text;
      const wasOpen = floor.mayAnswer(speakerId);
      lastSoundAt = Date.now();
      if (event === 'StartOfTurn') turnStartedAt = Date.now() - HEARD_BEFORE_TURN_MS;
      if (final || event === 'StartOfTurn' || event === 'Update') {
        tellFloor({ kind: 'line', speakerId, text, final });
      }
      const taken = forBackground(speakerId, text, final, wasOpen);
      if (final) turnStartedAt = null;
      if (final) {
        if (!taken && !floor.isOpen()) void openIfAddressed(speakerId, text);
        addressCheck.remember(speakerId, text);
        lastLine = { speakerId, text, at: Date.now() };
      }
      if (!taken && floor.mayAnswer(speakerId) && isQuestion(text)) {
        ask(event, question, speakerId);
      }
    },

    speech: (speakerId: string, isSpeaking: boolean) => {
      if (isSpeaking) {
        talker = speakerId;
        speaking.add(speakerId);
      } else {
        speaking.delete(speakerId);
      }
      lastSoundAt = Date.now();
      heardAt.set(speakerId, lastSoundAt);
      tellFloor({ kind: 'speech', speakerId, speaking: isSpeaking });
    },

    playback: (isPlaying: boolean) => {
      unheard = null;
      earaIsTalking = isPlaying;
      lastSoundAt = Date.now();
      soundDueUntil = 0;
      tellFloor({ kind: 'agentSpeaking', speaking: isPlaying });
    },

    talkedOver: (voicedMs: number) => {
      tellFloor({ kind: 'talkedOver', voicedMs });
    },

    /** Eara is about to be heard, so this is no pause. */
    expectSound: () => {
      soundDueUntil = Date.now() + BACKGROUND.soundWithinMs;
    },

    /** Eara asked this person something, or answered them: it listens to them for a moment. */
    listenTo: (speakerId: string) => tellFloor({ kind: 'spokeTo', speakerId }),

    isQuiet: (): boolean => {
      const now = Date.now();
      return (
        speaking.size === 0 &&
        !earaIsTalking &&
        !answer.isAnswering() &&
        now >= soundDueUntil &&
        now - lastSoundAt >= BACKGROUND.pauseMs
      );
    },

    close: () => {
      clearInterval(ticker);
      answer.cancel();
    },
  };
}
