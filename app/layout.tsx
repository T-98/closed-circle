import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Closed Circle — the founders’ table',
  description:
    'An invite-only circle of 500 founders. No clout, no pitch decks, no highlight reels. The end-of-day table where you say how it actually went.',
  icons: [{ rel: 'icon', url: '/assets/favicon.svg', type: 'image/svg+xml' }],
  openGraph: {
    title: 'Closed Circle — the founders’ table',
    description: 'Invite-only. 500 seats. The under-the-sheets of being a founder, with people who get it.',
    type: 'website',
  },
};

export const viewport: Viewport = { themeColor: '#000000' };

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
      <body>{children}</body>
    </html>
  );
}
