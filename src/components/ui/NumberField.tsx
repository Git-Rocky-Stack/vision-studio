import { useRef, useState } from 'react';

import { fieldClass, type FieldSize } from '@/components/ui/field';
import { cn } from '@/utils/cn';

interface NumberFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max' | 'size'> {
  value: number | undefined;
  /** Called with a number inside `min`..`max`, never with a half-typed one. */
  onChange: (value: number) => void;
  /** For an optional number: called when the field is emptied. */
  onClear?: () => void;
  min?: number;
  max?: number;
  /** Whole numbers only. */
  integer?: boolean;
  /**
   * Typed text waits until the field is left or Enter is pressed, for a number
   * whose passing values do harm: "10" goes through "1", which would trim a
   * clip to a second. The arrow keys and the stepper still apply at once.
   */
  applyOnLeave?: boolean;
  /** How the stored number reads when it is not being typed. */
  format?: (value: number) => string;
  size?: FieldSize;
}

/**
 * The one number field. While someone types, the text is theirs: a number in
 * range applies at once (see `applyOnLeave`), anything else waits until they
 * leave the field or press Enter, and is then pulled to the nearest limit.
 */
export function NumberField({
  value,
  onChange,
  onClear,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  integer = false,
  applyOnLeave = false,
  format = String,
  size = 'md',
  className,
  onBlur,
  onKeyDown,
  ...props
}: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const applied = useRef<number | null>(null);

  const read = (text: string) => (text.trim() === '' ? Number.NaN : Number(text));
  const isUsable = (next: number) => next >= min && next <= max && (!integer || Number.isInteger(next));

  const apply = (next: number) => {
    if (applied.current === next) return;
    applied.current = next;
    onChange(next);
  };

  const settle = () => {
    if (draft === null) return;
    const typed = read(draft);
    if (Number.isFinite(typed)) {
      apply(Math.min(max, Math.max(min, integer ? Math.round(typed) : typed)));
    }
    applied.current = null;
    setDraft(null);
  };

  return (
    <input
      {...props}
      type="number"
      min={Number.isFinite(min) ? min : undefined}
      max={Number.isFinite(max) ? max : undefined}
      value={draft ?? (value === undefined ? '' : format(value))}
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        const next = read(text);
        // Chromium marks typing with an input type; stepping has none.
        const isTyping = Boolean((event.nativeEvent as InputEvent).inputType);
        if (isUsable(next) && !(applyOnLeave && isTyping)) apply(next);
        // A lone minus sign also reads as empty, but is not a cleared field.
        else if (text === '' && !event.target.validity.badInput) onClear?.();
      }}
      onBlur={(event) => {
        settle();
        onBlur?.(event);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') settle();
        onKeyDown?.(event);
      }}
      className={fieldClass(size, cn('data-mono', className))}
    />
  );
}
