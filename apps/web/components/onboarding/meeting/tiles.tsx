import type { ComponentProps, ReactNode } from 'react';
import { ServiceLogo } from '@web/components/icon-components/service-logo.tsx';

const LOOK =
  'grid h-full w-full justify-items-center gap-1.75 rounded-2xl bg-surface px-1 pt-3.5 pb-2.75 text-[13.5px] font-medium shadow-soft';

const PRESSABLE = `${LOOK} cursor-pointer transition hover:bg-surface-2`;

export function LinkTile({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={PRESSABLE}>
      {children}
    </a>
  );
}

export function ButtonTile(props: ComponentProps<'button'>) {
  return <button className={PRESSABLE} {...props} />;
}

/** Already theirs: Eara has said hi there. */
export function ConnectedTile({ children }: { children: ReactNode }) {
  return (
    <div className={`${LOOK} relative`}>
      <span className="absolute top-2.5 right-2.5 size-1.75 rounded-full bg-mint-ink" />
      {children}
      <span className="sr-only">Connected</span>
    </div>
  );
}

/** What a tile shows: the app's logo over its name. */
export function AppName({ logo, children }: { logo: string; children: string }) {
  return (
    <>
      <ServiceLogo name={logo} size={22} />
      {children}
    </>
  );
}
