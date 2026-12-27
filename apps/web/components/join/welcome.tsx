import { LinkButton } from '@web/components/ui/button.tsx';
import { Character } from '@web/components/ui/character.tsx';
import { AskToJoin } from './ask-to-join.tsx';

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

interface WelcomeProps {
  code: string;
  /** Where to sign up, from an emailed invitation. Null from the team's shared link. */
  invitedPath: string | null;
}

/** What a teammate reads before they have an account. */
export function Welcome({ code, invitedPath }: WelcomeProps) {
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
      {invitedPath === null ? (
        <AskToJoin code={code} />
      ) : (
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <LinkButton href={invitedPath}>Join your team</LinkButton>
          <span className="text-[13.5px] text-faint">Takes a minute</span>
        </div>
      )}
    </>
  );
}
