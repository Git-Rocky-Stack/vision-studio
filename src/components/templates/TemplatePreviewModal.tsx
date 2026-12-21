import { useRef } from 'react';
import { Button } from '@/components/ui/Button';
import { motion, AnimatePresence } from 'framer-motion';
import type { ProjectTemplate } from '@/types/template';
import { DialogCloseButton } from '@/components/ui/DialogCloseButton';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { formatDimensions } from '@/utils/formatUtils';

const categoryLabels: Record<string, string> = {
  youtube: 'YouTube',
  social: 'Social Media',
  marketing: 'Marketing',
  art: 'Art & Creative',
};

interface TemplatePreviewModalProps {
  template: ProjectTemplate | null;
  onClose: () => void;
  onUseTemplate: (template: ProjectTemplate) => void;
  onEditTemplate: (template: ProjectTemplate) => void;
}

export function TemplatePreviewModal({
  template,
  onClose,
  onUseTemplate,
  onEditTemplate,
}: TemplatePreviewModalProps) {
  // Shared modal contract: focus in, Tab trapped, Escape closes, focus restored.
  const modalRef = useRef<HTMLDivElement>(null);

  useDialogFocus(modalRef, { open: template !== null, onEscape: onClose });

  return (
    <AnimatePresence>
      {template && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center"
          onClick={onClose}
        >
          {/* Backdrop */}
          <div className="absolute inset-0 bg-void/90 backdrop-blur-sm" />

          {/* Modal */}
          <motion.div
            ref={modalRef}
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Template preview"
            className="raised-panel dialog-shell relative w-full max-w-[720px] max-h-[80vh] overflow-hidden flex flex-col"
          >
            {/* Close Button */}
            <DialogCloseButton
              label="Close template preview"
              onClick={onClose}
              className="absolute top-4 right-4 z-10"
            />

            {/* Header. The category is named by its label; it carries no hue
                of its own (one accent - see category-hue.test.ts). */}
            <div className="border-b border-border p-6 pb-4 pr-24">
              <h2 className="type-title truncate" title={template.name}>
                {template.name}
              </h2>
              <div className="mt-1 flex items-center gap-3">
                <span className="mono-label text-text-body">
                  {categoryLabels[template.category] || template.category}
                </span>
                {template.isCustom && <span className="mono-label text-text-muted">Custom</span>}
              </div>
              {template.description ? (
                <p className="mt-2 text-text-body">{template.description}</p>
              ) : null}
            </div>

            {/* Settings Breakdown */}
            <div className="flex-1 space-y-5 overflow-y-auto p-6 scrollbar-hide">
              {/* Dimensions */}
              <div className="flex items-center gap-6">
                {/* Aspect ratio preview: the frame is drawn at the template's ratio */}
                <div className="relative flex h-24 w-24 flex-shrink-0 items-center justify-center">
                  <div
                    className="flex items-center justify-center rounded-md border-2 border-border"
                    style={{
                      width:
                        template.settings.width >= template.settings.height
                          ? '80px'
                          : `${(template.settings.width / template.settings.height) * 80}px`,
                      height:
                        template.settings.height >= template.settings.width
                          ? '80px'
                          : `${(template.settings.height / template.settings.width) * 80}px`,
                    }}
                    aria-hidden="true"
                  />
                </div>

                {/* Settings readout */}
                <dl className="recessed-well grid flex-1 grid-cols-2 gap-x-4 gap-y-3 p-3">
                  {[
                    { label: 'Resolution', value: formatDimensions(template.settings.width, template.settings.height) },
                    { label: 'Model', value: template.settings.model },
                    { label: 'Steps', value: String(template.settings.steps) },
                    { label: 'CFG Scale', value: String(template.settings.cfgScale) },
                  ].map(({ label, value }) => (
                    <div key={label} className="min-w-0">
                      <dt className="mono-label text-text-muted">{label}</dt>
                      <dd className="data-mono mt-0.5 truncate text-text-primary" title={value}>
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              {/* Prompt */}
              <div className="space-y-2">
                <p className="mono-label text-text-muted">Prompt</p>
                <p className="recessed-well p-3 leading-relaxed text-text-primary">
                  {template.settings.prompt}
                </p>
              </div>

              {/* Negative Prompt */}
              {template.settings.negativePrompt && (
                <div className="space-y-2">
                  <p className="mono-label text-text-muted">Negative Prompt</p>
                  <p className="recessed-well p-3 leading-relaxed text-text-body">
                    {template.settings.negativePrompt}
                  </p>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-3 border-t border-border p-6 pt-4">
              {template.isCustom && (
                <Button variant="ghost" onClick={() => onEditTemplate(template)}>
                  Edit Template
                </Button>
              )}
              <div className="flex-1" />
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="cinema" onClick={() => onUseTemplate(template)}>
                Use Template
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
