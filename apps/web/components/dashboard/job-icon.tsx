import Image from 'next/image';

/** The four things the assistant does for the team, each with its own character. */
export type Job = 'memory' | 'meetings' | 'follow-ups' | 'briefing';

/**
 * A job's character, in place of a row's icon. It only ever stands next to its own job:
 * the assistant's face stays the Echo rings.
 */
export function JobIcon({ job }: { job: Job }) {
  return (
    <Image
      src={`/jobs/${job}.png`}
      alt=""
      width={28}
      height={28}
      className="transition-transform duration-300 ease-out group-hover:-translate-y-0.5 group-hover:-rotate-6 motion-reduce:transition-none motion-reduce:group-hover:transform-none"
    />
  );
}
