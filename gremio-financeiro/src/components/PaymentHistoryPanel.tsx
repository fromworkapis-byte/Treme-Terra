// ===== HISTÓRICO MENSAL DE PAGAMENTOS =====
import * as React from 'react';
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHead } from './ui';
import { formatBRL } from '../db';
import { militaryRankLabel, type Member, type MemberPayment } from '../types';

const MONTH_NAMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function getPaymentHistoryMonths(payments: Array<Pick<MemberPayment, 'referenceMonth'>> = []): string[] {
  const months = new Set<string>();
  const currentYear = new Date().getFullYear();

  // Adiciona todos os meses do ano atual
  for (let month = 1; month <= 12; month++) {
    months.add(`${currentYear}-${String(month).padStart(2, '0')}`);
  }
  
  // Adiciona anos dos pagamentos existentes (para cobrir anos anteriores)
  const yearsInPayments = new Set<number>();
  for (const payment of payments) {
    if (payment.referenceMonth) {
      const year = parseInt(payment.referenceMonth.split('-')[0], 10);
      if (!isNaN(year)) yearsInPayments.add(year);
      months.add(payment.referenceMonth);
    }
  }
  
  // Para cada ano encontrado nos pagamentos, adiciona todos os 12 meses
  for (const year of yearsInPayments) {
    for (let month = 1; month <= 12; month++) {
      months.add(`${year}-${String(month).padStart(2, '0')}`);
    }
  }

  return Array.from(months).sort((a, b) => a.localeCompare(b));
}

function buildPaymentMap(payments: MemberPayment[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const payment of payments) {
    const key = `${payment.referenceMonth}::${payment.memberId}`;
    map.set(key, (map.get(key) || 0) + (payment.amount || 0));
  }
  return map;
}

/**
 * Constrói mapa de "cobertura" — meses que foram pagos por um pagamento posterior.
 * Se em mês X o integrante pagou 40 (2x mensalidade), significa que mês X e mês X-1 estão cobertos.
 * O mês X fica VERDE (pagamento real), mês X-1 fica AMARELO (coberto por pagamento posterior).
 */
function buildCoverageMap(
  payments: MemberPayment[],
  monthlyAmount: number
): Map<string, 'paid' | 'covered'> {
  const coverage = new Map<string, 'paid' | 'covered'>();

  // Agrupa pagamentos por integrante
  const byMember = new Map<string, MemberPayment[]>();
  for (const payment of payments) {
    const arr = byMember.get(payment.memberId) || [];
    arr.push(payment);
    byMember.set(payment.memberId, arr);
  }

  // Para cada integrante, ordena pagamentos por mês de referência
  for (const [memberId, memberPayments] of byMember) {
    const sorted = [...memberPayments].sort((a, b) => a.referenceMonth.localeCompare(b.referenceMonth));

    for (const payment of sorted) {
      const amount = payment.amount || 0;
      if (amount <= 0) continue;

      const refMonth = payment.referenceMonth;
      const monthsCovered = Math.floor(amount / monthlyAmount);

      if (monthsCovered <= 1) {
        // Pagamento normal (1 mensalidade ou menos)
        // Só marca 'paid' se não houver nada ainda (evita sobrescrever 'covered' de pagamento posterior)
        const key = `${refMonth}::${memberId}`;
        if (!coverage.has(key)) {
          coverage.set(key, 'paid');
        }
      } else {
        // Pagamento múltiplo: cobre o mês de referência + (monthsCovered - 1) meses anteriores
        const [year, month] = refMonth.split('-').map(Number);
        let currentYear = year;
        let currentMonth = month;

        for (let i = 0; i < monthsCovered; i++) {
          const key = `${currentYear}-${String(currentMonth).padStart(2, '0')}::${memberId}`;
          const isActualPaymentMonth = i === 0;
          const newStatus = isActualPaymentMonth ? 'paid' : 'covered';
          
          // NÃO sobrescreve 'paid' com 'covered' - mês explicitamente pago fica 'paid'
          const existing = coverage.get(key);
          if (existing !== 'paid') {
            coverage.set(key, newStatus);
          }

          // Mês anterior
          currentMonth--;
          if (currentMonth === 0) {
            currentMonth = 12;
            currentYear--;
          }
        }
      }
    }
  }

  return coverage;
}

function monthLabel(monthYear: string): string {
  const [year, month] = monthYear.split('-');
  const name = MONTH_NAMES[Number(month) - 1] || month;
  return `${name}/${year.slice(2)}`;
}

function formatMonthHeading(monthYear: string): string {
  const [year, month] = monthYear.split('-');
  const name = MONTH_NAMES[Number(month) - 1] || month;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}/${year}`;
}

interface PaymentHistoryPanelProps {
  payments: MemberPayment[];
  members: Member[];
  monthlyAmount?: number; // valor da mensalidade em centavos (padrão: 2000)
}

export function PaymentHistoryPanel({ payments, members, monthlyAmount = 2000 }: PaymentHistoryPanelProps) {
  const months = React.useMemo(() => getPaymentHistoryMonths(payments), [payments]);
  const paymentMap = React.useMemo(() => buildPaymentMap(payments), [payments]);
  const coverageMap = React.useMemo(() => buildCoverageMap(payments, monthlyAmount), [payments, monthlyAmount]);
  const sortedMembers = React.useMemo(
    () => [...members].sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || a.name.localeCompare(b.name)),
    [members]
  );

  if (sortedMembers.length === 0) {
    return <p className="py-8 text-center text-text-muted">Nenhum integrante cadastrado.</p>;
  }

  return (
    <>
      {/* Tabela completa - sem limite de altura, todos os integrantes visíveis */}
      <div className="rounded-lg border border-border overflow-x-auto">
        <Table className="w-full text-sm">
          <TableHeader>
            <TableRow>
              <TableHead className="sticky left-0 z-20 min-w-[180px] max-w-[250px] bg-surface-1 px-2 py-2 text-left whitespace-nowrap">
                Integrante
              </TableHead>
              {months.map(month => (
                <TableHead key={month} className="min-w-[64px] px-1.5 py-2 text-center whitespace-nowrap">
                  {monthLabel(month)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedMembers.map(member => (
              <TableRow key={member.id}>
                <TableCell className="sticky left-0 z-10 min-w-[180px] max-w-[250px] bg-surface-1 px-2 py-2 text-left whitespace-nowrap">
                  <div className="flex min-w-0 flex-col leading-tight">
                    <span className="font-medium" title={member.name}>{member.name}</span>
                    <span className="text-xs text-text-muted">{militaryRankLabel(member.rank)}</span>
                  </div>
                </TableCell>
                {months.map(month => {
                  const amount = paymentMap.get(`${month}::${member.id}`);
                  const coverage = coverageMap.get(`${month}::${member.id}`);
                  const hasPayment = amount && amount > 0;

                  let cellContent: React.ReactNode;
                  let cellClass = 'px-1.5 py-2 text-center font-mono whitespace-nowrap';

                  if (hasPayment) {
                    if (coverage === 'paid') {
                      // Mês do pagamento real: mostra 1 mensalidade em VERDE
                      cellContent = <span className="font-medium text-success">{formatBRL(monthlyAmount)}</span>;
                    } else if (coverage === 'covered') {
                      // Mês coberto por pagamento posterior: mostra 1 mensalidade em AMARELO
                      cellContent = <span className="font-medium text-warning">{formatBRL(monthlyAmount)}</span>;
                      cellClass += ' bg-warning/10 border-l-2 border-warning';
                    } else {
                      // Pagamento normal (valor exato da mensalidade)
                      cellContent = <span className="font-medium text-success">{formatBRL(amount)}</span>;
                    }
                  } else {
                    cellContent = <span className="text-text-muted">—</span>;
                  }

                  return (
                    <TableCell key={`${member.id}-${month}`} className={cellClass}>
                      {cellContent}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Cartões por integrante no celular, sem arrastar para o lado */}
      <div className="space-y-3 md:hidden">
        {sortedMembers.map(member => {
          const total = months.reduce((sum, month) => sum + (paymentMap.get(`${month}::${member.id}`) || 0), 0);
          return (
            <div key={member.id} className="rounded-lg border border-border/70 bg-surface-2/40 p-3">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text-primary" title={member.name}>{member.name}</p>
                  <p className="text-[11px] text-text-muted">{militaryRankLabel(member.rank)}</p>
                </div>
                <span className="shrink-0 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
                  {formatBRL(total)}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {months.map(month => {
                  const amount = paymentMap.get(`${month}::${member.id}`);
                  const coverage = coverageMap.get(`${month}::${member.id}`);
                  const hasPayment = amount && amount > 0;

                  let bgClass: string;
                  let textClass: string;
                  let displayAmount: string;

                  if (hasPayment) {
                    if (coverage === 'paid') {
                      bgClass = 'border-success/30 bg-success/10';
                      textClass = 'text-success';
                      displayAmount = formatBRL(monthlyAmount);
                    } else if (coverage === 'covered') {
                      bgClass = 'border-warning/30 bg-warning/10';
                      textClass = 'text-warning';
                      displayAmount = formatBRL(monthlyAmount);
                    } else {
                      bgClass = 'border-success/30 bg-success/10';
                      textClass = 'text-success';
                      displayAmount = formatBRL(amount);
                    }
                  } else {
                    bgClass = 'border-border/60 bg-primary/40';
                    textClass = 'text-text-muted';
                    displayAmount = '-';
                  }

                  return (
                    <div
                      key={`${member.id}-mobile-${month}`}
                      className={`rounded border px-1 py-1 text-center ${bgClass}`}
                      title={`${formatMonthHeading(month)}: ${hasPayment ? formatBRL(amount) : 'sem pagamento'}${coverage === 'covered' ? ' (coberto por pagamento posterior)' : ''}`}
                    >
                      <p className="text-[9px] font-semibold uppercase tracking-wide text-text-muted">{monthLabel(month)}</p>
                      <p className={`mt-0.5 font-mono text-[10px] ${textClass}`}>
                        {displayAmount}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}