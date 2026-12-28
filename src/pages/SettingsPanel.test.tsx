import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';
import type { ModelRecord } from '@/types/model';
import {
  FILM_GRAIN_STORAGE_KEY,
  getFilmGrainMode,
  resetFilmGrainModeForTests,
} from '@/features/theme/filmGrainPreference';
import {
  applyBackendStatusEvent,
  resetBackendStatusErrorForTests,
} from '@/hooks/useBackendStatusError';

import { skippedHeadingLevels } from '../../tests/support/headingOrder';
import { SettingsPanel } from './SettingsPanel';

function makeModelRecord(overrides: Partial<ModelRecord> = {}): ModelRecord {
  return {
    id: 'flux-dev',
    name: 'FLUX.1 dev',
    artifact_type: 'checkpoint',
    capability: 'image',
    base_architecture: 'flux',
    source: 'huggingface',
    repo_id: 'black-forest-labs/FLUX.1-dev',
    revision: 'main',
    aux_repo_id: null,
    size: '23 GB',
    status: 'not_found',
    tier: 'verified',
    quality: 'pro',
    runtime: 'local',
    hardware_class: 'workstation',
    vram: '24 GB',
    description: 'Test image model.',
    license: 'flux-1-dev-non-commercial',
    gated: false,
    ...overrides,
  };
}

function installElectronMock() {
  useAppStore.setState({
    ...useAppStore.getInitialState(),
    systemInfo: {
      ...useAppStore.getInitialState().systemInfo,
      backendConnected: true,
    },
  });

  window.electron = {
    settings: {
      get: vi.fn().mockResolvedValue({
        theme: 'dark',
        defaultOutputPath: '',
        backendAutostart: true,
        notifyOnGenerationComplete: true,
        notifyOnGenerationFailed: true,
        notifyOnModelDownloads: true,
      }),
      update: vi.fn().mockResolvedValue({
        theme: 'dark',
        defaultOutputPath: '',
        backendAutostart: true,
        notifyOnGenerationComplete: true,
        notifyOnGenerationFailed: true,
        notifyOnModelDownloads: true,
      }),
    },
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
              promptEnhancementProvider: 'openrouter',
              openRouterModel: 'openai/gpt-4o-mini',
              imageGenerationProvider: 'openrouter',
              videoGenerationProvider: 'local',
              openRouterImageModel: 'google/gemini-2.5-flash-image',
              huggingFaceModel: '',
              huggingFaceImageModel: '',
              huggingFaceVideoModel: '',
              fallbackProvider: null,
            },
            openRouter: {
              apiKeyStored: true,
              keyLabel: 'Primary Key',
              lastValidatedAt: '2026-04-24T00:00:00.000Z',
            },
            huggingFace: {
              tokenStored: false,
              keyLabel: null,
              lastValidatedAt: null,
            },
          },
        ],
      }),
      update: vi.fn().mockImplementation(async () => ({
        activeAccountId: 'account-primary',
        accounts: [
          {
            id: 'account-primary',
            name: 'Primary',
            createdAt: '2026-04-24T00:00:00.000Z',
            updatedAt: '2026-04-24T00:00:00.000Z',
            preferences: {
              promptEnhancementProvider: 'openrouter',
              openRouterModel: 'openai/gpt-4o-mini',
              imageGenerationProvider: 'openrouter',
              videoGenerationProvider: 'local',
              openRouterImageModel: 'google/gemini-2.5-flash-image',
              huggingFaceModel: '',
              huggingFaceImageModel: '',
              huggingFaceVideoModel: '',
              fallbackProvider: null,
            },
            openRouter: {
              apiKeyStored: true,
              keyLabel: 'Primary Key',
              lastValidatedAt: '2026-04-24T00:00:00.000Z',
            },
            huggingFace: {
              tokenStored: false,
              keyLabel: null,
              lastValidatedAt: null,
            },
          },
        ],
      })),
      create: vi.fn(),
      delete: vi.fn(),
      setActive: vi.fn(),
      setOpenRouterApiKey: vi.fn(),
      clearOpenRouterApiKey: vi.fn(),
      setHuggingFaceToken: vi.fn(),
      clearHuggingFaceToken: vi.fn(),
    },
    openrouter: {
      getKeyInfo: vi.fn().mockResolvedValue({
        success: true,
        keyInfo: {
          label: 'Primary Key',
          limit: 25,
          limitRemaining: 18.5,
          usage: 6.5,
          usageDaily: 1.2,
          usageWeekly: 3.1,
          usageMonthly: 6.5,
          byokUsage: 0.4,
          includeByokInLimit: false,
          isFreeTier: false,
          expiresAt: '2027-12-31T23:59:59Z',
        },
      }),
      listModels: vi.fn().mockResolvedValue({ success: true, models: [] }),
      listImageModels: vi.fn().mockResolvedValue({ success: true, models: [] }),
      testConnection: vi.fn().mockResolvedValue({
        success: true,
        keyInfo: {
          label: 'Primary Key',
          limit: 25,
          limitRemaining: 18.5,
          usage: 6.5,
          usageDaily: 1.2,
          usageWeekly: 3.1,
          usageMonthly: 6.5,
          byokUsage: 0.4,
          includeByokInLimit: false,
          isFreeTier: false,
          expiresAt: '2027-12-31T23:59:59Z',
        },
      }),
    },
    dialog: {
      selectFolder: vi.fn().mockResolvedValue(null),
      saveFile: vi.fn().mockResolvedValue(null),
    },
    app: {
      getPath: vi.fn().mockResolvedValue('C:/Users/User/AppData/Roaming/VisionStudio'),
    },
    assets: {
      clearCache: vi.fn().mockResolvedValue({ success: true }),
    },
    backend: {
      start: vi.fn().mockResolvedValue({ success: true }),
      getStatus: vi.fn().mockResolvedValue({ running: true, bundled: true }),
    },
    system: {
      getInfo: vi.fn().mockResolvedValue({
        gpu_available: true,
        gpu_name: 'NVIDIA RTX',
        gpu_vram: '12 GB',
        cuda_version: '12.4',
        comfyui_connected: true,
        models_count: 3,
        backendConnected: true,
      }),
    },
    models: {
      list: vi.fn().mockResolvedValue([]),
      download: vi.fn().mockResolvedValue({
        model_id: 'flux-dev',
        status: 'downloading',
        progress: 0,
        speed: 0,
        eta: null,
        total_bytes: 0,
        error: null,
        gate_url: null,
      }),
      downloadPause: vi.fn(),
      downloadResume: vi.fn(),
      downloadCancel: vi.fn(),
      downloadsList: vi.fn().mockResolvedValue([]),
      subscribeDownloads: vi.fn().mockResolvedValue([]),
      getStatus: vi.fn().mockResolvedValue(null),
      delete: vi.fn().mockResolvedValue({ success: true }),
    },
    notifications: {
      notify: vi.fn().mockResolvedValue({ success: true }),
    },
  } as unknown as typeof window.electron;
}

describe('SettingsPanel', () => {
  beforeEach(() => {
    installElectronMock();
  });

  afterEach(cleanup);

  it('shows live OpenRouter key usage data for the active account', async () => {
    render(<SettingsPanel />);

    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    expect(await screen.findByText('Key Usage')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Credit Remaining')).toBeInTheDocument();
      expect(screen.getByText('$18.50 / $25.00')).toBeInTheDocument();
      expect(screen.getByText('$6.50')).toBeInTheDocument();
      expect(screen.getByText('$0.40')).toBeInTheDocument();
    });
  });

  it('drops a late OpenRouter reply for an account that is no longer active', async () => {
    const listed = await window.electron.accounts.list();
    const primary = listed.accounts[0];
    const second = { ...primary, id: 'account-second', name: 'Second' };
    vi.mocked(window.electron.accounts.list).mockResolvedValue({
      activeAccountId: primary.id,
      accounts: [primary, second],
    });
    vi.mocked(window.electron.accounts.setActive).mockResolvedValue({
      activeAccountId: second.id,
      accounts: [primary, second],
    });
    type KeyInfoResult = Awaited<ReturnType<typeof window.electron.openrouter.getKeyInfo>>;
    const keyInfo = (limit: number, limitRemaining: number): KeyInfoResult => ({
      success: true,
      keyInfo: {
        label: 'Key', limit, limitRemaining, usage: 0, usageDaily: 0, usageWeekly: 0,
        usageMonthly: 0, byokUsage: 0, includeByokInLimit: false, isFreeTier: false, expiresAt: null,
      },
    });
    let resolvePrimary: (value: KeyInfoResult) => void = () => undefined;
    vi.mocked(window.electron.openrouter.getKeyInfo).mockImplementation((accountId?: string) =>
      accountId === primary.id
        ? new Promise<KeyInfoResult>((resolve) => { resolvePrimary = resolve; })
        : Promise.resolve(keyInfo(10, 4)),
    );

    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));
    const accountSelect = await screen.findByRole('combobox', { name: 'Active user account' });
    await waitFor(() => expect(window.electron.openrouter.getKeyInfo).toHaveBeenCalledWith(primary.id));

    fireEvent.change(accountSelect, { target: { value: second.id } });
    expect(await screen.findByText('$4.00 / $10.00')).toBeInTheDocument();

    await act(async () => resolvePrimary(keyInfo(25, 18.5)));

    expect(screen.getByText('$4.00 / $10.00')).toBeInTheDocument();
    expect(screen.queryByText('$18.50 / $25.00')).not.toBeInTheDocument();
  });

  it('says what AI Director sends when prompt assist runs on a cloud route', async () => {
    // generation.ts passes the retrieved context to OpenRouter / Hugging Face
    // prompt enhancement, so "nothing leaves your machine" was false there.
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    expect(await screen.findByText(/retrieved excerpts are sent to that provider/i)).toBeInTheDocument();
    expect(screen.queryByText(/nothing leaves your machine/i)).toBeNull();
  });

  it('exposes the Performance acceleration panel', async () => {
    render(<SettingsPanel />);

    fireEvent.click(screen.getByRole('button', { name: /^Performance$/ }));

    // The dedicated panel renders its tri-state optimization controls.
    expect(await screen.findByText('Compile')).toBeInTheDocument();
    expect(screen.getByText('Quantization')).toBeInTheDocument();
    expect(screen.getByLabelText('Master Enable')).toBeInTheDocument();
  });

  it('names the cache folder without raw markdown backticks', async () => {
    render(<SettingsPanel />);

    const note = await screen.findByText(/App cache folder/);
    expect(note).toHaveTextContent('/outputs');
    expect(note.textContent).not.toContain('`');
  });

  // "Using app data /outputs" was a sentence typed into the field as its value,
  // set in the mono data face. The default is a sans placeholder; only a real
  // path is data.
  it('shows the default output folder as a placeholder, not a mono value', async () => {
    render(<SettingsPanel />);

    const field = await screen.findByLabelText('Default Output Location');
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('placeholder', 'The app data outputs folder');
    expect(field).toHaveClass('recessed-well');
    expect(field).not.toHaveClass('data-mono');
  });

  it('sets a chosen output folder in the data face', async () => {
    vi.mocked(window.electron!.settings.get).mockResolvedValue({
      theme: 'dark',
      defaultOutputPath: 'D:/Renders',
      backendAutostart: true,
      notifyOnGenerationComplete: true,
      notifyOnGenerationFailed: true,
      notifyOnModelDownloads: true,
    } as never);
    render(<SettingsPanel />);

    const field = await screen.findByDisplayValue('D:/Renders');
    expect(field).toHaveClass('data-mono');
  });

  // A bar needs a capacity to fill against, and there is none here: the old one
  // read as full from 13 assets on.
  it('states how many assets are tracked, with no bar beside it', async () => {
    useAppStore.setState({
      assetLibrary: [{ id: 'asset-1' }, { id: 'asset-2' }],
    } as never);
    render(<SettingsPanel />);

    expect(await screen.findByText('2 tracked assets')).toBeInTheDocument();
    expect(screen.queryByTestId('storage-usage-fill')).not.toBeInTheDocument();
  });

  // A confirmed state beside "GPU not detected" would say the opposite of the
  // label it sits next to, so the card reads as a warning: LED and status word.
  it('marks an undetected GPU as a warning, not as ready', async () => {
    useAppStore.setState({
      systemInfo: { ...useAppStore.getState().systemInfo, gpuAvailable: false, gpuName: '' },
    });
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    const card = (await screen.findByText('GPU not detected')).closest('.raised-panel') as HTMLElement;
    expect(within(card).getByText('No GPU')).toHaveClass('text-status-warning');
    expect(within(card).queryByText('GPU ready')).toBeNull();
    expect(card.querySelector('span[aria-hidden="true"][style]')).not.toBeNull();
    expect(card.querySelector('svg')).toBeNull();
  });

  it('marks a detected GPU as ready', async () => {
    useAppStore.setState({
      systemInfo: {
        ...useAppStore.getState().systemInfo,
        gpuAvailable: true,
        gpuName: 'RTX 4090',
      },
    });
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    const card = (await screen.findByText('RTX 4090')).closest('.raised-panel') as HTMLElement;
    expect(within(card).getByText('GPU ready')).toHaveClass('text-status-success');
    expect(within(card).queryByText('No GPU')).toBeNull();
    expect(card.querySelector('svg')).toBeNull();
  });

  it('switches sections from a word-only segment nav', async () => {
    render(<SettingsPanel />);
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    const general = within(nav).getByRole('button', { name: 'General' });
    expect(general).toHaveAttribute('aria-current', 'page');
    expect(general).toHaveClass('vs-segment', 'selected-cap');
    expect(nav.querySelector('svg')).toBeNull();

    fireEvent.click(within(nav).getByRole('button', { name: 'Appearance' }));
    expect(within(nav).getByRole('button', { name: 'Appearance' })).toHaveAttribute('aria-current', 'page');
    expect(general).not.toHaveClass('selected-cap');
  });

  it('routes each account choice through a segment row with the reason a route is off', async () => {
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    const video = await screen.findByRole('group', { name: 'Motion / Video Provider' });
    expect(within(video).getByRole('button', { name: 'Local' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(video).getByRole('button', { name: 'OpenRouter' })).toBeDisabled();
    expect(within(video).getByRole('button', { name: 'Local' })).toHaveClass('vs-segment');
    expect(screen.getAllByText(/OpenRouter does not offer video generation/).length).toBeGreaterThan(0);
  });

  it('keeps an unbroken heading order on AI & Models', async () => {
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    await screen.findByText('Key Usage');
    expect(skippedHeadingLevels()).toEqual([]);
  });

  // With no backend the tab adds an offline card beside the system card. The
  // two are siblings, so they sit at one level and the outline still holds.
  it('keeps the offline card at the level of the system card beside it', async () => {
    useAppStore.setState({
      systemInfo: {
        ...useAppStore.getState().systemInfo,
        backendConnected: false,
        gpuAvailable: false,
        gpuName: '',
      },
    });
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    await screen.findByText('Key Usage');
    const levels = ['GPU not detected', 'AI Backend Offline'].map(
      (name) => screen.getByRole('heading', { name }).tagName,
    );
    expect(levels).toEqual(['H3', 'H3']);
    expect(skippedHeadingLevels()).toEqual([]);
  });

  // The guide is a Settings tab, so it sits under the Settings h1 like every
  // other tab. Its own h1 gave the page two top-level headings.
  it('nests the User Guide under the single Settings h1', async () => {
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /User Guide/i }));

    await screen.findByRole('heading', { name: 'User Guide' });
    expect(document.querySelectorAll('h1')).toHaveLength(1);
    expect(skippedHeadingLevels()).toEqual([]);
  });

  // Tab -> the title that tab shows. Found by name, because the outgoing tab
  // stays mounted while it animates out and its title would match "any h2".
  it.each([
    ['General', 'General Settings'],
    ['AI & Models', 'AI & Models'],
    ['Performance', 'Performance'],
    ['Appearance', 'Appearance'],
    ['Notifications', 'Notifications'],
    ['User Guide', 'User Guide'],
    ['About', 'Vision Studio'],
  ])('titles the %s tab with the shared page-title treatment', async (tab, title) => {
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${tab}`) }));

    const heading = await screen.findByRole('heading', { level: 2, name: title });
    expect(heading).toHaveClass('type-title');
  });

  // The 70ch cap is for Settings descriptions. About sets its own measures,
  // and under the cap each licence entry (12px type) broke onto two lines.
  it('caps the measure of Settings copy but leaves About to its own', async () => {
    render(<SettingsPanel />);

    const general = (await screen.findByText(/Changing the output folder/)).closest('.max-w-2xl');
    expect(general?.className).toContain('[&_p]:max-w-[70ch]');

    fireEvent.click(screen.getByRole('button', { name: /^About/ }));
    const about = (await screen.findByTestId('settings-about')).closest('.max-w-2xl');
    expect(about).not.toBeNull();
    expect(about?.className).not.toContain('[&_p]:max-w-[70ch]');
  });

  it('links model management to the Foundry', async () => {
    // Model discovery/download/management moved to the Foundry; Settings now shows a
    // count summary plus a button that navigates to the Foundry tab.
    useAppStore.setState({
      availableModels: [makeModelRecord({ status: 'ready' })],
      activeTab: 'generate',
    });

    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    const manageButton = await screen.findByRole(
      'button',
      { name: /manage in foundry/i },
      { timeout: 15000 },
    );
    fireEvent.click(manageButton);
    expect(useAppStore.getState().activeTab).toBe('foundry');
  });

  // K4: autoSave was a setting nothing read; the toggle promised behaviour the
  // app does not have, so it is gone end to end.
  it('offers no Auto Save toggle', async () => {
    render(<SettingsPanel />);
    expect(await screen.findByRole('switch', { name: 'Toggle backend autostart' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: /auto save/i })).toBeNull();
    expect(screen.queryByText('Auto Save')).toBeNull();
  });

  it('shows no pre-release badge beside a stable version', () => {
    render(<SettingsPanel />);
    expect(screen.queryByText(/Beta Release/)).toBeNull();
    expect(screen.queryByTestId('release-channel')).toBeNull();
  });

  it('labels the BYOK secret fields so assistive tech can name them', async () => {
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    expect(await screen.findByLabelText('OpenRouter API Key')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('HuggingFace Inference Token')).toHaveAttribute('type', 'password');
  });

  it('describes tagging as prompt-based rather than image analysis', async () => {
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    const group = await screen.findByRole('radiogroup', { name: 'Prompt-Based Tagging' });
    expect(group).toHaveAccessibleDescription(/Images themselves are not analyzed/);
    expect(screen.queryByText('AI Tagging Mode')).toBeNull();
    expect(screen.getByRole('radio', { name: /On Demand/ })).toBeInTheDocument();
  });

  it('explains when semantic retrieval is unavailable in this build', async () => {
    (window.electron as unknown as { director: unknown }).director = {
      syncCorpus: vi.fn(),
      clearIndex: vi.fn(),
      indexStats: vi.fn().mockResolvedValue({ count: 3, mode: 'lexical' }),
    };
    useAppStore.setState({
      systemInfo: {
        ...useAppStore.getState().systemInfo,
        availability: { semanticRetrieval: { available: false, reason: 'The embedding model is not bundled.' } },
      },
    });
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    expect(await screen.findByTestId('semantic-unavailable')).toHaveTextContent(
      'Semantic matching is unavailable: The embedding model is not bundled.',
    );
    expect(await screen.findByText(/3 indexed \(\s*keyword match\)/)).toBeInTheDocument();
  });

  it('marks the active theme and previews the themes with fixed swatch tokens', async () => {
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /^Appearance/ }));

    const group = await screen.findByRole('group', { name: 'Theme' });
    const dark = screen.getByRole('button', { name: /dark/i, pressed: true });
    expect(group).toContainElement(dark);
    expect(screen.getByRole('button', { name: /light/i })).toHaveAttribute('aria-pressed', 'false');
    expect(group.innerHTML).not.toMatch(/#[0-9a-f]{3,6}/i);
    expect(group.querySelector('.bg-swatch-light')).not.toBeNull();
  });

  it('counts only the models that are on disk as installed', async () => {
    useAppStore.setState({
      availableModels: [
        { id: 'a', status: 'ready' },
        { id: 'b', status: 'not_found' },
        { id: 'c', status: 'not_found' },
      ],
    } as never);
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));

    expect(await screen.findByText('1 model installed')).toBeInTheDocument();
  });

  describe('film grain preference', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      resetFilmGrainModeForTests();
    });

    it('switches the grain mode and persists it', async () => {
      const values = new Map<string, string>();
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
        removeItem: (key: string) => void values.delete(key),
      });
      resetFilmGrainModeForTests();
      render(<SettingsPanel />);
      fireEvent.click(screen.getByRole('button', { name: /^Appearance/ }));

      const group = await screen.findByRole('group', { name: 'Film Grain' });
      expect(group).toBeInTheDocument();
      // Grain ships off; the user opts in.
      expect(screen.getByRole('button', { name: /^Off/, pressed: true })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /^Animated/ }));
      expect(getFilmGrainMode()).toBe('animated');
      expect(values.get(FILM_GRAIN_STORAGE_KEY)).toBe('animated');
      expect(screen.getByRole('button', { name: /^Animated/ })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.queryByRole('status')).toBeNull();
    });

    it('says so when the choice cannot be saved for the next launch', async () => {
      vi.stubGlobal('localStorage', {
        getItem: () => null,
        setItem: () => {
          throw new Error('denied');
        },
      });
      resetFilmGrainModeForTests();
      render(<SettingsPanel />);
      fireEvent.click(screen.getByRole('button', { name: /^Appearance/ }));
      fireEvent.click(await screen.findByRole('button', { name: /^Static/ }));

      expect(getFilmGrainMode()).toBe('static');
      expect(screen.getByRole('status')).toHaveTextContent(/could not be saved/);
    });
  });

  it('shows the reason the backend reported for going down on the offline card', async () => {
    useAppStore.setState({
      systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: false },
    });
    render(<SettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));
    await screen.findByRole('heading', { name: 'AI Backend Offline' });
    expect(screen.queryByTestId('backend-status-error')).toBeNull();

    act(() => applyBackendStatusEvent({ running: false, error: 'Port 8000 is in use by another application' }));
    expect(screen.getByTestId('backend-status-error')).toHaveTextContent(
      'Port 8000 is in use by another application',
    );
    resetBackendStatusErrorForTests();
  });

  describe('error handling', () => {
    it('shows a banner and re-reads stored settings when settings:update throws', async () => {
      (window.electron.settings.update as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('backend restart failed'),
      );
      render(<SettingsPanel />);
      await waitFor(() => expect(window.electron.settings.get).toHaveBeenCalled());
      const getCalls = (window.electron.settings.get as ReturnType<typeof vi.fn>).mock.calls.length;

      fireEvent.click(screen.getByRole('switch', { name: 'Toggle backend autostart' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Settings were not saved: backend restart failed',
      );
      expect((window.electron.settings.get as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(getCalls);
    });

    it('reports AI Director index failures and clears the busy state', async () => {
      (window.electron as unknown as { director: unknown }).director = {
        syncCorpus: vi.fn().mockRejectedValue(new Error('embedder offline')),
        clearIndex: vi.fn(),
        indexStats: vi.fn().mockResolvedValue({ count: 0, mode: 'lexical' }),
      };
      render(<SettingsPanel />);
      fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));
      fireEvent.click(await screen.findByRole('button', { name: 'Rebuild index' }));

      expect(await screen.findByText('Index rebuild failed: embedder offline')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Rebuild index' })).toBeEnabled();
    });

    it('reports the index failures the bridge answers with', async () => {
      (window.electron as unknown as { director: unknown }).director = {
        syncCorpus: vi.fn().mockResolvedValue({ ingested: 0, skipped: 0, total: 0, error: 'backend offline' }),
        clearIndex: vi.fn().mockResolvedValue({ success: false, error: 'index is locked' }),
        indexStats: vi.fn().mockResolvedValue({ count: 0, mode: 'lexical' }),
      };
      render(<SettingsPanel />);
      fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));
      fireEvent.click(await screen.findByRole('button', { name: 'Rebuild index' }));
      expect(await screen.findByText('Index rebuild failed: backend offline')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Clear index' }));
      expect(await screen.findByText('Clearing the index failed: index is locked')).toBeInTheDocument();
    });

    it('reports a failed cache clear and closes the confirm', async () => {
      (window.electron.assets.clearCache as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('EBUSY: file in use'),
      );
      render(<SettingsPanel />);
      fireEvent.click(await screen.findByRole('button', { name: 'Clear Cache' }));
      const dialog = await screen.findByRole('dialog', { name: 'Clear Cache' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Clear Cache' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('The cache was not cleared: EBUSY: file in use');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('reports a folder picker failure instead of rejecting silently', async () => {
      (window.electron.dialog.selectFolder as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('dialog unavailable'),
      );
      render(<SettingsPanel />);
      fireEvent.click(await screen.findByRole('button', { name: 'Browse' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'The folder picker could not be opened: dialog unavailable',
      );
    });

    it('reports a failed account creation inside the accounts card', async () => {
      (window.electron.accounts.create as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('secure storage locked'),
      );
      render(<SettingsPanel />);
      fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));
      fireEvent.click(await screen.findByRole('button', { name: 'New Account' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'The account was not created: secure storage locked',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss account error' }));
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('releases the Verify spinner and reports when the connection test throws', async () => {
      (window.electron.openrouter.testConnection as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('network down'),
      );
      render(<SettingsPanel />);
      fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));
      fireEvent.click(await screen.findByRole('button', { name: 'Verify' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('OpenRouter connection failed: network down');
      expect(screen.getByRole('button', { name: 'Verify' })).toBeEnabled();
    });

    it('reverts the over-budget auto-route tick when it is not saved', async () => {
      render(<SettingsPanel />);
      fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));
      const checkbox = await screen.findByRole('checkbox', { name: /Auto-route over-budget/ });
      expect(checkbox).not.toBeChecked();

      (window.electron.settings.update as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('disk full'));
      fireEvent.click(checkbox);

      expect(await screen.findByRole('alert')).toHaveTextContent('The over-budget policy was not saved: disk full');
      expect(checkbox).not.toBeChecked();
    });

    it('surfaces a settings load failure on mount', async () => {
      (window.electron.settings.get as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('corrupt settings.json'));
      render(<SettingsPanel />);

      expect(await screen.findByText('Saved settings could not be loaded: corrupt settings.json')).toBeInTheDocument();
    });

    describe('Start Backend', () => {
      beforeEach(() => {
        useAppStore.setState({
          systemInfo: { ...useAppStore.getState().systemInfo, backendConnected: false },
        });
      });

      it('shows the start error instead of ignoring it', async () => {
        (window.electron.backend.start as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
          success: false,
          error: 'python not found',
        });
        render(<SettingsPanel />);
        fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));
        fireEvent.click(await screen.findByRole('button', { name: 'Start Backend' }));

        expect(await screen.findByText('python not found')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Start Backend' })).toBeEnabled();
      });

      it('polls status until the backend answers, then refreshes system info', async () => {
        const getStatus = window.electron.backend.getStatus as ReturnType<typeof vi.fn>;
        getStatus
          .mockResolvedValueOnce({ running: false, bundled: true })
          .mockResolvedValue({ running: true, bundled: true });
        render(<SettingsPanel />);
        fireEvent.click(screen.getByRole('button', { name: /AI & Models/i }));
        fireEvent.click(await screen.findByRole('button', { name: 'Start Backend' }));

        expect(screen.getByRole('button', { name: /starting backend/i })).toBeDisabled();
        await waitFor(() => expect(useAppStore.getState().systemInfo.backendConnected).toBe(true));
        expect(getStatus.mock.calls.length).toBeGreaterThanOrEqual(2);
      });
    });
  });
});

/**
 * The renderer is loaded outside Electron in two places that matter: the
 * `vite preview` bundle the performance suite measures, and the dev server used
 * for headless design review. There is no preload there, so `window.electron`
 * is undefined despite `src/types/electron.d.ts:509` declaring it required.
 *
 * This panel's mount effects called `window.electron.settings.get()` and
 * `window.electron.accounts.list()` with no guard, so it threw
 * "Cannot read properties of undefined (reading 'settings')" before first paint
 * and rendered its ErrorBoundary instead - measured as the single pageerror in
 * a browser run, and the reason tests/e2e/performance/performance.spec.ts had
 * to exclude `settings` from its panel matrix.
 */
describe('SettingsPanel outside Electron', () => {
  const original = Reflect.getOwnPropertyDescriptor(window, 'electron');

  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    Reflect.deleteProperty(window, 'electron');
  });

  afterEach(() => {
    cleanup();
    if (original) {
      Object.defineProperty(window, 'electron', original);
    } else {
      Reflect.deleteProperty(window, 'electron');
    }
  });

  it('mounts without throwing when the preload bridge is absent', () => {
    expect(() => render(<SettingsPanel />)).not.toThrow();
  });

  it('renders the panel surface rather than an error boundary', async () => {
    render(<SettingsPanel />);

    await waitFor(() => {
      expect(screen.getByTestId('settings-panel')).toBeInTheDocument();
    });
  });

  it('raises no unhandled rejection from its mount effects', async () => {
    const rejections: unknown[] = [];
    const onRejection = (event: PromiseRejectionEvent) => {
      rejections.push(event.reason);
      event.preventDefault();
    };
    window.addEventListener('unhandledrejection', onRejection);

    try {
      render(<SettingsPanel />);
      // Let every mount effect's promise chain settle.
      await new Promise((resolve) => setTimeout(resolve, 0));
      await waitFor(() => {
        expect(screen.getByTestId('settings-panel')).toBeInTheDocument();
      });
      expect(rejections).toEqual([]);
    } finally {
      window.removeEventListener('unhandledrejection', onRejection);
    }
  });
});
