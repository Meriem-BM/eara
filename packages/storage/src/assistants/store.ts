import {
  type Assistant,
  type AssistantStore,
  type AssistantUpdate,
  DEFAULT_ASSISTANT,
  EaraError,
  type InterviewState,
  type Scope,
} from '@eara/core';
import { type Selectable, sql } from 'kysely';
import { isRlsRefusal } from '../common/errors.ts';
import type { Database } from '../connection/db.ts';
import type { Tx } from '../connection/scope.ts';
import { runInScope } from '../connection/scope.ts';
import type { Assistants } from '../generated/db.ts';

/**
 * The workspace's assistant over app_user. RLS lets every member read it and only the
 * workspace owner write it; a refused write becomes `forbidden`.
 */
export function createPgAssistantStore(db: Database): AssistantStore {
  return {
    get: (scope) => runInScope(db, scope, (trx) => readAssistant(trx, scope)),
    update: (scope, patch) =>
      write(db, scope, async (trx) => {
        if (patch.reportsTo !== undefined && patch.reportsTo !== null) {
          await assertMember(trx, patch.reportsTo);
        }
        await upsert(trx, scope, columnsOf(patch));
      }),
    setInterview: (scope, state: InterviewState) =>
      write(db, scope, (trx) =>
        upsert(trx, scope, { interview_step: state.step, interviewing: state.active }),
      ),
    advanceInterview: (scope, expected, next, buffer) =>
      write(db, scope, async (trx) => {
        if (expected.step === 0 && !expected.active) {
          await insertAssistant(trx, scope, {})
            .onConflict((conflict) => conflict.column('workspace_id').doNothing())
            .execute();
        }
        // The update holds the row until buffering finishes. A competing submit
        // rechecks both the step and Telegram's active flag after waiting.
        const result = await trx
          .updateTable('assistants')
          .set({ interview_step: next.step, interviewing: next.active, updated_at: new Date() })
          .where('workspace_id', '=', scope.workspaceId)
          .where('interview_step', '=', expected.step)
          .where('interviewing', '=', expected.active)
          .executeTakeFirstOrThrow();
        if (result.numUpdatedRows === 0n)
          throw new EaraError('conflict', 'The interview has changed');
        await buffer();
      }),
  };
}

async function readAssistant(trx: Tx, scope: Scope): Promise<Assistant> {
  const workspace = await trx
    .selectFrom('workspaces')
    .select(['name', sql<boolean>`app_is_workspace_owner()`.as('can_edit')])
    .where('id', '=', scope.workspaceId)
    .executeTakeFirstOrThrow();
  const row = await trx
    .selectFrom('assistants as a')
    .leftJoin('people as p', 'p.id', 'a.reports_to')
    .select([
      'a.name',
      'a.role',
      'a.reports_to',
      'a.languages',
      'a.personality',
      'a.email_address',
      'a.timezone',
      'a.briefing_hour',
      'a.interview_step',
      'a.interviewing',
      'p.display_name as reports_to_name',
    ])
    .where('a.workspace_id', '=', scope.workspaceId)
    .executeTakeFirst();
  if (row === undefined) {
    return {
      ...DEFAULT_ASSISTANT,
      company: workspace.name,
      reportsToName: null,
      interview: { step: 0, active: false },
      canEdit: workspace.can_edit,
      hired: false,
    };
  }
  return {
    name: row.name,
    role: row.role,
    reportsTo: row.reports_to,
    languages: row.languages,
    personality: row.personality,
    emailAddress: row.email_address,
    timezone: row.timezone,
    briefingHour: row.briefing_hour,
    company: workspace.name,
    reportsToName: row.reports_to_name,
    interview: { step: row.interview_step, active: row.interviewing },
    canEdit: workspace.can_edit,
    hired: true,
  };
}

type Columns = Omit<
  Selectable<Assistants>,
  'workspace_id' | 'created_at' | 'updated_at' | 'last_briefing_on'
>;

const columnsOf = (patch: AssistantUpdate): Partial<Columns> => ({
  ...(patch.name === undefined ? {} : { name: patch.name }),
  ...(patch.role === undefined ? {} : { role: patch.role }),
  ...(patch.reportsTo === undefined ? {} : { reports_to: patch.reportsTo }),
  ...(patch.languages === undefined ? {} : { languages: patch.languages }),
  ...(patch.personality === undefined ? {} : { personality: patch.personality }),
  ...(patch.emailAddress === undefined ? {} : { email_address: patch.emailAddress }),
  ...(patch.timezone === undefined ? {} : { timezone: patch.timezone }),
  ...(patch.briefingHour === undefined ? {} : { briefing_hour: patch.briefingHour }),
});

/** The first change writes the default assistant with it; later ones change only what they name. */
async function upsert(trx: Tx, scope: Scope, columns: Partial<Columns>): Promise<void> {
  await insertAssistant(trx, scope, columns)
    .onConflict((conflict) =>
      conflict.column('workspace_id').doUpdateSet({ ...columns, updated_at: new Date() }),
    )
    .execute();
}

function insertAssistant(trx: Tx, scope: Scope, columns: Partial<Columns>) {
  return trx.insertInto('assistants').values({
    workspace_id: scope.workspaceId,
    name: DEFAULT_ASSISTANT.name,
    role: DEFAULT_ASSISTANT.role,
    reports_to: DEFAULT_ASSISTANT.reportsTo,
    languages: DEFAULT_ASSISTANT.languages,
    personality: DEFAULT_ASSISTANT.personality,
    email_address: DEFAULT_ASSISTANT.emailAddress,
    timezone: DEFAULT_ASSISTANT.timezone,
    briefing_hour: DEFAULT_ASSISTANT.briefingHour,
    ...columns,
  });
}

/** It reports to a member: someone who can log in, not a contact. */
async function assertMember(trx: Tx, personId: string): Promise<void> {
  const person = await trx
    .selectFrom('people')
    .select('user_id')
    .where('id', '=', personId)
    .where('merged_into', 'is', null)
    .executeTakeFirst();
  if (person?.user_id === undefined || person.user_id === null) {
    throw new EaraError('invalid_input', 'The assistant can only report to a workspace member');
  }
}

async function write(db: Database, scope: Scope, fn: (trx: Tx) => Promise<void>): Promise<void> {
  try {
    await runInScope(db, scope, fn);
  } catch (error) {
    if (isRlsRefusal(error)) {
      throw new EaraError('forbidden', 'Only the workspace owner can change the assistant', {
        cause: error,
      });
    }
    throw error;
  }
}
