// ===== SIDEBAR COMPONENT =====
import * as React from 'react';
import { NavLink, Link, useParams } from 'react-router-dom';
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
  ArrowLeftRight as SwitchIcon,
} from 'lucide-react';
import { Button } from '../ui';
import { CURRENT_USER } from '../../lib/currentUser';
import { subscribeCloudSyncStatus, getCloudSyncStatus, type CloudSyncStatus } from '../../db/cloudSync';
import { getGroup, isGroupId, type GroupId } from '../../lib/groups';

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
  mobileOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ mobileOpen, onClose }: SidebarProps) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [cloud, setCloud] = React.useState<CloudSyncStatus>(getCloudSyncStatus());
  const params = useParams();
  const groupId: GroupId = isGroupId(params.groupId) ? params.groupId : 'cabos_soldados';
  const group = getGroup(groupId);
  const base = `/g/${groupId}`;

  React.useEffect(() => subscribeCloudSyncStatus(setCloud), []);

  const initials = CURRENT_USER.name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const cloudDot = cloud.state === 'connected' ? 'bg-success' : cloud.state === 'error' ? 'bg-danger' : 'bg-warning';
  const cloudLabel = cloud.state === 'connected' ? 'Sincronizado' : cloud.state === 'error' ? 'Erro de sincronização' : cloud.state === 'syncing' ? 'Sincronizando' : 'Conectando';

  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[1px] md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        data-no-print
        aria-label="Menu principal"
        className={cn(
          'fixed md:sticky top-0 left-0 z-50 h-screen flex flex-col border-r border-border bg-surface-0 transition-[width,transform] duration-200',
          collapsed ? 'md:w-16' : 'md:w-64',
          'w-72',
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        )}
      >
        {/* Logo */}
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-4">
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-medium uppercase tracking-[0.14em] text-text-muted">Grêmio</p>
              <h1 className="truncate font-heading text-base font-bold leading-tight text-text">{group.shortName}</h1>
              <p className="truncate text-xs text-text-muted">{group.unitShortName}</p>
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => { if (window.innerWidth < 768) onClose?.(); else setCollapsed(!collapsed); }}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
            className="shrink-0 text-text-muted hover:text-text"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <ChevronLeft className={cn('h-4 w-4 transition-transform', collapsed && 'rotate-180')} />}
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Seções">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title} className="mb-4">
              {!collapsed && (
                <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted/80">
                  {section.title}
                </p>
              )}
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.id}
                      to={`${base}/${item.id}`}
                      onClick={onClose}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
                          isActive
                            ? 'bg-accent/10 text-accent'
                            : 'text-text-muted hover:bg-surface-2 hover:text-text',
                          collapsed && 'justify-center px-2'
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-accent' : 'text-text-muted group-hover:text-text')}
                            aria-hidden="true"
                          />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom: cloud status + user */}
        <div className="border-t border-border px-3 py-3 space-y-3">
          <div className={cn('flex items-center gap-2 px-2', collapsed && 'justify-center px-0')} title={cloud.message}>
            <span className={cn('h-2 w-2 shrink-0 rounded-full', cloudDot)} aria-hidden="true" />
            {!collapsed && <span className="truncate text-xs text-text-muted">{cloudLabel}</span>}
          </div>

          {!collapsed && (
            <Link to="/selecionar" className="flex items-center gap-2 rounded-lg px-2 py-2 text-xs text-text-muted hover:bg-surface-2 hover:text-text">
              <SwitchIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Trocar grêmio
            </Link>
          )}

          <div className={cn('flex items-center gap-3', collapsed && 'justify-center')}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent" aria-hidden="true">
              {initials}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text">{CURRENT_USER.name}</p>
                <p className="truncate text-xs text-text-muted">{group.name}</p>
              </div>
            )}
          </div>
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
      aria-label="Abrir menu"
      className="md:hidden text-text-muted hover:text-text"
    >
      <Menu className="h-5 w-5" />
    </Button>
  );
}
