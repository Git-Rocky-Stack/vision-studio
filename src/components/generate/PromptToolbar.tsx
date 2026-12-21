import { cn } from '@/utils/cn';
import { useState } from 'react';

interface ToolbarButtonProps {
  /** The visible word. Sentence case in source; .mono-label sets it in caps. */
  label: string;
  /** The accessible name, kept from the icon era so assistive names stay stable. */
  title: string;
  onClick: () => void;
  active?: boolean;
  /** Toggles report their state; one-shot actions do not. */
  pressed?: boolean;
}

/**
 * A compact word button for the prompt's tool rows: the 11px instrument label
 * on a 28px cap, so five of them read as one family with the rest of the dock.
 */
function ToolbarButton({ label, title, onClick, active, pressed }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'mono-label h-7 flex-shrink-0 rounded-md px-2 transition',
        active
          ? 'text-accent-primary bg-accent-primary-muted'
          : 'text-text-body hover:bg-elevated hover:text-text-primary'
      )}
      title={title}
      aria-label={title}
      aria-pressed={pressed}
    >
      {label}
    </button>
  );
}

interface PromptToolbarProps {
  prompt: string;
  onRandomize: () => void;
  onEnhance: () => void;
}

/**
 * Actions that write the prompt text: a random starter, the AI enhancer, and
 * copy. Sits under the textarea.
 */
export function PromptToolbar({ prompt, onRandomize, onEnhance }: PromptToolbarProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!prompt.trim()) return;
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex items-center gap-1" role="toolbar" aria-label="Prompt actions">
      <ToolbarButton label="Random" title="Randomize prompt" onClick={onRandomize} />
      <ToolbarButton label="Enhance" title="AI enhance prompt" onClick={onEnhance} />
      <ToolbarButton
        label={copied ? 'Copied' : 'Copy'}
        title={copied ? 'Copied!' : 'Copy prompt'}
        onClick={handleCopy}
        active={copied}
      />
    </div>
  );
}

interface PromptLibraryActionsProps {
  isFavorited: boolean;
  onShowHistory: () => void;
  onToggleFavorite: () => void;
}

/**
 * Actions on the saved-prompt library: open the history, and favorite the
 * current prompt. They ride the label row, beside the field they act on, so
 * the prompt's five actions fit a 320px dock without wrapping.
 */
export function PromptLibraryActions({ isFavorited, onShowHistory, onToggleFavorite }: PromptLibraryActionsProps) {
  return (
    <div className="flex items-center gap-1" role="toolbar" aria-label="Prompt library">
      <ToolbarButton label="History" title="Prompt history" onClick={onShowHistory} />
      <ToolbarButton
        label={isFavorited ? 'Favorited' : 'Favorite'}
        title={isFavorited ? 'Remove from favorites' : 'Save to favorites'}
        onClick={onToggleFavorite}
        active={isFavorited}
        pressed={isFavorited}
      />
    </div>
  );
}
