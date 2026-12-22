import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/appStore';

const startPipelineRun = vi.fn(async () => ({ executionId: 'e1', status: 'complete' as const }));
const cancelPipelineRun = vi.fn();

vi.mock('@/features/pipeline/runPipelineExecution', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/pipeline/runPipelineExecution')>();
  return {
    ...actual,
    startPipelineRun: (...args: unknown[]) => startPipelineRun(...(args as [])),
    cancelPipelineRun: (...args: unknown[]) => cancelPipelineRun(...(args as [])),
  };
});

import { PipelineBuilder } from './PipelineBuilder';
import { isWorkspaceShortcutBlocked } from '@/utils/modalGuard';

function pipelineNamed(name: string) {
  return useAppStore.getState().pipelines.find((p) => p.name === name)!;
}

describe('PipelineBuilder', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    startPipelineRun.mockClear();
    cancelPipelineRun.mockClear();
  });
  afterEach(cleanup);

  it('has no do-nothing Save button', () => {
    render(<PipelineBuilder pipeline={pipelineNamed('Upscale 4x')} />);
    expect(screen.queryByRole('button', { name: /save pipeline/i })).toBeNull();
  });

  it('runs the pipeline on the image open on the Edit canvas', () => {
    useAppStore.getState().setCurrentImage('preview.png', 'C:/assets/a.png');
    const pipeline = pipelineNamed('Upscale 4x');
    render(<PipelineBuilder pipeline={pipeline} />);
    fireEvent.click(screen.getByRole('button', { name: 'Run pipeline' }));
    expect(startPipelineRun).toHaveBeenCalledWith(pipeline.id, 'C:/assets/a.png');
  });

  it('disables Run and says plainly why for a saved pipeline with a Custom step', () => {
    useAppStore.getState().setCurrentImage('preview.png', 'C:/assets/a.png');
    useAppStore.getState().createPipeline({
      name: 'Old Custom',
      description: '',
      steps: [{ id: 'c1', type: 'custom', label: 'Custom', params: {}, enabled: true }],
    });
    render(<PipelineBuilder pipeline={pipelineNamed('Old Custom')} />);
    const run = screen.getByRole('button', { name: 'Run pipeline' });
    expect(run).toBeDisabled();
    expect(run.getAttribute('title')).toMatch(/Custom steps cannot run/);
    expect(screen.getByText(/Custom steps cannot run in Vision Studio/)).toBeInTheDocument();
  });

  it('runs the Denoise Clean and HDR Enhance built-ins', () => {
    useAppStore.getState().setCurrentImage('preview.png', 'C:/assets/a.png');
    for (const name of ['Denoise Clean', 'HDR Enhance']) {
      const { unmount } = render(<PipelineBuilder pipeline={pipelineNamed(name)} />);
      fireEvent.click(screen.getByRole('button', { name: 'Run pipeline' }));
      expect(startPipelineRun).toHaveBeenLastCalledWith(pipelineNamed(name).id, 'C:/assets/a.png');
      unmount();
    }
  });

  it('offers Cancel while the latest run is in flight', () => {
    const pipeline = pipelineNamed('Upscale 4x');
    const id = useAppStore.getState().runPipeline(pipeline.id, 'C:/assets/a.png')!;
    useAppStore.getState().updatePipelineExecution(id, { status: 'running' });
    render(<PipelineBuilder pipeline={pipeline} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel pipeline run' }));
    expect(cancelPipelineRun).toHaveBeenCalledWith(id);
  });

  it('asks before deleting a pipeline and keeps it on cancel', () => {
    const source = pipelineNamed('Upscale 4x');
    useAppStore.getState().duplicatePipeline(source.id, 'My Pipeline');
    const mine = pipelineNamed('My Pipeline');
    render(<PipelineBuilder pipeline={mine} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete pipeline' }));
    const confirm = screen.getByRole('dialog', { name: 'Delete Pipeline' });
    expect(confirm).toHaveTextContent('Delete the pipeline "My Pipeline"');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(useAppStore.getState().pipelines.some((p) => p.id === mine.id)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Delete pipeline' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Delete Pipeline' })).getByRole('button', { name: 'Delete Pipeline' }),
    );
    expect(useAppStore.getState().pipelines.some((p) => p.id === mine.id)).toBe(false);
  });

  it('offers no delete for a built-in pipeline', () => {
    render(<PipelineBuilder pipeline={pipelineNamed('Upscale 4x')} />);
    expect(screen.queryByRole('button', { name: 'Delete pipeline' })).toBeNull();
  });

  it('labels a built-in pipeline read-only and renames only user pipelines', () => {
    const { unmount } = render(<PipelineBuilder pipeline={pipelineNamed('Upscale 4x')} />);
    expect(screen.getByRole('heading', { name: 'Upscale 4x' })).toBeInTheDocument();
    expect(screen.getByText('Built-in')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rename pipeline' })).toBeNull();
    unmount();

    useAppStore.getState().duplicatePipeline(pipelineNamed('Upscale 4x').id, 'My Pipeline');
    render(<PipelineBuilder pipeline={pipelineNamed('My Pipeline')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename pipeline' }));
    const field = screen.getByRole('textbox', { name: 'Pipeline name' });
    fireEvent.change(field, { target: { value: 'Renamed' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(useAppStore.getState().pipelines.some((p) => p.name === 'Renamed')).toBe(true);
  });

  // The rename field's Escape used to reach the window unclaimed, so the review
  // dock drawer closed with it.
  it('claims the Escape that cancels a rename, so the workspace behind ignores it', () => {
    const workspaceEscape = vi.fn();
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isWorkspaceShortcutBlocked(event)) workspaceEscape();
    };
    window.addEventListener('keydown', onWindowKeyDown);
    try {
      useAppStore.getState().duplicatePipeline(pipelineNamed('Upscale 4x').id, 'My Pipeline');
      render(<PipelineBuilder pipeline={pipelineNamed('My Pipeline')} />);
      fireEvent.click(screen.getByRole('button', { name: 'Rename pipeline' }));
      const field = screen.getByRole('textbox', { name: 'Pipeline name' });
      fireEvent.change(field, { target: { value: 'Half typed' } });

      fireEvent.keyDown(field, { key: 'Escape' });

      expect(screen.queryByRole('textbox', { name: 'Pipeline name' })).toBeNull();
      expect(useAppStore.getState().pipelines.some((p) => p.name === 'Half typed')).toBe(false);
      expect(workspaceEscape).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', onWindowKeyDown);
    }
  });

  it('carries words, not icons, on every control', () => {
    useAppStore.getState().duplicatePipeline(pipelineNamed('Upscale 4x').id, 'My Pipeline');
    const { container } = render(<PipelineBuilder pipeline={pipelineNamed('My Pipeline')} />);
    expect(container.querySelector('svg')).toBeNull();
    for (const name of ['Run pipeline', 'Duplicate pipeline']) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveClass('mono-label');
      expect(button.textContent?.trim()).not.toBe('');
    }
    expect(screen.getByRole('button', { name: 'Remove Upscale 4x' })).toHaveTextContent('Remove');
  });

  it('offers no step edits on a built-in pipeline and says how to change it', () => {
    render(<PipelineBuilder pipeline={pipelineNamed('HDR Enhance')} />);

    expect(screen.getByText(/Built-in pipelines are read-only/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add step' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();

    // Selecting a step still shows its run preview, but no settings to edit.
    fireEvent.click(screen.getByRole('button', { name: 'HDR Color step 1' }));
    expect(screen.queryByRole('heading', { name: /settings/ })).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.getByText('No preview')).toBeInTheDocument();
  });

  it('duplicates a built-in into an editable copy and opens it', () => {
    const builtIn = pipelineNamed('HDR Enhance');
    render(<PipelineBuilder pipeline={builtIn} />);

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate pipeline' }));

    const copy = pipelineNamed('HDR Enhance Copy');
    expect(copy.isBuiltIn).toBe(false);
    expect(copy.steps).toEqual(builtIn.steps);
    expect(useAppStore.getState().activePipelineId).toBe(copy.id);
  });
});
