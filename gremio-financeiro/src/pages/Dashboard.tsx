// ===== DASHBOARD PAGE =====
import * as React from 'react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Wallet, ArrowDownLeft, ArrowUpRight, CheckCircle2,
  AlertCircle, QrCode, AlertTriangle, ArrowRight, Receipt, ChevronDown, ChevronUp,
} from 'lucide-react';
import { Badge, Card, CardContent, CardHeader, CardTitle, Button } from '../components/ui';
import { PageHeader } from '../components/layout';
import { MonthNavigator, monthTitle } from '../components/MonthNavigator';
import { useDashboardKPIs, useMemberPaymentStatus, useMonthlyEvolution, useCategoryExpenses, useExpenses } from '../hooks/useFinancialData';
import { formatBRL, formatDateBR, getCurrentMonthYear, getPreviousMonthYear, getNextMonthYear } from '../db';
import { militaryRankLabel } from '../types';
import { cn } from '../utils/cn';

const SHORT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function SkeletonCard() {
  return (
    <Card aria-hidden="true">
      <CardContent className="pt-5">
        <div className="h-3 w-20 animate-pulse rounded bg-surface-2" />
        <div className="mt-3 h-7 w-32 animate-pulse rounded bg-surface-2" />
        <div className="mt-2 h-3 w-24 animate-pulse rounded bg-surface-2" />
      </CardContent>
    </Card>
  );
}

interface KpiCardProps {
  label: string;
  value: string;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
  valueClass?: string;
  delay?: number;
}

function KpiCard({ label, value, sub, icon: Icon, iconClass, valueClass, delay = 0 }: KpiCardProps) {
  return (
    <Card className="animate-fade-in-up card-hover" style={{ animationDelay: `${delay}ms` }}>
      <CardContent className="pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-text-secondary">{label}</p>
            <p className={cn('mt-1 truncate font-display text-[22px] font-bold leading-tight text-text-primary', valueClass)} title={value}>
              {value}
            </p>
            {sub && <p className="mt-1 text-xs text-text-muted">{sub}</p>}
          </div>
          <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', iconClass)}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

export function Dashboard() {
  const [monthYear, setMonthYear] = useState(getCurrentMonthYear());
  const [showAllPending, setShowAllPending] = useState(false);
  const [showAllPaid, setShowAllPaid] = useState(false);
  const [showExpenses, setShowExpenses] = useState(false);

  const { data: kpis, isLoading } = useDashboardKPIs();
  const { data: paymentStatus } = useMemberPaymentStatus(monthYear);
  const { data: evolution } = useMonthlyEvolution();
  const { data: categoryExpenses } = useCategoryExpenses(monthYear);

  // Despesas do mês selecionado
  const [year, month] = monthYear.split('-').map(Number);
  const startDate = `${monthYear}-01`;
  const endDate = `${monthYear}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;
  const { data: expenses, isLoading: expensesLoading } = useExpenses({
    dateRange: { start: startDate, end: endDate },
  });

  React.useEffect(() => {
    setShowAllPending(false);
    setShowAllPaid(false);
  }, [monthYear]);

  const paid = paymentStatus?.filter(status => status.paid) || [];
  const pending = paymentStatus?.filter(status => !status.paid) || [];
  const collected = paid.reduce((total, status) => total + status.amount, 0);
  const totalMembers = paid.length + pending.length;
  const adherence = totalMembers > 0 ? Math.round((paid.length / totalMembers) * 100) : 0;
  const visiblePending = showAllPending ? pending : pending.slice(0, 8);
  const visiblePaid = showAllPaid ? paid : paid.slice(0, 8);

  const isCurrentMonth = monthYear === getCurrentMonthYear();
  const monthResult = kpis?.monthResult || 0;

  // Gráfico de barras do ano (sem dependência de lib — divs com altura proporcional)
  const chartData = (evolution || []).filter(point => {
    const ym = point.month;
    return ym <= monthYear;
  });
  const maxBar = Math.max(1, ...chartData.flatMap(p => [p.income, p.expense]));

  const topCategories = (categoryExpenses || []).slice(0, 5);
  const categoryTotal = topCategories.reduce((sum, c) => sum + c.value, 0);

  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Carregando dashboard">
        <div className="h-9 w-56 animate-pulse rounded-lg bg-surface-2" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard />
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Card><CardContent className="pt-5"><div className="h-56 animate-pulse rounded bg-surface-2" /></CardContent></Card>
          <Card><CardContent className="pt-5"><div className="h-56 animate-pulse rounded bg-surface-2" /></CardContent></Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Visão rápida do caixa e das mensalidades"
        actions={
          <MonthNavigator
            monthYear={monthYear}
            onPrevious={() => setMonthYear(getPreviousMonthYear(monthYear))}
            onNext={() => setMonthYear(getNextMonthYear(monthYear))}
          />
        }
      />

      {/* Alerta principal: quem ainda não pagou */}
      {!isCurrentMonth ? (
        <div className="animate-fade-in-up flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-1 px-4 py-3 text-sm text-text-secondary" style={{ animationDelay: '40ms' }}>
          <AlertTriangle className="h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
          <p className="min-w-0 flex-1">
            Você está vendo <strong className="text-text-primary">{monthTitle(monthYear)}</strong> (mês passado). O resumo do suporte abaixo reflete esse mês; o caixa ao lado mostra o mês corrente.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => setMonthYear(getCurrentMonthYear())}>
            Voltar ao mês atual
          </Button>
        </div>
      ) : pending.length > 0 ? (
        <div className="animate-fade-in-up flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm" style={{ animationDelay: '40ms' }} role="alert">
          <AlertTriangle className="h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-text-secondary">
            <strong className="text-text-primary">{pending.length} integrante(s)</strong> ainda não pagaram {monthTitle(monthYear).toLowerCase()}.
          </p>
          <Button asChild variant="warning" size="sm">
            <Link to="/members">
              Ir para pagamentos <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      ) : (
        <div className="animate-fade-in-up flex flex-wrap items-center gap-3 rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-sm" style={{ animationDelay: '40ms' }} role="status">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-text-secondary">
            Todos os integrantes estão em dia em <strong className="text-text-primary">{monthTitle(monthYear)}</strong>. Parabéns ao efetivo.
          </p>
        </div>
      )}

      {/* KPIs principais */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Saldo total"
          value={formatBRL(kpis?.totalBalance || 0)}
          sub="Soma das contas ativas"
          icon={Wallet}
          iconClass="bg-brass/15 text-brass"
          delay={60}
        />
        <KpiCard
          label="Entradas do mês"
          value={formatBRL(kpis?.monthIncome || 0)}
          sub="Recebido em todos os canais"
          icon={ArrowDownLeft}
          iconClass="bg-success/10 text-success"
          valueClass="text-success"
          delay={120}
        />
        <KpiCard
          label="Despesas do mês"
          value={formatBRL(kpis?.monthExpense || 0)}
          sub="Saídas do mês corrente"
          icon={ArrowUpRight}
          iconClass="bg-danger/10 text-danger"
          valueClass="text-danger"
          delay={180}
        />
        <KpiCard
          label="Mensalidades recebidas"
          value={formatBRL(collected)}
          sub={`${paid.length} pagos · ${pending.length} pendentes · ${adherence}% de adesão`}
          icon={QrCode}
          iconClass="bg-info/10 text-info"
          delay={240}
        />
      </div>

      {/* Cobrança do mês */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card className="animate-fade-in-up" style={{ animationDelay: '80ms' }}>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-danger" aria-hidden="true" />
                Faltam pagar ({pending.length})
              </CardTitle>
              {pending.length > 0 && (
                <Badge variant="danger">{adherence}% já pagou</Badge>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {pending.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-4 text-sm text-success" role="status">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Todos os integrantes pagaram neste mês.
              </div>
            ) : (
              <>
                <ul className="divide-y divide-border/70">
                  {visiblePending.map(status => (
                    <li key={status.member.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary" title={`${militaryRankLabel(status.member.rank)} ${status.member.name}`}>
                          {militaryRankLabel(status.member.rank)} {status.member.name}
                        </p>
                        <p className="truncate text-xs text-text-muted">{status.member.phone || 'Sem WhatsApp cadastrado'}</p>
                      </div>
                      <Badge variant="danger" className="shrink-0">Pendente</Badge>
                    </li>
                  ))}
                </ul>
                {pending.length > 8 && (
                  <Button type="button" variant="outline" size="sm" className="mt-3 w-full" onClick={() => setShowAllPending(v => !v)} aria-expanded={showAllPending}>
                    {showAllPending ? 'Mostrar menos' : `Mostrar todos (${pending.length})`}
                  </Button>
                )}
              </>
            )}
            <Button asChild variant="outline" className="mt-4 w-full">
              <Link to="/members">Ir para pagamentos</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="animate-fade-in-up" style={{ animationDelay: '140ms' }}>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
                Já pagaram ({paid.length})
              </CardTitle>
              {paid.length > 0 && (
                <Badge variant="success">{formatBRL(collected)}</Badge>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {paid.length === 0 ? (
              <p className="rounded-lg border border-border bg-surface-2/40 px-3 py-4 text-center text-sm text-text-muted">
                Nenhum pagamento registrado neste mês.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-border/70">
                  {visiblePaid.map(status => (
                    <li key={status.member.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary" title={`${militaryRankLabel(status.member.rank)} ${status.member.name}`}>
                          {militaryRankLabel(status.member.rank)} {status.member.name}
                        </p>
                        <p className="text-xs text-text-muted">{formatBRL(status.amount)}</p>
                      </div>
                      <Badge variant="success" className="shrink-0">Pago</Badge>
                    </li>
                  ))}
                </ul>
                {paid.length > 8 && (
                  <Button type="button" variant="outline" size="sm" className="mt-3 w-full" onClick={() => setShowAllPaid(v => !v)} aria-expanded={showAllPaid}>
                    {showAllPaid ? 'Mostrar menos' : `Mostrar todos (${paid.length})`}
                  </Button>
                )}
              </>
            )}
            <Button asChild variant="outline" className="mt-4 w-full">
              <Link to="/members"><QrCode className="h-4 w-4" aria-hidden="true" /> Ver QR e comprovantes</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Evolução do ano + maiores despesas */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-5">
        <Card className="animate-fade-in-up lg:col-span-3" style={{ animationDelay: '200ms' }}>
          <CardHeader className="flex-row items-center justify-between gap-3 pb-2">
            <CardTitle>Entradas × despesas no ano</CardTitle>
            <div className="flex items-center gap-3 text-[11px] text-text-muted" aria-hidden="true">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-success" /> Entradas</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-danger" /> Despesas</span>
            </div>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <p className="py-10 text-center text-sm text-text-muted">Sem movimentações no ano para exibir.</p>
            ) : (
              <div>
                <div className="flex h-44 items-end gap-2 sm:gap-3" role="img" aria-label={`Gráfico de barras comparando entradas e despesas por mês até ${monthTitle(monthYear)}.`}>
                  {chartData.map(point => {
                    const monthNum = Number(point.month.split('-')[1]);
                    const incomeH = Math.max(2, Math.round((point.income / maxBar) * 100));
                    const expenseH = Math.max(2, Math.round((point.expense / maxBar) * 100));
                    return (
                      <div key={point.month} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                        <div className="flex h-36 w-full items-end justify-center gap-1">
                          <div
                            className="w-3 rounded-t bg-success/85 sm:w-3.5"
                            style={{ height: `${incomeH}%` }}
                            title={`${SHORT_MONTHS[monthNum - 1]}: entradas ${formatBRL(point.income)}`}
                          />
                          <div
                            className="w-3 rounded-t bg-danger/85 sm:w-3.5"
                            style={{ height: `${expenseH}%` }}
                            title={`${SHORT_MONTHS[monthNum - 1]}: despesas ${formatBRL(point.expense)}`}
                          />
                        </div>
                        <span className="text-[11px] font-medium capitalize text-text-muted">{SHORT_MONTHS[monthNum - 1]}</span>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-3 text-xs text-text-muted">
                  Barras até {monthTitle(monthYear)}. Passe o dedo ou o mouse sobre uma barra para ver o valor.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="animate-fade-in-up lg:col-span-2" style={{ animationDelay: '260ms' }}>
          <CardHeader className="pb-2">
            <CardTitle>Maiores despesas de {monthTitle(monthYear).split(' de ')[0]}</CardTitle>
          </CardHeader>
          <CardContent>
            {topCategories.length === 0 ? (
              <p className="py-8 text-center text-sm text-text-muted">Nenhuma despesa registrada neste mês.</p>
            ) : (
              <ul className="space-y-3">
                {topCategories.map(category => {
                  const pct = categoryTotal > 0 ? Math.round((category.value / categoryTotal) * 100) : 0;
                  return (
                    <li key={category.name}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-sm font-medium text-text-primary" title={category.name}>{category.name}</span>
                        <span className="shrink-0 font-mono text-sm font-semibold text-danger">-{formatBRL(category.value)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                        <div className="h-full rounded-full bg-danger/70" style={{ width: `${Math.max(pct, 3)}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <Button asChild variant="ghost" size="sm" className="mt-4 w-full">
              <Link to="/reports">Ver relatório completo <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Despesas detalhadas do mês */}
      <Card className="animate-fade-in-up" style={{ animationDelay: '320ms' }}>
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
                <span className="font-mono font-bold text-danger">-{formatBRL(kpis?.monthExpense || 0)}</span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
