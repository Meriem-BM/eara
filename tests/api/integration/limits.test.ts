import { app, closeDatabases, headers, people, seedWorkspace } from '@support/harnesses/api.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// Too many questions: refused before any model is asked.

beforeEach(seedWorkspace);
afterAll(closeDatabases);

const ask = async (api: ReturnType<typeof app>, personId: string) =>
  api.request('/ask', {
    method: 'POST',
    headers: await headers(personId),
    body: JSON.stringify({ question: 'When is the offsite?' }),
  });

describe('question limits', () => {
  it("refuse one person's next question, not a colleague's", async () => {
    const api = app({ limits: { perPerson: 1 } });
    expect((await ask(api, people.sara)).status).toBe(200);

    const refused = await ask(api, people.sara);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ error: { code: 'limit_reached' } });
    expect((await ask(api, people.lina)).status).toBe(200);
  });
});
