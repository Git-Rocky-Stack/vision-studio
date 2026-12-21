import { useId } from 'react';
import { Button } from '@/components/ui/Button';
import { Slider } from '@/components/ui/Slider';
import { segmentClass } from '@/components/ui/segment';

interface CropAspect {
  id: string;
  label: string;
  ratio: number | null; // null = free
}

const CROP_ASPECTS: CropAspect[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: 'custom', label: 'Custom', ratio: null },
];

interface CropControlsProps {
  cropAspect: string;
  onCropAspectChange: (aspect: string) => void;
  rotation: number;
  onRotationChange: (degrees: number) => void;
  flipH: boolean;
  onFlipHChange: (flipped: boolean) => void;
  flipV: boolean;
  onFlipVChange: (flipped: boolean) => void;
  cropDimensions: { width: number; height: number } | null;
  customWidth: number;
  onCustomWidthChange: (w: number) => void;
  customHeight: number;
  onCustomHeightChange: (h: number) => void;
  onApply: () => void;
  onCancel: () => void;
  /** True while the crop request is in flight; Apply shows its busy LED and is disabled. */
  isApplying?: boolean;
}

export function CropControls({
  cropAspect,
  onCropAspectChange,
  rotation,
  onRotationChange,
  flipH,
  onFlipHChange,
  flipV,
  onFlipVChange,
  cropDimensions,
  customWidth,
  onCustomWidthChange,
  customHeight,
  onCustomHeightChange,
  onApply,
  onCancel,
  isApplying = false,
}: CropControlsProps) {
  const fieldId = useId();
  return (
    <div className="space-y-4">
      {/* Aspect Ratio Presets */}
      <div className="space-y-2" role="group" aria-labelledby={`${fieldId}-aspect`}>
        <p id={`${fieldId}-aspect`} className="mono-label text-text-body">Aspect ratio</p>
        <div className="grid grid-cols-4 gap-1">
          {CROP_ASPECTS.map((aspect) => (
            <button
              key={aspect.id}
              type="button"
              onClick={() => onCropAspectChange(aspect.id)}
              aria-pressed={cropAspect === aspect.id}
              className={segmentClass(cropAspect === aspect.id, 'w-full px-1')}
            >
              {aspect.label}
            </button>
          ))}
        </div>
      </div>

      {/* Custom Dimensions */}
      {cropAspect === 'custom' && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${fieldId}-width`} className="mono-label mb-1 block text-text-body">Width</label>
            <input
              id={`${fieldId}-width`}
              type="number"
              value={customWidth}
              onChange={(e) => onCustomWidthChange(Number(e.target.value))}
              className="w-full bg-elevated border border-border rounded-md px-3 py-2 data-mono text-text-primary focus:border-accent-primary transition"
            />
          </div>
          <div>
            <label htmlFor={`${fieldId}-height`} className="mono-label mb-1 block text-text-body">Height</label>
            <input
              id={`${fieldId}-height`}
              type="number"
              value={customHeight}
              onChange={(e) => onCustomHeightChange(Number(e.target.value))}
              className="w-full bg-elevated border border-border rounded-md px-3 py-2 data-mono text-text-primary focus:border-accent-primary transition"
            />
          </div>
        </div>
      )}

      {/* Rotation */}
      <Slider
        label="Rotation"
        value={rotation}
        min={-45}
        max={45}
        step={0.5}
        onChange={onRotationChange}
        valueFormatter={(v) => `${v} deg`}
      />

      {/* Flip Buttons */}
      <div className="space-y-2" role="group" aria-labelledby={`${fieldId}-flip`}>
        <p id={`${fieldId}-flip`} className="mono-label text-text-body">Flip</p>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onFlipHChange(!flipH)}
            aria-pressed={flipH}
            className={segmentClass(flipH, 'w-full')}
          >
            Horizontal
          </button>
          <button
            type="button"
            onClick={() => onFlipVChange(!flipV)}
            aria-pressed={flipV}
            className={segmentClass(flipV, 'w-full')}
          >
            Vertical
          </button>
        </div>
      </div>

      {/* Crop Dimensions Display */}
      {cropDimensions && (
        <div className="recessed-well flex items-center justify-between gap-2 px-3 py-2">
          <span className="mono-label text-text-body">Crop area</span>
          <span className="data-mono text-text-primary">
            {cropDimensions.width} x {cropDimensions.height} px
          </span>
        </div>
      )}

      {/* Apply / Cancel */}
      <div className="flex gap-2 pt-2 border-t border-border">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          fullWidth
          onClick={onApply}
          isLoading={isApplying}
          loadingLabel="Cropping"
          disabled={isApplying}
        >
          Apply Crop
        </Button>
      </div>
    </div>
  );
}
