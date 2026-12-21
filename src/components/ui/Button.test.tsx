import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button } from './Button';

describe('Button', () => {
  afterEach(cleanup);
  it('renders children text', () => {
    render(<Button>Generate</Button>);
    expect(screen.getByRole('button', { name: 'Generate' })).toBeInTheDocument();
  });

  it('fires onClick when clicked', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Click me</Button>);

    await user.click(screen.getByRole('button', { name: 'Click me' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('does not fire onClick when disabled', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button disabled onClick={onClick}>Disabled</Button>);

    await user.click(screen.getByRole('button', { name: 'Disabled' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('shows loading state and disables interaction', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button isLoading onClick={onClick}>Submit</Button>);

    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Working');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button.querySelector('svg')).toBeNull();

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  // The app ships no icons: a button is its words. A caller still passing the
  // deprecated icon prop gets the label alone, never an SVG.
  it('renders words only, never an icon', () => {
    const TestIcon = ({ className }: { className?: string }) => (
      <svg data-testid="test-icon" className={className} />
    );
    render(<Button icon={TestIcon}>Save</Button>);

    const button = screen.getByRole('button', { name: 'Save' });
    expect(screen.queryByTestId('test-icon')).toBeNull();
    expect(button.querySelector('svg')).toBeNull();
  });

  it('sets every label in the mono instrument label at every size', () => {
    render(
      <>
        <Button size="xs">Xs</Button>
        <Button size="sm">Sm</Button>
        <Button size="md">Md</Button>
        <Button size="lg">Lg</Button>
      </>,
    );
    for (const name of ['Xs', 'Sm', 'Md', 'Lg']) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveClass('mono-label');
      expect(button.className).not.toMatch(/\btext-(xs|sm|base|lg)\b/);
    }
  });

  it('applies fullWidth class when prop is set', () => {
    render(<Button fullWidth>Full Width</Button>);
    expect(screen.getByRole('button')).toHaveClass('w-full');
  });

  it('uses Carbon Pro accent styling for primary actions', () => {
    render(<Button>Generate</Button>);
    expect(screen.getByRole('button', { name: 'Generate' })).toHaveClass('bg-accent-primary');
    expect(screen.getByRole('button', { name: 'Generate' })).toHaveClass('text-void');
  });

  // A button label is one phrase. Squeezed in a dock it used to break into
  // "OPEN / STORYBOARD"; it should hold its line and let the row wrap instead.
  it('never wraps its label', () => {
    render(<Button>Open Storyboard</Button>);
    expect(screen.getByRole('button', { name: 'Open Storyboard' })).toHaveClass('whitespace-nowrap');
  });

  it('offers a compact size for dock toolbars', () => {
    render(<Button size="xs">Add Scene</Button>);
    const button = screen.getByRole('button', { name: 'Add Scene' });
    expect(button).toHaveClass('h-7');
    expect(button).not.toHaveClass('h-9');
  });

  it('keeps danger actions on the status error color', () => {
    render(<Button variant="danger">Delete</Button>);
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('text-status-error');
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('border-status-error/30');
  });

  // Framer's whileHover/whileTap spring scale ignored prefers-reduced-motion
  // and was not the hardware envelope. Flat variants lift on .vx-lift and the
  // secondary cap on .vx-switch; neither leaves an inline transform behind.
  it('moves on a CSS hardware envelope, not a spring scale', () => {
    render(
      <>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
        <Button variant="secondary">Secondary</Button>
      </>,
    );

    expect(screen.getByRole('button', { name: 'Ghost' })).toHaveClass('vx-lift');
    expect(screen.getByRole('button', { name: 'Danger' })).toHaveClass('vx-lift');
    expect(screen.getByRole('button', { name: 'Secondary' })).toHaveClass('vx-switch');
    for (const name of ['Ghost', 'Danger', 'Secondary']) {
      expect(screen.getByRole('button', { name }).style.transform).toBe('');
    }
  });
});
