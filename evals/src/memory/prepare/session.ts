import { indexMeetings } from '../../common/setup/database/meetings.ts';
import type { AskedCompany } from '../../common/types/company.ts';
import type { MeetingIndex } from '../../common/types/database.ts';
import type { Dataset } from '../../common/types/dataset.ts';
import type { EvalWiring } from '../../common/types/wiring.ts';
import type { EvalWorkspace } from '../../common/types/workspace.ts';
import { prepareWorkspace } from '../../common/workspace/workspace.ts';
import type { RecordCheck } from '../../judges/types/memory.ts';
import type { EvalSession, EvidenceMap, PrepareOptions } from '../types/run.ts';
import {
  evidenceKey,
  evidencePlan,
  judgeEvidence,
  loadEvidence,
  saveEvidence,
} from './evidence.ts';
import { checksKey, judgeRecords, loadChecks, saveChecks } from './record-checks.ts';

export async function prepareEval(
  wiring: EvalWiring,
  dataset: Dataset,
  company: AskedCompany,
  { recall, freshIngest }: PrepareOptions,
): Promise<EvalSession> {
  const workspace = await prepareWorkspace(wiring, dataset, company, freshIngest);
  const ingestCalls = wiring.takeModelCalls();

  const stored = {
    dataset,
    ingest: workspace.ingest,
    index: await indexMeetings(wiring.adminUrl, workspace.id),
  };
  const evidenceMap = await evidenceFor(wiring, stored, recall);
  const checks = await checksFor(wiring, stored, recall);
  const labelJudgeCalls = wiring.takeModelCalls();

  return { workspace, index: stored.index, evidenceMap, checks, ingestCalls, labelJudgeCalls };
}

interface StoredMemory {
  dataset: Dataset;
  ingest: EvalWorkspace['ingest'];
  index: MeetingIndex;
}

async function evidenceFor(
  { judge }: EvalWiring,
  { dataset, ingest, index }: StoredMemory,
  recall: boolean,
): Promise<EvidenceMap | null> {
  const key = evidenceKey(ingest.key, judge.recallVersion, dataset.labels);
  const saved = loadEvidence(key);
  const plan = evidencePlan({ ingested: !ingest.reused, cached: saved !== null, recall });
  if (plan === 'skip') return null;
  if (plan === 'reuse') return saved;

  const judged = await judgeEvidence(judge, dataset, index);
  saveEvidence(key, judged);
  return judged;
}

async function checksFor(
  { judge }: EvalWiring,
  { dataset, ingest, index }: StoredMemory,
  recall: boolean,
): Promise<RecordCheck[] | null> {
  const key = checksKey(ingest.key, judge.memoryVersion);
  // A run that ingested has new record ids, so the saved ones are gone.
  const saved = ingest.reused ? loadChecks(key) : null;
  if (saved !== null || !recall) return saved;

  const judged = await judgeRecords(judge, dataset, index);
  saveChecks(key, judged);
  return judged;
}
