import { createConversation } from '@eara/voice';

// A phone call, played out in the terminal. The caller, the search and the voice are all pretend, so
// it needs no key and costs nothing: `pnpm --filter @eara/voice example`.

const FACTS = { text: 'The table is booked for four, on Friday at 19:30.' };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const call = createConversation({
  listeners: { kind: 'one-to-one' },

  // Slow, so it says "one sec".
  search: async () => {
    await wait(2_000);
    return FACTS;
  },

  answer: async ({ question, found }, onPiece) => {
    if (question.startsWith('Can')) return { text: '', handOver: { topic: 'a bigger table' } };
    const text = found === null ? "You're welcome. See you then!" : found.text;
    onPiece(text);
    return { text, handOver: null };
  },

  worker: {
    nameOf: () => 'Sam',
    run: async ({ kind }) => {
      await wait(1_500);
      return kind === 'reply'
        ? { kind: 'answer', text: 'Done, you are six now.' }
        : { kind: 'needs_approval', text: 'there is a table for six at 20:00. Shall I take it?' };
    },
  },

  // A real app sends this to text to speech, and gives the sound to `call.audio`.
  speech: {
    say: (text) => {
      console.log(`Assistant: ${text}`);
      setTimeout(() => {
        call.audio(new Uint8Array());
        call.spoken();
      }, 50);
    },
    clear: () => {},
  },
  // A real one plays the sound, and reports a mark once it has played all that came before.
  output: {
    audio: () => {
      call.playback('started');
      setTimeout(() => call.playback('ended'), 750);
    },
    mark: (id) => setTimeout(() => call.played(id), 750),
    stop: () => {},
  },
});

/** What speech to text would report. */
async function say(transcript: string) {
  console.log(`Caller:    ${transcript}`);
  call.speech('caller', true);
  call.turn({ event: 'StartOfTurn', transcript: '' });
  await wait(200);
  call.speech('caller', false);
  call.turn({ event: 'EndOfTurn', transcript });
}

await say('When is my booking?');
await wait(3_500);
await say('Can we be six instead?');
await wait(5_500);
await say('Yes.');
await wait(4_500);
await say('Thanks, bye.');
await wait(1_500);
call.close();
