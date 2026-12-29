import type { Metadata, Viewport } from 'next';

import { AuthProvider } from '@/lib/auth-provider';
import './globals.css';

export const metadata: Metadata = {
  title: 'ServeMind — Management',
  description:
    'ServeMind management: organizations, branches, team access, inventory, finances and AI insights.',
};

export const viewport: Viewport = {
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
