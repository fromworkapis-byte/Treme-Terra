// ===== MODAL COMPONENT =====
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '../../utils/cn';

interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  showClose?: boolean;
}

const sizes = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  full: 'max-w-[90vw]',
};

function Modal({ open, onOpenChange, title, description, children, size = 'md', showClose = true }: ModalProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm animate-fade-in data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content className={cn(
          'fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-border bg-secondary shadow-2xl animate-fade-in-up data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 sm:w-full',
          sizes[size]
        )}>
          {(title || showClose) && (
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6 sm:py-4">
              <div className="min-w-0">
                {title && <h2 className="truncate text-lg font-semibold text-text-primary">{title}</h2>}
                {description && <p className="mt-1 text-sm text-text-secondary">{description}</p>}
              </div>
              {showClose && (
                <DialogPrimitive.Close className="shrink-0 rounded-lg p-1 text-text-secondary transition-colors hover:bg-tertiary hover:text-text-primary" aria-label="Fechar">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
                </DialogPrimitive.Close>
              )}
            </div>
          )}
          <div className="max-h-[calc(100dvh-6rem)] overflow-y-auto p-4 sm:max-h-[70vh] sm:p-6">
            {children}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export { Modal };