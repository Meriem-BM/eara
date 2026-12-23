import { DBOS } from '@dbos-inc/dbos-sdk';

/**
 * Creates or updates the tables of DBOS, the library that runs background jobs, in a
 * schema of their own (`dbos`). Only the worker's role may use them. After the migrations,
 * which create that role.
 */
export const migrateDbos = (adminUrl: string): Promise<void> =>
  DBOS.migrate(adminUrl, { applicationRole: 'memory_worker' });
