import Link from 'next/link';
import { Logo } from '@web/components/icon-components/logo.tsx';
import { LinkButton } from '@web/components/ui/button.tsx';
import { Card } from '@web/components/ui/card.tsx';

export function NotConnected({ why }: { why: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 py-7">
      <header className="mb-14">
        <Link href="/" aria-label="Eara" className="inline-flex rounded-lg">
          <Logo />
        </Link>
      </header>
      <div className="animate-rise">
        <h1 className="text-[34px] leading-[1.08] font-semibold text-ink">
          Calendar not connected
        </h1>
        <p className="mt-3 text-[17px] text-muted">{why}</p>
        <div className="mt-8">
          <Card>
            <LinkButton href="/home">Back home</LinkButton>
          </Card>
        </div>
      </div>
    </main>
  );
}
