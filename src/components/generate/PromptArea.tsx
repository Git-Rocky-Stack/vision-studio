import { useState } from 'react';
import { cn } from '@/utils/cn';
import { Textarea } from '@/components/ui/Textarea';
import { DisclosureState } from '@/components/ui/DisclosureState';
import { PromptLibraryActions, PromptToolbar } from './PromptToolbar';
import { AnimatePresence, motion } from 'framer-motion';
import { formatCount } from '@/utils/formatUtils';

interface PromptAreaProps {
  prompt: string;
  onPromptChange: (value: string) => void;
  negativePrompt: string;
  onNegativePromptChange: (value: string) => void;
  generationType: 'image' | 'video';
  isFavorited: boolean;
  onRandomize: () => void;
  onEnhance: () => void;
  onShowHistory: () => void;
  onToggleFavorite: () => void;
}

export function PromptArea({
  prompt,
  onPromptChange,
  negativePrompt,
  onNegativePromptChange,
  generationType,
  isFavorited,
  onRandomize,
  onEnhance,
  onShowHistory,
  onToggleFavorite,
}: PromptAreaProps) {
  const [showNegative, setShowNegative] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  return (
    <div className="space-y-3">
      {/* Label row: the field name, its length, and the library actions. */}
      {/* Wraps at the default dock width once the count is there. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <label htmlFor="prompt-input" className="mono-label text-text-body">
          Prompt
        </label>
        {/* A labelled count once there is text; never a bare number, and not
            a live region, which would announce every keystroke. */}
        {prompt.length > 0 && (
          <span className="data-mono text-text-muted">{formatCount(prompt.length, 'character')}</span>
        )}
        <span className="flex-1" />
        <PromptLibraryActions
          isFavorited={isFavorited}
          onShowHistory={onShowHistory}
          onToggleFavorite={onToggleFavorite}
        />
      </div>

      {/* Prompt textarea with focus glow wrapper */}
      <div
        className={cn(
          'rounded-md transition-shadow duration-200',
          isFocused && 'shadow-accent-subtle'
        )}
      >
        <Textarea
          id="prompt-input"
          data-testid="prompt-input"
          value={prompt}
          onChange={(e) => onPromptChange(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholder={
            generationType === 'image'
              ? 'Describe the image you want to create'
              : 'Describe the video you want to create'
          }
          rows={6}
          className="resize-none"
        />
      </div>

      {/* Toolbar */}
      <PromptToolbar prompt={prompt} onRandomize={onRandomize} onEnhance={onEnhance} />

      {/* Negative prompt disclosure: the field label is the header, and the
          state word at its right end says what a click will do. */}
      <button
        type="button"
        onClick={() => setShowNegative(!showNegative)}
        aria-expanded={showNegative}
        className="flex h-8 w-full items-center justify-between gap-2 border-t border-border pt-1 text-text-body transition-colors hover:text-text-primary"
      >
        <span className="mono-label">Negative prompt</span>
        <DisclosureState open={showNegative} />
      </button>

      <AnimatePresence>
        {showNegative && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <Textarea
              id="negative-prompt-input"
              data-testid="negative-prompt-input"
              aria-label="Negative prompt"
              value={negativePrompt}
              onChange={(e) => onNegativePromptChange(e.target.value)}
              placeholder="Things to avoid in the generation"
              rows={3}
              className="resize-none"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
