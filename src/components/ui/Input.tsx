import { fieldClass } from '@/components/ui/field';
import { cn } from '@/utils/cn';
import { forwardRef, useId } from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helper?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, helper, type, id: externalId, ...props }, ref) => {
    const generatedId = useId();
    const inputId = externalId ?? generatedId;

    // Build aria-describedby from error/helper messages
    const helperId = helper ? `${inputId}-helper` : undefined;
    const errorId = error ? `${inputId}-error` : undefined;
    const describedBy = [props['aria-describedby'], helper && !error ? helperId : undefined, error ? errorId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

    const isNumeric = type === 'number';

    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block mono-label text-text-body">
            {label}
          </label>
        )}
        <div className="relative">
          <input
            ref={ref}
            id={inputId}
            type={type}
            aria-describedby={describedBy}
            aria-invalid={error ? true : props['aria-invalid']}
            // The shared field recipe (fieldClass): a recessed well carved
            // into the panel. Its focus and error borders are drawn by
            // .recessed-well itself; a number is a value, so it reads in the
            // data face.
            className={fieldClass('md', cn('w-full', isNumeric && 'data-mono', className))}
            {...props}
          />
        </div>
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

Input.displayName = 'Input';
