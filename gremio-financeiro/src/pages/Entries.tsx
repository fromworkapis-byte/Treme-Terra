// ===== ENTRIES PAGE =====
import * as React from 'react';
import { useState } from 'react';
import { Plus, Edit, Trash, ArrowDownLeft, X } from 'lucide-react';
import { Button, Input, Select, Badge, Card, CardContent, Table, TableHeader, TableBody, TableRow, TableCell, TableHead, ScrollArea, Modal, DatePicker } from '../components/ui';
import { PageHeader } from '../components/layout';
import { useEntries, useDeleteEntry, useCategories, useAccounts } from '../hooks/useFinancialData';
import { formatBRL, formatDateBR } from '../db';
import { EntryForm } from '../components/forms';
import { PAYMENT_METHODS, type Entry } from '../types';

function paymentLabel(method: string): string {
  return PAYMENT_METHODS.find(m => m.value === method)?.label || method;
}

export function Entries() {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedAccount, setSelectedAccount] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<Entry | null>(null);

  const dateRange = startDate && endDate ? { start: startDate, end: endDate } : undefined;

  const { data: entries, isLoading } = useEntries({
    search: search || undefined,
    categoryId: selectedCategory || undefined,
    accountId: selectedAccount || undefined,
    dateRange,
  });

  const { data: categories } = useCategories('INCOME');
  const { data: accounts } = useAccounts();
  const deleteEntry = useDeleteEntry();

  const incomeCategories = categories?.filter(c => c.type === 'INCOME') || [];
  const activeAccounts = accounts?.filter(a => a.isActive) || [];

  const totalVisible = (entries || []).reduce((sum, entry) => sum + entry.amount, 0);
  const hasFilters = Boolean(search || selectedCategory || selectedAccount || startDate || endDate);

  const clearFilters = () => {
    setSearch('');
    setSelectedCategory('');
    setSelectedAccount('');
    setStartDate('');
    setEndDate('');
  };

  const handleOpenCreate = () => {
    setEditingEntry(null);
    setShowForm(true);
  };

  const handleOpenEdit = (entry: Entry) => {
    setEditingEntry(entry);
    setShowForm(true);
  };

  const handleOpenDelete = (entry: Entry) => {
    setDeletingEntry(entry);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingEntry(null);
  };

  const handleCloseDelete = () => {
    setDeletingEntry(null);
  };

  const handleConfirmDelete = async () => {
    if (deletingEntry) {
      await deleteEntry.mutateAsync(deletingEntry.id);
      handleCloseDelete();
    }
  };

  const handleFormSuccess = () => {
    handleCloseForm();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Caixa"
        title="Entradas"
        description="Registre e gerencie todos os recebimentos do grêmio"
        actions={
          <Button variant="primary" onClick={handleOpenCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nova entrada
          </Button>
        }
      />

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
              label="Categoria"
              options={[{ value: '', label: 'Todas' }, ...incomeCategories.map(c => ({ value: c.id, label: c.name }))]}
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
            />
            <Select
              label="Conta"
              options={[{ value: '', label: 'Todas' }, ...activeAccounts.map(a => ({ value: a.id, label: a.name }))]}
              value={selectedAccount}
              onChange={e => setSelectedAccount(e.target.value)}
            />
            <DatePicker
              label="De"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
            />
            <DatePicker
              label="Até"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-text-secondary" role="status" aria-live="polite">
              <strong className="font-semibold text-success">{formatBRL(totalVisible)}</strong> em {(entries?.length || 0)} lançamento(s)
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
            <div className="space-y-2 p-5" aria-busy="true" aria-label="Carregando entradas">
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
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead className="sticky right-0 z-10 w-24 bg-surface-1 text-right shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(entries?.length || 0) === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-4">
                        <div className="empty-state">
                          <ArrowDownLeft className="empty-state-icon" aria-hidden="true" />
                          <p className="empty-state-title">
                            {hasFilters ? 'Nenhuma entrada com esses filtros' : 'Nenhuma entrada registrada'}
                          </p>
                          <p className="empty-state-desc">
                            {hasFilters
                              ? 'Ajuste a busca ou limpe os filtros para ver os lançamentos.'
                              : 'Quando o grêmio receber um valor, ele aparece aqui.'}
                          </p>
                          {hasFilters ? (
                            <Button type="button" variant="outline" size="sm" onClick={clearFilters}>Limpar filtros</Button>
                          ) : (
                            <Button type="button" variant="primary" size="sm" onClick={handleOpenCreate}>
                              <Plus className="h-4 w-4" aria-hidden="true" /> Nova entrada
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    entries?.map(entry => (
                      <TableRow key={entry.id}>
                        <TableCell className="whitespace-nowrap text-text-secondary">{formatDateBR(entry.date)}</TableCell>
                        <TableCell className="font-medium text-text-primary">{entry.description}</TableCell>
                        <TableCell>
                          <Badge variant="success">{entry.category?.name || '—'}</Badge>
                        </TableCell>
                        <TableCell className="text-text-secondary">{paymentLabel(entry.paymentMethod)}</TableCell>
                        <TableCell className="text-text-secondary">{entry.account?.name || '—'}</TableCell>
                        <TableCell className="text-right font-mono font-semibold text-success">+{formatBRL(entry.amount)}</TableCell>
                        <TableCell className="sticky right-0 z-10 bg-surface-1 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="icon" onClick={() => handleOpenEdit(entry)} aria-label={`Editar ${entry.description}`} title="Editar">
                              <Edit className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => handleOpenDelete(entry)} aria-label={`Excluir ${entry.description}`} title="Excluir" className="text-danger hover:text-danger">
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

      {/* Novo/Editar */}
      <Modal
        open={showForm}
        onOpenChange={setShowForm}
        title={editingEntry ? 'Editar entrada' : 'Nova entrada'}
        description={editingEntry ? 'Atualize os dados do recebimento.' : 'Registre um novo recebimento do grêmio.'}
        size="lg"
      >
        <EntryForm
          initialData={editingEntry || undefined}
          categories={incomeCategories}
          accounts={activeAccounts}
          onSuccess={handleFormSuccess}
          onCancel={handleCloseForm}
        />
      </Modal>

      {/* Excluir */}
      <Modal
        open={!!deletingEntry}
        onOpenChange={handleCloseDelete}
        title="Excluir entrada?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-text-secondary">
            Tem certeza que deseja excluir <strong className="text-text-primary">{deletingEntry?.description}</strong> de{' '}
            <strong className="text-text-primary">{formatBRL(deletingEntry?.amount || 0)}</strong>? O saldo da conta será atualizado.
          </p>
          <p className="text-sm text-text-muted">Esta ação fica registrada na auditoria.</p>
          <div className="flex justify-end gap-3 border-t border-border pt-4">
            <Button variant="outline" onClick={handleCloseDelete}>Cancelar</Button>
            <Button variant="danger" onClick={handleConfirmDelete} loading={deleteEntry.isPending}>
              Excluir
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
