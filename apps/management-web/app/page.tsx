'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { useAuth } from '@/lib/auth-provider';

/** Entry point: routes by session state instead of rendering a marketing page in the app shell. */
export default function RootPage() {
  const { status, activeOrganizationId } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'loading') return;
    if (status === 'anonymous') router.replace('/sign-in');
    else if (!activeOrganizationId) router.replace('/onboarding');
    else router.replace('/app');
  }, [status, activeOrganizationId, router]);

  return (
    <main className="grid min-h-dvh place-items-center">
      <p className="text-body-sm text-content-muted" role="status">
        Loading ServeMind…
      </p>
    </main>
  );
}
