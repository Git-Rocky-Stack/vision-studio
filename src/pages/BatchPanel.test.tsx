import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';
import { appJobWatcher } from '@/features/jobs/appJobWatcher';
import { useNoticeStore } from '@/features/notices/notices';

import { BatchPromptQueue } from './BatchPanel';

function installElectronMock(options?: {
  backendConnected?: boolean;
  openRouterEnabled?: boolean;
  openRouterImageModel?: string;
  apiKeyStored?: boolean;
}) {
  const {
    backendConnected = true,
    openRouterEnabled = false,
    openRouterImageModel = '',
    apiKeyStored = false,
  } = options ?? {};

  useAppStore.setState({
    ...useAppStore.getInitialState(),
    systemInfo: {
      ...useAppStore.getInitialState().systemInfo,
      backendConnected,
    },
  });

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
              imageGenerationProvider: openRouterEnabled ? 'openrouter' : 'local',
              openRouterImageModel,
            },
            openRouter: {
              apiKeyStored,
              keyLabel: apiKeyStored ? 'Primary Key' : null,
              lastValidatedAt: apiKeyStored ? '2026-04-24T00:00:00.000Z' : null,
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
      batch: vi.fn().mockResolvedValue({ success: true, jobIds: ['job-batch-1'] }),
      getStatus: vi.fn().mockResolvedValue({
        job_id: 'job-batch-1',
        status: 'pending',
        progress: 0,
      }),
      cancel: vi.fn().mockResolvedValue({ success: true }),
    },
    assets: {
      exportMany: vi.fn().mockResolvedValue({ success: true, exportedCount: 0 }),
      delete: vi.fn().mockResolvedValue({ success: true }),
    },
    dialog: {
      selectFolder: vi.fn().mockResolvedValue(null),
    },
  } as unknown as typeof window.electron;
}

describe('BatchPromptQueue', () => {
  beforeEach(() => {
    installElectronMock();
  });

  afterEach(() => {
    cleanup();
    appJobWatcher.reset();
  });

  it('shows the hosted route summary when the active account uses OpenRouter for still images', async () => {
    installElectronMock({
      openRouterEnabled: true,
      openRouterImageModel: 'google/gemini-2.5-flash-image',
      apiKeyStored: true,
    });

    render(<BatchPromptQueue />);

    expect(await screen.findByText('OpenRouter Batch Route')).toBeInTheDocument();
    expect(screen.getByText(/google\/gemini-2.5-flash-image/)).toBeInTheDocument();
  });

  // The footer is one row: a short Export word beside the primary action,
  // in the shared mono label. No icon stands in for either.
  it('labels Export with a word beside Start Batch, keeping its accessible name', () => {
    installElectronMock({});

    render(<BatchPromptQueue />);

    const exportButton = screen.getByRole('button', { name: 'Export batch' });
    expect(exportButton.textContent?.trim()).toBe('Export');
    expect(exportButton).toHaveClass('mono-label');
    expect(screen.getByRole('button', { name: /Start Batch/i })).toBeInTheDocument();
  });

  it('ships no icons: every control is a word', () => {
    useAppStore.getState().appendBatchQueuePrompts(['a', 'b']);
    render(<BatchPromptQueue />);

    expect(screen.getByTestId('batch-panel').querySelector('svg')).toBeNull();
    expect(screen.getByRole('button', { name: 'Reorder prompt 1' })).toHaveTextContent('Move');
    expect(screen.getByRole('button', { name: 'Duplicate prompt 1' })).toHaveTextContent('Duplicate');
    expect(screen.getByRole('button', { name: 'Remove prompt 1' })).toHaveTextContent('Remove');
    expect(screen.getByRole('button', { name: 'Add prompt' })).toHaveTextContent('Add');
  });

  it('sets the prompt in sans, not mono', () => {
    render(<BatchPromptQueue />);
    const prompt = screen.getByRole('textbox', { name: 'Prompt 1' });
    expect(prompt).not.toHaveClass('font-mono');
    expect(prompt).not.toHaveClass('data-mono');
  });

  it('summarises the settings on one line with a disclosure word', () => {
    render(<BatchPromptQueue />);
    const toggle = screen.getByRole('button', { name: /Settings/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('1024 x 1024, 25 steps, random seeds');
    expect(toggle).toHaveTextContent('Show');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveTextContent('Hide');
  });

  describe('results row', () => {
    function seedResults() {
      useAppStore.setState({
        batchResults: [1, 2].map((n) => ({
          id: `r${n}`,
          batchId: 'b1',
          promptIndex: n - 1,
          prompt: 'p',
          imagePath: `http://localhost/r${n}.png`,
          assetPath: `C:/out/r${n}.png`,
          seed: n,
          generationTime: 1,
          params: {},
          createdAt: new Date(),
          isFavorite: false,
        })),
      });
    }

    it('is replaced by one caption until the batch has results', () => {
      render(<BatchPromptQueue />);
      expect(screen.queryByTestId('batch-results-toolbar')).not.toBeInTheDocument();
      expect(screen.getByText('Export and delete appear once the batch has results.')).toBeInTheDocument();
    });

    it('offers only the actions that work, as ghost mono buttons', () => {
      seedResults();
      render(<BatchPromptQueue />);

      const toolbar = screen.getByTestId('batch-results-toolbar');
      expect(within(toolbar).getByText('2 results')).toHaveClass('mono-label');
      expect(screen.getByRole('button', { name: 'Export all' })).toHaveClass('mono-label');
      expect(screen.getByRole('button', { name: 'Delete all' })).toHaveClass('mono-label');
      expect(screen.queryByRole('group', { name: 'Filter results' })).not.toBeInTheDocument();
      expect(toolbar.querySelector('svg')).toBeNull();
    });

    it('removes the deleted results and reports the ones that could not be deleted', async () => {
      seedResults();
      window.electron.assets.delete = vi.fn(async (path: string) => {
        if (path.endsWith('r2.png')) throw new Error('refused');
        return { success: true };
      }) as typeof window.electron.assets.delete;
      render(<BatchPromptQueue />);

      fireEvent.click(screen.getByRole('button', { name: 'Delete all' }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: /Delete/i }));

      await waitFor(() => expect(useAppStore.getState().batchResults.map((result) => result.id)).toEqual(['r2']));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(useNoticeStore.getState().notices.at(-1)?.message).toBe(
        'Could not delete 1 result. The rest were deleted.',
      );
    });
  });

  it('allows OpenRouter batches to start while the local backend is offline', async () => {
    installElectronMock({
      backendConnected: false,
      openRouterEnabled: true,
      openRouterImageModel: 'google/gemini-2.5-flash-image',
      apiKeyStored: true,
    });
    window.electron.generation.batch = vi.fn().mockResolvedValue({
      success: false,
      error: 'Provider unavailable',
    });

    render(<BatchPromptQueue />);

    fireEvent.change(screen.getByPlaceholderText('Describe the image'), {
      target: { value: 'hero portrait in warm light' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Start Batch/i }));

    await waitFor(() => {
      expect(window.electron.generation.batch).toHaveBeenCalledWith(
        expect.objectContaining({
          prompts: ['hero portrait in warm light'],
          model: 'google/gemini-2.5-flash-image',
        }),
      );
    });
    expect(await screen.findByText('Provider unavailable')).toBeInTheDocument();
  });

  describe('status polling', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    async function flush() {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
    }

    async function startBatch(jobIds: string[]) {
      vi.useFakeTimers();
      window.electron.generation.batch = vi.fn().mockResolvedValue({ success: true, jobIds });
      render(<BatchPromptQueue />);
      await flush();
      for (let i = 1; i < jobIds.length; i++) {
        fireEvent.click(screen.getByRole('button', { name: /Add Prompt/i }));
      }
      screen.getAllByPlaceholderText('Describe the image').forEach((input, index) => {
        fireEvent.change(input, { target: { value: `prompt ${index}` } });
      });
      fireEvent.click(screen.getByRole('button', { name: /Start Batch/i }));
      for (let i = 0; i < 5; i++) await flush();
      expect(window.electron.generation.batch).toHaveBeenCalled();
    }

    async function advance(ms: number) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    }

    it('records a finished job once and stops polling it', async () => {
      const getStatus = vi.fn(async (jobId: string) =>
        jobId === 'job-a'
          ? { job_id: jobId, status: 'completed', progress: 100, result: { images: ['/outputs/a.png'], seed: 1 } }
          : { job_id: jobId, status: 'pending', progress: 0 },
      );
      window.electron.generation.getStatus = getStatus as unknown as typeof window.electron.generation.getStatus;
      await startBatch(['job-a', 'job-b']);

      await advance(2000);
      await advance(2000);
      await advance(2000);

      expect(getStatus.mock.calls.filter(([id]) => id === 'job-a')).toHaveLength(1);
      expect(getStatus.mock.calls.filter(([id]) => id === 'job-b')).toHaveLength(3);
      expect(useAppStore.getState().batchResults.map((result) => result.id)).toEqual(['job-a']);
    });

    it('stops polling when the batch is cancelled', async () => {
      const getStatus = vi.fn().mockResolvedValue({ job_id: 'job-a', status: 'pending', progress: 0 });
      window.electron.generation.getStatus = getStatus;
      await startBatch(['job-a']);

      // The watcher reads the status at once, then every 2s (backing off).
      await advance(2000);
      const callsBeforeCancel = getStatus.mock.calls.length;
      expect(callsBeforeCancel).toBeGreaterThan(0);

      fireEvent.click(screen.getByRole('button', { name: /Cancel Batch/i }));
      await advance(30000);
      // One more read asks whether the job had finished before the cancel.
      expect(getStatus).toHaveBeenCalledTimes(callsBeforeCancel + 1);
    });

    it('cancels every submitted job, queued ones included, and clears their Generating status', async () => {
      window.electron.generation.getStatus = vi.fn().mockResolvedValue({ status: 'pending', progress: 0 });
      const cancel = vi.fn().mockResolvedValue({ success: true });
      window.electron.generation.cancel = cancel;
      await startBatch(['job-a', 'job-b', 'job-c']);
      expect(screen.getAllByText('Generating')).toHaveLength(3);

      fireEvent.click(screen.getByRole('button', { name: /Cancel Batch/i }));
      for (let i = 0; i < 3; i++) await flush();

      expect(cancel.mock.calls.map(([id]) => id).sort()).toEqual(['job-a', 'job-b', 'job-c']);
      expect(screen.getByText('Batch cancelled (3 prompts).')).toBeInTheDocument();
      expect(screen.queryAllByText('Generating')).toHaveLength(0);
    });

    it('says which prompts could not be cancelled', async () => {
      window.electron.generation.getStatus = vi.fn().mockResolvedValue({ status: 'pending', progress: 0 });
      window.electron.generation.cancel = vi
        .fn()
        .mockResolvedValueOnce({ success: true })
        .mockResolvedValueOnce({ success: false });
      await startBatch(['job-a', 'job-b']);

      fireEvent.click(screen.getByRole('button', { name: /Cancel Batch/i }));
      for (let i = 0; i < 3; i++) await flush();

      expect(screen.getByText(/Cancelled 1 of 2 prompts; 1 could not be cancelled/)).toBeInTheDocument();
      // The one still running keeps its card and can be cancelled again.
      expect(useAppStore.getState().batchQueue.map((prompt) => prompt.status)).toEqual(['pending', 'generating']);
      expect(screen.getByRole('button', { name: /Cancel Batch/i })).toBeEnabled();
    });

    it('keeps the picture of a prompt that had finished when the batch was cancelled', async () => {
      let finished = false;
      window.electron.generation.getStatus = vi.fn(async (jobId: string) =>
        finished && jobId === 'job-a'
          ? { job_id: jobId, status: 'completed', progress: 100, result: { images: ['/outputs/a.png'], seed: 1 } }
          : { job_id: jobId, status: 'pending', progress: 0 },
      ) as unknown as typeof window.electron.generation.getStatus;
      window.electron.generation.cancel = vi.fn().mockResolvedValue({ success: true });
      await startBatch(['job-a', 'job-b']);
      finished = true;

      fireEvent.click(screen.getByRole('button', { name: /Cancel Batch/i }));
      for (let i = 0; i < 6; i++) await flush();

      expect(useAppStore.getState().batchQueue.map((prompt) => prompt.status)).toEqual(['completed', 'pending']);
      expect(useAppStore.getState().batchResults.map((result) => result.id)).toEqual(['job-a']);
      expect(screen.getByText('Batch cancelled (1 prompt). 1 had already finished.')).toBeInTheDocument();
    });
  });

  it('names the limit instead of sending more prompts than one batch takes', async () => {
    useAppStore.getState().appendBatchQueuePrompts(Array.from({ length: 501 }, (_, i) => `prompt ${i}`));
    render(<BatchPromptQueue />);

    fireEvent.click(await screen.findByRole('button', { name: /Start Batch/i }));

    expect(await screen.findByText('A batch can have at most 500 prompts; this queue has 501.')).toBeInTheDocument();
    expect(window.electron.generation.batch).not.toHaveBeenCalled();
  });

  it('sends the performance settings with a local batch', async () => {
    useAppStore.getState().updateAccelerationSettings({ quantization: 'off' });
    useAppStore.getState().appendBatchQueuePrompts(['a lighthouse']);
    window.electron.generation.batch = vi.fn().mockResolvedValue({ success: false, error: 'stop here' });
    render(<BatchPromptQueue />);
    fireEvent.click(await screen.findByRole('button', { name: /Start Batch/i }));

    await waitFor(() => expect(window.electron.generation.batch).toHaveBeenCalled());
    expect(vi.mocked(window.electron.generation.batch).mock.calls[0][0]).toMatchObject({
      acceleration_settings: { quantization: 'off' },
    });
  });

  it('keeps its settings when the panel is left', () => {
    const first = render(<BatchPromptQueue />);
    fireEvent.click(screen.getByRole('button', { name: /^Settings/ }));
    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'sd-1-5' } });
    first.unmount();

    render(<BatchPromptQueue />);
    fireEvent.click(screen.getByRole('button', { name: /^Settings/ }));
    expect(screen.getByLabelText('Model')).toHaveValue('sd-1-5');
  });

  it('says a Hugging Face account runs the batch there, with its model', async () => {
    const snapshot = await window.electron.accounts.list();
    const [account] = snapshot.accounts;
    window.electron.accounts.list = vi.fn().mockResolvedValue({
      ...snapshot,
      accounts: [
        {
          ...account,
          preferences: {
            ...account.preferences,
            imageGenerationProvider: 'huggingface',
            huggingFaceImageModel: 'black-forest-labs/FLUX.1-dev',
          },
          huggingFace: { tokenStored: true, keyLabel: null, lastValidatedAt: null },
        },
      ],
    });
    render(<BatchPromptQueue />);

    expect(await screen.findByText('Hugging Face Batch Route')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Settings/ }));
    expect(screen.getByText(/Hosted Hugging Face model: black-forest-labs\/FLUX.1-dev/)).toBeInTheDocument();
    expect(screen.queryByText('Runs on the local still-image stack.')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Model')).not.toBeInTheDocument();
  });

  describe('queue tools (#J14)', () => {
    beforeEach(() => {
      useAppStore.getState().clearBatchQueue();
    });

    function fillPrompts(values: string[]) {
      useAppStore.getState().appendBatchQueuePrompts(values);
    }

    it('renders Move as a real, named drag handle wired to dnd-kit', () => {
      fillPrompts(['a', 'b']);
      render(<BatchPromptQueue />);
      const grip = screen.getByRole('button', { name: 'Reorder prompt 1' });
      expect(grip).toHaveAttribute('aria-roledescription', 'sortable');
      expect(grip).toBeEnabled();
      expect(grip).toHaveTextContent('Move');
      expect(grip).toHaveClass('cursor-grab');
    });

    it('duplicates a card in place', () => {
      fillPrompts(['a', 'b']);
      render(<BatchPromptQueue />);
      fireEvent.click(screen.getByRole('button', { name: 'Duplicate prompt 1' }));
      expect(useAppStore.getState().batchQueue.map((card) => card.prompt)).toEqual(['a', 'a', 'b']);
    });

    it('clears the queue only after confirmation', async () => {
      fillPrompts(['a', 'b']);
      render(<BatchPromptQueue />);
      fireEvent.click(screen.getByRole('button', { name: /Clear All/i }));
      expect(useAppStore.getState().batchQueue).toHaveLength(2);
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Clear All' }));
      expect(useAppStore.getState().batchQueue.map((card) => card.prompt)).toEqual(['']);
    });

    it('imports prompts from a .txt file', async () => {
      render(<BatchPromptQueue />);
      const file = new File(['first prompt\n\nsecond prompt\n'], 'prompts.txt', { type: 'text/plain' });
      fireEvent.change(screen.getByTestId('batch-import-input'), { target: { files: [file] } });
      await waitFor(() => {
        expect(useAppStore.getState().batchQueue.map((card) => card.prompt)).toEqual(['first prompt', 'second prompt']);
      });
      expect(await screen.findByText('Imported 2 prompts from prompts.txt.')).toBeInTheDocument();
    });

    it('reports an unreadable import instead of failing silently', async () => {
      render(<BatchPromptQueue />);
      const file = new File(['{broken'], 'prompts.json', { type: 'application/json' });
      fireEvent.change(screen.getByTestId('batch-import-input'), { target: { files: [file] } });
      expect(await screen.findByText('The JSON file could not be parsed.')).toBeInTheDocument();
    });

    it('fixed seed strategy submits one batch with the seed', async () => {
      fillPrompts(['a', 'b']);
      useAppStore.getState().setBatchSeedStrategy({ mode: 'fixed', baseSeed: 77 });
      window.electron.generation.batch = vi.fn().mockResolvedValue({ success: true, jobIds: ['j1', 'j2'] });
      render(<BatchPromptQueue />);
      fireEvent.click(screen.getByRole('button', { name: /Start Batch/i }));
      await waitFor(() => expect(window.electron.generation.batch).toHaveBeenCalledTimes(1));
      expect(window.electron.generation.batch).toHaveBeenCalledWith(
        expect.objectContaining({ prompts: ['a', 'b'], seed: 77 }),
      );
      await waitFor(() => {
        expect(useAppStore.getState().batchQueue.map((card) => [card.jobId, card.seed])).toEqual([
          ['j1', 77],
          ['j2', 77],
        ]);
      });
    });

    it('increment seed strategy submits one batch with a consecutive seed per prompt', async () => {
      fillPrompts(['a', 'b', 'c']);
      useAppStore.getState().setBatchSeedStrategy({ mode: 'increment', baseSeed: 100 });
      window.electron.generation.batch = vi.fn().mockResolvedValue({ success: true, jobIds: ['j1', 'j2', 'j3'] });
      render(<BatchPromptQueue />);
      fireEvent.click(screen.getByRole('button', { name: /Start Batch/i }));
      await waitFor(() => expect(window.electron.generation.batch).toHaveBeenCalledTimes(1));
      expect(window.electron.generation.batch).toHaveBeenCalledWith(
        expect.objectContaining({ prompts: ['a', 'b', 'c'], seeds: [100, 101, 102] }),
      );
      await waitFor(() => {
        expect(useAppStore.getState().batchQueue.map((card) => [card.jobId, card.seed])).toEqual([
          ['j1', 100],
          ['j2', 101],
          ['j3', 102],
        ]);
      });
      expect(useAppStore.getState().batchJobs.at(-1)?.jobIds).toEqual(['j1', 'j2', 'j3']);
    });

    it('submits once when Start is clicked twice during the account lookup', async () => {
      fillPrompts(['a', 'b']);
      const pending: Array<() => void> = [];
      const releaseLookup = () => pending.splice(0).forEach((resolve) => resolve());
      const accounts = await window.electron.accounts.list();
      window.electron.accounts.list = vi.fn(
        () => new Promise((resolve) => { pending.push(() => resolve(accounts)); }),
      ) as typeof window.electron.accounts.list;
      window.electron.generation.batch = vi.fn().mockResolvedValue({ success: true, jobIds: ['j1', 'j2'] });
      render(<BatchPromptQueue />);

      const start = screen.getByRole('button', { name: /Start Batch/i });
      fireEvent.click(start);
      fireEvent.click(start);
      releaseLookup();

      await waitFor(() => expect(useAppStore.getState().activeBatchId).not.toBeNull());
      expect(window.electron.generation.batch).toHaveBeenCalledTimes(1);
    });

    it('reports an account lookup failure and lets the user start again', async () => {
      fillPrompts(['a']);
      window.electron.generation.batch = vi.fn().mockResolvedValue({ success: true, jobIds: ['j1'] });
      render(<BatchPromptQueue />);
      await waitFor(() => expect(window.electron.accounts.list).toHaveBeenCalled());
      vi.mocked(window.electron.accounts.list).mockRejectedValueOnce(new Error('The main process refused the call.'));

      fireEvent.click(screen.getByRole('button', { name: /Start Batch/i }));

      expect(await screen.findByText('The main process refused the call.')).toBeInTheDocument();
      expect(window.electron.generation.batch).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: /Start Batch/i })).toBeEnabled();
    });

    it('marks nothing as generating when the backend refuses the batch', async () => {
      fillPrompts(['a', 'b']);
      window.electron.generation.batch = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'Batch generation failed' });
      render(<BatchPromptQueue />);
      fireEvent.click(screen.getByRole('button', { name: /Start Batch/i }));
      expect(await screen.findByText('Batch generation failed')).toBeInTheDocument();
      expect(useAppStore.getState().batchQueue.map((card) => card.jobId)).toEqual([undefined, undefined]);
      expect(useAppStore.getState().activeBatchId).toBeNull();
    });

    it('random seed strategy keeps the single batch call and lets the backend draw seeds', async () => {
      fillPrompts(['a']);
      window.electron.generation.batch = vi.fn().mockResolvedValue({ success: true, jobIds: ['j1'] });
      render(<BatchPromptQueue />);
      fireEvent.click(screen.getByRole('button', { name: /Start Batch/i }));
      await waitFor(() => expect(window.electron.generation.batch).toHaveBeenCalledTimes(1));
      expect(vi.mocked(window.electron.generation.batch).mock.calls[0][0]).not.toHaveProperty('seed');
    });

    it('keeps a running batch and its cards when the panel is remounted', async () => {
      fillPrompts(['a']);
      window.electron.generation.batch = vi.fn().mockResolvedValue({ success: true, jobIds: ['j1'] });
      window.electron.generation.getStatus = vi.fn().mockResolvedValue({ job_id: 'j1', status: 'processing', progress: 5 });
      const { unmount } = render(<BatchPromptQueue />);
      fireEvent.click(screen.getByRole('button', { name: /Start Batch/i }));
      await waitFor(() => expect(useAppStore.getState().activeBatchId).not.toBeNull());
      unmount();

      render(<BatchPromptQueue />);
      expect(screen.getByRole('button', { name: /Cancel Batch/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reorder prompt 1' })).toBeDisabled();
    });
  });
});
