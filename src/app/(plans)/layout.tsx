import type { Metadata } from 'next';

import '@fontsource-variable/archivo/wdth';
import '@/app/globals.css';

/**
 * A root layout for the floor plan workspace, separate from both the site's and
 * the editing area's.
 *
 * Separate from the editing area because the people here are not Ahmad: a
 * school committee measuring rooms. They sign in through their own Cloudflare
 * Access application (CF_ACCESS_PLANS_AUD), and nothing under /plans links to
 * or renders any part of the portfolio editor. The styling is the same Tailwind
 * setup, so the forms look and behave like the rest of the tools.
 */

export const metadata: Metadata = {
  title: { default: 'Floor plans', template: '%s, floor plans' },
  robots: { index: false, follow: false },
};

export default function PlansRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA">
      <body>{children}</body>
    </html>
  );
}
