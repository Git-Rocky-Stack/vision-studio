import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';
import type { ElectronAPI } from '@/types/electron';

import { buildDefaultGenerationDraft, PromptStudioPanel } from './PromptStudioPanel';
import { toLocalPromptEnhanceResult } from '../../../shared/localPromptEnhance';

/**
 * The Local route answers with the backend's bare `{ mode, prompt, variations }`
 * body. The mocks run that real shape through the same mapper the
 * generation:enhance-prompt handler uses, rather than hand-injecting
 * `success: true` and hiding a contract break.
 */
function localEnhanceReply(body: { mode: string; prompt: string; variations: string[] }) {
  return toLocalPromptEnhanceResult(body);
}

function resetStore() {
  useAppStore.setState(useAppStore.getInitialState());
}

function installElectronMock() {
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
    generation: {
      enhancePrompt: vi.fn().mockResolvedValue(
        localEnhanceReply({ mode: 'clarify', prompt: 'enhanced prompt from service', variations: [] }),
      ),
      suggestNegativePrompt: vi.fn().mockResolvedValue({
        success: true,
        negativePrompt: 'blurry, low quality',
        suggestions: ['blurry', 'low quality'],
        source: 'heuristic',
      }),
    },
  } as unknown as ElectronAPI;
}

describe('PromptStudioPanel', () => {
  beforeEach(() => {
    resetStore();
    installElectronMock();
  });

  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(window, 'electron');
  });

  it('renders all three collapsible sections and the prompt route summary', async () => {
    render(<PromptStudioPanel />);

    expect(screen.getByText('Prompt Editor')).toBeInTheDocument();
    expect(screen.getByText('Enhancement')).toBeInTheDocument();
    expect(screen.getByText('Templates')).toBeInTheDocument();
    expect(await screen.findByText('Local Prompt Tools')).toBeInTheDocument();
  });

  // The route chip names where prompt tools run, in words. It used to lead
  // with a decorative CPU or cloud tile; the label and the caption say it.
  it('names the local route in words, with no icon', async () => {
    render(<PromptStudioPanel />);

    const chip = (await screen.findByText('Local Prompt Tools')).closest('.recessed-well');
    expect(chip).toHaveTextContent('Prompt tools run on this machine');
    expect(chip?.querySelector('svg')).toBeNull();
  });

  it('names a hosted prompt route in words, with no icon', async () => {
    const accounts = {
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
            imageGenerationProvider: 'local',
            openRouterImageModel: '',
          },
          openRouter: { apiKeyStored: true, keyLabel: 'Primary Key', lastValidatedAt: null },
        },
      ],
    };
    (window.electron.accounts.list as ReturnType<typeof vi.fn>).mockResolvedValue(accounts);
    render(<PromptStudioPanel />);

    const label = await screen.findByText(/OpenRouter/, { selector: 'p.type-section' });
    const chip = label.closest('.recessed-well');
    expect(chip).toHaveTextContent('Account Primary');
    expect(chip?.querySelector('svg')).toBeNull();
  });

  it('toggles each section from a heading button that states Show or Hide', async () => {
    const user = userEvent.setup();
    render(<PromptStudioPanel />);

    const editor = screen.getByRole('button', { name: 'Prompt Editor' });
    const enhancement = screen.getByRole('button', { name: 'Enhancement' });
    expect(editor).toHaveAttribute('aria-expanded', 'true');
    expect(editor).toHaveTextContent('Hide');
    expect(enhancement).toHaveAttribute('aria-expanded', 'false');
    expect(enhancement).toHaveTextContent('Show');
    expect(editor.closest('h2')).not.toBeNull();
    expect(editor.querySelector('svg')).toBeNull();

    await user.click(enhancement);
    expect(enhancement).toHaveAttribute('aria-expanded', 'true');
    expect(enhancement).toHaveTextContent('Hide');
  });

  it('sets the prompt editors in the sans, not mono', () => {
    render(<PromptStudioPanel />);

    for (const placeholder of ['Describe what you want to generate', 'What to avoid in the generation']) {
      const textarea = screen.getByPlaceholderText(placeholder);
      expect(textarea).not.toHaveClass('font-mono');
      expect(textarea).toHaveClass('text-sm');
    }
  });

  it('keeps the editors bound to the shared generation draft', async () => {
    const user = userEvent.setup();
    render(<PromptStudioPanel />);

    const positiveTextarea = screen.getByPlaceholderText('Describe what you want to generate');
    const negativeTextarea = screen.getByPlaceholderText('What to avoid in the generation');

    await user.type(positiveTextarea, 'a beautiful landscape');
    await user.type(negativeTextarea, 'blurry, low quality');

    expect(positiveTextarea).toHaveValue('a beautiful landscape');
    expect(negativeTextarea).toHaveValue('blurry, low quality');
    expect(useAppStore.getState().generationDraft).toMatchObject({
      prompt: 'a beautiful landscape',
      negativePrompt: 'blurry, low quality',
    });
  });

  it('renders enhancement toolkit buttons when the section is opened', async () => {
    const user = userEvent.setup();
    render(<PromptStudioPanel />);

    await user.click(screen.getByRole('button', { name: /Enhancement/ }));

    expect(screen.getByTitle('Automatically improve prompt quality with AI')).toBeInTheDocument();
    expect(screen.getByTitle('Apply artistic style modifiers to prompt')).toBeInTheDocument();
    expect(screen.getByTitle('Expand prompt with additional detail keywords')).toBeInTheDocument();
    expect(screen.getByTitle('Generate smart negative prompt suggestions')).toBeInTheDocument();
  });

  it('shows the prompt written in Generate, which takes the draft over when it opens', () => {
    useAppStore.getState().updateGenerateForm({ prompt: 'a lighthouse', negativePrompt: 'fog' });
    render(<PromptStudioPanel />);
    expect(screen.getByPlaceholderText('Describe what you want to generate')).toHaveValue('a lighthouse');
    expect(screen.getByPlaceholderText('What to avoid in the generation')).toHaveValue('fog');
  });

  it('keeps what was typed while a prompt was being enhanced', async () => {
    let answer: (reply: unknown) => void = () => undefined;
    window.electron.generation.enhancePrompt = vi.fn(() => new Promise((resolve) => { answer = resolve; })) as never;
    const user = userEvent.setup();
    render(<PromptStudioPanel />);
    const prompt = screen.getByPlaceholderText('Describe what you want to generate');
    const negative = screen.getByPlaceholderText('What to avoid in the generation');
    const enhance = async () => {
      await user.click(screen.getByTitle('Automatically improve prompt quality with AI'));
      await waitFor(() => expect(window.electron.generation.enhancePrompt).toHaveBeenCalled());
    };
    await user.type(prompt, 'hero');
    await user.click(screen.getByRole('button', { name: /Enhancement/ }));

    await enhance();
    await user.type(negative, 'fog');
    answer(localEnhanceReply({ mode: 'clarify', prompt: 'enhanced', variations: [] }));
    await waitFor(() => expect(prompt).toHaveValue('enhanced'));
    expect(negative).toHaveValue('fog');

    vi.mocked(window.electron.generation.enhancePrompt).mockClear();
    await enhance();
    await user.type(prompt, ' and more');
    answer(localEnhanceReply({ mode: 'clarify', prompt: 'enhanced again', variations: [] }));
    expect(await screen.findByText(/Your text was kept/)).toBeInTheDocument();
    expect(prompt).toHaveValue('enhanced and more');
  });

  it('runs AI Enhance through the shared generation seam', async () => {
    const user = userEvent.setup();
    render(<PromptStudioPanel />);

    await user.type(screen.getByPlaceholderText('Describe what you want to generate'), 'hero portrait');
    await user.click(screen.getByRole('button', { name: /Enhancement/ }));
    await user.click(screen.getByTitle('Automatically improve prompt quality with AI'));

    await waitFor(() => {
      expect(window.electron.generation.enhancePrompt).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'hero portrait', mode: 'clarify' }),
      );
      expect(screen.getByPlaceholderText('Describe what you want to generate')).toHaveValue(
        'enhanced prompt from service',
      );
    });
  });

  it('runs Expand through the prompt enhancement seam with expand mode', async () => {
    const user = userEvent.setup();
    window.electron.generation.enhancePrompt = vi.fn().mockResolvedValue(
      localEnhanceReply({
        mode: 'expand',
        prompt: 'expanded hero portrait with layered wardrobe detail',
        variations: [],
      }),
    );

    render(<PromptStudioPanel />);

    await user.type(screen.getByPlaceholderText('Describe what you want to generate'), 'hero portrait');
    await user.click(screen.getByRole('button', { name: /Enhancement/ }));
    await user.click(screen.getByTitle('Expand prompt with additional detail keywords'));

    await waitFor(() => {
      expect(window.electron.generation.enhancePrompt).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'hero portrait', mode: 'expand' }),
      );
      expect(screen.getByPlaceholderText('Describe what you want to generate')).toHaveValue(
        'expanded hero portrait with layered wardrobe detail',
      );
    });
  });

  it('says nothing changed when the hosted reply was unreadable', async () => {
    const user = userEvent.setup();
    window.electron.generation.enhancePrompt = vi.fn().mockResolvedValue({
      success: true,
      mode: 'clarify',
      prompt: 'hero portrait',
      variations: [],
      fallback: true,
    });

    render(<PromptStudioPanel />);

    await user.type(screen.getByPlaceholderText('Describe what you want to generate'), 'hero portrait');
    await user.click(screen.getByRole('button', { name: /Enhancement/ }));
    await user.click(screen.getByTitle('Automatically improve prompt quality with AI'));

    expect(await screen.findByText(/nothing was changed/)).toBeInTheDocument();
    expect(screen.queryByText(/Prompt enhanced/)).not.toBeInTheDocument();
  });

  it('updates the negative prompt with suggested terms', async () => {
    const user = userEvent.setup();
    render(<PromptStudioPanel />);

    await user.type(screen.getByPlaceholderText('Describe what you want to generate'), 'hero portrait');
    await user.click(screen.getByRole('button', { name: /Enhancement/ }));
    await user.click(screen.getByTitle('Generate smart negative prompt suggestions'));

    await waitFor(() => {
      expect(window.electron.generation.suggestNegativePrompt).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'hero portrait', negativePrompt: '' }),
      );
      expect(screen.getByPlaceholderText('What to avoid in the generation')).toHaveValue(
        'blurry, low quality',
      );
    });
  });

  it('reveals style presets and applies a selected style modifier', async () => {
    const user = userEvent.setup();
    render(<PromptStudioPanel />);

    await user.type(screen.getByPlaceholderText('Describe what you want to generate'), 'hero portrait');
    await user.click(screen.getByRole('button', { name: /Enhancement/ }));
    await user.click(screen.getByTitle('Apply artistic style modifiers to prompt'));
    await user.click(await screen.findByRole('button', { name: 'Cinematic' }));

    const promptInput = screen.getByPlaceholderText(
      'Describe what you want to generate',
    ) as HTMLTextAreaElement;
    expect(promptInput.value).toContain('cinematic lighting');
  });

  it('renders the template library when Templates is expanded', async () => {
    const user = userEvent.setup();
    render(<PromptStudioPanel />);

    await user.click(screen.getByRole('button', { name: /Templates/ }));

    expect(screen.getByPlaceholderText('Search templates')).toBeInTheDocument();
  });

  it('shows the OpenRouter prompt route summary when the active account uses BYOK prompt tooling', async () => {
    window.electron.accounts.list = vi.fn().mockResolvedValue({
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
            imageGenerationProvider: 'local',
            openRouterImageModel: '',
          },
          openRouter: {
            apiKeyStored: true,
            keyLabel: 'Primary Key',
            lastValidatedAt: '2026-04-24T00:00:00.000Z',
          },
        },
      ],
    });

    render(<PromptStudioPanel />);

    expect(await screen.findByText('OpenRouter Prompt Route')).toBeInTheDocument();
    expect(screen.getByText(/openai\/gpt-4o-mini/)).toBeInTheDocument();
  });

  it('buildDefaultGenerationDraft carries the selected image model, not a hardcoded id', () => {
    const draft = buildDefaultGenerationDraft({
      advancedGeneration: {
        generationType: 'image',
        steps: 25,
        cfgScale: 7.5,
        scheduler: 'Euler a',
        clipSkip: 1,
        seed: -1,
        duration: 5,
        fps: 24,
      },
      aspectRatio: '1:1',
      resolutionTier: 'standard',
      customWidth: 1024,
      customHeight: 1024,
      selectedImageModelId: 'sd-1-5',
      generateForm: useAppStore.getInitialState().generateForm,
    });

    expect(draft.model).toBe('sd-1-5');
  });

  it('keeps "Save prompt as template" disabled until there is a prompt to save', async () => {
    const user = userEvent.setup();
    render(<PromptStudioPanel />);
    await user.click(screen.getByRole('button', { name: /Templates/ }));

    expect(screen.getByRole('button', { name: /Save prompt as template/ })).toBeDisabled();
    expect(screen.getByText('Write a prompt in the editor to save it as a template.')).toBeInTheDocument();
  });

  it('saves the current prompt as a user template and confirms it', async () => {
    const user = userEvent.setup();
    render(<PromptStudioPanel />);
    await user.type(screen.getByPlaceholderText('Describe what you want to generate'), 'neon alley at dusk');
    await user.click(screen.getByRole('button', { name: /Templates/ }));
    await user.click(screen.getByRole('button', { name: /Save prompt as template/ }));

    // An empty name is refused with an inline error.
    await user.click(screen.getByRole('button', { name: /Save template/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Name the template');

    await user.type(screen.getByLabelText('Template name'), 'Neon dusk');
    await user.selectOptions(screen.getByLabelText('Category'), 'cinematic');
    await user.click(screen.getByRole('button', { name: /Save template/ }));

    const saved = useAppStore.getState().promptTemplates.find((t) => t.name === 'Neon dusk');
    expect(saved).toMatchObject({
      promptText: 'neon alley at dusk',
      category: 'cinematic',
      isBuiltIn: false,
      isFavorite: false,
    });
    expect(screen.getByRole('status')).toHaveTextContent('Saved "Neon dusk" to your templates.');
    expect(screen.getByRole('heading', { name: 'Neon dusk' })).toBeInTheDocument();
  });

  it('deletes a user template only after confirmation, and never offers delete on built-ins', async () => {
    const user = userEvent.setup();
    useAppStore.getState().addUserPromptTemplate({
      id: 'user-template-1',
      name: 'My look',
      description: 'saved',
      category: 'custom',
      promptText: 'my look',
      isBuiltIn: false,
      isFavorite: false,
      createdAt: 1,
    });
    render(<PromptStudioPanel />);
    await user.click(screen.getByRole('button', { name: /Templates/ }));

    const builtIn = useAppStore.getState().promptTemplates.find((t) => t.isBuiltIn)!;
    expect(screen.queryByRole('button', { name: `Delete ${builtIn.name}` })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Delete My look' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(useAppStore.getState().promptTemplates.some((t) => t.id === 'user-template-1')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Delete My look' }));
    await user.click(screen.getByRole('button', { name: 'Delete template' }));
    expect(useAppStore.getState().promptTemplates.some((t) => t.id === 'user-template-1')).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent('Deleted "My look".');
  });

  it('tells the user when the AI Director settings cannot be read', async () => {
    (window.electron as unknown as { settings: unknown }).settings = {
      get: vi.fn().mockRejectedValue(new Error('settings store locked')),
    };
    render(<PromptStudioPanel />);

    expect(await screen.findByRole('status')).toHaveTextContent(
      'AI Director settings could not be loaded (settings store locked)',
    );
  });
});
