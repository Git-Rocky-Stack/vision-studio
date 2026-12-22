import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ConsentDialog } from './ConsentDialog';

describe('ConsentDialog', () => {
  afterEach(cleanup);

  it('explains the pickle (arbitrary-code) risk and confirms', () => {
    const onConfirm = vi.fn();
    render(
      <ConsentDialog
        open
        modelName="Risky Model"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText(/arbitrary code/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /i understand|continue/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('is the pickle warning only: remote code is refused, never consented to', () => {
    // Models that need trust_remote_code show as Unsupported and the backend
    // refuses such a grant, so the dialog has no second kind to explain.
    render(<ConsentDialog open modelName="Risky Model" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('dialog')).toHaveTextContent(/pickle checkpoint/i);
    expect(screen.queryByText(/repository code|python code|trust_remote_code/i)).toBeNull();
  });

  it('invokes onCancel from the cancel control', () => {
    const onCancel = vi.fn();
    render(
      <ConsentDialog
        open
        modelName="Risky Model"
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when closed', () => {
    render(
      <ConsentDialog
        open={false}
        modelName="Risky Model"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
