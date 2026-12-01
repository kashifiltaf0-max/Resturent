import {
  Badge,
  buttonStyles,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  SurfaceNotice,
} from '@restaurant-os/ui';
import Link from 'next/link';

const workstreams = [
  {
    name: 'Platform & access',
    detail: 'Organizations, branches, memberships and RBAC — milestone M1.',
    status: 'Next',
    tone: 'info' as const,
  },
  {
    name: 'Menus & products',
    detail: 'Catalogue, pricing, modifiers and availability — milestone M2.',
    status: 'Queued',
    tone: 'neutral' as const,
  },
  {
    name: 'Orders & kitchen',
    detail: 'Order lifecycle, kitchen display and preparation times — milestone M2.',
    status: 'Queued',
    tone: 'neutral' as const,
  },
  {
    name: 'Inventory & purchasing',
    detail: 'Recipes, stock movements, suppliers and wastage — milestone M4.',
    status: 'Queued',
    tone: 'neutral' as const,
  },
  {
    name: 'Finance & intelligence',
    detail: 'Profitability, branch comparison and the AI assistant — milestones M5–M6.',
    status: 'Queued',
    tone: 'neutral' as const,
  },
];

export default function ManagementHomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-10 px-6 py-14">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-md bg-ember-600 text-body-lg font-semibold text-content-on-brand">
            S
          </span>
          <div>
            <p className="text-body-lg font-semibold leading-tight">ServeMind Management</p>
            <p className="text-caption text-content-muted">Restaurant OS · control plane</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Badge tone="neutral">Foundation build</Badge>
          <Link href="/design" className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
            Design system
          </Link>
        </div>
      </header>

      <section className="flex flex-col gap-4">
        <h1 className="max-w-3xl text-heading-lg font-semibold tracking-tight">
          One system for orders, kitchens, stock, finances and every branch.
        </h1>
        <p className="max-w-2xl text-body text-content-secondary">
          The management surface starts at milestone M1. This page exists to prove the shared
          foundation — tokens, components, routing, environment and API wiring — without pretending
          to show real restaurant data.
        </p>
      </section>

      <SurfaceNotice tone="info" title="No business data is displayed here">
        Every module listed below is delivered through the implementation tracker
        (docs/planning/IMPLEMENTATION_TRACKER.md). Nothing on this page is a mock of a finished
        feature.
      </SurfaceNotice>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {workstreams.map((item) => (
          <Card key={item.name} className="flex flex-col">
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <CardTitle>{item.name}</CardTitle>
                <Badge tone={item.tone}>{item.status}</Badge>
              </div>
              <CardDescription>{item.detail}</CardDescription>
            </CardHeader>
            <CardFooter className="mt-auto">
              <span className="text-caption text-content-muted">Not started</span>
            </CardFooter>
          </Card>
        ))}

        <Card className="border-dashed bg-surface-sunken shadow-none">
          <CardHeader>
            <CardTitle>Environment</CardTitle>
            <CardDescription>
              API proxied at <span className="font-mono">/api</span>, readiness at{' '}
              <span className="font-mono">/health/ready</span>.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <Link href="/health/ready" className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
              Check API readiness
            </Link>
          </CardContent>
        </Card>
      </section>

      <footer className="mt-auto flex flex-col gap-1 border-t border-border-subtle pt-6 text-caption text-content-muted">
        <span>ServeMind management app · Next.js, Tailwind v4, shared design tokens.</span>
        <span>Branch and role context arrives with M1; the shell is intentionally neutral.</span>
      </footer>
    </main>
  );
}
