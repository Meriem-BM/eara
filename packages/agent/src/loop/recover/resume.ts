import { asData } from '@eara/guard';
import { clarifyTool } from '../../tools/run/finish.ts';
import { errorText } from '../messages.ts';
import type { RunState } from '../state/run-state.ts';

// The asker's reply to the question a run asked: the answer to its `clarify` call, then
// their words as a message of theirs, delimited and encoded so they can't close the tag.

const NOT_RUN = errorText({
  code: 'not_run',
  message: 'The step finished; this call was not run.',
});

/** Every call of the asking step gets a result (a call left without one is refused), then the reply. */
export function withReply(state: RunState, reply: string): void {
  const last = state.messages.at(-1);
  const calls = last?.role === 'assistant' ? last.toolCalls : [];
  state.messages.push({
    role: 'tool',
    results: calls.map((call) =>
      call.name === clarifyTool.name
        ? {
            callId: call.id,
            name: call.name,
            isError: false,
            output: JSON.stringify({ asked: true }),
          }
        : { callId: call.id, name: call.name, isError: true, output: NOT_RUN },
    ),
  });
  state.messages.push({
    role: 'user',
    content: asData('reply_from_asker', reply),
  });
}
