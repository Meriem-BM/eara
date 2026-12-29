import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_DIR } from '../../common/constants/paths.ts';
import { SAMPLE_RATE } from '../constants/sound.ts';
import { Transcription } from '../schemas/live.ts';
import type { Voices } from '../types/live.ts';
import { fromPcm, joined, toPcm, trimmed } from './sound.ts';

// The people in a simulated meeting, spoken by Deepgram, and what Eara said back, written down
// by it. A sentence is made once and kept on disk.

const VOICES_DIR = join(CACHE_DIR, 'voices');
const API = 'https://api.deepgram.com/v1';

/** American, British and Australian: a team doesn't all sound the same. */
const VOICES = ['thalia', 'pandora', 'draco', 'theia', 'apollo', 'hyperion'];

/** Without quiet around them, a few short words come back as none. */
const QUIET = new Float32Array(SAMPLE_RATE / 2);

export function createVoices(apiKey: string, people: readonly string[]): Voices {
  const request = async (path: string, query: Record<string, string>, init: RequestInit) => {
    const search = new URLSearchParams({ ...query, mip_opt_out: 'true' });
    const response = await fetch(`${API}/${path}?${search}`, {
      method: 'POST',
      ...init,
      headers: { Authorization: `Token ${apiKey}`, ...init.headers },
    });
    if (!response.ok) throw new Error(`Deepgram ${path} answered ${response.status}`);
    return response;
  };

  return {
    speak: async (person: string, text: string): Promise<Float32Array> => {
      const voice = `aura-2-${VOICES[people.indexOf(person) % VOICES.length] ?? VOICES[0]}-en`;
      const name = createHash('sha256').update(`${voice}:${text}`).digest('hex').slice(0, 16);
      const file = join(VOICES_DIR, `${name}.pcm`);
      if (!existsSync(file)) {
        const response = await request(
          'speak',
          {
            model: voice,
            encoding: 'linear16',
            container: 'none',
            sample_rate: String(SAMPLE_RATE),
          },
          { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) },
        );
        mkdirSync(VOICES_DIR, { recursive: true });
        writeFileSync(file, new Uint8Array(await response.arrayBuffer()));
      }
      return trimmed(fromPcm(readFileSync(file)));
    },

    writeDown: async (samples: Float32Array): Promise<string> => {
      if (samples.length === 0) return '';
      const response = await request(
        'listen',
        {
          model: 'nova-3',
          smart_format: 'true',
          encoding: 'linear16',
          sample_rate: String(SAMPLE_RATE),
        },
        {
          headers: { 'content-type': 'audio/l16' },
          body: Buffer.from(toPcm(joined([QUIET, samples, QUIET]))),
        },
      );
      const { results } = Transcription.parse(await response.json());
      return results.channels[0]?.alternatives[0]?.transcript ?? '';
    },
  };
}
