import { Led } from '@/components/hardware';
import { cn } from '@/utils/cn';

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'cinema';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  /** Label shown beside the busy LED while isLoading (e.g. real progress). */
  loadingLabel?: React.ReactNode;
  fullWidth?: boolean;
  /**
   * @deprecated Ignored. The app ships no icons; buttons carry words only.
   * Kept for one migration step so callers can be converted area by area.
   */
  icon?: unknown;
  /** @deprecated Ignored, see `icon`. */
  iconPosition?: unknown;
}

/**
 * The one button. Every label is an instrument label: IBM Plex Mono,
 * UPPERCASE, +0.66px tracking (`.mono-label`), whatever the size. Size changes
 * the cap, never the type, so a toolbar button and a primary CTA read as the
 * same family. Buttons carry words only: the app ships no icons.
 */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  isLoading,
  loadingLabel,
  fullWidth,
  className,
  disabled,
  icon: _icon,
  iconPosition: _iconPosition,
  ...props
}: ButtonProps) {
  // whitespace-nowrap: a label is one phrase. In a narrow dock it holds its
  // line and the row of buttons wraps, instead of the label breaking in two.
  const baseStyles =
    'mono-label inline-flex items-center justify-center whitespace-nowrap transition duration-200 rounded-md disabled:opacity-40 disabled:cursor-not-allowed';

  const variants = {
    // Primary + cinema render as polished chrome metal caps - the website's
    // signature CTA. bg-accent-primary/text-void stay as the base fill and
    // label color beneath the metal gradient (and keep the variant contract);
    // .btn-chrome paints the cap, .vx-btn-chrome drives the hover/press
    // envelope, and .btn-chrome-cinema adds the hero breathing glow.
    primary: 'btn-chrome vx-btn-chrome bg-accent-primary text-void',
    secondary: 'raised-control vx-switch text-text-body hover:text-text-primary',
    ghost: 'vx-lift text-text-body hover:text-text-primary hover:bg-elevated',
    danger: 'vx-lift bg-status-error/10 text-status-error border border-status-error/30 hover:bg-status-error/20',
    cinema: 'btn-chrome vx-btn-chrome btn-chrome-cinema bg-accent-primary text-void',
  };

  // Height and padding only. The label stays 11px mono at every size.
  const sizes = {
    // Dock toolbars: three actions have to share a 335px row.
    xs: 'h-7 px-2.5 gap-1.5',
    sm: 'h-8 px-3 gap-2',
    md: 'h-9 px-4 gap-2',
    lg: 'h-11 px-6 gap-2',
  };

  // Every variant moves on a CSS hardware envelope, never a spring scale: chrome
  // caps on .vx-btn-chrome (lift + press detent), the secondary cap on
  // .vx-switch, ghost and danger on .vx-lift. All of them collapse under
  // prefers-reduced-motion, which framer's whileHover/whileTap did not.
  return (
    <button
      className={cn(
        baseStyles,
        variants[variant],
        sizes[size],
        fullWidth && 'w-full',
        className
      )}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      {...props}
    >
      {isLoading ? (
        <>
          <Led color="cue" pulse size={6} />
          <span>{loadingLabel ?? 'Working'}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
