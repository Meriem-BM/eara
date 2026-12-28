/**
 * Slack, faked at fetch so the real client runs: its people, who is in which channel,
 * what Eara posted, and the tokens taken back.
 */
const slackPosts: Array<{ channel: string; text: string; threadTs?: string }> = [];
export const slack = {
  key: Buffer.alloc(32, 5),
  stateKey: Buffer.alloc(32, 6),
  signingSecret: 'slack-signing-secret-for-tests',
  token: 'xoxb-test',
  users: {} as Record<string, { name: string; email?: string; bot?: boolean }>,
  members: {} as Record<string, string[]>,
  /** Each channel's messages, newest first, as Slack lists them. */
  history: {} as Record<string, Array<{ user: string; text: string; ts: string }>>,
  posts: slackPosts,
  revoked: [] as string[],
  reset() {
    this.users = {};
    this.members = {};
    this.history = {};
    slackPosts.length = 0;
    this.revoked.length = 0;
  },
};
export const slackFetch = async (url: string, init: RequestInit): Promise<Response> => {
  const method = new URL(url).pathname.replace('/api/', '');
  const form = new URLSearchParams(String(init.body));
  const field = (name: string) => form.get(name) ?? '';
  const ok = (body: object = {}) => Response.json({ ok: true, ...body });
  if (method === 'oauth.v2.access') {
    if (field('code') !== 'good-code') return Response.json({ ok: false, error: 'invalid_code' });
    return ok({
      access_token: slack.token,
      bot_user_id: 'U0EARA',
      team: { id: 'T1', name: 'Fernway' },
      authed_user: { id: 'U_SARA' },
    });
  }
  if (new Headers(init.headers).get('authorization') !== `Bearer ${slack.token}`) {
    return Response.json({ ok: false, error: 'invalid_auth' });
  }
  switch (method) {
    case 'auth.revoke':
      slack.revoked.push(slack.token);
      return ok();
    case 'users.info': {
      const user = slack.users[field('user')];
      if (user === undefined) return Response.json({ ok: false, error: 'user_not_found' });
      const profile = { real_name: user.name, ...(user.email ? { email: user.email } : {}) };
      return ok({ user: { name: user.name, is_bot: user.bot === true, profile } });
    }
    case 'conversations.info':
      return ok({ channel: { name: 'general' } });
    case 'conversations.members':
      return ok({ members: slack.members[field('channel')] ?? [] });
    case 'conversations.history':
      return ok({ messages: slack.history[field('channel')] ?? [] });
    case 'conversations.open':
      return ok({ channel: { id: `D-${field('users')}` } });
    case 'chat.postMessage': {
      const threadTs = form.get('thread_ts');
      slackPosts.push({
        channel: field('channel'),
        text: field('text'),
        ...(threadTs === null ? {} : { threadTs }),
      });
      return ok({ ts: `1796115700.00${slackPosts.length}` });
    }
    default:
      return Response.json({ ok: false, error: 'unknown_method' });
  }
};
