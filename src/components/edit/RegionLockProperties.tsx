import { memo, useId } from 'react';
import { cn } from '@/utils/cn';
import { CancelJobButton } from '@/components/jobs/CancelJobButton';
import { Button } from '@/components/ui/Button';
import { segmentClass } from '@/components/ui/segment';
import type { RegionLock, AITool } from '@/types/project';
import { REGION_TOOL_AVAILABILITY, regionToolUsesPrompt } from '@/features/edit/regionLockGeneration';
import { FEATHER_MAX } from '@/features/edit/regionBlend';

interface RegionLockPropertiesProps {
  region: RegionLock;
  onUpdate: (updates: Partial<RegionLock>) => void;
  onDelete: () => void;
  onGenerate: () => void;
  isGenerating?: boolean;
  runningJobId?: string | null;
}

const AI_TOOLS: { id: AITool; label: string; description: string }[] = [
  { id: 'generative-fill', label: 'Generative Fill', description: 'Fill region with AI-generated content' },
  { id: 'style-transfer', label: 'Style Transfer', description: 'Restyle the region, keeping its structure' },
  { id: 'upscale', label: 'Upscale', description: 'Upscale the region to higher resolution' },
  { id: 'remove', label: 'Remove', description: 'Remove content and fill with surroundings' },
];

/** Field labels are instrument labels. */
const FIELD_LABEL = 'mono-label mb-1.5 block text-text-body';
const TEXT_FIELD = cn(
  'w-full px-3 py-2 rounded-md bg-void border border-border',
  'text-text-primary placeholder:text-text-muted',
  'focus:border-accent-primary transition-colors duration-150',
);

export const RegionLockProperties = memo(function RegionLockProperties({
  region,
  onUpdate,
  onDelete,
  onGenerate,
  isGenerating = false,
  runningJobId = null,
}: RegionLockPropertiesProps) {
  const { name, aiTool, prompt, strength, invertMask, mask } = region;
  const fieldId = useId();
  const nameId = `${fieldId}-name`;
  const promptId = `${fieldId}-prompt`;
  const toolsLabelId = `${fieldId}-tools`;
  const strengthId = `${fieldId}-strength`;
  const strengthHelpId = `${fieldId}-strength-help`;
  const featherId = `${fieldId}-feather`;
  const featherHelpId = `${fieldId}-feather-help`;
  const blendLabelId = `${fieldId}-blend`;
  const blendHelpId = `${fieldId}-blend-help`;
  const invertHelpId = `${fieldId}-invert-help`;
  const unavailableTools = AI_TOOLS.filter((tool) => !REGION_TOOL_AVAILABILITY[tool.id].available);
  const strengthHelp =
    aiTool === 'style-transfer'
      ? 'How strongly the style replaces the region (denoising 30-90%).'
      : 'How much of the region is repainted (denoising strength).';

  return (
    <div
      className="flex flex-col gap-4"
      data-testid="region-lock-properties"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="type-section">
          Region Lock
        </h3>
        <button
          type="button"
          onClick={onDelete}
          className={cn(
            'mono-label h-7 rounded-md px-2 text-text-muted',
            'hover:text-status-error hover:bg-status-error-muted',
            'transition-colors duration-150',
          )}
          aria-label="Delete region lock"
        >
          Delete
        </button>
      </div>

      {/* Region name */}
      <div>
        <label htmlFor={nameId} className={FIELD_LABEL}>
          Name
        </label>
        <input
          id={nameId}
          type="text"
          value={name}
          onChange={(e) => onUpdate({ name: e.target.value })}
          className={TEXT_FIELD}
          placeholder="Region name"
          aria-label="Region name"
        />
      </div>

      {/* Prompt - only for tools that use it (Remove and Upscale ignore it) */}
      {regionToolUsesPrompt(aiTool) && (
        <div>
          <label htmlFor={promptId} className={FIELD_LABEL}>
            Prompt
          </label>
          <textarea
            id={promptId}
            value={prompt}
            onChange={(e) => onUpdate({ prompt: e.target.value })}
            rows={3}
            className={cn(TEXT_FIELD, 'resize-y')}
            placeholder={
              aiTool === 'generative-fill'
                ? 'Describe what to generate in this region'
                : 'Describe the style to apply'
            }
            aria-label="Region prompt"
          />
        </div>
      )}

      {/* AI Tool selector */}
      <div role="group" aria-labelledby={toolsLabelId}>
        <p id={toolsLabelId} className={FIELD_LABEL}>
          AI Tool
        </p>
        <div className="grid grid-cols-2 gap-1">
          {AI_TOOLS.map((tool) => {
            const isActive = aiTool === tool.id;
            const availability = REGION_TOOL_AVAILABILITY[tool.id];
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onUpdate({ aiTool: tool.id })}
                disabled={!availability.available}
                className={segmentClass(isActive, 'w-full min-w-0 px-1')}
                aria-pressed={isActive}
                aria-describedby={availability.available ? undefined : `${fieldId}-unavailable-${tool.id}`}
                title={availability.available ? tool.description : availability.reason}
              >
                <span className="truncate">{tool.label}</span>
              </button>
            );
          })}
        </div>
        {unavailableTools.map((tool) => (
          <p
            key={tool.id}
            id={`${fieldId}-unavailable-${tool.id}`}
            className="mt-1.5 type-caption text-text-muted"
          >
            {tool.label}: {REGION_TOOL_AVAILABILITY[tool.id].reason}
          </p>
        ))}
      </div>

      {/* Strength slider */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor={strengthId} className="mono-label text-text-body">
            Strength
          </label>
          <span className="data-mono text-text-primary">
            {Math.round(strength * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          id={strengthId}
          value={Math.round(strength * 100)}
          onChange={(e) => onUpdate({ strength: Number(e.target.value) / 100 })}
          className="w-full accent-[var(--color-accent-primary)]"
          aria-label="Generation strength"
          aria-describedby={strengthHelpId}
        />
        <p id={strengthHelpId} className="mt-1 type-caption text-text-muted">
          {strengthHelp}
        </p>
      </div>

      {/* Blend edges toggle - drives the client-side paste-back (regionBlend.ts) */}
      <div>
      <div className="flex items-center justify-between">
        <span id={blendLabelId} className="mono-label text-text-body">Blend Edges</span>
        <button
          type="button"
          onClick={() =>
            onUpdate({
              mask: { ...mask, blendEdges: !mask.blendEdges },
            })
          }
          className={cn(
            'relative w-10 h-5 rounded-full transition-colors duration-200',
            mask.blendEdges ? 'bg-accent-primary' : 'bg-elevated border border-border'
          )}
          role="switch"
          aria-checked={mask.blendEdges}
          aria-labelledby={blendLabelId}
          aria-describedby={blendHelpId}
        >
          <span
            className={cn(
              'absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform duration-200',
              mask.blendEdges ? 'translate-x-5 bg-void' : 'bg-text-muted'
            )}
          />
        </button>
      </div>
        <p id={blendHelpId} className="mt-1 type-caption text-text-muted">
          {mask.blendEdges
            ? 'The result is pasted back over the original through the mask, so everything outside the region stays exactly as it was.'
            : 'Off: the whole generated frame is used as-is, including slight drift outside the region.'}
        </p>
      </div>

      {/* Feather radius slider - the width of the paste-back's soft edge */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor={featherId} className="mono-label text-text-body">
            Feather
          </label>
          <span className={cn('data-mono', mask.blendEdges ? 'text-text-primary' : 'text-text-muted')}>
            {mask.featherRadius}px
          </span>
        </div>
        <input
          id={featherId}
          type="range"
          min={0}
          max={FEATHER_MAX}
          value={mask.featherRadius}
          disabled={!mask.blendEdges}
          onChange={(e) =>
            onUpdate({
              mask: { ...mask, featherRadius: Number(e.target.value) },
            })
          }
          className="w-full accent-[var(--color-accent-primary)] disabled:cursor-not-allowed disabled:opacity-50"
          aria-describedby={featherHelpId}
        />
        <p id={featherHelpId} className="mt-1 type-caption text-text-muted">
          {mask.blendEdges
            ? 'Width of the soft edge where the region fades into the original (0 = hard edge).'
            : 'Feather softens the Blend Edges seam; turn Blend Edges on to use it.'}
        </p>
      </div>

      {/* Invert mask toggle */}
      <div className="flex items-center justify-between">
        <span className="mono-label text-text-body" aria-hidden="true">Invert Mask</span>
        <button
          type="button"
          onClick={() => onUpdate({ invertMask: !invertMask })}
          className={cn(
            'relative w-10 h-5 rounded-full transition-colors duration-200',
            invertMask ? 'bg-accent-primary' : 'bg-elevated border border-border'
          )}
          role="switch"
          aria-checked={invertMask}
          aria-label="Invert mask"
          aria-describedby={invertHelpId}
        >
          <span
            className={cn(
              'absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform duration-200',
              invertMask ? 'translate-x-5 bg-void' : 'bg-text-muted'
            )}
          />
        </button>
      </div>

      <p id={invertHelpId} className="-mt-2 type-caption text-text-muted">
        {invertMask
          ? 'Everything outside the region is regenerated; the region itself is kept.'
          : 'Only the region is regenerated.'}
      </p>

      {/* Generate button */}
      <Button
        variant="primary"
        fullWidth
        onClick={onGenerate}
        isLoading={isGenerating}
        loadingLabel="Generating"
        className="mt-2"
      >
        Generate Region
      </Button>
      {isGenerating ? <CancelJobButton jobId={runningJobId} size="sm" fullWidth /> : null}
    </div>
  );
});
