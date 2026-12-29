import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';

const VOICE_APP = join(import.meta.dirname, '../../../../apps/voice');
const PORT = 8799;
const STARTS_WITHIN_MS = 30_000;

/** Eara's own voice server, started for one run, with the meeting platform left out. */
export async function startVoice(sessionSecret: string, logFile: string) {
  const server = spawn('node', ['--conditions=development', '--import', 'tsx', 'src/main.ts'], {
    cwd: VOICE_APP,
    env: {
      ...process.env,
      VOICE_PORT: String(PORT),
      VOICE_SESSION_SECRET: sessionSecret,
      RECALL_API_KEY: 'simulated',
      RECALL_REGION: 'us-west-2',
      TELEMETRY_ENVIRONMENT: 'eval',
    },
  });
  const log = createWriteStream(logFile);
  server.stderr.pipe(log);

  await new Promise<void>((resolve, reject) => {
    const fail = () => {
      clearTimeout(timer);
      server.kill('SIGTERM');
      reject(new Error(`the voice server didn't start: see ${logFile}`));
    };
    const timer = setTimeout(fail, STARTS_WITHIN_MS);
    server.once('exit', fail);
    server.stdout.on('data', (data: Buffer) => {
      log.write(data);
      if (!data.includes('voice worker listening')) return;
      clearTimeout(timer);
      server.off('exit', fail);
      resolve();
    });
  });

  return { origin: `http://127.0.0.1:${PORT}`, stop: () => server.kill('SIGTERM') };
}
