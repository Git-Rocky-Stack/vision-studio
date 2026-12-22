import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitForElementToBeRemoved, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useAppStore } from '@/store/appStore';
import type { AssetRecord } from '@/types/assets';
import { CollectionsPage } from '@/pages/CollectionsPage';

// jsdom has no layout, so render every virtual row of the detail grid.
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 100,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, key: index, start: index * 100 })),
    measure: () => {},
  }),
}));

function seedAssets(...prompts: string[]) {
  const assets: AssetRecord[] = prompts.map((prompt, i) => ({
    id: `asset-${i}`,
    jobId: `job-${i}`,
    name: `render-${i}.png`,
    type: 'image',
    path: `C:/out/render-${i}.png`,
    previewUrl: `file:///C:/out/render-${i}.png`,
    thumbnail: `file:///C:/out/thumb-${i}.png`,
    createdAt: new Date(1_700_000_000_000 + i * 1000).toISOString(),
    prompt,
    negativePrompt: '',
    model: 'sdxl',
    favorite: false,
    params: {},
  }));
  useAppStore.setState({ assetLibrary: assets });
}

describe('CollectionsPage', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState());
  });
  afterEach(cleanup);

  it('renders the collections heading', () => {
    render(<CollectionsPage />);
    expect(screen.getByText('Collections')).toBeInTheDocument();
  });

  // The title carried a class that no stylesheet defines, so it rendered as
  // unstyled body text beside pages whose titles are 18px semibold.
  it('titles the page with the shared page-title treatment', () => {
    render(<CollectionsPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Collections' })).toHaveClass('type-title');
  });

  it('shows empty state when no collections', () => {
    render(<CollectionsPage />);
    expect(screen.getByText('No collections yet')).toBeInTheDocument();
  });

  it('renders category filters as pressed toggles, including Smart now that smart collections can be built', () => {
    render(<CollectionsPage />);
    const filters = screen.getByRole('group', { name: 'Collection categories' });
    expect(within(filters).getByRole('button', { name: 'All', pressed: true })).toBeInTheDocument();
    expect(within(filters).getByRole('button', { name: 'Smart', pressed: false })).toBeInTheDocument();
    expect(within(filters).getByRole('button', { name: 'Manual', pressed: false })).toBeInTheDocument();
  });

  it('draws filters as segments and every control as words, with no icons', () => {
    useAppStore.getState().createCollection({ name: 'My Favorites', type: 'manual' });
    const { container } = render(<CollectionsPage />);
    const filters = screen.getByRole('group', { name: 'Collection categories' });
    expect(within(filters).getByRole('button', { name: 'All' })).toHaveClass('vs-segment', 'selected-cap');
    expect(within(filters).getByRole('button', { name: 'Manual' })).not.toHaveClass('selected-cap');
    expect(screen.getByRole('button', { name: 'Rename My Favorites' })).toHaveTextContent('Rename');
    expect(screen.getByRole('button', { name: 'Delete My Favorites' })).toHaveTextContent('Delete');
    expect(screen.getByPlaceholderText('Search collections')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('creates a new collection on button click', async () => {
    const user = userEvent.setup();
    render(<CollectionsPage />);
    const newButton = screen.getByRole('button', { name: /new collection/i });
    await user.click(newButton);
    expect(useAppStore.getState().collections).toHaveLength(1);
  });

  it('displays collection cards', () => {
    useAppStore.getState().createCollection({ name: 'My Favorites', type: 'manual' });
    render(<CollectionsPage />);
    expect(screen.getByText('My Favorites')).toBeInTheDocument();
  });

  it('filters to collections whose assets are all tagged', async () => {
    const user = userEvent.setup();
    seedAssets('a cinematic portrait', 'a serene landscape');
    const store = useAppStore.getState();
    store.createCollection({ name: 'Tagged Set', type: 'manual' });
    store.createCollection({ name: 'Untagged Set', type: 'manual' });
    const [tagged, untagged] = useAppStore.getState().collections;
    store.addAssetToCollection(tagged.id, 'asset-0');
    store.addAssetToCollection(untagged.id, 'asset-1');
    store.analyzeAssets(['asset-0']);

    render(<CollectionsPage />);
    await user.click(screen.getByRole('button', { name: 'Tagged' }));

    // The grid is inside <AnimatePresence>, so a filtered-out card leaves via
    // its exit animation rather than unmounting synchronously.
    await waitForElementToBeRemoved(() => screen.queryByText('Untagged Set'));
    expect(screen.getByText('Tagged Set')).toBeInTheDocument();
  });

  it('filters to collections still holding untagged assets', async () => {
    const user = userEvent.setup();
    seedAssets('a cinematic portrait', 'a serene landscape');
    const store = useAppStore.getState();
    store.createCollection({ name: 'Tagged Set', type: 'manual' });
    store.createCollection({ name: 'Untagged Set', type: 'manual' });
    const [tagged, untagged] = useAppStore.getState().collections;
    store.addAssetToCollection(tagged.id, 'asset-0');
    store.addAssetToCollection(untagged.id, 'asset-1');
    store.analyzeAssets(['asset-0']);

    render(<CollectionsPage />);
    await user.click(screen.getByRole('button', { name: 'Untagged' }));

    await waitForElementToBeRemoved(() => screen.queryByText('Tagged Set'));
    expect(screen.getByText('Untagged Set')).toBeInTheDocument();
  });

  // Ids of deleted assets (kept by older builds) used to decide the filter:
  // one with no metadata made a fully analysed collection "untagged", and
  // one whose metadata was left behind made an empty collection "tagged".
  function seedWithDeletedIds() {
    seedAssets('a cinematic portrait', 'a serene landscape');
    const store = useAppStore.getState();
    const analysed = store.createCollection({ name: 'Analysed', type: 'manual' });
    const leftovers = store.createCollection({ name: 'Leftovers', type: 'manual' });
    store.analyzeAssets(['asset-0']);
    useAppStore.setState((state) => ({
      collections: state.collections.map((c) =>
        c.id === analysed.id
          ? { ...c, assetIds: ['asset-0', 'deleted-unanalysed'] }
          : c.id === leftovers.id
            ? { ...c, assetIds: ['deleted-analysed'] }
            : c,
      ),
      assetMetadata: new Map([...state.assetMetadata, ['deleted-analysed', state.assetMetadata.get('asset-0')!]]),
    }));
  }

  it('judges Tagged by the assets still in the library', async () => {
    const user = userEvent.setup();
    seedWithDeletedIds();
    render(<CollectionsPage />);

    await user.click(screen.getByRole('button', { name: 'Tagged' }));

    await waitForElementToBeRemoved(() => screen.queryByText('Leftovers'));
    expect(screen.getByText('Analysed')).toBeInTheDocument();
  });

  it('judges Untagged by the assets still in the library', async () => {
    const user = userEvent.setup();
    seedWithDeletedIds();
    render(<CollectionsPage />);

    await user.click(screen.getByRole('button', { name: 'Untagged' }));

    expect(await screen.findByText('No matches')).toBeInTheDocument();
  });

  it('shows the real asset thumbnails on a collection card', () => {
    seedAssets('a cinematic portrait');
    const store = useAppStore.getState();
    store.createCollection({ name: 'My Favorites', type: 'manual' });
    store.addAssetToCollection(useAppStore.getState().collections[0].id, 'asset-0');

    render(<CollectionsPage />);

    const thumb = screen.getByRole('img', { name: /render-0\.png/i });
    expect(thumb).toHaveAttribute('src', 'file:///C:/out/thumb-0.png');
  });

  it('previews a video record held in its persisted form (no stored thumbnail) as its placeholder', () => {
    useAppStore.setState({
      assetLibrary: [
        {
          id: 'video-0',
          jobId: 'job-v',
          name: 'clip-0.mp4',
          type: 'video',
          path: 'C:/out/clip-0.mp4',
          previewUrl: '',
          thumbnail: '',
          createdAt: new Date(1_700_000_000_000).toISOString(),
          prompt: 'a drone shot',
          negativePrompt: '',
          favorite: false,
          params: {},
        },
      ],
    });
    const store = useAppStore.getState();
    store.createCollection({ name: 'Clips', type: 'manual' });
    store.addAssetToCollection(useAppStore.getState().collections[0].id, 'video-0');

    render(<CollectionsPage />);

    const thumb = screen.getByRole('img', { name: /clip-0\.mp4/i });
    expect(thumb.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
  });

  it('selects a collection when its card is activated', async () => {
    const user = userEvent.setup();
    useAppStore.getState().createCollection({ name: 'My Favorites', type: 'manual' });
    const id = useAppStore.getState().collections[0].id;

    render(<CollectionsPage />);
    await user.click(screen.getByRole('button', { name: /my favorites collection/i }));

    expect(useAppStore.getState().activeCollectionId).toBe(id);
  });

  it('surfaces the tags a smart collection actually matches on', () => {
    useAppStore.getState().createSmartCollection({
      name: 'Cinematic',
      smartQuery: { tags: ['cinematic', 'moody'] },
    });

    render(<CollectionsPage />);

    expect(screen.getByText('cinematic')).toBeInTheDocument();
    expect(screen.getByText('moody')).toBeInTheDocument();
  });

  it('says No matches when a search filters every collection out', async () => {
    const user = userEvent.setup();
    useAppStore.getState().createCollection({ name: 'Portraits', type: 'manual' });
    render(<CollectionsPage />);
    await user.type(screen.getByLabelText('Search collections'), 'zzz');

    expect(await screen.findByText('No matches')).toBeInTheDocument();
    expect(screen.queryByText('No collections yet')).toBeNull();
  });

  it('names new collections distinctly', async () => {
    const user = userEvent.setup();
    render(<CollectionsPage />);
    await user.click(screen.getByRole('button', { name: /^new collection$/i }));
    await user.click(screen.getByRole('button', { name: /^new collection$/i }));
    expect(useAppStore.getState().collections.map((c) => c.name)).toEqual(['New Collection', 'New Collection 2']);
  });

  it('renames a collection inline', async () => {
    const user = userEvent.setup();
    useAppStore.getState().createCollection({ name: 'Old', type: 'manual' });
    render(<CollectionsPage />);
    await user.click(screen.getByRole('button', { name: 'Rename Old' }));
    const input = screen.getByRole('textbox', { name: 'Rename Old' });
    await user.clear(input);
    await user.type(input, 'Hero shots{Enter}');

    expect(useAppStore.getState().collections[0].name).toBe('Hero shots');
  });

  it('deletes a collection only after confirmation', async () => {
    const user = userEvent.setup();
    useAppStore.getState().createCollection({ name: 'Doomed', type: 'manual' });
    render(<CollectionsPage />);

    await user.click(screen.getByRole('button', { name: 'Delete Doomed' }));
    expect(useAppStore.getState().collections).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Delete collection' }));

    expect(useAppStore.getState().collections).toHaveLength(0);
  });

  it("opens the active collection's assets and removes one", async () => {
    const user = userEvent.setup();
    seedAssets('a cinematic portrait', 'a serene landscape');
    const collection = useAppStore.getState().createCollection({ name: 'Picks', type: 'manual' });
    useAppStore.getState().addAssetToCollection(collection.id, 'asset-0');
    useAppStore.getState().addAssetToCollection(collection.id, 'asset-1');
    render(<CollectionsPage />);

    await user.click(screen.getByRole('button', { name: /picks collection/i }));
    const detail = screen.getByRole('region', { name: 'Picks assets' });
    expect(detail).toHaveTextContent('render-0.png');

    await user.click(screen.getByRole('button', { name: 'Remove render-0.png from Picks' }));
    expect(useAppStore.getState().collections[0].assetIds).toEqual(['asset-1']);
  });

  // Builds before deletes pruned collections saved the ids of assets that are
  // gone; the card counted them and the detail view had nothing to show.
  it('counts and shows only the assets still in the library', async () => {
    const user = userEvent.setup();
    seedAssets('a cinematic portrait', 'a serene landscape');
    const collection = useAppStore.getState().createCollection({ name: 'Picks', type: 'manual' });
    useAppStore.setState((state) => ({
      collections: state.collections.map((c) =>
        c.id === collection.id ? { ...c, assetIds: ['asset-0', 'deleted-asset', 'asset-1', 'another-gone'] } : c,
      ),
    }));
    render(<CollectionsPage />);

    const card = screen.getByRole('button', { name: 'Picks collection, 2 assets' });
    expect(screen.getByText('2 assets')).toBeInTheDocument();

    await user.click(card);
    const detail = screen.getByRole('region', { name: 'Picks assets' });
    expect(within(detail).getAllByRole('figure')).toHaveLength(2);
    expect(within(detail).getByText('2 assets')).toBeInTheDocument();
  });
});
