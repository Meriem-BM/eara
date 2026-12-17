import { parseRecallEvent } from '@eara/channels';
import { createFloor, type FloorAction, type FloorEvent } from '../src/session/floor.ts';
import { type FluxTurn, openFlux, openSpeech } from './deepgram.ts';
import { answer, isForEara, searchMemory, warmModel } from './llm.ts';
import type { Metrics } from './metrics.ts';

const EARA_VOICE = process.env.EARA_VOICE ?? 'aura-2-andromeda-en';
const FILLER = 'One sec, let me check.';

// How a name the transcriber mishears at the start of a line still means Eara. Only the
// first word (after a greeting) is mapped; "Sarah" is left alone, a participant has it.
// Matched by sound: a vowel, "r" or "rr", then "a" or "ah" (Era, Eira, Ira, Ara, Aira, Erra, Erah).
const ALIASES = /^((?:hey|hi|ok|okay)[,\s]+)?((?:e|a|i|ei|ai|ay|ea|ee|ey)r{1,2}(?:a|ah))\b/i;
const BACKCHANNEL = /^(mm+|mm-hm+|mhm|uh-huh|yeah|yep|yes|ok|okay|right|sure|got it)[.!,]?$/i;
const same = (a: string, b: string) =>
  a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');
const normalize = (text: string) => {
  const match = text.trim().match(ALIASES);
  return {
    text: match ? text.trim().replace(ALIASES, '$1Eara') : text,
    heardAs: match?.[2]?.toLowerCase() ?? null,
  };
};

export interface PageLink {
  sendAudio: (pcm: Buffer) => void;
  sendJson: (message: object) => void;
}

export function createSession(metrics: Metrics) {
  const floor = createFloor({ yieldAfterMs: 8000, interruptAfterMs: 500, speakUpGapMs: 1500 });
  let page: PageLink | null = null;
  let hasFloor = false;
  let addresser: string | null = null;
  let agentPlaying = false;
  const names = new Map<string, string>();
  const talking = new Set<string>();
  let lastTalker: string | null = null;
  let lastVoiceOnAt = 0;
  let lastFluxEnd: { text: string; at: number } | null = null;
  // Memory is searched from the moment Eara hears its name, while the question goes on.
  let prefetch: { at: number; found: string | null; done: Promise<string> } | null = null;
  const search = () => {
    const entry: { at: number; found: string | null; done: Promise<string> } = {
      at: Date.now(),
      found: null,
      done: searchMemory(),
    };
    entry.done.then((found) => {
      entry.found = found;
    });
    prefetch = entry;
    return entry;
  };

  // One answer at a time. Audio is held until the turn is surely over.
  let generation: {
    id: number;
    abort: AbortController;
    released: boolean;
    held: Buffer[];
    question: string;
  } | null = null;
  let generations = 0;
  let droppingSpeech = false;
  const history: Array<Record<string, unknown>> = [];

  const speech = openSpeech(
    EARA_VOICE,
    (pcm) => {
      if (droppingSpeech || generation === null) return;
      if (generation.released) page?.sendAudio(pcm);
      else generation.held.push(pcm);
    },
    (type) => {
      if (type === 'Cleared') droppingSpeech = false;
      if (type !== 'Flushed' && type !== 'Metadata') metrics.record('speech.control', { type });
    },
  );

  // Names the transcriber should expect: Eara, what memory knows, and who is in the call.
  const MEMORY_NAMES = ['Fernway', 'Lina', 'Omar Said', 'billing migration', 'onboarding emails'];
  const keyterms = () => [
    'Eara',
    ...MEMORY_NAMES,
    ...[...names.values()].map((name) => name.replace(/\s*\(test\)$/, '')),
  ];
  const flux = openFlux(onFluxTurn, (state) => metrics.record('flux.state', { state }), keyterms());
  const currentTalker = () => [...talking].at(-1) ?? lastTalker ?? 'unknown';
  let floorSpeaker: string | null = null;

  function act(actions: FloorAction[]) {
    for (const action of actions) {
      if (action.kind === 'open') {
        hasFloor = true;
        addresser = action.addresser;
        metrics.record('floor.open', { addressedAfterMs: Date.now() - lastVoiceOnAt });
        search();
        // Flux may already have the whole question (the floor opened from Recall's text).
        if (lastFluxEnd !== null && Date.now() - lastFluxEnd.at < 1500) {
          start(lastFluxEnd.text, true);
          lastFluxEnd = null;
        }
      } else if (action.kind === 'close') {
        hasFloor = false;
        metrics.record('floor.close');
        cancel('floor closed');
      } else if (action.kind === 'stopSpeaking') {
        metrics.record('floor.stopSpeaking');
        cancel('stop speaking');
      }
    }
  }

  const handle = (event: FloorEvent) => act(floor.handle(event, new Date()));

  function onFluxTurn(turn: FluxTurn) {
    const { text, heardAs } = normalize(turn.transcript);
    if (turn.event === 'StartOfTurn') metrics.record('flux.start', { turn: turn.turnIndex });
    // The scripted voices only, never a real person: what Flux wrote at the start of a line.
    if (turn.event === 'EndOfTurn' && !['you', 'setup'].includes(metrics.scenario())) {
      metrics.record('flux.firstWords', {
        words: turn.transcript.split(/\s+/).slice(0, 2).join(' '),
      });
    }
    if (heardAs !== null && (turn.event === 'Update' || turn.event === 'StartOfTurn')) {
      metrics.record('name.heard', {
        source: 'flux',
        heardAs,
        afterMs: Date.now() - lastVoiceOnAt,
      });
    }
    const speakerId = lastTalker ?? 'unknown';
    if (turn.event === 'EndOfTurn') lastFluxEnd = { text, at: Date.now() };
    handle({ kind: 'line', speakerId, text, final: turn.event === 'EndOfTurn' });
    if (turn.event === 'EndOfTurn' && !hasFloor && heardAs === null) {
      void checkAddressed(speakerId, text);
      return;
    }
    if (turn.event === 'EndOfTurn') rememberLine(speakerId, text);
    if (!hasFloor || BACKCHANNEL.test(text.trim())) return;
    // While Eara talks, a turn is only a question once the page has cut Eara off.
    if (agentPlaying) return;
    // Someone other than the person Eara is talking with: not a question for it.
    if (addresser !== null && lastTalker !== null && lastTalker !== addresser) {
      if (turn.event === 'EndOfTurn') metrics.record('answer.skippedOtherSpeaker');
      return;
    }
    if (turn.event === 'EagerEndOfTurn') start(text, false);
    if (turn.event === 'TurnResumed') {
      metrics.record('answer.speculationDropped');
      cancel('turn resumed');
    }
    if (turn.event === 'EndOfTurn') {
      metrics.record('flux.endOfTurn', { afterVoiceOffMs: Date.now() - lastVoiceOffAt });
      if (generation !== null && !generation.released && same(generation.question, text)) release();
      else start(text, true);
    }
  }
  let lastVoiceOffAt = 0;

  // The last few lines of the meeting, as context for the address check (kept in memory only).
  const recentLines: Array<{ speakerId: string; text: string; at: number }> = [];
  function rememberLine(speakerId: string, text: string) {
    recentLines.push({ speakerId, text, at: Date.now() });
    if (recentLines.length > 6) recentLines.shift();
  }

  /**
   * The name matcher missed, but the line may still be for Eara ("Dira, can you…").
   * A short line followed by the same person's next one is read as one: name, pause, question.
   */
  async function checkAddressed(speakerId: string, text: string) {
    const previous = recentLines.at(-1);
    rememberLine(speakerId, text);
    if (BACKCHANNEL.test(text.trim())) return;
    const joined =
      previous !== undefined &&
      previous.speakerId === speakerId &&
      Date.now() - previous.at < 4000 &&
      previous.text.trim().split(/\s+/).length <= 2
        ? `${previous.text} ${text}`
        : text;
    if (joined.trim().split(/\s+/).length < 3) return;
    const startedAt = Date.now();
    let addressed = false;
    try {
      addressed = await isForEara(
        recentLines.slice(0, -1).map((line) => line.text),
        joined,
        AbortSignal.timeout(1500),
      );
    } catch (error) {
      metrics.record('address.checkFailed', { reason: (error as Error).name });
      return;
    }
    metrics.record('address.checked', { addressed, afterMs: Date.now() - startedAt });
    if (!addressed || hasFloor || agentPlaying) return;
    // Lead with the name, so the floor opens exactly as if it were heard; the misheard word stays.
    const asAddressed = `Eara, ${joined.trim()}`;
    handle({ kind: 'line', speakerId, text: asAddressed, final: true });
    if (hasFloor) start(asAddressed, true);
  }

  function start(question: string, released: boolean) {
    const trimmed = question.replace(/^((?:hey|hi|ok|okay)[,\s]+)?Eara[,\s]*/i, '').trim();
    // "Eara," and a pause is not a question yet: wait for the rest.
    if (trimmed.split(/\s+/).filter(Boolean).length < 2) {
      metrics.record('answer.waitingForQuestion');
      return;
    }
    cancel('replaced');
    const abort = new AbortController();
    const id = ++generations;
    generation = { id, abort, released, held: [], question };
    const startedAt = Date.now();
    let firstSentence = true;
    metrics.record('answer.start', { speculative: !released });
    // A follow-up without the name: search now.
    const lookup = prefetch !== null && Date.now() - prefetch.at < 20_000 ? prefetch : search();
    const say = (label: string, text: string) => {
      page?.sendJson({ kind: 'burst', label });
      speech.say(text);
      speech.flush();
    };
    const run = async () => {
      let found = lookup.found;
      // Nearly done: a moment's wait beats saying "one sec" for nothing.
      if (found === null) {
        found = await Promise.race([
          lookup.done,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 300)),
        ]);
      }
      if (found === null) {
        // Still searching when the question ends: say so at once, like a person would.
        metrics.record('answer.searching', { afterMs: Date.now() - startedAt });
        say('filler', FILLER);
        found = await lookup.done;
      }
      if (generation?.id !== id) return null;
      const askedAt = Date.now();
      return answer(trimmed, history.slice(-8), found, {
        onFirstToken: () => metrics.record('answer.firstToken', { afterMs: Date.now() - askedAt }),
        signal: abort.signal,
        onSentence: (sentence) => {
          if (generation?.id !== id) return;
          if (firstSentence) {
            metrics.record('answer.firstSentence', { afterMs: Date.now() - startedAt });
            page?.sendJson({ kind: 'burst', label: 'answer' });
            firstSentence = false;
          }
          speech.say(sentence);
          speech.flush();
        },
      });
    };
    run()
      .then((text) => {
        if (text === null || generation?.id !== id) return;
        history.push({ role: 'user', content: trimmed }, { role: 'assistant', content: text });
        metrics.record('answer.done', { afterMs: Date.now() - startedAt });
      })
      .catch((error: Error) => {
        if (error.name !== 'AbortError' && error.message !== 'aborted')
          metrics.record('answer.error', { message: error.message.slice(0, 200) });
      });
  }

  function release() {
    if (generation === null) return;
    generation.released = true;
    for (const pcm of generation.held) page?.sendAudio(pcm);
    generation.held = [];
    metrics.record('answer.released');
  }

  function cancel(reason: string) {
    if (generation === null) return;
    generation.abort.abort();
    generation = null;
    droppingSpeech = true;
    speech.clear();
    // Never stay mute if the acknowledgement is lost.
    setTimeout(() => {
      droppingSpeech = false;
    }, 400);
    page?.sendJson({ kind: 'stop', reason });
  }

  setInterval(() => handle({ kind: 'tick' }), 50);
  const warm = warmModel();

  return {
    attachPage: (link: PageLink) => {
      page = link;
      metrics.record('page.connected');
    },
    pageAudio: (pcm: Buffer) => flux.send(pcm),
    pageMessage: (message: Record<string, unknown>) => {
      const kind = String(message.kind);
      if (kind === 'voice') {
        if (message.event === 'on') lastVoiceOnAt = Date.now();
        else {
          lastVoiceOffAt = Date.now();
          if (floorSpeaker !== null) {
            handle({ kind: 'speech', speakerId: floorSpeaker, speaking: false });
            floorSpeaker = null;
          }
        }
      }
      // Half a second of real voice: someone has the room. A "mm" never gets here.
      if (kind === 'sustained') {
        floorSpeaker = currentTalker();
        handle({ kind: 'speech', speakerId: floorSpeaker, speaking: true });
      }
      if (kind === 'playback') {
        agentPlaying = message.event === 'started';
        if (message.event === 'started') handle({ kind: 'agentSpeaking', speaking: true });
        if (message.event === 'ended' || message.event === 'stopped')
          handle({ kind: 'agentSpeaking', speaking: false });
      }
      if (kind === 'interrupted') cancel('talked over');
      if (kind !== 'pong') metrics.record(`page.${kind}`, { ...message, kind: undefined });
    },
    recallMessage: (json: unknown) => {
      const event = parseRecallEvent(json);
      if (event === null) {
        const name =
          typeof json === 'object' && json !== null && 'event' in json
            ? String(json.event)
            : 'unknown';
        metrics.record('recall.unparsed', { event: name });
        return;
      }
      if (event.kind === 'joined') {
        names.set(event.participant.id, event.participant.name);
        flux.setKeyterms(keyterms());
      }
      const isEara = (id: string) => names.get(id) === 'Eara';
      if (event.kind === 'speech') {
        if (isEara(event.participantId)) return;
        if (event.speaking) {
          talking.add(event.participantId);
          lastTalker = event.participantId;
        } else talking.delete(event.participantId);
        metrics.record('recall.speech', {
          speaking: event.speaking,
          lagMs: Date.now() - event.at.getTime(),
        });
      }
      if (event.kind === 'line') {
        if (isEara(event.participantId)) return;
        const { text, heardAs } = normalize(event.text);
        if (heardAs !== null) {
          metrics.record('name.heard', {
            source: event.final ? 'recall.final' : 'recall.partial',
            heardAs,
            afterMs: Date.now() - lastVoiceOnAt,
          });
        }
        handle({ kind: 'line', speakerId: event.participantId, text, final: event.final });
      }
    },
    rtt: (ms: number) => metrics.record('page.rtt', { ms }),
    close: () => {
      clearInterval(warm);
      flux.close();
      speech.close();
    },
  };
}
export type Session = ReturnType<typeof createSession>;
