// ===== HISTÓRICO MENSAL DE PAGAMENTOS (SIMPLES) =====
// Mostra apenas o que foi efetivamente pago em cada mês
// Sem lógica de cobertura/distribuição de pagamentos múltiplos
import * as React from 'react';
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
    <div className="space-y-3">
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
  );
}