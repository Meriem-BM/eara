import { ClerkProvider } from '@clerk/nextjs';
import type { Metadata } from 'next';
import { Figtree } from 'next/font/google';
import type { ReactNode } from 'react';
import { clerkAppearance } from './clerk-appearance.ts';
import '@web/styles/index.css';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', display: 'swap' });

export const metadata: Metadata = {
  title: 'Eara',
  description: 'The AI teammate that remembers what your team decides.',
  robots: { index: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider appearance={clerkAppearance} signInUrl="/sign-in" signUpUrl="/sign-up">
      <html lang="en" className={figtree.variable}>
        <body className="min-h-dvh font-sans text-[16px] leading-relaxed">{children}</body>
      </html>
    </ClerkProvider>
  );
}
