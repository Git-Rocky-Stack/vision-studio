import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WorkflowGraph } from '@/types/workflow';
import { createWorkflowNodeFromClassType } from '@/features/workflow/nodeDefaults';
import { validateWorkflowExecution } from '@/features/workflow/validateWorkflowExecution';
import { linkSourceValue } from '@/features/workflow/workflowConnections';
import { DEFAULT_WORKFLOWS } from '@/store/slices/workflowSlice';
import { VIEWPORT_SETTLE_MS, WorkflowGraphEditor } from './WorkflowGraphEditor';

const graph: WorkflowGraph = {
  nodes: {
    prompt: {
      id: 'prompt',
      classType: 'CLIPTextEncode',
      label: 'Prompt Encode',
      position: { x: 40, y: 80 },
      inputs: {
        text: { kind: 'literal', value: 'test prompt' },
      },
    },
    model: {
      id: 'model',
      classType: 'CheckpointLoaderSimple',
      label: 'Model Loader',
      position: { x: 40, y: 220 },
      inputs: {
        ckpt_name: { kind: 'literal', value: 'flux-dev.safetensors' },
      },
    },
    sampler: {
      id: 'sampler',
      classType: 'KSampler',
      label: 'Sampler',
      position: { x: 320, y: 80 },
      inputs: {
        positive: { kind: 'link', nodeId: 'prompt', output: 'CONDITIONING' },
      },
    },
  },
  edges: [
    {
      id: 'edge-prompt-sampler-positive',
      sourceNodeId: 'prompt',
      sourceOutput: 'CONDITIONING',
      targetNodeId: 'sampler',
      targetInput: 'positive',
    },
  ],
};

describe('WorkflowGraphEditor', () => {
  afterEach(cleanup);

  it('renders graph nodes and edges', () => {
    const { container } = render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={() => {}}
        onConnectNodes={() => {}}
        onDeleteSelection={() => {}}
      />
    );

    expect(screen.getByRole('region', { name: 'Workflow graph editor' })).toBeInTheDocument();
    expect(
      container.querySelector('svg[aria-label="Workflow graph with 3 nodes and 1 connection"]')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Prompt Encode node' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sampler node' })).toBeInTheDocument();
    expect(screen.getByTestId('workflow-edge-edge-prompt-sampler-positive')).toBeInTheDocument();
  });

  it('selects a node and shows inspector details', () => {
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={() => {}}
        onConnectNodes={() => {}}
        onDeleteSelection={() => {}}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));

    expect(screen.getByRole('heading', { name: 'Sampler' })).toBeInTheDocument();
    expect(screen.getByText('KSampler')).toBeInTheDocument();
  });

  it('adds a sampler node from the toolbar', () => {
    const onAddNode = vi.fn();
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={onAddNode}
        onConnectNodes={() => {}}
        onDeleteSelection={() => {}}
      />
    );

    fireEvent.change(screen.getByLabelText('Node type'), { target: { value: 'KSampler' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add node' }));

    expect(onAddNode).toHaveBeenCalledWith('KSampler');
  });

  it('adds every node type through one select and one Add button', () => {
    const onAddNode = vi.fn();
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={onAddNode}
        onConnectNodes={() => {}}
        onDeleteSelection={() => {}}
      />
    );

    const select = screen.getByLabelText('Node type') as HTMLSelectElement;
    const optionLabels = Array.from(select.options).map((option) => option.textContent);
    expect(optionLabels).toEqual(
      expect.arrayContaining(['Prompt Encode', 'Model Loader', 'Sampler', 'LoRA Loader', 'Save Output'])
    );
    expect(screen.queryByRole('button', { name: /^Add .+ node$/ })).not.toBeInTheDocument();

    // The first type is preselected, so Add works without touching the select.
    fireEvent.click(screen.getByRole('button', { name: 'Add node' }));
    expect(onAddNode).toHaveBeenCalledWith(select.options[0].value);
  });

  it('offers only node types that workflow execution accepts', () => {
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={() => {}}
        onConnectNodes={() => {}}
        onDeleteSelection={() => {}}
      />
    );

    const select = screen.getByLabelText('Node type') as HTMLSelectElement;
    const offered = Array.from(select.options).map((option) => option.value);
    expect(offered.length).toBeGreaterThan(0);

    const baseline = DEFAULT_WORKFLOWS[0];
    for (const classType of offered) {
      const node = createWorkflowNodeFromClassType(classType, 0);
      const result = validateWorkflowExecution(
        {
          ...baseline,
          graph: { ...baseline.graph, nodes: { ...baseline.graph.nodes, added: { ...node, id: 'added' } } },
        },
        { activeScenePrompt: null, activeSceneNegativePrompt: null, generationDraft: null, availableModels: [] },
      );
      expect(
        result.issues.filter((issue) => issue.code === 'unsupported-node').map((issue) => issue.message),
      ).toEqual([]);
    }
  });

  it('labels its controls with words, keeping the svg for the edges only', () => {
    const { container } = render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={() => {}}
        onConnectNodes={() => {}}
        onDeleteSelection={() => {}}
      />
    );

    expect(screen.getByRole('button', { name: 'Zoom out' })).toHaveTextContent('Out');
    expect(screen.getByRole('button', { name: 'Zoom in' })).toHaveTextContent('In');
    expect(screen.getByRole('button', { name: 'Reset graph view' })).toHaveTextContent('Reset');
    // The handle names both ends and shows the type the link carries.
    const edgeHandle = screen.getByRole('button', { name: 'Prompt Encode CONDITIONING to Sampler positive link' });
    expect(edgeHandle).toHaveTextContent('CONDITIONING');
    expect(edgeHandle).toHaveClass('mono-label');
    // The only svg left is the functional edge drawing.
    expect(container.querySelectorAll('svg')).toHaveLength(1);
  });

  it('selects a link from its handle and deletes it', () => {
    const onDeleteSelection = vi.fn();
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={() => {}}
        onConnectNodes={() => {}}
        onDeleteSelection={onDeleteSelection}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Prompt Encode CONDITIONING to Sampler positive link' }));
    expect(screen.getByRole('heading', { name: 'Selected Link' })).toBeInTheDocument();
    expect(screen.getByText('Prompt Encode CONDITIONING to Sampler positive')).toBeInTheDocument();
    // A link cannot start a connection; only Delete applies.
    expect(screen.queryByRole('button', { name: 'Start connection from selected node' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete selection' }));
    expect(onDeleteSelection).toHaveBeenCalledWith({ type: 'edge', id: 'edge-prompt-sampler-positive' });
  });

  it('deletes the selected node', () => {
    const onDeleteSelection = vi.fn();
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={() => {}}
        onConnectNodes={() => {}}
        onDeleteSelection={onDeleteSelection}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete selection' }));

    expect(onDeleteSelection).toHaveBeenCalledWith({ type: 'node', id: 'sampler' });
  });

  it('connects selected source and target nodes with default slots', () => {
    const onConnectNodes = vi.fn();
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={() => {}}
        onConnectNodes={onConnectNodes}
        onDeleteSelection={() => {}}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Prompt Encode node' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start connection from selected node' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));

    expect(onConnectNodes).toHaveBeenCalledWith({
      sourceNodeId: 'prompt',
      sourceOutput: 'CONDITIONING',
      targetNodeId: 'sampler',
      targetInput: 'positive',
    });
  });

  it('connects model outputs to the sampler model input', () => {
    const onConnectNodes = vi.fn();
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={() => {}}
        onConnectNodes={onConnectNodes}
        onDeleteSelection={() => {}}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Model Loader node' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start connection from selected node' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));

    expect(onConnectNodes).toHaveBeenCalledWith({
      sourceNodeId: 'model',
      sourceOutput: 'MODEL',
      targetNodeId: 'sampler',
      targetInput: 'model',
    });
  });

  it('moves a node by pointer drag', () => {
    const onMoveNode = vi.fn();
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={onMoveNode}
        onAddNode={() => {}}
        onConnectNodes={() => {}}
        onDeleteSelection={() => {}}
      />
    );

    const node = screen.getByRole('button', { name: 'Prompt Encode node' });
    fireEvent.pointerDown(node, { clientX: 50, clientY: 90, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 90, clientY: 120, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 90, clientY: 120, pointerId: 1 });

    expect(onMoveNode).toHaveBeenCalledWith('prompt', { x: 80, y: 110 });
  });

  it('moves a node with arrow keys', () => {
    const onMoveNode = vi.fn();
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={onMoveNode}
        onAddNode={() => {}}
        onConnectNodes={() => {}}
        onDeleteSelection={() => {}}
      />
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'Prompt Encode node' }), {
      key: 'ArrowRight',
    });

    expect(onMoveNode).toHaveBeenCalledWith('prompt', { x: 56, y: 80 });
  });

  it('previews node movement while dragging', () => {
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={() => {}}
        onConnectNodes={() => {}}
        onDeleteSelection={() => {}}
      />
    );

    const node = screen.getByRole('button', { name: 'Prompt Encode node' });
    fireEvent.pointerDown(node, { clientX: 50, clientY: 90, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 90, clientY: 120, pointerId: 1 });

    expect(node).toHaveStyle({ left: '80px', top: '110px' });
  });

  it('clears selection after deleting a selected node', () => {
    render(
      <WorkflowGraphEditor
        graph={graph}
        onMoveNode={() => {}}
        onAddNode={() => {}}
        onConnectNodes={() => {}}
        onDeleteSelection={() => {}}
      />
    );

    // With nothing selected the selection actions are not drawn at all; the
    // inspector says what brings them back.
    expect(screen.queryByRole('button', { name: 'Delete selection' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete selection' }));

    expect(screen.queryByRole('button', { name: 'Delete selection' })).not.toBeInTheDocument();
    expect(screen.getByText(/select a node or link/i)).toBeInTheDocument();
  });

  describe('node values, typed links and keyboard wiring', () => {
    const builtIn = structuredClone(DEFAULT_WORKFLOWS[0].graph);

    function renderBuiltIn(
      props: Partial<React.ComponentProps<typeof WorkflowGraphEditor>> = {},
      graphOverride: WorkflowGraph = builtIn,
    ) {
      const handlers = {
        onUpdateNodeInput: vi.fn(),
        onConnectNodes: vi.fn(),
        onDisconnectInput: vi.fn(),
      };
      render(
        <WorkflowGraphEditor
          graph={graphOverride}
          onMoveNode={() => {}}
          onAddNode={() => {}}
          onDeleteSelection={() => {}}
          {...handlers}
          {...props}
        />
      );
      return handlers;
    }

    it('edits the prompt text, refusing text longer than the backend accepts', () => {
      const { onUpdateNodeInput } = renderBuiltIn();
      fireEvent.click(screen.getByRole('button', { name: 'Prompt Encode node' }));

      fireEvent.change(screen.getByLabelText('Prompt text'), { target: { value: 'a red fox\nin snow' } });
      expect(onUpdateNodeInput).toHaveBeenCalledWith('prompt', 'text', 'a red fox\nin snow');

      onUpdateNodeInput.mockClear();
      fireEvent.change(screen.getByLabelText('Prompt text'), { target: { value: 'a'.repeat(4001) } });
      expect(onUpdateNodeInput).not.toHaveBeenCalled();
      expect(screen.getByText('Prompt text must be at most 4000 characters.')).toBeInTheDocument();
      expect(screen.getByLabelText('Prompt text')).toHaveAttribute('aria-invalid', 'true');
    });

    it('edits the sampler values, writing only values the backend accepts', () => {
      const { onUpdateNodeInput } = renderBuiltIn();
      fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));

      fireEvent.change(screen.getByLabelText('Steps'), { target: { value: '30' } });
      fireEvent.change(screen.getByLabelText('CFG'), { target: { value: '6.5' } });
      fireEvent.change(screen.getByLabelText('Seed'), { target: { value: '-1' } });
      fireEvent.change(screen.getByLabelText('Denoise'), { target: { value: '0.7' } });
      fireEvent.change(screen.getByLabelText('Sampler name'), { target: { value: 'dpmpp_2m' } });
      fireEvent.change(screen.getByLabelText('Scheduler'), { target: { value: 'karras' } });
      expect(onUpdateNodeInput.mock.calls).toEqual([
        ['sampler', 'steps', 30],
        ['sampler', 'cfg', 6.5],
        ['sampler', 'seed', -1],
        ['sampler', 'denoise', 0.7],
        ['sampler', 'sampler_name', 'dpmpp_2m'],
        ['sampler', 'scheduler', 'karras'],
      ]);

      onUpdateNodeInput.mockClear();
      fireEvent.change(screen.getByLabelText('Steps'), { target: { value: '150' } });
      expect(onUpdateNodeInput).not.toHaveBeenCalled();
      expect(screen.getByText('Steps must be a whole number from 1 to 100.')).toBeInTheDocument();
      expect(screen.getByLabelText('Steps')).toHaveAttribute('aria-invalid', 'true');
    });

    it('says which local sampler the pair runs as, or that it has none', () => {
      renderBuiltIn();
      fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));
      expect(screen.getByText('Run workflow uses Euler a.')).toBeInTheDocument();
      cleanup();

      const lms = structuredClone(builtIn);
      lms.nodes.sampler.inputs.sampler_name = { kind: 'literal', value: 'lms' };
      renderBuiltIn({}, lms);
      fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));
      expect(
        screen.getByText('Run workflow has no local sampler for lms with normal. Run on ComfyUI uses it as set.'),
      ).toBeInTheDocument();
    });

    it('edits the Empty Latent size in multiples of 8', () => {
      const { onUpdateNodeInput } = renderBuiltIn();
      fireEvent.click(screen.getByRole('button', { name: 'Empty Latent node' }));

      fireEvent.change(screen.getByLabelText('Width'), { target: { value: '1020' } });
      expect(onUpdateNodeInput).not.toHaveBeenCalled();
      expect(screen.getByText('Width must be a multiple of 8 from 256 to 2048.')).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText('Width'), { target: { value: '768' } });
      fireEvent.change(screen.getByLabelText('Height'), { target: { value: '512' } });
      fireEvent.change(screen.getByLabelText('Batch size'), { target: { value: '2' } });
      expect(onUpdateNodeInput.mock.calls).toEqual([
        ['latent', 'width', 768],
        ['latent', 'height', 512],
        ['latent', 'batch_size', 2],
      ]);
      expect(screen.queryByText('Width must be a multiple of 8 from 256 to 2048.')).not.toBeInTheDocument();
    });

    it('edits the Save Output filename prefix inside the output folder', () => {
      const { onUpdateNodeInput } = renderBuiltIn();
      fireEvent.click(screen.getByRole('button', { name: 'Save Output node' }));

      fireEvent.change(screen.getByLabelText('Filename prefix'), { target: { value: 'shots/fox' } });
      expect(onUpdateNodeInput).toHaveBeenCalledWith('save', 'filename_prefix', 'shots/fox');

      onUpdateNodeInput.mockClear();
      fireEvent.change(screen.getByLabelText('Filename prefix'), { target: { value: '../escape' } });
      expect(onUpdateNodeInput).not.toHaveBeenCalled();
      expect(
        screen.getByText(
          'Filename prefix can use letters, numbers, hyphens, underscores, dots and slashes, and must stay inside the output folder.',
        ),
      ).toBeInTheDocument();
    });

    it('picks the checkpoint from the installed library or the ComfyUI server', () => {
      const onRefreshServerCheckpoints = vi.fn();
      const { onUpdateNodeInput } = renderBuiltIn({
        checkpointChoices: {
          installed: [{ value: 'flux-dev', label: 'FLUX.1 dev', disabled: false }],
          server: [
            { value: 'flux1-dev.safetensors', label: 'flux1-dev.safetensors', disabled: false },
            { value: 'my model.safetensors', label: 'my model.safetensors (name cannot be sent)', disabled: true },
          ],
        },
        serverCheckpointNote: 'The connected ComfyUI server lists 2 checkpoints.',
        onRefreshServerCheckpoints,
      });
      fireEvent.click(screen.getByRole('button', { name: 'Model Loader node' }));

      const select = screen.getByLabelText('Checkpoint') as HTMLSelectElement;
      expect(select.value).toBe('');
      const groups = Array.from(select.querySelectorAll('optgroup')).map((group) => group.label);
      expect(groups).toEqual(['Installed', 'ComfyUI server']);
      expect(Array.from(select.options).find((option) => option.value === 'my model.safetensors')?.disabled).toBe(true);
      expect(screen.getByText('The connected ComfyUI server lists 2 checkpoints.')).toBeInTheDocument();

      fireEvent.change(select, { target: { value: 'flux1-dev.safetensors' } });
      expect(onUpdateNodeInput).toHaveBeenCalledWith('model', 'ckpt_name', 'flux1-dev.safetensors');

      fireEvent.click(screen.getByRole('button', { name: 'Refresh server checkpoints' }));
      expect(onRefreshServerCheckpoints).toHaveBeenCalledTimes(1);
    });

    it('lists the links each typed input can take, and replaces or removes one', () => {
      const graphWithLora = structuredClone(builtIn);
      graphWithLora.nodes.lora = {
        id: 'lora',
        classType: 'LoraLoader',
        label: 'LoRA Loader',
        position: { x: 200, y: 400 },
        inputs: { model: { kind: 'link', nodeId: 'model', output: 'MODEL' }, clip: { kind: 'link', nodeId: 'model', output: 'CLIP' } },
      };
      const { onConnectNodes, onDisconnectInput } = renderBuiltIn({}, graphWithLora);

      fireEvent.click(screen.getByRole('button', { name: 'VAE Decode node' }));
      const vae = screen.getByLabelText('vae input') as HTMLSelectElement;
      expect(vae.value).toBe(linkSourceValue('model', 'VAE'));
      expect(Array.from(vae.options).map((option) => option.textContent)).toEqual(['Not connected', 'Model Loader VAE']);
      fireEvent.change(vae, { target: { value: '' } });
      expect(onDisconnectInput).toHaveBeenCalledWith('decode', 'vae');

      fireEvent.click(screen.getByRole('button', { name: 'Negative Encode node' }));
      const clip = screen.getByLabelText('clip input') as HTMLSelectElement;
      expect(Array.from(clip.options).map((option) => option.textContent)).toEqual([
        'Not connected',
        'Model Loader CLIP',
        'LoRA Loader CLIP',
      ]);
      fireEvent.change(clip, { target: { value: linkSourceValue('lora', 'CLIP') } });
      expect(onConnectNodes).toHaveBeenCalledWith({
        sourceNodeId: 'lora',
        sourceOutput: 'CLIP',
        targetNodeId: 'negative',
        targetInput: 'clip',
      });

      fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));
      expect(Array.from((screen.getByLabelText('negative input') as HTMLSelectElement).options).map((o) => o.textContent)).toEqual([
        'Not connected',
        'Prompt Encode CONDITIONING',
        'Negative Encode CONDITIONING',
      ]);
    });

    it('starts a connection from the chosen output and lands it on the input of that type', () => {
      const { onConnectNodes } = renderBuiltIn();
      fireEvent.click(screen.getByRole('button', { name: 'Model Loader node' }));

      const output = screen.getByLabelText('Output to connect') as HTMLSelectElement;
      expect(Array.from(output.options).map((option) => option.value)).toEqual(['MODEL', 'CLIP', 'VAE']);
      fireEvent.change(output, { target: { value: 'CLIP' } });
      fireEvent.click(screen.getByRole('button', { name: 'Start connection from selected node' }));
      expect(screen.getByText('Select the node to connect Model Loader CLIP to.')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Prompt Encode node' }));
      expect(onConnectNodes).toHaveBeenCalledWith({
        sourceNodeId: 'model',
        sourceOutput: 'CLIP',
        targetNodeId: 'prompt',
        targetInput: 'clip',
      });
      // Announced politely (the zoom level is the editor's other status).
      expect(
        screen.getByText('Connected Model Loader CLIP to Prompt Encode clip.').closest('[role="status"]'),
      ).not.toBeNull();
    });

    it('refuses a target with no input of that type, saying why', () => {
      const { onConnectNodes } = renderBuiltIn();
      fireEvent.click(screen.getByRole('button', { name: 'Model Loader node' }));
      fireEvent.change(screen.getByLabelText('Output to connect'), { target: { value: 'CLIP' } });
      fireEvent.click(screen.getByRole('button', { name: 'Start connection from selected node' }));
      fireEvent.click(screen.getByRole('button', { name: 'VAE Decode node' }));

      expect(onConnectNodes).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'VAE Decode has no CLIP input, so Model Loader CLIP cannot connect to it.',
      );
    });

    it('cancels a connection with the Cancel button or Escape', () => {
      const { onConnectNodes } = renderBuiltIn();
      fireEvent.click(screen.getByRole('button', { name: 'Prompt Encode node' }));
      fireEvent.click(screen.getByRole('button', { name: 'Start connection from selected node' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel connection' }));
      expect(screen.queryByText(/Select the node to connect/)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Sampler node' }));
      expect(onConnectNodes).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Start connection from selected node' }));
      fireEvent.keyDown(screen.getByRole('button', { name: 'Prompt Encode node' }), { key: 'Escape' });
      expect(screen.queryByText(/Select the node to connect/)).not.toBeInTheDocument();
    });

    it('offers no connection from a node without outputs', () => {
      renderBuiltIn();
      fireEvent.click(screen.getByRole('button', { name: 'Save Output node' }));
      expect(screen.queryByRole('button', { name: 'Start connection from selected node' })).not.toBeInTheDocument();
    });

    it('draws two links between the same pair of nodes apart', () => {
      const graphWithLora = structuredClone(builtIn);
      graphWithLora.nodes.lora = {
        id: 'lora',
        classType: 'LoraLoader',
        label: 'LoRA Loader',
        position: { x: 200, y: 400 },
        inputs: {},
      };
      graphWithLora.edges.push(
        { id: 'edge-a', sourceNodeId: 'model', sourceOutput: 'MODEL', targetNodeId: 'lora', targetInput: 'model' },
        { id: 'edge-b', sourceNodeId: 'model', sourceOutput: 'CLIP', targetNodeId: 'lora', targetInput: 'clip' },
      );
      renderBuiltIn({}, graphWithLora);
      const first = screen.getByRole('button', { name: 'Model Loader MODEL to LoRA Loader model link' });
      const second = screen.getByRole('button', { name: 'Model Loader CLIP to LoRA Loader clip link' });
      expect(first.style.top).not.toBe(second.style.top);
    });
  });

  describe('LoRA Loader inspector (#43)', () => {
    const loraGraph: WorkflowGraph = {
      nodes: {
        ...graph.nodes,
        'lora-1': {
          id: 'lora-1',
          classType: 'LoraLoader',
          label: 'LoRA Loader',
          position: { x: 200, y: 220 },
          inputs: {
            model: { kind: 'link', nodeId: 'model', output: 'MODEL' },
            lora_name: { kind: 'literal', value: 'flux-ink.safetensors' },
            strength_model: { kind: 'literal', value: 0.8 },
          },
        },
      },
      edges: graph.edges,
    };

    const loraOptions = [
      { value: 'flux-ink.safetensors', label: 'Flux Ink', compatible: true },
      { value: 'detail-tweaker-xl.safetensors', label: 'Detail Tweaker', compatible: false },
    ];

    function renderLoraEditor(onUpdateNodeInput = vi.fn()) {
      render(
        <WorkflowGraphEditor
          graph={loraGraph}
          onMoveNode={() => {}}
          onAddNode={() => {}}
          onConnectNodes={() => {}}
          onDeleteSelection={() => {}}
          loraOptions={loraOptions}
          onUpdateNodeInput={onUpdateNodeInput}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'LoRA Loader node' }));
      return onUpdateNodeInput;
    }

    it('offers the installed-LoRA library with the current selection applied', () => {
      renderLoraEditor();

      const select = screen.getByLabelText('LoRA selection') as HTMLSelectElement;
      expect(select.value).toBe('flux-ink.safetensors');
      const optionLabels = Array.from(select.options).map((option) => option.textContent);
      expect(optionLabels).toContain('Flux Ink');
      expect(optionLabels.some((label) => label?.startsWith('Detail Tweaker'))).toBe(true);
    });

    it('disables base-architecture-incompatible LoRAs', () => {
      renderLoraEditor();

      const select = screen.getByLabelText('LoRA selection') as HTMLSelectElement;
      const incompatible = Array.from(select.options).find(
        (option) => option.value === 'detail-tweaker-xl.safetensors',
      );
      expect(incompatible?.disabled).toBe(true);
    });

    it('writes the selection through onUpdateNodeInput', () => {
      const onUpdateNodeInput = renderLoraEditor();

      fireEvent.change(screen.getByLabelText('LoRA selection'), {
        target: { value: 'flux-ink.safetensors' },
      });

      expect(onUpdateNodeInput).toHaveBeenCalledWith('lora-1', 'lora_name', 'flux-ink.safetensors');
    });

    it('writes the model strength through onUpdateNodeInput as a number', () => {
      const onUpdateNodeInput = renderLoraEditor();

      fireEvent.change(screen.getByLabelText('LoRA model strength'), {
        target: { value: '1.25' },
      });

      expect(onUpdateNodeInput).toHaveBeenCalledWith('lora-1', 'strength_model', 1.25);
    });

    it('explains the empty state when no LoRAs are installed', () => {
      render(
        <WorkflowGraphEditor
          graph={loraGraph}
          onMoveNode={() => {}}
          onAddNode={() => {}}
          onConnectNodes={() => {}}
          onDeleteSelection={() => {}}
          loraOptions={[]}
          onUpdateNodeInput={() => {}}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'LoRA Loader node' }));

      expect(screen.getByText(/no loras installed/i)).toBeInTheDocument();
    });
  });

  describe('viewport (pan and zoom)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    function renderEditor(props: Partial<React.ComponentProps<typeof WorkflowGraphEditor>> = {}) {
      return render(
        <WorkflowGraphEditor
          graph={graph}
          onMoveNode={() => {}}
          onAddNode={() => {}}
          onConnectNodes={() => {}}
          onDeleteSelection={() => {}}
          {...props}
        />
      );
    }

    it('restores the saved pan and zoom on mount', () => {
      renderEditor({ graph: { ...graph, viewport: { x: 120, y: 60, zoom: 1.5 } } });

      const viewport = screen.getByTestId('workflow-graph-viewport');
      expect(viewport.scrollLeft).toBe(120);
      expect(viewport.scrollTop).toBe(60);
      expect(screen.getByLabelText('Graph zoom level')).toHaveTextContent('150%');
      expect(screen.getByTestId('workflow-graph-canvas')).toHaveStyle({ transform: 'scale(1.5)' });
    });

    it('saves the pan once scrolling settles, not on every scroll event', () => {
      vi.useFakeTimers();
      const onViewportChange = vi.fn();
      renderEditor({ onViewportChange });

      const viewport = screen.getByTestId('workflow-graph-viewport');
      viewport.scrollLeft = 40;
      fireEvent.scroll(viewport);
      viewport.scrollLeft = 90;
      viewport.scrollTop = 30;
      fireEvent.scroll(viewport);
      expect(onViewportChange).not.toHaveBeenCalled();

      vi.advanceTimersByTime(VIEWPORT_SETTLE_MS);
      expect(onViewportChange).toHaveBeenCalledTimes(1);
      expect(onViewportChange).toHaveBeenCalledWith({ x: 90, y: 30, zoom: 1 });

      // An unchanged position is not written again.
      fireEvent.scroll(viewport);
      vi.advanceTimersByTime(VIEWPORT_SETTLE_MS);
      expect(onViewportChange).toHaveBeenCalledTimes(1);
    });

    it('zooms with the toolbar within bounds and saves the zoom', () => {
      vi.useFakeTimers();
      const onViewportChange = vi.fn();
      renderEditor({ onViewportChange, graph: { ...graph, viewport: { x: 0, y: 0, zoom: 1.9 } } });

      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      expect(screen.getByLabelText('Graph zoom level')).toHaveTextContent('200%');
      expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();

      vi.advanceTimersByTime(VIEWPORT_SETTLE_MS);
      expect(onViewportChange).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 2 }));

      fireEvent.click(screen.getByRole('button', { name: 'Reset graph view' }));
      vi.advanceTimersByTime(VIEWPORT_SETTLE_MS);
      expect(onViewportChange).toHaveBeenLastCalledWith({ x: 0, y: 0, zoom: 1 });
      expect(screen.getByLabelText('Graph zoom level')).toHaveTextContent('100%');
    });

    it('zooms with Ctrl + wheel', () => {
      renderEditor();
      fireEvent.wheel(screen.getByTestId('workflow-graph-viewport'), { deltaY: -100, ctrlKey: true });
      expect(screen.getByLabelText('Graph zoom level')).toHaveTextContent('110%');
    });

    it('flushes a still-settling gesture when the editor unmounts', () => {
      vi.useFakeTimers();
      const onViewportChange = vi.fn();
      const { unmount } = renderEditor({ onViewportChange });
      const viewport = screen.getByTestId('workflow-graph-viewport');
      viewport.scrollTop = 75;
      fireEvent.scroll(viewport);

      unmount();
      expect(onViewportChange).toHaveBeenCalledWith({ x: 0, y: 75, zoom: 1 });
    });

    it('converts drag distance into graph units while zoomed', () => {
      const onMoveNode = vi.fn();
      renderEditor({ onMoveNode, graph: { ...graph, viewport: { x: 0, y: 0, zoom: 2 } } });

      const node = screen.getByRole('button', { name: 'Prompt Encode node' });
      fireEvent.pointerDown(node, { clientX: 50, clientY: 90, pointerId: 1 });
      fireEvent.pointerUp(window, { clientX: 90, clientY: 130, pointerId: 1 });

      expect(onMoveNode).toHaveBeenCalledWith('prompt', { x: 60, y: 100 });
    });
  });
});
