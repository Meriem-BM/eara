import { type Answering, answerQuestion } from '@eara/agent';
import { EaraError, RecordKind } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ScopeEnv } from '../auth/scope.ts';
import { logInfo } from '../common/log.ts';
import { parseJsonBody } from '../validation/body.ts';
import { parseQuery } from '../validation/query.ts';

const AskBody = z.object({
  question: z.string().trim().min(1).max(2_000),
  asOf: z.iso.datetime({ offset: true }).optional(),
});

const RecordsQuery = z.object({
  kind: RecordKind.optional(),
  entity: z.string().trim().min(1).max(200).optional(),
  includeHistory: z.enum(['true', 'false']).optional(),
});

/** The asker's calendar day: only they know their timezone. */
const CountsQuery = z.object({ today: z.iso.date() });

const RecordId = z.uuid();

/** POST /ask, GET /records, GET /records/counts, GET /records/:id/history. Validate → call memory → map. */
export function readRoutes(memory: MemoryReader, answering: Answering): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>()
    .post('/ask', async (c) => {
      const body = await parseJsonBody(c, AskBody);
      const answer = await answerQuestion(answering, {
        scope: c.get('scope'),
        surface: 'chat',
        origin: 'api',
        channelRef: null,
        question: body.question,
        ...(body.asOf === undefined ? {} : { asOf: new Date(body.asOf) }),
      });
      logInfo('ask', {
        abstained: answer.abstained,
        citations: answer.citations.length,
        latencyMs: answer.latencyMs,
      });
      return c.json(answer);
    })
    .get('/records', async (c) => {
      const query = parseQuery(c, RecordsQuery);
      const records = await memory.listRecords(c.get('scope'), {
        kind: query.kind ?? null,
        entityName: query.entity ?? null,
        includeHistory: query.includeHistory === 'true',
      });
      return c.json({ records });
    })
    .get('/records/counts', async (c) => {
      const { today } = parseQuery(c, CountsQuery);
      return c.json(await memory.recordCounts(c.get('scope'), new Date(today)));
    })
    .get('/records/:id/history', async (c) => {
      // A malformed id can't name any record: same answer as an unknown or hidden one.
      const recordId = RecordId.safeParse(c.req.param('id'));
      if (!recordId.success) throw new EaraError('not_found', 'record not found');
      return c.json(await memory.recordHistory(c.get('scope'), recordId.data));
    });
}
