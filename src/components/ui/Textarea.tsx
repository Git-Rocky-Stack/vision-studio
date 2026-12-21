import { fieldClass } from '@/components/ui/field';
import { cn } from '@/utils/cn';
import { forwardRef, useId } from 'react';

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helper?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, helper, rows = 4, id: externalId, ...props }, ref) => {
    const generatedId = useId();
    const textareaId = externalId ?? generatedId;

    // Build aria-describedby from error/helper messages
    const helperId = helper ? `${textareaId}-helper` : undefined;
    const errorId = error ? `${textareaId}-error` : undefined;
    const describedBy = [props['aria-describedby'], helper && !error ? helperId : undefined, error ? errorId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={textareaId} className="block mono-label text-text-body">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          aria-describedby={describedBy}
          aria-invalid={error ? true : props['aria-invalid']}
          // The shared field recipe (fieldClass): a recessed well carved into
          // the panel. Its focus and error borders are drawn by .recessed-well.
          className={fieldClass('md', cn('w-full resize-none', className))}
          {...props}
        />
        {helper && !error && (
          <p id={helperId} className="type-caption">{helper}</p>
        )}
        {error && (
          <p id={errorId} className="type-caption text-status-error">{error}</p>
        )}
      </div>
    );
  }
);

Textarea.displayName = 'Textarea';
