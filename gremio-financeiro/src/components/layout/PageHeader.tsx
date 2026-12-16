// ===== CABEÇALHO PADRONIZADO DAS PÁGINAS =====
import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, description, eyebrow, actions }: PageHeaderProps) {
  return (
    <header className="animate-fade-in-up">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-brass">
              {eyebrow}
            </p>
          )}
          <h1 className="font-display text-[26px] font-bold leading-tight tracking-tight text-text-primary sm:text-[30px]">
            {title}
          </h1>
          {description && (
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-text-secondary">
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-0 sm:shrink-0">
            {actions}
          </div>
        )}
      </div>
      <div className="mt-5 h-px bg-border/70" aria-hidden="true" />
    </header>
  );
}
