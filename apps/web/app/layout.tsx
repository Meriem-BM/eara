import { ClerkProvider } from '@clerk/nextjs';
import type { Metadata } from 'next';
import { Funnel_Display, Geist } from 'next/font/google';
import type { ReactNode } from 'react';
import { clerkAppearance } from './clerk-appearance.ts';
import '@web/styles/index.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-geist', display: 'swap' });
/** Headlines only. Everything else is Geist, as on the landing page. */
const funnel = Funnel_Display({
  subsets: ['latin'],
  weight: '500',
  variable: '--font-funnel',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Eara', template: '%s · Eara' },
  description: 'The AI teammate that remembers what your team decides.',
  robots: { index: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider appearance={clerkAppearance} signInUrl="/sign-in" signUpUrl="/sign-up">
      <html lang="en" className={`${geist.variable} ${funnel.variable}`}>
        <body className="min-h-dvh font-sans text-[16px] leading-relaxed">{children}</body>
      </html>
    </ClerkProvider>
  );
}
