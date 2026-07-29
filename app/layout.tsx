import type { Metadata, Viewport } from 'next';
import { Toaster } from 'sonner';
import { TooltipProvider } from '@/components/primitives';
import Pwa from '@/components/Pwa';
import './globals.css';

export const metadata: Metadata = {
  title: 'Closed Circle — the founders’ table',
  description:
    'The invite-only accountability network for founders of every kind. Pledge in public, deliver proof, earn realness. 500 seats. No clout, no highlight reels — the real truths of being a founder.',
  manifest: '/manifest.webmanifest',
  applicationName: 'Closed Circle',
  icons: {
    icon: [
      { url: '/assets/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  /* iOS only grants web push to a web app that was added to the home screen,
     and only when it declares itself capable. black-translucent lets the room
     run under the status bar, which the safe-area insets already account for. */
  appleWebApp: {
    capable: true,
    title: 'Circle',
    statusBarStyle: 'black-translucent',
  },
  /* Next emits the standardised `mobile-web-app-capable`. Safari still reads
     the vendor-prefixed one, and without it the status-bar style is ignored
     on older iOS, so both ship. */
  other: { 'apple-mobile-web-app-capable': 'yes' },
  formatDetection: { telephone: false, date: false, address: false, email: false },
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
        <Pwa />
        <Toaster position="bottom-center" theme="dark" toastOptions={{ className: 'cc-toast' }} />
      </body>
    </html>
  );
}
