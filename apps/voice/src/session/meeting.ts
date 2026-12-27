import { botIdOf, type MeetingSession, parseRecallEvent } from '@eara/channels';
import type {
  AddressChecker,
  LiveTranscriber,
  QueryPlanner,
  Speaker,
  SpeechStream,
  Telemetry,
  VoiceAnswerer,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { ROOM } from '../common/constants/limits.ts';
import { MEMORY_OFF, sourceLine } from '../common/constants/phrases.ts';
import { errorKind, type MeetingLog } from '../common/log.ts';
import type { PageLink, PageMessage } from '../common/messages.ts';
import { createAnswerFlow } from './answer/flow.ts';
import type { PlaybackDeps } from './answer/playback.ts';
import type { Found } from './answer/search.ts';
import { createConversation } from './conversation.ts';
import { createRoom } from './room/room.ts';

export interface MeetingDeps {
  session: MeetingSession;
  botName: string;
  reader: MemoryReader;
  planner: QueryPlanner;
  addressChecker: AddressChecker;
  voiceAnswerer: VoiceAnswerer;
  transcriber: LiveTranscriber;
  speaker: Speaker;
  sendChat(botId: string, message: string): Promise<void>;
  log: MeetingLog;
  telemetry?: Pick<Telemetry, 'inMeeting' | 'recordSpokenAnswer'>;
}

export function openMeeting(deps: MeetingDeps) {
  const { botName, log, telemetry } = deps;
  let page: PageLink | null = null;
  let botId: string | null = null;
  let connectedAt: Date | null = null;
  let saidMemoryIsOff = false;

  const { workspaceId } = deps.session;
  /** Its model calls are counted to this meeting. */
  const counted = <T>(run: () => T): T =>
    telemetry === undefined ? run() : telemetry.inMeeting({ workspaceId, botId }, run);

  const room = createRoom({
    session: deps.session,
    reader: deps.reader,
    planner: deps.planner,
    onNamesChanged: (names) => transcription.setKeyterms(names),
    log,
  });

  const answer = createAnswerFlow({
    search: (question) => counted(() => room.search(question)),
    answerer: {
      version: deps.voiceAnswerer.version,
      stream: (...input) => counted(() => deps.voiceAnswerer.stream(...input)),
    },
    voice: throughSpeaker(() => voice),
    page: throughPage(() => page),
    context: () => ({ recent: room.recent(), names: room.keyterms() }),
    onFailed: (step, error) => log('model call failed', { step, ...errorKind(error) }),
    onAnswered: ({ text, found }) => {
      room.addLine({ speaker: botName, text, at: new Date() });
      postSource(found);
    },
    onEnded: (timing) => telemetry?.recordSpokenAnswer({ ...timing, workspaceId, botId }),
  });

  const conversation = createConversation({
    answer,
    addressChecker: {
      version: deps.addressChecker.version,
      check: (input) => counted(() => deps.addressChecker.check(input)),
    },
    participantNames: room.participantNames(),
    log,
  });

  const transcription = deps.transcriber.open(room.keyterms(), conversation.turn);
  const voice = deps.speaker.open(answer.speech);

  function onRecall(json: unknown) {
    botId ??= botIdOf(json);
    const event = parseRecallEvent(json);
    switch (event?.kind) {
      case 'joined':
        if (!heardFromStart(event.recordingStartedAt)) room.missedTheStart();
        startOver(room.joined(event.participant));
        break;
      case 'left':
        inBackground(room.left(event.participant.id));
        break;
      case 'speech':
        if (event.speaking && room.heardStranger(event.participantId)) startOver();
        if (room.isParticipant(event.participantId)) {
          conversation.speech(event.participantId, event.speaking);
        }
        break;
      case 'line':
        if (event.final) {
          room.addLine({ speaker: event.speaker, text: event.text, at: new Date() });
        }
        break;
    }
  }

  const heardFromStart = (recordingStartedAt: Date) =>
    connectedAt !== null &&
    connectedAt.getTime() - recordingStartedAt.getTime() < ROOM.connectedWithinMs;

  function onPage(message: PageMessage) {
    if (message.kind === 'playback') conversation.playback(message.event === 'started');
    else conversation.talkedOver(message.voicedMs);
  }

  /** The answer in progress was for the people here before. */
  function startOver(roomReady: Promise<void> = Promise.resolve()) {
    answer.startOver(roomReady);
    inBackground(roomReady);
  }

  /**
   * A failed reload leaves memory off (after a join) or narrower than needed (after a
   * leave), never wider, so the meeting goes on.
   */
  function inBackground(reload: Promise<void>) {
    reload.catch(() => log('room lookup failed'));
  }

  function postSource({ source, memoryOff }: Found) {
    if (memoryOff !== undefined && !saidMemoryIsOff) {
      saidMemoryIsOff = true;
      post(MEMORY_OFF[memoryOff]);
    }
    if (source !== null) post(sourceLine(source));
  }

  function post(message: string) {
    if (botId === null) return;
    deps.sendChat(botId, message).catch(() => log('chat post failed'));
  }

  return {
    page: (link: PageLink) => {
      page = link;
      log('page connected');
      return {
        audio: (pcm: Uint8Array) => transcription.send(pcm),
        message: onPage,
        closed: () => {
          // A new page may have come before the old one was gone.
          if (page === link) page = null;
        },
      };
    },

    recallConnected: (at: Date) => {
      connectedAt ??= at;
    },

    recall: onRecall,

    /** Recall's events stopped coming, so someone may join without us knowing. */
    recallLost: () => {
      log('recall connection lost');
      room.lostConnection();
      startOver();
    },

    close: () => {
      conversation.close();
      transcription.close();
      voice.close();
    },
  };
}

/** The voice opens after the answers that use it, so it is looked up on each call. */
const throughSpeaker = (voice: () => SpeechStream): PlaybackDeps['voice'] => ({
  say: (text) => voice().say(text),
  flush: () => voice().flush(),
  clear: () => voice().clear(),
});

/** The bot may open Eara's page late, or lose it. */
const throughPage = (page: () => PageLink | null): PlaybackDeps['page'] => ({
  audio: (pcm) => page()?.audio(pcm),
  burst: (label) => page()?.send({ kind: 'burst', label }),
  stop: () => page()?.send({ kind: 'stop' }),
});
