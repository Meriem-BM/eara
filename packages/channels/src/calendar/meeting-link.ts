// Where a meeting happens, as a link the meeting bot can open. Only the video services
// the bot can join count; any other link (an agenda, a look-alike host) does not.

const URLS = /https:\/\/[^\s<>"'\\]+/g;

function isMeetingHost(host: string): boolean {
  return (
    host === 'meet.google.com' ||
    host === 'zoom.us' ||
    host.endsWith('.zoom.us') ||
    host === 'teams.microsoft.com' ||
    host === 'teams.live.com'
  );
}

/** The first Google Meet, Zoom or Teams link in the text, else null. */
export function meetingLink(text: string | null): string | null {
  for (const match of text?.match(URLS) ?? []) {
    const candidate = match.replace(/[.,;)>]+$/, '');
    let host: string;
    try {
      host = new URL(candidate).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (isMeetingHost(host)) return candidate;
  }
  return null;
}
