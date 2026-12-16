// ===== SIDEBAR COMPONENT =====
import * as React from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '../../utils/cn';
import {
  LayoutDashboard,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Wallet,
  Users,
  FileText,
  Shield,
  Settings,
  ChevronLeft,
  Menu,
  X,
} from 'lucide-react';
import { Button } from '../ui';
import { CURRENT_USER } from '../../lib/currentUser';
import { subscribeCloudSyncStatus, getCloudSyncStatus, type CloudSyncStatus } from '../../db/cloudSync';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section?: 'Caixa' | 'Pessoas' | 'Sistema';
}

const NAV_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Caixa',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'entries', label: 'Entradas', icon: ArrowDownLeft },
      { id: 'expenses', label: 'Despesas', icon: ArrowUpRight },
      { id: 'movements', label: 'Movimentações', icon: ArrowLeftRight },
      { id: 'accounts', label: 'Contas e Caixa', icon: Wallet },
    ],
  },
  {
    title: 'Pessoas',
    items: [{ id: 'members', label: 'Efetivo', icon: Users }],
  },
  {
    title: 'Sistema',
    items: [
      { id: 'reports', label: 'Relatórios', icon: FileText },
      { id: 'audit', label: 'Auditoria', icon: Shield },
      { id: 'settings', label: 'Configurações', icon: Settings },
    ],
  },
];

interface SidebarProps {
  mobileOpen: boolean;
  onClose: () => void;
}

/** Placa da unidade — brasão tipográfico em losango, sem gradiente. */
function UnitMark({ collapsed }: { collapsed: boolean }) {
  return (
    <div className={cn('flex items-center gap-3 overflow-hidden', collapsed && 'justify-center')}>
      <div className="flex h-10 w-10 shrink-0 rotate-45 items-center justify-center rounded-[9px] border border-brass/50 bg-surface-2">
        <span className="-rotate-45 text-[10px] font-bold tracking-tight text-brass" aria-hidden="true">
          1ª
        </span>
      </div>
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <span className="block truncate font-display text-[15px] font-bold tracking-tight text-text-primary">
            1ª CFz · Treme Terra
          </span>
          <span className="block truncate text-[11px] font-medium tracking-wide text-text-muted">
            Gestão financeira do grêmio
          </span>
        </div>
      )}
    </div>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  return (name.trim()[0] ?? 'A').toUpperCase();
}

export function Sidebar({ mobileOpen, onClose }: SidebarProps) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [syncStatus, setSyncStatus] = React.useState<CloudSyncStatus>(getCloudSyncStatus());
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
    return subscribeCloudSyncStatus(setSyncStatus);
  }, []);

  // Esc fecha o drawer mobile
  React.useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onClose]);

  const syncDot =
    syncStatus.state === 'error'
      ? 'bg-danger'
      : syncStatus.state === 'connected'
        ? 'bg-success'
        : 'bg-warning';
  const syncText =
    syncStatus.state === 'error'
      ? 'Sincronização com problema'
      : syncStatus.state === 'connected'
        ? 'Banco compartilhado conectado'
        : syncStatus.state === 'syncing'
          ? 'Salvando alterações…'
          : 'Conectando ao banco…';

  return (
    <>
      {mobileOpen && (
        <div
          className="animate-fade-in fixed inset-0 z-40 bg-black/65 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-surface-1 shadow-soft-lg transition-[width,transform] duration-300 ease-in-out lg:static lg:shadow-none',
          collapsed ? 'w-[76px]' : 'w-[268px]',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
        aria-label="Menu lateral"
      >
        {/* Identidade da unidade */}
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-border px-4',
            collapsed ? 'justify-center px-2' : 'justify-between gap-2'
          )}
        >
          <UnitMark collapsed={collapsed} />
          {!collapsed && (
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setCollapsed(true)}
                className="hidden h-8 w-8 lg:inline-flex"
                aria-label="Recolher menu"
                title="Recolher menu"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                className="h-8 w-8 lg:hidden"
                aria-label="Fechar menu"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>

        {/* Navegação agrupada */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Navegação principal">
          {NAV_SECTIONS.map(section => (
            <div key={section.title}>
              {!collapsed && (
                <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                  {section.title}
                </p>
              )}
              <div className="space-y-0.5">
                {section.items.map(item => (
                  <NavLink
                    key={item.id}
                    to={`/${item.id}`}
                    onClick={onClose}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                        'focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isActive
                          ? 'bg-surface-2 text-text-primary'
                          : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
                        collapsed && 'justify-center px-2'
                      )
                    }
                    title={collapsed ? item.label : undefined}
                    aria-current={undefined}
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={cn(
                            'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-success transition-opacity',
                            isActive ? 'opacity-100' : 'opacity-0'
                          )}
                          aria-hidden="true"
                        />
                        <item.icon
                          className={cn(
                            'h-5 w-5 shrink-0 transition-colors',
                            isActive ? 'text-success' : 'text-text-muted group-hover:text-text-secondary'
                          )}
                          aria-hidden="true"
                        />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Status de sincronização + usuário */}
        <div className="shrink-0 border-t border-border px-3 py-3">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <span
                className={cn('h-2 w-2 rounded-full', syncDot, syncStatus.state === 'syncing' && 'animate-pulse')}
                role="status"
                aria-label={syncText}
                aria-live="polite"
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setCollapsed(false)}
                className="h-8 w-8"
                aria-label="Expandir menu"
                title="Expandir menu"
              >
                <ChevronLeft className="h-4 w-4 rotate-180" />
              </Button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 rounded-lg bg-surface-2/60 px-3 py-2" role="status" aria-live="polite">
                <span className={cn('h-2 w-2 shrink-0 rounded-full', syncDot, syncStatus.state === 'syncing' && 'animate-pulse')} aria-hidden="true" />
                <span className="truncate text-xs text-text-secondary">{syncText}</span>
              </div>
              <div className="mt-3 flex items-center gap-3 px-1">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-info/15 text-xs font-bold text-info">
                  {initials(CURRENT_USER.name)}
                </div>
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-sm font-medium text-text-primary">{CURRENT_USER.name}</p>
                  <p className="truncate text-xs capitalize text-text-muted">{CURRENT_USER.role.toLowerCase()}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setCollapsed(true)}
                  className="hidden h-8 w-8 lg:inline-flex"
                  aria-label="Recolher menu"
                  title="Recolher menu"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
              </div>
            </>
          )}
          {!mounted && <span className="sr-only">Carregando status de sincronização…</span>}
        </div>
      </aside>
    </>
  );
}

export function MobileMenuButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onClick}
      className="h-10 w-10 lg:hidden"
      aria-label="Abrir menu lateral"
    >
      <Menu className="h-5 w-5" />
    </Button>
  );
}
