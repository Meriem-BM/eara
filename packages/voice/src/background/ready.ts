import type { VoicePhrases } from '../common/phrases.ts';
import type { Awaited, Ready, Task, WorkResult } from '../types/background.ts';

// What is said of work once it ended, and what is left to say of it when someone joined since.

interface ReadyDeps {
  phrases: VoicePhrases;
  offersLater: boolean;
}

export function readyFrom(task: Task, result: WorkResult, deps: ReadyDeps): Ready {
  if (result.kind === 'failed') return couldNot(task, deps);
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
      return {
        ...tellThem(task, words),
        note: result.note ?? null,
        forNewcomers: task.mayChange ? deps.phrases.doneBefore(task.firstName) : null,
      };
    }
  }
}

function couldNot(task: Task, { phrases, offersLater }: ReadyDeps): Ready {
  if (task.mayChange) return { ...tellThem(task, phrases.unsure), forNewcomers: phrases.unsure };
  if (task.answers === 'approval') return tellThem(task, phrases.failed);
  return offersLater && task.kind !== 'later'
    ? askThem(task, phrases.tooLong(task.topic), 'later')
    : tellThem(task, phrases.failed);
}

/** Says it to them, then waits for what they answer. */
function askThem(task: Task, text: string, kind: Awaited['kind']): Ready {
  const { asker, topic, request, thread } = task;
  return { ...tellThem(task, text), awaited: { asker, topic, request, thread, kind, at: 0 } };
}

const tellThem = (task: Task, text: string): Ready => ({
  ...toSay(text, task.asker),
  taskId: task.id,
  onlyShown: task.onlyShown,
});

export const toSay = (text: string, to: string | null): Ready => ({
  taskId: null,
  text,
  to,
  since: Date.now(),
  note: null,
  awaited: null,
  again: false,
  onlyShown: false,
  forNewcomers: null,
});

/** What is left to say of it once someone came. Null for nothing. */
export const forNewcomers = (item: Ready): Ready | null =>
  item.forNewcomers === null
    ? null
    : { ...item, text: item.forNewcomers, note: null, awaited: null };
