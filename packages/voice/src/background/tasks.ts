import { errorKind } from '../common/log.ts';
import type {
  Awaited,
  BackgroundDeps,
  HandedOver,
  Heard,
  Meaning,
  Ready,
  Task,
  WorkResult,
} from '../types/background.ts';
import { forNewcomers, readyFrom, toSay } from './ready.ts';

// Work that goes on while people keep talking. What comes of it waits for a pause, and is shown
// when none comes, where it can be. Someone who joins hears nothing of what was found before them.

export type Background = ReturnType<typeof createBackground>;

export function createBackground(deps: BackgroundDeps) {
  const { worker, name, limits, phrases, show } = deps;
  const tasks = new Map<number, Task>();
  const awaited = new Map<string, Awaited>();
  /** Not known to have reached anyone yet, and how it gets there. */
  const onTheWay = new Map<Ready, { how: 'said' | 'shown'; since: number }>();
  let ready: Ready[] = [];
  let started = 0;
  let audience = 0;
  const ticker = setInterval(sayNext, limits.tickMs);

  /**
   * The new task's id, or null when nothing may be done for them. `answered` is what it asked them
   * before, when this is their answer.
   */
  function start(
    request: HandedOver,
    answered: Awaited | null = null,
    meaning: Meaning | null = null,
  ): number | null {
    const firstName = worker.nameOf(request.asker);
    if (firstName === null) return null;
    started += 1;
    const abort = new AbortController();
    const kind = answered === null ? 'new' : answered.kind === 'later' ? 'later' : 'reply';
    const earlier = kind === 'reply' ? answered : null;
    const task: Task = {
      ...request,
      id: started,
      firstName,
      request: earlier === null ? request.question : `${earlier.request} ${request.question}`,
      kind,
      // Each request is a thread of its own, so a reply can only be about that one.
      thread: earlier?.thread ?? started,
      answers: answered?.kind ?? null,
      mayChange: answered?.kind === 'approval' && meaning !== 'no',
      onlyShown: false,
      audience,
      abort,
      signal: abort.signal,
      onChange: () => {
        task.mayChange = true;
      },
    };
    tasks.set(task.id, task);
    void work(task);
    return task.id;
  }

  async function work(task: Task) {
    const startedAt = Date.now();
    let result: WorkResult = { kind: 'failed' };
    try {
      result = await worker.run(task);
    } catch (error) {
      deps.log('background work failed', errorKind(error));
    }
    deps.log('background work ended', { outcome: result.kind, ms: Date.now() - startedAt });
    // Gone when it was cancelled.
    if (!tasks.delete(task.id)) return;
    const ended = readyFrom(task, result, { phrases, offersLater: worker.offersLater === true });
    ready.push(task.audience === audience ? ended : (forNewcomers(ended) ?? someoneCame()));
  }

  const someoneCame = (): Ready => {
    const text = phrases.listenersChanged;
    return { ...toSay(text, null), forNewcomers: text };
  };

  /** One question to a person at a time, or their yes to one could be taken for the other. */
  const mayBeSaid = ({ awaited: asks }: Ready): boolean =>
    asks === null ||
    (awaitedFrom(asks.asker) === null &&
      ![...onTheWay.keys()].some(({ awaited: other }) => other?.asker === asks.asker));

  /** One thing at a time, and only when it interrupts nobody. */
  function sayNext() {
    // What has to wait for an answer first isn't late yet.
    ready = ready.map((item) => (mayBeSaid(item) ? item : { ...item, since: Date.now() }));
    const next = ready.find(mayBeSaid);
    if (next === undefined) return;
    const mustShow = show !== undefined && next.onlyShown;
    const mayBeHeard = !mustShow && deps.isQuiet();
    const mayShow = show !== undefined && Date.now() - next.since >= limits.showAfterMs;
    if (!mayBeHeard && !mustShow && !mayShow) return;
    ready = ready.filter((item) => item !== next);

    const isSaid = mayBeHeard && deps.isHeard();
    onTheWay.set(next, { how: isSaid ? 'said' : 'shown', since: Date.now() });
    if (isSaid) {
      deps.say(next.text, next.to, (heard) => arrived(next, heard));
    } else {
      show?.(asShown(next)).then(
        (shown) => arrived(next, shown),
        () => arrived(next, false),
      );
    }
    if (next.note !== null) void show?.(next.note);
  }

  /**
   * Only once it reached them can they answer: a yes to something nobody heard isn't a yes to it. What
   * didn't is said once more, or shown when they heard most of it.
   */
  function arrived(item: Ready, reached: boolean) {
    const way = onTheWay.get(item);
    // Gone when it was dropped meanwhile.
    if (way === undefined) return;
    onTheWay.delete(item);
    if (!reached) {
      const mostHeard = way.how === 'said' && Date.now() - way.since >= limits.mostHeardMs;
      const onlyShown = item.onlyShown || mostHeard;
      if (!item.again) {
        ready.push({ ...item, again: true, onlyShown, since: Date.now(), note: null });
      }
    } else if (item.awaited !== null) {
      awaited.set(item.awaited.asker, { ...item.awaited, at: Date.now() });
    }
  }

  const asShown = ({ text, awaited: asks }: Ready): string =>
    asks === null || deps.callName === null
      ? text
      : `${text} ${phrases.howToAnswer(deps.callName)}`;

  function awaitedFrom(asker: string): Awaited | null {
    const waiting = awaited.get(asker);
    if (waiting === undefined) return null;
    if (Date.now() - waiting.at < limits.awaitReplyMs) return waiting;
    awaited.delete(asker);
    return null;
  }

  return {
    /** The task it became, or null when it isn't taken on. */
    handOver: (request: HandedOver): number | null => {
      const theirs = [...tasks.values()].filter(({ asker }) => asker === request.asker);
      if (theirs.length >= limits.maxPerPerson) {
        ready.push(toSay(phrases.busy, request.asker));
        return null;
      }
      const taskId = start(request);
      if (taskId === null) ready.push(toSay(phrases.notHere, request.asker));
      return taskId;
    },

    /**
     * They went on with this request, so it is asked again as a whole. False when it is too late for
     * that: it changed something, or they were told what came of it.
     */
    takeBack: (taskId: number): boolean => {
      const task = tasks.get(taskId);
      if (task !== undefined) {
        if (!task.mayChange) cancel(task);
        return !task.mayChange;
      }
      const unsaid = ready.find((item) => item.taskId === taskId && item.forNewcomers === null);
      ready = ready.filter((item) => item !== unsaid);
      return unsaid !== undefined;
    },

    /** What it asked this person and waits to hear about. */
    awaits: (asker: string): Awaited['kind'] | null => awaitedFrom(asker)?.kind ?? null,

    /** What someone answered. False when nothing can be done with it. */
    reply: (asker: string, { text, words, alone }: Heard, meaning: Meaning): boolean => {
      const waiting = awaitedFrom(asker);
      if (waiting === null) return false;
      if (waiting.kind === 'later' && meaning === 'no') {
        awaited.delete(asker);
        deps.say(phrases.okay, asker);
        return true;
      }
      if (waiting.kind === 'approval' && !alone) {
        deps.say(phrases.whoSaidThat(worker.nameOf(asker) ?? 'sorry'), asker);
        return true;
      }

      awaited.delete(asker);
      // A yes to doing it later is about the request, with what else they said: "yes, on Monday".
      const later = name.saysYes(words) ? waiting.request : `${waiting.request} ${text}`;
      const question = waiting.kind === 'later' ? later : text;
      const taken = start({ asker, topic: waiting.topic, question }, waiting, meaning) !== null;
      if (taken) deps.say(phrases.okay, asker);
      return taken;
    },

    /** Drops what this person asked for. False when there was nothing. */
    neverMind: (asker: string): boolean => {
      const theirs = [...tasks.values()].filter((task) => task.asker === asker);
      const untold = [...onTheWay.keys(), ...ready].filter((item) => item.to === asker);
      // What was changed, or may be, goes on, and they hear how it went.
      const stopped = theirs.filter((task) => !task.mayChange);
      const unsaid = untold.filter((item) => item.forNewcomers === null);
      for (const task of stopped) cancel(task);
      for (const item of unsaid) onTheWay.delete(item);
      ready = ready.filter((item) => !unsaid.includes(item));
      const waited = awaited.delete(asker);
      const isDropped = stopped.length > 0 || waited || unsaid.length > 0;
      if (!isDropped && theirs.length + untold.length === 0) return false;
      deps.say(isDropped ? phrases.dropped : phrases.tooLate, null);
      return true;
    },

    /** They don't want to hear it. What is being shown can still be read. */
    dropWhatIsSaid: (): void => {
      for (const [item, { how }] of onTheWay) if (how === 'said') onTheWay.delete(item);
    },

    /** They asked for quiet. What is still being worked on doesn't break it later. */
    onlyShow: (): void => {
      for (const task of tasks.values()) task.onlyShown = true;
      ready = ready.map((item) => ({ ...item, onlyShown: true }));
    },

    /** Nobody can tell who is here any more. What is running goes on, and nothing more is said of it. */
    goQuiet: (): void => {
      tasks.clear();
      awaited.clear();
      onTheWay.clear();
      ready = [];
    },

    /** Someone came. */
    startOver: (): void => {
      audience += 1;
      // A change that may be made goes on. Everything else was for the people here before.
      const lost = [...tasks.values()].filter(({ mayChange }) => !mayChange);
      for (const task of lost) cancel(task);
      const kept = ready.flatMap((item) => forNewcomers(item) ?? []);
      const asking = [...onTheWay.keys()].filter((item) => item.awaited !== null);
      const unsaid = ready.length - kept.length;
      const dropped = lost.length + awaited.size + asking.length + unsaid;
      awaited.clear();
      onTheWay.clear();
      ready = kept;
      if (dropped > 0) ready.push(someoneCame());
    },

    /** What is running goes on: a note asked for with the last words is still saved. */
    close: (): void => clearInterval(ticker),
  };

  function cancel(task: Task) {
    tasks.delete(task.id);
    task.abort.abort();
  }
}
