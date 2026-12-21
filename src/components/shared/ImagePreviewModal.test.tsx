import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useAppStore } from '@/store/appStore';
import { useNoticeStore } from '@/features/notices';
import { ImagePreviewModal } from './ImagePreviewModal';
import type { BatchResult } from '@/types/generation';
import type { EditOperation } from '@/features/edit/runEditTool';

const runMock = vi.fn().mockResolvedValue({ ok: true });
const hookState = {
  run: runMock,
  cancel: vi.fn(),
  isRunning: false,
  runningOperation: null as EditOperation | null,
  progress: 0,
  error: null as string | null,
  notice: null as string | null,
  clearFeedback: vi.fn(),
};

vi.mock('@/features/edit/useEditTool', () => ({
  useEditTool: () => hookState,
}));

function makeResult(over: Partial<BatchResult> = {}): BatchResult {
  return {
    id: 'r1',
    batchId: 'b1',
    promptIndex: 0,
    prompt: 'a red apple',
    imagePath: 'http://localhost:8000/outputs/j1/img.png',
    assetPath: 'C:/outputs/j1/img.png',
    seed: 7,
    generationTime: 1.2,
    params: {},
    createdAt: new Date('2026-07-05T00:00:00Z'),
    isFavorite: false,
    ...over,
  };
}

function renderModal(result: BatchResult | null = makeResult()) {
  return render(
    <ImagePreviewModal
      result={result}
      results={result ? [result] : []}
      onClose={vi.fn()}
      onNavigate={vi.fn()}
    />,
  );
}

describe('ImagePreviewModal upscale (#34 real path)', () => {
  afterEach(cleanup);

  beforeEach(() => {
    runMock.mockClear();
    hookState.isRunning = false;
    hookState.runningOperation = null;
    hookState.error = null;
  });

  it('dispatches the real edit upscale job (2x general)', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: /^upscale$/i }));
    expect(runMock).toHaveBeenCalledWith('upscale', {
      source_path: 'C:/outputs/j1/img.png',
      scale: 2,
      model: 'general',
    });
  });

  it('disables the button and shows progress while running', () => {
    hookState.isRunning = true;
    hookState.runningOperation = 'upscale';
    hookState.progress = 40;
    renderModal();
    const button = screen.getByRole('button', { name: /upscaling 40%/i });
    expect(button).toBeDisabled();
  });

  it('dismisses the upscale error with a word button', () => {
    hookState.error = 'Upscale failed.';
    renderModal();
    const dismiss = screen.getByRole('button', { name: 'Dismiss upscale error' });
    expect(dismiss).toHaveTextContent('Dismiss');
    fireEvent.click(dismiss);
    expect(hookState.clearFeedback).toHaveBeenCalled();
  });

  it('renders the honest error from a failed run', () => {
    hookState.error =
      "The AI upscale weights are not installed - install 'edit-realesrgan-x4plus' from the Foundry first.";
    renderModal();
    expect(screen.getByTestId('modal-upscale-error')).toHaveTextContent(
      /install 'edit-realesrgan-x4plus'/,
    );
  });
});

describe('ImagePreviewModal export and collections', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    useNoticeStore.getState().clear();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('reports a failed export instead of ignoring the result', async () => {
    vi.stubGlobal('electron', {
      dialog: { saveFile: vi.fn().mockResolvedValue('D:/img.png') },
      assets: { export: vi.fn().mockResolvedValue({ success: false, error: 'EACCES' }) },
    });
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: /^export$/i }));
    await waitFor(() => expect(useNoticeStore.getState().notices[0]?.message).toBe('Export failed: EACCES'));
  });

  it('adds the result to a collection through its library record', () => {
    useAppStore.setState({
      assetLibrary: [{ id: 'job::img', path: 'C:/outputs/j1/img.png', name: 'img.png' } as never],
    });
    const collection = useAppStore.getState().createCollection({ name: 'Picks', type: 'manual' });
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Add to collection' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Picks' }));

    expect(useAppStore.getState().collections.find((c) => c.id === collection.id)?.assetIds).toEqual(['job::img']);
  });
});

describe('ImagePreviewModal keyboard contract', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('closes on Escape without the key reaching window-level workspace shortcuts', () => {
    const onClose = vi.fn();
    const windowHandler = vi.fn();
    window.addEventListener('keydown', windowHandler);
    const result = makeResult();
    render(<ImagePreviewModal result={result} results={[result]} onClose={onClose} onNavigate={vi.fn()} />);

    fireEvent.keyDown(screen.getByRole('button', { name: 'Close preview' }), { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(windowHandler).not.toHaveBeenCalled();
    window.removeEventListener('keydown', windowHandler);
  });

  it('steps through results with Prev and Next words, and ships no icons', () => {
    const onNavigate = vi.fn();
    const first = makeResult({ id: 'r1' });
    const second = makeResult({ id: 'r2' });
    const third = makeResult({ id: 'r3' });
    render(
      <ImagePreviewModal result={second} results={[first, second, third]} onClose={vi.fn()} onNavigate={onNavigate} />,
    );

    expect(screen.getByRole('dialog').querySelector('svg')).toBeNull();
    const prev = screen.getByRole('button', { name: 'Previous image' });
    const next = screen.getByRole('button', { name: 'Next image' });
    expect(prev).toHaveTextContent('Prev');
    expect(next).toHaveTextContent('Next');
    expect(prev).toHaveClass('mono-label');
    expect(screen.getByText('2 of 3')).toHaveClass('data-mono');

    fireEvent.click(prev);
    expect(onNavigate).toHaveBeenLastCalledWith('r1');
    fireEvent.click(next);
    expect(onNavigate).toHaveBeenLastCalledWith('r3');
  });

  it('lists settings as mono labels and data values, saying when a value was not recorded', () => {
    renderModal(makeResult({ params: { model: 'flux-dev', steps: 25 } }));
    expect(screen.getByText('Model')).toHaveClass('mono-label');
    expect(screen.getByText('flux-dev')).toHaveClass('data-mono');
    expect(screen.getByText('25')).toHaveClass('data-mono');
    expect(screen.getAllByText('Not recorded').length).toBeGreaterThan(0);
  });

  it('steps through results with the arrow keys', () => {
    const onNavigate = vi.fn();
    const first = makeResult({ id: 'r1' });
    const second = makeResult({ id: 'r2' });
    render(<ImagePreviewModal result={first} results={[first, second]} onClose={vi.fn()} onNavigate={onNavigate} />);

    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(onNavigate).toHaveBeenCalledWith('r2');
  });

  it('reports a refused clipboard write instead of failing silently', async () => {
    useNoticeStore.getState().clear();
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: /copy prompt/i }));

    await waitFor(() =>
      expect(useNoticeStore.getState().notices[0]).toMatchObject({
        tone: 'error',
        message: 'Could not copy the prompt to the clipboard.',
      }),
    );
  });
});
