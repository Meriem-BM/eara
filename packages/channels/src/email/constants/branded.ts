import type { Character, Tile } from '../types/branded.ts';

export const TAGLINE = 'Eara, the AI teammate that remembers decisions.';

export const TILES: Record<Tile, { light: string; dark: string }> = {
  sky: { light: '#dae5f2', dark: '#223150' },
  mint: { light: '#dbeadf', dark: '#1f3a2e' },
  peach: { light: '#f4e2d3', dark: '#3a2a20' },
  lilac: { light: '#e6e1f3', dark: '#2f2a4d' },
};

export const CREW: readonly Character[] = ['memory', 'follow-ups', 'meetings', 'briefing'];

export const FONT = "font-family:Geist,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";

export const DISPLAY =
  "font-family:'Funnel Display',Geist,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-weight:500;letter-spacing:-.03em";

export const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

export const DARK = [
  '.bg{background:#1d2027!important}',
  '.card{background:#282c35!important}',
  '.ink{color:#eeede8!important}',
  '.mute{color:#a3a9b4!important}',
  '.line{border-color:#3b404b!important}',
  '.btn{background:#eeede8!important;color:#1d2027!important}',
  ...Object.entries(TILES).map(([name, { dark }]) => `.${name}{background:${dark}!important}`),
].join('');
