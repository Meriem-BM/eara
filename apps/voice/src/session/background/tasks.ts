import { type AgentReply, isEaraError } from '@eara/core';
import { BACKGROUND } from '../../common/constants/limits.ts';
import { AFTERWARDS } from '../../common/constants/phrases.ts';
import { errorKind } from '../../common/log.ts';
import { isAsking, isYes } from '../hearing/wake-word.ts';
import type {
  Awaited,
  BackgroundDeps,
  HandedOver,
  Ready,
  Task,
  Work,
} from '../types/background.ts';
import { sourcesOf, spoken } from './wording.ts';

// Work that goes on while people keep talking. What comes of it waits for a pause, and is posted in
// the chat when none comes. Someone who joins hears nothing of what was found before them.

export type Background = ReturnType<typeof createBackground>;

export function createBackground(deps: BackgroundDeps) {
  const tasks = new Map<number, Task>();
  const awaited = new Map<string, Awaited>();
  let ready: Ready[] = [];
  let started = 0;
  const ticker = setInterval(sayNext, BACKGROUND.tickMs);

  function start(
    request: HandedOver,
    options: { reply?: Awaited; lastTry?: boolean } = {},
  ): boolean {
    const asker = deps.asker(request.asker);
    if (asker === null) return false;
    started += 1;
    const roomRef = deps.roomRef();
    const task: Task = {
      ...request,
      id: started,
      firstName: asker.firstName,
      roomRef,
      // Each request is a conversation of its own, so a reply can only be about that one.
      channelRef: options.reply?.channelRef ?? `${roomRef}${started}`,
      abort: new AbortController(),
      answers: options.reply?.kind === 'later' ? null : (options.reply?.kind ?? null),
      lastTry: options.lastTry ?? false,
    };
    tasks.set(task.id, task);
    void work(task, asker.scope);
    return true;
  }

  async function work(task: Task, scope: Work['scope']) {
    const startedAt = Date.now();
    const { channelRef, question, abort } = task;
    let ended: Ready;
    let outcome: string;
    try {
      const reply = await deps.run({ scope, channelRef, question, signal: abort.signal });
      outcome = reply.outcome;
      ended = readyFrom(task, reply);
    } catch (error) {
      outcome = 'failed';
      deps.log('background work failed', errorKind(error));
      ended =
        isEaraError(error) && error.code === 'limit_reached'
          ? toSay(task, AFTERWARDS.noneLeft)
          : couldNot(task);
    }
    deps.log('background work ended', { outcome, ms: Date.now() - startedAt });
    // Gone when it was cancelled.
    if (!tasks.delete(task.id)) return;
    const kept = task.roomRef === deps.roomRef() ? ended : forNewcomers(ended);
    if (kept !== null) ready.push(kept);
  }

  function readyFrom(task: Task, reply: AgentReply): Ready {
    const text = spoken(reply.answer);
    const wait = { ...task, at: 0 };
    const toThem = `${task.firstName}, ${text}`;
    switch (reply.outcome) {
      case 'needs_approval':
        return toSay(task, toThem, { awaited: { ...wait, kind: 'approval' } });
      case 'needs_clarification':
        return toSay(task, toThem, { awaited: { ...wait, kind: 'question' } });
      case 'budget_exhausted':
      case 'unavailable':
      case 'escalated':
        return couldNot(task);
      default: {
        const words = task.answers === null ? `About ${task.topic}: ${text}` : text;
        return toSay(task, words, { sources: sourcesOf(reply) });
      }
    }
  }

  function couldNot(task: Task): Ready {
    if (task.answers === 'approval') return toSay(task, AFTERWARDS.unsure);
    if (task.lastTry) return toSay(task, AFTERWARDS.failed);
    const awaited: Awaited = { ...task, kind: 'later', at: 0 };
    return toSay(task, AFTERWARDS.tooLong(task.topic), { awaited });
  }

  /** One thing at a time, and only when it interrupts nobody. */
  function sayNext() {
    const [next] = ready;
    if (next === undefined) return;
    const quiet = deps.isQuiet();
    if (!quiet && Date.now() - next.since < BACKGROUND.postAfterMs) return;
    ready = ready.slice(1);

    // Only now: a yes to something nobody heard yet isn't a yes to it.
    if (next.awaited !== null) awaited.set(next.awaited.asker, { ...next.awaited, at: Date.now() });
    if (quiet) deps.say(next.text, next.to);
    else deps.post(next.text);
    if (next.sources !== null) deps.post(next.sources);
  }

  function awaitedFrom(asker: string): Awaited | null {
    const waiting = awaited.get(asker);
    if (waiting === undefined) return null;
    if (Date.now() - waiting.at < BACKGROUND.awaitReplyMs) return waiting;
    awaited.delete(asker);
    return null;
  }

  return {
    handOver: (request: HandedOver): void => {
      const theirs = [...tasks.values()].filter(({ asker }) => asker === request.asker);
      if (theirs.length >= BACKGROUND.maxPerPerson) {
        ready.push(toSay(request, AFTERWARDS.busy));
      } else if (!start(request)) {
        ready.push(toSay(request, AFTERWARDS.notHere));
      }
    },

    awaits: (asker: string): boolean => awaitedFrom(asker) !== null,

    /**
     * What someone said after Eara asked them something. False when it isn't an answer to that.
     * `alone` is false when others were heard too, so the words may not be theirs.
     */
    reply: (asker: string, text: string, alone: boolean): boolean => {
      const waiting = awaitedFrom(asker);
      if (waiting === null || text === '') return false;
      if (waiting.kind !== 'question' && isAsking(text) && !isYes(text)) return false;
      if (waiting.kind === 'later' && !isYes(text)) return false;
      if (waiting.kind === 'approval' && !alone) {
        const name = deps.asker(asker)?.firstName ?? 'sorry';
        deps.say(AFTERWARDS.whoSaidThat(name), asker);
        return true;
      }

      awaited.delete(asker);
      const { topic, question } = waiting;
      const taken =
        waiting.kind === 'later'
          ? start({ asker, topic, question: AFTERWARDS.noteThis(question) }, { lastTry: true })
          : start({ asker, topic, question: text }, { reply: waiting });
      if (taken) deps.say(AFTERWARDS.okay, asker);
      return taken;
    },

    /** Drops what this person asked for. False when there was nothing. */
    neverMind: (asker: string): boolean => {
      // What they already said yes to goes on, and they hear how it went.
      const theirs = [...tasks.values()].filter(
        (task) => task.asker === asker && task.answers !== 'approval',
      );
      for (const task of theirs) cancel(task);
      const waited = awaited.delete(asker);
      const before = ready.length;
      ready = ready.filter((item) => item.to !== asker || item.forNewcomers !== null);
      const dropped = theirs.length > 0 || waited || ready.length < before;
      if (dropped) deps.say(AFTERWARDS.dropped, null);
      return dropped;
    },

    /** Someone joined, or we can't tell who is here any more. */
    startOver: (): void => {
      // A change they said yes to goes on. Everything else was for the people here before.
      const lost = [...tasks.values()].filter(({ answers }) => answers !== 'approval');
      for (const task of lost) cancel(task);
      const kept = ready.flatMap((item) => forNewcomers(item) ?? []);
      const dropped = lost.length + awaited.size + ready.length - kept.length;
      awaited.clear();
      ready = kept;
      if (dropped > 0) {
        const text = AFTERWARDS.someoneJoined;
        ready.push({ ...toSay({ asker: '' }, text), to: null, forNewcomers: text });
      }
    },

    /** What is running goes on: a note asked for with the last words is still saved. */
    close: (): void => clearInterval(ticker),
  };

  function cancel(task: Task) {
    tasks.delete(task.id);
    task.abort.abort();
  }
}

const toSay = (
  { asker, ...task }: Pick<HandedOver, 'asker'> & Partial<Pick<Task, 'answers' | 'firstName'>>,
  text: string,
  more: Partial<Pick<Ready, 'sources' | 'awaited'>> = {},
): Ready => ({
  text,
  to: asker,
  since: Date.now(),
  sources: null,
  awaited: null,
  forNewcomers: task.answers === 'approval' ? AFTERWARDS.doneBefore(task.firstName ?? '') : null,
  ...more,
});

/** What is left to say of it once someone joined. Null for nothing. */
const forNewcomers = (item: Ready): Ready | null =>
  item.forNewcomers === null
    ? null
    : { ...item, text: item.forNewcomers, sources: null, awaited: null };
