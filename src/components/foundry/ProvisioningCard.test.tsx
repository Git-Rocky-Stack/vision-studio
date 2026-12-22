import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useAppStore } from '@/store/appStore';
import { provisioningInitialState } from '@/store/slices/provisioningSlice';
import { ProvisioningCard } from './ProvisioningCard';
import type { ProvisionModel, ProvisionStatus } from '@/types/model';

function model(over: Partial<ProvisionModel> = {}): ProvisionModel {
  return {
    id: 'sd-1-5', name: 'SD 1.5', license: null, attribution: null, approx_bytes: 100,
    format: null, gated: false, status: 'ready', progress: 1, error: null,
    gate_url: null, ...over,
  };
}

function snapshot(over: Partial<ProvisionStatus> = {}): ProvisionStatus {
  return {
    schema_version: 1, overall_progress: 1, total_bytes: 100, present_bytes: 100,
    remaining_bytes: 0, speed: 0, eta: null, total_count: 33, ready_count: 33,
    active_count: 0, error_count: 0, complete: true,
    attribution: 'Powered by Stability AI', models: [model()], ...over,
  };
}

afterEach(cleanup);

describe('ProvisioningCard', () => {
  beforeEach(() => {
    useAppStore.setState({ ...provisioningInitialState });
  });

  it('renders nothing without a snapshot', () => {
    render(<ProvisioningCard />);
    expect(screen.queryByTestId('provisioning-card')).toBeNull();
  });

  it('complete set: reports readiness, attribution, and offers verify-and-repair', () => {
    const reverifyProvisioning = vi.fn();
    useAppStore.setState({
      provisionStatus: snapshot({
        models: [
          model(),
          model({
            id: 'sd3.5-large', name: 'SD 3.5 Large',
            attribution: 'Powered by Stability AI',
          }),
        ],
      }),
      reverifyProvisioning,
    });
    render(<ProvisioningCard />);
    expect(screen.getByText(/All 33 models installed/)).toBeInTheDocument();
    expect(screen.getByText('Powered by Stability AI')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('provisioning-card-verify'));
    expect(reverifyProvisioning).toHaveBeenCalledOnce();
  });

  it('incomplete idle set: offers install-remaining and reopening the setup screen', () => {
    const startProvisioning = vi.fn();
    useAppStore.setState({
      provisionStatus: snapshot({
        complete: false, ready_count: 10, remaining_bytes: 50,
        models: [model({ status: 'missing', progress: 0 })],
      }),
      firstRunProvisionDismissed: true,
      startProvisioning,
    });
    render(<ProvisioningCard />);
    fireEvent.click(screen.getByTestId('provisioning-card-install'));
    expect(startProvisioning).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId('provisioning-card-open'));
    expect(useAppStore.getState().firstRunProvisionDismissed).toBe(false);
  });

  it('counts models as the Library lists them, leaving out the AI Director embedder', () => {
    const embedder = model({
      id: 'embedder-all-minilm-l6-v2', name: 'all-MiniLM-L6-v2', manifest_only: true,
    });
    useAppStore.setState({
      provisionStatus: snapshot({
        total_count: 3, ready_count: 3,
        models: [model(), embedder, model({ id: 'sdxl-base', name: 'SDXL' })],
      }),
    });
    const { rerender } = render(<ProvisioningCard />);
    expect(screen.getByText('All 2 models installed')).toBeInTheDocument();

    useAppStore.setState({
      provisionStatus: snapshot({
        total_count: 3, ready_count: 2, complete: false, remaining_bytes: 50,
        models: [model(), embedder, model({ id: 'sdxl-base', name: 'SDXL', status: 'missing', progress: 0 })],
      }),
    });
    rerender(<ProvisioningCard />);
    expect(screen.getByText(/^1 of 2 models installed/)).toBeInTheDocument();
  });

  it('Verify and repair shows its progress, then its result', () => {
    useAppStore.setState({
      provisionStatus: snapshot({
        reverify: { state: 'running', checked_bytes: 25, total_bytes: 100, corrupt: [], error: null },
      }),
    });
    const { rerender } = render(<ProvisioningCard />);
    expect(screen.getByRole('progressbar', { name: /verify and repair/i })).toHaveAttribute('aria-valuenow', '25');
    expect(screen.getByTestId('provisioning-card-reverify')).toHaveTextContent(/Checking installed models/);
    expect(screen.getByTestId('provisioning-card-verify')).toBeDisabled();

    useAppStore.setState({
      provisionStatus: snapshot({
        reverify: { state: 'done', checked_bytes: 100, total_bytes: 100, corrupt: [], error: null },
      }),
    });
    rerender(<ProvisioningCard />);
    expect(screen.getByTestId('provisioning-card-reverify')).toHaveTextContent(/found no damaged files/);
    expect(screen.getByTestId('provisioning-card-verify')).toBeEnabled();

    useAppStore.setState({
      provisionStatus: snapshot({
        reverify: { state: 'done', checked_bytes: 100, total_bytes: 100, corrupt: ['sd-1-5'], error: null },
      }),
    });
    rerender(<ProvisioningCard />);
    expect(screen.getByTestId('provisioning-card-reverify')).toHaveTextContent(
      'Verify and repair found damaged files in SD 1.5 and queued it to download again.',
    );

    useAppStore.setState({
      provisionStatus: snapshot({
        reverify: { state: 'error', checked_bytes: 0, total_bytes: 100, corrupt: [], error: 'disk unplugged' },
      }),
    });
    rerender(<ProvisioningCard />);
    expect(screen.getByTestId('provisioning-card-reverify')).toHaveTextContent(
      'Verify and repair could not finish: disk unplugged',
    );
  });

  it('Verify and repair says it only re-checks installed models', () => {
    useAppStore.setState({ provisionStatus: snapshot() });
    render(<ProvisioningCard />);
    const verify = screen.getByTestId('provisioning-card-verify');
    expect(verify.getAttribute('title')).not.toMatch(/not yet installed/);
  });

  it('live set: shows progress and pause; paused set: shows resume', () => {
    const pauseProvisioning = vi.fn();
    const resumeProvisioning = vi.fn();
    useAppStore.setState({
      provisionStatus: snapshot({
        complete: false, overall_progress: 0.42, ready_count: 14, active_count: 1,
        models: [model({ status: 'downloading', progress: 0.42 })],
      }),
      pauseProvisioning,
      resumeProvisioning,
    });
    const { rerender } = render(<ProvisioningCard />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42');
    fireEvent.click(screen.getByTestId('provisioning-card-pause'));
    expect(pauseProvisioning).toHaveBeenCalledOnce();

    useAppStore.setState({
      provisionStatus: snapshot({
        complete: false, active_count: 1,
        models: [model({ status: 'paused', progress: 0.42 })],
      }),
    });
    rerender(<ProvisioningCard />);
    fireEvent.click(screen.getByTestId('provisioning-card-resume'));
    expect(resumeProvisioning).toHaveBeenCalledOnce();
  });
});
