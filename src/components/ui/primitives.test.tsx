import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { BusyIndicator } from './BusyIndicator';
import { DisclosureState } from './DisclosureState';
import { SEGMENT_GROUP_CLASS, segmentClass } from './segment';

afterEach(cleanup);

describe('BusyIndicator', () => {
  it('announces what is running with a pulsing LED, not a spinner icon', () => {
    render(<BusyIndicator label="Saving" />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Saving');
    expect(status.querySelector('svg')).toBeNull();
    expect(status.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByText('Saving')).toHaveClass('mono-label');
  });

  it('keeps the label for screen readers when the layout already says it', () => {
    render(<BusyIndicator label="Loading models" labelHidden />);

    expect(screen.getByText('Loading models')).toHaveClass('sr-only');
  });
});

describe('DisclosureState', () => {
  it('names the action a click will take', () => {
    const { rerender } = render(<DisclosureState open={false} />);
    expect(screen.getByText('Show')).toHaveAttribute('aria-hidden', 'true');

    rerender(<DisclosureState open />);
    expect(screen.getByText('Hide')).toHaveClass('mono-label');
  });
});

describe('segmentClass', () => {
  it('gives every segment the shared type and box', () => {
    expect(segmentClass(false)).toContain('vs-segment');
    expect(segmentClass(true)).toContain('vs-segment');
    expect(SEGMENT_GROUP_CLASS).toBe('vs-segment-group');
  });

  it('lights only the current choice with the selected cap', () => {
    expect(segmentClass(true)).toContain('selected-cap');
    expect(segmentClass(true)).toContain('raised-control');
    expect(segmentClass(false)).not.toContain('selected-cap');
  });

  it('keeps caller placement classes', () => {
    expect(segmentClass(false, 'flex-1')).toContain('flex-1');
  });
});
