import type { HttpOptions } from '@eara/connect';
import { EaraError, type SlackInstall } from '@eara/core';
import { z } from 'zod';
import { callSlack } from './client.ts';

/** Adding Eara to a Slack: the owner's consent screen, and what Slack gives back. */
export interface SlackSignIn {
  authUrl(state: string): string;
  exchange(code: string): Promise<{
    install: SlackInstall;
    /** The Slack user who added it, to greet, or null when Slack didn't say. */
    addedBy: string | null;
  }>;
  /** Takes the bot's access back. A token Slack no longer knows counts as done. */
  revoke(botToken: string): Promise<void>;
}

export interface SlackSignInOptions extends HttpOptions {
  clientId: string;
  clientSecret: string;
  /** The web app's /slack/callback, as set on the Slack app. */
  redirectUrl: string;
}

const AUTHORIZE_URL = 'https://slack.com/oauth/v2/authorize';

/** Reading what is said where it's invited, writing back, and matching people by email. */
const BOT_SCOPES = [
  'channels:history',
  'channels:read',
  'groups:history',
  'groups:read',
  'im:history',
  'im:write',
  'mpim:history',
  'mpim:read',
  'chat:write',
  'users:read',
  'users:read.email',
];

const Installed = z.object({
  access_token: z.string().min(1),
  bot_user_id: z.string().min(1),
  team: z.object({ id: z.string().min(1), name: z.string() }),
  authed_user: z.object({ id: z.string().min(1) }).optional(),
});

const Revoked = z.object({});

export function createSlackSignIn(options: SlackSignInOptions): SlackSignIn {
  const { clientId, clientSecret, redirectUrl } = options;
  return {
    authUrl: (state) => {
      const query = new URLSearchParams({
        client_id: clientId,
        scope: BOT_SCOPES.join(','),
        redirect_uri: redirectUrl,
        state,
      });
      return `${AUTHORIZE_URL}?${query}`;
    },
    exchange: async (code) => {
      const fields = {
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUrl,
      };
      const installed = await callSlack(options, 'oauth.v2.access', fields, Installed).catch(() => {
        throw new EaraError('invalid_input', 'Slack refused the install');
      });
      return {
        install: {
          teamId: installed.team.id,
          teamName: installed.team.name,
          botUserId: installed.bot_user_id,
          botToken: installed.access_token,
        },
        addedBy: installed.authed_user?.id ?? null,
      };
    },
    revoke: async (botToken) => {
      await callSlack(options, 'auth.revoke', {}, Revoked, botToken).catch((error: unknown) => {
        // Already removed from the Slack side: nothing left to take back.
        if (!(error instanceof EaraError)) throw error;
      });
    },
  };
}
