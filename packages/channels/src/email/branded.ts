import type { OutgoingEmail } from '@eara/core';

// The look of the emails Eara sends on its own: the logo, the characters and the colours of
// the landing page. Mail clients only trust tables and inline styles, so that's what this is.
// Those that support it switch to the dark colours. Each email also goes out as plain text.

type Tile = 'sky' | 'mint' | 'peach' | 'lilac';
type Character = 'memory' | 'follow-ups' | 'meetings' | 'briefing';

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

const TAGLINE = 'Eara, the AI teammate that remembers decisions.';

export function brandedEmail(email: BrandedEmail): OutgoingEmail {
  return {
    from: `Eara <${email.address}>`,
    to: [email.to],
    cc: [],
    subject: email.subject,
    text: textOf(email),
    html: htmlOf(email),
    inReplyTo: null,
    references: [],
    idempotencyKey: email.idempotencyKey,
  };
}

function textOf({ headline, paragraphs, button, steps = [], note, footer }: BrandedEmail): string {
  return [
    `${headline.start} ${headline.marked}`,
    ...paragraphs,
    `${button.label}: ${button.url}`,
    ...steps.map(({ title, text }, i) => `${i + 1}. ${title}. ${text}`),
    `${note.title} ${note.text}`,
    footer,
    TAGLINE,
  ].join('\n\n');
}

// ---- the page --------------------------------------------------------------

const TILES: Record<Tile, { light: string; dark: string }> = {
  sky: { light: '#dae5f2', dark: '#223150' },
  mint: { light: '#dbeadf', dark: '#1f3a2e' },
  peach: { light: '#f4e2d3', dark: '#3a2a20' },
  lilac: { light: '#e6e1f3', dark: '#2f2a4d' },
};
const CREW: readonly Character[] = ['memory', 'follow-ups', 'meetings', 'briefing'];

const FONT = "font-family:Geist,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
const DISPLAY =
  "font-family:'Funnel Display',Geist,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-weight:500;letter-spacing:-.03em";
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

const DARK = [
  '.bg{background:#1d2027!important}',
  '.card{background:#282c35!important}',
  '.ink{color:#eeede8!important}',
  '.mute{color:#a3a9b4!important}',
  '.line{border-color:#3b404b!important}',
  '.btn{background:#eeede8!important;color:#1d2027!important}',
  ...Object.entries(TILES).map(([name, { dark }]) => `.${name}{background:${dark}!important}`),
].join('');

function htmlOf(email: BrandedEmail): string {
  const { appUrl, headline, paragraphs, button, steps = [], note, footer } = email;
  const picture = (path: string, size: number, style = '') =>
    `<img src="${escaped(new URL(path, appUrl).toString())}" width="${size}" height="${size}" alt="" style="display:block;${style}">`;
  const character = (name: Character, size: number) => picture(`/jobs/${name}.png`, size);

  const crew = CREW.map((name) => `<td style="padding-right:10px">${character(name, 56)}</td>`);
  const body = paragraphs.map((text) => `<p style="margin:0 0 18px">${escaped(text)}</p>`);
  const rows = steps.map(
    ({ tile, character: name, title, text }) => `<tr>
<td width="54" valign="top" style="padding-bottom:18px"><table ${TABLE}><tr><td class="${tile}" style="background:${TILES[tile].light};border-radius:12px;padding:5px">${character(name, 30)}</td></tr></table></td>
<td style="padding-bottom:18px;font-size:16px;line-height:1.45"><strong style="font-weight:600">${escaped(title)}</strong><br><span class="mute" style="color:#5f6571">${escaped(text)}</span></td>
</tr>`,
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escaped(email.subject)}</title>
<style>@media (prefers-color-scheme:dark){${DARK}}</style>
</head>
<body class="bg" style="margin:0;background:#f4f3ef">
<table ${TABLE} width="100%" class="bg ink" style="background:#f4f3ef;color:#1d2027;${FONT}"><tr><td align="center" style="padding:32px 14px">
<table ${TABLE} width="100%" style="max-width:560px;text-align:left">
<tr><td style="padding:0 4px 20px"><table ${TABLE}><tr>
<td>${picture('/apple-icon.png', 36, 'border-radius:9px')}</td>
<td class="ink" style="padding-left:10px;font-size:25px;line-height:1;font-weight:500;letter-spacing:-.035em">eara</td>
</tr></table></td></tr>
<tr><td class="${email.tile} ink" style="background:${TILES[email.tile].light};border-radius:24px 24px 0 0;padding:34px 32px">
<table ${TABLE}><tr>${crew.join('')}</tr></table>
<h1 style="margin:22px 0 0;${DISPLAY};font-size:40px;line-height:1.08">${escaped(headline.start)} <span style="border-bottom:5px solid #f2b544">${escaped(headline.marked)}</span></h1>
</td></tr>
<tr><td class="card ink" style="background:#fcfbf9;border-radius:0 0 24px 24px;padding:30px 32px 32px;font-size:17px;line-height:1.6">
${body.join('\n')}
<table ${TABLE} style="margin:8px 0 30px"><tr><td class="btn" style="background:#1d2027;border-radius:12px"><a href="${escaped(button.url)}" class="btn" style="display:inline-block;padding:14px 26px;border-radius:12px;background:#1d2027;color:#f4f3ef;font-size:16px;font-weight:600;text-decoration:none">${escaped(button.label)}</a></td></tr></table>
${rows.length === 0 ? '' : `<table ${TABLE} width="100%" class="line" style="border-top:1px solid #dfddd7;padding-top:26px;margin-bottom:8px">${rows.join('\n')}</table>`}
<table ${TABLE} width="100%"><tr><td class="bg" style="background:#f4f3ef;border-radius:16px;padding:18px 20px;font-size:15px;line-height:1.55"><strong style="font-weight:600">${escaped(note.title)}</strong> <span class="mute" style="color:#5f6571">${escaped(note.text)}</span></td></tr></table>
</td></tr>
<tr><td class="mute" style="padding:22px 6px 0;color:#5f6571;font-size:13px;line-height:1.55">${escaped(footer)}<br>${TAGLINE}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

/** Names and companies are typed by people: they may not add HTML of their own. */
const escaped = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
