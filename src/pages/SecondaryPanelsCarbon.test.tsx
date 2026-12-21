import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';

import { skippedHeadingLevels } from '../../tests/support/headingOrder';
import { AssetsPanel } from './AssetsPanel';
import { BatchPromptQueue } from './BatchPanel';
import { SettingsPanel } from './SettingsPanel';
import { TemplatesPanel } from './TemplatesPanel';

const legacyPrimarySelector = [
  '.text-red-primary',
  '.bg-red-aura',
  '.border-red-primary',
  '.ring-red-primary',
  '.glow-red',
  '.glow-red-subtle',
  '.shadow-red-glow',
].join(', ');

function mockElectron() {
  window.electron = {
    settings: {
      get: vi.fn().mockResolvedValue({
        theme: 'dark',
        autoSave: true,
        defaultOutputPath: '',
        backendAutostart: true,
        notifyOnGenerationComplete: true,
        notifyOnGenerationFailed: true,
        notifyOnModelDownloads: true,
      }),
      update: vi.fn().mockImplementation(async (patch) => ({
        theme: 'dark',
        autoSave: true,
        defaultOutputPath: '',
        backendAutostart: true,
        notifyOnGenerationComplete: true,
        notifyOnGenerationFailed: true,
        notifyOnModelDownloads: true,
        ...patch,
      })),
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
    openrouter: {
      getKeyInfo: vi.fn().mockResolvedValue({ success: false }),
      listModels: vi.fn().mockResolvedValue({ success: true, models: [] }),
      listImageModels: vi.fn().mockResolvedValue({ success: true, models: [] }),
      testConnection: vi.fn().mockResolvedValue({ success: false }),
    },
    dialog: {
      selectFolder: vi.fn().mockResolvedValue(null),
      saveFile: vi.fn().mockResolvedValue(null),
    },
    assets: {
      export: vi.fn().mockResolvedValue(undefined),
      exportMany: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue({ success: true }),
      clearCache: vi.fn().mockResolvedValue({ success: true }),
    },
    app: {
      openPath: vi.fn().mockResolvedValue(undefined),
      getPath: vi.fn().mockResolvedValue('/tmp/vision-studio'),
    },
    generation: {
      batch: vi.fn().mockResolvedValue({ success: false }),
      getStatus: vi.fn().mockResolvedValue({ status: 'pending', progress: 0 }),
      cancel: vi.fn().mockResolvedValue(undefined),
    },
    models: {
      list: vi.fn().mockResolvedValue([]),
      getStatus: vi.fn().mockResolvedValue(null),
      download: vi.fn().mockResolvedValue({ success: false }),
      delete: vi.fn().mockResolvedValue({ success: true }),
    },
    backend: {
      start: vi.fn().mockResolvedValue({ success: true }),
    },
    system: {
      getInfo: vi.fn().mockResolvedValue({
        gpu_available: true,
        gpu_name: 'NVIDIA RTX',
        gpu_vram: '12 GB',
        cuda_version: '12.4',
        comfyui_connected: false,
        models_count: 0,
        backendConnected: true,
      }),
    },
    notifications: {
      notify: vi.fn().mockResolvedValue(undefined),
    },
  } as unknown as typeof window.electron;
}

describe('Carbon Pro secondary panels', () => {
  beforeEach(() => {
    mockElectron();
    useAppStore.setState({
      ...useAppStore.getInitialState(),
      systemInfo: {
        gpuAvailable: true,
        gpuName: 'NVIDIA RTX',
        gpuVram: '12 GB',
        cudaVersion: '12.4',
        comfyuiConnected: false,
        modelsCount: 0,
        backendConnected: true,
      },
    });
  });

  afterEach(cleanup);

  it('renders Assets idle controls with accent focus and no legacy primary red', () => {
    const { container } = render(<AssetsPanel />);

    expect(screen.getByPlaceholderText('Search assets')).toHaveClass('focus:border-accent-primary');
    expect(container.querySelector(legacyPrimarySelector)).not.toBeInTheDocument();
  });

  it('renders Batch idle controls with accent selection and no legacy primary red', () => {
    useAppStore.setState({
      batchResults: [
        {
          id: 'r1',
          batchId: 'b1',
          promptIndex: 0,
          prompt: 'p',
          imagePath: 'http://localhost/r1.png',
          seed: 1,
          generationTime: 1,
          params: {},
          createdAt: new Date(),
          isFavorite: false,
        },
      ],
    });
    const { container } = render(<BatchPromptQueue />);

    expect(screen.getByRole('button', { name: 'Grid view' })).toHaveClass('vs-segment', 'selected-cap');
    const sort = screen.getByRole('combobox', { name: 'Sort results' });
    expect(sort).toHaveDisplayValue('Newest');
    expect(sort).toHaveClass('focus:border-accent-primary');
    expect(container.querySelector(legacyPrimarySelector)).not.toBeInTheDocument();
  });

  it('renders Templates idle controls with accent selection and no legacy primary red', () => {
    const { container } = render(<TemplatesPanel />);

    // Search now lives in a recessed slot with a chrome focus-within ring on the
    // wrapper; the input itself is borderless. Assert it renders.
    expect(screen.getByPlaceholderText('Search templates')).toBeInTheDocument();
    // The active category renders as the shared selected segment, never a
    // legacy red primary fill.
    const allTemplates = screen.getByRole('button', { name: 'All' });
    expect(allTemplates).toHaveAttribute('aria-pressed', 'true');
    expect(allTemplates).toHaveClass('vs-segment', 'selected-cap');
    expect(container.querySelector(legacyPrimarySelector)).not.toBeInTheDocument();
  });

  // One accent: a selected category lights in chrome like every other pad. A
  // private hue per category put violet, pink and teal text on the faceplate.
  it('selects a Templates category in chrome, not a category hue', () => {
    render(<TemplatesPanel />);

    const pad = screen.getByRole('button', { name: /YouTube/i });
    fireEvent.click(pad);

    expect(pad).toHaveAttribute('aria-pressed', 'true');
    expect(pad).toHaveClass('selected-cap', 'text-accent-primary');
    // No private per-category hue painted inline.
    expect(pad.style.color).toBe('');
  });

  // The status lamp once read READY unconditionally beside an invented
  // serial. It reports what the deck holds: the template count in view, and
  // No match when the search leaves none.
  it('drives the Templates status from what is loaded', () => {
    render(<TemplatesPanel />);

    expect(screen.queryByText('MOD - TEMPLATES - 01')).not.toBeInTheDocument();
    expect(screen.getByText(/^\d+ templates?$/)).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search templates' }), {
      target: { value: 'zzz no template has this name' },
    });

    expect(screen.getByText('No match')).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ templates?$/)).not.toBeInTheDocument();
  });

  it('keeps an unbroken heading order on Templates', () => {
    render(<TemplatesPanel />);

    expect(screen.getAllByRole('heading').length).toBeGreaterThan(1);
    expect(skippedHeadingLevels()).toEqual([]);
  });

  // The compact rows are a second rendering of the same templates, with a
  // heading element of their own.
  it('keeps an unbroken heading order on Templates in the compact view', () => {
    render(<TemplatesPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Compact view' }));

    expect(screen.getAllByRole('heading').length).toBeGreaterThan(1);
    expect(skippedHeadingLevels()).toEqual([]);
  });

  it('renders Settings idle controls with accent selection and no legacy primary red', async () => {
    const { container } = render(<SettingsPanel />);

    const general = within(screen.getByRole('navigation', { name: 'Settings sections' })).getByRole('button', {
      name: 'General',
    });
    expect(general).toHaveClass('vs-segment', 'selected-cap');
    expect(general).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('switch', { name: 'Toggle backend autostart' })).toHaveClass('bg-accent-primary');
    expect(container.querySelector(legacyPrimarySelector)).not.toBeInTheDocument();
  });
});
