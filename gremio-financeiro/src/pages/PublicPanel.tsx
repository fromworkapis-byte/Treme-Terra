// ===== PAINEL PÚBLICO (SOMENTE LEITURA) =====
import * as React from 'react';
import { AlertCircle, CheckCircle2, Lock, RefreshCw, Users, Wallet } from 'lucide-react';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui';
import { PaymentHistoryPanel } from '../components/PaymentHistoryPanel';
import { useAccounts, useMemberPaymentStatus, useMemberPayments, useMembers } from '../hooks/useFinancialData';
import { formatBRL, getCurrentMonthYear } from '../db';
import { getCloudSyncStatus, subscribeCloudSyncStatus } from '../db/cloudSync';
import { militaryRankLabel } from '../types';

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

  const syncLabel = syncStatus.state === 'error'
    ? 'Conexão instável. Os dados podem levar alguns instantes para atualizar.'
    : 'Atualiza automaticamente em tempo real.';

  return (
    <div className="min-h-screen bg-primary">
      <header className="border-b border-border bg-secondary/70 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success/10 text-success">
              <Wallet className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-text-primary">1ª CFz - Treme Terra</p>
              <p className="text-xs text-text-muted">Painel público do grêmio</p>
            </div>
          </div>
          <Badge variant="gray" className="gap-1.5">
            <Lock className="h-3 w-3" /> Somente leitura
          </Badge>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-text-primary sm:text-3xl">Caixa e mensalidades</h1>
            <p className="mt-1 text-sm text-text-secondary">Resumo de {monthTitle(monthYear)}</p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
              syncStatus.state === 'error'
                ? 'border-danger/30 bg-danger/10 text-danger-light'
                : 'border-success/30 bg-success/10 text-success'
            }`}
            role="status"
            aria-live="polite"
          >
            <RefreshCw className={`h-3 w-3 ${syncStatus.state === 'syncing' || syncStatus.state === 'connecting' ? 'animate-spin' : ''}`} />
            {syncLabel}
          </span>
        </div>

        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-secondary">Valor em caixa do grêmio</p>
                <p className="mt-1 break-words text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
                  {accountsLoading ? 'Carregando...' : formatBRL(totalBalance)}
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  Saldo consolidado de {(accounts || []).length} conta(s) ativa(s).
                </p>
              </div>
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-success/10 text-success">
                <Wallet className="h-7 w-7" />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <Card>
            <CardHeader className="gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertCircle className="h-5 w-5 text-danger" />
                Faltam pagar ({pending.length})
              </CardTitle>
              <CardDescription>
                Integrantes ativos sem pagamento registrado em {monthTitle(monthYear)}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {paymentsLoading ? (
                <p className="py-6 text-center text-sm text-text-muted">Carregando...</p>
              ) : pending.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Todos os integrantes estão em dia neste mês.
                </div>
              ) : (
                <ul className="max-h-[420px] divide-y divide-border/60 overflow-y-auto">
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

          <Card>
            <CardHeader className="gap-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-5 w-5 text-info" />
                Histórico mensal
              </CardTitle>
              <CardDescription>Valor pago por integrante em cada mês.</CardDescription>
            </CardHeader>
            <CardContent>
              <PaymentHistoryPanel payments={payments || []} members={members || []} />
            </CardContent>
          </Card>
        </div>

        <p className="pb-4 text-center text-xs text-text-muted">
          Dados oficiais do grêmio. Este painel é somente para consulta e não permite alterações.
        </p>
      </main>
    </div>
  );
}
