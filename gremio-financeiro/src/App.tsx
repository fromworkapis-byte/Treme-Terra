// ===== MAIN APP =====
import * as React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AlertCircle, Database, RefreshCw } from 'lucide-react';
import { Button, TooltipProvider } from './components/ui';
import { MainLayout } from './components/layout/MainLayout';
import { initializeLocalDatabase, startSharedSync } from './db';
import {
  getCloudSyncStatus,
  subscribeCloudDataChanges,
  subscribeCloudSyncStatus,
} from './db/cloudSync';
import { runMonthlyBilling } from './lib/billing';
import { runFixedExpenses } from './lib/fixedExpenses';

const Dashboard = React.lazy(() => import('./pages/Dashboard').then(module => ({ default: module.Dashboard })));
const Entries = React.lazy(() => import('./pages/Entries').then(module => ({ default: module.Entries })));
const Expenses = React.lazy(() => import('./pages/Expenses').then(module => ({ default: module.Expenses })));
const Movements = React.lazy(() => import('./pages/Movements').then(module => ({ default: module.Movements })));
const Accounts = React.lazy(() => import('./pages/Accounts').then(module => ({ default: module.Accounts })));
const Members = React.lazy(() => import('./pages/Members').then(module => ({ default: module.Members })));
const Reports = React.lazy(() => import('./pages/Reports').then(module => ({ default: module.Reports })));
const Audit = React.lazy(() => import('./pages/Audit').then(module => ({ default: module.Audit })));
const Settings = React.lazy(() => import('./pages/Settings').then(module => ({ default: module.Settings })));
const PublicPanel = React.lazy(() => import('./pages/PublicPanel').then(module => ({ default: module.PublicPanel })));

// Create QueryClient
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000, // 30 seconds
      gcTime: 5 * 60 * 1000, // 5 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

let databaseInitialization: Promise<void> | undefined;
let cloudSyncStarted = false;

function AppRoutes() {
  const location = useLocation();
  const isPublicPanel = location.pathname.startsWith('/painel');
  const [isReady, setIsReady] = React.useState(false);
  const [initializationError, setInitializationError] = React.useState('');
  const [retryCount, setRetryCount] = React.useState(0);
  const [cloudStatus, setCloudStatus] = React.useState(getCloudSyncStatus());

  React.useEffect(() => subscribeCloudSyncStatus(setCloudStatus), []);

  React.useEffect(() => {
    let active = true;
    const unsubscribe = subscribeCloudDataChanges(() => {
      void queryClient.invalidateQueries();
    });

    const initialize = async () => {
      setInitializationError('');
      try {
        if (!databaseInitialization) {
          databaseInitialization = initializeLocalDatabase();
        }
        await databaseInitialization;
        if (active) setIsReady(true);

        if (!cloudSyncStarted) {
          cloudSyncStarted = true;
          void startSharedSync()
            .then(() => {
              void queryClient.invalidateQueries();
            })
            .catch((error) => {
              cloudSyncStarted = false;
              console.error('Erro ao sincronizar com Firebase:', error);
            });
        }
      } catch (error) {
        databaseInitialization = undefined;
        if (active) {
          console.error('Erro ao inicializar banco:', error);
          const message =
            error instanceof Error
              ? error.message
              : error && typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string'
                ? (error as { message: string }).message
                : 'Erro inesperado ao conectar ao banco.';
          setInitializationError(message);
        }
      }
    };

    void initialize();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [retryCount]);

  React.useEffect(() => {
    if (!isReady) return;
    const runRoutines = () => {
      runMonthlyBilling().catch(error => console.error('Erro no envio mensal automático:', error));
      runFixedExpenses().catch(error => console.error('Erro nas despesas fixas:', error));
    };
    runRoutines();
    const timer = window.setInterval(runRoutines, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [isReady]);

  if (!isReady) {
    return (
      <main className="min-h-screen bg-primary px-5 py-12 text-text-primary">
        <section className="mx-auto mt-12 max-w-xl rounded-xl border border-border bg-secondary p-6 shadow-soft sm:mt-24 sm:p-8">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-lg border border-info/30 bg-info/10 text-info">
            {initializationError ? <AlertCircle className="h-6 w-6" /> : <Database className="h-6 w-6" />}
          </div>
          <h1 className="text-xl font-semibold">
            {initializationError ? 'Não foi possível conectar o banco' : 'Conectando ao banco compartilhado'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            {initializationError
              ? 'O sistema não abriu para evitar que novos dados fiquem salvos apenas neste dispositivo.'
              : 'Aguarde enquanto os dados do Firebase são carregados.'}
          </p>
          {initializationError && (
            <>
              <p className="mt-4 break-words rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger-light" role="alert">
                {initializationError}
              </p>
              <div className="mt-5 space-y-2 text-sm text-text-secondary">
                <p>No Firebase Console, crie o <strong>Firestore Database</strong> e libere as regras para o app.</p>
                <p>Na Vercel, confira as variáveis <code>VITE_FIREBASE_*</code> (ou use a configuração padrão do projeto) e faça um novo deploy.</p>
              </div>
              <Button className="mt-6" variant="primary" onClick={() => setRetryCount(value => value + 1)}>
                <RefreshCw className="h-4 w-4" />
                Tentar novamente
              </Button>
            </>
          )}
        </section>
      </main>
    );
  }

  return (
    <>
      {!isPublicPanel && (
        <div
          className={`fixed bottom-4 right-4 z-50 max-w-[calc(100vw-2rem)] rounded-lg border bg-secondary p-3 text-sm shadow-soft-lg sm:max-w-md ${
            cloudStatus.state === 'error' ? 'border-danger/40 text-danger-light' : 'border-border text-text-secondary'
          }`}
          role={cloudStatus.state === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {cloudStatus.state === 'error' ? 'Sincronização com problema: ' : ''}
          {cloudStatus.message}
        </div>
      )}
      <Routes>
        <Route element={<MainLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/entries" element={<Entries />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/movements" element={<Movements />} />
          <Route path="/accounts" element={<Accounts />} />
          <Route path="/members" element={<Members />} />
          <Route path="/audit" element={<Audit />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
        <Route
          path="/painel"
          element={
            <React.Suspense fallback={<div className="min-h-screen bg-primary px-4 py-12 text-center text-sm text-text-muted">Carregando painel...</div>}>
              <PublicPanel />
            </React.Suspense>
          }
        />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
