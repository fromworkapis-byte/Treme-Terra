// ===== HEADER COMPONENT — busca global funcional + alertas reais =====
import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Bell, AlertCircle, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Users, Loader2 } from 'lucide-react';
import { Button, Avatar, AvatarFallback } from '../ui';
import { CURRENT_USER } from '../../lib/currentUser';
import { MobileMenuButton } from './Sidebar';
import { db, formatBRL, getCurrentMonthYear } from '../../db';
import { militaryRankLabel } from '../../types';
import { cn } from '../../utils/cn';

interface SearchResult {
  kind: 'entry' | 'expense' | 'transfer' | 'member';
  id: string;
  title: string;
  subtitle: string;
  href: string;
  amountLabel?: string;
  tone?: 'success' | 'danger' | 'warning' | 'info';
}

interface AlertItem {
  id: string;
  title: string;
  description: string;
  href: string;
  tone: 'danger' | 'warning' | 'info';
}

function currentBase(): string {
  const match = window.location.pathname.match(/^\/g\/([^/]+)/);
  return match ? `/g/${match[1]}` : '/g/cabos_soldados';
}
function kindIcon(kind: SearchResult['kind']) {
  switch (kind) {
    case 'entry': return ArrowDownLeft;
    case 'expense': return ArrowUpRight;
    case 'transfer': return ArrowLeftRight;
    default: return Users;
  }
}

function toneText(tone?: SearchResult['tone' | 'tone']): string {
  switch (tone) {
    case 'success': return 'text-success';
    case 'danger': return 'text-danger';
    case 'warning': return 'text-warning';
    case 'info': return 'text-info';
    default: return 'text-text-secondary';
  }
}

async function runSearch(term: string): Promise<SearchResult[]> {
  const q = term.trim().toLowerCase();
  if (q.length < 2) return [];

  const [entries, expenses, transfers, members] = await Promise.all([
    db.entries.toArray(),
    db.expenses.toArray(),
    db.transfers.toArray(),
    db.members.toArray(),
  ]);
  const accounts = await db.accounts.toArray();
  const categories = await db.categories.toArray();
  const accountName = (id: string) => accounts.find(a => a.id === id)?.name || '';
  const categoryName = (id: string) => categories.find(c => c.id === id)?.name || '';

  const results: SearchResult[] = [];

  for (const e of entries) {
    if ([e.description, categoryName(e.categoryId)].join(' ').toLowerCase().includes(q)) {
      results.push({
        kind: 'entry', id: e.id, title: e.description,
        subtitle: `${categoryName(e.categoryId)} · ${accountName(e.accountId)}`,
        href: `${currentBase()}/entries`, amountLabel: `+${formatBRL(e.amount)}`, tone: 'success',
      });
    }
  }
  for (const e of expenses) {
    if ([e.description, e.beneficiary || '', categoryName(e.categoryId)].join(' ').toLowerCase().includes(q)) {
      results.push({
        kind: 'expense', id: e.id, title: e.description,
        subtitle: `${categoryName(e.categoryId)} · ${accountName(e.accountId)}${e.beneficiary ? ` · ${e.beneficiary}` : ''}`,
        href: `${currentBase()}/expenses`, amountLabel: `-${formatBRL(e.amount)}`, tone: 'danger',
      });
    }
  }
  for (const t of transfers) {
    const label = `${accountName(t.fromAccountId)} → ${accountName(t.toAccountId)}`;
    if (label.toLowerCase().includes(q)) {
      results.push({
        kind: 'transfer', id: t.id, title: `Transferência ${label}`,
        subtitle: t.notes || 'Entre contas',
        href: `${currentBase()}/movements`, amountLabel: formatBRL(t.amount), tone: 'warning',
      });
    }
  }
  for (const m of members) {
    const label = `${militaryRankLabel(m.rank)} ${m.name}`;
    if (label.toLowerCase().includes(q)) {
      results.push({
        kind: 'member', id: m.id, title: label,
        subtitle: m.phone || (m.status === 'ACTIVE' ? 'Ativo' : 'Inativo'),
        href: `${currentBase()}/members`, tone: 'info',
      });
    }
  }

  return results.slice(0, 10);
}

async function buildAlerts(): Promise<AlertItem[]> {
  const alerts: AlertItem[] = [];
  const monthYear = getCurrentMonthYear();

  const [members, payments, accountsRaw, entries, expenses, transfers] = await Promise.all([
    db.members.where('status').equals('ACTIVE').toArray(),
    db.memberPayments.where('referenceMonth').equals(monthYear).toArray(),
    db.accounts.toArray(),
    db.entries.toArray(),
    db.expenses.toArray(),
    db.transfers.toArray(),
  ]);

  const paidIds = new Set(payments.map(p => p.memberId));
  const pending = members.filter(m => !paidIds.has(m.id));
  if (pending.length > 0) {
    alerts.push({
      id: 'pending-members',
      title: `${pending.length} integrante(s) sem pagar`,
      description: `Mensalidade de ${monthYear.split('-').reverse().join('/')} ainda não registrada.`,
      href: `${currentBase()}/members`,
      tone: 'warning',
    });
  }

  // Contas ativas com saldo negativo (inicial + movimentos até hoje)
  const today = new Date().toISOString().slice(0, 10);
  for (const account of accountsRaw.filter(a => a.isActive)) {
    let balance = account.initialBalance ?? 0;
    for (const e of entries) if (e.accountId === account.id && e.date <= today) balance += e.amount;
    for (const e of expenses) if (e.accountId === account.id && e.date <= today) balance -= e.amount;
    for (const t of transfers) {
      if (t.date > today) continue;
      if (t.toAccountId === account.id) balance += t.amount;
      if (t.fromAccountId === account.id) balance -= t.amount;
    }
    if (balance < 0) {
      alerts.push({
        id: `neg-${account.id}`,
        title: `Saldo negativo: ${account.name}`,
        description: `${formatBRL(balance)} em ${monthYear.split('-').reverse().join('/')}.`,
        href: `${currentBase()}/accounts`,
        tone: 'danger',
      });
    }
  }

  return alerts;
}

export function Header({ onMenuClick }: { onMenuClick: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = React.useState('');
  const [results, setResults] = React.useState<SearchResult[]>([]);
  const [open, setOpen] = React.useState(false);
  const [searching, setSearching] = React.useState(false);
  const [alerts, setAlerts] = React.useState<AlertItem[]>([]);
  const [alertsOpen, setAlertsOpen] = React.useState(false);
  const [highlight, setHighlight] = React.useState(0);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const bellRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    let cancelled = false;
    buildAlerts().then(list => {
      if (!cancelled) setAlerts(list);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Busca com debounce curto
  React.useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(() => {
      runSearch(query).then(list => {
        setResults(list);
        setHighlight(0);
        setSearching(false);
      }).catch(() => setSearching(false));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Fecha popovers ao clicar fora / Esc
  React.useEffect(() => {
    const onPointer = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setAlertsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); setAlertsOpen(false); }
    };
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const go = (href: string) => {
    setOpen(false);
    setAlertsOpen(false);
    setQuery('');
    navigate(href);
  };

  const onSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight(h => Math.min(h + 1, Math.max(results.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight(h => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[highlight];
      if (target) go(target.href);
    }
  };

  const showDropdown = open && query.trim().length >= 2;

  return (
    <header data-no-print className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-primary/85 px-3 backdrop-blur-md sm:px-4 lg:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <MobileMenuButton onClick={onMenuClick} />

        {/* Busca global */}
        <div ref={boxRef} className="relative hidden w-full max-w-md md:block">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          {searching ? (
            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-text-muted" aria-hidden="true" />
          ) : null}
          <input
            type="search"
            value={query}
            onChange={e => { setQuery(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onKeyDown={onSearchKeyDown}
            placeholder="Buscar entradas, despesas, integrantes…"
            aria-label="Busca global"
            aria-expanded={showDropdown}
            role="combobox"
            aria-controls="busca-global-lista"
            className="h-10 w-full rounded-lg border border-border bg-surface-1 pl-10 pr-9 text-sm text-text-primary shadow-sm transition-all placeholder:text-text-muted focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring"
          />
          {showDropdown && (
            <div
              id="busca-global-lista"
              role="listbox"
              className="animate-scale-in absolute left-0 right-0 top-full z-50 mt-2 max-h-[380px] overflow-y-auto rounded-xl border border-border bg-surface-1 p-1.5 shadow-pop"
            >
              {results.length === 0 && !searching ? (
                <p className="px-3 py-4 text-center text-sm text-text-muted">
                  Nada encontrado para “{query.trim()}”.
                </p>
              ) : (
                results.map((result, index) => {
                  const Icon = kindIcon(result.kind);
                  return (
                    <button
                      key={`${result.kind}-${result.id}`}
                      type="button"
                      role="option"
                      aria-selected={index === highlight}
                      onMouseEnter={() => setHighlight(index)}
                      onClick={() => go(result.href)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors',
                        index === highlight ? 'bg-surface-2' : 'hover:bg-surface-hover'
                      )}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-text-secondary">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-text-primary">{result.title}</span>
                        <span className="block truncate text-xs text-text-muted">{result.subtitle}</span>
                      </span>
                      {result.amountLabel && (
                        <span className={cn('shrink-0 font-mono text-xs font-semibold', toneText(result.tone))}>
                          {result.amountLabel}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Alertas + usuário */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <div ref={bellRef} className="relative">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setAlertsOpen(v => !v)}
            className="relative h-10 w-10"
            aria-label={alerts.length ? `Alertas: ${alerts.length} pendência(s)` : 'Alertas'}
            aria-expanded={alertsOpen}
          >
            <Bell className="h-5 w-5" />
            {alerts.length > 0 && (
              <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white" aria-hidden="true">
                {alerts.length}
              </span>
            )}
          </Button>

          {alertsOpen && (
            <div className="animate-scale-in absolute right-0 top-full z-50 mt-2 w-[min(340px,calc(100vw-2rem))] rounded-xl border border-border bg-surface-1 p-2 shadow-pop" role="dialog" aria-label="Alertas do caixa">
              <p className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-[0.14em] text-text-muted">
                Alertas do caixa
              </p>
              {alerts.length === 0 ? (
                <p className="px-3 py-5 text-center text-sm text-text-muted">
                  Nenhuma pendência. Caixa em dia.
                </p>
              ) : (
                alerts.map(alert => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => go(alert.href)}
                    className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-surface-hover"
                  >
                    <AlertCircle
                      className={cn(
                        'mt-0.5 h-4 w-4 shrink-0',
                        alert.tone === 'danger' && 'text-danger',
                        alert.tone === 'warning' && 'text-warning',
                        alert.tone === 'info' && 'text-info'
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-text-primary">{alert.title}</span>
                      <span className="block text-xs text-text-secondary">{alert.description}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <Avatar className="h-9 w-9">
            <AvatarFallback className="text-sm font-semibold">
              {CURRENT_USER.name.split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="hidden leading-tight sm:block">
            <p className="max-w-[170px] truncate text-sm font-medium text-text-primary">{CURRENT_USER.name}</p>
            <p className="text-xs capitalize text-text-muted">{CURRENT_USER.role.toLowerCase()}</p>
          </div>
        </div>
      </div>
    </header>
  );
}





