import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useNoticeStore } from '@/features/notices';
import { CancelJobButton } from './CancelJobButton';

function bridge(generation: Record<string, unknown>) {
  window.electron = { generation } as unknown as typeof window.electron;
}

describe('CancelJobButton', () => {
  beforeEach(() => useNoticeStore.getState().clear());
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(window, 'electron');
  });

  it('waits for a job to cancel', () => {
    render(<CancelJobButton jobId={null} />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('asks the backend once and says it is cancelling', async () => {
    const cancel = vi.fn().mockResolvedValue({ success: true });
    bridge({ cancel, getStatus: vi.fn().mockResolvedValue({ status: 'cancelled' }) });
    render(<CancelJobButton jobId="job-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: 'Cancelling' })).toBeDisabled();
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('job-1'));
    expect(useNoticeStore.getState().notices).toEqual([]);
  });

  it('says why a job could not be cancelled, and can be tried again', async () => {
    bridge({
      cancel: vi.fn().mockResolvedValue({ success: false, error: 'The backend did not answer.' }),
      getStatus: vi.fn().mockResolvedValue({ status: 'processing', progress: 40 }),
    });
    render(<CancelJobButton jobId="job-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled());
    expect(useNoticeStore.getState().notices).toMatchObject([
      { tone: 'error', message: 'Could not cancel: The backend did not answer.' },
    ]);
  });
});
