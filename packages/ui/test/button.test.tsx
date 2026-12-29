import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Badge, Button } from '../src/index';

describe('Button', () => {
  it('renders a submit-safe button by default', () => {
    const html = renderToStaticMarkup(createElement(Button, null, 'Save'));
    expect(html).toContain('type="button"');
    expect(html).toContain('Save');
  });

  it('applies the requested variant and size', () => {
    const html = renderToStaticMarkup(
      createElement(Button, { variant: 'danger', size: 'lg' }, 'Delete'),
    );
    expect(html).toContain('bg-danger-600');
    expect(html).toContain('h-12');
  });

  it('blocks interaction and announces the pending state while loading', () => {
    const html = renderToStaticMarkup(createElement(Button, { loading: true }, 'Placing order'));
    expect(html).toContain('disabled');
    expect(html).toContain('aria-busy="true"');
    // The accessible label must survive the loading state.
    expect(html).toContain('Placing order');
  });
});

describe('Badge', () => {
  it('maps tones onto intent tokens rather than raw palette values', () => {
    const html = renderToStaticMarkup(createElement(Badge, { tone: 'success' }, 'Ready'));
    expect(html).toContain('bg-intent-success-bg');
  });
});
