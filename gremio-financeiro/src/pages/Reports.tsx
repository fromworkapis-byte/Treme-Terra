// ===== REPORTS PAGE =====
import * as React from 'react';
import { useParams } from 'react-router-dom';
import { useState } from 'react';
import { Download, FileText, Printer, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, PenLine } from 'lucide-react';
import { Button, Select, Card, CardContent, CardHeader, CardTitle, CardDescription, Table, TableHeader, TableBody, TableRow, TableCell, TableHead, ScrollArea, Tabs, TabsList, TabsTrigger, TabsContent, DatePicker, Badge } from '../components/ui';
import { PageHeader } from '../components/layout';
import { PaymentHistoryPanel, getPaymentHistoryMonths } from '../components/PaymentHistoryPanel';
import { useEntries, useExpenses, useTransfers, useAccounts, useCategories, useMembers, useMemberPaymentStatus, useMemberPayments, useMonthlyEvolution, useCategoryExpenses } from '../hooks/useFinancialData';
import { BarChart, DonutChart } from '../components/charts';
import { formatBRL, formatDateBR, formatMonthYear, getCurrentMonthYear } from '../db';
import { downloadCsv } from '../lib/export';
import { getBillingSettings } from '../lib/billing';
import type { Entry, Expense, Transfer, Account, Member } from '../types';
import { militaryRankLabel } from '../types';
import { cn } from '../utils/cn';
import { CURRENT_USER } from '../lib/currentUser';
import { getGroup, isGroupId } from '../lib/groups';

type ReportType = 'general' | 'accountability' | 'members' | 'history';
type MovementFilter = 'all' | 'entry' | 'expense' | 'transfer';

interface ReportFilters {
  categoryId: string;
  accountId: string;
  type: MovementFilter;
}

/** Converte DD/MM/AAAA (DatePicker) para YYYY-MM-DD; texto já ISO volta como está. */
function toIsoDate(value: string): string {
  if (!value) return '';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return value.split('/').reverse().join('-');
  return value;
}

function monthStartIso(monthYear: string): string {
  return `${monthYear}-01`;
}

function monthEndIso(monthYear: string): string {
  const [year, month] = monthYear.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return `${monthYear}-${String(lastDay).padStart(2, '0')}`;
}

function periodLabel(start?: string, end?: string): string {
  const s = start ? formatDateBR(start) : 'início';
  const e = end ? formatDateBR(end) : 'hoje';
  return `${s} a ${e}`;
}

type ReportMovement =
  | (Entry & { type: 'entry' })
  | (Expense & { type: 'expense' })
  | (Transfer & { type: 'transfer' });

function movementDescription(m: ReportMovement): string {
  if (m.type === 'transfer') {
    return `Transferência: ${m.fromAccount?.name || 'Conta'} → ${m.toAccount?.name || 'Conta'}`;
  }
  return m.description;
}

function movementAccount(m: ReportMovement): string {
  if (m.type === 'transfer') return `${m.fromAccount?.name || ''} → ${m.toAccount?.name || ''}`;
  return m.account?.name || '—';
}

function TypeBadge({ type }: { type: MovementFilter | 'entry' | 'expense' | 'transfer' }) {
  const variant = type === 'entry' ? 'success' : type === 'expense' ? 'danger' : 'warning';
  const label = type === 'entry' ? 'Entrada' : type === 'expense' ? 'Despesa' : 'Transferência';
  const Icon = type === 'entry' ? ArrowDownLeft : type === 'expense' ? ArrowUpRight : ArrowLeftRight;
  return (
    <Badge variant={variant} className="gap-1">
      <Icon className="h-3 w-3" aria-hidden="true" />
      {label}
    </Badge>
  );
}

function useReportGroup() {
  const params = useParams();
  return getGroup(isGroupId(params.groupId) ? params.groupId : 'cabos_soldados');
}
export function Reports() {
  const currentMonth = React.useMemo(() => getCurrentMonthYear(), []);
  const [filters, setFilters] = useState<ReportFilters>({ categoryId: '', accountId: '', type: 'all' });
  const [reportType, setReportType] = useState<ReportType>('general');
  const [monthlyAmount, setMonthlyAmount] = useState(2000);

  const [periodStart, setPeriodStart] = useState(`${currentMonth}-01`);
  const [periodEnd, setPeriodEnd] = useState(monthEndIso(currentMonth));

  React.useEffect(() => {
    getBillingSettings().then(settings => {
      setMonthlyAmount(settings.monthlyAmount);
    }).catch(() => {});
  }, []);

  // Período aplicado (snapshot do botão Gerar) — só muda quando gera, não a cada tecla.
  const [applied, setApplied] = useState<{ start: string; end: string } | null>(null);

  const activeStart = applied?.start || periodStart;
  const activeEnd = applied?.end || periodEnd;

  const dateRange = activeStart && activeEnd ? { start: activeStart, end: activeEnd } : undefined;

  const { data: entries } = useEntries({
    dateRange,
    categoryId: filters.categoryId || undefined,
    accountId: filters.accountId || undefined,
  });
  const { data: expenses } = useExpenses({
    dateRange,
    categoryId: filters.categoryId || undefined,
    accountId: filters.accountId || undefined,
  });
  const { data: transfers } = useTransfers({
    dateRange,
    accountId: filters.accountId || undefined,
  });
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: activeMembers } = useMembers({ status: 'ACTIVE' });
  const { data: allMembers } = useMembers();
  const { data: paymentStatus } = useMemberPaymentStatus(currentMonth);
  const { data: allPayments } = useMemberPayments();

  const { data: evolution } = useMonthlyEvolution();
  const { data: categoryExpenses } = useCategoryExpenses(currentMonth);

  const activeAccounts = accounts?.filter(a => a.isActive) || [];
  const allCategories = categories || [];

  const handleFilterChange = (key: keyof ReportFilters, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  const handleGenerateReport = () => {
    const start = toIsoDate(periodStart);
    const end = toIsoDate(periodEnd);
    setApplied({ start, end });
    setReportType('general');
  };

  const filteredEntries = (entries || []).filter(e => filters.type === 'all' || filters.type === 'entry');
  const filteredExpenses = (expenses || []).filter(e => filters.type === 'all' || filters.type === 'expense');
  const filteredTransfers = (transfers || []).filter(t => filters.type === 'all' || filters.type === 'transfer');

  const movements: ReportMovement[] = [
    ...filteredEntries.map(e => ({ ...e, type: 'entry' as const })),
    ...filteredExpenses.map(e => ({ ...e, type: 'expense' as const })),
    ...filteredTransfers.map(t => ({ ...t, type: 'transfer' as const })),
  ].sort((a, b) => {
    const byDate = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (byDate !== 0) return byDate;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });

  const totalIncome = filteredEntries.reduce((s, e) => s + e.amount, 0);
  const totalExpense = filteredExpenses.reduce((s, e) => s + e.amount, 0);
  const totalTransfersIn = filteredTransfers.reduce((s, t) => s + t.amount, 0);
  const totalTransfersOut = filteredTransfers.reduce((s, t) => s + t.amount, 0);

  // Saldo inicial do período: saldo atual menos o efeito do período filtrado.
  // Transfers saem e entram de contas do próprio grêmio; o líquido zera, mas
  // mantemos a conta explícita para o relatório bater com o extrato.
  const currentBalance = (accounts || []).reduce((s, a) => s + a.balance, 0);
  const initialBalance = currentBalance - totalIncome + totalExpense;
  const finalBalance = initialBalance + totalIncome - totalExpense;

  const generatedReport = {
    period: { start: activeStart, end: activeEnd },
    initialBalance,
    totalIncome,
    totalExpense,
    totalTransfers: totalTransfersIn - totalTransfersOut,
    finalBalance,
    movements,
  };

  const toCurrency = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

  const handleExportCsv = (kind: ReportType) => {
    const filename = `relatorio-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;

    if (kind === 'general') {
      downloadCsv(filename, [
        ['Relatório Geral'],
        ['Período', periodLabel(generatedReport.period.start, generatedReport.period.end)],
        ['Saldo inicial', toCurrency(generatedReport.initialBalance)],
        ['Total entradas', toCurrency(generatedReport.totalIncome)],
        ['Total despesas', toCurrency(generatedReport.totalExpense)],
        ['Transferências (líquido)', toCurrency(generatedReport.totalTransfers)],
        ['Saldo final', toCurrency(generatedReport.finalBalance)],
        [],
        ['Data', 'Descrição', 'Categoria', 'Tipo', 'Valor (R$)', 'Conta'],
        ...generatedReport.movements.map(item => [
          item.date,
          movementDescription(item),
          item.type === 'transfer' ? 'Transferência' : item.category?.name || '',
          item.type === 'entry' ? 'Entrada' : item.type === 'expense' ? 'Despesa' : 'Transferência',
          toCurrency(item.amount),
          movementAccount(item),
        ]),
      ]);
      return;
    }

    if (kind === 'history') {
      const sortedMonths = getPaymentHistoryMonths(allPayments || []);
      const paymentMap = new Map<string, number>();
      for (const p of allPayments || []) {
        const key = `${p.referenceMonth}::${p.memberId}`;
        paymentMap.set(key, (paymentMap.get(key) || 0) + (p.amount || 0));
      }
      const header = ['Posto/Grad', 'Nome', ...sortedMonths.map(m => formatMonthYear(m))];
      const rows = (allMembers || []).map(member => [
        militaryRankLabel(member.rank),
        member.name,
        ...sortedMonths.map(month => {
          const amount = paymentMap.get(`${month}::${member.id}`);
          return amount ? toCurrency(amount) : '';
        }),
      ]);
      downloadCsv(filename, [header, ...rows]);
      return;
    }

    if (kind === 'accountability') {
      downloadCsv(filename, [
        ['Data', 'Descrição', 'Categoria', 'Tipo', 'Valor (R$)', 'Conta'],
        ...movements.map(item => [
          item.date,
          movementDescription(item),
          item.type === 'transfer' ? 'Transferência' : item.category?.name || '',
          item.type === 'entry' ? 'Entrada' : item.type === 'expense' ? 'Despesa' : 'Transferência',
          toCurrency(item.amount),
          movementAccount(item),
        ]),
      ]);
      return;
    }

    downloadCsv(filename, [
      ['Posto/Grad', 'Nome', 'Ordem', 'Status', 'Valor (R$)', 'Data do pagamento'],
      ...(paymentStatus || []).map(status => [
        militaryRankLabel(status.member.rank),
        status.member.name,
        status.member.ordem,
        status.paid ? 'Pago' : 'Pendente',
        toCurrency(status.amount),
        status.date || '',
      ]),
    ]);
  };

  const handlePrint = () => {
    window.print();
  };

  const chartMonths = (evolution || []).filter(point => point.month <= currentMonth);
  const donutData = (categoryExpenses || []).map(c => ({ name: c.name, value: c.value, color: c.color }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sistema"
        title="Relatórios"
        description="Relatório geral do período, prestação de contas mensal, contribuições e histórico — com exportação em CSV e impressão limpa."
        actions={
          <Button type="button" variant="primary" onClick={handleGenerateReport}>
            <FileText className="h-4 w-4" aria-hidden="true" />
            Gerar relatório
          </Button>
        }
      />

      {/* Filtros */}
      <Card data-no-print>
        <CardHeader className="pb-3">
          <CardTitle>Filtros do relatório</CardTitle>
          <CardDescription>
            O período começa no primeiro dia do mês atual. Clique em “Gerar relatório” para aplicar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <DatePicker
              label="Data inicial"
              value={periodStart}
              onChange={e => setPeriodStart(e.target.value)}
            />
            <DatePicker
              label="Data final"
              value={periodEnd}
              onChange={e => setPeriodEnd(e.target.value)}
            />
            <Select
              label="Categoria"
              options={[{ value: '', label: 'Todas as categorias' }, ...allCategories.map(c => ({ value: c.id, label: `${c.type === 'INCOME' ? 'Entrada' : 'Despesa'} · ${c.name}` }))]}
              value={filters.categoryId}
              onChange={e => handleFilterChange('categoryId', e.target.value)}
            />
            <Select
              label="Conta"
              options={[{ value: '', label: 'Todas as contas' }, ...activeAccounts.map(a => ({ value: a.id, label: a.name }))]}
              value={filters.accountId}
              onChange={e => handleFilterChange('accountId', e.target.value)}
            />
            <Select
              label="Tipo de movimentação"
              options={[
                { value: 'all', label: 'Todos' },
                { value: 'entry', label: 'Entradas' },
                { value: 'expense', label: 'Despesas' },
                { value: 'transfer', label: 'Transferências' },
              ]}
              value={filters.type}
              onChange={e => handleFilterChange('type', e.target.value)}
            />
          </div>
          <p className="mt-3 text-xs text-text-muted" role="status" aria-live="polite">
            Exibindo o período de <strong className="text-text-secondary">{periodLabel(activeStart, activeEnd)}</strong>
            {applied ? ' (aplicado)' : ' (pré-visualização do mês atual)'}.
            {!applied && ' Clique em “Gerar relatório” para fixar este período no relatório geral.'}
          </p>
        </CardContent>
      </Card>

      {/* Tipos de relatório */}
      <Tabs value={reportType} onValueChange={v => setReportType(v as ReportType)} className="w-full">
        <TabsList className="grid w-full grid-cols-2 md:grid-cols-4">
          <TabsTrigger value="general">Relatório geral</TabsTrigger>
          <TabsTrigger value="accountability">Prestação de contas</TabsTrigger>
          <TabsTrigger value="members">Contribuições</TabsTrigger>
          <TabsTrigger value="history">Histórico mensal</TabsTrigger>
        </TabsList>

        <TabsContent value="general">
          <GeneralReportView
            report={generatedReport}
            onExportCsv={() => handleExportCsv('general')}
            onPrint={handlePrint}
          />

          <div className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-5" data-no-print>
            <Card className="lg:col-span-3">
              <CardHeader className="pb-2">
                <CardTitle>Evolução do ano</CardTitle>
                <CardDescription>Entradas e despesas por mês, até o mês atual.</CardDescription>
              </CardHeader>
              <CardContent>
                {chartMonths.length === 0 ? (
                  <p className="py-10 text-center text-sm text-text-muted">Sem movimentações no ano para exibir.</p>
                ) : (
                  <BarChart data={chartMonths} height={260} />
                )}
              </CardContent>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle>Despesas por categoria</CardTitle>
                <CardDescription>Mês atual ({formatMonthYear(currentMonth)}).</CardDescription>
              </CardHeader>
              <CardContent>
                {donutData.length === 0 ? (
                  <p className="py-10 text-center text-sm text-text-muted">Nenhuma despesa neste mês.</p>
                ) : (
                  <DonutChart data={donutData} height={260} />
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="accountability">
          <AccountabilityReportView
            movements={movements}
            accounts={accounts || []}
            entries={filteredEntries}
            expenses={filteredExpenses}
            paymentStatus={paymentStatus || []}
            periodStart={activeStart}
            periodEnd={activeEnd}
            onExportCsv={() => handleExportCsv('accountability')}
            onPrint={handlePrint}
          />
        </TabsContent>

        <TabsContent value="members">
          <MembersReportView
            paymentStatus={paymentStatus || []}
            currentMonth={currentMonth}
            onExportCsv={() => handleExportCsv('members')}
            onPrint={handlePrint}
          />
        </TabsContent>

        <TabsContent value="history">
          <PaymentHistoryView
            payments={allPayments || []}
            members={allMembers || activeMembers || []}
            monthlyAmount={monthlyAmount}
            onExportCsv={() => handleExportCsv('history')}
            onPrint={handlePrint}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

interface GeneratedReport {
  period: { start: string; end: string };
  initialBalance: number;
  totalIncome: number;
  totalExpense: number;
  totalTransfers: number;
  finalBalance: number;
  movements: ReportMovement[];
}

function SummaryStrip({ report }: { report: GeneratedReport }) {
  const items = [
    { label: 'Saldo inicial', value: formatBRL(report.initialBalance), className: 'text-text-primary' },
    { label: 'Entradas', value: `+${formatBRL(report.totalIncome)}`, className: 'text-success' },
    { label: 'Despesas', value: `-${formatBRL(report.totalExpense)}`, className: 'text-danger' },
    { label: 'Transferências (líquido)', value: formatBRL(report.totalTransfers), className: report.totalTransfers >= 0 ? 'text-text-primary' : 'text-danger' },
    { label: 'Saldo final', value: formatBRL(report.finalBalance), className: 'text-text-primary' },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" role="status" aria-label="Resumo do período">
      {items.map(item => (
        <Card key={item.label}>
          <CardContent className="pt-5 text-center">
            <p className="text-xs font-medium text-text-muted">{item.label}</p>
            <p className={cn('mt-1 truncate font-display text-xl font-bold', item.className)} title={item.value}>{item.value}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ReportActions({ onExportCsv, onPrint }: { onExportCsv: () => void; onPrint: () => void }) {
  return (
    <div className="flex flex-wrap gap-2" data-no-print>
      <Button variant="outline" size="sm" onClick={onExportCsv}>
        <Download className="h-4 w-4" aria-hidden="true" /> Exportar CSV
      </Button>
      <Button variant="ghost" size="sm" onClick={onPrint}>
        <Printer className="h-4 w-4" aria-hidden="true" /> Imprimir
      </Button>
    </div>
  );
}

function GeneralReportView({ report, onExportCsv, onPrint }: {
  report: GeneratedReport;
  onExportCsv: () => void;
  onPrint: () => void;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-text-primary">Relatório geral</h2>
          <p className="mt-0.5 text-sm text-text-secondary">
            Período: {periodLabel(report.period.start, report.period.end)} · gerado em {new Date().toLocaleDateString('pt-BR')} por {CURRENT_USER.name}
          </p>
        </div>
        <ReportActions onExportCsv={onExportCsv} onPrint={onPrint} />
      </div>

      <SummaryStrip report={report} />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Detalhamento das movimentações ({report.movements.length})</CardTitle>
          <CardDescription>Ordem cronológica. Transferências entre contas do grêmio não alteram o saldo consolidado.</CardDescription>
        </CardHeader>
        <CardContent>
          {report.movements.length === 0 ? (
            <p className="py-10 text-center text-sm text-text-muted">
              Nenhuma movimentação neste período com os filtros escolhidos.
            </p>
          ) : (
            <ScrollArea className="h-[420px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead>Conta</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.movements.map(m => (
                    <TableRow key={`${m.type}-${m.id}`}>
                      <TableCell className="whitespace-nowrap text-text-secondary">{formatDateBR(m.date)}</TableCell>
                      <TableCell className="font-medium text-text-primary">{movementDescription(m)}</TableCell>
                      <TableCell>
                        <Badge variant={m.type === 'entry' ? 'success' : m.type === 'expense' ? 'danger' : 'warning'}>
                          {m.type === 'transfer' ? 'Transferência' : m.category?.name || '—'}
                        </Badge>
                      </TableCell>
                      <TableCell><TypeBadge type={m.type} /></TableCell>
                      <TableCell className={cn(
                        'text-right font-mono font-semibold',
                        m.type === 'entry' ? 'text-success' : m.type === 'expense' ? 'text-danger' : 'text-warning'
                      )}>
                        {m.type === 'entry' ? '+' : m.type === 'expense' ? '-' : ''}{formatBRL(m.amount)}
                      </TableCell>
                      <TableCell className="text-text-secondary">{movementAccount(m)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function AccountabilityReportView({
  movements,
  accounts,
  entries,
  expenses,
  paymentStatus,
  periodStart,
  periodEnd,
  onExportCsv,
  onPrint,
}: {
  movements: ReportMovement[];
  accounts: Account[];
  entries: Entry[];
  expenses: Expense[];
  paymentStatus: ReturnType<typeof useMemberPaymentStatus>['data'] extends infer T ? NonNullable<T> : never;
  periodStart: string;
  periodEnd: string;
  onExportCsv: () => void;
  onPrint: () => void;
}) {
  const group = useReportGroup();
  const now = new Date();
  const totalIncome = entries.reduce((s, e) => s + e.amount, 0);
  const totalExpense = expenses.reduce((s, e) => s + e.amount, 0);
  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);
  const initialBalance = totalBalance - totalIncome + totalExpense;
  const paidMembers = paymentStatus.filter(p => p.paid).length;
  const totalMembers = paymentStatus.length;
  const adherence = totalMembers > 0 ? Math.round((paidMembers / totalMembers) * 100) : 0;

  return (
    <div className="space-y-6">
      <ReportActions onExportCsv={onExportCsv} onPrint={onPrint} />

      {/* Documento formal — cores fixas para o papel, independente do tema escuro */}
      <div
        className="print-doc mx-auto max-w-3xl space-y-6 rounded-xl border border-black/10 bg-white p-5 text-black shadow-soft-lg sm:p-8"
        style={{ fontFamily: "'Times New Roman', Times, serif" }}
      >
        <div className="border-b-2 border-black pb-5 text-center">
          <h1 className="text-2xl font-bold uppercase leading-tight sm:text-[28px]">
            {group.unitName}
          </h1>
          <h2 className="mt-1 text-lg font-bold uppercase">Prestação de contas</h2>
          <p className="mt-1 text-base">
            Período: {periodLabel(periodStart, periodEnd)}
          </p>
          <p className="mt-1 text-sm text-neutral-600">
            Gerado em {now.toLocaleDateString('pt-BR')} às {now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} por {CURRENT_USER.name}
          </p>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="border border-neutral-300 p-4">
            <h3 className="mb-3 border-b border-neutral-300 pb-2 text-base font-bold uppercase">Resumo financeiro</h3>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between gap-3"><dt>Saldo inicial</dt><dd className="font-bold">{formatBRL(initialBalance)}</dd></div>
              <div className="flex justify-between gap-3 text-green-800"><dt>Total de entradas</dt><dd className="font-bold">+{formatBRL(totalIncome)}</dd></div>
              <div className="flex justify-between gap-3 text-red-700"><dt>Total de despesas</dt><dd className="font-bold">-{formatBRL(totalExpense)}</dd></div>
              <div className="flex justify-between gap-3 border-t border-neutral-300 pt-2"><dt className="font-bold">Saldo final</dt><dd className="text-base font-bold">{formatBRL(totalBalance)}</dd></div>
            </dl>
          </div>
          <div className="border border-neutral-300 p-4">
            <h3 className="mb-3 border-b border-neutral-300 pb-2 text-base font-bold uppercase">Situação do efetivo</h3>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between gap-3"><dt>Total de integrantes</dt><dd className="font-bold">{totalMembers}</dd></div>
              <div className="flex justify-between gap-3 text-green-800"><dt>Contribuições pagas</dt><dd className="font-bold">{paidMembers}</dd></div>
              <div className="flex justify-between gap-3 text-red-700"><dt>Contribuições pendentes</dt><dd className="font-bold">{totalMembers - paidMembers}</dd></div>
              <div className="flex justify-between gap-3"><dt>Taxa de adimplência</dt><dd className="font-bold">{adherence}%</dd></div>
            </dl>
          </div>
        </div>

        <div className="border border-neutral-300 p-4">
          <h3 className="mb-3 border-b border-neutral-300 pb-2 text-base font-bold uppercase">Detalhamento das movimentações</h3>
          {movements.length === 0 ? (
            <p className="py-6 text-center text-sm text-neutral-600">Nenhuma movimentação no período.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-neutral-400">
                    <th className="p-2 text-left font-bold">Data</th>
                    <th className="p-2 text-left font-bold">Descrição</th>
                    <th className="p-2 text-left font-bold">Categoria</th>
                    <th className="p-2 text-left font-bold">Tipo</th>
                    <th className="p-2 text-right font-bold">Valor</th>
                    <th className="p-2 text-left font-bold">Conta</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map(m => (
                    <tr key={`${m.type}-${m.id}`} className="border-b border-neutral-200">
                      <td className="whitespace-nowrap p-2">{formatDateBR(m.date)}</td>
                      <td className="p-2 font-medium">{movementDescription(m)}</td>
                      <td className="p-2">{m.type === 'transfer' ? 'Transferência' : m.category?.name || '—'}</td>
                      <td className="p-2">{m.type === 'entry' ? 'Entrada' : m.type === 'expense' ? 'Despesa' : 'Transferência'}</td>
                      <td className="whitespace-nowrap p-2 text-right font-mono">
                        {m.type === 'entry' ? '+' : m.type === 'expense' ? '-' : ''}{formatBRL(m.amount)}
                      </td>
                      <td className="p-2">{movementAccount(m)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-2">
          <div className="border-t border-black pt-3 text-center">
            <p className="font-bold">Tesoureiro</p>
            <p className="mt-6 text-neutral-600">________________________</p>
            <p className="text-sm text-neutral-600">Nome e assinatura</p>
          </div>
          <div className="border-t border-black pt-3 text-center">
            <p className="font-bold">Comandante da unidade</p>
            <p className="mt-6 text-neutral-600">________________________</p>
            <p className="text-sm text-neutral-600">Nome e assinatura</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function MembersReportView({
  paymentStatus,
  currentMonth,
  onExportCsv,
  onPrint,
}: {
  paymentStatus: ReturnType<typeof useMemberPaymentStatus>['data'] extends infer T ? NonNullable<T> : never;
  currentMonth: string;
  onExportCsv: () => void;
  onPrint: () => void;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'PAID' | 'PENDING'>('ALL');

  const visible = paymentStatus.filter(status => {
    if (filter === 'PAID' && !status.paid) return false;
    if (filter === 'PENDING' && status.paid) return false;
    if (search.trim()) {
      const term = search.trim().toLowerCase();
      if (!`${militaryRankLabel(status.member.rank)} ${status.member.name}`.toLowerCase().includes(term)) return false;
    }
    return true;
  });

  const paidCount = paymentStatus.filter(s => s.paid).length;
  const collected = paymentStatus.reduce((sum, s) => sum + (s.paid ? s.amount : 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-text-primary">
            Contribuições — {formatMonthYear(currentMonth)}
          </h2>
          <p className="mt-0.5 text-sm text-text-secondary">
            {paidCount} de {paymentStatus.length} pagaram · {formatBRL(collected)} arrecadados
          </p>
        </div>
        <ReportActions onExportCsv={onExportCsv} onPrint={onPrint} />
      </div>

      <Card data-no-print>
        <CardContent className="pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="relatorio-busca" className="mb-1.5 block text-sm font-medium text-text-secondary">
                Buscar integrante
              </label>
              <input
                id="relatorio-busca"
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Nome ou posto…"
                className="w-full rounded-lg border border-border bg-primary px-3.5 py-2.5 text-base text-text-primary shadow-sm placeholder:text-text-muted focus:border-transparent focus:outline-none focus:ring-2 focus:ring-ring sm:text-sm"
              />
            </div>
            <Select
              label="Situação"
              options={[
                { value: 'ALL', label: 'Todos' },
                { value: 'PAID', label: 'Já pagaram' },
                { value: 'PENDING', label: 'Faltam pagar' },
              ]}
              value={filter}
              onChange={e => setFilter(e.target.value as 'ALL' | 'PAID' | 'PENDING')}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0 sm:p-0">
          <ScrollArea className="h-[500px]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Posto/Grad</TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>Antiguidade</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Data do pagamento</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-text-muted">
                      Nenhum integrante com esses critérios.
                    </TableCell>
                  </TableRow>
                ) : (
                  visible.map(status => (
                    <TableRow key={status.member.id}>
                      <TableCell><Badge variant="info">{militaryRankLabel(status.member.rank)}</Badge></TableCell>
                      <TableCell className="font-medium text-text-primary">{status.member.name}</TableCell>
                      <TableCell className="font-mono text-text-secondary">#{status.member.ordem}</TableCell>
                      <TableCell>{status.paid ? <Badge variant="success">Pago</Badge> : <Badge variant="danger">Pendente</Badge>}</TableCell>
                      <TableCell className="font-mono font-medium text-text-primary">{status.paid ? formatBRL(status.amount) : '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-text-secondary">{status.date ? formatDateBR(status.date) : '—'}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}

function PaymentHistoryView({
  payments,
  members,
  monthlyAmount,
  onExportCsv,
  onPrint,
}: {
  payments: ReturnType<typeof useMemberPayments>['data'] extends infer T ? NonNullable<T> : never;
  members: Member[];
  monthlyAmount: number;
  onExportCsv: () => void;
  onPrint: () => void;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-text-primary">
            <PenLine className="h-5 w-5 text-info" aria-hidden="true" />
            Pagamentos por mês e integrante
          </h2>
          <p className="mt-0.5 text-sm text-text-secondary">
            {'—'} indica mês sem pagamento registrado para aquele integrante.
          </p>
        </div>
        <ReportActions onExportCsv={onExportCsv} onPrint={onPrint} />
      </div>
      <Card>
        <CardContent className="pt-5">
          <PaymentHistoryPanel payments={payments} members={members} monthlyAmount={monthlyAmount} />
        </CardContent>
      </Card>
    </div>
  );
}




