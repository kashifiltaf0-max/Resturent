import type { Metadata } from 'next';

import { GuestShell } from '@/components/guest-shell';

export const metadata: Metadata = {
  title: 'Order at your table',
};

/**
 * Every guest screen lives under the table token, so one layout can resolve the table once and give
 * the pages a shared basket, header and session.
 */
export default async function TableLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <GuestShell token={token}>{children}</GuestShell>;
}
