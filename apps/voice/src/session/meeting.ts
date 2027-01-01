import { botIdOf, parseRecallEvent } from '@eara/channels';
import type { SpeechStream } from '@eara/core';
import { type ConversationOptions, createConversation, errorKind } from '@eara/voice';
import { ROOM } from '../common/constants/limits.ts';
import { EARA } from '../common/constants/name.ts';
import {
  MEMORY_OFF,
  PHRASES,
  sourceLine,
  TIME_IS_UP,
  workingOn,
} from '../common/constants/phrases.ts';
import type { PageLink, PageMessage } from '../common/messages.ts';
import { createRoom } from './room/room.ts';
import { restsOnMemory } from './source.ts';
import type { MeetingDeps } from './types/meeting.ts';
import type { Found } from './types/room.ts';
import { createAgentWorker } from './worker.ts';

export function openMeeting(deps: MeetingDeps) {
  const { botName, log, telemetry } = deps;
  let page: PageLink | null = null;
  let botId: string | null = null;
  let connectedAt: Date | null = null;
  let recordingStartedAt: Date | null = null;
  const saidMemoryIsOff = new Set<Found['memoryOff']>();

  const { workspaceId } = deps.session;
  /** Its model calls are counted to this meeting. */
  const counted = <T>(run: () => T): T =>
    telemetry === undefined ? run() : telemetry.inMeeting({ workspaceId, botId }, run);

  const room = createRoom({
    session: deps.session,
    reader: deps.reader,
    confirm: (people, signal) => {
      const { joinerId, title } = deps.session;
      const scope = { workspaceId, personId: joinerId };
      return deps.askWhoIsThere({ scope, botId: botId ?? 'unknown', title, people }, signal);
    },
    onConfirmed: (roomReady) => {
      conversation.mayHearMore(roomReady);
      inBackground(roomReady);
    },
    onNamesChanged: (names) => transcription.setKeyterms(names),
    log,
  });

  const conversation = createConversation<Found>({
    listeners: {
      kind: 'group',
      assistant: EARA,
      names: room.participantNames(),
      check: (input) => counted(() => deps.addressChecker.check(input)),
    },
    phrases: PHRASES,
    search: (question) => counted(() => room.search(question)),
    answer: ({ question, found, asker }, onPiece, signal) => {
      const input = {
        question,
        asker: room.nameOf(asker),
        found: found?.text ?? '',
        recent: room.recent(),
        names: room.keyterms(),
        canHandOver: room.asker(asker) !== null,
      };
      return counted(() => deps.voiceAnswerer.stream(input, onPiece, signal));
    },
    worker: createAgentWorker({
      ask: (question) => counted(() => deps.askAgent(question)),
      room,
      roomRef,
      title: deps.session.title,
    }),
    speech: throughSpeaker(() => voice),
    output: throughPage(() => page),
    show: post,
    onSaid: noteSaid,
    onAsked: room.asked,
    onAnswered: ({ question, text, found }) => {
      const heard = room.recent().map((line) => line.text);
      noteSaid(text);
      if (found === null) return;
      if (found.memoryOff !== undefined) sayMemoryIsOff(found.memoryOff);
      if (found.source !== null && restsOnMemory({ question, text }, found.text, heard)) {
        void post(sourceLine(found.source));
      }
    },
    onHandedOver: ({ topic }) => noteSaid(workingOn(topic)),
    onFailed: (error) => log('model call failed', { step: 'answer', ...errorKind(error) }),
    onEnded: (timing) => telemetry?.recordSpokenAnswer({ ...timing, workspaceId, botId }),
    log,
  });

  const transcription = deps.transcriber.open(room.keyterms(), conversation.turn);
  const voice = deps.speaker.open(conversation.audio, conversation.spoken);

  // Checked as it goes, not only before joining: two meetings at once share the same time.
  const timeCheck = setInterval(() => {
    leaveOnceTimeIsUp().catch(() => log('meeting time check failed'));
  }, ROOM.timeCheckMs);

  async function leaveOnceTimeIsUp() {
    if (botId === null || !(await deps.timeIsUp(workspaceId))) return;
    log('no meeting time left');
    await deps.sendChat(botId, TIME_IS_UP).catch(() => log('chat post failed'));
    await deps.leave(botId);
    clearInterval(timeCheck);
  }

  /** Every conversation of this meeting starts with the bot's id, which the worker looks for. */
  function roomRef(): string {
    return `${botId ?? 'unknown'}:${room.arrivals()}:`;
  }

  /** Kept with what was said, so the next question can be about it. */
  function noteSaid(text: string) {
    room.addLine({ speaker: botName, text, at: new Date(), fromApp: true });
  }

  function onRecall(json: unknown) {
    botId ??= botIdOf(json);
    const event = parseRecallEvent(json);
    switch (event?.kind) {
      case 'joined':
        recordingStartedAt = event.recordingStartedAt;
        if (!heardFromStart(recordingStartedAt)) {
          log('missed the start', { ms: msAfter(recordingStartedAt) ?? 'never' });
          room.missedTheStart(event.at);
        }
        startOver(room.joined(event.participant, event.at));
        break;
      case 'left': {
        const { id } = event.participant;
        const reload = room.left(id);
        conversation.left(id, reload);
        inBackground(reload);
        break;
      }
      case 'speech':
        if (event.speaking && room.heardStranger(event.participantId, event.at)) startOver();
        if (room.isParticipant(event.participantId)) {
          conversation.speech(event.participantId, event.speaking);
        }
        break;
      case 'line':
        if (event.final) {
          const { speaker, text } = event;
          room.addLine({ speaker, text, at: saidAt(event.startSeconds) });
        }
        break;
    }
  }

  /** How long after the recording started we connected. Null when we never heard that we did. */
  const msAfter = (startedAt: Date): number | null =>
    connectedAt === null ? null : connectedAt.getTime() - startedAt.getTime();

  const heardFromStart = (startedAt: Date) => {
    const ms = msAfter(startedAt);
    return ms !== null && ms < ROOM.connectedWithinMs;
  };

  /** A line is written down after it was said, and someone may have joined in between. */
  const saidAt = (startSeconds: number): Date =>
    recordingStartedAt === null
      ? new Date()
      : new Date(recordingStartedAt.getTime() + startSeconds * 1_000);

  function onPage(message: PageMessage) {
    switch (message.kind) {
      case 'playback':
        conversation.playback(message.event);
        break;
      case 'played':
        conversation.played(message.id);
        break;
      case 'talkedOver':
        conversation.talkedOver(message.voicedMs);
        break;
    }
  }

  /** The answer in progress was for the people here before. */
  function startOver(roomReady: Promise<void> = Promise.resolve()) {
    conversation.listenersChanged(roomReady);
    inBackground(roomReady);
  }

  /**
   * A failed reload leaves memory off (after a join) or narrower than needed (after a
   * leave), never wider, so the meeting goes on.
   */
  function inBackground(reload: Promise<void>) {
    reload.catch(() => log('room lookup failed'));
  }

  function sayMemoryIsOff(why: NonNullable<Found['memoryOff']>) {
    if (saidMemoryIsOff.has(why)) return;
    saidMemoryIsOff.add(why);
    void post(MEMORY_OFF[why]);
  }

  /** False when it didn't get there. */
  async function post(message: string): Promise<boolean> {
    if (botId === null) return false;
    try {
      await deps.sendChat(botId, message);
      return true;
    } catch {
      log('chat post failed');
      return false;
    }
  }

  return {
    page: (link: PageLink) => {
      page = link;
      // It plays nothing yet, whatever the page before it was saying.
      conversation.playback('lost');
      log('page connected');
      return {
        audio: (pcm: Uint8Array) => transcription.send(pcm),
        message: onPage,
        closed: () => {
          // A new page may have come before the old one was gone.
          if (page !== link) return;
          page = null;
          conversation.playback('lost');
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
      room.lostConnection(new Date());
      conversation.listenersUnknown();
    },

    close: () => {
      clearInterval(timeCheck);
      room.close();
      conversation.close();
      transcription.close();
      voice.close();
    },
  };
}

/** The voice opens after the answers that use it, so it is looked up on each call. */
const throughSpeaker = (voice: () => SpeechStream): ConversationOptions<Found>['speech'] => ({
  say: (text) => voice().say(text),
  clear: () => voice().clear(),
});

/** The bot may open Eara's page late, or lose it. */
const throughPage = (page: () => PageLink | null): ConversationOptions<Found>['output'] => ({
  audio: (pcm) => page()?.audio(pcm),
  burst: (label) => page()?.send({ kind: 'burst', label }),
  mark: (id) => page()?.send({ kind: 'mark', id }),
  stop: () => page()?.send({ kind: 'stop' }),
  isOn: () => page() !== null,
});
