import { memo } from 'react';

import { cn } from '@/utils/cn';
import { useAppStore } from '@/store/appStore';
import { Led } from '@/components/hardware';
import { Button } from '@/components/ui/Button';
import { segmentClass } from '@/components/ui/segment';
import {
  requiredRecordsFor,
  supportedPreprocessors,
} from '@/features/generation/controlnetSupport';
import {
  MSG_SD35_SINGLE_IMAGE,
  NOTICE_REFERENCE_MASKS_GLOBAL,
  REFERENCE_ADAPTERS,
  requiredReferenceRecords,
} from '@/features/generation/referenceSupport';
import type { CanvasControlLayer, CanvasControlLayerType, MaskType } from '@/types/project';

type MaskTool = MaskType | 'select';

interface CanvasControlLayerPropertiesProps {
  layer: CanvasControlLayer;
  activeMaskTool: MaskTool;
  onMaskToolChange: (tool: MaskTool) => void;
  onUpdate: (updates: Partial<CanvasControlLayer>) => void;
  onDelete: () => void;
}

const LAYER_TYPES: Array<{
  id: CanvasControlLayerType;
  label: string;
}> = [
  { id: 'controlnet', label: 'ControlNet' },
  { id: 'reference-image', label: 'Reference' },
  { id: 'inpaint-mask', label: 'Inpaint' },
];

/** `word` is the pad's visible label; it is always part of `label`. */
const MASK_TOOLS: Array<{
  id: MaskTool;
  label: string;
  word: string;
}> = [
  { id: 'select', label: 'Select', word: 'Select' },
  { id: 'rectangle', label: 'Rectangle', word: 'Rect' },
  { id: 'polygon', label: 'Lasso', word: 'Lasso' },
  { id: 'brush', label: 'Brush', word: 'Brush' },
  { id: 'erase', label: 'Eraser', word: 'Erase' },
];

/** Field labels are instrument labels. */
const FIELD_LABEL = 'mono-label mb-1.5 block text-text-body';
/** Prose fields are sans; value fields (paths, numbers, hex) are data-mono. */
const FIELD_BOX =
  'w-full rounded-md border border-border bg-void px-3 py-2 text-text-primary placeholder:text-text-muted transition-colors duration-150 focus:border-accent-primary';
const TEXT_FIELD = FIELD_BOX;
const VALUE_FIELD = cn(FIELD_BOX, 'data-mono');

export const CanvasControlLayerProperties = memo(function CanvasControlLayerProperties({
  layer,
  activeMaskTool,
  onMaskToolChange,
  onUpdate,
  onDelete,
}: CanvasControlLayerPropertiesProps) {
  const availableModels = useAppStore((s) => s.availableModels);
  const activeModelId = useAppStore((s) => s.selectedImageModelId);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const baseArchitecture =
    availableModels.find((model) => model.id === activeModelId)?.base_architecture ?? null;
  const preprocessorOptions = supportedPreprocessors(baseArchitecture);
  const requiredRecords =
    layer.type === 'controlnet' && layer.preprocessor
      ? requiredRecordsFor(layer.preprocessor, baseArchitecture)
      : [];
  const missingRecords = requiredRecords.filter(
    (recordId) => availableModels.find((model) => model.id === recordId)?.status !== 'ready',
  );
  // #34 PR4: multi-reference (IP-Adapter) record needs for reference layers.
  const referenceRecords =
    layer.type === 'reference-image' ? requiredReferenceRecords(baseArchitecture) : [];
  const missingReferenceRecords = referenceRecords.filter(
    (recordId) => availableModels.find((model) => model.id === recordId)?.status !== 'ready',
  );

  const supportsControlNetSettings = layer.type === 'controlnet';
  // Weight doubles as the IP-Adapter reference strength (#34 PR4).
  const supportsWeight = layer.type === 'controlnet' || layer.type === 'reference-image';
  // diffusers has no per-layer ControlNet prompting (#34 PR3): the override
  // fields are inpaint-only; the backend notices any legacy values it ignores.
  const supportsPromptOverrides = layer.type === 'inpaint-mask';
  const hasSource = Boolean(layer.sourcePath || layer.sourceMediaAssetId || layer.referenceSetId);
  const hasMask = layer.mask.points.length > 0;
  const hasValidStepRange =
    layer.startStep === undefined ||
    layer.endStep === undefined ||
    layer.startStep <= layer.endStep;
  const readinessIssues = [
    ...(hasMask ? [] : ['Draw a mask on the canvas.']),
    ...(layer.type === 'controlnet' && !hasSource ? ['Attach a ControlNet source image or media asset.'] : []),
    ...(layer.type === 'reference-image' && !hasSource ? ['Attach the reference image for this layer.'] : []),
    ...(layer.type === 'controlnet' && !layer.preprocessor ? ['Choose a ControlNet preprocessor.'] : []),
    ...(hasValidStepRange ? [] : ['Start Step must be less than or equal to End Step.']),
  ];
  const isReady = readinessIssues.length === 0;

  return (
    <div className="flex flex-col gap-4" data-testid="canvas-control-layer-properties">
      <div className="flex items-center justify-between gap-2">
        <h3 className="type-section">Control Layer</h3>
        <button
          type="button"
          onClick={onDelete}
          className={cn(
            'mono-label h-7 rounded-md px-2 text-text-muted transition-colors duration-150',
            'hover:bg-status-error-muted hover:text-status-error',
          )}
          aria-label="Delete control layer"
        >
          Delete
        </button>
      </div>

      <div
        role="status"
        className={cn(
          'rounded-sm border px-3 py-3',
          isReady
            ? 'border-accent-primary-border bg-accent-primary-muted'
            : 'border-status-warning-border bg-status-warning-muted',
        )}
      >
        <div className="flex items-center gap-2">
          <Led color={isReady ? 'play' : 'cue'} size={6} />
          <p className={cn('mono-label', isReady ? 'text-text-primary' : 'text-status-warning')}>
            {isReady ? 'Layer ready for generation' : 'Layer needs setup'}
          </p>
        </div>
        {isReady ? null : (
          <ul className="mt-2 space-y-1">
            {readinessIssues.map((issue) => (
              <li key={issue} className="type-caption text-text-body">
                {issue}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-4">
        <label className="block">
          <span className={FIELD_LABEL}>Name</span>
          <input
            type="text"
            value={layer.name}
            onChange={(event) => onUpdate({ name: event.target.value })}
            className={TEXT_FIELD}
            placeholder="Layer name"
            aria-label="Control layer name"
          />
        </label>

        <div>
          <span className={FIELD_LABEL}>Layer Type</span>
          <div className="grid grid-cols-3 gap-1">
            {LAYER_TYPES.map((option) => {
              const isActive = layer.type === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => onUpdate({ type: option.id })}
                  className={segmentClass(isActive, 'w-full px-1')}
                  aria-pressed={isActive}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <span className="mono-label text-text-body">Mask Editing</span>
            <span className="type-caption">
              {layer.mask.points.length > 0
                ? `${layer.mask.type} mask`
                : 'No mask drawn yet'}
            </span>
          </div>
          <p className="mt-1 type-caption text-text-body">
            Use the canvas mask tools to define where this layer applies.
          </p>
          <div className="mt-3 grid grid-cols-5 gap-1">
            {MASK_TOOLS.map((tool) => {
              const isActive = activeMaskTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onMaskToolChange(tool.id)}
                  className={segmentClass(isActive, 'w-full px-1')}
                  aria-label={`${tool.label} mask tool`}
                  aria-pressed={isActive}
                  title={tool.label}
                >
                  {tool.word}
                </button>
              );
            })}
          </div>
        </div>

        <label className="block">
          <span className={FIELD_LABEL}>Source Path</span>
          <input
            type="text"
            value={layer.sourcePath ?? ''}
            onChange={(event) => onUpdate({ sourcePath: event.target.value || undefined })}
            className={VALUE_FIELD}
            placeholder="C:/path/to/source.png"
            aria-label="Control layer source path"
          />
        </label>

        {supportsControlNetSettings && (
          <>
            <label className="block">
              <span className={FIELD_LABEL}>Preprocessor</span>
              <select
                value={layer.preprocessor ?? ''}
                onChange={(event) => onUpdate({ preprocessor: event.target.value || undefined })}
                className={TEXT_FIELD}
                aria-label="ControlNet preprocessor"
              >
                {!layer.preprocessor ? <option value="">Choose a preprocessor</option> : null}
                {preprocessorOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            {layer.preprocessor && baseArchitecture ? (
              <div
                className={cn(
                  'rounded-sm border px-3 py-3',
                  requiredRecords.length > 0 && missingRecords.length === 0
                    ? 'border-border bg-void'
                    : 'border-status-warning-border bg-status-warning-muted',
                )}
                data-testid="controlnet-record-status"
              >
                {requiredRecords.length === 0 ? (
                  // A legacy free-text value (e.g. "segmentation") that no
                  // stack serves - never claim it is installed.
                  <p className="type-caption text-text-body">
                    {`'${layer.preprocessor}' is not available on the current checkpoint - choose one of: ${preprocessorOptions.join(', ')}.`}
                  </p>
                ) : missingRecords.length === 0 ? (
                  <p className="type-caption text-text-body">
                    Models installed - this layer can resolve on the current checkpoint.
                  </p>
                ) : (
                  <>
                    <p className="type-caption text-text-body">
                      This layer needs {missingRecords.map((id) => `'${id}'`).join(' and ')} on the
                      current checkpoint.
                    </p>
                    <Button variant="secondary" size="xs" className="mt-2" onClick={() => setActiveTab('foundry')}>
                      Manage in Foundry
                    </Button>
                  </>
                )}
              </div>
            ) : null}
          </>
        )}

        {supportsWeight && (
          <label className="block">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="mono-label text-text-body">Weight</span>
              <span className="data-mono text-text-primary">
                {(layer.weight ?? 1).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={layer.weight ?? 1}
              onChange={(event) => onUpdate({ weight: Number(event.target.value) })}
              className="w-full accent-[var(--color-accent-primary)]"
              aria-label="Control layer weight"
            />
            {layer.type === 'reference-image' ? (
              <p className="mt-1 type-caption text-text-body">
                Reference strength - how strongly this image steers the IP-Adapter pass.
              </p>
            ) : null}
          </label>
        )}

        {layer.type === 'reference-image' && baseArchitecture ? (
          <div
            className={cn(
              'rounded-sm border px-3 py-3',
              referenceRecords.length > 0 && missingReferenceRecords.length === 0
                ? 'border-border bg-void'
                : 'border-status-warning-border bg-status-warning-muted',
            )}
            data-testid="reference-record-status"
          >
            {baseArchitecture === 'sd35' ? (
              <p className="type-caption text-text-body">{MSG_SD35_SINGLE_IMAGE}</p>
            ) : referenceRecords.length === 0 ? (
              <p className="type-caption text-text-body">
                Multiple reference images are not supported on this checkpoint - a single
                reference runs img2img.
              </p>
            ) : missingReferenceRecords.length === 0 ? (
              <p className="type-caption text-text-body">
                {REFERENCE_ADAPTERS[baseArchitecture]?.masked
                  ? 'Models installed - two or more visible references run masked IP-Adapter passes; a single reference runs img2img.'
                  : `Models installed - two or more visible references run IP-Adapter passes. ${NOTICE_REFERENCE_MASKS_GLOBAL}`}
              </p>
            ) : (
              <>
                <p className="type-caption text-text-body">
                  Multi-reference passes need{' '}
                  {missingReferenceRecords.map((id) => `'${id}'`).join(' and ')} on the
                  current checkpoint.
                </p>
                <Button variant="secondary" size="xs" className="mt-2" onClick={() => setActiveTab('foundry')}>
                  Manage in Foundry
                </Button>
              </>
            )}
          </div>
        ) : null}

        {supportsControlNetSettings && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={FIELD_LABEL}>Start Step</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={layer.startStep ?? ''}
                  onChange={(event) =>
                    onUpdate({
                      startStep:
                        event.target.value === '' ? undefined : Number(event.target.value),
                    })
                  }
                  className={VALUE_FIELD}
                  placeholder="0"
                  aria-label="Control layer start step"
                />
              </label>
              <label className="block">
                <span className={FIELD_LABEL}>End Step</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={layer.endStep ?? ''}
                  onChange={(event) =>
                    onUpdate({
                      endStep:
                        event.target.value === '' ? undefined : Number(event.target.value),
                    })
                  }
                  className={VALUE_FIELD}
                  placeholder="100"
                  aria-label="Control layer end step"
                />
              </label>
            </div>
          </>
        )}

        {supportsPromptOverrides && (
          <>
            <label className="block">
              <span className={FIELD_LABEL}>Prompt Override</span>
              <textarea
                value={layer.prompt ?? ''}
                onChange={(event) => onUpdate({ prompt: event.target.value || undefined })}
                rows={3}
                className={cn(TEXT_FIELD, 'resize-y')}
                placeholder="Optional prompt override for this layer"
                aria-label="Control layer prompt override"
              />
            </label>

            <label className="block">
              <span className={FIELD_LABEL}>Negative Override</span>
              <textarea
                value={layer.negativePrompt ?? ''}
                onChange={(event) =>
                  onUpdate({ negativePrompt: event.target.value || undefined })
                }
                rows={2}
                className={cn(TEXT_FIELD, 'resize-y')}
                placeholder="Optional negative override"
                aria-label="Control layer negative prompt override"
              />
            </label>
          </>
        )}

        <div className="grid grid-cols-[minmax(0,1fr),auto] items-center gap-3 rounded-sm border border-border bg-void px-3 py-3">
          <div>
            <p className="mono-label text-text-body">Layer Visibility</p>
            <p className="type-caption text-text-body">
              Hidden layers stay persisted but do not participate in generation.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onUpdate({ visible: !layer.visible })}
            className={segmentClass(layer.visible, 'min-w-20')}
            aria-pressed={layer.visible}
          >
            {layer.visible ? 'Visible' : 'Hidden'}
          </button>
        </div>

        <label className="block">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="mono-label text-text-body">Preview Opacity</span>
            <span className="data-mono text-text-primary">
              {Math.round(layer.opacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(layer.opacity * 100)}
            onChange={(event) => onUpdate({ opacity: Number(event.target.value) / 100 })}
            className="w-full accent-[var(--color-accent-primary)]"
            aria-label="Preview opacity"
          />
        </label>

        <label className="block">
          <span className={FIELD_LABEL}>Preview Tint</span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={layer.previewTint}
              onChange={(event) => onUpdate({ previewTint: event.target.value })}
              className="h-10 w-12 rounded-md border border-border bg-void p-1"
              aria-label="Preview tint color"
            />
            <input
              type="text"
              value={layer.previewTint}
              onChange={(event) => onUpdate({ previewTint: event.target.value })}
              className={VALUE_FIELD}
              placeholder="#d1d5db"
              aria-label="Preview tint value"
            />
          </div>
        </label>

        <div className="flex items-center justify-between gap-3 rounded-sm border border-border bg-void px-3 py-2">
          <span className="mono-label text-text-body">Mask Bounds</span>
          <span className="data-mono text-text-primary">
            {`${Math.round(layer.mask.bounds.width)} x ${Math.round(layer.mask.bounds.height)} at ${Math.round(layer.mask.bounds.x)}, ${Math.round(layer.mask.bounds.y)}`}
          </span>
        </div>
      </div>
    </div>
  );
});
