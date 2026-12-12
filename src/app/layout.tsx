import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { BottomNav } from '@/components/layout/BottomNav';
import { Sidebar } from '@/components/layout/sidebar';
import { StoreHydration } from '@/components/providers/store-hydration';
import { SyncProvider } from '@/components/providers/sync-provider';
import { Toaster } from '@/components/ui/toast';
import { THEME_SCRIPT } from '@/lib/theme';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pok\'Hair Tracker',
  description: 'Tracker de poker desktop — Winamax Cash Game',
  applicationName: 'PokerTracker',
  appleWebApp: {
    capable: true,
    title: 'PokerTracker',
    // Content goes under the status bar: offset with env(safe-area-inset-top).
    statusBarStyle: 'black-translucent',
  },
  icons: { apple: '/icons/apple-touch-icon.png' },
  formatDetection: { telephone: false },
  // Next only emits `mobile-web-app-capable`: older iOS versions still need the Apple-prefixed tag.
  other: { 'apple-mobile-web-app-capable': 'yes' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f2f7' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <SyncProvider>
          <StoreHydration />
          {/* Phones scroll the document (native iOS feel); desktop keeps the fixed sidebar layout. */}
          <div className="flex md:h-dvh md:overflow-hidden">
            <Sidebar />
            <main className="relative min-w-0 flex-1 md:overflow-y-auto">
              {/* macOS window without title bar: its top edge stays draggable. */}
              <div aria-hidden className="drag absolute inset-x-0 top-0 hidden h-6 mac:block" />
              <div className="mx-auto w-full max-w-none px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-[calc(0.25rem+env(safe-area-inset-top))] md:px-6 md:pb-12 md:pt-7 xl:px-8">
                {children}
              </div>
            </main>
          </div>
          {/* Blurred strip behind the translucent iOS status bar. */}
          <div className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-background/75 backdrop-blur-xl md:hidden" />
          <BottomNav />
          <Toaster />
        </SyncProvider>
      </body>
    </html>
  );
}
