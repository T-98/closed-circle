import type { MetadataRoute } from 'next';

/* The installed room.
   start_url is /feed, not /: an installed icon should open the table, and
   /feed already bounces you to / or /onboarding if you have no seat, so the
   guard costs nothing. display:standalone is what makes iOS grant web push
   once the app is on the home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Closed Circle',
    short_name: 'Circle',
    description:
      'Say what you’ll do. Show that you did. We’ll know which. The invite-only accountability network for founders. 500 seats.',
    id: '/',
    start_url: '/feed',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#000000',
    theme_color: '#000000',
    categories: ['productivity', 'social'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'New pledge', short_name: 'Pledge', url: '/feed?compose=pledge' },
      { name: 'Invite someone', short_name: 'Invite', url: '/circle' },
      { name: 'Checks', short_name: 'Checks', url: '/checks' },
      { name: 'Notifications', short_name: 'Notifs', url: '/notifications' },
    ],
  };
}
