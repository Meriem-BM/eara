/** Recall, faked at fetch: the bots created, and the transcript it serves when asked. */
const created: Array<Record<string, unknown> & { metadata?: Record<string, string> }> = [];
export const meetings = {
  webhookSecret: `whsec_${Buffer.from('recall-webhook-secret-for-tests').toString('base64')}`,
  botId: 'bot-test-1',
  created,
  /** When the company's bots were in a meeting: from, to. */
  calls: [] as Array<[string, string]>,
  /** Who was there and said nothing. */
  silent: [] as string[],
};
export const recallFetch = async (url: string, init: RequestInit): Promise<Response> => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const path = new URL(url).pathname;
  if (init.method === 'POST' && path === '/api/v1/bot/') {
    created.push(JSON.parse(String(init.body)));
    return json({ id: meetings.botId }, 201);
  }
  if (init.method === 'GET' && path === '/api/v1/bot/') {
    const results = meetings.calls.map(([from, to]) => ({
      id: 'an-earlier-bot',
      status_changes: [
        { code: 'in_call_recording', created_at: from },
        { code: 'call_ended', created_at: to },
      ],
    }));
    return json({ next: null, results });
  }
  if (path === `/api/v1/bot/${meetings.botId}/`) {
    return json({
      id: meetings.botId,
      recordings: [
        {
          media_shortcuts: {
            transcript: { data: { download_url: 'https://files.recall.test/t.json' } },
            participant_events: {
              data: { participants_download_url: 'https://files.recall.test/p.json' },
            },
          },
        },
      ],
    });
  }
  if (url === 'https://files.recall.test/p.json') {
    const names = ['Sara Lindqvist', ...meetings.silent];
    return json(names.map((name, at) => ({ id: at + 1, name, email: null })));
  }
  if (url === 'https://files.recall.test/t.json') {
    return json([
      {
        participant: { id: 1, name: 'Sara Lindqvist', email: null },
        words: [
          {
            text: 'Launch moves.',
            start_timestamp: { relative: 3 },
            end_timestamp: { relative: 4 },
          },
        ],
      },
    ]);
  }
  return json({}, 404);
};
