import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';

vi.mock('@/features/studio/runStudioGeneration', () => ({
  runStudioGeneration: vi.fn().mockResolvedValue({ ok: true, jobId: 'job-1' }),
}));

import { runStudioGeneration } from '@/features/studio/runStudioGeneration';

import { CompositionPreview } from './CompositionPreview';

function frameRatioOf(el: HTMLElement): string | undefined {
  // React sets the property through style; read the value it was given.
  const fiberProps = Object.entries(el).find(([k]) => k.startsWith('__reactProps'))?.[1] as
    | { style?: { aspectRatio?: string } }
    | undefined;
  return fiberProps?.style?.aspectRatio;
}

function resetStore() {
  useAppStore.setState(useAppStore.getInitialState());
}

describe('CompositionPreview', () => {
  beforeEach(() => {
    resetStore();
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it('renders composition layer bar with all layer labels', () => {
    render(<CompositionPreview />);

    // The layer bar uses word toggles with aria-labels like "Show Frame" or "Hide Frame"
    // Default state: all layers visible, so "Hide X" labels
    const frame = screen.getByLabelText(/Hide Frame/);
    expect(frame).toHaveTextContent('Frame');
    expect(frame).toHaveAttribute('aria-pressed', 'true');
    expect(frame).toHaveClass('vs-segment');
    expect(screen.getByLabelText(/Hide Reference/)).toHaveTextContent('Reference');
    // No preprocessed map or mask image exists for the preview, so their
    // toggles would switch nothing on screen.
    expect(screen.queryByLabelText(/ControlNet/)).toBeNull();
    expect(screen.queryByLabelText(/Masks/)).toBeNull();
  });

  it('renders the Generate button as the shared primary Button', () => {
    render(<CompositionPreview />);

    // The generate button has visible text "Generate"
    expect(screen.getByRole('button', { name: /generate/i })).toHaveClass('btn-chrome');
  });

  it.each([
    ['16:9', {}, String(16 / 9)],
    ['21:9', {}, String(21 / 9)],
    ['custom', { customWidth: 1200, customHeight: 800 }, '1.5'],
  ] as const)('frames the %s aspect ratio the store holds', (aspectRatio, extra, expected) => {
    useAppStore.setState({ aspectRatio, ...extra, currentImage: 'ref.png' });
    const { container } = render(<CompositionPreview />);
    const frame = container.querySelector('.border-dashed.border-accent-primary') as HTMLElement;
    // Inspect the inline declaration directly: jsdom's CSSOM drops aspect-ratio.
    expect(frame).not.toBeNull();
    expect(frameRatioOf(frame)).toBe(expected);
  });

  it('renders zoom controls as words, with no icon svg', () => {
    const { container } = render(<CompositionPreview />);

    expect(screen.getByLabelText('Zoom out')).toHaveTextContent('Out');
    expect(screen.getByLabelText('Zoom in')).toHaveTextContent('In');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('zooms in and out from the readout', async () => {
    const user = userEvent.setup();
    render(<CompositionPreview />);

    const zoom = screen.getByRole('group', { name: 'Zoom' });
    expect(zoom).toHaveTextContent('100%');
    await user.click(screen.getByLabelText('Zoom in'));
    expect(zoom).toHaveTextContent('125%');
    await user.click(screen.getByLabelText('Reset view'));
    expect(zoom).toHaveTextContent('100%');
  });

  it('renders empty state when no reference image', () => {
    render(<CompositionPreview />);

    // Empty state message from the component, words only
    expect(screen.getByText(/Drop a reference image or start generating/i)).toHaveClass('type-caption');
  });

  it('renders ProgressivePreview when preview is active', () => {
    useAppStore.setState({
      isPreviewActive: true,
      currentStep: 5,
      totalSteps: 20,
    });

    render(<CompositionPreview />);

    // ProgressivePreview renders the step counter via ProgressiveStepOverlay
    expect(screen.getByText('Step 5 / 20')).toBeInTheDocument();
  });

  it('renders ProgressivePreview cancel button when preview is active', () => {
    useAppStore.setState({
      isPreviewActive: true,
      currentStep: 3,
      totalSteps: 10,
    });

    render(<CompositionPreview />);

    expect(screen.getByLabelText('Cancel generation')).toBeInTheDocument();
  });

  it('does not show empty state when reference image exists', () => {
    useAppStore.setState({
      currentImage: 'data:image/png;base64,testimage',
    });

    render(<CompositionPreview />);

    // Empty state message should NOT be present
    expect(screen.queryByText(/Drop a reference image/i)).not.toBeInTheDocument();

    // Instead, the reference image should be shown
    expect(screen.getByAltText('Composition reference')).toBeInTheDocument();
  });

  it('toggles layer visibility on layer button click', async () => {
    const user = userEvent.setup();
    render(<CompositionPreview />);

    // Default state: all layers visible ("Hide Frame")
    expect(screen.getByLabelText(/Hide Frame/)).toBeInTheDocument();

    // Click to toggle Frame layer visibility
    await user.click(screen.getByLabelText(/Hide Frame/));

    // After toggle: Frame layer is hidden ("Show Frame")
    expect(screen.getByLabelText(/Show Frame/)).toBeInTheDocument();
  });

  it('renders reset view button', () => {
    render(<CompositionPreview />);

    expect(screen.getByLabelText('Reset view')).toHaveTextContent('Reset');
  });

  it('renders zoom to 100% button', () => {
    render(<CompositionPreview />);

    expect(screen.getByLabelText('Zoom to 100%')).toHaveTextContent('Fit');
  });

  it('renders the opacity control for the first visible layer, label inline with it', async () => {
    const user = userEvent.setup();
    render(<CompositionPreview />);

    // Default first visible layer is 'aspectFrame', so the slider drives the Frame
    const slider = screen.getByRole('slider', { name: 'Frame opacity' });
    expect(slider.parentElement).toHaveTextContent('Opacity');

    // Hiding the Frame moves the control onto the next visible layer
    await user.click(screen.getByLabelText(/Hide Frame/));
    expect(screen.getByRole('slider', { name: 'Reference opacity' })).toBeInTheDocument();

    // With no layer visible the control is replaced by one caption
    await user.click(screen.getByLabelText(/Hide Reference/));
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.getByText('Show a layer to set its opacity')).toBeInTheDocument();
  });

  it('Generate triggers the studio generation feature function', async () => {
    const user = userEvent.setup();
    render(<CompositionPreview />);

    await user.click(screen.getByRole('button', { name: /generate/i }));

    expect(runStudioGeneration).toHaveBeenCalledTimes(1);
  });

  it('renders the dismissible error strip when previewError is set', async () => {
    const user = userEvent.setup();
    useAppStore.setState({ previewError: 'The model refused to load.' });

    render(<CompositionPreview />);

    const strip = screen.getByTestId('studio-preview-error');
    expect(strip).toHaveTextContent('The model refused to load.');

    const dismiss = screen.getByLabelText('Dismiss generation error');
    expect(dismiss).toHaveTextContent('Dismiss');
    await user.click(dismiss);
    expect(useAppStore.getState().previewError).toBeNull();
  });

  it('does not render the error strip by default', () => {
    render(<CompositionPreview />);
    expect(screen.queryByTestId('studio-preview-error')).not.toBeInTheDocument();
  });
});