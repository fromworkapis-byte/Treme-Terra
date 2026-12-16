// ===== MAIN LAYOUT COMPONENT =====
import * as React from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar, Header } from './index';

export function MainLayout() {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen bg-primary">
      <Sidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onMenuClick={() => setMobileOpen(true)} />
        <main className="flex-1">
          <div className="mx-auto w-full max-w-[1360px] px-3 py-5 sm:px-6 sm:py-6 lg:px-8">
            <React.Suspense
              fallback={
                <div data-no-print className="space-y-4" aria-busy="true" aria-label="Carregando página">
                  <div className="h-9 w-64 animate-pulse rounded-lg bg-surface-2" />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="h-28 animate-pulse rounded-xl border border-border bg-surface-1" />
                    ))}
                  </div>
                  <div className="h-72 animate-pulse rounded-xl border border-border bg-surface-1" />
                </div>
              }
            >
              <Outlet />
            </React.Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
