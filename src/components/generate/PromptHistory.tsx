import { Fragment, useState, useRef, useEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { ImageWithFallback } from '@/components/ui/ImageWithFallback';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { DialogCloseButton } from '@/components/ui/DialogCloseButton';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { motion, AnimatePresence } from 'framer-motion';
import type { PromptHistoryEntry } from '@/types/generation';

/** Above this many rows the list renders only what is scrolled into view. */
const VIRTUALIZE_THRESHOLD = 30;
const ESTIMATED_ROW_HEIGHT = 72;

interface PromptHistoryProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPrompt: (prompt: string, negativePrompt: string) => void;
}

export function PromptHistory({
  isOpen,
  onClose,
  onSelectPrompt,
}: PromptHistoryProps) {
  const { promptHistory, favoritePrompts, toggleFavoritePrompt } = useAppStore(
    useShallow((s) => ({
      promptHistory: s.promptHistory,
      favoritePrompts: s.favoritePrompts,
      toggleFavoritePrompt: s.toggleFavoritePrompt,
    }))
  );
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'favorites'>('all');
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Close on outside click (the popover is light-dismissable).
  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen, onClose]);

  // Shared modal contract: Tab stays inside, Escape closes without reaching
  // workspace shortcuts, and focus returns to the History trigger.
  useDialogFocus(panelRef, {
    open: isOpen,
    onEscape: onClose,
    initialFocusSelector: 'input[type="search"]',
  });

  const filtered = promptHistory.filter((entry) => {
    const matchesSearch =
      !search ||
      entry.prompt.toLowerCase().includes(search.toLowerCase()) ||
      entry.negativePrompt?.toLowerCase().includes(search.toLowerCase());
    const matchesFilter =
      filter === 'all' || favoritePrompts.includes(entry.prompt);
    return matchesSearch && matchesFilter;
  });

  const virtualize = filtered.length > VIRTUALIZE_THRESHOLD;
  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 6,
    enabled: isOpen && virtualize,
  });

  const formatTimestamp = (ts: Date) => {
    const d = new Date(ts);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return d.toLocaleDateString();
  };

  const renderRow = (entry: PromptHistoryEntry) => (
    <PromptHistoryRow
      entry={entry}
      isFavorite={favoritePrompts.includes(entry.prompt)}
      onSelect={() => onSelectPrompt(entry.prompt, entry.negativePrompt)}
      onToggleFavorite={() => toggleFavoritePrompt(entry.prompt)}
      formatTimestamp={formatTimestamp}
    />
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={panelRef}
          initial={{ opacity: 0, y: -8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.15 }}
          role="dialog"
          aria-modal="true"
          aria-label="Prompt history"
          className="absolute left-0 right-0 top-full mt-2 z-40 bg-elevated border border-border rounded-xl shadow-overlay overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-border py-2 pl-3 pr-2">
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 className="type-section">Prompt History</h2>
              <span className="data-mono text-text-muted">{promptHistory.length}</span>
            </div>
            <DialogCloseButton label="Close prompt history" onClick={onClose} />
          </div>

          {/* Search + Filter */}
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <input
              type="search"
              aria-label="Search prompt history"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search prompts"
              className="min-w-0 flex-1 bg-surface border border-border rounded-md px-3 py-1.5 text-text-primary placeholder:text-text-muted focus:border-accent-primary"
            />
            <div className={cn(SEGMENT_GROUP_CLASS, 'flex-nowrap')} role="group" aria-label="Filter prompt history">
              <button
                type="button"
                onClick={() => setFilter('all')}
                aria-pressed={filter === 'all'}
                className={segmentClass(filter === 'all')}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setFilter('favorites')}
                aria-pressed={filter === 'favorites'}
                className={segmentClass(filter === 'favorites')}
              >
                Favorites
              </button>
            </div>
          </div>

          {/* List */}
          <div ref={listRef} className="max-h-[320px] overflow-y-auto scrollbar-hide">
            {filtered.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="type-section">
                  {promptHistory.length === 0
                    ? 'No history yet'
                    : 'No matching prompts'}
                </p>
                <p className="mt-1 type-caption">
                  {promptHistory.length === 0
                    ? 'Generate an image to build your history'
                    : 'Try a different search term'}
                </p>
              </div>
            ) : virtualize ? (
              <div className="relative w-full" style={{ height: rowVirtualizer.getTotalSize() }}>
                {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                  const entry = filtered[virtualRow.index];
                  return (
                    <div
                      key={entry.id}
                      ref={rowVirtualizer.measureElement}
                      data-index={virtualRow.index}
                      className="absolute left-0 top-0 w-full"
                      style={{ transform: `translateY(${virtualRow.start}px)` }}
                    >
                      {renderRow(entry)}
                    </div>
                  );
                })}
              </div>
            ) : (
              filtered.map((entry) => <Fragment key={entry.id}>{renderRow(entry)}</Fragment>)
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* --- Row ----------------------------------------------- */

function PromptHistoryRow({
  entry,
  isFavorite,
  onSelect,
  onToggleFavorite,
  formatTimestamp,
}: {
  entry: PromptHistoryEntry;
  isFavorite: boolean;
  onSelect: () => void;
  onToggleFavorite: () => void;
  formatTimestamp: (ts: Date) => string;
}) {
  return (
    <div className="flex items-start gap-3 border-b border-border/50 px-3 py-2.5 transition last:border-b-0 hover:bg-surface/60">
      {entry.result ? (
        <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-md border border-border bg-surface">
          <ImageWithFallback
            src={entry.result}
            alt=""
            className="h-full w-full object-cover"
            fallbackClassName="h-10 w-10"
            loading="lazy"
          />
        </div>
      ) : null}

      <div className="min-w-0 flex-1">
        {/* The prompt itself is the main target: click it to reuse it. */}
        <button
          type="button"
          onClick={onSelect}
          className="block w-full cursor-pointer rounded border-0 bg-transparent p-0 text-left text-text-primary transition-colors hover:text-text-primary"
        >
          <span className="line-clamp-2">{entry.prompt}</span>
        </button>
        <div className="mt-1 flex items-center gap-2">
          <span className="data-mono flex-shrink-0 text-text-muted">
            {formatTimestamp(entry.timestamp)}
          </span>
          {entry.model ? (
            <span className="min-w-0 truncate data-mono text-text-muted" title={entry.model}>
              {entry.model}
            </span>
          ) : null}
          <span className="flex-1" />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            aria-pressed={isFavorite}
            className={cn(
              'mono-label h-7 flex-shrink-0 rounded-md px-1.5 transition hover:bg-elevated',
              isFavorite ? 'text-accent-primary' : 'text-text-muted hover:text-text-primary'
            )}
            title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          >
            {isFavorite ? 'Favorited' : 'Favorite'}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
            }}
            className="mono-label h-7 flex-shrink-0 rounded-md px-1.5 text-text-muted transition hover:bg-elevated hover:text-text-primary"
            title="Use this prompt"
            aria-label="Use this prompt"
          >
            Use
          </button>
        </div>
      </div>
    </div>
  );
}
