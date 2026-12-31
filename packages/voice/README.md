# @eara/voice

When a voice assistant may talk. It decides what is a question, when to answer, when to stop, and
what to do with work that takes longer than people should wait.

It has no dependencies and does no I/O. Speech to text, the model and the sound come in as functions,
so it works with any provider, and in a meeting as well as on a call.

## Try it

A phone call played out in the terminal, with a pretend caller. It needs no key and costs nothing:

```sh
pnpm --filter @eara/voice example
```

## Use it

```ts
import { createConversation } from '@eara/voice';

const conversation = createConversation({
  listeners: { kind: 'one-to-one' },
  search: async (question) => ({ text: await lookUp(question) }),
  answer: async ({ question, found }, onPiece, signal) => {
    const text = await writeAnswer({ question, facts: found?.text ?? '', onPiece, signal });
    return { text, handOver: null };
  },
  speech: textToSpeech, // say, clear
  output: phoneLine, // audio, mark, stop
});
```

Then tell it what happens:

| Call | When |
|---|---|
| `speech(id, speaking)` | Someone started or stopped talking |
| `turn({ event, transcript })` | Speech to text heard something. Turns have no speaker, so call `speech` first |
| `audio(sound)` | Text to speech made some sound. Any format: it is only passed on |
| `spoken()` | Text to speech made all the sound of one `say` |
| `playback(event)` | The assistant `started` to be heard, went quiet (`ended`), was `stopped`, or the line was `lost`. `heldBack` if your player keeps sound until a noise is over |
| `played(id)` | All sound sent before `output.mark(id)` was heard |
| `talkedOver(ms)` | Someone made sound over the assistant for this long |
| `listenersChanged(ready)` | Someone came |
| `listenersUnknown()` | You can't tell who is there any more. Work goes on, but nothing more is said of it |
| `left(id, ready)` | Someone left, maybe while talking |
| `close()` | It is over |

## Two kinds of conversation

| | `one-to-one` | `group` |
|---|---|---|
| Made for | A phone call | A meeting |
| Answers | Every line | When called by name, then that person for a while |
| "Yes" | An answer | Rarely for the assistant, unless it asked |

A group needs the assistant's name and who is there:

```ts
listeners: {
  kind: 'group',
  assistant: { name: 'Nova', soundsLike: /^no(v|b)(a|er)$/ },
  names: peopleHere, // a Set you keep up to date
  check: askSmallModel, // optional: was this line for the assistant, with its name misheard?
}
```

## What it does

- **Answers fast.** It searches while the person still talks, and writes the answer when they seem
  done. Nobody hears it until they surely are. If they go on, it is dropped.
- **Stops when it should.** Sound and words over it are an interruption. A cough or an "mm-hm" isn't.
- **Fills a silence.** When the search is slow, it says "one sec".
- **Works in the background.** When `answer` returns `handOver`, the `worker` takes over and people keep
  talking. What it found waits for a pause. With `show`, it is shown after 15 seconds without one.
  It asks each person one thing at a time. When they go on after a short pause, both halves are one
  request.
- **Takes a yes from the right person.** Only from whoever asked, only when no other voice was heard
  with it, and only once they heard the question to the end. A silence could be a gap, so it waits for the mark
  sent after the last sound.
- **Knows a remark from an answer.** In a group, a yes, a no or a change of mind ("make it Friday
  instead") needs no name. Anything else said while it waits for a yes does, or it is taken for a remark
  to the others.
- **Never says it stopped what is done.** A worker calls `onChange` just before it changes something
  without asking. From then on, a "never mind" comes too late, and it says so.
- **Loses nothing it had to say.** What was cut off, or never reached them, is said once more. When they
  heard most of it, it is shown instead, where the app can show text. Not after a "never mind".
- **Stays quiet once told to.** After "stop", what it was saying isn't said again, and what it still works
  on is shown.
- **Leaves people to each other.** When someone calls a colleague by name, what comes next is for them.
- **Keeps things apart.** When the listeners change, it drops what was found and asked before them.

Everything it says by itself is in `DEFAULT_PHRASES`, and every time limit in `DEFAULT_LIMITS`. Pass
`phrases` or `limits` to change some of them. The log gets events and timings, never words.

## What it doesn't do

- It hears and speaks English only: the word lists are in `src/hearing/words.ts`.
- It doesn't connect to a phone line, a meeting or a model.
- It doesn't know who is really talking. A caller's number can be faked, so check who they are before
  `answer` or `worker` uses anything private.

## Where things are

| In `src/` | What it does |
|---|---|
| `conversation.ts` | Puts the parts together. Start here |
| `listening.ts` | Is this line a question, a reply, or not for the assistant? |
| `turn-taking.ts` | When it may talk, and when it stops |
| `hearing/` | The name, also misheard, and what kind of line it is |
| `answer/` | One answer: search, "one sec", speak, and its timing |
| `background/` | Work that goes on meanwhile |
