import { memo, useId, useMemo } from 'react';
import { parsePrompt } from '@/utils/promptTokenizer';
import { cn } from '@/utils/cn';
import { TokenHighlighter } from './TokenHighlighter';

interface TokenWeightedEditorProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  maxTokens?: number;
}

const DEFAULT_MAX_TOKENS = 75;

/**
 * Rich prompt textarea with token highlighting overlay.
 * Parses the input through parsePrompt() to show syntax-colored highlights
 * and a token count indicator with soft warning when exceeding the limit.
 */
export const TokenWeightedEditor = memo(function TokenWeightedEditor({
  value,
  onChange,
  label,
  placeholder,
  maxTokens = DEFAULT_MAX_TOKENS,
}: TokenWeightedEditorProps) {
  const textareaId = useId();
  const countId = useId();
  const parsed = useMemo(() => parsePrompt(value), [value]);

  const isOverLimit = parsed.tokenCount > maxTokens;
  const hasWeights = parsed.tokens.some((token) => token.syntaxType !== 'normal');

  return (
    <div className="flex flex-col gap-1.5">
      {/* Label + token count */}
      <div className="flex items-center justify-between">
        <label htmlFor={textareaId} className="mono-label text-text-primary">
          {label}
        </label>
        <span
          id={countId}
          className={cn(
            'data-mono tabular-nums',
            // text-text-muted/60 fails WCAG AA contrast (~2.7:1); muted is ~5.2:1.
            isOverLimit ? 'text-status-warning' : 'text-text-muted',
          )}
        >
          {parsed.tokenCount}/{maxTokens}
        </span>
      </div>

      {/* Editor container */}
      <div className="relative">
        {/* Token highlight overlay */}
        <TokenHighlighter rawText={parsed.rawText} tokens={parsed.tokens} />

        {/* Textarea - transparent text so overlay highlights show through,
            but visible when no tokens are parsed. Prompt text is body copy, so
            it is set in the sans; the overlay in TokenHighlighter uses the same
            font, size, leading and padding so the highlights stay aligned. */}
        <textarea
          id={textareaId}
          aria-describedby={countId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          className={cn(
            'relative z-10 h-32 w-full resize-y rounded-md border bg-transparent p-2 text-sm leading-relaxed text-text-primary',
            'placeholder:text-text-muted',
            'focus-visible:border-accent-primary-border',
            'transition-colors duration-normal',
            isOverLimit ? 'border-status-warning/60' : 'border-border hover:border-border-hover',
          )}
        />
      </div>

      {/* Over-limit warning */}
      {isOverLimit && (
        <p className="type-caption text-status-warning">
          Over the token limit. SD 1.5 and SDXL ignore the words past it, so shorten the prompt.
        </p>
      )}

      {hasWeights && (
        <p className="type-caption">
          Weights work on the built-in engine and ComfyUI. OpenRouter and HuggingFace read the marks as plain text.
        </p>
      )}
    </div>
  );
});