import { useState, type FormEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Button } from '@/components/ui/Button';
import { BusyIndicator } from '@/components/ui/BusyIndicator';
import { EmptyState } from '@/components/ui/EmptyState';
import { Switch } from '@/components/ui/Switch';
import { useAppStore } from '@/store/appStore';
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/ui/segment';
import { Led } from '@/components/hardware';
import { SearchResultCard } from './SearchResultCard';
import { SkeletonGrid } from '@/components/ui/Skeleton';
import type { SearchSource } from '@/types/model';

const SOURCES: { id: SearchSource; label: string }[] = [
  { id: 'hf', label: 'Hugging Face' },
  { id: 'civitai', label: 'CivitAI' },
];

/**
 * Discover - the model hub browser. Owns the source toggle, query box, NSFW
 * opt-in (CivitAI-only, session-only), and pagination, driving the shared
 * `searchModels` store action. The query and source are local state seeded from
 * the store so reopening Discover preserves the last browse; the results,
 * status, and warning come from the store. Renders one `SearchResultCard` per
 * `SearchResult`, which carries the full acquire flow (security consent gate,
 * license gate, and live download-job status).
 */
export function DiscoverSection() {
  const {
    searchModels,
    setNsfwOptIn,
    searchResults,
    searchStatus,
    searchQuery,
    searchSource,
    searchPage,
    searchWarning,
    nsfwOptIn,
  } = useAppStore(
    useShallow((s) => ({
      searchModels: s.searchModels,
      setNsfwOptIn: s.setNsfwOptIn,
      searchResults: s.searchResults,
      searchStatus: s.searchStatus,
      searchQuery: s.searchQuery,
      searchSource: s.searchSource,
      searchPage: s.searchPage,
      searchWarning: s.searchWarning,
      nsfwOptIn: s.nsfwOptIn,
    })),
  );

  const [source, setSource] = useState<SearchSource>(searchSource);
  const [query, setQuery] = useState(searchQuery);

  const runSearch = (page: number) => {
    const trimmed = query.trim();
    if (!trimmed || page < 1) return;
    void searchModels(trimmed, source, page);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    runSearch(1);
  };

  const isLoading = searchStatus === 'loading';
  const sourceLabel = source === 'hf' ? 'Hugging Face' : 'CivitAI';

  return (
    <div className="space-y-4">
      {/* Source toggle */}
      <div role="group" aria-label="Search source" className={SEGMENT_GROUP_CLASS}>
        {SOURCES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={source === s.id}
            onClick={() => setSource(s.id)}
            className={segmentClass(source === s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Query + submit */}
      <form
        data-testid="foundry-search-form"
        onSubmit={handleSubmit}
        className="flex items-stretch gap-2"
      >
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search models"
          placeholder={`Search ${sourceLabel} models`}
          className="recessed-well min-w-0 flex-1 px-3 py-2 text-text-primary placeholder:text-text-muted transition duration-200 focus:border-accent-primary"
        />
        <Button type="submit" variant="primary" isLoading={isLoading} loadingLabel="Searching">
          Search
        </Button>
      </form>

      {/* NSFW opt-in (CivitAI only, session-only) */}
      {source === 'civitai' && (
        <div className="flex items-center gap-2">
          <Switch
            checked={nsfwOptIn}
            onChange={setNsfwOptIn}
            label="Show mature (NSFW) results"
          />
          <span className="text-text-body">Show mature (NSFW) results</span>
          <span className="type-caption">Resets each launch</span>
        </div>
      )}

      {/* Result states */}
      {searchStatus === 'offline' && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-status-warning/40 bg-status-warning/5 px-3 py-2 text-status-warning"
        >
          <Led color="cue" />
          <span>{searchWarning ?? 'Search is offline. Check your connection and try again.'}</span>
        </div>
      )}

      {searchStatus === 'failed' && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-status-error/40 bg-status-error/5 px-3 py-2 text-status-error"
        >
          <Led color="rec" />
          <span>{searchWarning ?? 'Search failed. Try again.'}</span>
        </div>
      )}

      {isLoading && (
        <div className="space-y-3">
          <BusyIndicator label={`Searching ${sourceLabel}`} />
          {/* Placeholders shaped like the result cards that are coming, so the
              pane keeps its layout instead of collapsing to a single line. */}
          <SkeletonGrid
            cols={3}
            rows={2}
            className="grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
          />
        </div>
      )}

      {searchStatus === 'idle' && (
        <EmptyState
          className="h-auto py-12"
          title="Search for a model"
          description="Search Hugging Face and CivitAI for image and video models, then acquire them straight into your local library."
        />
      )}

      {searchStatus === 'ready' && searchResults.length === 0 && (
        <EmptyState
          className="h-auto py-12"
          title="No results"
          description="Try a different query, or switch the source."
        />
      )}

      {searchStatus === 'ready' && searchResults.length > 0 && (
        <>
          <ul
            data-testid="foundry-search-results"
            className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
          >
            {searchResults.map((result) => (
              <li key={result.id} className="flex">
                <SearchResultCard result={result} />
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-center gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={searchPage <= 1 || isLoading}
              onClick={() => runSearch(searchPage - 1)}
            >
              Previous
            </Button>
            <span className="data-mono text-text-muted">Page {searchPage}</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isLoading}
              onClick={() => runSearch(searchPage + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
