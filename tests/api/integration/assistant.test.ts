import {
  type Api,
  app,
  closeDatabases,
  headers,
  people,
  seedWorkspace,
} from '@support/harnesses/api.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// Hiring Eara: the owner gives it an identity; every member sees who it is.

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  api = app();
});
afterAll(closeDatabases);

const put = async (as: string, body: unknown) =>
  api.request('/assistant', {
    method: 'PUT',
    headers: await headers(as),
    body: JSON.stringify(body),
  });

describe('/assistant', () => {
  it('lets the owner hire Eara under another name, and every member read it', async () => {
    const response = await put(people.sara, {
      name: 'Nova',
      role: 'Chief of Staff',
      reportsTo: people.sara,
      languages: ['fr', 'en'],
      timezone: 'Europe/Paris',
      briefingHour: 8,
    });
    expect(response.status).toBe(204);

    const read = await api.request('/assistant', { headers: await headers(people.lina) });
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({
      name: 'Nova',
      role: 'Chief of Staff',
      company: 'Fernway',
      reportsToName: 'Sara Lindqvist',
      languages: ['fr', 'en'],
      timezone: 'Europe/Paris',
      briefingHour: 8,
    });
  });

  it('refuses a change from a member who is not the owner', async () => {
    expect((await put(people.lina, { name: 'Mine now' })).status).toBe(403);
  });

  it('refuses a timezone Intl does not know', async () => {
    expect((await put(people.sara, { timezone: 'Mars/Olympus' })).status).toBe(400);
  });

  it('refuses fields it does not have, like an address', async () => {
    expect((await put(people.sara, { emailAddress: 'ceo@fernway.test' })).status).toBe(400);
  });
});
