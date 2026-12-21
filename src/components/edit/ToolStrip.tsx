import { memo } from 'react';
import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { Tooltip } from '@/components/ui/Tooltip';
import { segmentClass } from '@/components/ui/segment';
import type { EditTool } from '@/types/editor';

interface ToolDef {
  id: EditTool;
  /** Full tool name: the accessible name and the tooltip. */
  label: string;
  /** The word on the pad. Always contained in `label`, so a spoken name matches. */
  word: string;
  shortcut: string;
  /** Pads a long word across two grid cells instead of clipping it. */
  wide?: boolean;
}

const toolGroups: ToolDef[][] = [
  // Selection & Transform
  [
    { id: 'move', label: 'Move', word: 'Move', shortcut: 'V' },
    { id: 'scale', label: 'Scale', word: 'Scale', shortcut: 'T' },
    { id: 'crop', label: 'Crop', word: 'Crop', shortcut: 'C' },
    { id: 'rotate', label: 'Rotate', word: 'Rotate', shortcut: 'R' },
  ],
  // Drawing
  [
    { id: 'brush', label: 'Brush', word: 'Brush', shortcut: 'B' },
    { id: 'eraser', label: 'Eraser', word: 'Erase', shortcut: 'E' },
    { id: 'clone', label: 'Clone Stamp', word: 'Clone', shortcut: 'S' },
    { id: 'heal', label: 'Heal', word: 'Heal', shortcut: 'J' },
  ],
  // Shapes & Text
  [
    { id: 'text', label: 'Text', word: 'Text', shortcut: 'X' },
    { id: 'shape', label: 'Shape', word: 'Shape', shortcut: 'U' },
    { id: 'pen', label: 'Pen', word: 'Pen', shortcut: 'P' },
  ],
  // Navigation
  [
    { id: 'hand', label: 'Hand', word: 'Hand', shortcut: 'H' },
    { id: 'zoom', label: 'Zoom', word: 'Zoom', shortcut: 'Z' },
    { id: 'eyedropper', label: 'Eyedropper', word: 'Eyedropper', shortcut: 'I', wide: true },
  ],
];

export const ToolStrip = memo(function ToolStrip() {
  const activeEditTool = useAppStore(s => s.activeEditTool);
  const setActiveEditTool = useAppStore(s => s.setActiveEditTool);

  // A grid of word pads, one tool group per row: four columns fit the 320px
  // dock with every word whole, and the rows keep each group together.
  return (
    <div
      role="toolbar"
      aria-label="Edit tools"
      className="flex flex-shrink-0 flex-col gap-1 border-b border-border px-3 py-2"
    >
      {toolGroups.map((group, groupIdx) => (
        <div key={groupIdx} role="group" className="grid grid-cols-4 gap-1">
          {group.map((tool) => {
            const isActive = activeEditTool === tool.id;
            const name = `${tool.label} (${tool.shortcut})`;
            return (
              <Tooltip key={tool.id} content={name} placement="bottom">
                <button
                  type="button"
                  onClick={() => setActiveEditTool(tool.id)}
                  aria-label={name}
                  aria-pressed={isActive}
                  className={segmentClass(isActive, cn('w-full px-1', tool.wide && 'col-span-2'))}
                >
                  {tool.word}
                </button>
              </Tooltip>
            );
          })}
        </div>
      ))}
    </div>
  );
});
