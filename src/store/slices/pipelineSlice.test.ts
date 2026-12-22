import { describe, expect, it, beforeEach } from 'vitest';
import { findStyleTransferPreset } from '@/features/edit/styleTransferPresets';
import { useAppStore } from '@/store/appStore';

function resetStore() {
  useAppStore.setState(useAppStore.getInitialState());
}

describe('PipelineStore', () => {
  beforeEach(resetStore);

  it('seeds 6 built-in presets on init', () => {
    const pipelines = useAppStore.getState().pipelines;
    expect(pipelines.filter((p) => p.isBuiltIn)).toHaveLength(6);
  });

  it('built-in presets have correct names', () => {
    const builtIn = useAppStore.getState().pipelines.filter((p) => p.isBuiltIn);
    const names = builtIn.map((p) => p.name);
    expect(names).toContain('Upscale 4x');
    expect(names).toContain('Face Restore');
    expect(names).toContain('Denoise Clean');
    expect(names).toContain('Background Remove');
    expect(names).toContain('Style Transfer');
    expect(names).toContain('HDR Enhance');
  });

  it('built-in Style Transfer names a style preset the step settings offer', () => {
    const builtIn = useAppStore.getState().pipelines.find((p) => p.id === 'builtin-style-transfer')!;
    const style = builtIn.steps[0].params.style;
    expect(findStyleTransferPreset(style)?.id).toBe(style);
  });

  it('createPipeline adds a user pipeline', () => {
    useAppStore.getState().createPipeline({
      name: 'My Pipeline',
      description: 'Custom pipeline',
      steps: [],
    });
    const userPipelines = useAppStore.getState().pipelines.filter((p) => !p.isBuiltIn);
    expect(userPipelines).toHaveLength(1);
    expect(userPipelines[0].name).toBe('My Pipeline');
  });

  it('duplicatePipeline copies a built-in as user pipeline', () => {
    const builtIn = useAppStore.getState().pipelines.find((p) => p.name === 'Upscale 4x')!;
    useAppStore.getState().duplicatePipeline(builtIn.id, 'Upscale 4x Copy');
    const userPipelines = useAppStore.getState().pipelines.filter((p) => !p.isBuiltIn);
    expect(userPipelines).toHaveLength(1);
    expect(userPipelines[0].name).toBe('Upscale 4x Copy');
    expect(userPipelines[0].steps).toEqual(builtIn.steps);
  });

  it('deletePipeline removes a user pipeline', () => {
    useAppStore.getState().createPipeline({ name: 'To Delete', description: '', steps: [] });
    const userPipeline = useAppStore.getState().pipelines.find((p) => p.name === 'To Delete')!;
    useAppStore.getState().deletePipeline(userPipeline.id);
    expect(useAppStore.getState().pipelines.find((p) => p.name === 'To Delete')).toBeUndefined();
  });

  it('deletePipeline does not remove built-in presets', () => {
    const builtIn = useAppStore.getState().pipelines.find((p) => p.isBuiltIn)!;
    useAppStore.getState().deletePipeline(builtIn.id);
    expect(useAppStore.getState().pipelines.find((p) => p.id === builtIn.id)).toBeDefined();
  });

  it('updatePipeline refuses edits to a built-in preset', () => {
    const builtIn = useAppStore.getState().pipelines.find((p) => p.name === 'HDR Enhance')!;
    const before = structuredClone(builtIn);

    useAppStore.getState().updatePipeline(builtIn.id, {
      name: 'Renamed',
      steps: [{ ...builtIn.steps[0], params: { saturation: 90 }, enabled: false }],
    });

    expect(useAppStore.getState().pipelines.find((p) => p.id === builtIn.id)).toEqual(before);
  });

  it('updatePipeline still edits a duplicated copy of a built-in', () => {
    const builtIn = useAppStore.getState().pipelines.find((p) => p.name === 'HDR Enhance')!;
    useAppStore.getState().duplicatePipeline(builtIn.id, 'My HDR');
    const copy = useAppStore.getState().pipelines.find((p) => p.name === 'My HDR')!;

    useAppStore.getState().updatePipeline(copy.id, { steps: [] });

    expect(useAppStore.getState().pipelines.find((p) => p.id === copy.id)?.steps).toEqual([]);
    expect(useAppStore.getState().pipelines.find((p) => p.id === builtIn.id)?.steps).toHaveLength(2);
  });

  it('runPipeline creates an execution', () => {
    const builtIn = useAppStore.getState().pipelines[0];
    useAppStore.getState().runPipeline(builtIn.id, 'image-1');
    const executions = useAppStore.getState().pipelineExecutions;
    expect(executions).toHaveLength(1);
    expect(executions[0].pipelineId).toBe(builtIn.id);
    expect(executions[0].sourceImageId).toBe('image-1');
    expect(executions[0].status).toBe('queued');
  });

  it('runPipeline returns the new execution id, or null for an unknown pipeline', () => {
    const builtIn = useAppStore.getState().pipelines[0];
    const id = useAppStore.getState().runPipeline(builtIn.id, 'image-1');
    expect(useAppStore.getState().pipelineExecutions[0].id).toBe(id);
    expect(useAppStore.getState().runPipeline('missing', 'image-1')).toBeNull();
  });

  it('updates execution and step results', () => {
    const builtIn = useAppStore.getState().pipelines[0];
    const id = useAppStore.getState().runPipeline(builtIn.id, 'image-1')!;
    useAppStore.getState().updatePipelineExecution(id, { status: 'running' });
    useAppStore.getState().updatePipelineStepResult(id, builtIn.steps[0].id, { status: 'running' });
    const execution = useAppStore.getState().pipelineExecutions[0];
    expect(execution.status).toBe('running');
    expect(execution.stepResults[0].status).toBe('running');
  });

  it('cancelExecution marks a queued execution cancelled', () => {
    const builtIn = useAppStore.getState().pipelines[0];
    useAppStore.getState().runPipeline(builtIn.id, 'image-1');
    const execution = useAppStore.getState().pipelineExecutions[0];
    useAppStore.getState().cancelPipelineExecution(execution.id);
    expect(useAppStore.getState().pipelineExecutions[0].status).toBe('cancelled');
  });

  it('setActivePipelineId sets the active pipeline', () => {
    const builtIn = useAppStore.getState().pipelines[0];
    useAppStore.getState().setActivePipelineId(builtIn.id);
    expect(useAppStore.getState().activePipelineId).toBe(builtIn.id);
  });
});
