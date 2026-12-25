// ===== MEMBERS PAGE =====
import * as React from 'react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Plus, Edit, Trash, Camera, QrCode, CheckCircle2, X, Paperclip,
  ListChecks, GripVertical, Upload, Clipboard, MessageCircle, Users,
} from 'lucide-react';
import {
  Button, Input, Select, Badge, Card, CardContent, Table, TableHeader, TableBody,
  TableRow, TableCell, TableHead, ScrollArea, Modal, Checkbox, DatePicker,
} from '../components/ui';
import { PageHeader } from '../components/layout';
import { MonthNavigator } from '../components/MonthNavigator';
import {
  useMembers, useDeleteMember, useMemberPaymentStatus, useRecordMemberPayment,
  useRecordMemberPaymentsBulk, useDeleteMemberPayment, useReorderMembers,
} from '../hooks/useFinancialData';
import { useMemberDragReorder } from '../hooks/useMemberDragReorder';
import {
  formatBRL, formatDateBR, getCurrentMonthYear, getPreviousMonthYear, getNextMonthYear,
  parseBRL, parseDateBR,
} from '../db';
import { AttachmentList, MemberForm, MemberImportForm, ReceiptPaymentForm } from '../components/forms';
import { buildCharge, buildGroupCharge, getBillingSettings, monthLabel, sendCharge } from '../lib/billing';
import { buildPixQr } from '../lib/pix';
import { CURRENT_USER } from '../lib/currentUser';
import type { Member } from '../types';
import { isAllowedMilitaryRank, militaryRankLabel } from '../types';
import { getAllowedRanks, resolveGroupId } from '../lib/groups';
import { cn } from '../utils/cn';

function amountInput(cents: number) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

/** Posto principal = verde (success), demais = azul (info). */
function rankBadgeVariant(rank: string): 'success' | 'info' {
  return rank === 'CB' || rank === 'SG' ? 'success' : 'info';
}

type PaymentFilter = 'ALL' | 'PAID' | 'PENDING';

export function Members() {
  const params = useParams();
  const groupId = resolveGroupId(params.groupId);
  const allowedRanks = getAllowedRanks(groupId);
  const [search, setSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<'ACTIVE' | 'INACTIVE' | ''>('');
  const [selectedRank, setSelectedRank] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('ALL');
  const [showBulk, setShowBulk] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [deletingMember, setDeletingMember] = useState<Member | null>(null);
  const [undoingMember, setUndoingMember] = useState<{ name: string; paymentId: string } | null>(null);
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthYear());
  const [manualMemberId, setManualMemberId] = useState<string | null>(null);
  const [receiptMemberId, setReceiptMemberId] = useState<string | null>(null);
  const [viewReceiptPaymentId, setViewReceiptPaymentId] = useState<string | null>(null);
  const [qr, setQr] = useState<{ name: string; dataUrl: string; payload: string } | null>(null);
  const [message, setMessage] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [monthlyAmount, setMonthlyAmount] = useState(2000);

  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [bulkAmount, setBulkAmount] = useState(amountInput(2000));
  const [bulkDate, setBulkDate] = useState(formatDateBR(new Date().toISOString().slice(0, 10)));
  const [bulkError, setBulkError] = useState('');
  const [orderError, setOrderError] = useState('');
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);

  React.useEffect(() => {
    getBillingSettings().then(settings => {
      setMonthlyAmount(settings.monthlyAmount);
      setBulkAmount(amountInput(settings.monthlyAmount));
    }).catch(() => {});
  }, []);

  React.useEffect(() => {
    setSelectedPendingIds([]);
    setBulkError('');
  }, [selectedMonth, search, selectedStatus, selectedRank, paymentFilter]);

  const { data: members, isLoading } = useMembers();
  const { data: paymentStatus, isLoading: statusLoading } = useMemberPaymentStatus(selectedMonth);
  const deleteMember = useDeleteMember();
  const deletePayment = useDeleteMemberPayment();
  const bulkRecordPayment = useRecordMemberPaymentsBulk();
  const reorderMembers = useReorderMembers();

  const filteredMembers = React.useMemo(() => {
    const term = search.trim().toLowerCase();
    return (members || []).filter(member => {
      if (selectedStatus && member.status !== selectedStatus) return false;
      if (selectedRank && member.rank !== selectedRank) return false;
      if (term && !`${militaryRankLabel(member.rank)} ${member.name}`.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [members, search, selectedStatus, selectedRank]);

  const rankOptions = React.useMemo(() => {
    const options = allowedRanks.map(rank => ({
      value: rank as string,
      label: militaryRankLabel(rank),
    }));
    const legacyRanks = Array.from(new Set((members || []).map(member => member.rank)))
      .filter(rank => !isAllowedMilitaryRank(rank, allowedRanks));
    for (const rank of legacyRanks) {
      options.push({ value: rank, label: militaryRankLabel(rank) });
    }
    return options;
  }, [members, allowedRanks]);

  const drag = useMemberDragReorder({
    members: members || [],
    visibleMembers: filteredMembers,
    onReorder: orderedIds => {
      setOrderError('');
      reorderMembers.mutate(orderedIds, {
        onError: () => setOrderError('Não foi possível salvar a nova ordem de antiguidade.'),
      });
    },
  });

  const visibleMemberIds = React.useMemo(() => new Set(filteredMembers.map(member => member.id)), [filteredMembers]);
  const visiblePaymentStatuses = React.useMemo(
    () => (paymentStatus || []).filter(status => visibleMemberIds.has(status.member.id)),
    [paymentStatus, visibleMemberIds],
  );
  const filteredPaymentStatuses = React.useMemo(() => {
    if (paymentFilter === 'PAID') return visiblePaymentStatuses.filter(status => status.paid);
    if (paymentFilter === 'PENDING') return visiblePaymentStatuses.filter(status => !status.paid);
    return visiblePaymentStatuses;
  }, [visiblePaymentStatuses, paymentFilter]);
  const pendingStatuses = filteredPaymentStatuses.filter(status => !status.paid);
  const paidCount = (paymentStatus || []).filter(status => status.paid).length;
  const pendingCount = (paymentStatus || []).filter(status => !status.paid).length;
  const collected = (paymentStatus || []).reduce((total, status) => total + status.amount, 0);
  const totalActive = (paymentStatus || []).length;
  const adherence = totalActive > 0 ? Math.round((paidCount / totalActive) * 100) : 0;
  const allPendingSelected = pendingStatuses.length > 0 && selectedPendingIds.length === pendingStatuses.length;
  const activeFilterCount = [search.trim(), selectedStatus, selectedRank, paymentFilter !== 'ALL' ? paymentFilter : ''].filter(Boolean).length;

  const handleGenerateCharge = async () => {
    setMessage('');
    try {
      const settings = await getBillingSettings();
      const { message: chargeText } = buildGroupCharge({
        monthYear: selectedMonth,
        description: settings.chargeDescription,
        amountCents: settings.monthlyAmount,
        customMessage: settings.chargeMessage,
      });
      await navigator.clipboard.writeText(chargeText);
      setMessage(`Cobrança de ${monthLabel(selectedMonth)} copiada. Cole no WhatsApp.`);
    } catch {
      setMessage('Não foi possível copiar a cobrança neste navegador.');
    }
  };

  const handleShowQr = async (member: Member) => {
    setMessage('');
    setCopiedPix(false);
    try {
      const settings = await getBillingSettings();
      const { payload } = buildCharge(member.id, selectedMonth, settings);
      const dataUrl = await buildPixQr(payload);
      setQr({ name: member.name, dataUrl, payload });
    } catch {
      setMessage('Não foi possível gerar o QR Code. Confira a chave PIX em Configurações → Cobrança.');
    }
  };

  const handleSendCharge = async (member: Member) => {
    setMessage('');
    setSendingTo(member.id);
    try {
      const settings = await getBillingSettings();
      const result = await sendCharge(member, selectedMonth, settings);
      setMessage(result.ok
        ? `Cobrança enviada para ${member.name} pelo WhatsApp.`
        : result.error || 'Não foi possível enviar a cobrança.');
    } catch {
      setMessage('Não foi possível enviar a cobrança. Confira a API do WhatsApp em Configurações → Cobrança.');
    } finally {
      setSendingTo(null);
    }
  };

  const handleDelete = async () => {
    if (!deletingMember) return;
    try {
      await deleteMember.mutateAsync(deletingMember.id);
      setDeletingMember(null);
    } catch {
      setMessage('Não foi possível excluir o integrante.');
    }
  };

  const handleConfirmUndo = async () => {
    if (!undoingMember) return;
    try {
      await deletePayment.mutateAsync(undoingMember.paymentId);
      setUndoingMember(null);
    } catch {
      setMessage('Não foi possível estornar o pagamento.');
    }
  };

  const handleBulkPay = async () => {
    setBulkError('');
    if (selectedPendingIds.length === 0) {
      setBulkError('Selecione pelo menos um integrante pendente.');
      return;
    }
    const amountCents = parseBRL(bulkAmount);
    if (amountCents <= 0 || bulkDate.length !== 10) {
      setBulkError('Informe valor e data válidos.');
      return;
    }

    try {
      const paymentIds = await bulkRecordPayment.mutateAsync({
        memberIds: selectedPendingIds,
        monthYear: selectedMonth,
        amount: amountCents,
        date: parseDateBR(bulkDate),
        notes: 'Pagamento registrado em lote',
        recordedById: CURRENT_USER.id,
      });

      setMessage(`${paymentIds.length} pagamento(s) registrado(s) em ${monthLabel(selectedMonth)}.`);
      setSelectedPendingIds([]);
    } catch (error) {
      setBulkError(error instanceof Error ? error.message : 'Não foi possível registrar os pagamentos.');
    }
  };

  const togglePendingId = (memberId: string, checked: boolean) => {
    setSelectedPendingIds(current => checked
      ? Array.from(new Set([...current, memberId]))
      : current.filter(id => id !== memberId));
  };

  const clearFilters = () => {
    setSearch('');
    setSelectedStatus('');
    setSelectedRank('');
    setPaymentFilter('ALL');
    setSelectedPendingIds([]);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pessoas"
        title="Integrantes e mensalidades"
        description={`Acompanhe e registre os pagamentos de ${monthLabel(selectedMonth)}.`}
        actions={
          <>
            <Button variant="outline" onClick={() => setShowImport(true)}>
              <Upload className="h-4 w-4" aria-hidden="true" /> Importar lista
            </Button>
            <Button variant="outline" onClick={handleGenerateCharge}>
              <Clipboard className="h-4 w-4" aria-hidden="true" /> Gerar cobrança
            </Button>
            <Button variant="primary" onClick={() => { setEditingMember(null); setShowForm(true); }}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Novo integrante
            </Button>
          </>
        }
      />

      {message && (
        <div className="animate-fade-in flex items-start gap-2 rounded-lg border border-border bg-surface-2/60 p-3 text-sm text-text-secondary" role="status">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          <span className="flex-1">{message}</span>
          <button type="button" onClick={() => setMessage('')} aria-label="Fechar aviso" className="rounded p-0.5 hover:bg-surface-3">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Resumo do mês */}
      <Card className="animate-fade-in-up">
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <MonthNavigator
              monthYear={selectedMonth}
              onPrevious={() => setSelectedMonth(getPreviousMonthYear(selectedMonth))}
              onNext={() => setSelectedMonth(getNextMonthYear(selectedMonth))}
              label="Mês de referência das mensalidades"
            />
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
              <span className="text-success"><strong>{paidCount}</strong> pagos</span>
              <span className="text-danger"><strong>{pendingCount}</strong> faltam</span>
              <span className="text-text-secondary">Arrecadado: <strong className="text-text-primary">{formatBRL(collected)}</strong></span>
            </div>
          </div>

          <div className="mt-4" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={adherence} aria-label={`Adesão de ${adherence}% em ${monthLabel(selectedMonth)}`}>
            <div className="mb-1.5 flex items-center justify-between text-xs text-text-muted">
              <span>Adesão do mês</span>
              <span className="font-semibold text-text-secondary">{adherence}% · {paidCount} de {totalActive}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <div className="h-full rounded-full bg-success transition-all duration-500" style={{ width: `${adherence}%` }} />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-surface-2/40 p-3.5">
              <p className="font-display text-xl font-bold text-text-primary">{filteredMembers.length}</p>
              <p className="text-xs text-text-muted">Integrantes na lista</p>
            </div>
            <div className="rounded-lg border border-border bg-surface-2/40 p-3.5">
              <p className="font-display text-xl font-bold text-success">{paidCount}</p>
              <p className="text-xs text-text-muted">Pagos no mês</p>
            </div>
            <div className="rounded-lg border border-border bg-surface-2/40 p-3.5">
              <p className="font-display text-xl font-bold text-danger">{pendingCount}</p>
              <p className="text-xs text-text-muted">Faltam pagar</p>
            </div>
            <div className="rounded-lg border border-border bg-surface-2/40 p-3.5">
              <p className="font-display text-xl font-bold text-text-primary">{formatBRL(collected)}</p>
              <p className="text-xs text-text-muted">Total recebido</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Busca, filtros, lote e lista */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <div className="min-w-0 flex-1">
              <Input
                label="Buscar"
                placeholder="Nome ou posto…"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 xl:w-[560px]">
              <Select
                label="Pagamento"
                options={[
                  { value: 'ALL', label: 'Todos' },
                  { value: 'PAID', label: 'Já pagaram' },
                  { value: 'PENDING', label: 'Faltam pagar' },
                ]}
                value={paymentFilter}
                onChange={event => setPaymentFilter(event.target.value as PaymentFilter)}
              />
              <Select
                label="Graduação"
                options={[{ value: '', label: 'Todas' }, ...rankOptions]}
                value={selectedRank}
                onChange={event => setSelectedRank(event.target.value)}
              />
              <Select
                label="Situação"
                options={[{ value: '', label: 'Todos' }, { value: 'ACTIVE', label: 'Ativos' }, { value: 'INACTIVE', label: 'Inativos' }]}
                value={selectedStatus}
                onChange={event => setSelectedStatus(event.target.value as 'ACTIVE' | 'INACTIVE' | '')}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 xl:pb-0.5">
              {activeFilterCount > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                  <X className="h-4 w-4" aria-hidden="true" /> Limpar
                </Button>
              )}
              {!editMode && (
                <Button type="button" variant={showBulk ? 'default' : 'outline'} size="sm" onClick={() => setShowBulk(value => !value)} aria-expanded={showBulk}>
                  <ListChecks className="h-4 w-4" aria-hidden="true" />
                  {showBulk ? 'Fechar lote' : 'Atualizar vários'}
                </Button>
              )}
              <Button
                type="button"
                variant={editMode ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setEditMode(value => !value)}
                aria-pressed={editMode}
              >
                <Edit className="h-4 w-4" aria-hidden="true" />
                {editMode ? 'Concluir' : 'Editar efetivo'}
              </Button>
            </div>
          </div>

          {!editMode && showBulk && (
            <div className="animate-fade-in mt-4 rounded-lg border border-border bg-surface-2/40 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-text-primary">Atualizar vários pagamentos</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedPendingIds(pendingStatuses.map(status => status.member.id))}
                  disabled={pendingStatuses.length === 0}
                >
                  Selecionar pendentes ({pendingStatuses.length})
                </Button>
              </div>
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[180px_180px_auto]">
                <Input
                  label="Valor (R$)"
                  inputMode="decimal"
                  value={bulkAmount}
                  onChange={event => setBulkAmount(event.target.value)}
                />
                <DatePicker label="Data" value={bulkDate} onChange={event => setBulkDate(event.target.value)} />
                <Button type="button" variant="success" onClick={handleBulkPay} loading={bulkRecordPayment.isPending}>
                  Marcar pagos ({selectedPendingIds.length})
                </Button>
              </div>
              {bulkError && <p className="mt-3 text-sm text-danger-light" role="alert">{bulkError}</p>}
            </div>
          )}

          {!editMode && (
            <div className="mt-4">
              {statusLoading ? (
                <div className="space-y-2 py-2" aria-busy="true" aria-label="Carregando integrantes">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-12 animate-pulse rounded-lg bg-surface-2" />
                  ))}
                </div>
              ) : (
                <ScrollArea className="h-[520px]">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <Checkbox
                            checked={allPendingSelected}
                            disabled={pendingStatuses.length === 0}
                            onCheckedChange={checked => setSelectedPendingIds(checked ? pendingStatuses.map(status => status.member.id) : [])}
                            aria-label="Selecionar todos os pendentes visíveis"
                          />
                        </TableHead>
                        <TableHead>Posto/Grad</TableHead>
                        <TableHead>Nome</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Valor / Data</TableHead>
                        <TableHead className="sticky right-0 z-10 bg-surface-1 text-right shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredPaymentStatuses.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="py-4">
                            <div className="empty-state">
                              <Users className="empty-state-icon" aria-hidden="true" />
                              <p className="empty-state-title">
                                {activeFilterCount > 0 ? 'Nenhum integrante com esses filtros' : 'Nenhum integrante ativo'}
                              </p>
                              <p className="empty-state-desc">
                                {activeFilterCount > 0
                                  ? 'Ajuste a busca ou limpe os filtros.'
                                  : 'Cadastre o efetivo para acompanhar as mensalidades.'}
                              </p>
                              {activeFilterCount > 0 ? (
                                <Button type="button" variant="outline" size="sm" onClick={clearFilters}>Limpar filtros</Button>
                              ) : (
                                <Button type="button" variant="primary" size="sm" onClick={() => { setEditingMember(null); setShowForm(true); }}>
                                  <Plus className="h-4 w-4" aria-hidden="true" /> Novo integrante
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredPaymentStatuses.map(status => (
                          <TableRow key={status.member.id} className={cn(status.paid && 'bg-success/[0.04]')}>
                            <TableCell>
                              <Checkbox
                                checked={selectedPendingIds.includes(status.member.id)}
                                disabled={status.paid}
                                onCheckedChange={checked => togglePendingId(status.member.id, checked === true)}
                                aria-label={`Selecionar ${status.member.name} para pagamento em lote`}
                              />
                            </TableCell>
                            <TableCell><Badge variant={rankBadgeVariant(status.member.rank)}>{militaryRankLabel(status.member.rank)}</Badge></TableCell>
                            <TableCell className="font-medium text-text-primary">{status.member.name}</TableCell>
                            <TableCell>
                              {status.paid ? <Badge variant="success">Pago</Badge> : <Badge variant="danger">Falta pagar</Badge>}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-text-secondary">
                              {status.paid ? (
                                <span className="flex items-center gap-2">
                                  {formatBRL(status.amount)} · {formatDateBR(status.date || '')}
                                  {status.hasReceipt && <Paperclip className="h-3.5 w-3.5 text-info" aria-label="Comprovante anexado" />}
                                </span>
                              ) : '—'}
                            </TableCell>
                            <TableCell className="sticky right-0 z-10 bg-surface-1 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">
                              <div className="flex flex-wrap items-center justify-end gap-1">
                                <Button variant="ghost" size="icon" onClick={() => handleShowQr(status.member)} aria-label={`Ver QR PIX de ${status.member.name}`} title="Ver QR PIX">
                                  <QrCode className="h-4 w-4" aria-hidden="true" />
                                </Button>
                                {!status.paid && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleSendCharge(status.member)}
                                    disabled={sendingTo === status.member.id}
                                    aria-label={`Enviar cobrança para ${status.member.name} pelo WhatsApp`}
                                    title="Enviar cobrança pelo WhatsApp"
                                  >
                                    <MessageCircle className={cn('h-4 w-4', sendingTo === status.member.id && 'animate-pulse')} aria-hidden="true" />
                                  </Button>
                                )}
                                {status.hasReceipt && status.paymentId && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => setViewReceiptPaymentId(status.paymentId || null)}
                                    aria-label={`Ver comprovante de ${status.member.name}`}
                                    title="Ver comprovante"
                                  >
                                    <Paperclip className="h-4 w-4 text-info" aria-hidden="true" />
                                  </Button>
                                )}
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setReceiptMemberId(status.member.id)}
                                  aria-label={status.hasReceipt ? `Editar comprovante de ${status.member.name}` : `Anexar comprovante de ${status.member.name}`}
                                  title={status.hasReceipt ? 'Editar comprovante' : 'Anexar comprovante'}
                                >
                                  <Camera className="h-4 w-4 sm:mr-1" aria-hidden="true" />
                                  <span className="hidden sm:inline">{status.hasReceipt ? 'Editar comprovante' : 'Comprovante'}</span>
                                </Button>
                                <Button
                                  variant={status.paid ? 'outline' : 'success'}
                                  size="sm"
                                  onClick={() => status.paid
                                    ? status.paymentId && setUndoingMember({ name: status.member.name, paymentId: status.paymentId })
                                    : setManualMemberId(status.member.id)}
                                >
                                  {status.paid ? 'Estornar' : 'Registrar'}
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
            </div>
          )}

          {editMode && (
            <div className="mt-4">
              <p className="mb-2 text-xs leading-relaxed text-text-muted">
                Arraste pelo ícone <GripVertical className="inline h-3.5 w-3.5 align-text-bottom" aria-hidden="true" /> para mudar a antiguidade.
                Com o ícone focado, use ↑ e ↓.
              </p>
              {orderError && <p className="mb-2 text-sm text-danger-light" role="alert">{orderError}</p>}
              {isLoading ? (
                <div className="space-y-2 py-2" aria-busy="true" aria-label="Carregando efetivo">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-12 animate-pulse rounded-lg bg-surface-2" />
                  ))}
                </div>
              ) : (
                <ScrollArea className="h-[500px]">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-28">Antiguidade</TableHead>
                        <TableHead>Posto/Grad</TableHead>
                        <TableHead>Nome</TableHead>
                        <TableHead>WhatsApp</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="sticky right-0 z-10 bg-surface-1 text-right shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredMembers.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="py-8 text-center text-text-muted">
                            Nenhum integrante encontrado.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredMembers.map(member => (
                          <TableRow
                            key={member.id}
                            {...drag.rowProps(member.id)}
                            className={cn(
                              drag.draggingId === member.id && 'opacity-40',
                              drag.overId === member.id && drag.draggingId !== member.id && 'bg-info/10 ring-1 ring-inset ring-info'
                            )}
                          >
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  className="cursor-grab touch-none rounded p-1 text-text-muted transition-colors hover:bg-surface-2 hover:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
                                  style={{ touchAction: 'none' }}
                                  aria-label={`Arrastar ${member.name} para mudar a antiguidade`}
                                  title="Arrastar para reordenar"
                                  {...drag.handleProps(member.id)}
                                >
                                  <GripVertical className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <span className="font-mono text-xs text-text-secondary">#{member.ordem}</span>
                              </div>
                            </TableCell>
                            <TableCell><Badge variant={rankBadgeVariant(member.rank)}>{militaryRankLabel(member.rank)}</Badge></TableCell>
                            <TableCell className="font-medium text-text-primary">{member.name}</TableCell>
                            <TableCell className={member.phone ? 'text-text-secondary' : 'text-danger'}>
                              {member.phone || 'Não informado'}
                            </TableCell>
                            <TableCell>
                              {member.status === 'ACTIVE' ? <Badge variant="success">Ativo</Badge> : <Badge variant="gray">Inativo</Badge>}
                            </TableCell>
                            <TableCell className="sticky right-0 z-10 bg-surface-1 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">
                              <div className="flex justify-end gap-1">
                                <Button variant="ghost" size="icon" onClick={() => { setEditingMember(member); setShowForm(true); }} aria-label={`Editar ${member.name}`} title="Editar">
                                  <Edit className="h-4 w-4" aria-hidden="true" />
                                </Button>
                                <Button variant="ghost" size="icon" className="text-danger hover:text-danger" onClick={() => setDeletingMember(member)} aria-label={`Excluir ${member.name}`} title="Excluir">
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
            </div>
          )}
        </CardContent>
      </Card>

      <Modal open={showForm} onOpenChange={setShowForm} title={editingMember ? 'Editar integrante' : 'Novo integrante'} size="lg">
        <MemberForm
          initialData={editingMember || undefined}
          onSuccess={() => setShowForm(false)}
          onCancel={() => setShowForm(false)}
        />
      </Modal>

      <Modal open={showImport} onOpenChange={setShowImport} title="Importar lista de integrantes" size="lg">
        <MemberImportForm
          onSuccess={count => setMessage(`${count} integrante(s) cadastrado(s) no efetivo.`)}
          onCancel={() => setShowImport(false)}
        />
      </Modal>

      <Modal open={!!deletingMember} onOpenChange={() => setDeletingMember(null)} title="Excluir integrante?" size="sm">
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-text-secondary">
            Excluir <strong className="text-text-primary">{deletingMember?.name}</strong> do efetivo?
          </p>
          <div className="flex justify-end gap-3 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setDeletingMember(null)}>Cancelar</Button>
            <Button variant="danger" onClick={handleDelete} loading={deleteMember.isPending}>
              Excluir
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!undoingMember} onOpenChange={() => setUndoingMember(null)} title="Estornar pagamento?" size="sm">
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-text-secondary">
            Estornar o pagamento de <strong className="text-text-primary">{undoingMember?.name}</strong> em {monthLabel(selectedMonth)}?
            A entrada correspondente sairá do caixa.
          </p>
          <div className="flex justify-end gap-3 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setUndoingMember(null)}>Cancelar</Button>
            <Button variant="danger" onClick={handleConfirmUndo} loading={deletePayment.isPending}>
              Estornar
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!manualMemberId} onOpenChange={() => setManualMemberId(null)} title="Registrar pagamento" size="md">
        {manualMemberId && (
          <ManualPaymentForm
            member={members?.find(member => member.id === manualMemberId)}
            monthYear={selectedMonth}
            expectedAmountCents={monthlyAmount}
            onCancel={() => setManualMemberId(null)}
          />
        )}
      </Modal>

      <Modal open={!!receiptMemberId} onOpenChange={() => setReceiptMemberId(null)} title="Confirmar pagamento pelo comprovante" size="lg">
        {receiptMemberId && (
          <ReceiptPaymentForm
            members={members || []}
            monthYear={selectedMonth}
            initialMemberId={receiptMemberId}
            paymentId={paymentStatus?.find(status => status.member.id === receiptMemberId)?.paymentId}
            expectedAmountCents={paymentStatus?.find(status => status.member.id === receiptMemberId)?.amount || monthlyAmount}
            onCancel={() => setReceiptMemberId(null)}
          />
        )}
      </Modal>

      <Modal open={!!viewReceiptPaymentId} onOpenChange={() => setViewReceiptPaymentId(null)} title="Comprovante do pagamento" size="xl">
        <AttachmentList entityType="MEMBER_PAYMENT" entityId={viewReceiptPaymentId || undefined} autoView />
      </Modal>

      <Modal open={!!qr} onOpenChange={() => setQr(null)} title={`QR PIX — ${qr?.name || ''}`} description={`Mensalidade de ${monthLabel(selectedMonth)}`} size="sm">
        {qr && (
          <div className="space-y-4 text-center">
            <img src={qr.dataUrl} alt={`QR Code PIX para ${qr.name}`} className="mx-auto h-64 w-64 rounded-lg bg-white p-2" />
            <p className="break-all text-left text-sm text-text-secondary">{qr.payload}</p>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(qr.payload);
                  setCopiedPix(true);
                } catch {
                  setCopiedPix(false);
                }
              }}
            >
              {copiedPix ? 'Código copiado' : 'Copiar código PIX'}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function ManualPaymentForm({ member, monthYear, expectedAmountCents, onCancel }: {
  member?: Member;
  monthYear: string;
  expectedAmountCents: number;
  onCancel: () => void;
}) {
  const recordPayment = useRecordMemberPayment();
  const [amount, setAmount] = useState(amountInput(expectedAmountCents));
  const [date, setDate] = useState(formatDateBR(new Date().toISOString().slice(0, 10)));
  const [error, setError] = useState('');

  const handleConfirm = async () => {
    if (!member) return;
    const amountCents = parseBRL(amount);
    if (amountCents <= 0 || date.length !== 10) {
      setError('Informe valor e data válidos.');
      return;
    }
    setError('');
    try {
      await recordPayment.mutateAsync({
        memberId: member.id,
        monthYear,
        amount: amountCents,
        date: parseDateBR(date),
        recordedById: CURRENT_USER.id,
      });
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível registrar o pagamento.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-surface-2/40 p-3.5">
        <p className="font-medium text-text-primary">{militaryRankLabel(member?.rank || '')} {member?.name}</p>
        <p className="mt-0.5 text-xs text-text-muted">Mês de referência: {monthLabel(monthYear)}</p>
        <p className="mt-1 text-xs text-text-muted">Padrão: {formatBRL(expectedAmountCents)}. Você pode digitar outro valor.</p>
      </div>
      <Input label="Valor pago (R$)" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} />
      <DatePicker label="Data do pagamento" value={date} onChange={event => setDate(event.target.value)} />

      {error && <p className="text-sm text-danger-light" role="alert">{error}</p>}
      <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
        <Button variant="outline" onClick={onCancel}>Cancelar</Button>
        <Button variant="success" onClick={handleConfirm} loading={recordPayment.isPending}>
          Confirmar pagamento
        </Button>
      </div>
    </div>
  );
}
