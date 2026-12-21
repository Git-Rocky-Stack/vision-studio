import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { DialogCloseButton } from '@/components/ui/DialogCloseButton';
import { useDialogFocus } from '@/hooks/useDialogFocus';

interface ScriptImportDialogProps {
  open: boolean;
  projectName: string;
  onClose: () => void;
  onGenerate: (payload: { title?: string; sourceText: string }) => void | Promise<void>;
}

export function ScriptImportDialog({
  open,
  projectName,
  onClose,
  onGenerate,
}: ScriptImportDialogProps) {
  const [title, setTitle] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Focus lands in the script field, Tab stays inside the dialog, and focus
  // returns to Import Script on close. Escape cannot abandon a running import:
  // it is contained (never reaches the workspace) but does nothing then.
  useDialogFocus(dialogRef, {
    open,
    onEscape: isGenerating ? undefined : onClose,
    initialFocusRef: textareaRef,
  });

  useEffect(() => {
    if (!open) {
      setTitle('');
      setSourceText('');
      setSourceError(null);
      setIsGenerating(false);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const handleGenerate = async () => {
    const trimmedSource = sourceText.trim();
    if (!trimmedSource) {
      setSourceError('Paste a script, outline, or scene brief to generate a draft.');
      return;
    }

    setSourceError(null);
    setIsGenerating(true);

    try {
      await onGenerate({
        title: title.trim() || undefined,
        sourceText: trimmedSource,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        onClick={() => {
          if (!isGenerating) {
            onClose();
          }
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Import Script"
      >
        <div className="absolute inset-0 bg-void/80 backdrop-blur-sm" />
        <motion.div
          ref={dialogRef}
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          className="raised-panel dialog-shell relative w-full max-w-3xl overflow-hidden"
          onClick={(event) => event.stopPropagation()}
          data-testid="script-import-dialog"
        >
          <div className="border-b border-border bg-linear-to-b from-sheen-soft to-sheen-faint px-6 py-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="type-title">Import script into {projectName}</h2>
                <p className="mt-2 max-w-2xl text-text-body">
                  Paste screenplay pages, an outline or a brief. The import stages scenes, beats and
                  elements as a draft; the storyboard changes only when you approve it.
                </p>
              </div>

              <DialogCloseButton label="Close script import" onClick={onClose} disabled={isGenerating} />
            </div>
          </div>

          <div className="space-y-5 px-6 py-6">
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
              <div className="space-y-4">
                <Input
                  label="Draft title"
                  placeholder="Optional draft title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  helper="Leave blank to let the importer derive a title from the first detected scene."
                />

                <Textarea
                  ref={textareaRef}
                  label="Script or outline"
                  placeholder={`INT. CONTROL ROOM, NIGHT\nCaptain Nova scans the console.\n\nEXT. ROOFTOP, DAWN\nThe skyline flickers below.`}
                  rows={14}
                  value={sourceText}
                  onChange={(event) => setSourceText(event.target.value)}
                  error={sourceError ?? undefined}
                  helper="Screenplay headings, paragraphs, bullets and rough briefs all work."
                />
              </div>

              {/* A flat side column under a hairline, not boxes inside the
                  dialog panel. */}
              <section
                aria-labelledby="script-import-staged"
                className="border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0"
              >
                <h3 id="script-import-staged" className="mono-label text-text-muted">
                  What gets staged
                </h3>
                <ul className="mt-3 space-y-2 text-text-body">
                  <li>Scene candidates and their order</li>
                  <li>Shot beat suggestions</li>
                  <li>Characters, locations, props and style cues</li>
                  <li>Issues to review before you commit</li>
                </ul>
                <p className="mt-4 type-caption">
                  In review you can rename scenes and drop weak candidates before approving.
                </p>
              </section>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
              <Button variant="secondary" onClick={onClose} disabled={isGenerating}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleGenerate}
                isLoading={isGenerating}
                data-primary-action
              >
                Generate Draft
              </Button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
