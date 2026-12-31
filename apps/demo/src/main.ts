import { createAgent } from '@eara/agent';
import { COULD_NOT_ANSWER, formatAnswer } from '@eara/channels';
import { readDbEnv } from '@eara/db/env';
import { createModels, readLlmEnv, requireAgentPrices } from '@eara/llm';
import { createMemoryReader } from '@eara/memory';
import {
  createDatabase,
  createPgAgentLog,
  createPgAgentOperations,
  createPgScopedStore,
} from '@eara/storage';
import { type ChatPerson, runChat } from './chat.ts';
import { openCompany } from './company.ts';
import { openTerminal } from './terminal.ts';

// `docker compose -f apps/demo/compose.yml run --rm --build demo`: ask Eara about a made-up company.
// The agent, the memory and the database rules are the app's own. It is given nothing to act
// with, so it can only look things up and answer.

/** The day the company's story is told from. */
const TODAY = new Date('2026-12-04T12:00:00Z');

const STARTS_AS = 'Lina Haddad';

const QUESTIONS = [
  'When does Fernway launch?',
  'Did the launch date change, and why?',
  'What did Sara and Omar talk about in their one-on-one?',
];

/** How a run ends when the model can't be reached. */
const GAVE_UP: ReadonlySet<string> = new Set(['escalated', 'unavailable']);

/** What the person can do about it. For anything else, they can only ask again. */
const PROBLEMS: Readonly<Record<string, string>> = {
  bad_key: 'Your key was refused. Check it, then start the demo again.',
  no_credit: 'Your key has no credit left. Add some, then ask again.',
};

if (!process.env.OPENAI_API_KEY && !process.env.AI_GATEWAY_API_KEY) {
  console.error(
    'The demo needs OPENAI_API_KEY, or AI_GATEWAY_API_KEY. A question costs under a cent.',
  );
  process.exit(1);
}

const dbEnv = readDbEnv();
const llmEnv = readLlmEnv(process.env);
requireAgentPrices(llmEnv);

let costUsd = 0;
/** Why model calls failed, for the question being answered. */
let failures: string[] = [];
const models = await createModels(
  llmEnv,
  (call) => {
    costUsd += call.costUsd ?? 0;
  },
  (call) => {
    failures.push(call.reason);
  },
);

const company = await openCompany(dbEnv.DATABASE_ADMIN_URL);
const db = createDatabase(dbEnv.DATABASE_URL);
const startedAt = performance.now();
const clock = { now: () => new Date(TODAY.getTime() + performance.now() - startedAt) };

const agent = createAgent({
  model: models.agent,
  replies: models.replies,
  instructions: models.instructions,
  reader: createMemoryReader({
    scopedStore: createPgScopedStore(db),
    embedder: models.embedder,
    clock,
  }),
  log: createPgAgentLog(db),
  operations: createPgAgentOperations(db),
  clock,
  ids: { uuid: () => crypto.randomUUID() },
});

async function ask(person: ChatPerson, question: string): Promise<string> {
  failures = [];
  const reply = await agent
    .run({
      scope: { workspaceId: company.workspaceId, personId: person.id },
      surface: 'chat',
      origin: 'cli',
      channelRef: `demo:${person.id}`,
      place: { kind: 'direct', name: null },
      question,
    })
    .catch((error: unknown) => {
      if (failures.length === 0) throw error;
      return null;
    });

  // Eara only says that something isn't answering. Here the person can often fix it.
  const [reason] = failures;
  if (reason !== undefined && (reply === null || GAVE_UP.has(reply.outcome))) {
    return PROBLEMS[reason] ?? `The model couldn't answer (${reason}). Please ask again.`;
  }
  return reply === null ? COULD_NOT_ANSWER : formatAnswer(reply, 'email');
}

const first = company.people.find(({ name }) => name === STARTS_AS);
if (first === undefined) throw new Error(`${STARTS_AS} isn't in the demo's company`);

const terminal = openTerminal(process.stdin, process.stdout);
console.log(`\nThis is Eara, at ${company.name}, a made-up company. It is December 4, 2026.`);
await runChat({
  people: [first, ...company.people.filter((person) => person !== first)],
  questions: QUESTIONS,
  lines: terminal.lines,
  write: terminal.write,
  prompt: terminal.prompt,
  ask,
});

terminal.close();
await db.destroy();
console.log(`\nThis cost about $${costUsd.toFixed(4)}. To remove the demo:`);
console.log('docker compose -f apps/demo/compose.yml down --rmi local');
