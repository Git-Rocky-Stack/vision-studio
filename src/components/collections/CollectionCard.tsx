import { memo, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { useAssetsById } from '@/features/assets/assetIndex';
import { resolveAssetThumbnail } from '@/features/assets/assetRecords';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useFocusWhen } from '@/hooks/useFocusWhen';
import { TagBadge } from './TagBadge';
import type { Collection, SmartQuery } from '@/types/collections';

/** Thumbnails shown in the card's preview mosaic. */
const PREVIEW_SLOTS = 4;
/** Query tags surfaced on a smart card before collapsing into an "n more" count. */
const VISIBLE_QUERY_TAGS = 3;

/** The non-tag rules of a smart query, as short readable phrases. */
export function describeSmartRules(query: SmartQuery | undefined): string[] {
  if (!query) return [];
  const rules: string[] = [];
  if (query.promptText) rules.push(`prompt: "${query.promptText}"`);
  if (query.model) rules.push(`model: ${query.model}`);
  if (query.dateRange) {
    const { from, to } = query.dateRange;
    const fmt = (ms: number) => new Date(ms).toLocaleDateString();
    if (from > 0 && to < Number.MAX_SAFE_INTEGER) rules.push(`${fmt(from)} to ${fmt(to)}`);
    else if (from > 0) rules.push(`since ${fmt(from)}`);
    else rules.push(`until ${fmt(to)}`);
  }
  return rules;
}

interface CollectionCardProps {
  collection: Collection;
  onClick?: (id: string) => void;
  className?: string;
}

/** One word action on the card's corner row, legible over the preview art. */
const CARD_ACTION_CLASS =
  'mono-label h-7 rounded-md bg-void/80 px-2 text-text-body transition hover:bg-void hover:text-text-primary';

/**
 * One collection tile. The open action is a full-bleed button behind the
 * content (not a role="button" wrapper), so the rename / refresh / delete
 * buttons are siblings of it rather than illegally nested inside it.
 */
export const CollectionCard = memo(function CollectionCard({
  collection,
  onClick,
  className,
}: CollectionCardProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const renameInputRef = useRef<HTMLInputElement>(null);
  // The Rename action unmounts the name it replaces: focus follows into the field.
  useFocusWhen(renameInputRef, isRenaming);
  const [draftName, setDraftName] = useState(collection.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { deleteCollection, renameCollection, refreshSmartCollection, setActiveCollection, activeCollectionId } =
    useAppStore(
      useShallow((s) => ({
        deleteCollection: s.deleteCollection,
        renameCollection: s.renameCollection,
        refreshSmartCollection: s.refreshSmartCollection,
        setActiveCollection: s.setActiveCollection,
        activeCollectionId: s.activeCollectionId,
      })),
    );
  // One shared index per library snapshot - not a new Map per card.
  const assetsById = useAssetsById();

  const commitRename = () => {
    const name = draftName.trim();
    if (name && name !== collection.name) renameCollection(collection.id, name);
    else setDraftName(collection.name);
    setIsRenaming(false);
  };

  const isSmart = collection.type === 'smart';
  const isActive = activeCollectionId === collection.id;

  // Real preview art: the cover asset first (if one is set), then the
  // collection's own assets in order. Only assets that actually resolve to a
  // library record with an image contribute a tile.
  const previews = useMemo(() => {
    const ordered = collection.coverAssetId
      ? [collection.coverAssetId, ...collection.assetIds.filter((id) => id !== collection.coverAssetId)]
      : collection.assetIds;

    const tiles = [];
    for (const id of ordered) {
      const asset = assetsById.get(id);
      // Video/audio records preview as their placeholder, even in persisted form.
      if (asset && resolveAssetThumbnail(asset)) tiles.push(asset);
      if (tiles.length === PREVIEW_SLOTS) break;
    }
    return tiles;
  }, [assetsById, collection.assetIds, collection.coverAssetId]);

  const queryTags = isSmart ? (collection.smartQuery?.tags ?? []) : [];
  const ruleSummary = isSmart ? describeSmartRules(collection.smartQuery) : [];
  // Only ids whose asset is still in the library count: collections saved by
  // builds that did not prune deleted assets still hold their ids.
  const assetCount = useMemo(
    () => collection.assetIds.filter((id) => assetsById.has(id)).length,
    [assetsById, collection.assetIds],
  );

  const activate = () => {
    setActiveCollection(collection.id);
    onClick?.(collection.id);
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      whileHover={{ scale: 1.02 }}
      className={cn(
        'group relative flex flex-col gap-2 rounded-sm border bg-surface p-3',
        'transition-shadow hover:border-border-hover hover:shadow-accent-subtle',
        isActive ? 'border-accent-primary-border' : 'border-border',
        className,
      )}
    >
      {/* The card's primary action, stretched under the content. */}
      <button
        type="button"
        onClick={activate}
        aria-pressed={isActive}
        aria-label={`${collection.name} collection, ${assetCount} ${assetCount === 1 ? 'asset' : 'assets'}`}
        className="absolute inset-0 z-0 cursor-pointer rounded-sm"
      />

      {/* Preview mosaic */}
      <div
        className={cn(
          'pointer-events-none grid gap-1 rounded-sm overflow-hidden bg-void aspect-square',
          previews.length > 1 ? 'grid-cols-2' : 'grid-cols-1',
        )}
      >
        {previews.length > 0 ? (
          previews.map((asset) => (
            <img
              key={asset.id}
              src={resolveAssetThumbnail(asset)}
              alt={asset.name}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ))
        ) : (
          <div className="flex items-center justify-center">
            <span className="mono-label text-text-muted">No previews</span>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="pointer-events-none flex items-center gap-2">
        {isRenaming ? (
          <input
            ref={renameInputRef}
            type="text"
            value={draftName}
            aria-label={`Rename ${collection.name}`}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') {
                setDraftName(collection.name);
                setIsRenaming(false);
              }
            }}
            className="pointer-events-auto relative z-10 recessed-well min-w-0 flex-1 px-2 py-0.5 text-text-primary"
          />
        ) : (
          <h2 className="type-section min-w-0 flex-1 truncate" title={collection.name}>
            {collection.name}
          </h2>
        )}
        {isSmart && (
          <span className="mono-label flex-shrink-0 rounded-full border border-accent-primary-border bg-accent-primary-muted px-1.5 py-0.5 text-accent-primary">
            Smart
          </span>
        )}
      </div>
      <span className="pointer-events-none data-mono text-text-muted">
        {assetCount} {assetCount === 1 ? 'asset' : 'assets'}
      </span>

      {/* The rule a smart collection matches on, so it is legible without
          opening it. */}
      {ruleSummary.length > 0 && (
        <p className="pointer-events-none data-mono truncate text-text-muted" title={ruleSummary.join(', ')}>
          {ruleSummary.join(', ')}
        </p>
      )}
      {queryTags.length > 0 && (
        <div className="pointer-events-none flex flex-wrap gap-1">
          {queryTags.slice(0, VISIBLE_QUERY_TAGS).map((tag) => (
            <TagBadge
              key={tag}
              tag={{ id: `query:${tag}`, name: tag, category: 'custom', source: 'user', confidence: 1 }}
            />
          ))}
          {queryTags.length > VISIBLE_QUERY_TAGS && (
            <span className="data-mono self-center text-text-muted">
              {queryTags.length - VISIBLE_QUERY_TAGS} more
            </span>
          )}
        </div>
      )}

      {/* Actions: shown on hover, while keyboard focus is inside the card,
          and on the open collection. */}
      <div
        className={cn(
          'absolute top-2 right-2 z-10 flex gap-1 transition-opacity focus-within:opacity-100 group-hover:opacity-100',
          isActive ? 'opacity-100' : 'opacity-0',
        )}
      >
        {isSmart ? (
          <button
            type="button"
            onClick={() => refreshSmartCollection(collection.id)}
            className={CARD_ACTION_CLASS}
            aria-label={`Refresh ${collection.name}`}
            title="Re-run the rules against the library"
          >
            Refresh
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftName(collection.name);
              setIsRenaming(true);
            }}
            className={CARD_ACTION_CLASS}
            aria-label={`Rename ${collection.name}`}
          >
            Rename
          </button>
        )}
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className={cn(CARD_ACTION_CLASS, 'hover:text-status-error')}
          aria-label={`Delete ${collection.name}`}
        >
          Delete
        </button>
      </div>

      {/* Portalled: the card's hover transform would otherwise become the
          containing block of the dialog's fixed overlay. */}
      {confirmDelete && createPortal(
        <ConfirmDialog
          open={confirmDelete}
          title={`Delete "${collection.name}"?`}
          message={
            isSmart
              ? 'The smart collection and its rules are removed. Its assets stay in your library.'
              : 'The collection is removed. Its assets stay in your library.'
          }
          confirmLabel="Delete collection"
          variant="danger"
          onConfirm={() => {
            setConfirmDelete(false);
            deleteCollection(collection.id);
          }}
          onCancel={() => setConfirmDelete(false)}
        />,
        document.body,
      )}
    </motion.div>
  );
});
