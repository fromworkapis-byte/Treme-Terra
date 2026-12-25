// ===== PAINEL PÚBLICO (SOMENTE LEITURA) =====
import * as React from 'react';
import { AlertCircle, CheckCircle2, Lock, RefreshCw, Users, Wallet } from 'lucide-react';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui';
import { PaymentHistoryPanel } from '../components/PaymentHistoryPanel';
import { useAccounts, useMemberPaymentStatus, useMemberPayments, useMembers, useExpenses } from '../hooks/useFinancialData';
import { formatBRL, formatDateBR, getCurrentMonthYear } from '../db';
import { getCloudSyncStatus, subscribeCloudSyncStatus } from '../db/cloudSync';
import { getBillingSettings } from '../lib/billing';
import { militaryRankLabel } from '../types';
import { useParams } from 'react-router-dom';
import { getGroup, isGroupId } from '../lib/groups';
import { cn } from '../utils/cn';
import { Receipt, ArrowUpRight, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '../components/ui';

const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function monthTitle(monthYear: string): string {
  const [year, month] = monthYear.split('-');
  return `${MONTH_NAMES[Number(month) - 1] || month} de ${year}`;
}

export function PublicPanel() {
  const params = useParams();
  const group = getGroup(isGroupId(params.groupId) ? params.groupId : 'cabos_soldados');
  const monthYear = React.useMemo(() => getCurrentMonthYear(), []);
  const [syncStatus, setSyncStatus] = React.useState(getCloudSyncStatus());
  const [monthlyAmount, setMonthlyAmount] = React.useState(2000);
  const [showExpenses, setShowExpenses] = React.useState(false);

  const { data: accounts, isLoading: accountsLoading } = useAccounts();
  const { data: paymentStatus, isLoading: paymentsLoading } = useMemberPaymentStatus(monthYear);
  const { data: payments } = useMemberPayments();
  const { data: members } = useMembers();

  // Despesas do mês atual
  const [year, month] = monthYear.split('-').map(Number);
  const startDate = `${monthYear}-01`;
  const endDate = `${monthYear}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;
  const { data: expenses, isLoading: expensesLoading } = useExpenses({
    dateRange: { start: startDate, end: endDate },
  });

  React.useEffect(() => subscribeCloudSyncStatus(setSyncStatus), []);
  React.useEffect(() => {
    getBillingSettings().then(settings => {
      setMonthlyAmount(settings.monthlyAmount);
    }).catch(() => {});
  }, []);

  const totalBalance = (accounts || []).reduce((total, account) => total + account.balance, 0);
  const pending = (paymentStatus || [])
    .filter(status => !status.paid)
    .sort((a, b) => (a.member.ordem || 0) - (b.member.ordem || 0) || a.member.name.localeCompare(b.member.name));
  const paidCount = (paymentStatus || []).filter(status => status.paid).length;
  const totalActive = (paymentStatus || []).length;
  const adherence = totalActive > 0 ? Math.round((paidCount / totalActive) * 100) : 0;
  const isLoading = paymentsLoading || accountsLoading;

  const syncLabel = syncStatus.state === 'error'
    ? 'Conexão instável. Os dados podem levar alguns instantes para atualizar.'
    : 'Atualiza automaticamente em tempo real.';

  return (
    <div className="min-h-screen bg-primary">
      <header className="border-b border-border bg-surface-1/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 rotate-45 items-center justify-center rounded-[9px] border border-brass/50 bg-surface-2" aria-hidden="true">
              <span className="-rotate-45 text-[10px] font-bold text-brass">{group.shortName.slice(0,2)}</span>
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-sm font-bold text-text-primary">{group.unitShortName}</p>
              <p className="text-xs text-text-muted">Painel público do grêmio</p>
            </div>
          </div>
          <Badge variant="gray" className="gap-1.5">
            <Lock className="h-3 w-3" aria-hidden="true" /> Somente leitura
          </Badge>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">Caixa e mensalidades</h1>
            <p className="mt-1 text-sm text-text-secondary">Resumo de {monthTitle(monthYear)}</p>
          </div>
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs',
              syncStatus.state === 'error'
                ? 'border-danger/30 bg-danger/10 text-danger-light'
                : 'border-success/30 bg-success/10 text-success'
            )}
            role="status"
            aria-live="polite"
          >
            <RefreshCw className={cn('h-3 w-3', (syncStatus.state === 'syncing' || syncStatus.state === 'connecting') && 'animate-spin')} aria-hidden="true" />
            {syncLabel}
          </span>
        </div>

        {/* Saldo em caixa — o número principal do painel */}
        <Card className="animate-fade-in-up">
          <CardContent className="pt-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-secondary">Valor em caixa do grêmio</p>
                {accountsLoading ? (
                  <div className="mt-2 h-11 w-56 animate-pulse rounded-lg bg-surface-2" aria-label="Carregando saldo" />
                ) : (
                  <p className={cn('mt-1 break-words font-display text-4xl font-bold tracking-tight sm:text-5xl', totalBalance < 0 ? 'text-danger' : 'text-text-primary')}>
                    {formatBRL(totalBalance)}
                  </p>
                )}
                <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted">
                  <span>Saldo consolidado de {(accounts || []).length} conta(s) ativa(s).</span>
                  <span aria-hidden="true">·</span>
                  <span>{paidCount} de {totalActive} em dia ({adherence}%)</span>
                </p>
              </div>
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brass/15 text-brass" aria-hidden="true">
                <Wallet className="h-7 w-7" />
              </div>
            </div>

            <div className="mt-5" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={adherence} aria-label={`Adesão de ${adherence}% em ${monthTitle(monthYear)}`}>
              <div className="mb-1.5 flex items-center justify-between text-xs text-text-muted">
                <span>Mensalidades pagas em {monthTitle(monthYear)}</span>
                <span className="font-semibold text-text-secondary">{adherence}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                <div className="h-full rounded-full bg-success transition-all duration-500" style={{ width: `${adherence}%` }} />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="animate-fade-in-up" style={{ animationDelay: '60ms' }}>
          <CardHeader className="gap-2 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertCircle className="h-5 w-5 text-danger" aria-hidden="true" />
              Faltam pagar ({pending.length})
            </CardTitle>
            <CardDescription>
              Integrantes ativos sem pagamento registrado em {monthTitle(monthYear)}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2 py-2" aria-busy="true" aria-label="Carregando pendências">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-11 animate-pulse rounded-lg bg-surface-2" />
                ))}
              </div>
            ) : pending.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-3.5 text-sm text-success" role="status">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Todos os integrantes estão em dia neste mês.
              </div>
            ) : (
              <ul className="grid max-h-[340px] grid-cols-1 gap-x-6 divide-y divide-border/60 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
                {pending.map(status => (
                  <li key={status.member.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-text-primary" title={status.member.name}>
                        {status.member.name}
                      </p>
                      <p className="text-xs text-text-muted">{militaryRankLabel(status.member.rank)}</p>
                    </div>
                    <Badge variant="danger" className="shrink-0">Pendente</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="animate-fade-in-up" style={{ animationDelay: '120ms' }}>
          <CardHeader className="gap-1 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-5 w-5 text-info" aria-hidden="true" />
              Histórico mensal
            </CardTitle>
            <CardDescription>
              Valor pago por integrante em cada mês. Meses em <span className="text-warning font-medium">amarelo</span> foram cobertos por pagamento posterior.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PaymentHistoryPanel payments={payments || []} members={members || []} monthlyAmount={monthlyAmount} />
          </CardContent>
        </Card>

        {/* Despesas do mês */}
        <Card className="animate-fade-in-up" style={{ animationDelay: '180ms' }}>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <Receipt className="h-5 w-5 text-danger" aria-hidden="true" />
                Despesas de {monthTitle(monthYear).split(' de ')[0]}
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowExpenses(v => !v)}
                aria-expanded={showExpenses}
                className="gap-1"
              >
                {showExpenses ? 'Ocultar' : 'Ver detalhes'}
                {showExpenses ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {expensesLoading ? (
              <div className="space-y-2" aria-busy="true" aria-label="Carregando despesas">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-12 animate-pulse rounded-lg bg-surface-2" />
                ))}
              </div>
            ) : (expenses?.length || 0) === 0 ? (
              <p className="py-8 text-center text-sm text-text-muted">
                Nenhuma despesa registrada neste mês.
              </p>
            ) : (
              <div className="space-y-2">
                {expenses!.map(expense => (
                  <div
                    key={expense.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-border/60 bg-surface-2/40 transition-colors hover:border-border-hover"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-danger/10 text-danger">
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-text-primary" title={expense.description}>
                          {expense.description}
                        </p>
                        <p className="truncate text-xs text-text-muted flex items-center gap-1.5">
                          {expense.category?.name || '—'}
                          {expense.beneficiary && <span>· {expense.beneficiary}</span>}
                          <span>· {expense.account?.name || '—'}</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-sm font-semibold text-danger">
                        -{formatBRL(expense.amount)}
                      </span>
                      <span className="text-[11px] text-text-muted whitespace-nowrap">
                        {formatDateBR(expense.date)}
                      </span>
                    </div>
                  </div>
                ))}
                <div className="pt-2 border-t border-border/50 flex items-center justify-between">
                  <span className="text-sm font-medium text-text-secondary">Total do mês</span>
                  <span className="font-mono font-bold text-danger">-{formatBRL(expenses!.reduce((s, e) => s + e.amount, 0))}</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <p className="text-center text-xs text-text-muted pt-4">
          Dados oficiais do grêmio. Este painel é somente para consulta e não permite alterações.
        </p>
      </main>
    </div>
  );
}

