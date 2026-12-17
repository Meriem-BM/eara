import { ClerkProvider } from '@clerk/nextjs';
import type { Metadata } from 'next';
import { Figtree } from 'next/font/google';
import type { ReactNode } from 'react';
import { clerkAppearance } from '../lib/clerk-appearance.ts';
import './globals.css';
import './clerk.css';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', display: 'swap' });

export const metadata: Metadata = {
  title: 'Eara',
  description: 'Hire your company’s first AI employee.',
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
