import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_DIR } from '../../../config/paths.ts';

/** A public dataset's file, downloaded the first time and kept in `folder`. */
export async function readPublicFile(folder: string, name: string, url: string): Promise<string> {
  const file = join(CACHE_DIR, folder, name);
  if (!existsSync(file)) await download(folder, file, url);
  return readFileSync(file, 'utf8');
}

async function download(folder: string, file: string, url: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${folder}: the download failed (${response.status})`);

  mkdirSync(join(CACHE_DIR, folder), { recursive: true });
  // Under another name until it is whole.
  const unfinished = `${file}.part`;
  writeFileSync(unfinished, Buffer.from(await response.arrayBuffer()));
  renameSync(unfinished, file);
}
