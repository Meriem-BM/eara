import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Logo } from '@web/components/icon-components/logo.tsx';
import { LinkButton } from '@web/components/ui/button.tsx';
import { Card } from '@web/components/ui/card.tsx';
import { requireMembership } from '@web/data/membership.ts';
import { apiNoContent } from '@web/lib/api.ts';
import { refusalOf } from '@web/lib/errors.ts';

export interface ReturnPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

interface SignInReturnProps extends ReturnPageProps {
  /** The service's own name. */
  service: string;
  /** The heading when it didn't work. */
  title: string;
  /** Where the API finishes the sign-in. */
  connectPath: string;
  /** Where to go once it's connected. */
  next: '/home/integrations' | '/slack/added';
  /** What to say when the API refuses. */
  refused: string;
  /** What to say when another company has this account already. */
  taken?: string;
}

const TOO_LATE = 'This took too long or was started by someone else. Connect it again.';

/** Where another service sends the browser back after its sign-in. */
export async function SignInReturn(props: SignInReturnProps) {
  const { searchParams, service, title, connectPath, next, refused, taken = refused } = props;
  const { code, state } = await searchParams;
  const { workspaceId } = await requireMembership();
  if (typeof code !== 'string' || typeof state !== 'string') {
    const why = `${service} did not give access, so nothing was connected.`;
    return <NotConnected title={title} why={why} />;
  }

  const refusal = await refusalOf(
    apiNoContent(connectPath, { method: 'POST', workspaceId, body: { code, state } }),
  );
  if (refusal === null) redirect(next);
  switch (refusal.code) {
    case 'forbidden':
      return <NotConnected title={title} why={TOO_LATE} />;
    case 'conflict':
      return <NotConnected title={title} why={taken} />;
    default:
      return <NotConnected title={title} why={refused} />;
  }
}

/** A sign-in to another service came back without access. */
function NotConnected({ title, why }: { title: string; why: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 py-7">
      <header className="mb-14">
        <Link href="/" aria-label="Eara" className="inline-flex rounded-lg">
          <Logo />
        </Link>
      </header>
      <div className="animate-rise">
        <h1 className="text-[34px] leading-[1.08] font-semibold text-ink">{title}</h1>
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
