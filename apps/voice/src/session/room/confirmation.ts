import type { PersonHere } from '@eara/core';
import type { ConfirmPeople } from '../types/room.ts';

// Which people in the call were confirmed by whoever brought Eara. A typed name alone never counts.

interface ConfirmationDeps {
  confirm: ConfirmPeople;
  onConfirmed(): void;
  onFailed(): void;
}

interface Question {
  /** Who it was about, by their id in this call. */
  ids: Set<string>;
  refused: boolean;
  stop: AbortController;
}

export function createConfirmation({ confirm, onConfirmed, onFailed }: ConfirmationDeps) {
  const confirmed = new Set<string>();
  let question: Question | null = null;

  /** An answer to it no longer counts. */
  function withdraw() {
    question?.stop.abort();
    question = null;
  }

  async function ask(people: ReadonlyMap<string, PersonHere>) {
    withdraw();
    const asked = { ids: new Set(people.keys()), refused: false, stop: new AbortController() };
    question = asked;
    let isYes = false;
    try {
      isYes = await confirm([...people.values()], asked.stop.signal);
    } catch {
      if (!asked.stop.signal.aborted) onFailed();
    }
    if (question !== asked) return;
    asked.refused = !isYes;
    if (!isYes) return;
    for (const id of asked.ids) confirmed.add(id);
    question = null;
    onConfirmed();
  }

  return {
    /**
     * Whether everyone here was confirmed. If not, asks about those who weren't, once, and only while
     * whoever brought Eara is here to see them.
     */
    check: (here: ReadonlyMap<string, PersonHere>, inviterIsHere: boolean): boolean => {
      const unknown = new Map([...here].filter(([id]) => !confirmed.has(id)));
      if (unknown.size === 0) {
        withdraw();
        return true;
      }
      const isAsked = [...unknown.keys()].every((id) => question?.ids.has(id));
      if (!isAsked && inviterIsHere) void ask(unknown);
      return false;
    },

    /** They came or left: a yes is for one person and one stay, and never for who comes after. */
    forget: (id: string): void => {
      confirmed.delete(id);
      // After a no, whoever is left is asked about again.
      if (question?.refused) question = null;
      question?.ids.delete(id);
    },

    withdraw,
  };
}
