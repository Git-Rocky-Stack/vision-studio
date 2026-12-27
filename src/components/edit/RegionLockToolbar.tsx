import { memo } from 'react';
import { segmentClass } from '@/components/ui/segment';
import type { MaskType } from '@/types/project';

export type RegionTool = MaskType | 'select';

interface RegionLockToolbarProps {
  activeTool: RegionTool;
  brushSize: number;
  isInverted: boolean;
  onToolChange: (tool: RegionTool) => void;
  onBrushSizeChange: (size: number) => void;
  onInvertToggle: () => void;
}

/** `word` is the pad's visible label; it is always part of `label`. */
const TOOLS: { id: RegionTool; label: string; word: string; shortcut: string }[] = [
  { id: 'select', label: 'Select', word: 'Select', shortcut: 'V' },
  { id: 'rectangle', label: 'Rectangle', word: 'Rect', shortcut: 'R' },
  { id: 'polygon', label: 'Lasso', word: 'Lasso', shortcut: 'L' },
  { id: 'brush', label: 'Brush', word: 'Brush', shortcut: 'B' },
  { id: 'erase', label: 'Eraser', word: 'Erase', shortcut: 'E' },
];

export const RegionLockToolbar = memo(function RegionLockToolbar({
  activeTool,
  brushSize,
  isInverted,
  onToolChange,
  onBrushSizeChange,
  onInvertToggle,
}: RegionLockToolbarProps) {
  return (
    <div
      className="pointer-events-auto flex w-28 shrink-0 flex-col gap-1"
      data-testid="region-lock-toolbar"
      role="toolbar"
      aria-label="Region mask tools"
    >
      {/* Tool buttons */}
      <div className="flex flex-col gap-1 p-1.5 raised-panel">
        {TOOLS.map((tool) => {
          const isActive = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onToolChange(tool.id)}
              className={segmentClass(isActive, 'w-full justify-start')}
              aria-label={`${tool.label} (${tool.shortcut})`}
              aria-pressed={isActive}
              title={`${tool.label} (${tool.shortcut})`}
            >
              {tool.word}
            </button>
          );
        })}

        <div className="my-0.5 h-px bg-border" aria-hidden="true" />

        <button
          type="button"
          onClick={onInvertToggle}
          className={segmentClass(isInverted, 'w-full justify-start')}
          aria-label="Invert mask"
          aria-pressed={isInverted}
          title="Invert mask (I)"
        >
          Invert
        </button>
      </div>

      {/* Brush size slider (visible when brush or eraser is active) */}
      {(activeTool === 'brush' || activeTool === 'erase') && (
        <div className="flex flex-col items-center gap-2 p-2 raised-panel">
          <div
            className="rounded-full bg-accent-primary"
            style={{
              width: Math.max(4, Math.min(brushSize / 2, 24)),
              height: Math.max(4, Math.min(brushSize / 2, 24)),
            }}
            aria-hidden="true"
          />
          <input
            type="range"
            min={1}
            max={100}
            value={brushSize}
            onChange={(e) => onBrushSizeChange(Number(e.target.value))}
            className="w-24 accent-[var(--color-accent-primary)]"
            aria-label="Brush size"
            title={`Brush size: ${brushSize}px`}
          />
          <span className="data-mono text-text-body">
            {brushSize}px
          </span>
        </div>
      )}
    </div>
  );
});
