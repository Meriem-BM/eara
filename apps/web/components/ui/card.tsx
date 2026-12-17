import type { ReactNode } from 'react';

export function Card({ children }: { children: ReactNode }) {
  return <section className="card p-6">{children}</section>;
}
