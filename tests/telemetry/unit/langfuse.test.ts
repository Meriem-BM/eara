import type { AgentRunTrace, IngestResult, MemorySave } from '@eara/core';
import { connectLangfuse, type Score, type TraceContent } from '@eara/telemetry';
import { InMemorySpanExporter, type ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { describe, expect, it } from 'vitest';

// What leaves the process for Langfuse, caught before it is sent.

const RUN_ID = '3f1c2a9e-8b7d-4c6e-9a5f-0e1d2c3b4a59';
const at = (seconds: number) => new Date(Date.UTC(2026, 11, 18, 9, 0, seconds));

const run: AgentRunTrace = {
  runId: RUN_ID,
  workspaceId: 'w-1',
  personId: 'p-1',
  surface: 'chat',
  origin: 'slack',
  channelRef: 'slack:T1:C1',
  model: 'agent@v1-3fa9c2/openai:gpt-test',
  status: 'completed',
  outcome: 'answered',
  finish: 'answer',
  plan: {
    goal: 'SECRET-GOAL the launch date',
    finish: 'answer',
    steps: [
      { tool: 'search_memory', why: 'SECRET-WHY what was decided' },
      { tool: 'list_commitments', why: 'SECRET-WHY who owes it' },
    ],
  },
  metrics: {
    planned: true,
    replans: 0,
    planAdherence: 0.5,
    unplannedLookups: 0,
    finishedAsPlanned: true,
    modelSteps: 2,
    lookups: 1,
    emptyLookups: 0,
    repeatedLookups: 0,
    refusedCalls: 0,
    toolErrors: 0,
    lookupMs: 500,
    citationsDropped: 0,
    parts: 2,
    partsBlocked: 1,
    repairs: 1,
    stalls: 0,
    cachedLookups: 0,
    retries: 1,
    escalated: false,
    clarified: true,
    approvalAsked: true,
    actionsApplied: 1,
    peakContextTokens: 1_200,
    shortenedResults: 2,
    secretsRemoved: 1,
    inputsFlagged: 2,
    inputsUnchecked: 1,
    stoppedBy: 'cost',
    outputChanged: true,
  },
  startedAt: at(0),
  finishedAt: at(4),
  question: 'SECRET-QUESTION about the launch',
  answer: 'SECRET-ANSWER January 20.',
  citations: 1,
  steps: [
    {
      kind: 'state',
      from: 'intake',
      to: 'step',
      reason: 'admitted',
      startedAt: at(0),
      latencyMs: 0,
    },
    {
      kind: 'model',
      contextTokens: 800,
      shortened: 0,
      startedAt: at(0),
      latencyMs: 1000,
      inputTokens: 120,
      cachedInputTokens: 100,
      outputTokens: 30,
      costUsd: 0.001,
      calls: [{ name: 'search_memory', input: { query: 'SECRET-QUERY launch' } }],
    },
    {
      kind: 'tool',
      startedAt: at(1),
      latencyMs: 500,
      tool: 'search_memory',
      input: { query: 'SECRET-QUERY launch' },
      output: 'SECRET-OUTPUT We moved the launch.',
      found: 2,
      receiptIds: ['r-1', 'r-2'],
      errorCode: null,
      cached: false,
      retries: 0,
    },
    {
      kind: 'model',
      contextTokens: 800,
      shortened: 0,
      startedAt: at(2),
      latencyMs: 2000,
      inputTokens: 300,
      cachedInputTokens: 0,
      outputTokens: 40,
      costUsd: 0.002,
      calls: [{ name: 'answer', input: { answer: 'SECRET-ANSWER January 20.' } }],
    },
  ],
  inputTokens: 420,
  outputTokens: 70,
  costUsd: 0.003,
};

const extractCall = {
  task: 'extract',
  model: 'gpt-test',
  inputTokens: 900,
  cachedInputTokens: 0,
  outputTokens: 80,
  latencyMs: 1500,
  costUsd: 0.004,
};

const save: MemorySave = {
  workspaceId: 'w-1',
  channel: 'slack',
  messages: 4,
  lastSaidAt: at(0),
  late: false,
};

const saved: IngestResult = {
  threadId: 't-1',
  episodes: 1,
  records: { created: 3, duplicates: 0, superseded: 1, contradictions: 0, fulfilled: 0 },
  extractor: 'extract@test',
  resolver: 'resolve@test',
  ms: 20,
  redacted: 0,
};

function connected(content: TraceContent = 'metadata') {
  const exporter = new InMemorySpanExporter();
  const scores: Score[] = [];
  const langfuse = connectLangfuse(
    {
      publicKey: 'pk-lf-test',
      secretKey: 'sk-lf-test',
      baseUrl: 'http://localhost:3030',
      environment: 'test',
      content,
    },
    { exporter, sendScore: (score) => scores.push(score) },
  );
  const spans = async (): Promise<ReadableSpan[]> => {
    await langfuse.flush();
    const sent = exporter.getFinishedSpans();
    await langfuse.shutdown();
    return sent;
  };
  return { langfuse, spans, scores };
}

async function exported(
  content: TraceContent,
): Promise<{ spans: ReadableSpan[]; scores: Score[] }> {
  const { langfuse, spans, scores } = connected(content);
  langfuse.telemetry.recordRun(run);
  langfuse.telemetry.recordModelCall(extractCall);
  // Already part of its run's trace.
  langfuse.telemetry.recordModelCall({
    task: 'agent',
    model: 'gpt-test',
    inputTokens: 1,
    cachedInputTokens: 0,
    outputTokens: 1,
    latencyMs: 1,
  });
  return { spans: await spans(), scores };
}

const attribute = (span: ReadableSpan | undefined, key: string) => span?.attributes[key];

describe('the Langfuse adapter', () => {
  it('sends a run as one trace: the agent, a generation per model step, a span per tool', async () => {
    const { spans } = await exported('full');
    const traceId = RUN_ID.replaceAll('-', '');
    const inRun = spans.filter((span) => span.spanContext().traceId === traceId);
    const byName = (name: string) => inRun.find((span) => span.name === name);

    expect(inRun.map((span) => span.name).sort()).toEqual(
      ['agent run', 'intake → step', 'model step 1', 'model step 2', 'search_memory'].sort(),
    );
    const root = byName('agent run');
    expect(attribute(root, 'langfuse.observation.type')).toBe('agent');
    expect(attribute(root, 'user.id')).toBe('p-1');
    expect(attribute(root, 'session.id')).toBe('slack:T1:C1');
    expect(attribute(byName('model step 2'), 'langfuse.observation.type')).toBe('generation');
    expect(attribute(byName('model step 2'), 'langfuse.observation.model.name')).toBe('gpt-test');
    expect(attribute(byName('search_memory'), 'langfuse.observation.type')).toBe('tool');
    const moved = byName('intake → step');
    expect(attribute(moved, 'langfuse.observation.type')).toBe('event');
    expect(JSON.stringify(moved?.attributes)).toContain('admitted');
    expect(JSON.stringify(root?.attributes)).toContain('answered');
    expect(attribute(byName('search_memory'), 'langfuse.observation.output')).toContain(
      'SECRET-OUTPUT',
    );
    // Cached tokens apart, or Langfuse counts them twice.
    expect(attribute(byName('model step 1'), 'langfuse.observation.usage_details')).toBe(
      JSON.stringify({ input: 20, input_cached_tokens: 100, output: 30 }),
    );
    // Each step where it really happened, under the run.
    expect(byName('search_memory')?.startTime).toEqual([Date.UTC(2026, 11, 18, 9, 0, 1) / 1000, 0]);
    expect(byName('search_memory')?.parentSpanContext?.spanId).toBe(root?.spanContext().spanId);

    const calls = spans.filter((span) => span.spanContext().traceId !== traceId);
    expect(calls.map((span) => span.name)).toEqual(['model call: extract']);
  });

  it('with metadata only, no words leave: no question, answer, query or tool output', async () => {
    const { spans, scores } = await exported('metadata');
    const sent = JSON.stringify([spans.map((span) => span.attributes), scores]);

    expect(sent).not.toContain('SECRET');
    expect(spans.map((span) => span.name)).toContain('search_memory');
    expect(sent).toContain('usage_details');
    // What was planned, without the words.
    expect(sent).toContain('list_commitments');
  });

  it('scores every run on its trace from its metrics, words or not', async () => {
    const { scores } = await exported('metadata');
    const traceId = RUN_ID.replaceAll('-', '');

    expect(scores.every((score) => score.traceId === traceId)).toBe(true);
    expect(scores).toEqual(
      expect.arrayContaining([
        { traceId, name: 'finish', value: 'answer', dataType: 'CATEGORICAL' },
        { traceId, name: 'stopped_by', value: 'cost', dataType: 'CATEGORICAL' },
        { traceId, name: 'planned', value: 1, dataType: 'BOOLEAN' },
        { traceId, name: 'finished_as_planned', value: 1, dataType: 'BOOLEAN' },
        { traceId, name: 'plan_adherence', value: 0.5, dataType: 'NUMERIC' },
        { traceId, name: 'lookups', value: 1, dataType: 'NUMERIC' },
        { traceId, name: 'citations_dropped', value: 0, dataType: 'NUMERIC' },
        { traceId, name: 'parts', value: 2, dataType: 'NUMERIC' },
        { traceId, name: 'parts_blocked', value: 1, dataType: 'NUMERIC' },
        { traceId, name: 'repairs', value: 1, dataType: 'NUMERIC' },
        { traceId, name: 'stalls', value: 0, dataType: 'NUMERIC' },
        { traceId, name: 'cached_lookups', value: 0, dataType: 'NUMERIC' },
        { traceId, name: 'retries', value: 1, dataType: 'NUMERIC' },
        { traceId, name: 'escalated', value: 0, dataType: 'BOOLEAN' },
        { traceId, name: 'clarified', value: 1, dataType: 'BOOLEAN' },
        { traceId, name: 'approval_asked', value: 1, dataType: 'BOOLEAN' },
        { traceId, name: 'actions_applied', value: 1, dataType: 'NUMERIC' },
        { traceId, name: 'peak_context_tokens', value: 1_200, dataType: 'NUMERIC' },
        { traceId, name: 'shortened_results', value: 2, dataType: 'NUMERIC' },
        { traceId, name: 'secrets_removed', value: 1, dataType: 'NUMERIC' },
        { traceId, name: 'inputs_flagged', value: 2, dataType: 'NUMERIC' },
        { traceId, name: 'output_changed', value: 1, dataType: 'BOOLEAN' },
      ]),
    );
  });

  it('puts the model calls of a memory save under it, with its name and company', async () => {
    const { langfuse, spans, scores } = connected();
    await langfuse.telemetry.followSave(save, async () => {
      await Promise.resolve();
      langfuse.telemetry.recordModelCall(extractCall);
      return saved;
    });

    const [call, root] = await spans();
    expect(call?.parentSpanContext?.spanId).toBe(root?.spanContext().spanId);
    expect(call?.attributes).toMatchObject({
      'langfuse.trace.name': 'memory: slack',
      'langfuse.trace.tags': ['memory', 'slack', 'company:w-1'],
    });
    expect(scores).toContainEqual(expect.objectContaining({ name: 'records_created', value: 3 }));
  });

  it('says that a memory save failed, without the words of the error', async () => {
    const { langfuse, spans, scores } = connected();
    const failing = langfuse.telemetry.followSave(save, async () => {
      throw new Error('SECRET what was said');
    });
    await expect(failing).rejects.toThrow('SECRET');

    expect(JSON.stringify((await spans()).map((span) => span.attributes))).not.toContain('SECRET');
    expect(scores).toEqual([expect.objectContaining({ name: 'memory_saved', value: 0 })]);
  });

  it("counts a live meeting's model calls to that meeting and its company", async () => {
    const { langfuse, spans } = connected();
    await langfuse.telemetry.inMeeting({ workspaceId: 'w-1', botId: 'bot-1' }, async () => {
      await Promise.resolve();
      langfuse.telemetry.recordModelCall(extractCall);
    });

    const [call] = await spans();
    expect(call?.attributes).toMatchObject({
      'session.id': 'meeting:bot-1',
      'langfuse.trace.tags': expect.arrayContaining(['company:w-1']),
    });
  });

  it("puts a reaction on its run's trace as user_feedback, one per run so the latest wins", () => {
    const { langfuse, scores } = connected();
    const traceId = RUN_ID.replaceAll('-', '');

    langfuse.telemetry.recordFeedback({ runId: RUN_ID, helpful: true });
    langfuse.telemetry.recordFeedback({ runId: RUN_ID, helpful: false });

    expect(scores).toEqual([
      { id: `feedback-${traceId}`, traceId, name: 'user_feedback', value: 1, dataType: 'BOOLEAN' },
      { id: `feedback-${traceId}`, traceId, name: 'user_feedback', value: 0, dataType: 'BOOLEAN' },
    ]);
  });
});
