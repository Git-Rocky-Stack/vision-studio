import { memo, useMemo } from 'react';
import { NumberField } from '@/components/ui/NumberField';
import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';
import { ASPECT_RATIOS, computeDimensions, type ResolutionTier } from '@/types/resolution';
import { formatDimensions } from '@/utils/formatUtils';
import { VIDEO_SIZE_MESSAGE, isVideoSizeTooLarge } from '../../../shared/localEngineLimits';

const TIERS: { id: ResolutionTier; label: string; px: number }[] = [
  { id: 'standard', label: 'Standard', px: 512 },
  { id: 'high', label: 'High', px: 768 },
  { id: 'ultra', label: 'Ultra', px: 1024 },
];

interface AspectRatioPickerProps {
  /** The size is for a clip made on the local engine, which has a smaller limit. */
  isLocalVideo?: boolean;
}

export const AspectRatioPicker = memo(function AspectRatioPicker({ isLocalVideo = false }: AspectRatioPickerProps) {
  const aspectRatio = useAppStore((s) => s.aspectRatio);
  const resolutionTier = useAppStore((s) => s.resolutionTier);
  const customWidth = useAppStore((s) => s.customWidth);
  const customHeight = useAppStore((s) => s.customHeight);
  const setAspectRatio = useAppStore((s) => s.setAspectRatio);
  const setResolutionTier = useAppStore((s) => s.setResolutionTier);
  const setCustomWidth = useAppStore((s) => s.setCustomWidth);
  const setCustomHeight = useAppStore((s) => s.setCustomHeight);

  const dimensions = useMemo(
    () => computeDimensions(aspectRatio, resolutionTier, customWidth, customHeight),
    [aspectRatio, resolutionTier, customWidth, customHeight]
  );

  return (
    <div className="space-y-3">
      <span className="block mono-label text-text-body">Aspect Ratio</span>

      {/* Ratio grid */}
      <div className="grid grid-cols-4 gap-1.5">
        {ASPECT_RATIOS.map((opt) => {
          const isActive = aspectRatio === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-label={opt.id}
              data-active={isActive}
              title={opt.description}
              onClick={() => setAspectRatio(opt.id)}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center rounded-md border py-2 px-1 transition',
                isActive
                  ? 'border-accent-primary-border bg-accent-primary-muted text-accent-primary'
                  : 'border-border text-text-body hover:border-border-hover hover:bg-elevated hover:text-text-primary'
              )}
            >
              {/* Proportional preview rectangle */}
              <div
                className={cn(
                  'rounded-sm mb-1',
                  isActive ? 'bg-accent-primary' : 'bg-text-muted/30'
                )}
                style={{
                  width: `${Math.min(24, 24 * (opt.ratio >= 1 ? 1 : opt.ratio))}px`,
                  height: `${Math.min(24, 24 * (opt.ratio >= 1 ? 1 / opt.ratio : 1))}px`,
                }}
              />
              <span className="data-mono leading-none">{opt.label}</span>
            </button>
          );
        })}

        {/* Custom button */}
        <button
          type="button"
          aria-label="custom"
          data-active={aspectRatio === 'custom'}
          onClick={() => setAspectRatio('custom')}
          className={cn(
            'flex min-h-14 flex-col items-center justify-center rounded-md border py-2 px-1 transition',
            aspectRatio === 'custom'
              ? 'border-accent-primary-border bg-accent-primary-muted text-accent-primary'
              : 'border-border text-text-body hover:border-border-hover hover:bg-elevated hover:text-text-primary'
          )}
        >
          <span className="mono-label leading-none">Custom</span>
        </button>
      </div>

      {/* Resolution tier */}
      <div className="flex gap-1.5">
        {TIERS.map((tier) => {
          const isActive = resolutionTier === tier.id;
          return (
            <button
              key={tier.id}
              type="button"
              aria-label={`${tier.label} ${tier.px}px`}
              data-active={isActive}
              onClick={() => setResolutionTier(tier.id)}
              className={cn(
                'flex-1 rounded-md border py-1.5 text-center transition',
                isActive
                  ? 'border-accent-primary-border bg-accent-primary-muted text-accent-primary'
                  : 'border-border text-text-body hover:border-border-hover hover:bg-elevated hover:text-text-primary'
              )}
            >
              <div className="mono-label">{tier.label}</div>
              <div className="data-mono text-text-muted">{tier.px}px</div>
            </button>
          );
        })}
      </div>

      {/* Dimensions display */}
      <div className="recessed-well flex items-center justify-between px-3 py-2">
        <span className="mono-label text-text-body">Size</span>
        <span className="data-mono text-text-primary">{formatDimensions(dimensions.width, dimensions.height)}</span>
      </div>
      {isLocalVideo && isVideoSizeTooLarge(dimensions.width, dimensions.height) ? (
        <p role="status" className="type-caption text-status-warning">{VIDEO_SIZE_MESSAGE}</p>
      ) : null}

      {/* Custom inputs (visible only in custom mode) */}
      {aspectRatio === 'custom' && (
        <div className="flex gap-2">
          <div className="flex-1">
            <span className="mono-label text-text-body mb-1 block">Width</span>
            <NumberField
              aria-label="Custom width"
              value={customWidth}
              onChange={setCustomWidth}
              min={256}
              max={2048}
              step={64}
              integer
              className="w-full"
            />
          </div>
          <div className="flex-1">
            <span className="mono-label text-text-body mb-1 block">Height</span>
            <NumberField
              aria-label="Custom height"
              value={customHeight}
              onChange={setCustomHeight}
              min={256}
              max={2048}
              step={64}
              integer
              className="w-full"
            />
          </div>
        </div>
      )}
    </div>
  );
});
