import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';
import type { ElectronAPI } from '@/types/electron';
import type { WorkflowExecutionValidationResult } from '@/types/workflow';

const { validateWorkflowExecutionMock, runWorkflowExecutionMock } = vi.hoisted(() => ({
  validateWorkflowExecutionMock: vi.fn<
    (a: unknown, b: unknown) => WorkflowExecutionValidationResult
  >(),
  runWorkflowExecutionMock: vi.fn(),
}));

vi.mock('@/features/workflow/validateWorkflowExecution', () => ({
  validateWorkflowExecution: validateWorkflowExecutionMock,
}));

vi.mock('@/features/workflow/runWorkflowExecution', () => ({
  runWorkflowExecution: runWorkflowExecutionMock,
  runWorkflowOnComfy: vi.fn(),
}));

import { WorkflowWorkbench } from './WorkflowWorkbench';

const legacyPrimarySelector = [
  '.text-red-primary',
  '.bg-red-aura',
  '.border-red-primary',
  '.ring-red-primary',
  '.glow-red',
  '.glow-red-subtle',
  '.shadow-red-glow',
].join(', ');

describe('WorkflowWorkbench', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    useAppStore.setState((state) => ({
      ...state,
      systemInfo: {
        ...state.systemInfo,
        backendConnected: true,
      },
      generationDraft: {
        generationType: 'image',
        prompt: 'workflow prompt from draft',
        negativePrompt: 'workflow negative',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        model: 'flux-dev',
        scheduler: 'Euler a',
        seed: 42,
      },
    }));
    validateWorkflowExecutionMock.mockReset();
    validateWorkflowExecutionMock.mockReturnValue({
      issues: [],
      summary: {
        prompt: 'workflow prompt from draft',
        negativePrompt: 'workflow negative',
        model: 'flux-dev.safetensors',
        width: 1024,
        height: 1024,
        steps: 25,
        cfgScale: 7.5,
        seed: 1,
      },
    });
    runWorkflowExecutionMock.mockReset();
    runWorkflowExecutionMock.mockResolvedValue(undefined);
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
    } as unknown as ElectronAPI;
  });

  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(window, 'electron');
  });

  it('renders workflow metadata instead of placeholder copy', () => {
    render(<WorkflowWorkbench />);

    expect(screen.getByRole('heading', { name: 'Workflow' })).toBeInTheDocument();
    expect(screen.getAllByText('Image generation baseline').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Draft').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Node workflows are coming to this workbench.')).not.toBeInTheDocument();
  });

  it('renders active workflow description, tags, and notes', () => {
    render(<WorkflowWorkbench />);

    expect(
      screen.getByText('Reusable text-to-image pass for current prompt and reference context.')
    ).toBeInTheDocument();
    expect(screen.getByText('image')).toBeInTheDocument();
    expect(screen.getByText('baseline')).toBeInTheDocument();
    expect(
      screen.getByText('Use this path before branching accepted output into Viewer, Boards, or Gallery.')
    ).toBeInTheDocument();
  });

  it('stores the graph pan/zoom on the active workflow record', () => {
    render(<WorkflowWorkbench />);
    const activeId = useAppStore.getState().activeWorkflowId ?? useAppStore.getState().workflowRecords[0].id;

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    cleanup(); // unmount flushes the settling zoom gesture

    const record = useAppStore.getState().workflowRecords.find((w) => w.id === activeId);
    expect(record?.graph.viewport).toEqual({ x: 0, y: 0, zoom: 1.1 });
  });

  it('renders the editable workflow graph in the center work surface', () => {
    render(<WorkflowWorkbench />);

    expect(screen.getByRole('region', { name: 'Workflow graph editor' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Prompt Encode node' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sampler node' })).toBeInTheDocument();
  });

  it("offers the ComfyUI server's checkpoints in the Model Loader and writes the pick to the graph", async () => {
    const listComfyCheckpoints = vi
      .fn()
      .mockResolvedValue({ success: true, connected: true, checkpoints: ['flux1-dev.safetensors'] });
    (window.electron as unknown as { workflow: unknown }).workflow = { listComfyCheckpoints };

    render(<WorkflowWorkbench />);
    fireEvent.click(screen.getByRole('button', { name: 'Model Loader node' }));

    expect(await screen.findByRole('option', { name: 'flux1-dev.safetensors' })).toBeInTheDocument();
    expect(screen.getByText('The connected ComfyUI server lists 1 checkpoint.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Checkpoint'), { target: { value: 'flux1-dev.safetensors' } });
    expect(useAppStore.getState().workflowRecords[0].graph.nodes.model.inputs.ckpt_name).toEqual({
      kind: 'literal',
      value: 'flux1-dev.safetensors',
    });

    // Refresh asks the server again.
    fireEvent.click(screen.getByRole('button', { name: 'Refresh server checkpoints' }));
    await waitFor(() => expect(listComfyCheckpoints).toHaveBeenCalledTimes(2));
  });

  it('writes edited node values and removed links to the active workflow', () => {
    render(<WorkflowWorkbench />);

    fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));
    fireEvent.change(screen.getByLabelText('Steps'), { target: { value: '40' } });
    expect(useAppStore.getState().workflowRecords[0].graph.nodes.sampler.inputs.steps).toEqual({
      kind: 'literal',
      value: 40,
    });

    fireEvent.click(screen.getByRole('button', { name: 'VAE Decode node' }));
    fireEvent.change(screen.getByLabelText('vae input'), { target: { value: '' } });
    const graph = useAppStore.getState().workflowRecords[0].graph;
    expect(graph.nodes.decode.inputs.vae).toBeUndefined();
    expect(graph.edges.some((edge) => edge.targetNodeId === 'decode' && edge.targetInput === 'vae')).toBe(false);
  });

  it('gives an added node a label no other node has', () => {
    render(<WorkflowWorkbench />);

    fireEvent.change(screen.getByLabelText('Node type'), { target: { value: 'CLIPTextEncode' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add node' }));

    expect(screen.getByRole('button', { name: 'Prompt Encode 2 node' })).toBeInTheDocument();
  });

  it('renders workflow library records and run output context', () => {
    render(<WorkflowWorkbench />);

    expect(screen.getByRole('heading', { name: 'Workflow Library' })).toBeInTheDocument();
    expect(screen.getAllByText('Image generation baseline')).toHaveLength(2);
    expect(screen.getByText('Storyboard frame')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Run Output' })).toBeInTheDocument();
    expect(screen.getByText('No run output yet')).toBeInTheDocument();
  });

  // On the Workflows tab the library lives in the left dock, so the workbench
  // must not draw a second copy and can give that column to the graph.
  it('leaves the library to the dock when told it is docked', () => {
    render(<WorkflowWorkbench library="docked" />);

    expect(screen.queryByRole('heading', { name: 'Workflow Library' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Run Output' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Workflow graph editor' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Workflow', level: 2 })).toBeInTheDocument();
  });

  it('renders recent workflow run history', () => {
    useAppStore.getState().recordWorkflowRun('image-generation-baseline', {
      id: 'run-1',
      status: 'complete',
      summary: 'Generated 2 images',
      createdAt: '2026-04-17T12:00:00.000Z',
    });

    render(<WorkflowWorkbench />);

    expect(screen.getByText('Generated 2 images')).toBeInTheDocument();
    expect(screen.getByText('Complete')).toBeInTheDocument();
  });

  it('selects a workflow from the library', async () => {
    const user = userEvent.setup();

    render(<WorkflowWorkbench />);
    await user.click(screen.getByRole('button', { name: 'Storyboard frame' }));

    expect(useAppStore.getState().activeWorkflowId).toBe('storyboard-frame');
    expect(screen.getByText('Scene continuity run')).toBeInTheDocument();
  });

  it('updates rendered metadata when selecting another workflow', async () => {
    const user = userEvent.setup();

    render(<WorkflowWorkbench />);
    await user.click(screen.getByRole('button', { name: 'Storyboard frame' }));

    expect(
      screen.getByText('Creates a scene-aligned frame while preserving character and board context.')
    ).toBeInTheDocument();
    expect(screen.getByText('storyboard')).toBeInTheDocument();
    expect(screen.getByText('scene')).toBeInTheDocument();
    expect(screen.getByText('Use this path when a single board frame needs continuity before review.')).toBeInTheDocument();
  });

  it('exports the active graph as ComfyUI API JSON', async () => {
    const user = userEvent.setup();

    render(<WorkflowWorkbench />);
    await user.click(screen.getByRole('button', { name: 'Export ComfyUI JSON' }));

    expect(screen.getByRole('region', { name: 'ComfyUI API JSON export' })).toHaveTextContent(
      '"class_type": "KSampler"'
    );
    expect(screen.getByRole('region', { name: 'ComfyUI API JSON export' })).toHaveTextContent('"positive"');
  });

  it('clears exported JSON when switching workflows', async () => {
    const user = userEvent.setup();

    render(<WorkflowWorkbench />);
    await user.click(screen.getByRole('button', { name: 'Export ComfyUI JSON' }));
    await user.click(screen.getByRole('button', { name: 'Storyboard frame' }));

    expect(screen.queryByRole('region', { name: 'ComfyUI API JSON export' })).not.toBeInTheDocument();
  });

  it('uses Carbon Pro accent tokens instead of legacy primary red chrome', () => {
    const { container } = render(<WorkflowWorkbench />);

    // The status reads once, as a mono status word beside its LED.
    expect(screen.getAllByText('Draft')).toHaveLength(1);
    expect(screen.getByText('Draft')).toHaveClass('mono-label');
    expect(container.querySelector(legacyPrimarySelector)).not.toBeInTheDocument();
  });

  it('sets every action as a word-only Button and every field label in mono', () => {
    const { container } = render(<WorkflowWorkbench />);

    for (const name of ['Validate', 'Run workflow', 'Run on ComfyUI', 'Export ComfyUI JSON', 'Import graph']) {
      expect(screen.getByRole('button', { name })).toHaveClass('mono-label');
    }
    for (const label of ['Status', 'Profile', 'Description', 'Tags', 'Notes', 'Inputs', 'Execution']) {
      expect(screen.getByText(label, { selector: 'dt' })).toHaveClass('mono-label');
    }
    // No icons: the only svg is the graph editor's edge drawing.
    expect(container.querySelectorAll('svg')).toHaveLength(1);
  });

  it('shows validation issues after clicking Validate', async () => {
    const user = userEvent.setup();
    validateWorkflowExecutionMock.mockReturnValueOnce({
      issues: [{ severity: 'error', code: 'missing-prompt', message: 'Prompt is required.' }],
      summary: null,
    });

    render(<WorkflowWorkbench />);
    await user.click(screen.getByRole('button', { name: 'Validate' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Prompt is required.');
  });

  it('lets a workflow be run again after its last check found errors: Run checks it anew', async () => {
    useAppStore.getState().setWorkflowRuntimeState('image-generation-baseline', {
      issues: [{ severity: 'error', code: 'missing-prompt', message: 'Prompt is required.' }],
    });

    render(<WorkflowWorkbench />);
    fireEvent.click(screen.getByRole('button', { name: 'Run workflow' }));

    await waitFor(() => expect(runWorkflowExecutionMock).toHaveBeenCalled());
  });

  it('allows workflow runs when OpenRouter still-image routing is configured and the backend is offline', async () => {
    useAppStore.setState((state) => ({
      systemInfo: {
        ...state.systemInfo,
        backendConnected: false,
      },
    }));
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

    render(<WorkflowWorkbench />);

    expect(await screen.findByText('OpenRouter Still Image Route')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run workflow' })).not.toBeDisabled();
  });

  it('cancels the running job', async () => {
    const cancel = vi.fn().mockResolvedValue({ success: true });
    window.electron = {
      ...window.electron,
      generation: { cancel, getStatus: vi.fn() },
    } as unknown as ElectronAPI;
    render(<WorkflowWorkbench />);
    expect(screen.queryByRole('button', { name: 'Cancel run' })).not.toBeInTheDocument();

    act(() => useAppStore.getState().setWorkflowRuntimeState('image-generation-baseline', { activeJobId: 'job-flow' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel run' }));

    await waitFor(() => expect(cancel).toHaveBeenCalledWith('job-flow'));
  });

  it('invokes the runner when Run Workflow is clicked', async () => {
    const user = userEvent.setup();

    render(<WorkflowWorkbench />);
    await user.click(screen.getByRole('button', { name: 'Run workflow' }));

    expect(runWorkflowExecutionMock).toHaveBeenCalledWith(
      expect.objectContaining({ workflowId: 'image-generation-baseline' })
    );
  });

  it('imports a pasted Comfy graph and surfaces the fidelity report', async () => {
    render(<WorkflowWorkbench />);
    const json = JSON.stringify({
      '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'flux1-dev.safetensors' } },
      '2': { class_type: 'WeirdCustomNode', inputs: {} },
    });
    fireEvent.change(screen.getByLabelText(/comfy graph json/i), { target: { value: json } });
    fireEvent.click(screen.getByRole('button', { name: /import graph/i }));
    // "not executable" is the unique report headline; the opaque node also renders
    // in the now-active imported graph, so assert at least one occurrence.
    await waitFor(() => expect(screen.getByText(/not executable/i)).toBeInTheDocument());
    expect(screen.getAllByText('WeirdCustomNode').length).toBeGreaterThanOrEqual(1);
  });

  it.each([
    ['a file saved from the ComfyUI editor', { nodes: [{ id: 1, type: 'KSampler' }], links: [] }, /Export \(API\)/],
    ['an empty object', {}, /no ComfyUI nodes/],
    ['a list', [1, 2], /no ComfyUI nodes/],
    ['something else', { name: 'x', settings: { width: 1 } }, /no ComfyUI nodes/],
  ])('says what is wrong with %s', async (_name, value, message) => {
    render(<WorkflowWorkbench />);
    const before = useAppStore.getState().workflowRecords.length;
    fireEvent.change(screen.getByLabelText(/comfy graph json/i), { target: { value: JSON.stringify(value) } });
    fireEvent.click(screen.getByRole('button', { name: /import graph/i }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(useAppStore.getState().workflowRecords).toHaveLength(before);
  });

  it('disables Run on ComfyUI when the active graph is not executable', async () => {
    render(<WorkflowWorkbench />);
    const json = JSON.stringify({ '1': { class_type: 'WeirdCustomNode', inputs: {} } });
    fireEvent.change(screen.getByLabelText(/comfy graph json/i), { target: { value: json } });
    fireEvent.click(screen.getByRole('button', { name: /import graph/i }));
    await waitFor(() => expect(screen.getByText(/not executable/i)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /run on comfyui/i })).toBeDisabled();
  });
});

/**
 * Same defect class as SettingsPanel: this workbench's account-hydration effect
 * called `window.electron.accounts.list()` with no guard, so in a host without a
 * preload - the `vite preview` bundle the performance suite measures, the dev
 * server used for headless design review - it threw before first paint.
 * `src/types/electron.d.ts:509` declares the property required, which is true
 * inside Electron and nowhere else, so the compiler could never flag this.
 */
describe('WorkflowWorkbench outside Electron', () => {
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
    expect(() => render(<WorkflowWorkbench />)).not.toThrow();
  });

  it('raises no unhandled rejection from its account-hydration effect', async () => {
    const rejections: unknown[] = [];
    const onRejection = (event: PromiseRejectionEvent) => {
      rejections.push(event.reason);
      event.preventDefault();
    };
    window.addEventListener('unhandledrejection', onRejection);

    try {
      render(<WorkflowWorkbench />);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(rejections).toEqual([]);
    } finally {
      window.removeEventListener('unhandledrejection', onRejection);
    }
  });
});
