import type { RecordView } from '@eara/core';
import { dayName } from '../../common/utils/time.ts';
import { said } from './lines.ts';

/** Promises by due day: those already late, and those coming up. */
export function promiseLines(
  promises: readonly RecordView[],
  today: string,
): { late: string[]; soon: string[] } {
  const byDay = [...promises].sort((a, b) => dueDay(a).localeCompare(dueDay(b)));
  const line = (promise: RecordView) => `${said(promise)} (due ${dayName(dueDay(promise), today)})`;
  return {
    late: byDay.filter((promise) => dueDay(promise) < today).map(line),
    soon: byDay.filter((promise) => dueDay(promise) >= today).map(line),
  };
}

const dueDay = (promise: RecordView) => promise.attrs.dueDate ?? '';
