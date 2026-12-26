import { createApp } from '@api/app.ts';
import type { AppDeps } from '@api/common/types/app.ts';
import { testAuth } from './auth.ts';

/** Stands in for a part a test hardly reaches: only the given methods work, any other throws. */
export const unreached = <T extends object>(part: string, methods: Partial<T> = {}): T =>
  new Proxy(methods as T, {
    get: (given, method) =>
      Reflect.get(given, method) ??
      (async () => {
        throw new Error(`${part}.${String(method)} is not reached by these tests`);
      }),
  });

/** The API with no outside service, and only the parts a test gives it. */
export const stubApp = (parts: Partial<AppDeps> = {}) =>
  createApp({
    pingDatabase: async () => {},
    auth: testAuth(),
    write: unreached('write'),
    read: unreached('read'),
    agent: unreached('agent'),
    assistants: unreached('assistants'),
    channels: null,
    meetings: null,
    onboarding: {
      directory: unreached('directory'),
      invites: unreached('invites'),
      team: unreached('team'),
      connections: unreached('connections'),
      jobs: unreached('jobs'),
      clock: { now: () => new Date() },
      ids: { uuid: () => crypto.randomUUID() },
      emailAddress: null,
    },
    calendar: null,
    github: null,
    slack: null,
    missingSettings: {
      telegram: [],
      slack: [],
      discord: [],
      email: [],
      meetings: [],
      calendar: [],
      github: [],
    },
    ...parts,
  });
