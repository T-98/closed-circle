import type { Metadata, Viewport } from 'next';
import { Toaster } from 'sonner';
import { TooltipProvider } from '@/components/primitives';
import './globals.css';

export const metadata: Metadata = {
  title: 'Closed Circle — the founders’ table',
  description:
    'The invite-only accountability network for founders of every kind. Pledge in public, deliver proof, earn realness. 500 seats. No clout, no highlight reels — the real truths of being a founder.',
  icons: [{ rel: 'icon', url: '/assets/favicon.svg', type: 'image/svg+xml' }],
  openGraph: {
    title: 'Closed Circle — the founders’ table',
    description: 'Say what you’ll do. Show that you did. We’ll know which. The invite-only accountability network for founders — 500 seats, no clout, no highlight reels.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: '#000000',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',   // draw under the notch; safe-area insets handle the rest
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster position="bottom-center" theme="dark" toastOptions={{ className: 'cc-toast' }} />
      </body>
    </html>
  );
}
