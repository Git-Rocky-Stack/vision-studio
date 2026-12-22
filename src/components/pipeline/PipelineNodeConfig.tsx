import { memo, useId, useState } from 'react';
import { cn } from '@/utils/cn';
import { Slider } from '@/components/ui/Slider';
import { Switch } from '@/components/ui/Switch';
import { DisclosureState } from '@/components/ui/DisclosureState';
import { motion, AnimatePresence } from 'framer-motion';
import type { PipelineStep } from '@/types/pipeline';
import { fieldClass } from '@/components/ui/field';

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
  options: string[];
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mono-label mb-1 block text-text-body">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD_CLASS}>
        {options.map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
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
  const p = step.params;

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
                    value={String(p.model ?? 'Real-ESRGAN')}
                    options={['Real-ESRGAN', 'SwinIR', 'Lanczos']}
                    onChange={(v) => setParam('model', v)}
                  />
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
                <>
                  <SelectInput
                    label="Model"
                    value={String(p.model ?? 'GFPGAN')}
                    options={['GFPGAN', 'CodeFormer']}
                    onChange={(v) => setParam('model', v)}
                  />
                  <Slider
                    label="Strength"
                    value={Number(p.strength ?? 0.8)}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(v) => setParam('strength', v)}
                  />
                </>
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
                <SelectInput
                  label="Model"
                  value={String(p.model ?? 'RMBG')}
                  options={['RMBG', 'SAM']}
                  onChange={(v) => setParam('model', v)}
                />
              )}

              {/* Style Transfer */}
              {step.type === 'style-transfer' && (
                <>
                  <Slider
                    label="Strength"
                    value={Number(p.strength ?? 0.8)}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(v) => setParam('strength', v)}
                  />
                  <div>
                    <label htmlFor={`${fieldId}-reference`} className="mono-label mb-1 block text-text-body">Reference Image</label>
                    <input
                      id={`${fieldId}-reference`}
                      type="text"
                      value={String(p.referencePath ?? '')}
                      onChange={(e) => setParam('referencePath', e.target.value)}
                      placeholder="Path or URL"
                      className={FIELD_CLASS}
                    />
                  </div>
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
                      <input
                        id={`${fieldId}-width`}
                        type="number"
                        value={Number(p.width ?? 1024)}
                        onChange={(e) => setParam('width', Number(e.target.value))}
                        min={64}
                        max={4096}
                        className={FIELD_CLASS}
                      />
                    </div>
                    <div className="flex-1">
                      <label htmlFor={`${fieldId}-height`} className="mono-label mb-1 block text-text-body">Height</label>
                      <input
                        id={`${fieldId}-height`}
                        type="number"
                        value={Number(p.height ?? 1024)}
                        onChange={(e) => setParam('height', Number(e.target.value))}
                        min={64}
                        max={4096}
                        className={FIELD_CLASS}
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

              {/* Custom */}
              {step.type === 'custom' && (
                <div>
                  <label htmlFor={`${fieldId}-endpoint`} className="mono-label mb-1 block text-text-body">Endpoint URL</label>
                  <input
                    id={`${fieldId}-endpoint`}
                    type="text"
                    value={String(p.endpoint ?? '')}
                    onChange={(e) => setParam('endpoint', e.target.value)}
                    placeholder="https://"
                    className={FIELD_CLASS}
                  />
                </div>
              )}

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
