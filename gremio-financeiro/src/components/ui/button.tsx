// ===== BUTTON COMPONENT =====
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cn } from '../../utils/cn';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'success' | 'danger' | 'warning' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'md', asChild = false, loading = false, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    const baseStyles = 'inline-flex touch-manipulation select-none items-center justify-center gap-2 rounded-lg text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-primary active:translate-y-px disabled:pointer-events-none disabled:opacity-50';

    const variants = {
      default: 'bg-surface-2 text-text-primary shadow-sm hover:bg-surface-3',
      primary: 'bg-info text-white shadow-sm hover:bg-info/90',
      success: 'bg-success text-white shadow-sm hover:bg-success/90',
      danger: 'bg-danger text-white shadow-sm hover:bg-danger/90',
      warning: 'bg-warning text-primary shadow-sm hover:bg-warning/90',
      outline: 'border border-border bg-transparent text-text-secondary hover:bg-surface-2 hover:text-text-primary',
      ghost: 'bg-transparent text-text-secondary hover:bg-surface-2 hover:text-text-primary',
    };

    const sizes = {
      sm: 'h-9 px-3 text-sm sm:h-8',
      md: 'h-10 px-4 sm:h-9',
      lg: 'h-11 px-5 text-base sm:h-10',
      icon: 'h-10 w-10 p-0 sm:h-9 sm:w-9',
    };

    return (
      <Comp
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading}
        {...props}
      >
        {loading ? (
          <>
            <svg className="h-4 w-4 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
            <span>Salvando…</span>
          </>
        ) : (
          children
        )}
      </Comp>
    );
  }
);
Button.displayName = 'Button';

export { Button };
