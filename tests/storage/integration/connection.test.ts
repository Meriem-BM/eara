import { createDatabase } from '@storage/database/connect.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import { sql } from 'kysely';
import { afterAll, describe, expect, it, vi } from 'vitest';

// What the app's connections do when things go wrong: Postgres ends one (a restart, a
// network cut), which unheard would end the whole process, or a query never comes back.

const lost: string[] = [];
const db = createDatabase(testEnv.DATABASE_URL, {
  maxConnections: 1,
  onConnectionLost: (code) => lost.push(code),
});
afterAll(() => db.destroy());

const connectionId = sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`;
const cut = (pid: number | undefined) =>
  withAdmin((client) => client.query('SELECT pg_terminate_backend($1)', [pid]));

describe('a connection Postgres ends', () => {
  it('while idle is reported once, and the next query gets a new one', async () => {
    const before = (await connectionId.execute(db)).rows[0];
    lost.length = 0;
    await cut(before?.pid);
    await vi.waitFor(() => expect(lost).toEqual(['57P01']));
    expect((await connectionId.execute(db)).rows[0]).not.toEqual(before);
  });

  it('inside a quiet transaction fails that transaction only', async () => {
    lost.length = 0;
    const transaction = db.transaction().execute(async (trx) => {
      await cut((await connectionId.execute(trx)).rows[0]?.pid);
      await vi.waitFor(() => expect(lost).toEqual(['57P01']));
      await connectionId.execute(trx);
    });
    await expect(transaction).rejects.toThrow();
    expect(lost).toEqual(['57P01']);
    expect((await connectionId.execute(db)).rows).toHaveLength(1);
  });
});

describe('time limits', () => {
  const limits = sql<{ statement: string; idle: string }>`
    SELECT current_setting('statement_timeout') AS statement,
           current_setting('idle_in_transaction_session_timeout') AS idle`;

  it('are on every connection', async () => {
    expect((await limits.execute(db)).rows).toEqual([{ statement: '30s', idle: '1min' }]);
  });
});
