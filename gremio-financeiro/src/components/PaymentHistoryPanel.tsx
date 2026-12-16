// ===== HISTÓRICO MENSAL DE PAGAMENTOS (SIMPLES) =====
// Mostra apenas o que foi efetivamente pago em cada mês
// Sem lógica de cobertura/distribuição de pagamentos múltiplos
import * as React from 'react';
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHead } from './ui';
import { formatBRL } from '../db';
import { militaryRankLabel, type Member, type MemberPayment } from '../types';

const MONTH_NAMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function getPaymentHistoryMonths(payments: Array<Pick<MemberPayment, 'referenceMonth'>> = []): string[] {
  const months = new Set<string>();
  const currentYear = new Date().getFullYear();

  for (let month = 1; month <= 12; month++) {
    months.add(`${currentYear}-${String(month).padStart(2, '0')}`);
  }
  for (const payment of payments) {
    if (payment.referenceMonth) months.add(payment.referenceMonth);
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
}

export function PaymentHistoryPanel({ payments, members }: PaymentHistoryPanelProps) {
  const months = React.useMemo(() => getPaymentHistoryMonths(payments), [payments]);
  const paymentMap = React.useMemo(() => buildPaymentMap(payments), [payments]);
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
                  const hasPayment = amount && amount > 0;

                  return (
                    <TableCell key={`${member.id}-${month}`} className="px-1.5 py-2 text-center font-mono whitespace-nowrap">
                      {hasPayment ? (
                        <span className="font-medium text-success">{formatBRL(amount)}</span>
                      ) : (
                        <span className="text-text-muted">—</span>
                      )}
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
                  const hasPayment = amount && amount > 0;

                  return (
                    <div
                      key={`${member.id}-mobile-${month}`}
                      className={`rounded border px-1 py-1 text-center ${
                        hasPayment ? 'border-success/30 bg-success/10' : 'border-border/60 bg-primary/40'
                      }`}
                      title={`${formatMonthHeading(month)}: ${hasPayment ? formatBRL(amount) : 'sem pagamento'}`}
                    >
                      <p className="text-[9px] font-semibold uppercase tracking-wide text-text-muted">{monthLabel(month)}</p>
                      <p className={`mt-0.5 font-mono text-[10px] ${hasPayment ? 'text-success' : 'text-text-muted'}`}>
                        {hasPayment ? formatBRL(amount) : '-'}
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