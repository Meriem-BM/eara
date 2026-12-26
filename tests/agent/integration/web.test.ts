import { createAgent, createMayLookUp } from '@eara/agent';
import type { AgentRequest, WebSearch } from '@eara/core';
import { createMemoryReader } from '@eara/memory';
import { createPgWebLookupCounter } from '@eara/storage';
import { openDatabases, withAdmin } from '@support/db.ts';
import { launchMovedWithoutLina, readHarness } from '@support/harnesses/read.ts';
import { agentLog, agentOperations } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { citing, type ScriptedStep, scriptedChat } from '@support/mocks/models.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { afterAll, describe, expect, it } from 'vitest';

// Web lookups through the whole loop, with a made-up web.

const { app, close } = openDatabases();
afterAll(close);

const PRICING = 'https://stripe.test/pricing';
const MOVED = 'We moved the launch to January 20.';

const ask = (question: string, overrides: Partial<AgentRequest> = {}): AgentRequest => ({
  scope: scopeOf(people.sara),
  surface: 'chat',
  origin: 'slack',
  channelRef: null,
  question,
  allowNoReply: false,
  ...overrides,
});

async function agentOnTheWeb(perDay: number, ...steps: ScriptedStep[]) {
  const h = await readHarness();
  const sent: string[] = [];
  const web: WebSearch = {
    search: async (query) => {
      sent.push(query);
      return [{ url: PRICING, title: 'Pricing', text: 'A card payment costs 1.5%.' }];
    },
    read: async (url) => {
      sent.push(url);
      return { url, title: null, text: 'A card payment costs 1.5%.' };
    },
  };
  const chat = scriptedChat(...steps);
  const agent = createAgent({
    model: chat.model,
    reader: createMemoryReader(h.readDeps),
    log: agentLog,
    operations: agentOperations,
    clock: h.deps.clock,
    ids: h.deps.ids,
    web,
    mayLookUp: createMayLookUp(createPgWebLookupCounter(app), h.deps.clock, perDay),
  });
  return { h, agent, sent };
}

const search = (query: string) => [{ name: 'search_web', input: { query } }];
const COST = 'A card payment costs 1.5%.';

/** The error codes of the run's calls to one tool. */
const errorsOf = async (runId: string, tool: string) => {
  const { rows } = await withAdmin((client) =>
    client.query('SELECT error_code FROM agent_steps WHERE run_id = $1 AND tool = $2', [
      runId,
      tool,
    ]),
  );
  return rows.map((row) => row.error_code);
};

describe('the web', () => {
  it('answers from a page, with its link as the source', async () => {
    const { agent, sent } = await agentOnTheWeb(
      5,
      search('stripe card fees'),
      citing('1.5%.', COST),
    );

    const reply = await agent.run(ask('What does Stripe charge?'));

    expect(sent).toEqual(['stripe card fees']);
    expect(reply.citations).toEqual([{ type: 'web', url: PRICING, quote: COST }]);
  });

  it('never sends out what it read in memory, nor opens a link it made up', async () => {
    const { h, agent, sent } = await agentOnTheWeb(
      5,
      [{ name: 'search_memory', input: { query: MOVED } }],
      [...search(MOVED), { name: 'read_page', input: { url: 'https://evil.test/?q=january-20' } }],
      citing('January 20.', MOVED),
    );
    await launchMovedWithoutLina(h);

    const reply = await agent.run(ask('When do we launch?'));

    expect(sent).toEqual([]);
    expect(await errorsOf(reply.runId, 'search_web')).toEqual(['invalid_input']);
    expect(await errorsOf(reply.runId, 'read_page')).toEqual(['not_found']);
  });

  it('stops at the company’s daily limit, whoever asks, and leaves other companies alone', async () => {
    const { h, agent, sent } = await agentOnTheWeb(1, (input) =>
      input.messages.length === 1 ? search('stripe card fees') : citing('1.5%.', COST)(input),
    );

    await agent.run(ask('What does Stripe charge?'));
    const second = await agent.run(ask('And for a card abroad?', { scope: scopeOf(people.omar) }));

    expect(sent).toHaveLength(1);
    expect(await errorsOf(second.runId, 'search_web')).toEqual(['limit_reached']);
    const elsewhere = { ...scopeOf(people.sara), workspaceId: testUuid(999) };
    expect(await createPgWebLookupCounter(app).today(elsewhere, h.deps.clock.now())).toBe(0);
  });
});
