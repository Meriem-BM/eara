import { errorKind } from '../common/log.ts';
import { isAsking } from '../hearing/lines.ts';
import type {
  Awaited,
  BackgroundDeps,
  HandedOver,
  Ready,
  Task,
  WorkResult,
} from '../types/background.ts';

// Work that goes on while people keep talking. What comes of it waits for a pause, and is shown
// when none comes, where it can be. Someone who joins hears nothing of what was found before them.

export type Background = ReturnType<typeof createBackground>;

export function createBackground(deps: BackgroundDeps) {
  const { worker, name, limits, phrases, show } = deps;
  const tasks = new Map<number, Task>();
  const awaited = new Map<string, Awaited>();
  /** Not known to have reached anyone yet, and how it gets there. */
  const onTheWay = new Map<Ready, 'said' | 'shown'>();
  let ready: Ready[] = [];
  let started = 0;
  let audience = 0;
  const ticker = setInterval(sayNext, limits.tickMs);

  /** `answered` is what it asked them before, when this is their answer. */
  function start(request: HandedOver, answered: Awaited | null = null): boolean {
    const firstName = worker.nameOf(request.asker);
    if (firstName === null) return false;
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
      audience,
      abort,
      signal: abort.signal,
    };
    tasks.set(task.id, task);
    void work(task);
    return true;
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
    const ended = readyFrom(task, result);
    const kept = task.audience === audience ? ended : forNewcomers(ended);
    if (kept !== null) ready.push(kept);
  }

  function readyFrom(task: Task, result: WorkResult): Ready {
    if (result.kind === 'failed') return couldNot(task);
    const text = result.text.replace(/\s+/g, ' ').trim();
    switch (result.kind) {
      case 'needs_approval':
        return askThem(task, `${task.firstName}, ${text}`, 'approval');
      case 'needs_answer':
        return askThem(task, `${task.firstName}, ${text}`, 'question');
      case 'refused':
        return tellThem(task, text);
      case 'answer': {
        const words = task.kind === 'reply' ? text : `About ${task.topic}: ${text}`;
        return { ...tellThem(task, words), note: result.note ?? null };
      }
    }
  }

  function couldNot(task: Task): Ready {
    if (task.answers === 'approval') return tellThem(task, phrases.unsure);
    const offersLater = worker.offersLater === true && task.kind !== 'later';
    return offersLater
      ? askThem(task, phrases.tooLong(task.topic), 'later')
      : tellThem(task, phrases.failed);
  }

  /** Says it to them, then waits for what they answer. */
  const askThem = (task: Task, text: string, kind: Awaited['kind']): Ready => {
    const { asker, topic, request, thread } = task;
    return { ...tellThem(task, text), awaited: { asker, topic, request, thread, kind, at: 0 } };
  };

  const tellThem = (task: Task, text: string): Ready => ({
    ...toSay(text, task.asker),
    forNewcomers: task.answers === 'approval' ? phrases.doneBefore(task.firstName) : null,
  });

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
    const quiet = deps.isQuiet();
    const mayShow = show !== undefined && Date.now() - next.since >= limits.showAfterMs;
    if (!quiet && !mayShow) return;
    ready = ready.filter((item) => item !== next);

    const isSaid = quiet && deps.isHeard();
    onTheWay.set(next, isSaid ? 'said' : 'shown');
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
   * didn't is said once more.
   */
  function arrived(item: Ready, reached: boolean) {
    // Gone when it was dropped meanwhile.
    if (!onTheWay.delete(item)) return;
    if (!reached) {
      if (!item.again) ready.push({ ...item, again: true, since: Date.now(), note: null });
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
    handOver: (request: HandedOver): void => {
      const theirs = [...tasks.values()].filter(({ asker }) => asker === request.asker);
      if (theirs.length >= limits.maxPerPerson) {
        ready.push(toSay(phrases.busy, request.asker));
      } else if (!start(request)) {
        ready.push(toSay(phrases.notHere, request.asker));
      }
    },

    awaits: (asker: string): boolean => awaitedFrom(asker) !== null,

    /**
     * What someone said after the assistant asked them something. False when it isn't an answer to that.
     * `alone` is false when others were heard too, so the words may not be theirs.
     */
    reply: (asker: string, text: string, alone: boolean): boolean => {
      const waiting = awaitedFrom(asker);
      if (waiting === null || text === '') return false;
      if (waiting.kind === 'later' && name.saysNo(text)) {
        awaited.delete(asker);
        deps.say(phrases.okay, asker);
        return true;
      }
      const isOnlyYes = name.saysYes(text);
      const isYes = isOnlyYes || name.startsWithYes(text);
      if (waiting.kind === 'later' && !isYes) return false;
      if (waiting.kind === 'approval' && isAsking(text) && !isYes) return false;
      if (waiting.kind === 'approval' && !alone) {
        deps.say(phrases.whoSaidThat(worker.nameOf(asker) ?? 'sorry'), asker);
        return true;
      }

      awaited.delete(asker);
      // A yes to doing it later is about the request, with what else they said: "yes, on Monday".
      const later = isOnlyYes ? waiting.request : `${waiting.request} ${text}`;
      const question = waiting.kind === 'later' ? later : text;
      const taken = start({ asker, topic: waiting.topic, question }, waiting);
      if (taken) deps.say(phrases.okay, asker);
      return taken;
    },

    /** Drops what this person asked for. False when there was nothing. */
    neverMind: (asker: string): boolean => {
      // What they already said yes to goes on, and they hear how it went.
      const theirs = [...tasks.values()].filter(
        (task) => task.asker === asker && task.answers !== 'approval',
      );
      for (const task of theirs) cancel(task);
      const unsaid = [...onTheWay.keys(), ...ready].filter(
        (item) => item.to === asker && item.forNewcomers === null,
      );
      for (const item of unsaid) onTheWay.delete(item);
      ready = ready.filter((item) => !unsaid.includes(item));
      const waited = awaited.delete(asker);
      const dropped = theirs.length > 0 || waited || unsaid.length > 0;
      if (dropped) deps.say(phrases.dropped, null);
      return dropped;
    },

    /** They don't want to hear it. What is being shown can still be read. */
    dropWhatIsSaid: (): void => {
      for (const [item, how] of onTheWay) if (how === 'said') onTheWay.delete(item);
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
      // A change they said yes to goes on. Everything else was for the people here before.
      const lost = [...tasks.values()].filter(({ answers }) => answers !== 'approval');
      for (const task of lost) cancel(task);
      const kept = ready.flatMap((item) => forNewcomers(item) ?? []);
      const asking = [...onTheWay.keys()].filter((item) => item.awaited !== null);
      const unsaid = ready.length - kept.length;
      const dropped = lost.length + awaited.size + asking.length + unsaid;
      awaited.clear();
      onTheWay.clear();
      ready = kept;
      if (dropped > 0) {
        const text = phrases.listenersChanged;
        ready.push({ ...toSay(text, null), forNewcomers: text });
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

const toSay = (text: string, to: string | null): Ready => ({
  text,
  to,
  since: Date.now(),
  note: null,
  awaited: null,
  again: false,
  forNewcomers: null,
});

/** What is left to say of it once someone came. Null for nothing. */
const forNewcomers = (item: Ready): Ready | null =>
  item.forNewcomers === null
    ? null
    : { ...item, text: item.forNewcomers, note: null, awaited: null };
