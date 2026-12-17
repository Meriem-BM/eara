import type { RecordView, RetrievedItem } from '@eara/core';
import type { MemoryReader } from '@eara/memory';

/**
 * Memory as the agent's tools read it, keeping each record and excerpt they were
 * shown: the agent's counterpart of what the answerer saw, so retrieval is scored
 * the same way for both. Each item once, in the order first seen.
 */
export function recordShown(reader: MemoryReader): {
  reader: MemoryReader;
  take(): RetrievedItem[];
} {
  let shown = new Map<string, RetrievedItem>();
  const keep = (items: readonly RetrievedItem[]) => {
    for (const item of items) if (!shown.has(item.id)) shown.set(item.id, item);
  };
  const keepRecords = (records: readonly RecordView[]) =>
    keep(records.map((record) => ({ id: record.id, type: 'record', text: record.content })));
  return {
    reader: {
      ...reader,
      search: async (scope, plan, asOf) => {
        const receipts = await reader.search(scope, plan, asOf);
        keep(receipts.map(({ id, type, text }) => ({ id, type, text })));
        return receipts;
      },
      listRecords: async (scope, filter) => {
        const records = await reader.listRecords(scope, filter);
        keepRecords(records);
        return records;
      },
      recordHistory: async (scope, recordId) => {
        const history = await reader.recordHistory(scope, recordId);
        keepRecords(history.versions);
        return history;
      },
      projectState: async (scope, projectName, asOf) => {
        const state = await reader.projectState(scope, projectName, asOf);
        keepRecords([...state.records, ...state.openCommitments]);
        return state;
      },
    },
    take: () => {
      const items = [...shown.values()];
      shown = new Map();
      return items;
    },
  };
}
