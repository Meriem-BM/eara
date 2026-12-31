import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { snapshotWorkspace } from '@eara/db/snapshot';
import { requireModelKey } from '../../common/cli/model-key.ts';
import { withWiring } from '../../common/cli/with-wiring.ts';
import { loadCompany } from '../../common/companies/company.ts';
import { loadDataset } from '../../common/companies/dataset.ts';
import { prepareWorkspace } from '../../common/workspace/workspace.ts';

// `pnpm evals:save-demo`: saves Fernway's memory for the demo in apps/demo. Paid only when its
// meetings have to be read again. Needed after a change to the tables or to what is remembered.

const FILE = join(import.meta.dirname, '../../../../apps/demo/data/fernway.json.gz');

/** What the demo searches with, set in apps/demo/compose.yml. Another model's memory finds nothing. */
const DEMO_MODEL_EMBED = 'openai:text-embedding-3-small';

if (process.env.MODEL_EMBED !== DEMO_MODEL_EMBED) {
  console.error(
    `save-demo: set MODEL_EMBED to ${DEMO_MODEL_EMBED}, the model the demo searches with.`,
  );
  process.exit(1);
}
requireModelKey('save-demo: reads the meetings when no saved copy fits');

const company = loadCompany();
await withWiring(async (wiring) => {
  const workspace = await prepareWorkspace(wiring, loadDataset(company.dir), company, false);
  const { workspaceId, tables } = await snapshotWorkspace(wiring.adminUrl, workspace.id);

  // The evals add "(evals)" to its name.
  const workspaces = (tables.workspaces ?? []).map((row) =>
    Object.assign({}, row, { name: company.name }),
  );
  writeFileSync(FILE, gzipSync(JSON.stringify({ workspaceId, tables: { ...tables, workspaces } })));
  console.log(
    `save-demo: ${workspace.ingest.reused ? 'reused' : 'read'} (${workspace.ingest.key})`,
  );
});
