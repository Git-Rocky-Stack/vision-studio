import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appJobWatcher } from '@/features/jobs/appJobWatcher';

import { useAppStore } from '@/store/appStore';

import { QuickGeneratePanel } from './QuickGeneratePanel';

describe('QuickGeneratePanel', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState());
    window.electron = {
      accounts: {
        list: vi.fn().mockResolvedValue({
          activeAccountId: 'account-primary',
          accounts: [
            {
              id: 'account-primary',
              name: 'Primary',
              createdAt: '2026-04-24T00:00:00.000Z',
              updatedAt: '2026-04-24T00:00:00.000Z',
              preferences: {
                promptEnhancementProvider: 'local',
                openRouterModel: '',
                imageGenerationProvider: 'local',
                openRouterImageModel: '',
              },
              openRouter: {
                apiKeyStored: false,
                keyLabel: null,
                lastValidatedAt: null,
              },
            },
          ],
        }),
      },
      app: {
        getPath: vi.fn().mockResolvedValue('C:/Users/User/AppData/Roaming/VisionStudio'),
      },
      settings: {
        get: vi.fn().mockResolvedValue({
          defaultOutputPath: '',
        }),
      },
      generation: {
        generateImage: vi.fn().mockResolvedValue({ success: true, jobId: 'job-quick-1' }),
        getStatus: vi.fn().mockResolvedValue({
          job_id: 'job-quick-1',
          status: 'completed',
          type: 'image',
          created_at: '2026-04-24T00:00:00.000Z',
          completed_at: '2026-04-24T00:00:01.000Z',
          progress: 100,
          result: {
            images: ['/outputs/job-quick-1/image.png'],
          },
        }),
        cancel: vi.fn().mockResolvedValue({ success: true }),
        onProgress: vi.fn().mockReturnValue(() => undefined),
      },
      notifications: {
        notify: vi.fn().mockResolvedValue({ success: true }),
      },
    } as unknown as typeof window.electron;
  });

  afterEach(() => {
    cleanup();
    appJobWatcher.reset();
  });

  it('keeps its text and choices when the panel is left', () => {
    const first = render(<QuickGeneratePanel />);
    fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'a long idea' } });
    fireEvent.click(screen.getByRole('button', { name: /Portrait/ }));
    first.unmount();

    render(<QuickGeneratePanel />);
    expect(screen.getByLabelText('Prompt')).toHaveValue('a long idea');
    expect(screen.getByRole('button', { name: /Portrait/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('frees Generate after the account lookup rejects, so the next click runs', async () => {
    useAppStore.setState({
      systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: true },
    });
    render(<QuickGeneratePanel />);
    await act(async () => undefined);
    vi.mocked(window.electron.accounts.list).mockRejectedValueOnce(new Error('The main process refused the call.'));

    fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'a lighthouse at dusk' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate/i }));

    expect(await screen.findByText('The main process refused the call.')).toBeInTheDocument();
    expect(window.electron.generation.generateImage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Generate/i }));
    await waitFor(() => expect(window.electron.generation.generateImage).toHaveBeenCalledTimes(1));
  });

  it('sends the CLIP Skip set under Advanced, as it does the sampler', async () => {
    useAppStore.setState({
      systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: true },
    });
    useAppStore.getState().updateAdvancedGeneration({ clipSkip: 2 });
    render(<QuickGeneratePanel />);
    fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'a lighthouse at dusk' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate/i }));

    await waitFor(() =>
      expect(window.electron.generation.generateImage).toHaveBeenCalledWith(
        expect.objectContaining({ clip_skip: 2 }),
      ),
    );
  });

  it('renders as a Carbon Pro inspector without legacy red primary chrome', () => {
    const { container } = render(<QuickGeneratePanel />);

    expect(screen.getByRole('heading', { level: 2, name: 'Quick Generate' })).toBeInTheDocument();
    expect(screen.getByLabelText('Prompt')).toHaveClass('focus:border-accent-primary');
    expect(screen.getByText('Model Router')).toBeInTheDocument();
    expect(container.querySelector('.text-red-primary, .bg-red-aura')).not.toBeInTheDocument();
  });

  // Field labels are the mono instrument label here as on Generate, prompts
  // are typed in sans, and the footer's clear control says what it does.
  it('labels fields in mono, keeps prompts sans and ships no icons', () => {
    const { container } = render(<QuickGeneratePanel />);

    expect(container.querySelector('svg')).toBeNull();
    expect(screen.getByText('Prompt', { selector: 'label' })).toHaveClass('mono-label');
    expect(screen.getByText('Negative Prompt', { selector: 'label' })).toHaveClass('mono-label');
    expect(screen.getByLabelText('Prompt')).not.toHaveClass('font-mono');
    expect(screen.getByLabelText('Prompt')).not.toHaveClass('data-mono');

    const clear = screen.getByRole('button', { name: 'Clear prompts' });
    expect(clear).toHaveTextContent('Clear');
    expect(clear).toHaveClass('mono-label');

    const square = screen.getByRole('button', { name: /Square/ });
    expect(within(square).getByText('1:1')).toHaveClass('data-mono');
  });

  it('shows the hosted route summary when the active account uses OpenRouter for still images', async () => {
    window.electron.accounts.list = vi.fn().mockResolvedValue({
      activeAccountId: 'account-primary',
      accounts: [
        {
          id: 'account-primary',
          name: 'Primary',
          createdAt: '2026-04-24T00:00:00.000Z',
          updatedAt: '2026-04-24T00:00:00.000Z',
          preferences: {
            promptEnhancementProvider: 'local',
            openRouterModel: '',
            imageGenerationProvider: 'openrouter',
            openRouterImageModel: 'google/gemini-2.5-flash-image',
          },
          openRouter: {
            apiKeyStored: true,
            keyLabel: 'Primary Key',
            lastValidatedAt: '2026-04-24T00:00:00.000Z',
          },
        },
      ],
    });

    render(<QuickGeneratePanel />);

    expect(await screen.findByText('OpenRouter Still Image Route')).toBeInTheDocument();
    expect(screen.getByText(/google\/gemini-2.5-flash-image/)).toBeInTheDocument();
  });

  describe('HuggingFace still-image route', () => {
    function useHuggingFaceAccount({ tokenStored = true, model = 'black-forest-labs/FLUX.1-schnell' } = {}) {
      window.electron.accounts.list = vi.fn().mockResolvedValue({
        activeAccountId: 'account-primary',
        accounts: [
          {
            id: 'account-primary',
            name: 'Primary',
            createdAt: '2026-04-24T00:00:00.000Z',
            updatedAt: '2026-04-24T00:00:00.000Z',
            preferences: {
              promptEnhancementProvider: 'local',
              openRouterModel: '',
              imageGenerationProvider: 'huggingface',
              openRouterImageModel: '',
              huggingFaceImageModel: model,
            },
            openRouter: { apiKeyStored: false, keyLabel: null, lastValidatedAt: null },
            huggingFace: { tokenStored },
          },
        ],
      });
    }

    async function generateWithBackendOffline() {
      useAppStore.setState({
        systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: false },
      });
      render(<QuickGeneratePanel />);
      await screen.findByText('HuggingFace Still Image Route');
      fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'a lighthouse at dusk' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Generate/i }));
      });
    }

    it('runs the hosted model with the local backend offline', async () => {
      useHuggingFaceAccount();
      await generateWithBackendOffline();

      expect(window.electron.generation.generateImage).toHaveBeenCalledWith(
        expect.objectContaining({ model: 'black-forest-labs/FLUX.1-schnell' }),
      );
      expect(screen.queryByText(/AI backend is not running/)).not.toBeInTheDocument();
    });

    it('refuses to run without a stored token, and says why', async () => {
      useHuggingFaceAccount({ tokenStored: false });
      await generateWithBackendOffline();

      expect(window.electron.generation.generateImage).not.toHaveBeenCalled();
      expect(await screen.findByText(/no token is stored for the active account/)).toBeInTheDocument();
    });
  });

  describe('status polling', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    async function advance(ms: number) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    }

    async function generate() {
      vi.useFakeTimers();
      useAppStore.setState({
        systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: true },
      });
      render(<QuickGeneratePanel />);
      await advance(0);
      fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'a lighthouse at dusk' } });
      fireEvent.click(screen.getByRole('button', { name: /Generate/i }));
      for (let i = 0; i < 5; i++) await advance(0);
    }

    it('never sends a status request while the previous one is still in flight', async () => {
      const getStatus = vi.fn(() => new Promise(() => undefined));
      window.electron.generation.getStatus = getStatus as unknown as typeof window.electron.generation.getStatus;

      await generate();
      await advance(10_000);

      expect(getStatus).toHaveBeenCalledTimes(1);
    });

    it('completes a job exactly once and then stops polling', async () => {
      const responses = ['processing', 'processing', 'completed'];
      const getStatus = vi.fn(async () => ({
        job_id: 'job-quick-1',
        status: responses.shift() ?? 'completed',
        progress: 100,
        result: { images: ['/outputs/job-quick-1/image.png'] },
      }));
      window.electron.generation.getStatus = getStatus as unknown as typeof window.electron.generation.getStatus;

      await generate();
      await advance(1500);
      await advance(1500);
      await advance(10_000);

      expect(getStatus).toHaveBeenCalledTimes(3);
      expect(window.electron.notifications.notify).toHaveBeenCalledTimes(1);
      expect(window.electron.notifications.notify).toHaveBeenCalledWith('generation_complete', expect.anything());
    });
  });

  describe('long runs (#J1)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('follows a run past the old 5-minute stop, and can cancel it', async () => {
      vi.useFakeTimers();
      useAppStore.setState({
        systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: true },
      });
      let progress = 0;
      const getStatus = vi.fn(async () => ({ job_id: 'job-quick-1', status: 'processing', progress: (progress += 0.1) }));
      window.electron.generation.getStatus = getStatus as unknown as typeof window.electron.generation.getStatus;
      render(<QuickGeneratePanel />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'a long render' } });
      fireEvent.click(screen.getByRole('button', { name: /Generate/i }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
      });

      const callsAtTenMinutes = getStatus.mock.calls.length;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(getStatus.mock.calls.length).toBeGreaterThan(callsAtTenMinutes);

      fireEvent.click(screen.getByTestId('quick-cancel'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      expect(window.electron.generation.cancel).toHaveBeenCalledWith('job-quick-1');
      expect(useAppStore.getState().completedJobs[0]).toMatchObject({ id: 'job-quick-1', status: 'cancelled' });
    });
  });
});
