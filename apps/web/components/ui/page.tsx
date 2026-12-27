import type { ReactNode } from 'react';

interface PageProps {
  title: string;
  lead: string;
  children?: ReactNode;
}

/** A dashboard page under its title. */
export function Page({ title, lead, children }: PageProps) {
  return (
    <div className="animate-rise">
      <header className="mb-2">
        <h1 className="font-display text-[30px] leading-tight font-medium">{title}</h1>
        <p className="mt-1 text-muted">{lead}</p>
      </header>
      {children}
    </div>
  );
}
