import type { AnswerFlow } from './answer/flow.ts';
import type { Background } from './background/tasks.ts';
import type { VoiceLimits } from './common/limits.ts';
import type { VoiceLog } from './common/log.ts';
import { createAddressCheck } from './hearing/address-check.ts';
import { isAsking, isFiller, isListening } from './hearing/lines.ts';
import type { NameMatcher } from './hearing/name.ts';
import { createFloor } from './turn-taking.ts';
import type { PlaybackEvent } from './types/conversation.ts';
import type { FloorAction, FloorEvent, Listeners, Turn, TurnEvent } from './types/hearing.ts';

// Hears everyone, and decides what is a question, what answers the assistant, and what isn't for it.

interface ListeningDeps {
  listeners: Listeners;
  name: NameMatcher;
  answer: Pick<AnswerFlow, 'turn' | 'cancel' | 'isBusy' | 'giveUpIfSilent'>;
  background: Pick<Background, 'awaits' | 'reply' | 'neverMind' | 'dropWhatIsSaid'>;
  limits: VoiceLimits;
  log: VoiceLog;
}

export type Listening = ReturnType<typeof createListening>;

const FLOOR_EVENTS = {
  open: 'floor open',
  close: 'floor close',
  stopSpeaking: 'stopped speaking',
  toldToStop: 'stopped speaking',
} as const;

export function createListening({
  listeners,
  name,
  answer,
  background,
  limits,
  log,
}: ListeningDeps) {
  const oneToOne = listeners.kind === 'one-to-one';
  const floor = createFloor(limits.floor, name, listeners.kind);
  const check = listeners.kind === 'group' ? listeners.check : undefined;
  const addressCheck = createAddressCheck(check, limits.addressCheck, log);
  const ticker = setInterval(onTick, limits.floor.tickMs);

  /** The latest person heard to start talking: turns come without a speaker. */
  let talker = 'unknown';
  /** What was asked, until the answer is heard: the person may go on, and it is one question. */
  let unheard: { asker: string; text: string } | null = null;
  let lastLine = { speakerId: '', text: '', at: 0 };
  const speaking = new Set<string>();
  /** When each person was last heard, to tell whose words a turn has. */
  const heardAt = new Map<string, number>();
  let turnStartedAt: number | null = null;
  let isTalking = false;
  /** The last sound of anyone. */
  let lastSoundAt = 0;

  function onTick() {
    if (speaking.size === 0 && !isTalking) answer.giveUpIfSilent(lastSoundAt);
    // A long silence is no reason to drop what is about to be heard.
    if (!answer.isBusy()) tellFloor({ kind: 'tick' });
  }

  function tellFloor(event: FloorEvent) {
    for (const action of floor.handle(event, new Date())) act(action);
  }

  function act({ kind }: FloorAction) {
    log(FLOOR_EVENTS[kind]);
    if (kind === 'open') return;
    // They don't want to hear it, so it isn't said again later.
    if (kind !== 'stopSpeaking') background.dropWhatIsSaid();
    answer.cancel();
    unheard = null;
  }

  /**
   * The person who asked goes on talking, and not all of it is for the assistant. On a call with one
   * person, "yes" is an answer.
   */
  const isQuestion = (text: string) =>
    !(oneToOne ? isListening(text) : isFiller(text)) &&
    !name.saysStop(text) &&
    !name.isForSomeoneElse(text);

  /** Nobody else was heard during this turn, so its words are theirs. */
  function spokeAlone(speakerId: string): boolean {
    const since = turnStartedAt ?? Date.now() - limits.floor.heardBeforeTurnMs;
    return [...heardAt].every(([id, at]) => id === speakerId || (at < since && !speaking.has(id)));
  }

  /** What they say may be for the work in the background, and not a new question. */
  function forBackground(speakerId: string, text: string, final: boolean, wasOpen: boolean) {
    if (final && name.isNeverMind(text) && (wasOpen || name.isAddressed(text, true))) {
      if (background.neverMind(speakerId)) return true;
    }
    if (!floor.mayAnswer(speakerId) || !background.awaits(speakerId)) return false;
    if (name.isForSomeoneElse(text)) return false;
    // Half a "yes" isn't one.
    return !final || background.reply(speakerId, name.withoutName(text), spokeAlone(speakerId));
  }

  function ask(event: TurnEvent, text: string, asker: string) {
    const goesOn = unheard?.asker === asker;
    const question = unheard !== null && goesOn ? `${unheard.text} ${text}` : text;
    // An answer to the first half would only talk over the second.
    if (event === 'StartOfTurn' && goesOn) answer.cancel();
    if (event === 'EndOfTurn') {
      unheard = name.isOnlyTheName(question) ? null : { asker, text: question };
    }
    answer.turn(event, question, asker);
  }

  /** "What did we agree?", then "Nova?" as a line of its own: the question is the first line. */
  function questionIn(speakerId: string, text: string): string {
    const follows =
      lastLine.speakerId === speakerId && Date.now() - lastLine.at < limits.floor.nameAfterWithinMs;
    const isCall = follows && name.isOnlyTheName(text);
    return isCall && isAsking(lastLine.text) ? lastLine.text : text;
  }

  async function openIfAddressed(speakerId: string, text: string) {
    const line = await addressCheck.lineForUs(speakerId, text);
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
      if (event === 'StartOfTurn') turnStartedAt = Date.now() - limits.floor.heardBeforeTurnMs;
      if (final || event === 'StartOfTurn' || event === 'Update') {
        tellFloor({ kind: 'line', speakerId, text, final });
      }
      const taken = forBackground(speakerId, text, final, wasOpen);
      if (final) {
        turnStartedAt = null;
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

    /** Nobody says that they stopped talking when they leave. What they said was still heard. */
    left: (speakerId: string) => {
      if (speaking.delete(speakerId)) heardAt.set(speakerId, Date.now());
      tellFloor({ kind: 'speech', speakerId, speaking: false });
    },

    playback: (event: PlaybackEvent) => {
      const isPlaying = event === 'started';
      unheard = null;
      isTalking = isPlaying;
      lastSoundAt = Date.now();
      tellFloor({ kind: 'agentSpeaking', speaking: isPlaying });
    },

    talkedOver: (voicedMs: number) => {
      tellFloor({ kind: 'talkedOver', voicedMs });
    },

    /** The assistant asked this person something, or answered them: it listens to them for a moment. */
    listenTo: (speakerId: string) => tellFloor({ kind: 'spokeTo', speakerId }),

    isQuiet: (): boolean =>
      speaking.size === 0 &&
      !isTalking &&
      !answer.isBusy() &&
      Date.now() - lastSoundAt >= limits.background.pauseMs,

    close: () => {
      clearInterval(ticker);
      answer.cancel();
    },
  };
}
