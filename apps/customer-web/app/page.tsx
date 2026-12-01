import {
  Badge,
  buttonStyles,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@restaurant-os/ui';
import Link from 'next/link';

const foundation = [
  {
    title: 'Product documentation',
    body: 'The PRD and engineering specifications live in docs/ and are reviewed like code.',
  },
  {
    title: 'Database foundation',
    body: 'PostgreSQL with versioned migrations, applied identically locally, in CI and in production.',
  },
  {
    title: 'API service',
    body: 'Typed HTTP contract, generated OpenAPI reference and health probes, running as a modular monolith.',
  },
];

const queued = [
  'M1 — accounts, organizations, branches and permissions',
  'M2 — table QR codes, digital menu, cart and kitchen display',
  'M3 — payments, POS and table management',
];

export default function GuestHomePage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-12 px-6 py-16">
      <header className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-body-lg font-semibold tracking-tight">
          <span className="size-2.5 rounded-full bg-ember-500" aria-hidden="true" />
          ServeMind
        </span>
        <Badge tone="neutral">Guest surface · foundation</Badge>
      </header>

      <section className="flex flex-col gap-5">
        <Badge tone="brand">Repository foundation ready</Badge>
        <h1 className="max-w-3xl text-balance text-display font-semibold tracking-tight">
          The guest experience, built on a foundation that can carry the whole restaurant.
        </h1>
        <p className="max-w-2xl text-body-lg text-content-secondary">
          This build contains no product features yet, by design. It proves the environment: design
          tokens, a shared component library, a versioned database, a typed API and automated checks
          — so the first screens and modules land on solid ground.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/design" className={buttonStyles({ size: 'lg' })}>
            Design system
          </Link>
          <Link href="/docs" className={buttonStyles({ size: 'lg', variant: 'secondary' })}>
            API reference
          </Link>
          <Link href="/health" className={buttonStyles({ size: 'lg', variant: 'ghost' })}>
            Health probe
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {foundation.map((item) => (
          <Card key={item.title}>
            <CardHeader>
              <CardTitle>{item.title}</CardTitle>
              <CardDescription>{item.body}</CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <Badge tone="success">In place</Badge>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="rounded-lg border border-border-subtle bg-surface-sunken p-6">
        <h2 className="text-heading-sm font-semibold">Queued next</h2>
        <ul className="mt-3 flex flex-col gap-2 text-body-sm text-content-secondary">
          {queued.map((item) => (
            <li key={item} className="flex gap-2">
              <span
                aria-hidden="true"
                className="mt-2 size-1.5 shrink-0 rounded-full bg-ember-400"
              />
              {item}
            </li>
          ))}
        </ul>
      </section>

      <footer className="mt-auto flex flex-col gap-1 border-t border-border-subtle pt-6 text-caption text-content-muted">
        <span>ServeMind guest app · Next.js, Tailwind v4, shared design tokens.</span>
        <span>
          Menus and ordering arrive in milestone M2. Nothing on this page calls a business API.
        </span>
      </footer>
    </main>
  );
}
