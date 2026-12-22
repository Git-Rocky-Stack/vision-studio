import { memo, useState, useMemo } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { useAppStore } from '@/store/appStore';
import { useAssetsById } from '@/features/assets/assetIndex';
import { CollectionCard } from '@/components/collections/CollectionCard';
import { CollectionDetail } from '@/components/collections/CollectionDetail';
import { AnalyzeButton } from '@/components/collections/AnalyzeButton';
import { SmartCollectionDialog } from '@/components/collections/SmartCollectionDialog';

type CategoryFilter = 'all' | 'manual' | 'smart' | 'tagged' | 'untagged';

/** "New Collection", then "New Collection 2", ... so new cards are tellable apart. */
export function nextCollectionName(existing: readonly string[]): string {
  const base = 'New Collection';
  if (!existing.includes(base)) return base;
  let n = 2;
  while (existing.includes(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

export const CollectionsPage = memo(function CollectionsPage() {
  const collections = useAppStore((s) => s.collections);
  const assetMetadata = useAppStore((s) => s.assetMetadata);
  const assetsById = useAssetsById();
  const createCollection = useAppStore((s) => s.createCollection);
  const activeCollectionId = useAppStore((s) => s.activeCollectionId);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [smartEditorOpen, setSmartEditorOpen] = useState(false);

  const activeCollection = collections.find((c) => c.id === activeCollectionId) ?? null;

  const filtered = useMemo(() => {
    let result = collections;

    if (category === 'manual') result = result.filter((c) => c.type === 'manual');
    else if (category === 'smart') result = result.filter((c) => c.type === 'smart');
    else if (category === 'tagged') {
      // Fully analysed: holds assets, and every one of them has metadata.
      // Ids whose asset left the library (kept by older builds) do not count.
      result = result.filter((c) => {
        const live = c.assetIds.filter((id) => assetsById.has(id));
        return live.length > 0 && live.every((id) => assetMetadata.has(id));
      });
    } else if (category === 'untagged') {
      // Still has analysis outstanding on at least one member asset.
      result = result.filter((c) => c.assetIds.some((id) => assetsById.has(id) && !assetMetadata.has(id)));
    }

    if (search) {
      const q = search.toLowerCase();
      result = result.filter((c) => c.name.toLowerCase().includes(q));
    }

    return result;
  }, [collections, category, search, assetMetadata, assetsById]);

  const categories: { id: CategoryFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'manual', label: 'Manual' },
    { id: 'smart', label: 'Smart' },
    { id: 'tagged', label: 'Tagged' },
    { id: 'untagged', label: 'Untagged' },
  ];

  return (
    <div className="flex h-full flex-col bg-void">
      {/* Header */}
      <header className="flex items-center gap-3 border-b border-border px-6 py-4">
        <h1 className="type-title flex-1">Collections</h1>
        <AnalyzeButton className="mr-1" />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setSmartEditorOpen(true)}
          aria-haspopup="dialog"
        >
          Smart Collection
        </Button>
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={() =>
            createCollection({ name: nextCollectionName(collections.map((c) => c.name)), type: 'manual' })
          }
        >
          New Collection
        </Button>
      </header>

      {/* Search & Filters */}
      <div className="flex items-center gap-3 border-b border-border px-6 py-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search collections"
          className="recessed-well min-w-0 flex-1 max-w-md px-3 py-2 text-text-primary placeholder:text-text-muted focus:border-accent-primary"
          aria-label="Search collections"
        />
        {/* Filter toggles, not tabs: there is one grid, not a panel per tab. */}
        <div className={SEGMENT_GROUP_CLASS} role="group" aria-label="Collection categories">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              aria-pressed={category === cat.id}
              onClick={() => setCategory(cat.id)}
              className={segmentClass(category === cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Collection grid */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-6">
          {filtered.length === 0 ? (
            collections.length === 0 ? (
              // No action here: New Collection is in the header directly above.
              <EmptyState
                title="No collections yet"
                description="Create a collection to organize your assets by hand, or a smart collection that fills itself from rules."
              />
            ) : (
              <EmptyState
                title="No matches"
                description="No collection matches the current search or filter."
              />
            )
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
              <AnimatePresence mode="popLayout">
                {filtered.map((collection) => (
                  <CollectionCard key={collection.id} collection={collection} />
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>

        {activeCollection && <CollectionDetail collection={activeCollection} />}
      </div>

      <SmartCollectionDialog open={smartEditorOpen} onClose={() => setSmartEditorOpen(false)} />
    </div>
  );
});
