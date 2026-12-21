import { memo, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Led } from '@/components/hardware';
import { Button } from '@/components/ui/Button';
import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';

interface AnalyzeButtonProps {
  className?: string;
}

/**
 * Drains the tagging backlog on demand. The count is derived from the library
 * itself rather than from the queue, so the control is honest whichever tagging
 * mode is active: it offers exactly the work that is actually outstanding.
 *
 * With nothing to do it is not a button at all. A disabled "All assets tagged"
 * cap read as a control that had stopped working; it is a status, so it is shown
 * as one, with the reason on hover. An empty library shows nothing.
 */
export const AnalyzeButton = memo(function AnalyzeButton({ className }: AnalyzeButtonProps) {
  const { assetLibrary, assetMetadata, taggingMode, analyzeUntaggedAssets } = useAppStore(
    useShallow((s) => ({
      assetLibrary: s.assetLibrary,
      assetMetadata: s.assetMetadata,
      taggingMode: s.taggingMode,
      analyzeUntaggedAssets: s.analyzeUntaggedAssets,
    })),
  );

  const untaggedCount = useMemo(
    () => assetLibrary.reduce((n, asset) => (assetMetadata.has(asset.id) ? n : n + 1), 0),
    [assetLibrary, assetMetadata],
  );

  if (assetLibrary.length === 0) return null;

  if (taggingMode === 'off') {
    return (
      <span
        role="status"
        title="Asset tagging is switched off in Settings."
        className={cn('mono-label inline-flex items-center text-text-muted', className)}
      >
        Tagging off
      </span>
    );
  }

  if (untaggedCount === 0) {
    return (
      <span
        role="status"
        title="Every asset in the library has been analyzed."
        className={cn('inline-flex items-center gap-2', className)}
      >
        <Led color="play" />
        <span className="mono-label text-text-body">All assets tagged</span>
      </span>
    );
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className={className}
      title={`Derive tags for ${untaggedCount} ${untaggedCount === 1 ? 'asset' : 'assets'}.`}
      onClick={analyzeUntaggedAssets}
    >
      {`Analyze ${untaggedCount} untagged`}
    </Button>
  );
});
