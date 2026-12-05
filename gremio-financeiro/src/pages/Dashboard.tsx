// ===== DASHBOARD PAGE =====
import * as React from 'react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Wallet, CreditCard, Smartphone, ArrowDown, ArrowUp, CheckCircle, AlertCircle, QrCode } from 'lucide-react';
import { Button, Badge, Card, CardContent, CardHeader, CardTitle } from '../components/ui';
import { PageHeader } from '../components/layout';
import { useDashboardKPIs, useMemberPaymentStatus } from '../hooks/useFinancialData';
import { formatBRL, getCurrentMonthYear, getPreviousMonthYear, getNextMonthYear } from '../db';
import { militaryRankLabel } from '../types';

const monthNames = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function monthTitle(monthYear: string) {
  const [year, month] = monthYear.split('-');
  return `${monthNames[Number(month) - 1] || month} de ${year}`;
}

export function Dashboard() {
  const [monthYear, setMonthYear] = useState(getCurrentMonthYear());
  const [showAllPending, setShowAllPending] = useState(false);
  const [showAllPaid, setShowAllPaid] = useState(false);
  const { data: kpis, isLoading } = useDashboardKPIs();
  const { data: paymentStatus } = useMemberPaymentStatus(monthYear);

  React.useEffect(() => {
    setShowAllPending(false);
    setShowAllPaid(false);
  }, [monthYear]);

  const paid = paymentStatus?.filter(status => status.paid) || [];
  const pending = paymentStatus?.filter(status => !status.paid) || [];
  const collected = paid.reduce((total, status) => total + status.amount, 0);
  const visiblePending = showAllPending ? pending : pending.slice(0, 8);
  const visiblePaid = showAllPaid ? paid : paid.slice(0, 8);

  if (isLoading) {
    return (
      <div>
        <p className="text-text-secondary">Carregando...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Visão rápida do caixa e das mensalidades"
        actions={
          <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
            <Button variant="ghost" size="icon" onClick={() => setMonthYear(getPreviousMonthYear(monthYear))} aria-label="Mês anterior">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="px-3 py-2 text-sm font-medium text-text-primary bg-tertiary/50 rounded-lg">{monthTitle(monthYear)}</span>
            <Button variant="ghost" size="icon" onClick={() => setMonthYear(getNextMonthYear(monthYear))} aria-label="Próximo mês">
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-text-secondary">Saldo total</p>
            <p className="text-xl font-bold text-text-primary mt-1">{formatBRL(kpis?.totalBalance || 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-text-secondary">Entradas do mês</p>
            <p className="text-xl font-bold text-success mt-1">{formatBRL(kpis?.monthIncome || 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-text-secondary">Despesas do mês</p>
            <p className="text-xl font-bold text-danger mt-1">{formatBRL(kpis?.monthExpense || 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-text-secondary">Mensalidades recebidas</p>
            <p className="text-xl font-bold text-text-primary mt-1">{formatBRL(collected)}</p>
            <p className="text-xs text-text-muted mt-1">{paid.length} pagos · {pending.length} pendentes</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><AlertCircle className="w-5 h-5 text-danger" /> Faltam pagar ({pending.length})</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {pending.length === 0 ? (
              <div className="flex items-center gap-2 text-success text-sm">
                <CheckCircle className="w-4 h-4" /> Todos os integrantes pagaram neste mês.
              </div>
            ) : (
              <>
                <ul className="divide-y divide-border">
                  {pending.slice(0, showAllPending ? pending.length : 8).map(status => (
                    <li key={status.member.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary">{militaryRankLabel(status.member.rank)} {status.member.name}</p>
                        <p className="truncate text-xs text-text-muted">{status.member.phone || 'Sem WhatsApp cadastrado'}</p>
                      </div>
                      <Badge variant="danger" className="shrink-0">Pendente</Badge>
                    </li>
                  ))}
                  {pending.length > 8 && !showAllPending && <li className="pt-3 text-sm text-text-muted">+ {pending.length - 8} integrantes</li>}
                </ul>
                {pending.length > 8 && (
                  <Button variant="outline" size="sm" className="w-full mt-3" onClick={() => setShowAllPending(!showAllPending)}>
                    {showAllPending ? 'Mostrar menos' : 'Mostrar todos'}
                  </Button>
                )}
              </>
            )}
            <Button asChild variant="outline" className="w-full mt-4">
              <Link to="/members">Ir para pagamentos</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><CheckCircle className="w-5 h-5 text-success" /> Já pagaram ({paid.length})</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {paid.length === 0 ? (
              <p className="text-sm text-text-muted">Nenhum pagamento registrado neste mês.</p>
            ) : (
              <>
                <ul className="divide-y divide-border">
                  {paid.slice(0, showAllPaid ? paid.length : 8).map(status => (
                    <li key={status.member.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary">{militaryRankLabel(status.member.rank)} {status.member.name}</p>
                        <p className="text-xs text-text-muted">{formatBRL(status.amount)}</p>
                      </div>
                      <Badge variant="success" className="shrink-0">Pago</Badge>
                    </li>
                  ))}
                  {paid.length > 8 && !showAllPaid && <li className="pt-3 text-sm text-text-muted">+ {paid.length - 8} integrantes</li>}
                </ul>
                {paid.length > 8 && (
                  <Button variant="outline" size="sm" className="w-full mt-3" onClick={() => setShowAllPaid(!showAllPaid)}>
                    {showAllPaid ? 'Mostrar menos' : 'Mostrar todos'}
                  </Button>
                )}
              </>
            )}
            <Button asChild variant="outline" className="w-full mt-4">
              <Link to="/members"><QrCode className="w-4 h-4 mr-2" /> Ver QR e comprovantes</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-text-secondary">Caixa físico</p>
                <p className="text-xl font-bold text-text-primary mt-1">{formatBRL(kpis?.cashBalance || 0)}</p>
              </div>
              <Wallet className="w-6 h-6 text-success" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-text-secondary">Conta bancária</p>
                <p className="text-xl font-bold text-text-primary mt-1">{formatBRL(kpis?.bankBalance || 0)}</p>
              </div>
              <CreditCard className="w-6 h-6 text-info" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-text-secondary">Conta PIX</p>
                <p className="text-xl font-bold text-text-primary mt-1">{formatBRL(kpis?.pixBalance || 0)}</p>
              </div>
              <Smartphone className="w-6 h-6 text-warning" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-text-secondary">Resultado do mês</p>
                <p className={`text-xl font-bold mt-1 ${(kpis?.monthResult || 0) >= 0 ? 'text-success' : 'text-danger'}`}>
                  {formatBRL(kpis?.monthResult || 0)}
                </p>
              </div>
              <ArrowUp className="w-6 h-6 text-text-secondary" />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
