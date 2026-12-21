import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isInaccessible, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Faceplate, Lcd, Led, MonoLabel } from './index';

describe('hardware primitives', () => {
  it('renders a MonoLabel with the .mono-label discipline class', () => {
    render(<MonoLabel>steps</MonoLabel>);
    const el = screen.getByText('steps');
    expect(el).toHaveClass('mono-label');
  });

  it('renders an LCD readout with its text content', () => {
    render(<Lcd color="play">FLUX.1-DEV</Lcd>);
    expect(screen.getByText('FLUX.1-DEV')).toBeInTheDocument();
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

  it('renders a Faceplate with its kicker and children', () => {
    render(
      <Faceplate kicker="GENERATE" stateLed="play" stateLabel="READY">
        <div>panel body</div>
      </Faceplate>
    );
    expect(screen.getByText('GENERATE')).toBeInTheDocument();
    expect(screen.getByText('READY')).toBeInTheDocument();
    expect(screen.getByText('panel body')).toBeInTheDocument();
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
