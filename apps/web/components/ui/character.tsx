import Image from 'next/image';

export type CharacterName = 'memory' | 'follow-ups' | 'meetings' | 'briefing';

interface CharacterProps {
  name: CharacterName;
  size: number;
  className?: string;
}

/** One of Eara's four characters, the same as on the landing page. */
export function Character({ name, size, className }: CharacterProps) {
  return (
    <Image src={`/jobs/${name}.png`} alt="" width={size} height={size} className={className} />
  );
}

const CREW: readonly CharacterName[] = ['memory', 'follow-ups', 'meetings', 'briefing'];

/** All four, side by side. */
export function Crew({ size }: { size: number }) {
  return (
    <div aria-hidden="true" className="flex gap-1">
      {CREW.map((name) => (
        <Character key={name} name={name} size={size} />
      ))}
    </div>
  );
}
