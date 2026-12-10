import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { cn, cva } from '@ultra-craft/ui';
import localFont from 'next/font/local';
import { QueryProvider } from '@/providers/query-provider';
import { AccessGate } from '@/providers/access-gate';
import { ApplicationShell } from '@/components/templates/application-shell';
import '@/themes/theme.css';

const sans = localFont({ src: '../../node_modules/geist/dist/fonts/geist-sans/Geist-Regular.woff2', variable: '--font-geist', display: 'swap' });
const mono = localFont({ src: '../../node_modules/geist/dist/fonts/geist-mono/GeistMono-Regular.woff2', variable: '--font-geist-mono', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Ultra Craft', template: '%s · Ultra Craft' },
  description: 'Configure CoreBAR profiles, modules and widgets.',
  robots: { index: false, follow: false },
};

const styles = { body: cva('min-h-screen font-sans') };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body className={cn(styles.body(), sans.variable, mono.variable)}>
    <QueryProvider><Suspense><AccessGate><ApplicationShell>{children}</ApplicationShell></AccessGate></Suspense></QueryProvider>
  </body></html>;
}
