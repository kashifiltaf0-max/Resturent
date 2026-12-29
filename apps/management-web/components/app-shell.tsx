'use client';

import { Badge, buttonStyles, cn } from '@restaurant-os/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

import { useAuth } from '@/lib/auth-provider';
import { BranchSelector } from './branch-selector';

const navigation = [
  { href: '/app', label: 'Overview', permission: 'organization.read' },
  { href: '/app/restaurant', label: 'Restaurant', permission: 'restaurant.read' },
  { href: '/app/operations', label: 'Operations', permission: 'order.read' },
  { href: '/app/orders', label: 'Orders', permission: 'order.read' },
  { href: '/app/orders/incoming', label: 'Incoming', permission: 'order.read' },
  { href: '/app/kitchen', label: 'Kitchen', permission: 'kitchen.read' },
  { href: '/app/preparation', label: 'Prep times', permission: 'kitchen.read' },
  { href: '/app/tables', label: 'Tables', permission: 'order.read' },
  { href: '/app/pos', label: 'Till', permission: 'payment.read' },
  { href: '/app/pos/transactions', label: 'Sales ledger', permission: 'report.read' },
  { href: '/app/pos/closing', label: 'Closing', permission: 'report.read' },
  { href: '/app/exceptions', label: 'Refunds', permission: 'order.read' },
  { href: '/app/orders/history', label: 'History', permission: 'order.read' },
  { href: '/app/reviews', label: 'Reviews', permission: 'review.read' },
  { href: '/app/restaurant/menus', label: 'Menus', permission: 'menu.read' },
  { href: '/app/restaurant/categories', label: 'Categories', permission: 'product.read' },
  { href: '/app/restaurant/products', label: 'Products', permission: 'product.read' },
  { href: '/app/restaurant/modifiers', label: 'Modifiers', permission: 'product.read' },
  { href: '/app/restaurant/pricing', label: 'Pricing & tax', permission: 'product.read' },
  { href: '/app/team', label: 'Team', permission: 'member.read' },
  { href: '/app/roles', label: 'Roles & permissions', permission: 'role.read' },
  { href: '/app/settings/organization', label: 'Organization', permission: 'organization.read' },
  { href: '/app/account', label: 'My account', permission: 'profile.read' },
] as const;

/** Frame for every authenticated screen: tenant switcher, navigation, branch context, sign-out. */
export function AppShell({ children }: { children: ReactNode }) {
  const { user, organizations, activeOrganizationId, can, switchOrganization, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  // Longest matching prefix wins, so /app/restaurant/products highlights Products and not Restaurant.
  const activeHref = navigation
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const activeOrganization = organizations.find(
    (organization) => organization.organizationId === activeOrganizationId,
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-border-subtle bg-surface-base/95 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link href="/app" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-md bg-ember-600 text-body-sm font-semibold text-content-on-brand">
              S
            </span>
            <span className="hidden text-body font-semibold sm:inline">ServeMind</span>
          </Link>

          <div className="ml-2 hidden items-center gap-2 lg:flex">
            <span className="text-caption text-content-muted">Organization</span>
            <select
              aria-label="Active organization"
              className="h-9 rounded-md border border-border-default bg-surface-raised px-2 text-body-sm"
              value={activeOrganizationId ?? ''}
              onChange={(event) => {
                void switchOrganization(event.target.value).then(() => router.refresh());
              }}
            >
              {organizations.map((organization) => (
                <option key={organization.organizationId} value={organization.organizationId}>
                  {organization.organizationName}
                </option>
              ))}
            </select>
          </div>

          <div className="ml-auto flex items-center gap-3">
            <BranchSelector />
            <div className="hidden flex-col items-end sm:flex">
              <span className="text-body-sm font-medium">{user?.fullName ?? user?.email}</span>
              <span className="text-caption text-content-muted">
                {activeOrganization?.roles.join(', ') ?? 'No role'}
              </span>
            </div>
            <button
              type="button"
              className={buttonStyles({ variant: 'secondary', size: 'sm' })}
              onClick={() => {
                void signOut().then(() => router.push('/sign-in'));
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-8 px-4 py-8 sm:px-6">
        <nav aria-label="Main" className="hidden w-56 shrink-0 flex-col gap-1 md:flex">
          {navigation
            .filter((item) => can(item.permission))
            .map((item) => {
              const active = item.href === activeHref;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'rounded-md px-3 py-2 text-body-sm',
                    active
                      ? 'bg-surface-sunken font-medium text-content-primary'
                      : 'text-content-secondary hover:bg-surface-sunken hover:text-content-primary',
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          <div className="mt-4 rounded-md border border-dashed border-border-subtle p-3">
            <p className="text-caption text-content-muted">
              M2 · restaurant setup, catalogue and menus. Ordering, kitchen and stock come next.
            </p>
          </div>
        </nav>

        <main className="min-w-0 flex-1">{children}</main>
      </div>

      <footer className="border-t border-border-subtle px-4 py-4 text-caption text-content-muted sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2">
          <Badge tone="neutral">M2</Badge>
          <span>{activeOrganization?.organizationSlug ?? 'no organization'}</span>
        </div>
      </footer>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-heading-md font-semibold tracking-tight">{title}</h1>
        {description ? <p className="text-body-sm text-content-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}
