import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CACHE = join(import.meta.dirname, '../../.cache');

/** A public dataset's file, downloaded the first time. */
export async function readPublicFile(folder: string, name: string, url: string): Promise<string> {
  const file = join(CACHE, folder, name);
  if (!existsSync(file)) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${folder}: the download failed (${response.status})`);
    mkdirSync(join(CACHE, folder), { recursive: true });
    // Under another name until it is whole.
    writeFileSync(`${file}.part`, Buffer.from(await response.arrayBuffer()));
    renameSync(`${file}.part`, file);
  }
  return readFileSync(file, 'utf8');
}
