// ===== MOVEMENTS PAGE =====
import * as React from 'react';
import { useState } from 'react';
import { Download, ArrowLeftRight, Edit, Trash, ArrowDownLeft, ArrowUpRight, SearchX } from 'lucide-react';
import { Button, Input, Select, Badge, Card, CardContent, Table, TableHeader, TableBody, TableRow, TableCell, TableHead, ScrollArea, Tabs, TabsList, TabsTrigger, TabsContent, Modal, DatePicker } from '../components/ui';
import { PageHeader } from '../components/layout';
import { useEntries, useExpenses, useTransfers, useDeleteTransfer, useAccounts, useCategories } from '../hooks/useFinancialData';
import { formatBRL, formatDateBR } from '../db';
import { TransferForm, EntryForm, ExpenseForm } from '../components/forms';
import { downloadCsv } from '../lib/export';
import { PAYMENT_METHODS, type Entry, type Expense, type Transfer } from '../types';
import { cn } from '../utils/cn';

type MovementType = 'all' | 'entry' | 'expense' | 'transfer';

type Movement =
  | (Entry & { type: 'entry'; categoryName?: string; accountName?: string })
  | (Expense & { type: 'expense'; categoryName?: string; accountName?: string })
  | (Transfer & { type: 'transfer'; description: string; categoryName?: string; accountName?: string });

function movementDescription(m: Movement): string {
  return 'description' in m ? m.description : 'Transferência';
}

function paymentLabel(method?: string): string {
  if (!method) return '—';
  return PAYMENT_METHODS.find(m => m.value === method)?.label || method;
}

function movementTypeLabel(type: MovementType): string {
  switch (type) {
    case 'entry': return 'Entrada';
    case 'expense': return 'Despesa';
    case 'transfer': return 'Transferência';
    default: return 'Movimentação';
  }
}

function TypeBadge({ type }: { type: MovementType }) {
  const Icon = type === 'entry' ? ArrowDownLeft : type === 'expense' ? ArrowUpRight : ArrowLeftRight;
  return (
    <Badge
      variant={type === 'entry' ? 'success' : type === 'expense' ? 'danger' : 'warning'}
      className="gap-1"
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {movementTypeLabel(type)}
    </Badge>
  );
}

function SignedAmount({ movement }: { movement: Movement }) {
  const sign = movement.type === 'entry' ? '+' : movement.type === 'expense' ? '-' : '';
  const color = movement.type === 'entry' ? 'text-success' : movement.type === 'expense' ? 'text-danger' : 'text-warning';
  return <span className={cn('font-mono font-semibold', color)}>{sign}{formatBRL(movement.amount)}</span>;
}

export function Movements() {
  const [search, setSearch] = useState('');
  const [selectedAccount, setSelectedAccount] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activeTab, setActiveTab] = useState<MovementType>('all');

  const [showTransferForm, setShowTransferForm] = useState(false);
  const [editingTransfer, setEditingTransfer] = useState<Transfer | null>(null);
  const [deletingTransfer, setDeletingTransfer] = useState<Transfer | null>(null);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);

  const dateRange = startDate && endDate ? { start: startDate, end: endDate } : undefined;

  const { data: entries } = useEntries({
    search: search || undefined,
    accountId: selectedAccount || undefined,
    dateRange,
  });
  const { data: expenses } = useExpenses({
    search: search || undefined,
    accountId: selectedAccount || undefined,
    dateRange,
  });
  const { data: transfers } = useTransfers({
    accountId: selectedAccount || undefined,
    dateRange,
  });
  const { data: accounts } = useAccounts();
  const { data: allCategories } = useCategories();
  const deleteTransfer = useDeleteTransfer();

  const activeAccounts = accounts?.filter(a => a.isActive) || [];

  const allMovements: Movement[] = React.useMemo(() => {
    const movements: Movement[] = [
      ...(entries || []).map(e => ({ ...e, type: 'entry' as const, categoryName: e.category?.name, accountName: e.account?.name })),
      ...(expenses || []).map(e => ({ ...e, type: 'expense' as const, categoryName: e.category?.name, accountName: e.account?.name })),
      ...(transfers || []).map(t => ({
        ...t,
        type: 'transfer' as const,
        description: `Transferência: ${t.fromAccount?.name || 'Conta'} → ${t.toAccount?.name || 'Conta'}`,
        categoryName: 'Transferência',
        accountName: t.fromAccount?.name,
        amount: t.amount,
      })),
    ];
    return movements.sort((a, b) => {
      const byDate = new Date(b.date).getTime() - new Date(a.date).getTime();
      if (byDate !== 0) return byDate;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [entries, expenses, transfers]);

  const filteredMovements = allMovements.filter(m => activeTab === 'all' || m.type === activeTab);

  const totals = React.useMemo(() => ({
    entrada: allMovements.filter(m => m.type === 'entry').reduce((s, m) => s + m.amount, 0),
    despesa: allMovements.filter(m => m.type === 'expense').reduce((s, m) => s + m.amount, 0),
    transferencias: allMovements.filter(m => m.type === 'transfer').length,
  }), [allMovements]);

  const handleExport = () => {
    downloadCsv('movimentacoes.csv', [
      ['Data', 'Tipo', 'Descrição', 'Categoria', 'Forma', 'Conta', 'Valor (R$)'],
      ...filteredMovements.map(m => [
        m.date,
        movementTypeLabel(m.type),
        movementDescription(m),
        m.categoryName || '',
        m.type === 'transfer' ? '' : paymentLabel('paymentMethod' in m ? m.paymentMethod : undefined),
        m.accountName || '',
        (m.amount / 100).toFixed(2).replace('.', ','),
      ]),
    ]);
  };

  const handleOpenCreateTransfer = () => {
    setEditingTransfer(null);
    setShowTransferForm(true);
  };

  const handleOpenEditTransfer = (transfer: Transfer) => {
    setEditingTransfer(transfer);
    setShowTransferForm(true);
  };

  const handleOpenDeleteTransfer = (transfer: Transfer) => {
    setDeletingTransfer(transfer);
  };

  const handleCloseTransferForm = () => {
    setShowTransferForm(false);
    setEditingTransfer(null);
  };

  const handleConfirmDeleteTransfer = async () => {
    if (deletingTransfer) {
      await deleteTransfer.mutateAsync(deletingTransfer.id);
      setDeletingTransfer(null);
    }
  };

  const handleEditMovement = (movement: Movement) => {
    if (movement.type === 'transfer') {
      handleOpenEditTransfer(movement as Transfer);
    } else if (movement.type === 'entry') {
      setEditingEntry(movement as Entry);
    } else {
      setEditingExpense(movement as Expense);
    }
  };

  const hasFilters = Boolean(search || selectedAccount || startDate || endDate);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Caixa"
        title="Movimentações"
        description="Histórico completo de todas as operações financeiras"
        actions={
          <Button variant="outline" onClick={handleOpenCreateTransfer}>
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            Nova transferência
          </Button>
        }
      />

      {/* Resumo do período filtrado */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-text-secondary">Entradas no período</p>
            <p className="mt-1 font-display text-xl font-bold text-success">+{formatBRL(totals.entrada)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-text-secondary">Despesas no período</p>
            <p className="mt-1 font-display text-xl font-bold text-danger">-{formatBRL(totals.despesa)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-text-secondary">Transferências</p>
            <p className="mt-1 font-display text-xl font-bold text-text-primary">{totals.transferencias} lançamento(s)</p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <Card>
        <CardContent className="pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              label="Buscar"
              placeholder="Descrição…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="lg:col-span-2"
            />
            <Select
              label="Conta"
              options={[{ value: '', label: 'Todas' }, ...activeAccounts.map(a => ({ value: a.id, label: a.name }))]}
              value={selectedAccount}
              onChange={e => setSelectedAccount(e.target.value)}
            />
            <DatePicker label="De" value={startDate} onChange={e => setStartDate(e.target.value)} />
            <DatePicker label="Até" value={endDate} onChange={e => setEndDate(e.target.value)} />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-text-secondary" role="status" aria-live="polite">
              {filteredMovements.length} lançamento(s) · entradas{' '}
              <strong className="text-success">+{formatBRL(filteredMovements.filter(m => m.type === 'entry').reduce((s, m) => s + m.amount, 0))}</strong> · despesas{' '}
              <strong className="text-danger">-{formatBRL(filteredMovements.filter(m => m.type === 'expense').reduce((s, m) => s + m.amount, 0))}</strong>
            </p>
            <div className="flex items-center gap-2">
              {hasFilters && (
                <Button type="button" variant="ghost" size="sm" onClick={() => { setSearch(''); setSelectedAccount(''); setStartDate(''); setEndDate(''); }}>
                  Limpar filtros
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={handleExport} disabled={filteredMovements.length === 0}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Exportar CSV
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Abas + tabela */}
      <Tabs value={activeTab} onValueChange={v => setActiveTab(v as MovementType)} className="w-full">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="all">Todas</TabsTrigger>
          <TabsTrigger value="entry">Entradas</TabsTrigger>
          <TabsTrigger value="expense">Despesas</TabsTrigger>
          <TabsTrigger value="transfer">Transferências</TabsTrigger>
        </TabsList>

        <TabsContent value="all">
          <MovementTable movements={filteredMovements} onEdit={handleEditMovement} onDeleteTransfer={handleOpenDeleteTransfer} />
        </TabsContent>
        <TabsContent value="entry">
          <MovementTable movements={filteredMovements.filter(m => m.type === 'entry')} onEdit={handleEditMovement} onDeleteTransfer={handleOpenDeleteTransfer} />
        </TabsContent>
        <TabsContent value="expense">
          <MovementTable movements={filteredMovements.filter(m => m.type === 'expense')} onEdit={handleEditMovement} onDeleteTransfer={handleOpenDeleteTransfer} />
        </TabsContent>
        <TabsContent value="transfer">
          <MovementTable movements={filteredMovements.filter(m => m.type === 'transfer')} onEdit={handleEditMovement} onDeleteTransfer={handleOpenDeleteTransfer} />
        </TabsContent>
      </Tabs>

      {/* Transferência */}
      <Modal
        open={showTransferForm}
        onOpenChange={setShowTransferForm}
        title={editingTransfer ? 'Editar transferência' : 'Nova transferência'}
        description="Mova dinheiro entre contas do grêmio."
        size="lg"
      >
        <TransferForm
          initialData={editingTransfer || undefined}
          accounts={activeAccounts}
          onSuccess={handleCloseTransferForm}
          onCancel={handleCloseTransferForm}
        />
      </Modal>

      {/* Excluir transferência */}
      <Modal
        open={!!deletingTransfer}
        onOpenChange={() => setDeletingTransfer(null)}
        title="Excluir transferência?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-text-secondary">
            Tem certeza que deseja excluir a transferência de{' '}
            <strong className="text-text-primary">{formatBRL(deletingTransfer?.amount || 0)}</strong>? Os saldos das duas contas serão atualizados.
          </p>
          <p className="text-sm text-text-muted">Esta ação fica registrada na auditoria.</p>
          <div className="flex justify-end gap-3 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setDeletingTransfer(null)}>Cancelar</Button>
            <Button variant="danger" onClick={handleConfirmDeleteTransfer} loading={deleteTransfer.isPending}>
              Excluir
            </Button>
          </div>
        </div>
      </Modal>

      {/* Editar entrada a partir daqui */}
      <Modal
        open={!!editingEntry}
        onOpenChange={open => { if (!open) setEditingEntry(null); }}
        title="Editar entrada"
        description="Atualize os dados do recebimento."
        size="lg"
      >
        {editingEntry && (
          <EntryForm
            initialData={editingEntry}
            categories={allCategories || []}
            accounts={activeAccounts}
            onSuccess={() => setEditingEntry(null)}
            onCancel={() => setEditingEntry(null)}
          />
        )}
      </Modal>

      {/* Editar despesa a partir daqui */}
      <Modal
        open={!!editingExpense}
        onOpenChange={open => { if (!open) setEditingExpense(null); }}
        title="Editar despesa"
        description="Atualize os dados do gasto."
        size="lg"
      >
        {editingExpense && (
          <ExpenseForm
            initialData={editingExpense}
            categories={allCategories || []}
            accounts={activeAccounts}
            onSuccess={() => setEditingExpense(null)}
            onCancel={() => setEditingExpense(null)}
          />
        )}
      </Modal>
    </div>
  );
}

interface MovementTableProps {
  movements: Movement[];
  onEdit: (movement: Movement) => void;
  onDeleteTransfer: (transfer: Transfer) => void;
}

function MovementTable({ movements, onEdit, onDeleteTransfer }: MovementTableProps) {
  return (
    <Card>
      <CardContent className="p-0 sm:p-0">
        <ScrollArea className="h-[520px]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead>Categoria</TableHead>
                <TableHead>Forma</TableHead>
                <TableHead>Conta</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead className="sticky right-0 z-10 w-24 bg-surface-1 text-right shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movements.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-4">
                    <div className="empty-state">
                      <SearchX className="empty-state-icon" aria-hidden="true" />
                      <p className="empty-state-title">Nenhuma movimentação encontrada</p>
                      <p className="empty-state-desc">Ajuste os filtros ou escolha outra aba.</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                movements.map(m => (
                  <TableRow key={`${m.type}-${m.id}`}>
                    <TableCell className="whitespace-nowrap text-text-secondary">{formatDateBR(m.date)}</TableCell>
                    <TableCell className="font-medium text-text-primary">{movementDescription(m)}</TableCell>
                    <TableCell>
                      <Badge variant={m.type === 'entry' ? 'success' : m.type === 'expense' ? 'danger' : 'warning'}>
                        {m.categoryName || '—'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {m.type === 'transfer' ? '—' : paymentLabel('paymentMethod' in m ? m.paymentMethod : undefined)}
                    </TableCell>
                    <TableCell className="text-text-secondary">{m.accountName || '—'}</TableCell>
                    <TableCell><TypeBadge type={m.type} /></TableCell>
                    <TableCell className="text-right"><SignedAmount movement={m} /></TableCell>
                    <TableCell className="sticky right-0 z-10 bg-surface-1 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" onClick={() => onEdit(m)} aria-label={`Editar ${movementDescription(m)}`} title="Editar">
                          <Edit className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        {m.type === 'transfer' && (
                          <Button variant="ghost" size="icon" onClick={() => onDeleteTransfer(m as Transfer)} aria-label="Excluir transferência" title="Excluir" className="text-danger hover:text-danger">
                            <Trash className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
