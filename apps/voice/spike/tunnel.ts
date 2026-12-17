import { spawn } from 'node:child_process';

/** A temporary public https address for a local port (cloudflared quick tunnel). */
export function openTunnel(port: number): Promise<{ url: string; close: () => void }> {
  const child = spawn(
    'cloudflared',
    ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`],
    {
      stdio: ['ignore', 'ignore', 'pipe'],
    },
  );
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('tunnel did not start in 30 s')), 30_000);
    child.stderr.on('data', (data) => {
      const match = String(data).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (match) {
        clearTimeout(timer);
        // The address exists before its DNS has spread; give it a moment.
        setTimeout(() => resolve({ url: match[0], close: () => child.kill() }), 4000);
      }
    });
    child.on('exit', (code) => reject(new Error(`cloudflared exited ${code}`)));
  });
}
