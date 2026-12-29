export type Tile = 'sky' | 'mint' | 'peach' | 'lilac';

export type Character = 'memory' | 'follow-ups' | 'meetings' | 'briefing';

interface Step {
  tile: Tile;
  character: Character;
  title: string;
  text: string;
}

export interface BrandedEmail {
  to: string;
  /** Eara's own address. */
  address: string;
  /** Where the web app is: the pictures come from there. */
  appUrl: string;
  subject: string;
  tile: Tile;
  /** The headline, its last words marked in amber. */
  headline: { start: string; marked: string };
  paragraphs: readonly string[];
  button: { label: string; url: string };
  steps?: readonly Step[];
  note: { title: string; text: string };
  /** Why they got it, in small print. */
  footer: string;
  idempotencyKey: string;
}
