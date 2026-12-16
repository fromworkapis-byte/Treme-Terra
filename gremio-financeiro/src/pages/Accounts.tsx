// ===== ACCOUNTS PAGE =====
import * as React from 'react';
import { useState } from 'react';
import { Plus, Edit, Trash, Wallet, CreditCard, Smartphone, Building, RefreshCw, FileText } from 'lucide-react';
import { Button, Badge, Card, CardContent, Table, TableHeader, TableBody, TableRow, TableCell, TableHead, ScrollArea, Modal, Switch, Label } from '../components/ui';
import { PageHeader } from '../components/layout';
import { useAccounts, useUpdateAccount, useDeleteAccount, useRecalculateAccountBalances, useEntries, useExpenses, useTransfers } from '../hooks/useFinancialData';
import { formatBRL, formatDateBR } from '../db';
import { AccountForm } from '../components/forms';
import type { Account } from '../types';
import { cn } from '../utils/cn';

const ACCOUNT_TYPE_ICONS = {
  CASH: Wallet,
  BANK: CreditCard,
  PIX: Smartphone,
  OTHER: Building,
};

const ACCOUNT_TYPE_LABELS = {
  CASH: 'Caixa Físico',
  BANK: 'Conta Bancária',
  PIX: 'PIX',
  OTHER: 'Outras',
};

export function Accounts() {
  const [showForm, setShowForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<Account | null>(null);
  const [viewingStatement, setViewingStatement] = useState<Account | null>(null);
  const [message, setMessage] = useState('');

  const { data: accounts, isLoading } = useAccounts();
  const updateAccount = useUpdateAccount();
  const deleteAccount = useDeleteAccount();
  const recalculate = useRecalculateAccountBalances();

  const handleOpenCreate = () => {
    setEditingAccount(null);
    setShowForm(true);
  };

  const handleOpenEdit = (account: Account) => {
    setEditingAccount(account);
    setShowForm(true);
  };

  const handleOpenDelete = (account: Account) => {
    setDeletingAccount(account);
  };

  const handleOpenStatement = (account: Account) => {
    setViewingStatement(account);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingAccount(null);
  };

  const handleCloseDelete = () => {
    setDeletingAccount(null);
  };

  const handleCloseStatement = () => {
    setViewingStatement(null);
  };

  const handleConfirmDelete = async () => {
    if (deletingAccount) {
      await deleteAccount.mutateAsync(deletingAccount.id);
      handleCloseDelete();
    }
  };

  const handleFormSuccess = () => {
    handleCloseForm();
  };

  const handleRecalculate = async () => {
    setMessage('');
    try {
      const result = await recalculate.mutateAsync();
      const parts = ['Saldos recalculados.'];
      if (result.repaired > 0) parts.push(`${result.repaired} lançamento(s) que estavam em conta antiga/inativa foram trazidos para a conta correta.`);
      if (result.removed > 0) parts.push(`${result.removed} mensalidade(s) duplicada(s) removida(s).`);
      setMessage(parts.join(' '));
    } catch {
      setMessage('Não foi possível recalcular os saldos.');
    }
  };

  const totalBalance = accounts?.reduce((sum, a) => sum + a.balance, 0) || 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Caixa"
        title="Contas e Caixa"
        description="O saldo de cada conta é calculado pelo dinheiro inicial + entradas − despesas e transferências."
        actions={
          <Button variant="primary" onClick={handleOpenCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nova conta
          </Button>
        }
      />

      {/* Saldo consolidado */}
      <Card className="animate-fade-in-up">
        <CardContent className="pt-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-text-secondary">Saldo total consolidado</p>
              <p className={cn('mt-1 font-display text-3xl font-bold tracking-tight sm:text-4xl', totalBalance < 0 ? 'text-danger' : 'text-text-primary')}>
                {formatBRL(totalBalance)}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                {(accounts?.length || 0)} conta(s) ativa(s) somadas · saldo negativo em vermelho indica atenção.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={handleRecalculate} disabled={recalculate.isPending} loading={recalculate.isPending}>
              <RefreshCw className={cn('h-4 w-4', recalculate.isPending && 'animate-spin')} aria-hidden="true" />
              Recalcular saldos
            </Button>
          </div>
          {message && (
            <p className="mt-4 rounded-lg border border-border bg-surface-2/50 px-3 py-2.5 text-sm text-text-secondary" role="status">
              {message}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Lista de contas */}
      <Card>
        <CardContent className="p-0 sm:p-0">
          {isLoading ? (
            <div className="space-y-2 p-5" aria-busy="true" aria-label="Carregando contas">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-16 animate-pulse rounded-lg bg-surface-2" />
              ))}
            </div>
          ) : (
            <ScrollArea className="h-auto max-h-[560px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Conta</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Saldo</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="sticky right-0 z-10 w-32 bg-surface-1 text-right shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(accounts?.length || 0) === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="py-4">
                        <div className="empty-state">
                          <Wallet className="empty-state-icon" aria-hidden="true" />
                          <p className="empty-state-title">Nenhuma conta cadastrada</p>
                          <p className="empty-state-desc">Crie a primeira conta para começar a registrar entradas e despesas.</p>
                          <Button type="button" variant="primary" size="sm" onClick={handleOpenCreate}>
                            <Plus className="h-4 w-4" aria-hidden="true" /> Nova conta
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    accounts?.map(account => {
                      const Icon = ACCOUNT_TYPE_ICONS[account.type] || Building;
                      return (
                        <TableRow key={account.id}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-text-secondary">
                                <Icon className="h-5 w-5" aria-hidden="true" />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate font-medium text-text-primary">{account.name}</p>
                                {account.description && <p className="truncate text-xs text-text-muted">{account.description}</p>}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="info">{ACCOUNT_TYPE_LABELS[account.type]}</Badge>
                          </TableCell>
                          <TableCell>
                            <p className={cn('font-mono font-semibold', account.balance < 0 ? 'text-danger' : 'text-text-primary')}>
                              {formatBRL(account.balance)}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-tight text-text-muted">
                              Inicial {formatBRL(account.initialBalance)} · +{formatBRL(account.income + account.transferIn)} · −{formatBRL(account.expense + account.transferOut)}
                            </p>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Switch
                                id={`status-${account.id}`}
                                checked={account.isActive}
                                onCheckedChange={async (checked) => {
                                  await updateAccount.mutateAsync({ id: account.id, data: { isActive: checked } });
                                }}
                                aria-label={`Conta ${account.name} ${account.isActive ? 'ativa' : 'inativa'}`}
                              />
                              <Label htmlFor={`status-${account.id}`} className="cursor-pointer text-sm text-text-secondary">
                                {account.isActive ? 'Ativa' : 'Inativa'}
                              </Label>
                            </div>
                          </TableCell>
                          <TableCell className="sticky right-0 z-10 bg-surface-1 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="icon" onClick={() => handleOpenStatement(account)} aria-label={`Ver extrato de ${account.name}`} title="Ver extrato">
                                <FileText className="h-4 w-4" aria-hidden="true" />
                              </Button>
                              <Button variant="ghost" size="icon" onClick={() => handleOpenEdit(account)} aria-label={`Editar ${account.name}`} title="Editar conta">
                                <Edit className="h-4 w-4" aria-hidden="true" />
                              </Button>
                              <Button variant="ghost" size="icon" onClick={() => handleOpenDelete(account)} aria-label={`Excluir ${account.name}`} title="Excluir" className="text-danger hover:text-danger">
                                <Trash className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </ScrollArea>
          )}
        </CardContent>
      </Card>

      {/* Nova/Editar conta */}
      <Modal
        open={showForm}
        onOpenChange={setShowForm}
        title={editingAccount ? 'Editar conta' : 'Nova conta'}
        description={editingAccount ? 'Atualize nome, tipo e saldo inicial.' : 'Crie um caixa, conta bancária ou chave PIX.'}
        size="lg"
      >
        <AccountForm
          initialData={editingAccount || undefined}
          onSuccess={handleFormSuccess}
          onCancel={handleCloseForm}
        />
      </Modal>

      {/* Excluir conta */}
      <Modal
        open={!!deletingAccount}
        onOpenChange={handleCloseDelete}
        title="Excluir conta?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-text-secondary">
            Tem certeza que deseja excluir a conta <strong className="text-text-primary">{deletingAccount?.name}</strong>?
          </p>
          <p className="text-sm text-danger-light">
            Esta ação não pode ser desfeita. Só é possível excluir contas sem movimentações.
          </p>
          <div className="flex justify-end gap-3 border-t border-border pt-4">
            <Button variant="outline" onClick={handleCloseDelete}>Cancelar</Button>
            <Button variant="danger" onClick={handleConfirmDelete} loading={deleteAccount.isPending}>
              Excluir
            </Button>
          </div>
        </div>
      </Modal>

      {/* Extrato */}
      <Modal
        open={!!viewingStatement}
        onOpenChange={handleCloseStatement}
        title={`Extrato: ${viewingStatement?.name || ''}`}
        description="Saldo corrido logo após cada lançamento. Itens futuros aparecem como agendados."
        size="xl"
      >
        {viewingStatement && <AccountStatement account={viewingStatement} />}
      </Modal>
    </div>
  );
}

interface AccountStatementProps {
  account: Account;
}

function AccountStatement({ account }: AccountStatementProps) {
  const { data: entries } = useEntries({ accountId: account.id });
  const { data: expenses } = useExpenses({ accountId: account.id });
  const { data: allTransfers } = useTransfers();

  const movements = React.useMemo(() => {
    const items = [
      ...(entries || []).map(e => ({ ...e, type: 'entry' as const })),
      ...(expenses || []).map(e => ({ ...e, type: 'expense' as const })),
      ...(allTransfers || [])
        .filter(t => t.toAccountId === account.id)
        .map(t => ({
          ...t,
          description: t.notes || `Transferência de ${t.fromAccount?.name || 'outra conta'}`,
          type: 'transfer_in' as const,
        })),
      ...(allTransfers || [])
        .filter(t => t.fromAccountId === account.id)
        .map(t => ({
          ...t,
          description: t.notes || `Transferência para ${t.toAccount?.name || 'outra conta'}`,
          type: 'transfer_out' as const,
        })),
    ];
    const sorted = items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    // Saldo exibido em cada linha = saldo logo após aquela movimentação.
    // Movimentações com data futura (ex.: compra no crédito) ficam listadas,
    // mas não entram no saldo até a data chegar.
    const today = new Date().toISOString().slice(0, 10);
    let running = account.balance;
    return sorted.map(m => {
      const isFuture = m.date > today;
      const signed = m.type === 'entry' || m.type === 'transfer_in' ? m.amount : -m.amount;
      const balanceAfter = isFuture ? null : running;
      if (!isFuture) running -= signed;
      return { ...m, balanceAfter, isFuture };
    });
  }, [entries, expenses, allTransfers, account.id, account.balance]);

  const totalIn = (entries?.reduce((s, e) => s + e.amount, 0) || 0) +
    (allTransfers?.filter(t => t.toAccountId === account.id).reduce((s, t) => s + t.amount, 0) || 0);
  const totalOut = (expenses?.reduce((s, e) => s + e.amount, 0) || 0) +
    (allTransfers?.filter(t => t.fromAccountId === account.id).reduce((s, t) => s + t.amount, 0) || 0);

  return (
    <div className="space-y-4">
      {/* Resumo */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-2/40 p-4 md:grid-cols-4">
        <div>
          <p className="text-xs text-text-muted">Saldo inicial</p>
          <p className="mt-0.5 font-mono font-medium text-text-primary">{formatBRL(account.initialBalance ?? 0)}</p>
        </div>
        <div>
          <p className="text-xs text-text-muted">Total entradas</p>
          <p className="mt-0.5 font-mono font-medium text-success">+{formatBRL(totalIn)}</p>
        </div>
        <div>
          <p className="text-xs text-text-muted">Total saídas</p>
          <p className="mt-0.5 font-mono font-medium text-danger">-{formatBRL(totalOut)}</p>
        </div>
        <div>
          <p className="text-xs text-text-muted">Saldo atual</p>
          <p className={cn('mt-0.5 font-mono font-bold', account.balance < 0 ? 'text-danger' : 'text-text-primary')}>
            {formatBRL(account.balance)}
          </p>
        </div>
      </div>

      {/* Movimentações */}
      <ScrollArea className="h-[400px]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              <TableHead>Descrição</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead className="text-right">Valor</TableHead>
              <TableHead>Saldo após</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {movements.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-text-muted">
                  Nenhuma movimentação nesta conta.
                </TableCell>
              </TableRow>
            ) : (
              movements.map(m => {
                let typeLabel = '';
                let typeColor = '';

                if (m.type === 'entry') {
                  typeLabel = 'Entrada';
                  typeColor = 'text-success';
                } else if (m.type === 'expense') {
                  typeLabel = 'Despesa';
                  typeColor = 'text-danger';
                } else if (m.type === 'transfer_in') {
                  typeLabel = 'Transferência recebida';
                  typeColor = 'text-info';
                } else {
                  typeLabel = 'Transferência enviada';
                  typeColor = 'text-warning';
                }

                return (
                  <TableRow key={`${m.type}-${m.id}`} className={cn(m.isFuture && 'opacity-70')}>
                    <TableCell className="whitespace-nowrap text-text-secondary">
                      {formatDateBR(m.date)}
                      {m.isFuture && (
                        <Badge variant="warning" className="ml-2">Agendada</Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-medium text-text-primary">{m.description}</TableCell>
                    <TableCell><span className={cn('text-sm font-medium', typeColor)}>{typeLabel}</span></TableCell>
                    <TableCell className={cn('text-right font-mono font-semibold', typeColor)}>
                      {['entry', 'transfer_in'].includes(m.type) ? '+' : '-'}{formatBRL(m.amount)}
                    </TableCell>
                    <TableCell className="running-balance font-mono text-sm text-text-secondary">
                      {m.balanceAfter === null ? '—' : formatBRL(m.balanceAfter)}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </ScrollArea>
    </div>
  );
}
