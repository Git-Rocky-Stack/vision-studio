import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ModelTokensBar } from './ModelTokensBar';

describe('ModelTokensBar', () => {
  afterEach(() => {
    cleanup();
    delete (window as unknown as { electron?: unknown }).electron;
  });

  it('saves the Hugging Face token and confirms', async () => {
    const setHfToken = vi.fn().mockResolvedValue({ success: true });
    window.electron = {
      auth: { setHfToken, setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    render(<ModelTokensBar />);

    fireEvent.change(screen.getByLabelText(/hugging face token/i), {
      target: { value: 'hf_x' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save hugging face/i }));

    expect(setHfToken).toHaveBeenCalledWith('hf_x');
    expect(await screen.findByText(/saved/i)).toBeInTheDocument();
  });

  it('saves the CivitAI token', () => {
    const setCivitaiToken = vi.fn().mockResolvedValue({ success: true });
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken },
    } as unknown as typeof window.electron;
    render(<ModelTokensBar />);

    fireEvent.change(screen.getByLabelText(/civitai token/i), { target: { value: 'cv_x' } });
    fireEvent.click(screen.getByRole('button', { name: /save civitai/i }));

    expect(setCivitaiToken).toHaveBeenCalledWith('cv_x');
  });

  it('says a token is kept only until you quit when it could not be saved encrypted', async () => {
    const setHfToken = vi.fn().mockResolvedValue({ success: true, persisted: false });
    window.electron = {
      auth: { setHfToken, setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    render(<ModelTokensBar />);

    fireEvent.change(screen.getByLabelText(/hugging face token/i), {
      target: { value: 'hf_x' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save hugging face/i }));

    expect(await screen.findByText(/saved until you quit/i)).toBeInTheDocument();
  });

  it('describes how tokens are kept', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    render(<ModelTokensBar />);

    expect(screen.getByText(/saved encrypted on this computer/i)).toBeInTheDocument();
  });

  // The token block opened on a floating sentence with no name above it.
  it('names the token block with a section heading', () => {
    window.electron = {
      auth: { setHfToken: vi.fn(), setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    render(<ModelTokensBar />);

    expect(screen.getByRole('heading', { level: 2, name: 'Access Tokens' })).toHaveClass('type-section');
    expect(screen.getByText(/The setup models need no token/)).toBeInTheDocument();
  });

  it('does not save an empty token', () => {
    const setHfToken = vi.fn();
    window.electron = {
      auth: { setHfToken, setCivitaiToken: vi.fn() },
    } as unknown as typeof window.electron;
    render(<ModelTokensBar />);

    fireEvent.click(screen.getByRole('button', { name: /save hugging face/i }));
    expect(setHfToken).not.toHaveBeenCalled();
  });
});
