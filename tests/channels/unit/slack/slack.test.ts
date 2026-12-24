import { createSlackApi } from '@channels/slack/client.ts';
import { readableText } from '@channels/slack/text.ts';
import { classifySlackEvent } from '@channels/slack/webhook.ts';
import { describe, expect, it } from 'vitest';

const event = (message: Record<string, unknown>) =>
  classifySlackEvent({
    type: 'event_callback',
    team_id: 'T1',
    event_id: 'Ev1',
    event: {
      type: 'message',
      user: 'U_SARA',
      text: 'The contract is signed',
      channel: 'C1',
      channel_type: 'channel',
      ts: '1796115600.001',
      ...message,
    },
  });

/** Slack answering each call with the next body, and what it was asked. */
function fakeSlack(...bodies: object[]) {
  const asked: Array<Record<string, string>> = [];
  const api = createSlackApi({
    fetch: async (_url, init) => {
      asked.push(Object.fromEntries(new URLSearchParams(String(init.body))));
      return Response.json({ ok: true, ...bodies[asked.length - 1] });
    },
  });
  return { api, asked };
}

describe('Slack messages', () => {
  it('keeps what someone writes with a file, or in a thread and the channel at once', () => {
    expect(event({ subtype: 'file_share', files: [{ id: 'F1' }] }).kind).toBe('message');
    expect(event({ subtype: 'thread_broadcast', thread_ts: '1796115500.001' }).kind).toBe(
      'message',
    );
    expect(event({ subtype: 'message_changed' }).kind).toBe('ignore');
    expect(event({ subtype: 'file_share', text: '' }).kind).toBe('ignore');
  });

  it('reads as people see it, with names, plain links and real characters', async () => {
    const nameOf = async (userId: string) => (userId === 'U_LINA' ? 'Lina Haddad' : 'someone');
    const read = (text: string) => readableText(text, nameOf);

    expect(await read('<@U_LINA> owns R&amp;D, a &lt; b')).toBe('@Lina Haddad owns R&D, a < b');
    expect(await read('<!channel> see <#C2|sales> and <!subteam^S1|@eng>')).toBe(
      '@channel see #sales and @eng',
    );
    expect(await read('<https://x.co/a|the doc> <https://x.co/b> <http://x.co|x.co>')).toBe(
      'the doc (https://x.co/a) https://x.co/b x.co',
    );
    // What someone typed themselves is never taken for Slack's own markup.
    expect(await read('&lt;@U_LINA&gt; &amp;lt;')).toBe('<@U_LINA> &lt;');
  });

  it('never pings anyone, whatever an answer quotes', async () => {
    const { api, asked } = fakeSlack({ ts: '1' });
    await api.post('xoxb', { channel: 'C1', text: 'She said "<!channel> R&D"' });
    expect(asked[0]?.text).toBe('She said "&lt;!channel&gt; R&amp;D"');
  });

  it('reads the end of a long thread, which Slack lists from the start', async () => {
    const line = (index: number) => ({ user: 'U_SARA', text: `line ${index}`, ts: `${index}` });
    const { api } = fakeSlack(
      { messages: [line(1), line(2), line(3)], response_metadata: { next_cursor: 'more' } },
      { messages: [line(1), line(4), line(5)], response_metadata: { next_cursor: '' } },
    );
    const read = await api.history('xoxb', 'C1', { before: '9', threadTs: '1', limit: 2 });
    expect(read.map(({ text }) => text)).toEqual(['line 4', 'line 5']);
  });
});
