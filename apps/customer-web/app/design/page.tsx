import { Badge, DesignSystemGallery } from '@restaurant-os/ui';
import Link from 'next/link';

export const metadata = { title: 'Design system — ServeMind' };

export default function DesignPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-12">
      <nav className="flex items-center justify-between text-body-sm">
        <Link href="/" className="font-medium text-content-secondary hover:text-content-primary">
          ← Back
        </Link>
        <Badge tone="neutral">/design</Badge>
      </nav>
      <DesignSystemGallery />
    </main>
  );
}
