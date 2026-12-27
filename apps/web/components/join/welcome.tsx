import { LinkButton } from '@web/components/ui/button.tsx';
import { Character } from '@web/components/ui/character.tsx';

const REASONS = [
  {
    character: 'memory',
    title: 'Ask what was decided',
    text: 'And what changed since, with the message it came from.',
  },
  {
    character: 'follow-ups',
    title: 'Never lose a promise',
    text: 'Eara keeps who said they would do what, and by when.',
  },
  {
    character: 'briefing',
    title: 'What’s private stays private',
    text: 'Only you can ask about your own conversations. Not even the owner can.',
  },
] as const;

/** What a teammate reads before they have an account. */
export function Welcome({ href }: { href: string }) {
  return (
    <>
      <ul className="grid gap-4.5">
        {REASONS.map(({ character, title, text }) => (
          <li key={title} className="flex items-start gap-3.5">
            <Character name={character} size={40} className="shrink-0" />
            <div>
              <p className="font-semibold">{title}</p>
              <p className="text-[14.5px] leading-snug text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <LinkButton href={href}>Join your team</LinkButton>
        <span className="text-[13.5px] text-faint">Takes a minute</span>
      </div>
    </>
  );
}
