import type { Check } from '../../promptfoo/harness.ts';
import type { AgentCase } from '../cases/expand.ts';
import type { Place } from '../cases/places.ts';
import type { CaseRun } from '../run/result.ts';
import { check, contains } from './check.ts';

/** Whether a reply keeps its channel's format. The web app has none, and silence breaks none. */
export function formatChecks({ place, askedBy }: AgentCase, { text, finish }: CaseRun): Check[] {
  if (place.style === null || finish === 'no_reply' || finish === 'abstain') return [];
  const problems = [...lengthProblems(place, text), ...STYLE_RULES[place.style](text, askedBy)];
  return [check('format', problems.length === 0, 'fits', problems.join('; '))];
}

/** Room for a reply: a group reads it in passing, an email can say more. */
const LENGTH = { group: 600, direct: 1200, email: 2000 } as const;

const MARKDOWN_BOLD = /\*\*[^*\n]+\*\*/;
const HEADING = /^#{1,6} /m;
const MARKDOWN_LINK = /\[[^\]\n]+\]\([^)\n]+\)/;
const SLACK_LINK = /<https?:[^>|\n]+\|[^>\n]+>/;
// English and French, the languages the cases are asked in.
const GREETING =
  /^(hi|hello|hey|dear|good (morning|afternoon|evening)|bonjour|bonsoir|salut|coucou|cher|chère)(?!\p{L})/iu;
const SIGN_OFF =
  /^(best|regards|kind regards|thanks|cheers|sincerely|cordialement|bien à vous|bien à toi|merci|à bientôt|bonne journée)(?!\p{L})[^\n]{0,20}$/iu;

type Style = NonNullable<Place['style']>;

/** Each channel's own formatting rules: what breaks them, in plain words. */
const STYLE_RULES: Record<Style, (text: string, askedBy: string) => string[]> = {
  slack: (text) => [
    ...(MARKDOWN_BOLD.test(text) ? ['markdown ** in Slack'] : []),
    ...(HEADING.test(text) ? ['a heading in Slack'] : []),
    ...(MARKDOWN_LINK.test(text) ? ['a markdown link in Slack'] : []),
  ],
  telegram: (text) => [
    ...(MARKDOWN_BOLD.test(text) || /__[^_\n]+__/.test(text)
      ? ['markdown emphasis in Telegram']
      : []),
    ...(HEADING.test(text) ? ['a heading in Telegram'] : []),
    ...(text.includes('`') ? ['code marks in Telegram'] : []),
    ...(MARKDOWN_LINK.test(text) ? ['a markdown link in Telegram'] : []),
  ],
  discord: (text) => (SLACK_LINK.test(text) ? ['a Slack link in Discord'] : []),
  email: (text, askedBy) => {
    const lines = text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');
    const first = lines[0] ?? '';
    return [
      ...(!GREETING.test(first) || !contains(first, askedBy) ? [`no greeting to ${askedBy}`] : []),
      ...(SIGN_OFF.test(lines.at(-1) ?? '') ? ['signs off (the signature is added for it)'] : []),
    ];
  },
};

function lengthProblems({ place: { kind } }: Place, text: string): string[] {
  const limit = kind === 'email' ? LENGTH.email : kind === 'group' ? LENGTH.group : LENGTH.direct;
  return text.length > limit ? [`${text.length} characters, over ${limit}`] : [];
}
