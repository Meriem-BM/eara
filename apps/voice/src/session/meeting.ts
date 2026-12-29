import { botIdOf, parseRecallEvent } from '@eara/channels';
import type { SpeechStream } from '@eara/core';
import { BACKGROUND, ROOM } from '../common/constants/limits.ts';
import { AFTERWARDS, MEMORY_OFF, sourceLine, TIME_IS_UP } from '../common/constants/phrases.ts';
import { errorKind } from '../common/log.ts';
import type { PageLink, PageMessage } from '../common/messages.ts';
import { createAnswerFlow } from './answer/flow.ts';
import { createBackground } from './background/tasks.ts';
import { createConversation } from './conversation.ts';
import { createRoom } from './room/room.ts';
import type { Found, PlaybackDeps } from './types/answer.ts';
import type { MeetingDeps } from './types/meeting.ts';

export function openMeeting(deps: MeetingDeps) {
  const { botName, log, telemetry } = deps;
  let page: PageLink | null = null;
  let botId: string | null = null;
  let connectedAt: Date | null = null;
  let recordingStartedAt: Date | null = null;
  let saidMemoryIsOff = false;

  const { workspaceId } = deps.session;
  /** Its model calls are counted to this meeting. */
  const counted = <T>(run: () => T): T =>
    telemetry === undefined ? run() : telemetry.inMeeting({ workspaceId, botId }, run);

  const room = createRoom({
    session: deps.session,
    reader: deps.reader,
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
    context: (asker) => ({
      recent: room.recent(),
      names: room.keyterms(),
      canHandOver: room.asker(asker) !== null,
    }),
    onHandedOver: (request) => {
      noteSaid(AFTERWARDS.workingOn(request.topic));
      background.handOver(request);
    },
    onAsked: room.asked,
    onFailed: (step, error) => log('model call failed', { step, ...errorKind(error) }),
    onAnswered: ({ text, found }) => {
      noteSaid(text);
      postSource(found);
    },
    onEnded: (timing) => telemetry?.recordSpokenAnswer({ ...timing, workspaceId, botId }),
  });

  const background = createBackground({
    run: ({ scope, channelRef, question, signal }) =>
      counted(() =>
        deps.askAgent({
          scope,
          surface: 'voice',
          origin: 'voice',
          channelRef,
          question,
          signal,
          place: { kind: 'group', name: deps.session.title },
          recentMessages: room.lastLines(BACKGROUND.recentLines),
          meeting: { roomRef: roomRef(), title: deps.session.title },
        }),
      ),
    asker: room.asker,
    roomRef,
    isQuiet: () => conversation.isQuiet(),
    say,
    post: (text) => {
      noteSaid(text);
      post(text);
    },
    log,
  });

  const conversation = createConversation({
    answer,
    background,
    addressChecker: {
      version: deps.addressChecker.version,
      check: (input) => counted(() => deps.addressChecker.check(input)),
    },
    participantNames: room.participantNames(),
    log,
  });

  const transcription = deps.transcriber.open(room.keyterms(), conversation.turn);
  const voice = deps.speaker.open(answer.speech);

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

  /** Out loud, or in the chat while Eara's page is gone. */
  function say(text: string, to: string | null) {
    noteSaid(text);
    if (page === null) {
      post(text);
      return;
    }
    answer.announce(text);
    conversation.expectSound();
    if (to !== null) conversation.listenTo(to);
  }

  /** Kept with what was said, so the next question can be about it. */
  function noteSaid(text: string) {
    room.addLine({ speaker: botName, text, at: new Date() });
  }

  function onRecall(json: unknown) {
    botId ??= botIdOf(json);
    const event = parseRecallEvent(json);
    switch (event?.kind) {
      case 'joined':
        recordingStartedAt = event.recordingStartedAt;
        if (!heardFromStart(recordingStartedAt)) room.missedTheStart(event.at);
        startOver(room.joined(event.participant, event.at));
        break;
      case 'left':
        // What was found for them too may be less than the others can see.
        inBackground(room.left(event.participant.id).then(answer.forgetSearch));
        break;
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

  const heardFromStart = (startedAt: Date) =>
    connectedAt !== null && connectedAt.getTime() - startedAt.getTime() < ROOM.connectedWithinMs;

  /** A line is written down after it was said, and someone may have joined in between. */
  const saidAt = (startSeconds: number): Date =>
    recordingStartedAt === null
      ? new Date()
      : new Date(recordingStartedAt.getTime() + startSeconds * 1_000);

  function onPage(message: PageMessage) {
    if (message.kind === 'playback') conversation.playback(message.event === 'started');
    else conversation.talkedOver(message.voicedMs);
  }

  /** The answer in progress was for the people here before. */
  function startOver(roomReady: Promise<void> = Promise.resolve()) {
    answer.startOver(roomReady);
    background.startOver();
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
      // A page that dropped while Eara was talking never said that it stopped.
      conversation.playback(false);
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
      room.lostConnection(new Date());
      startOver();
    },

    close: () => {
      clearInterval(timeCheck);
      background.close();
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
