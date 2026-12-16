// ===== PAINEL PÚBLICO (SOMENTE LEITURA) =====
import * as React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Lock, RefreshCw, Users, Wallet, ArrowRight } from 'lucide-react';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui';
import { PaymentHistoryPanel } from '../components/PaymentHistoryPanel';
import { useAccounts, useMemberPaymentStatus, useMemberPayments, useMembers } from '../hooks/useFinancialData';
import { formatBRL, getCurrentMonthYear } from '../db';
import { getCloudSyncStatus, subscribeCloudSyncStatus } from '../db/cloudSync';
import { militaryRankLabel } from '../types';
import { cn } from '../utils/cn';

const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

function monthTitle(monthYear: string): string {
  const [year, month] = monthYear.split('-');
  return `${MONTH_NAMES[Number(month) - 1] || month} de ${year}`;
}

export function PublicPanel() {
  const monthYear = React.useMemo(() => getCurrentMonthYear(), []);
  const [syncStatus, setSyncStatus] = React.useState(getCloudSyncStatus());

  const { data: accounts, isLoading: accountsLoading } = useAccounts();
  const { data: paymentStatus, isLoading: paymentsLoading } = useMemberPaymentStatus(monthYear);
  const { data: payments } = useMemberPayments();
  const { data: members } = useMembers();

  React.useEffect(() => subscribeCloudSyncStatus(setSyncStatus), []);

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
              <span className="-rotate-45 text-[10px] font-bold text-brass">1ª</span>
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-sm font-bold text-text-primary">1ª CFz · Treme Terra</p>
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
              Valor pago por integrante em cada mês. No computador, role a tabela para o lado para ver todos os meses.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PaymentHistoryPanel payments={payments || []} members={members || []} />
          </CardContent>
        </Card>

        <div className="flex flex-col items-center gap-3 pb-4 pt-1 text-center">
          <p className="text-xs text-text-muted">
            Dados oficiais do grêmio. Este painel é somente para consulta e não permite alterações.
          </p>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:rounded"
          >
            Área restrita do tesoureiro <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </main>
    </div>
  );
}
