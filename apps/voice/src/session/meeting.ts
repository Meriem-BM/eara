import { botIdOf, type MeetingSession, parseRecallEvent } from '@eara/channels';
import type { AddressChecker, LiveTranscriber, Speaker, Turn, VoiceAnswerer } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { createAnswerFlow, type Found } from './answer.ts';
import { createFloor, type FloorAction, type FloorEvent } from './floor.ts';
import { createRoom } from './room.ts';

// One meeting: Recall's events say who is in the room and who is talking; Eara's page
// sends the meeting audio and says when someone talks over Eara; the floor decides
// when Eara may speak; the answer flow speaks. Logs carry kinds and timings, never
// what anyone said.

export interface MeetingDeps {
  session: MeetingSession;
  botName: string;
  reader: MemoryReader;
  addressChecker: AddressChecker;
  voiceAnswerer: VoiceAnswerer;
  transcriber: LiveTranscriber;
  speaker: Speaker;
  sendChat(botId: string, message: string): Promise<void>;
  log(event: string, fields?: Record<string, string | number | boolean>): void;
}

/** Messages to Eara's page. */
export interface PageLink {
  audio(pcm: Uint8Array): void;
  send(message: { kind: 'burst'; label: string } | { kind: 'stop' }): void;
}

const LIMITS = { yieldAfterMs: 8_000, interruptAfterMs: 500, speakUpGapMs: 1_500 };
const TICK_MS = 50;
/** "Eara." then a pause, then the question: read as one line within this. */
const JOIN_WITHIN_MS = 4_000;
const BACKCHANNEL = /^(mm+|mm-hm+|mhm|uh-huh|yeah|yep|yes|ok|okay|right|sure|got it)[.!,]?$/i;

export function openMeeting(deps: MeetingDeps) {
  let page: PageLink | null = null;
  let botId: string | null = null;
  let hasFloor = false;
  let addresser: string | null = null;
  let agentSpeaking = false;
  /** The latest person the platform heard start talking: who a turn belongs to. */
  let talker: string | null = null;
  let lastFinal: { speakerId: string; text: string; at: number } | null = null;
  const recentFinals: string[] = [];

  const room = createRoom({
    session: deps.session,
    reader: deps.reader,
    botName: deps.botName,
    onNamesChanged: (terms) => transcription.setKeyterms(terms),
  });
  const floor = createFloor(LIMITS, { participantNames: room.participantNames() });
  const transcription = deps.transcriber.open(room.keyterms(), onTurn);
  const answer = createAnswerFlow({
    search: room.search,
    answerer: deps.voiceAnswerer,
    voice: {
      say: (text) => voice.say(text),
      flush: () => voice.flush(),
      clear: () => voice.clear(),
    },
    page: {
      audio: (pcm) => page?.audio(pcm),
      burst: (label) => page?.send({ kind: 'burst', label }),
      stop: () => page?.send({ kind: 'stop' }),
    },
    context: () => ({ recent: room.recent(), names: room.keyterms() }),
    onFailed: (step, error) => deps.log('model call failed', { step, ...errorKind(error) }),
    onAnswered: ({ text, found }) => {
      room.addLine({ speaker: deps.botName, text, at: new Date() });
      postSource(found);
    },
  });
  const voice = deps.speaker.open((pcm) => answer.speech(pcm));

  /**
   * `opening` is the line that may open the floor. A line the address check found is
   * answered at once; a transcript line goes on through onTurn.
   */
  const handle = (event: FloorEvent, opening?: { text: string; answerNow: boolean }) => {
    for (const action of floor.handle(event, new Date())) act(action, opening);
  };

  function act(action: FloorAction, opening?: { text: string; answerNow: boolean }) {
    if (action.kind === 'open') {
      hasFloor = true;
      addresser = action.addresser;
      deps.log('floor open');
      if (opening?.answerNow) answer.turn('EndOfTurn', opening.text);
    } else if (action.kind === 'close') {
      hasFloor = false;
      addresser = null;
      answer.cancel();
      deps.log('floor close');
    } else if (action.kind === 'stopSpeaking') {
      answer.cancel();
      deps.log('stopped speaking');
    }
  }

  function onTurn(turn: Turn) {
    const speakerId = talker ?? 'unknown';
    const final = turn.event === 'EndOfTurn';
    if (turn.event === 'StartOfTurn' || turn.event === 'Update' || final) {
      handle(
        { kind: 'line', speakerId, text: turn.transcript, final },
        { text: turn.transcript, answerNow: false },
      );
    }
    if (final && !hasFloor) void checkAddressed(speakerId, turn.transcript);
    if (final) remember(speakerId, turn.transcript);
    if (!hasFloor || agentSpeaking || BACKCHANNEL.test(turn.transcript.trim())) return;
    if (addresser !== null && speakerId !== addresser) return;
    answer.turn(turn.event, turn.transcript);
  }

  function remember(speakerId: string, text: string) {
    lastFinal = { speakerId, text, at: Date.now() };
    recentFinals.push(text);
    if (recentFinals.length > 6) recentFinals.shift();
  }

  /** The name matcher missed; the line may still be for Eara ("Dira, can you…"). */
  async function checkAddressed(speakerId: string, text: string) {
    if (BACKCHANNEL.test(text.trim())) return;
    // Read before this line is remembered: the context is what came before it.
    const previous = lastFinal;
    const recent = [...recentFinals];
    const joined =
      previous !== null &&
      previous.speakerId === speakerId &&
      Date.now() - previous.at < JOIN_WITHIN_MS &&
      previous.text.trim().split(/\s+/).length <= 2
        ? `${previous.text} ${text}`
        : text;
    if (joined.trim().split(/\s+/).length < 3) return;
    const startedAt = Date.now();
    let addressed: boolean;
    try {
      addressed = await deps.addressChecker.check({
        recent,
        line: joined,
      });
    } catch (error) {
      // A failed check stays silent: the person can say the name again.
      deps.log('address check failed', errorKind(error));
      return;
    }
    deps.log('address checked', { addressed, ms: Date.now() - startedAt });
    if (!addressed || hasFloor || agentSpeaking) return;
    handle({ kind: 'addressedByCheck', speakerId }, { text: `Eara, ${joined}`, answerNow: true });
  }

  function postSource(found: Found) {
    if (botId === null || found.source === null) return;
    const { threadTitle, occurredAt } = found.source;
    const when = occurredAt.toISOString().slice(0, 10);
    void deps.sendChat(botId, `Source: ${threadTitle ?? 'a meeting'}, ${when}`).catch(() => {
      deps.log('chat post failed');
    });
  }

  /**
   * The room's scope and records reload in the background. A failed reload leaves memory
   * off (after a join) or narrower than needed (after a leave): never wider, so it is
   * logged and the meeting goes on.
   */
  function lookUp(reload: Promise<void>) {
    reload.catch(() => deps.log('room lookup failed'));
  }

  const ticker = setInterval(() => handle({ kind: 'tick' }), TICK_MS);

  return {
    page: (link: PageLink) => {
      page = link;
      deps.log('page connected');
      return {
        audio: (pcm: Uint8Array) => transcription.send(pcm),
        message: (message: PageMessage) => onPage(message),
        closed: () => {
          page = null;
        },
      };
    },

    recall: (json: unknown) => {
      botId ??= botIdOf(json);
      const event = parseRecallEvent(json);
      if (event === null) return;
      if (event.kind === 'joined') lookUp(room.joined(event.participant));
      else if (event.kind === 'left') lookUp(room.left(event.participant.id));
      else if (event.kind === 'speech' && room.isParticipant(event.participantId)) {
        if (event.speaking) talker = event.participantId;
        handle({ kind: 'speech', speakerId: event.participantId, speaking: event.speaking });
      } else if (event.kind === 'line' && event.final) {
        room.addLine({ speaker: event.speaker, text: event.text, at: new Date() });
      }
    },

    close: () => {
      clearInterval(ticker);
      answer.cancel();
      transcription.close();
      voice.close();
    },
  };

  function onPage(message: PageMessage) {
    if (message.kind === 'playback') {
      agentSpeaking = message.event === 'started';
      handle({ kind: 'agentSpeaking', speaking: agentSpeaking });
    } else if (message.kind === 'talkedOver') {
      handle({ kind: 'talkedOver', speakerId: talker ?? 'unknown', voicedMs: message.voicedMs });
    }
  }
}

/** What Eara's page reports; parsed at the socket. */
export type PageMessage =
  | { kind: 'playback'; event: 'started' | 'ended' | 'stopped' }
  | { kind: 'talkedOver'; voicedMs: number };

export type Meeting = ReturnType<typeof openMeeting>;

/** What kind of failure, for the log: the error's name and code, never its message. */
function errorKind(error: unknown): Record<string, string> {
  if (!(error instanceof Error)) return { error: typeof error };
  const code = 'code' in error && typeof error.code === 'string' ? { code: error.code } : {};
  return { error: error.name, ...code };
}
