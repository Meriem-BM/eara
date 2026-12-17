import Image from 'next/image';
import type { ReactNode } from 'react';
import { Row } from '@web/components/ui/row.tsx';

interface JobProps {
  /** Its character, from public/jobs. */
  icon: 'memory' | 'meetings' | 'follow-ups' | 'briefing';
  title: string;
  detail: string;
  children?: ReactNode;
}

export function Job({ icon, title, detail, children }: JobProps) {
  const character = (
    <Image
      src={`/jobs/${icon}.png`}
      alt=""
      width={28}
      height={28}
      className="transition-transform duration-300 ease-out group-hover:-translate-y-0.5 group-hover:-rotate-6 motion-reduce:transition-none motion-reduce:group-hover:transform-none"
    />
  );
  return (
    <Row icon={character} title={title} detail={detail}>
      {children}
    </Row>
  );
}
