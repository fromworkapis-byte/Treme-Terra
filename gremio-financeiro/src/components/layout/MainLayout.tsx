// ===== MAIN LAYOUT COMPONENT =====
import * as React from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar, Header } from './index';

export function MainLayout() {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <div className="min-h-screen bg-primary flex">
      <Sidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0 lg:ml-0">
        <Header onMenuClick={() => setMobileOpen(true)} />
        <main className="flex-1 overflow-y-auto bg-primary">
          <div className="mx-auto w-full max-w-[1600px] px-3 py-5 sm:px-6 sm:py-6 lg:px-8">
            <React.Suspense fallback={<p className="py-10 text-center text-sm text-text-muted">Carregando...</p>}>
              <Outlet />
            </React.Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}