import { useEffect, useId, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { cn } from '@/utils/cn';
import { Led } from '@/components/hardware';
import { Button } from '@/components/ui/Button';
import { DisclosureState } from '@/components/ui/DisclosureState';
import { Slider } from '@/components/ui/Slider';
import { isLikelyVideoPath } from '@/components/ui/MediaPreview';
import { segmentClass } from '@/components/ui/segment';
import { useAppStore } from '@/store/appStore';
import { useEditTool } from '@/features/edit/useEditTool';
import type { EditOperation } from '@/features/edit/runEditTool';
import type { GuidedEditOperation } from '@/features/edit/runGuidedEditTool';
import { motion, AnimatePresence } from 'framer-motion';

interface AITool {
  id: string;
  name: string;
  description: string;
}

const AI_TOOLS: AITool[] = [
  { id: 'bg-removal', name: 'Background Removal', description: 'Cut out the subject with U2-Net, or swap in a new background.' },
  { id: 'upscale', name: 'AI Upscale', description: 'Raise resolution 2x or 4x with Real-ESRGAN.' },
  { id: 'style-transfer', name: 'Style Transfer', description: 'Repaint the image in a preset style.' },
  { id: 'gen-fill', name: 'Generative Fill', description: 'Paint a mask, then fill it from a prompt.' },
  { id: 'face-enhance', name: 'Face Enhancement', description: 'Restore facial detail with GFPGAN.' },
  { id: 'object-removal', name: 'Object Removal', description: 'Paint over an object to repaint it from its surroundings.' },
  { id: 'outpaint', name: 'AI Expand', description: 'Extend the canvas past its edges.' },
];

const STYLE_PRESETS = [
  { id: 'van-gogh', name: 'Van Gogh', modifier: 'in the style of Vincent van Gogh, swirling impasto brushstrokes, post-impressionist oil painting' },
  { id: 'monet', name: 'Monet', modifier: 'in the style of Claude Monet, impressionist oil painting, soft dappled light, plein air' },
  { id: 'ukiyo-e', name: 'Ukiyo-e', modifier: 'ukiyo-e woodblock print, flat colors, bold outlines, Edo period Japanese art' },
  { id: 'comic', name: 'Comic', modifier: 'comic book art, bold ink lines, halftone dots, dynamic composition' },
  { id: 'watercolor', name: 'Watercolor', modifier: 'watercolor painting, soft washes, flowing pigment, paper texture' },
  { id: 'pencil', name: 'Pencil Sketch', modifier: 'pencil sketch, graphite drawing, cross-hatching, detailed shading' },
];

/** Prose inputs in the tool cards: sans body text, never a size utility. */
const TEXT_INPUT =
  'w-full bg-surface border border-border rounded-md px-3 py-2 text-text-primary placeholder:text-text-muted focus:border-accent-primary transition';

// The three PR1 model-backed tools ride /api/v1/edit jobs.
const OPERATION_BY_TOOL: Record<string, EditOperation> = {
  'bg-removal': 'remove-background',
  upscale: 'upscale',
  'face-enhance': 'restore-faces',
};

// The four guided-pass tools (#34 PR2) - real img2img/inpaint/outpaint jobs
// through the user's selected checkpoint. Background replacement lives on
// the bg-removal card as a second, separately-dispatched operation.
const GUIDED_OPERATION_BY_TOOL: Record<string, GuidedEditOperation> = {
  'style-transfer': 'style-transfer',
  'gen-fill': 'generative-fill',
  'object-removal': 'object-removal',
  outpaint: 'ai-expand',
};

export function AIToolsPanel() {
  const [expandedTool, setExpandedTool] = useState<string | null>(null);

  // Tool-specific state
  const [edgeRefinement, setEdgeRefinement] = useState(50);
  const [bgReplacePrompt, setBgReplacePrompt] = useState('');
  const [upscaleFactor, setUpscaleFactor] = useState<2 | 4>(2);
  const [upscaleModel, setUpscaleModel] = useState('general');
  const [stylePreset, setStylePreset] = useState('van-gogh');
  const [styleStrength, setStyleStrength] = useState(75);
  const [stylePrompt, setStylePrompt] = useState('');
  const [genFillPrompt, setGenFillPrompt] = useState('');
  const [faceStrength, setFaceStrength] = useState(50);
  const [expandDirection, setExpandDirection] = useState<string[]>(['right']);
  const [expandPixels, setExpandPixels] = useState(256);
  const [expandPrompt, setExpandPrompt] = useState('');

  const {
    currentImage,
    currentImageAssetPath,
    setActiveTab,
    editAiMask,
    editAiMaskTool,
    editAiMaskBrushSize,
    setEditAiMask,
    setEditAiMaskTool,
    setEditAiMaskBrushSize,
    setEditAiMaskDrawing,
  } = useAppStore(
    useShallow((s) => ({
      currentImage: s.currentImage,
      currentImageAssetPath: s.currentImageAssetPath,
      setActiveTab: s.setActiveTab,
      editAiMask: s.editAiMask,
      editAiMaskTool: s.editAiMaskTool,
      editAiMaskBrushSize: s.editAiMaskBrushSize,
      setEditAiMask: s.setEditAiMask,
      setEditAiMaskTool: s.setEditAiMaskTool,
      setEditAiMaskBrushSize: s.setEditAiMaskBrushSize,
      setEditAiMaskDrawing: s.setEditAiMaskDrawing,
    })),
  );
  const { run, runGuided, isRunning, runningOperation, progress, error, notice, clearFeedback } =
    useEditTool();

  const isVideoSource = isLikelyVideoPath(currentImageAssetPath ?? currentImage);
  const canApply = Boolean(currentImageAssetPath) && !isVideoSource && !isRunning;
  const hasMask = Boolean(editAiMask && editAiMask.points.length > 0);

  // Opening a mask tool turns the canvas into a drawing surface; closing it
  // (or unmounting the panel) hands the pointer back.
  useEffect(() => {
    setEditAiMaskDrawing(expandedTool === 'gen-fill' || expandedTool === 'object-removal');
    return () => setEditAiMaskDrawing(false);
  }, [expandedTool, setEditAiMaskDrawing]);

  const handleApply = (toolId: string) => {
    if (!canApply || !currentImageAssetPath) {
      return;
    }
    const guidedOperation = GUIDED_OPERATION_BY_TOOL[toolId];
    if (guidedOperation) {
      if (guidedOperation === 'style-transfer') {
        const preset = STYLE_PRESETS.find((style) => style.id === stylePreset);
        void runGuided('style-transfer', {
          source_path: currentImageAssetPath,
          styleModifier: preset?.modifier ?? '',
          styleStrength,
          prompt: stylePrompt,
        });
      } else if (guidedOperation === 'generative-fill') {
        void runGuided('generative-fill', {
          source_path: currentImageAssetPath,
          prompt: genFillPrompt,
          mask: editAiMask,
        });
      } else if (guidedOperation === 'object-removal') {
        void runGuided('object-removal', {
          source_path: currentImageAssetPath,
          mask: editAiMask,
        });
      } else {
        void runGuided('ai-expand', {
          source_path: currentImageAssetPath,
          prompt: expandPrompt,
          directions: expandDirection as ('up' | 'down' | 'left' | 'right')[],
          pixels: expandPixels,
        });
      }
      return;
    }
    const operation = OPERATION_BY_TOOL[toolId];
    if (!operation) {
      return;
    }
    if (operation === 'remove-background') {
      void run(operation, {
        source_path: currentImageAssetPath,
        edge_refinement: edgeRefinement,
      });
    } else if (operation === 'upscale') {
      void run(operation, {
        source_path: currentImageAssetPath,
        scale: upscaleFactor,
        model: upscaleModel === 'anime' ? 'anime' : 'general',
        face_enhance: upscaleModel === 'face',
      });
    } else {
      void run(operation, {
        source_path: currentImageAssetPath,
        strength: faceStrength,
      });
    }
  };

  const toggleTool = (toolId: string) => {
    setExpandedTool(expandedTool === toolId ? null : toolId);
  };

  const toggleDirection = (dir: string) => {
    setExpandDirection((prev) =>
      prev.includes(dir) ? prev.filter((d) => d !== dir) : [...prev, dir]
    );
  };

  const isToolProcessing = (toolId: string) => {
    const operation = OPERATION_BY_TOOL[toolId] ?? GUIDED_OPERATION_BY_TOOL[toolId];
    return Boolean(isRunning && operation && runningOperation === operation);
  };

  const fieldId = useId();
  // Real progress beside the busy LED while a tool runs (Button loadingLabel).
  const processingLabel = progress > 0 ? `${Math.round(progress)}%` : undefined;

  // Shared mask controls for the two inpaint-mask tools.
  const maskControls = (
    <div className="space-y-3" data-testid="edit-ai-mask-controls">
      <div className="space-y-1.5" role="group" aria-labelledby={`${fieldId}-mask-tool`}>
        <p id={`${fieldId}-mask-tool`} className="mono-label text-text-body">Mask tool</p>
        <div className="grid grid-cols-2 gap-1">
          {([
            { id: 'brush', label: 'Brush' },
            { id: 'rectangle', label: 'Rectangle' },
          ] as const).map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setEditAiMaskTool(id)}
              aria-pressed={editAiMaskTool === id}
              className={segmentClass(editAiMaskTool === id, 'w-full')}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {editAiMaskTool === 'brush' && (
        <Slider
          label="Brush Size"
          value={editAiMaskBrushSize}
          min={10}
          max={150}
          onChange={setEditAiMaskBrushSize}
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="type-caption">
          {hasMask ? 'Mask ready. Draw again to replace it.' : 'Draw over the area on the image.'}
        </p>
        <Button variant="secondary" size="xs" onClick={() => setEditAiMask(null)} disabled={!hasMask}>
          Clear Mask
        </Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Last run failed - honest message, Foundry pointer when installable */}
      {error && (
        <div
          role="alert"
          data-testid="edit-tool-error"
          className="flex items-start gap-2 rounded-sm border border-status-error-border bg-status-error-muted px-3 py-2"
        >
          <Led color="rec" size={6} className="mt-1.5 flex-shrink-0" />
          <p className="flex-1 type-caption text-status-error">{error}</p>
          <div className="flex flex-shrink-0 items-center gap-1">
            {/install .* from the Foundry/i.test(error) && (
              <button
                type="button"
                aria-label="Open Foundry"
                onClick={() => setActiveTab('foundry')}
                className="mono-label h-7 rounded-md px-2 text-status-error transition hover:bg-elevated hover:text-text-primary"
              >
                Open Foundry
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={clearFeedback}
              className="mono-label h-7 rounded-md px-2 text-status-error transition hover:bg-elevated hover:text-text-primary"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      {notice && !error && (
        <div
          role="status"
          data-testid="edit-tool-notice"
          className="flex items-start gap-2 rounded-sm border border-border bg-elevated px-3 py-2"
        >
          <p className="flex-1 type-caption text-text-body">{notice}</p>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={clearFeedback}
            className="mono-label h-7 flex-shrink-0 rounded-md px-2 text-text-body transition hover:bg-surface hover:text-text-primary"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tool Cards */}
      {AI_TOOLS.map((tool) => {
        const isExpanded = expandedTool === tool.id;
        const isProcessing = isToolProcessing(tool.id);

        return (
          <div
            key={tool.id}
            className={cn(
              'rounded-md border transition overflow-hidden',
              isExpanded
                ? 'border-border-hover bg-elevated'
                : 'border-border bg-elevated/50 hover:border-border-hover'
            )}
          >
            {/* Card Header */}
            <button
              type="button"
              onClick={() => toggleTool(tool.id)}
              aria-expanded={isExpanded}
              className="flex w-full items-center gap-3 px-3 py-3 text-left"
            >
              <div className="min-w-0 flex-1">
                <h4 className="type-section">
                  {tool.name}
                </h4>
                <p className="type-caption">{tool.description}</p>
              </div>
              <DisclosureState open={isExpanded} />
            </button>

            {/* Expanded Controls */}
            <AnimatePresence>
              {isExpanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="px-3 pb-3 space-y-3">
                    {/* Background Removal */}
                    {tool.id === 'bg-removal' && (
                      <>
                        <Slider
                          label="Edge Refinement"
                          value={edgeRefinement}
                          min={0}
                          max={100}
                          onChange={setEdgeRefinement}
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          fullWidth
                          isLoading={isProcessing}
                          loadingLabel={processingLabel}
                          disabled={!canApply}
                          onClick={() => handleApply(tool.id)}
                          aria-label="Process with Background Removal"
                        >
                          Remove Background
                        </Button>
                        {/* #34 PR2: background replacement - a real inverted-u2net
                            inpaint through the selected checkpoint, not a knob. */}
                        <div className="h-px bg-border" aria-hidden="true" />
                        <input
                          value={bgReplacePrompt}
                          onChange={(e) => setBgReplacePrompt(e.target.value)}
                          placeholder="Describe the new background"
                          aria-label="Replacement background description"
                          className={TEXT_INPUT}
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          fullWidth
                          isLoading={isRunning && runningOperation === 'background-replace'}
                          loadingLabel={processingLabel}
                          disabled={!canApply || !bgReplacePrompt.trim()}
                          onClick={() => {
                            if (!currentImageAssetPath) return;
                            void runGuided('background-replace', {
                              source_path: currentImageAssetPath,
                              prompt: bgReplacePrompt,
                            });
                          }}
                          aria-label="Replace the background"
                        >
                          Replace Background
                        </Button>
                      </>
                    )}

                    {/* AI Upscale */}
                    {tool.id === 'upscale' && (
                      <>
                        <div className="space-y-1.5" role="group" aria-labelledby={`${fieldId}-scale`}>
                          <p id={`${fieldId}-scale`} className="mono-label text-text-body">Scale</p>
                          <div className="grid grid-cols-2 gap-1">
                            {([2, 4] as const).map((factor) => (
                              <button
                                key={factor}
                                type="button"
                                onClick={() => setUpscaleFactor(factor)}
                                aria-pressed={upscaleFactor === factor}
                                className={segmentClass(upscaleFactor === factor, 'w-full')}
                              >
                                {factor}x
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor={`${fieldId}-upscale-model`} className="mono-label block text-text-body">
                            Model
                          </label>
                          <select
                            id={`${fieldId}-upscale-model`}
                            value={upscaleModel}
                            onChange={(e) => setUpscaleModel(e.target.value)}
                            className="w-full appearance-none bg-elevated border border-border rounded-md px-3 py-2 text-text-primary focus:border-accent-primary transition"
                          >
                            <option value="general">General</option>
                            <option value="face">Face</option>
                            <option value="anime">Anime</option>
                          </select>
                        </div>
                        <Button
                          variant="primary"
                          size="sm"
                          fullWidth
                          isLoading={isProcessing}
                          loadingLabel={processingLabel}
                          disabled={!canApply}
                          onClick={() => handleApply(tool.id)}
                          aria-label="Process with AI Upscale"
                        >
                          Upscale
                        </Button>
                      </>
                    )}

                    {/* Style Transfer (guided pass - PR2) */}
                    {tool.id === 'style-transfer' && (
                      <>
                        <div className="grid grid-cols-2 gap-1" role="group" aria-label="Style preset">
                          {STYLE_PRESETS.map((style) => (
                            <button
                              key={style.id}
                              type="button"
                              onClick={() => setStylePreset(style.id)}
                              aria-pressed={stylePreset === style.id}
                              title={style.name}
                              className={segmentClass(stylePreset === style.id, 'w-full min-w-0 px-1')}
                            >
                              <span className="truncate">{style.name}</span>
                            </button>
                          ))}
                        </div>
                        <Slider
                          label="Strength"
                          value={styleStrength}
                          min={0}
                          max={100}
                          onChange={setStyleStrength}
                          valueFormatter={(v) => `${v}%`}
                        />
                        <input
                          value={stylePrompt}
                          onChange={(e) => setStylePrompt(e.target.value)}
                          placeholder="Add extra description (optional)"
                          aria-label="Style transfer description"
                          className={TEXT_INPUT}
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          fullWidth
                          isLoading={isProcessing}
                          loadingLabel={processingLabel}
                          disabled={!canApply}
                          onClick={() => handleApply(tool.id)}
                          aria-label="Process with Style Transfer"
                        >
                          Apply Style
                        </Button>
                      </>
                    )}

                    {/* Generative Fill (guided pass - PR2) */}
                    {tool.id === 'gen-fill' && (
                      <>
                        {maskControls}
                        <input
                          value={genFillPrompt}
                          onChange={(e) => setGenFillPrompt(e.target.value)}
                          placeholder="Describe fill content"
                          aria-label="Generative fill description"
                          className={TEXT_INPUT}
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          fullWidth
                          isLoading={isProcessing}
                          loadingLabel={processingLabel}
                          disabled={!canApply || !hasMask || !genFillPrompt.trim()}
                          onClick={() => handleApply(tool.id)}
                          aria-label="Process with Generative Fill"
                        >
                          Generate Fill
                        </Button>
                      </>
                    )}

                    {/* Face Enhancement */}
                    {tool.id === 'face-enhance' && (
                      <>
                        <Slider
                          label="Enhancement"
                          value={faceStrength}
                          min={0}
                          max={100}
                          onChange={setFaceStrength}
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          fullWidth
                          isLoading={isProcessing}
                          loadingLabel={processingLabel}
                          disabled={!canApply}
                          onClick={() => handleApply(tool.id)}
                          aria-label="Process with Face Enhancement"
                        >
                          Enhance Face
                        </Button>
                      </>
                    )}

                    {/* Object Removal (guided pass - PR2) */}
                    {tool.id === 'object-removal' && (
                      <>
                        {maskControls}
                        <p className="type-caption">
                          Removal is AI inpainting: the masked area is repainted from
                          the surrounding scene.
                        </p>
                        <Button
                          variant="primary"
                          size="sm"
                          fullWidth
                          isLoading={isProcessing}
                          loadingLabel={processingLabel}
                          disabled={!canApply || !hasMask}
                          onClick={() => handleApply(tool.id)}
                          aria-label="Process with Object Removal"
                        >
                          Remove Object
                        </Button>
                      </>
                    )}

                    {/* AI Expand (guided pass - PR2) */}
                    {tool.id === 'outpaint' && (
                      <>
                        <div className="space-y-1.5" role="group" aria-labelledby={`${fieldId}-direction`}>
                          <p id={`${fieldId}-direction`} className="mono-label text-text-body">Direction</p>
                          <div className="grid grid-cols-4 gap-1">
                            {[
                              { id: 'up', label: 'Up' },
                              { id: 'down', label: 'Down' },
                              { id: 'left', label: 'Left' },
                              { id: 'right', label: 'Right' },
                            ].map(({ id, label }) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() => toggleDirection(id)}
                                aria-pressed={expandDirection.includes(id)}
                                className={segmentClass(expandDirection.includes(id), 'w-full px-1')}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor={`${fieldId}-expand-pixels`} className="mono-label block text-text-body">
                            Pixels
                          </label>
                          <input
                            id={`${fieldId}-expand-pixels`}
                            type="number"
                            value={expandPixels}
                            min={64}
                            max={512}
                            onChange={(e) => setExpandPixels(Number(e.target.value))}
                            className="w-full bg-surface border border-border rounded-md px-3 py-2 data-mono text-text-primary focus:border-accent-primary transition"
                          />
                        </div>
                        <input
                          value={expandPrompt}
                          onChange={(e) => setExpandPrompt(e.target.value)}
                          placeholder="Describe expanded area"
                          aria-label="Expanded area description"
                          className={TEXT_INPUT}
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          fullWidth
                          isLoading={isProcessing}
                          loadingLabel={processingLabel}
                          disabled={!canApply || expandDirection.length === 0}
                          onClick={() => handleApply(tool.id)}
                          aria-label="Process with AI Expand"
                        >
                          Expand Image
                        </Button>
                      </>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}
