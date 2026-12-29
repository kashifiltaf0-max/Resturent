import type { ReactNode } from 'react';

import { Badge } from './badge';
import { Button } from './button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './card';
import { Field, Input } from './field';
import { SurfaceNotice } from './surface-notice';

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-heading font-semibold text-content-primary">{title}</h2>
        <p className="text-body-sm text-content-muted">{description}</p>
      </div>
      <Card>
        <CardContent className="flex flex-wrap items-start gap-4">{children}</CardContent>
      </Card>
    </section>
  );
}

const swatches = [
  ['surface-base', 'bg-surface-base border border-border-default'],
  ['surface-raised', 'bg-surface-raised border border-border-default'],
  ['surface-sunken', 'bg-surface-sunken'],
  ['surface-inverse', 'bg-surface-inverse'],
  ['brand (ember-600)', 'bg-ember-600'],
  ['content-brand', 'bg-content-brand'],
  ['success', 'bg-intent-success-bg'],
  ['warning', 'bg-intent-warning-bg'],
  ['danger', 'bg-intent-danger-bg'],
  ['info', 'bg-intent-info-bg'],
] as const;

/**
 * Living reference for the design system, rendered at `/design` in every web app.
 *
 * It is a development aid, not a product screen: if a component or token is missing here, it is
 * missing from the system. Screens are designed in Stitch against these tokens and then rebuilt
 * with these primitives.
 */
export function DesignSystemGallery() {
  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-2">
        <Badge tone="brand">Design system · foundation</Badge>
        <h1 className="text-heading-lg font-semibold tracking-tight text-content-primary">
          ServeMind design tokens and primitives
        </h1>
        <p className="max-w-2xl text-body text-content-secondary">
          Layer 1 tokens are fixed palette values. Layer 2 tokens are semantic and themeable: use
          them in product code so light mode, dark mode and future per-branch branding work without
          touching components.
        </p>
      </header>

      <Section
        title="Surfaces and intent"
        description="Semantic tokens. Components reference these names, never the raw palette."
      >
        <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {swatches.map(([label, className]) => (
            <div key={label} className="flex flex-col gap-2">
              <div className={`h-16 rounded-md ${className}`} aria-hidden="true" />
              <span className="font-mono text-caption text-content-muted">{label}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Typography" description="Six sizes cover product surfaces; no ad-hoc sizes.">
        <div className="flex w-full flex-col gap-2">
          <p className="text-display font-semibold tracking-tight">Display · 40px</p>
          <p className="text-heading-lg font-semibold">Heading large · 30px</p>
          <p className="text-heading font-semibold">Heading · 24px</p>
          <p className="text-body-lg">Body large · 18px — used for menu item descriptions.</p>
          <p className="text-body">Body · 16px — the default reading size.</p>
          <p className="text-body-sm text-content-secondary">
            Body small · 14px — tables and controls.
          </p>
          <p className="text-caption text-content-muted">
            Caption · 12px — timestamps and metadata.
          </p>
        </div>
      </Section>

      <Section
        title="Buttons"
        description="One primary action per view. Destructive actions are never primary."
      >
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Destructive</Button>
        <Button loading>Placing order</Button>
        <Button size="sm" variant="secondary">
          Small
        </Button>
        <Button size="lg">Large</Button>
        <Button disabled>Disabled</Button>
      </Section>

      <Section
        title="Badges"
        description="Status vocabulary shared across guest, kitchen and management surfaces."
      >
        <Badge>Neutral</Badge>
        <Badge tone="brand">New</Badge>
        <Badge tone="info">Preparing</Badge>
        <Badge tone="success">Ready</Badge>
        <Badge tone="warning">Delayed</Badge>
        <Badge tone="danger">Cancelled</Badge>
      </Section>

      <Section
        title="Form controls"
        description="Always wrap inputs in Field so labels and errors are wired."
      >
        <div className="grid w-full gap-4 sm:grid-cols-2">
          <Field label="Restaurant name" hint="Shown to guests on the digital menu." required>
            {(props) => <Input {...props} placeholder="Ember & Oak" />}
          </Field>
          <Field label="Contact email" error="This email is already in use." required>
            {(props) => <Input {...props} type="email" defaultValue="owner@example.com" />}
          </Field>
        </div>
      </Section>

      <Section
        title="Notices"
        description="Inline feedback for degraded dependencies, empty states and blocking errors."
      >
        <div className="grid w-full gap-3">
          <SurfaceNotice tone="info" title="Foundation build">
            Product modules arrive with milestone M1. Nothing here calls a business API yet.
          </SurfaceNotice>
          <SurfaceNotice tone="success" title="Migrations applied">
            The database schema is current.
          </SurfaceNotice>
          <SurfaceNotice tone="warning" title="Kitchen display offline">
            Last known state is shown; updates resume automatically.
          </SurfaceNotice>
          <SurfaceNotice tone="danger" title="Payment provider unavailable">
            Card payments are paused. Cash orders are unaffected.
          </SurfaceNotice>
        </div>
      </Section>

      <Section
        title="Cards"
        description="The default container for grouped content on management surfaces."
      >
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle>Today&apos;s service</CardTitle>
            <CardDescription>Sample layout only — no data is fetched.</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between pt-4">
            <span className="font-mono text-heading">—</span>
            <Badge tone="neutral">Awaiting modules</Badge>
          </CardContent>
        </Card>
      </Section>
    </div>
  );
}
