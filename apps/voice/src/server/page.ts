import { readdirSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';

// The page the bot shows as its camera, read once at startup. Only these files can be
// asked for, so no path reaches anything else on disk.

const FOLDER = new URL('../page/', import.meta.url);
const CONTENT_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

export interface PageFile {
  type: string;
  body: string;
}

const files = new Map<string, PageFile>();
for (const name of readdirSync(FOLDER, { recursive: true, encoding: 'utf8' })) {
  const type = CONTENT_TYPES[extname(name)];
  if (type === undefined) continue; // a folder
  const path = name === 'index.html' ? '/page' : `/page/${name}`;
  files.set(path, { type, body: readFileSync(new URL(name, FOLDER), 'utf8') });
}

/** The page itself at /page, its scripts and styles below it. */
export const pageFile = (path: string): PageFile | undefined => files.get(path);
