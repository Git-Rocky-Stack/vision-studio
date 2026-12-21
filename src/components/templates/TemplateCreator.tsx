import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/utils/cn';
import { Button } from '@/components/ui/Button';
import { segmentClass } from '@/components/ui/segment';
import { Slider } from '@/components/ui/Slider';
import { useAppStore } from '@/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import type { ProjectTemplate } from '@/types/template';
import type { ModelRecord } from '@/types/model';
import { motion, AnimatePresence } from 'framer-motion';
import { DialogCloseButton } from '@/components/ui/DialogCloseButton';
import { useDialogFocus } from '@/hooks/useDialogFocus';

const CATEGORIES: {
  id: ProjectTemplate['category'];
  label: string;
}[] = [
  { id: 'social', label: 'Social Media' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'marketing', label: 'Marketing' },
  { id: 'art', label: 'Art & Creative' },
];

const DIMENSION_PRESETS = [
  { label: '1:1 Square', width: 1024, height: 1024 },
  { label: '16:9 Wide', width: 1920, height: 1080 },
  { label: '9:16 Tall', width: 1080, height: 1920 },
  { label: '4:3', width: 1024, height: 768 },
  { label: '3:2', width: 1024, height: 683 },
  { label: 'YouTube', width: 1280, height: 720 },
];

const CATEGORY_THUMBNAILS: Record<ProjectTemplate['category'], string> = {
  youtube: 'YT',
  social: 'SOC',
  marketing: 'MKT',
  art: 'ART',
};

interface TemplateCreatorProps {
  onClose: () => void;
  editingTemplate?: ProjectTemplate | null;
}

const FALLBACK_MODELS = [
  { id: 'flux-dev', name: 'FLUX.1 [dev]' },
  { id: 'sd3.5-large', name: 'Stable Diffusion 3.5 Large' },
  { id: 'flux-fill', name: 'FLUX.1 Fill [dev]' },
  { id: 'sd3.5-medium', name: 'Stable Diffusion 3.5 Medium' },
  { id: 'flux-schnell', name: 'FLUX.1 [schnell]' },
  { id: 'sd-1-5', name: 'Stable Diffusion 1.5' },
];

export function TemplateCreator({ onClose, editingTemplate }: TemplateCreatorProps) {
  const { addUserTemplate, updateUserTemplate, availableModels } = useAppStore(
    useShallow((s) => ({ addUserTemplate: s.addUserTemplate, updateUserTemplate: s.updateUserTemplate, availableModels: s.availableModels }))
  );

  const models = availableModels.length > 0
    ? availableModels.map((m: ModelRecord) => ({ id: m.id ?? m.name, name: m.name ?? m.id }))
    : FALLBACK_MODELS;
  const [step, setStep] = useState(0);

  // Form state
  const [name, setName] = useState(editingTemplate?.name || '');
  const [description, setDescription] = useState(editingTemplate?.description || '');
  const [category, setCategory] = useState<ProjectTemplate['category']>(
    editingTemplate?.category || 'art'
  );
  const [width, setWidth] = useState(editingTemplate?.settings.width || 1024);
  const [height, setHeight] = useState(editingTemplate?.settings.height || 1024);
  const [useCustomDimensions, setUseCustomDimensions] = useState(false);
  const [model, setModel] = useState(editingTemplate?.settings.model || 'flux-dev');
  const [steps, setSteps] = useState(editingTemplate?.settings.steps || 25);
  const [cfgScale, setCfgScale] = useState(editingTemplate?.settings.cfgScale || 7.5);
  const [prompt, setPrompt] = useState(editingTemplate?.settings.prompt || '');
  const [negativePrompt, setNegativePrompt] = useState(
    editingTemplate?.settings.negativePrompt || ''
  );
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const nameId = useId();
  const descriptionId = useId();
  const categoryId = useId();
  const widthId = useId();
  const heightId = useId();
  const modelId = useId();
  const promptId = useId();
  const negativePromptId = useId();
  const dimensionPresetsId = useId();

  const nameInputRef = useRef<HTMLInputElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  // Shared modal contract: focus in (on the name), Tab trapped, Escape
  // closes, focus restored.
  useDialogFocus(dialogRef, { open: true, onEscape: onClose, initialFocusRef: nameInputRef });

  // Moving between steps unmounts the focused field: the step's primary field
  // (Details: name, Prompts: default prompt) takes focus when the user lands on it.
  const previousStepRef = useRef(step);
  useEffect(() => {
    if (previousStepRef.current === step) return;
    previousStepRef.current = step;
    const target = step === 0 ? nameInputRef.current : step === 3 ? promptRef.current : null;
    target?.focus({ preventScroll: true });
  }, [step]);

  const STEPS = [
    { label: 'Details' },
    { label: 'Dimensions' },
    { label: 'Settings' },
    { label: 'Prompts' },
  ];

  const canProceed = () => {
    switch (step) {
      case 0: return name.trim().length > 0;
      case 1: return width > 0 && height > 0;
      case 2: return true;
      case 3: return prompt.trim().length > 0;
      default: return false;
    }
  };

  const handleSave = () => {
    const thumbnail = CATEGORY_THUMBNAILS[category];

    const templateData: ProjectTemplate = {
      id: editingTemplate?.id || crypto.randomUUID(),
      name,
      description,
      category,
      thumbnail,
      settings: {
        width,
        height,
        model,
        steps,
        cfgScale,
        prompt,
        negativePrompt,
      },
      isCustom: true,
    };

    if (editingTemplate) {
      updateUserTemplate(editingTemplate.id, templateData);
    } else {
      addUserTemplate(templateData);
    }

    onClose();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-void/90 backdrop-blur-sm" />

      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
        onClick={(e) => e.stopPropagation()}
        className="raised-panel dialog-shell relative w-full max-w-[600px] max-h-[80vh] overflow-hidden flex flex-col"
      >
        {/* Close */}
        <DialogCloseButton
          label="Close template creator"
          onClick={onClose}
          className="absolute top-4 right-4 z-10"
        />

        {/* Header */}
        <div className="border-b border-border p-6 pb-4 pr-24">
          <h2 id={titleId} className="type-title">
            {editingTemplate ? 'Edit Template' : 'Create Template'}
          </h2>
          <p className="mt-1 type-caption">
            {editingTemplate ? 'Update your custom template.' : 'A reusable set of size, model and prompt settings.'}
          </p>
        </div>

        {/* Step Indicator: completed steps can be revisited; later ones
            unlock through Next. */}
        <ol className="flex items-center gap-1 border-b border-border px-6 py-3">
          {STEPS.map((s, i) => {
            const isActive = step === i;
            const isComplete = step > i;
            return (
              <li key={s.label} className="flex flex-1 items-center gap-1">
                <button
                  type="button"
                  onClick={() => i < step && setStep(i)}
                  disabled={!isComplete && !isActive}
                  aria-current={isActive ? 'step' : undefined}
                  className={segmentClass(isActive, cn(isComplete && 'text-text-primary', 'disabled:opacity-60'))}
                >
                  <span className="data-mono">{i + 1}</span>
                  {s.label}
                </button>
                {i < STEPS.length - 1 && (
                  <div
                    className={cn('h-px flex-1', isComplete ? 'bg-accent-primary-border' : 'bg-border')}
                    aria-hidden="true"
                  />
                )}
              </li>
            );
          })}
        </ol>

        {/* Step Content */}
        <div className="flex-1 overflow-y-auto p-6 scrollbar-hide">
          <AnimatePresence mode="wait">
            {/* Step 0: Name & Category */}
            {step === 0 && (
              <motion.div
                key="step-0"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-4"
              >
                <div>
                  <label htmlFor={nameId} className="mono-label mb-1.5 block text-text-body">
                    Template Name
                  </label>
                  <input
                    ref={nameInputRef}
                    id={nameId}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="My YouTube Thumbnail"
                    className="w-full bg-elevated border border-border rounded-md px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary transition"
                  />
                </div>

                <div>
                  <label htmlFor={descriptionId} className="mono-label mb-1.5 block text-text-body">
                    Description
                  </label>
                  <textarea
                    id={descriptionId}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What is this template for?"
                    rows={3}
                    className="w-full bg-elevated border border-border rounded-md px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary resize-none transition"
                  />
                </div>

                <div>
                  <span id={categoryId} className="mono-label mb-2 block text-text-body">
                    Category
                  </span>
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby={categoryId}>
                    {CATEGORIES.map((cat) => {
                      const isSelected = category === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCategory(cat.id)}
                          role="radio"
                          aria-checked={isSelected}
                          className={segmentClass(isSelected, 'h-9 w-full')}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {/* Step 1: Dimensions */}
            {step === 1 && (
              <motion.div
                key="step-1"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-4"
              >
                <div>
                  <span id={dimensionPresetsId} className="mono-label mb-2 block text-text-body">
                    Dimension Presets
                  </span>
                  <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby={dimensionPresetsId}>
                    {DIMENSION_PRESETS.map((preset) => {
                      const isSelected =
                        !useCustomDimensions &&
                        width === preset.width &&
                        height === preset.height;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setWidth(preset.width);
                            setHeight(preset.height);
                            setUseCustomDimensions(false);
                          }}
                          className={segmentClass(isSelected, 'h-auto w-full flex-col gap-0.5 py-2')}
                        >
                          <span className="block">{preset.label}</span>
                          <span className="data-mono block text-text-muted">
                            {preset.width}x{preset.height}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    aria-pressed={useCustomDimensions}
                    onClick={() => setUseCustomDimensions(!useCustomDimensions)}
                  >
                    {useCustomDimensions ? 'Use presets' : 'Custom dimensions'}
                  </Button>

                  {useCustomDimensions && (
                    <div className="grid grid-cols-2 gap-3 mt-3">
                      <div>
                        <label htmlFor={widthId} className="mono-label mb-1 block text-text-body">
                          Width
                        </label>
                        <input
                          id={widthId}
                          type="number"
                          value={width}
                          onChange={(e) => setWidth(Number(e.target.value))}
                          min={256}
                          max={4096}
                          step={64}
                          className="data-mono w-full bg-elevated border border-border rounded-md px-3 py-2 text-text-primary focus:border-accent-primary transition"
                        />
                      </div>
                      <div>
                        <label htmlFor={heightId} className="mono-label mb-1 block text-text-body">
                          Height
                        </label>
                        <input
                          id={heightId}
                          type="number"
                          value={height}
                          onChange={(e) => setHeight(Number(e.target.value))}
                          min={256}
                          max={4096}
                          step={64}
                          className="data-mono w-full bg-elevated border border-border rounded-md px-3 py-2 text-text-primary focus:border-accent-primary transition"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Preview */}
                <div className="flex items-center justify-center py-4">
                  <div
                    className="border-2 border-border rounded-md flex items-center justify-center"
                    style={{
                      width: width >= height ? '120px' : `${(width / height) * 120}px`,
                      height: height >= width ? '120px' : `${(height / width) * 120}px`,
                    }}
                  >
                    <span className="data-mono text-text-muted">
                      {width}x{height}
                    </span>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Step 2: Model & Settings */}
            {step === 2 && (
              <motion.div
                key="step-2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-4"
              >
                <div>
                  <span id={modelId} className="mono-label mb-1.5 block text-text-body">
                    Model
                  </span>
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby={modelId}>
                    {models.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setModel(m.id)}
                        role="radio"
                        aria-checked={model === m.id}
                        title={m.name}
                        className={segmentClass(model === m.id, 'h-9 w-full min-w-0 justify-start')}
                      >
                        <span className="truncate">{m.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <Slider
                  label="Steps"
                  value={steps}
                  min={10}
                  max={50}
                  onChange={setSteps}
                />

                <Slider
                  label="CFG Scale"
                  value={cfgScale}
                  min={1}
                  max={20}
                  step={0.5}
                  onChange={setCfgScale}
                />
              </motion.div>
            )}

            {/* Step 3: Prompts */}
            {step === 3 && (
              <motion.div
                key="step-3"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-4"
              >
                <div>
                  <label htmlFor={promptId} className="mono-label mb-1.5 block text-text-body">
                    Default Prompt
                  </label>
                  <textarea
                    ref={promptRef}
                    id={promptId}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Describe the default style and content"
                    rows={4}
                    className="w-full bg-elevated border border-border rounded-md px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary resize-none transition"
                  />
                  <p className="type-caption mt-1">
                    Pre-filled when the template is used.
                  </p>
                </div>

                <div>
                  <label htmlFor={negativePromptId} className="mono-label mb-1.5 block text-text-body">
                    Negative Prompt
                  </label>
                  <textarea
                    id={negativePromptId}
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    placeholder="What to avoid in generation"
                    rows={3}
                    className="w-full bg-elevated border border-border rounded-md px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary resize-none transition"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer Navigation */}
        <div className="p-6 pt-4 border-t border-border flex items-center gap-3">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          ) : (
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          )}

          <div className="flex-1" />

          <span className="data-mono text-text-muted">
            {step + 1} of {STEPS.length}
          </span>

          {step < STEPS.length - 1 ? (
            <Button
              variant="primary"
              onClick={() => setStep(step + 1)}
              disabled={!canProceed()}
            >
              Next
            </Button>
          ) : (
            <Button
              variant="cinema"
              onClick={handleSave}
              disabled={!canProceed()}
            >
              {editingTemplate ? 'Save Changes' : 'Create Template'}
            </Button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
