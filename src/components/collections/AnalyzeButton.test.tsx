import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useAppStore } from '@/store/appStore';
import type { AssetRecord } from '@/types/assets';

import { AnalyzeButton } from './AnalyzeButton';

function resetStore() {
  useAppStore.setState(useAppStore.getInitialState());
}

function seedAssets(...prompts: string[]) {
  const assets: AssetRecord[] = prompts.map((prompt, i) => ({
    id: `asset-${i}`,
    jobId: `job-${i}`,
    name: `render-${i}.png`,
    type: 'image',
    path: `C:/out/render-${i}.png`,
    previewUrl: `file:///C:/out/render-${i}.png`,
    thumbnail: '',
    createdAt: new Date(1_700_000_000_000 + i * 1000).toISOString(),
    prompt,
    negativePrompt: '',
    model: 'sdxl',
    favorite: false,
    params: {},
  }));
  useAppStore.setState({ assetLibrary: assets });
}

describe('AnalyzeButton', () => {
  beforeEach(resetStore);
  afterEach(cleanup);

  it('reports how many library assets are still untagged', () => {
    seedAssets('a cinematic portrait', 'a serene landscape');
    render(<AnalyzeButton />);
    expect(screen.getByRole('button', { name: /analyze 2 untagged/i })).toBeEnabled();
  });

  it('actually analyses the untagged assets when clicked', () => {
    seedAssets('a cinematic portrait', 'a serene landscape');
    render(<AnalyzeButton />);

    fireEvent.click(screen.getByRole('button', { name: /analyze/i }));

    expect(useAppStore.getState().assetMetadata.size).toBe(2);
  });

  // Nothing left to do is a status, not a dead button.
  it('says everything is tagged as a status, with no button, once nothing is left', () => {
    seedAssets('a cinematic portrait');
    useAppStore.getState().analyzeUntaggedAssets();
    const { container } = render(<AnalyzeButton />);

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('All assets tagged');
    // The status carries the success LED, not an icon.
    expect(container.querySelector('svg')).toBeNull();
    expect(container.querySelector('span[aria-hidden="true"][style]')).not.toBeNull();
  });

  it('offers no no-op action with an empty library', () => {
    const { container } = render(<AnalyzeButton />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it('tells the user when tagging is switched off instead of silently doing nothing', () => {
    seedAssets('a cinematic portrait');
    useAppStore.setState({ taggingMode: 'off' });
    render(<AnalyzeButton />);

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/tagging off/i);
    expect(screen.getByRole('status')).toHaveAttribute('title', 'Asset tagging is switched off in Settings.');
  });
});
