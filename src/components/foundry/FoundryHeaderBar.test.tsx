import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveHardwareColor } from '@/components/hardware/tokens';
import { useAppStore } from '@/store/appStore';
import type { HardwareProfile } from '@/types/model';

import { FoundryHeaderBar } from './FoundryHeaderBar';

function resetStore() {
  useAppStore.setState(useAppStore.getInitialState());
}

const GB = 1024 ** 3;

function makeProfile(overrides: Partial<HardwareProfile> = {}): HardwareProfile {
  return {
    gpu_available: true,
    gpu_name: 'RTX 4090',
    vram_total_bytes: 24 * GB,
    vram_free_bytes: 20 * GB,
    compute_major: 8,
    compute_minor: 9,
    cuda_version: '12.1',
    torch_available: true,
    system_ram_total_bytes: 64 * GB,
    system_ram_available_bytes: 32 * GB,
    disk_free_bytes: 500 * GB,
    ...overrides,
  };
}

describe('FoundryHeaderBar', () => {
  beforeEach(resetStore);

  afterEach(() => {
    cleanup();
    delete (window as unknown as { electron?: unknown }).electron;
  });

  it('shows the GPU summary and the token inputs', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    useAppStore.setState({ hardwareProfile: makeProfile({ gpu_name: 'RTX 4090' }) } as never);
    render(<FoundryHeaderBar />);

    expect(screen.getByText(/RTX 4090/)).toHaveTextContent('RTX 4090');
    expect(screen.getByLabelText(/hugging face token/i)).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText(/civitai token/i)).toHaveAttribute('type', 'password');
  });

  // The LED is the at-a-glance readiness signal. A CPU-only machine lit in the
  // ready colour tells the user their GPU is fine when it is not - and an
  // existence check on the pill cannot tell the two colours apart.
  it('lights the readiness LED green only when a GPU is actually available', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;

    const { container, rerender } = render(<FoundryHeaderBar />);
    useAppStore.setState({ hardwareProfile: makeProfile({ gpu_available: true }) } as never);
    rerender(<FoundryHeaderBar />);
    // Inline value, not computed style: jsdom cannot resolve the var() token,
    // so a computed-style comparison (jest-dom 7) sees an empty background.
    expect(
      container.querySelector<HTMLElement>('span[aria-hidden="true"][style]')?.style.background,
    ).toBe(resolveHardwareColor('play'));

    useAppStore.setState({
      hardwareProfile: makeProfile({ gpu_available: false, gpu_name: 'CPU only' }),
    } as never);
    rerender(<FoundryHeaderBar />);
    // Inline value, not computed style: jsdom cannot resolve the var() token,
    // so a computed-style comparison (jest-dom 7) sees an empty background.
    expect(
      container.querySelector<HTMLElement>('span[aria-hidden="true"][style]')?.style.background,
    ).toBe(resolveHardwareColor('rec'));
  });

  // The LED is hidden from assistive tech, so the verdict it shows is spoken
  // as text beside it.
  it('says what the readiness LED shows', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;

    useAppStore.setState({ hardwareProfile: makeProfile({ gpu_available: true }) } as never);
    const { rerender } = render(<FoundryHeaderBar />);
    expect(screen.getByText('GPU ready')).toHaveClass('sr-only');

    useAppStore.setState({
      hardwareProfile: makeProfile({ gpu_available: false, gpu_name: 'CPU only' }),
    } as never);
    rerender(<FoundryHeaderBar />);
    expect(screen.getByText('No GPU available')).toHaveClass('sr-only');
  });

  it('shows a detecting state while a connected backend has not answered yet', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    useAppStore.setState({
      hardwareProfile: null,
      systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: true },
    } as never);
    const { container } = render(<FoundryHeaderBar />);

    expect(screen.getByText(/detecting/i)).toHaveTextContent(/^Detecting$/);
    // No profile means no verdict to report, so no LED is lit either way.
    expect(container.querySelector('span[aria-hidden="true"][style]')).toBeNull();
  });

  // The profile is read through the backend (hardware:get -> /api/hardware).
  // With the backend down no answer is coming, so "Detecting" never ends.
  it('says the backend is offline instead of detecting forever', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    useAppStore.setState({
      hardwareProfile: null,
      systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: false },
    } as never);
    const { container } = render(<FoundryHeaderBar />);

    expect(screen.getByText('Backend offline')).toBeInTheDocument();
    expect(screen.queryByText(/detecting/i)).not.toBeInTheDocument();
    expect(container.querySelector('span[aria-hidden="true"][style]')).toBeNull();
  });

  // "Backend offline" sat on a raised cap with a chip icon and read as a
  // button. It is a readout: a mono status word, nothing to press.
  it('shows the GPU state as a readout, not a button', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    useAppStore.setState({
      hardwareProfile: null,
      systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: false },
    } as never);
    const { container } = render(<FoundryHeaderBar />);

    const status = screen.getByText('Backend offline');
    expect(status).toHaveClass('mono-label');
    expect(status.closest('.raised-control')).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
  });

  // With the backend down the GPU column held one status word beside a full
  // token block. It now says how to get a reading.
  it('says how to read the GPU while the backend is offline', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    useAppStore.setState({
      hardwareProfile: null,
      systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: false },
    } as never);
    render(<FoundryHeaderBar />);

    expect(screen.getByText(/start the backend from settings/i)).toHaveClass('type-caption');
  });

  it('keeps the offline hint out while the GPU is being detected', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    useAppStore.setState({
      hardwareProfile: null,
      systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: true },
    } as never);
    render(<FoundryHeaderBar />);

    expect(screen.queryByText(/start the backend from settings/i)).toBeNull();
  });

  it('keeps showing the last-known GPU when the backend drops', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    useAppStore.setState({
      hardwareProfile: makeProfile({ gpu_name: 'RTX 4090' }),
      systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: false },
    } as never);
    render(<FoundryHeaderBar />);

    expect(screen.getByText('RTX 4090')).toBeInTheDocument();
    expect(screen.queryByText('Backend offline')).not.toBeInTheDocument();
  });
});
