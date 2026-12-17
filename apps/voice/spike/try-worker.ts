// Throwaway: runs the real voice worker against one Meet, with the Fernway (evals)
// workspace. Adds a meeting_name identity so the host's Meet name counts as Sara
// (the owner), in the local database only.
// node --conditions=development --env-file=.env apps/voice/spike/try-worker.ts <meet-url> <your Meet name>
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createRecallClient, signMeetingSession } from '@eara/channels';
import { openTunnel } from './tunnel.ts';

const [meetingUrl, hostName] = process.argv.slice(2);
if (!meetingUrl || !hostName) throw new Error('usage: try-worker.ts <meet-url> <your Meet name>');
const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} missing`);
  return value;
};

// Throwaway: borrows storage's pg rather than adding a dependency to the voice app.
const pg = createRequire(import.meta.url)('../../../packages/storage/node_modules/pg');
const db = new pg.Client({ connectionString: env('DATABASE_ADMIN_URL') });
await db.connect();
const found = await db.query(
  `select w.id as workspace_id, p.id as person_id from workspaces w
   join people p on p.workspace_id = w.id and p.role = 'owner'
   where w.name = 'Fernway (evals)'`,
);
const owner = found.rows[0];
if (!owner) throw new Error('no Fernway (evals) workspace: run the evals once');
await db.query(
  `insert into identities (workspace_id, person_id, kind, value) values ($1, $2, 'meeting_name', $3)
   on conflict do nothing`,
  [owner.workspace_id, owner.person_id, hostName.toLowerCase()],
);
await db.end();

const port = 8790;
const secret = randomBytes(32).toString('base64url');
const worker = spawn(process.execPath, ['--conditions=development', 'apps/voice/src/main.ts'], {
  env: {
    ...process.env,
    VOICE_PORT: String(port),
    VOICE_SESSION_SECRET: secret,
    MODEL_VOICE: 'openai:gpt-5.4-mini',
  },
  stdio: ['ignore', 'inherit', 'inherit'],
});
const tunnel = await openTunnel(port);
const host = new URL(tunnel.url).host;
// A new tunnel address takes a while to resolve. A bot that loads the page before then
// shows a blank camera and never retries. Ask public DNS, as Recall's servers do: this
// Mac caches the "no such name" it got a moment ago.
const publicDns = new Resolver();
publicDns.setServers(['1.1.1.1', '8.8.8.8']);
for (let attempt = 0; ; attempt++) {
  const found = await publicDns.resolve4(host).then(
    (ips) => ips.length > 0,
    () => false,
  );
  if (found) break;
  if (attempt === 90) throw new Error('tunnel never came up');
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
await new Promise((resolve) => setTimeout(resolve, 5000));
console.log('· tunnel is up');
const session = signMeetingSession(
  {
    workspaceId: owner.workspace_id,
    joinerId: owner.person_id,
    title: 'Fernway weekly',
    seriesKey: null,
  },
  secret,
  new Date(),
);
const recall = createRecallClient({
  apiKey: env('RECALL_API_KEY'),
  region: env('RECALL_REGION'),
  fetch,
});
const { botId } = await recall.createBot({
  meetingUrl,
  botName: 'Eara',
  outputMediaUrl: `https://${host}/page?session=${session}`,
  realtimeUrl: `wss://${host}/recall?session=${session}`,
  metadata: {},
});
// For try-ingest.ts: what Recall's webhook would carry once the transcript is ready.
writeFileSync(
  'apps/voice/spike/.last-meeting.json',
  JSON.stringify({
    botId,
    workspaceId: owner.workspace_id,
    joinerId: owner.person_id,
    title: 'Fernway weekly',
    startedAt: new Date().toISOString(),
  }),
);
console.log('· Eara is knocking: admit it in Meet. Ctrl-C to end.');

let ending = false;
const end = async () => {
  if (ending) return;
  ending = true;
  console.log('· leaving');
  await recall.leave(botId).catch(() => {});
  worker.kill();
  tunnel.close();
  process.exit(0);
};
process.on('SIGINT', () => void end());
process.on('SIGTERM', () => void end());
worker.on('exit', () => void end());
