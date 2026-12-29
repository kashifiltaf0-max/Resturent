'use client';

import { SurfaceNotice } from '@restaurant-os/ui';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { AppShell } from '@/components/app-shell';
import { RestaurantProvider } from '@/components/restaurant-context';
import { useAuth } from '@/lib/auth-provider';

/**
 * Guard for every authenticated screen.
 *
 * The redirect is a convenience for humans; it is not the security boundary. Each API call is
 * authorized server-side, so a client that skips this layout still gets 401/403.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { status, activeOrganizationId } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'anonymous') router.replace('/sign-in');
    else if (status === 'authenticated' && !activeOrganizationId) router.replace('/onboarding');
  }, [status, activeOrganizationId, router]);

  if (status === 'loading') {
    return (
      <main className="grid min-h-dvh place-items-center">
        <p role="status" className="text-body-sm text-content-muted">
          Restoring your session…
        </p>
      </main>
    );
  }

  if (status === 'anonymous') {
    return (
      <main className="mx-auto max-w-md px-6 py-16">
        <SurfaceNotice tone="warning" title="You are signed out">
          Redirecting to the sign-in screen…
        </SurfaceNotice>
      </main>
    );
  }

  // Every M2 screen needs "which restaurant am I working on"; loading it once here keeps the
  // catalogue, menu and floor screens from each fetching the same list.
  return (
    <RestaurantProvider>
      <AppShell>{children}</AppShell>
    </RestaurantProvider>
  );
}
