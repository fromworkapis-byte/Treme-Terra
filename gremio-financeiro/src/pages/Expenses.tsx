// ===== EXPENSES PAGE =====
import * as React from 'react';
import { useState } from 'react';
import { Plus, Edit, Trash, ArrowUpRight, X, CalendarClock } from 'lucide-react';
import { Button, Input, Select, Badge, Card, CardContent, CardHeader, CardTitle, Table, TableHeader, TableBody, TableRow, TableCell, TableHead, ScrollArea, Modal, DatePicker } from '../components/ui';
import { PageHeader } from '../components/layout';
import {
  useAccounts, useCategories, useDeleteExpense, useDeleteFixedExpense,
  useExpenses, useFixedExpenses, useGenerateFixedExpenses,
} from '../hooks/useFinancialData';
import { formatBRL, formatDateBR, formatMonthYear } from '../db';
import { ExpenseForm, FixedExpenseForm } from '../components/forms';
import { PAYMENT_METHODS, type Expense, type FixedExpense } from '../types';

function paymentLabel(method: string): string {
  return PAYMENT_METHODS.find(m => m.value === method)?.label || method;
}

export function Expenses() {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedAccount, setSelectedAccount] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null);
  const [showFixedForm, setShowFixedForm] = useState(false);
  const [editingFixed, setEditingFixed] = useState<FixedExpense | null>(null);
  const [deletingFixed, setDeletingFixed] = useState<FixedExpense | null>(null);
  const [fixedMessage, setFixedMessage] = useState('');

  const dateRange = startDate && endDate ? { start: startDate, end: endDate } : undefined;

  const { data: expenses, isLoading } = useExpenses({
    search: search || undefined,
    categoryId: selectedCategory || undefined,
    accountId: selectedAccount || undefined,
    dateRange,
  });

  const { data: categories } = useCategories('EXPENSE');
  const { data: accounts } = useAccounts();
  const deleteExpense = useDeleteExpense();
  const { data: fixedExpenses } = useFixedExpenses();
  const deleteFixedExpense = useDeleteFixedExpense();
  const generateFixed = useGenerateFixedExpenses();

  const expenseCategories = categories?.filter(c => c.type === 'EXPENSE') || [];
  const activeAccounts = accounts?.filter(a => a.isActive) || [];
  const categoryName = (id: string) => categories?.find(category => category.id === id)?.name || '—';
  const accountName = (id: string) => accounts?.find(account => account.id === id)?.name || '—';

  const totalVisible = (expenses || []).reduce((sum, expense) => sum + expense.amount, 0);
  const hasFilters = Boolean(search || selectedCategory || selectedAccount || startDate || endDate);

  const clearFilters = () => {
    setSearch('');
    setSelectedCategory('');
    setSelectedAccount('');
    setStartDate('');
    setEndDate('');
  };

  const handleOpenCreate = () => {
    setEditingExpense(null);
    setShowForm(true);
  };

  const handleOpenEdit = (expense: Expense) => {
    setEditingExpense(expense);
    setShowForm(true);
  };

  const handleOpenDelete = (expense: Expense) => {
    setDeletingExpense(expense);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingExpense(null);
  };

  const handleCloseDelete = () => {
    setDeletingExpense(null);
  };

  const handleConfirmDelete = async () => {
    if (deletingExpense) {
      await deleteExpense.mutateAsync(deletingExpense.id);
      handleCloseDelete();
    }
  };

  const handleFormSuccess = () => {
    handleCloseForm();
  };

  const handleOpenCreateFixed = () => {
    setEditingFixed(null);
    setShowFixedForm(true);
  };

  const handleOpenEditFixed = (item: FixedExpense) => {
    setEditingFixed(item);
    setShowFixedForm(true);
  };

  const handleGenerateFixed = async () => {
    setFixedMessage('');
    try {
      const count = await generateFixed.mutateAsync();
      setFixedMessage(count > 0
        ? `${count} despesa(s) fixa(s) lançada(s) neste mês.`
        : 'Nenhuma despesa fixa nova para lançar neste mês.');
    } catch {
      setFixedMessage('Não foi possível lançar as despesas fixas.');
    }
  };

  const handleConfirmDeleteFixed = async () => {
    if (deletingFixed) {
      await deleteFixedExpense.mutateAsync(deletingFixed.id);
      setDeletingFixed(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Caixa"
        title="Despesas"
        description="Controle todos os gastos e anexe comprovantes"
        actions={
          <Button variant="danger" onClick={handleOpenCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nova despesa
          </Button>
        }
      />

      {/* Despesas fixas mensais */}
      <Card>
        <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-warning" aria-hidden="true" />
              Despesas fixas mensais
            </CardTitle>
            <p className="mt-1 text-sm text-text-secondary">Cadastradas uma vez, são lançadas automaticamente na data escolhida.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={handleGenerateFixed} disabled={generateFixed.isPending} loading={generateFixed.isPending}>
              Lançar mês atual
            </Button>
            <Button variant="danger" size="sm" onClick={handleOpenCreateFixed}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nova despesa fixa
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {fixedMessage && (
            <p className="rounded-lg border border-border bg-surface-2/50 px-3 py-2.5 text-sm text-text-secondary" role="status">
              {fixedMessage}
            </p>
          )}
          {(fixedExpenses || []).length === 0 ? (
            <p className="py-6 text-center text-sm text-text-muted">
              Nenhuma despesa fixa cadastrada. Cadastre aluguel, assinaturas e contas recorrentes aqui.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {(fixedExpenses || []).map(item => (
                <div key={item.id} className="space-y-2 rounded-lg border border-border bg-surface-2/40 p-3.5 transition-colors hover:border-border-hover">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-text-primary" title={item.description}>{item.description}</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-danger">
                        {formatBRL(item.amount)} <span className="font-sans font-normal text-text-muted">· dia {item.day}</span>
                      </p>
                    </div>
                    <Badge variant={item.isActive ? 'success' : 'gray'} className="shrink-0">{item.isActive ? 'Ativa' : 'Inativa'}</Badge>
                  </div>
                  <p className="truncate text-xs text-text-muted">{categoryName(item.categoryId)} · {accountName(item.accountId)}</p>
                  <p className="text-xs text-text-muted">
                    {item.lastGeneratedMonth ? `Último lançamento: ${formatMonthYear(item.lastGeneratedMonth)}` : 'Ainda não lançada'}
                  </p>
                  <div className="flex justify-end gap-1 border-t border-border/60 pt-2">
                    <Button variant="ghost" size="icon" onClick={() => handleOpenEditFixed(item)} aria-label={`Editar ${item.description}`} title="Editar">
                      <Edit className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeletingFixed(item)} aria-label={`Excluir ${item.description}`} title="Excluir" className="text-danger hover:text-danger">
                      <Trash className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filtros */}
      <Card>
        <CardContent className="pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              label="Buscar"
              placeholder="Descrição ou fornecedor…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="lg:col-span-2"
            />
            <Select
              label="Categoria"
              options={[{ value: '', label: 'Todas' }, ...expenseCategories.map(c => ({ value: c.id, label: c.name }))]}
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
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
              <strong className="font-semibold text-danger">-{formatBRL(totalVisible)}</strong> em {(expenses?.length || 0)} lançamento(s)
            </p>
            {hasFilters && (
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                <X className="h-4 w-4" aria-hidden="true" /> Limpar filtros
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Tabela */}
      <Card>
        <CardContent className="p-0 sm:p-0">
          {isLoading ? (
            <div className="space-y-2 p-5" aria-busy="true" aria-label="Carregando despesas">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-surface-2" />
              ))}
            </div>
          ) : (
            <ScrollArea className="h-[520px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Forma</TableHead>
                    <TableHead>Conta</TableHead>
                    <TableHead>Fornecedor</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead className="sticky right-0 z-10 w-24 bg-surface-1 text-right shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(expenses?.length || 0) === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-4">
                        <div className="empty-state">
                          <ArrowUpRight className="empty-state-icon" aria-hidden="true" />
                          <p className="empty-state-title">
                            {hasFilters ? 'Nenhuma despesa com esses filtros' : 'Nenhuma despesa registrada'}
                          </p>
                          <p className="empty-state-desc">
                            {hasFilters
                              ? 'Ajuste a busca ou limpe os filtros para ver os lançamentos.'
                              : 'Registre o primeiro gasto do grêmio.'}
                          </p>
                          {hasFilters ? (
                            <Button type="button" variant="outline" size="sm" onClick={clearFilters}>Limpar filtros</Button>
                          ) : (
                            <Button type="button" variant="danger" size="sm" onClick={handleOpenCreate}>
                              <Plus className="h-4 w-4" aria-hidden="true" /> Nova despesa
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    expenses?.map(expense => (
                      <TableRow key={expense.id}>
                        <TableCell className="whitespace-nowrap text-text-secondary">{formatDateBR(expense.date)}</TableCell>
                        <TableCell className="font-medium text-text-primary">{expense.description}</TableCell>
                        <TableCell>
                          <Badge variant="danger">{expense.category?.name || '—'}</Badge>
                        </TableCell>
                        <TableCell className="text-text-secondary">{paymentLabel(expense.paymentMethod)}</TableCell>
                        <TableCell className="text-text-secondary">{expense.account?.name || '—'}</TableCell>
                        <TableCell className="text-text-secondary">{expense.beneficiary || '—'}</TableCell>
                        <TableCell className="text-right font-mono font-semibold text-danger">-{formatBRL(expense.amount)}</TableCell>
                        <TableCell className="sticky right-0 z-10 bg-surface-1 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="icon" onClick={() => handleOpenEdit(expense)} aria-label={`Editar ${expense.description}`} title="Editar">
                              <Edit className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => handleOpenDelete(expense)} aria-label={`Excluir ${expense.description}`} title="Excluir" className="text-danger hover:text-danger">
                              <Trash className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </ScrollArea>
          )}
        </CardContent>
      </Card>

      {/* Novo/Editar despesa */}
      <Modal
        open={showForm}
        onOpenChange={setShowForm}
        title={editingExpense ? 'Editar despesa' : 'Nova despesa'}
        description={editingExpense ? 'Atualize os dados do gasto.' : 'Registre um novo gasto do grêmio.'}
        size="lg"
      >
        <ExpenseForm
          initialData={editingExpense || undefined}
          categories={expenseCategories}
          accounts={activeAccounts}
          onSuccess={handleFormSuccess}
          onCancel={handleCloseForm}
        />
      </Modal>

      {/* Excluir despesa */}
      <Modal
        open={!!deletingExpense}
        onOpenChange={handleCloseDelete}
        title="Excluir despesa?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-text-secondary">
            Tem certeza que deseja excluir <strong className="text-text-primary">{deletingExpense?.description}</strong> de{' '}
            <strong className="text-text-primary">{formatBRL(deletingExpense?.amount || 0)}</strong>? O saldo da conta será atualizado.
          </p>
          <p className="text-sm text-text-muted">Esta ação fica registrada na auditoria.</p>
          <div className="flex justify-end gap-3 border-t border-border pt-4">
            <Button variant="outline" onClick={handleCloseDelete}>Cancelar</Button>
            <Button variant="danger" onClick={handleConfirmDelete} loading={deleteExpense.isPending}>
              Excluir
            </Button>
          </div>
        </div>
      </Modal>

      {/* Novo/Editar despesa fixa */}
      <Modal
        open={showFixedForm}
        onOpenChange={setShowFixedForm}
        title={editingFixed ? 'Editar despesa fixa' : 'Nova despesa fixa'}
        description="Ela será lançada todo mês no dia escolhido."
        size="lg"
      >
        <FixedExpenseForm
          initialData={editingFixed || undefined}
          categories={expenseCategories}
          accounts={activeAccounts}
          onSuccess={() => { setShowFixedForm(false); setEditingFixed(null); }}
          onCancel={() => { setShowFixedForm(false); setEditingFixed(null); }}
        />
      </Modal>

      {/* Excluir despesa fixa */}
      <Modal
        open={!!deletingFixed}
        onOpenChange={() => setDeletingFixed(null)}
        title="Excluir despesa fixa?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-text-secondary">
            Excluir a despesa fixa <strong className="text-text-primary">{deletingFixed?.description}</strong>?
          </p>
          <p className="text-sm text-text-muted">Os lançamentos já gerados não serão removidos.</p>
          <div className="flex justify-end gap-3 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setDeletingFixed(null)}>Cancelar</Button>
            <Button variant="danger" onClick={handleConfirmDeleteFixed} loading={deleteFixedExpense.isPending}>
              Excluir
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
