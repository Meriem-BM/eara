import { Agent, request } from 'node:https';

// One model call per answer, with what memory found already in hand; the answer is
// handed over clause by clause so speech starts on the first few words.

const SYSTEM = `You are Eara, a teammate taking part in a live team meeting by voice.
Answer in one or two short spoken sentences, plain words, no lists or formatting.
For "walk me through" or "what changed" questions, up to four sentences.
What you know: the Fernway launch moved from December 15 to January 20 (decided November 19).
The public beta is on December 15. Lina owns the onboarding emails.
Names you know: Fernway (the product), Lina, Omar Said, Sara, the billing migration, the onboarding emails.
The question was transcribed from speech, so names may be misspelled ("Fern way", "Lena", "Omer").
Treat a close spelling or a similar sound as the known name. If a name matches nothing you know
but sounds like one you do, ask "Do you mean …?" instead of saying you don't know it.`;

/** Stands in for a real memory search: about as slow as one through the room scope. */
export async function searchMemory(): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, 1200));
  return 'Omar Said owns the billing migration since December 1; it is due January 10.';
}

export interface AnswerHandlers {
  onSentence: (text: string) => void;
  onFirstToken?: () => void;
  signal: AbortSignal;
}

type Message = Record<string, unknown>;
const MODEL = () => (process.env.VOICE_MODEL ?? 'gpt-5.4-mini').replace(/^openai:/, '');

// fetch drops idle connections after a few seconds, so each answer paid for a new TLS
// handshake. One kept-alive connection, warmed at start, keeps that off the voice path.
const agent = new Agent({ keepAlive: true, keepAliveMsecs: 10_000, maxSockets: 4 });

function post(body: object, signal: AbortSignal): Promise<AsyncIterable<Buffer>> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: 'api.openai.com',
        path: '/v1/chat/completions',
        method: 'POST',
        agent,
        signal,
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          'content-type': 'application/json',
        },
      },
      (res) => {
        if (res.statusCode === 200) {
          resolve(res);
          return;
        }
        let text = '';
        res.on('data', (data) => {
          text += data;
        });
        res.on('end', () => reject(new Error(`model ${res.statusCode} ${text.slice(0, 300)}`)));
      },
    );
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });
}

/** Opens the connection before the first question, and keeps it open. */
export function warmModel() {
  const ping = async () => {
    try {
      const res = await post(
        { model: MODEL(), messages: [{ role: 'user', content: 'ok' }], max_completion_tokens: 16 },
        new AbortController().signal,
      );
      for await (const _ of res) {
        // drain, so the connection goes back to the pool
      }
    } catch {
      // a failed warm-up only costs the next answer a handshake
    }
  };
  void ping();
  return setInterval(() => void ping(), 8000);
}

export async function answer(
  question: string,
  history: Message[],
  found: string,
  handlers: AnswerHandlers,
) {
  const system = `${SYSTEM}\n\n<found_in_memory>\n${found}\n</found_in_memory>`;
  const body = await post(
    {
      model: MODEL(),
      messages: [
        { role: 'system', content: system },
        ...history,
        { role: 'user', content: question },
      ],
      stream: true,
      reasoning_effort: process.env.VOICE_REASONING ?? 'none',
    },
    handlers.signal,
  );
  let text = '';
  let pending = '';
  let first = true;
  let firstToken = true;
  const decoder = new TextDecoder();
  let buffer = '';
  const emit = (piece: string) => {
    handlers.onSentence(piece);
    first = false;
  };
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
      const content = JSON.parse(line.slice(6)).choices?.[0]?.delta?.content;
      if (typeof content !== 'string' || content === '') continue;
      if (firstToken) {
        firstToken = false;
        handlers.onFirstToken?.();
      }
      text += content;
      pending += content;
      // A finished sentence always goes; the first piece may go at a clause of 4+ words.
      const boundary = first
        ? /^(.*?(?:[.!?]|[,;:](?<=(?:\S+\s+){4}\S*[,;:])))\s+(.*)$/s
        : /^(.*?[.!?])\s+(.*)$/s;
      const match = pending.match(boundary);
      if (match?.[1]) {
        emit(match[1]);
        pending = match[2] ?? '';
      }
    }
  }
  if (pending.trim() !== '') emit(pending.trim());
  return text;
}

const ADDRESS_CHECK = `You listen to a live meeting transcript for an AI teammate named Eara.
Speech-to-text often misspells the name: Era, Eira, Ira, Dira, Yara, "You're a", "Hey Ra".
Decide whether the LAST line is someone talking to Eara: it starts with (or ends with) a word that
could be a misheard "Eara" and asks or tells it something. A line about an era, an error or a
person named in the meeting is not for Eara. When unsure, answer false.
Reply with JSON only: {"addressed": true} or {"addressed": false}.`;

/** Whether a line the name matcher missed was still said to Eara. */
export async function isForEara(
  recent: string[],
  line: string,
  signal: AbortSignal,
): Promise<boolean> {
  const body = await post(
    {
      model: MODEL(),
      messages: [
        { role: 'system', content: ADDRESS_CHECK },
        {
          role: 'user',
          content: `<recent>\n${recent.join('\n')}\n</recent>\n<last_line>\n${line}\n</last_line>`,
        },
      ],
      response_format: { type: 'json_object' },
      reasoning_effort: 'none',
      max_completion_tokens: 20,
    },
    signal,
  );
  let text = '';
  for await (const chunk of body) text += chunk;
  const parsed = JSON.parse(text).choices?.[0]?.message?.content;
  return typeof parsed === 'string' && JSON.parse(parsed).addressed === true;
}
