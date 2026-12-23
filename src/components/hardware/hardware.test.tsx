import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isInaccessible, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Led, MonoLabel } from './index';

describe('hardware primitives', () => {
  it('renders a MonoLabel with the .mono-label discipline class', () => {
    render(<MonoLabel>steps</MonoLabel>);
    const el = screen.getByText('steps');
    expect(el).toHaveClass('mono-label');
  });

  it('renders a decorative LED as aria-hidden (not announced)', () => {
    const { container } = render(<Led color="rec" pulse />);

    // The dot is the whole of what Led renders, so hiding it hides everything:
    // no wrapper around it and no text inside it is left to be announced.
    expect(container.children).toHaveLength(1);
    const dot = container.firstElementChild as HTMLElement;
    expect(dot).toHaveAttribute('aria-hidden', 'true');
    expect(isInaccessible(dot)).toBe(true);
    expect(dot).toBeEmptyDOMElement();
  });

  // Button's primary and cinema caps carry .vx-btn-chrome for their hover
  // lift and press detent; without these rules the chrome cap never moves.
  it('defines the chrome cap hover and pressed states Button relies on', () => {
    const css = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8');
    for (const selector of [
      '.vx-btn-chrome:not(:disabled):hover',
      '.vx-btn-chrome:not(:disabled):active',
    ]) {
      expect(css).toContain(`${selector} {`);
    }
  });
});

describe('MonoLabel: labelling a region', () => {
  it('forwards an id so a section can be aria-labelledby it', () => {
    render(
      <section aria-labelledby="section-heading">
        <MonoLabel as="h2" id="section-heading">Recent renders</MonoLabel>
      </section>,
    );

    expect(screen.getByRole('region', { name: 'Recent renders' })).toBeInTheDocument();
  });
});
