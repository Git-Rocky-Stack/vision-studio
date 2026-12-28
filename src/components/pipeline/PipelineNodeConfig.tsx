import { memo, useId, useState } from 'react';
import { cn } from '@/utils/cn';
import { NumberField } from '@/components/ui/NumberField';
import { Slider } from '@/components/ui/Slider';
import { Switch } from '@/components/ui/Switch';
import { DisclosureState } from '@/components/ui/DisclosureState';
import { motion, AnimatePresence } from 'framer-motion';
import type { PipelineStep } from '@/types/pipeline';
import { fieldClass } from '@/components/ui/field';
import { STYLE_TRANSFER_PRESETS } from '@/features/edit/styleTransferPresets';
import { LANCZOS_MAX_EDGE } from '@/features/pipeline/pixelMath';
import { unsupportedStepMessage } from '@/features/pipeline/runPipelineExecution';
import { normalizeStepParams, UPSCALE_MODEL_OPTIONS } from '@/features/pipeline/stepParams';

/** A text or number field inside the step settings: a sans value in a well. */
const FIELD_CLASS = fieldClass('md', 'w-full');

interface PipelineNodeConfigProps {
  step: PipelineStep;
  onUpdate: (params: Record<string, unknown>) => void;
  className?: string;
}

function SelectInput({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  /** A plain string is both the stored value and its label. */
  options: readonly (string | { value: string; label: string })[];
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mono-label mb-1 block text-text-body">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD_CLASS}>
        {options.map((opt) => {
          const { value: optionValue, label: optionLabel } = typeof opt === 'string' ? { value: opt, label: opt } : opt;
          return (
            <option key={optionValue} value={optionValue}>{optionLabel}</option>
          );
        })}
      </select>
    </div>
  );
}

export const PipelineNodeConfig = memo(function PipelineNodeConfig({
  step,
  onUpdate,
  className,
}: PipelineNodeConfigProps) {
  const [isOpen, setIsOpen] = useState(true);
  const fieldId = useId();
  // What a run of this step will do (stepParams.ts): options saved by older
  // builds that never ran show as what runs instead, and an edit saves that.
  const p = normalizeStepParams(step);

  function setParam(key: string, value: unknown) {
    onUpdate({ ...p, [key]: value });
  }

  return (
    <section className={cn('overflow-hidden', className)}>
      <h3>
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-elevated/60"
        >
          <span className="type-section min-w-0 flex-1 truncate" title={`${step.label} settings`}>
            {step.label} settings
          </span>
          <DisclosureState open={isOpen} />
        </button>
      </h3>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="px-3 pb-3 space-y-3">
              {/* Upscale */}
              {step.type === 'upscale' && (
                <>
                  <SelectInput
                    label="Scale"
                    value={String(p.scale ?? 4)}
                    options={['2', '4']}
                    onChange={(v) => setParam('scale', Number(v))}
                  />
                  <SelectInput
                    label="Model"
                    value={String(p.model)}
                    options={UPSCALE_MODEL_OPTIONS}
                    onChange={(v) => onUpdate({ ...p, model: v, face_enhance: v === 'lanczos' ? false : p.face_enhance })}
                  />
                  {p.model === 'lanczos' ? (
                    <p className="type-caption">
                      A plain resample on this computer, with no AI model, up to {LANCZOS_MAX_EDGE} px on the long edge.
                    </p>
                  ) : (
                    <div className="flex items-center justify-between">
                      <label htmlFor={`${fieldId}-face-enhance`} className="mono-label text-text-body">
                        Face enhance
                      </label>
                      <Switch
                        id={`${fieldId}-face-enhance`}
                        checked={p.face_enhance === true}
                        onChange={(checked) => setParam('face_enhance', checked)}
                        label="Face enhance"
                      />
                    </div>
                  )}
                </>
              )}

              {/* Denoise */}
              {step.type === 'denoise' && (
                <Slider
                  label="Strength"
                  value={Number(p.strength ?? 0.5)}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => setParam('strength', v)}
                />
              )}

              {/* Sharpen */}
              {step.type === 'sharpen' && (
                <>
                  <Slider
                    label="Amount"
                    value={Number(p.amount ?? 0.5)}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(v) => setParam('amount', v)}
                  />
                  {/* Whole pixels: the sharpen step blurs with a box of this radius. */}
                  <Slider
                    label="Radius"
                    value={Number(p.radius ?? 1)}
                    min={1}
                    max={5}
                    step={1}
                    onChange={(v) => setParam('radius', v)}
                  />
                </>
              )}

              {/* Face Restore */}
              {step.type === 'face-restore' && (
                <Slider
                  label="Strength"
                  value={Number(p.strength)}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => setParam('strength', v)}
                />
              )}

              {/* Color Correct */}
              {step.type === 'color-correct' && (
                <>
                  <Slider
                    label="Brightness"
                    value={Number(p.brightness ?? 0)}
                    min={-100}
                    max={100}
                    step={1}
                    onChange={(v) => setParam('brightness', v)}
                  />
                  <Slider
                    label="Contrast"
                    value={Number(p.contrast ?? 0)}
                    min={-100}
                    max={100}
                    step={1}
                    onChange={(v) => setParam('contrast', v)}
                  />
                  <Slider
                    label="Saturation"
                    value={Number(p.saturation ?? 0)}
                    min={-100}
                    max={100}
                    step={1}
                    onChange={(v) => setParam('saturation', v)}
                  />
                  <Slider
                    label="Temperature"
                    value={Number(p.temperature ?? 0)}
                    min={-100}
                    max={100}
                    step={1}
                    onChange={(v) => setParam('temperature', v)}
                  />
                </>
              )}

              {/* Background Remove */}
              {step.type === 'background-remove' && (
                <Slider
                  label="Edge refinement"
                  value={Number(p.edge_refinement)}
                  min={0}
                  max={100}
                  step={1}
                  onChange={(v) => setParam('edge_refinement', v)}
                />
              )}

              {/* Style Transfer */}
              {step.type === 'style-transfer' && (
                <>
                  <SelectInput
                    label="Style"
                    value={String(p.style)}
                    options={STYLE_TRANSFER_PRESETS.map((preset) => ({ value: preset.id, label: preset.name }))}
                    onChange={(v) => setParam('style', v)}
                  />
                  <div>
                    <label htmlFor={`${fieldId}-description`} className="mono-label mb-1 block text-text-body">Description</label>
                    <input
                      id={`${fieldId}-description`}
                      type="text"
                      value={String(p.prompt)}
                      onChange={(e) => setParam('prompt', e.target.value)}
                      placeholder="Optional"
                      className={FIELD_CLASS}
                    />
                  </div>
                  <Slider
                    label="Strength"
                    value={Number(p.strength)}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(v) => setParam('strength', v)}
                  />
                </>
              )}

              {/* Blur */}
              {step.type === 'blur' && (
                <>
                  <SelectInput
                    label="Type"
                    value={String(p.blurType ?? 'gaussian')}
                    options={['gaussian', 'box']}
                    onChange={(v) => setParam('blurType', v)}
                  />
                  <Slider
                    label="Radius"
                    value={Number(p.radius ?? 5)}
                    min={0}
                    max={20}
                    step={1}
                    onChange={(v) => setParam('radius', v)}
                  />
                </>
              )}

              {/* Crop/Resize */}
              {step.type === 'crop-resize' && (
                <>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label htmlFor={`${fieldId}-width`} className="mono-label mb-1 block text-text-body">Width</label>
                      <NumberField
                        id={`${fieldId}-width`}
                        value={Number(p.width ?? 1024)}
                        onChange={(value) => setParam('width', value)}
                        min={64}
                        max={4096}
                        integer
                        className="w-full"
                      />
                    </div>
                    <div className="flex-1">
                      <label htmlFor={`${fieldId}-height`} className="mono-label mb-1 block text-text-body">Height</label>
                      <NumberField
                        id={`${fieldId}-height`}
                        value={Number(p.height ?? 1024)}
                        onChange={(value) => setParam('height', value)}
                        min={64}
                        max={4096}
                        integer
                        className="w-full"
                      />
                    </div>
                  </div>
                  <SelectInput
                    label="Anchor"
                    value={String(p.anchor ?? 'center')}
                    options={['center', 'top-left', 'top-right', 'bottom-left', 'bottom-right']}
                    onChange={(v) => setParam('anchor', v)}
                  />
                </>
              )}

              {/* Custom: saved by an earlier build; it has no operation, so no settings. */}
              {step.type === 'custom' && <p className="type-caption">{unsupportedStepMessage('custom')}</p>}

              {/* Enable toggle at bottom */}
              <div className="flex items-center justify-between border-t border-border pt-3">
                <label htmlFor={`${fieldId}-enabled`} className="mono-label text-text-body">
                  Enabled
                </label>
                <Switch
                  id={`${fieldId}-enabled`}
                  checked={step.enabled}
                  onChange={() => {
                    onUpdate({ ...p, _enabled: !step.enabled });
                  }}
                  label={`Toggle ${step.label}`}
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
});
