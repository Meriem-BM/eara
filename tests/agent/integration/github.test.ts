import type { GithubReader } from '@eara/core';
import { withAdmin } from '@support/db.ts';
import { agentOn } from '@support/harnesses/agent.ts';
import { readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { citing, scriptedChat } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';

// Reading GitHub through the whole loop, with a made-up GitHub.

const ISSUE = 'title: The vault key is in the logs';

describe('GitHub', () => {
  it('answers from an issue, reads it as the asker, and keeps none of its text', async () => {
    const h = await readHarness();
    const readAs: string[] = [];
    const github: GithubReader = {
      search: async (scope) => {
        readAs.push(scope.personId);
        return { status: 'connected', items: [{ id: 'acme/shop#7', text: ISSUE }] };
      },
      read: async () => ({ status: 'not_connected' }),
      file: async () => ({ status: 'not_connected' }),
    };
    const agent = agentOn(
      h,
      scriptedChat(
        [{ name: 'search_github', input: { what: 'issues', query: 'is:open' } }],
        citing('The vault key is in the logs.', ISSUE),
      ).model,
      { github },
    );

    const reply = await agent.run({
      scope: scopeOf(people.sara),
      surface: 'chat',
      origin: 'slack',
      channelRef: null,
      question: 'Which issues are open?',
    });

    expect(reply).toMatchObject({ answer: 'The vault key is in the logs.', citations: [] });
    expect(readAs).toEqual([people.sara]);
    const kept = await withAdmin((client) =>
      client.query(
        `SELECT to_jsonb(r) AS run, (SELECT jsonb_agg(to_jsonb(s)) FROM agent_steps s
           WHERE s.run_id = r.id AND s.tool = 'search_github') AS steps
         FROM agent_runs r WHERE r.id = $1`,
        [reply.runId],
      ),
    );
    expect(kept.rows[0].steps).toHaveLength(1);
    expect(JSON.stringify(kept.rows)).not.toContain('vault key');
  });
});
