// ===== AUDIT PAGE =====
import * as React from 'react';
import { useState } from 'react';
import { Download, Eye, AlertCircle, Trash2, Edit, Plus, RotateCcw, ArrowLeftRight, ShieldCheck } from 'lucide-react';
import { Button, Input, Select, Badge, Card, CardContent, Table, TableHeader, TableBody, TableRow, TableCell, TableHead, ScrollArea, Modal, DatePicker } from '../components/ui';
import { PageHeader } from '../components/layout';
import { db } from '../db';
import { downloadCsv } from '../lib/export';
import type { AuditLog, User } from '../types';

type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'TRANSFER';

const ACTION_LABELS: Record<AuditAction, string> = {
  CREATE: 'Criação',
  UPDATE: 'Atualização',
  DELETE: 'Exclusão',
  RESTORE: 'Restauração',
  TRANSFER: 'Transferência',
};

const ACTION_ICONS: Record<AuditAction, React.ComponentType<{ className?: string }>> = {
  CREATE: Plus,
  UPDATE: Edit,
  DELETE: Trash2,
  RESTORE: RotateCcw,
  TRANSFER: ArrowLeftRight,
};

const ACTION_COLORS: Record<AuditAction, 'success' | 'info' | 'danger' | 'warning' | 'gray'> = {
  CREATE: 'success',
  UPDATE: 'info',
  DELETE: 'danger',
  RESTORE: 'warning',
  TRANSFER: 'gray',
};

const ENTITY_LABELS: Record<string, string> = {
  ENTRY: 'Entrada',
  EXPENSE: 'Despesa',
  TRANSFER: 'Transferência',
  MEMBER: 'Integrante',
  MEMBER_PAYMENT: 'Pagamento de integrante',
  ACCOUNT: 'Conta',
  CATEGORY: 'Categoria',
  USER: 'Usuário',
};

function getActionBadge(action: AuditAction) {
  const Icon = ACTION_ICONS[action] || AlertCircle;
  return (
    <Badge variant={ACTION_COLORS[action] || 'gray'} className="gap-1">
      <Icon className="h-3 w-3" aria-hidden="true" />
      {ACTION_LABELS[action] || action}
    </Badge>
  );
}

function getEntityBadge(entityType: string) {
  return <Badge variant="gray">{ENTITY_LABELS[entityType] || entityType}</Badge>;
}

export function Audit() {
  const [search, setSearch] = useState('');
  const [selectedAction, setSelectedAction] = useState<AuditAction | ''>('');
  const [selectedEntity, setSelectedEntity] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadLogs = React.useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      let query = db.auditLogs.orderBy('createdAt').reverse();

      // DatePicker entrega DD/MM/YYYY; converte para ISO antes de filtrar.
      const startIso = startDate && startDate.includes('/') && startDate.length === 10
        ? `${startDate.split('/').reverse().join('-')}T00:00:00.000Z`
        : startDate
          ? `${startDate}T00:00:00.000Z`
          : '';
      const endIso = endDate && endDate.includes('/') && endDate.length === 10
        ? `${endDate.split('/').reverse().join('-')}T23:59:59.999Z`
        : endDate
          ? `${endDate}T23:59:59.999Z`
          : '';

      if (startIso) {
        query = query.filter(l => l.createdAt >= startIso);
      }
      if (endIso) {
        query = query.filter(l => l.createdAt <= endIso);
      }
      if (selectedAction) {
        query = query.filter(l => l.action === selectedAction);
      }
      if (selectedEntity) {
        query = query.filter(l => l.entityType === selectedEntity);
      }
      if (search) {
        const s = search.toLowerCase();
        query = query.filter(l =>
          l.entityId.toLowerCase().includes(s) ||
          l.userId.toLowerCase().includes(s) ||
          (l.reason?.toLowerCase().includes(s))
        );
      }

      const result = await query.limit(500).toArray();
      setLogs(result);
    } catch (error) {
      console.error('Erro ao carregar auditoria:', error);
      setLoadError('Não foi possível carregar os registros. Tente novamente.');
    } finally {
      setIsLoading(false);
    }
  }, [search, selectedAction, selectedEntity, startDate, endDate]);

  const loadUsers = React.useCallback(async () => {
    const userList = await db.users.toArray();
    setUsers(userList);
  }, []);

  React.useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  React.useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const getUserName = (userId: string) => {
    return users.find(u => u.id === userId)?.name || userId;
  };

  const exportCsv = () => {
    downloadCsv(`auditoria-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Data/Hora', 'Ação', 'Entidade', 'ID', 'Usuário', 'Motivo'],
      ...logs.map(log => [
        log.createdAt,
        ACTION_LABELS[log.action as AuditAction] || log.action,
        ENTITY_LABELS[log.entityType] || log.entityType,
        log.entityId,
        getUserName(log.userId),
        log.reason || '',
      ]),
    ]);
  };

  const hasFilters = Boolean(search || selectedAction || selectedEntity || startDate || endDate);
  const clearFilters = () => {
    setSearch('');
    setSelectedAction('');
    setSelectedEntity('');
    setStartDate('');
    setEndDate('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sistema"
        title="Auditoria"
        description="Histórico imutável de todas as alterações financeiras"
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={logs.length === 0}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Exportar CSV
          </Button>
        }
      />

      {/* Filtros */}
      <Card>
        <CardContent className="pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              label="Buscar"
              placeholder="ID, usuário ou motivo…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="lg:col-span-2"
            />
            <Select
              label="Ação"
              options={[
                { value: '', label: 'Todas' },
                { value: 'CREATE', label: 'Criação' },
                { value: 'UPDATE', label: 'Atualização' },
                { value: 'DELETE', label: 'Exclusão' },
                { value: 'RESTORE', label: 'Restauração' },
                { value: 'TRANSFER', label: 'Transferência' },
              ]}
              value={selectedAction}
              onChange={e => setSelectedAction(e.target.value as AuditAction | '')}
            />
            <Select
              label="Entidade"
              options={[
                { value: '', label: 'Todas' },
                { value: 'ENTRY', label: 'Entrada' },
                { value: 'EXPENSE', label: 'Despesa' },
                { value: 'TRANSFER', label: 'Transferência' },
                { value: 'MEMBER', label: 'Integrante' },
                { value: 'MEMBER_PAYMENT', label: 'Pagamento de integrante' },
                { value: 'ACCOUNT', label: 'Conta' },
                { value: 'CATEGORY', label: 'Categoria' },
                { value: 'USER', label: 'Usuário' },
                { value: 'FIXED_EXPENSE', label: 'Despesa fixa' },
              ]}
              value={selectedEntity}
              onChange={e => setSelectedEntity(e.target.value)}
            />
            <DatePicker label="Data inicial" value={startDate} onChange={e => setStartDate(e.target.value)} />
            <DatePicker label="Data final" value={endDate} onChange={e => setEndDate(e.target.value)} />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-text-secondary" role="status" aria-live="polite">
              {logs.length} registro(s) · mostrando os mais recentes (limite 500)
            </p>
            {hasFilters && (
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                Limpar filtros
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Tabela */}
      <Card>
        <CardContent className="p-0 sm:p-0">
          {isLoading ? (
            <div className="space-y-2 p-5" aria-busy="true" aria-label="Carregando auditoria">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-surface-2" />
              ))}
            </div>
          ) : loadError ? (
            <div className="empty-state" role="alert">
              <AlertCircle className="empty-state-icon text-danger" aria-hidden="true" />
              <p className="empty-state-title">Erro ao carregar</p>
              <p className="empty-state-desc">{loadError}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void loadLogs()}>
                Tentar novamente
              </Button>
            </div>
          ) : (
            <ScrollArea className="h-[520px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data/Hora</TableHead>
                    <TableHead>Ação</TableHead>
                    <TableHead>Entidade</TableHead>
                    <TableHead>ID</TableHead>
                    <TableHead>Usuário</TableHead>
                    <TableHead>Motivo</TableHead>
                    <TableHead className="sticky right-0 z-10 w-16 bg-surface-1 text-right shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">Detalhes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-4">
                        <div className="empty-state">
                          <ShieldCheck className="empty-state-icon" aria-hidden="true" />
                          <p className="empty-state-title">Nenhum registro encontrado</p>
                          <p className="empty-state-desc">
                            {hasFilters
                              ? 'Ajuste os filtros para ver outros registros.'
                              : 'Toda alteração financeira será registrada aqui.'}
                          </p>
                          {hasFilters && (
                            <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                              Limpar filtros
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    logs.map(log => (
                      <TableRow key={log.id}>
                        <TableCell className="whitespace-nowrap text-text-secondary">
                          {new Date(log.createdAt).toLocaleString('pt-BR')}
                        </TableCell>
                        <TableCell>{getActionBadge(log.action)}</TableCell>
                        <TableCell>{getEntityBadge(log.entityType)}</TableCell>
                        <TableCell className="font-mono text-sm text-text-secondary">
                          <span title={log.entityId}>{log.entityId.slice(0, 8)}…</span>
                        </TableCell>
                        <TableCell className="text-text-secondary">{getUserName(log.userId)}</TableCell>
                        <TableCell className="max-w-xs truncate text-text-muted">{log.reason || '—'}</TableCell>
                        <TableCell className="sticky right-0 z-10 bg-surface-1 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">
                          <Button variant="ghost" size="icon" onClick={() => setSelectedLog(log)} aria-label="Ver detalhes do registro" title="Ver detalhes">
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </Button>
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

      {/* Detalhes */}
      <Modal
        open={!!selectedLog}
        onOpenChange={() => setSelectedLog(null)}
        title="Detalhes do registro"
        size="lg"
      >
        {selectedLog && <AuditDetailView log={selectedLog} users={users} onClose={() => setSelectedLog(null)} />}
      </Modal>
    </div>
  );
}

interface AuditDetailViewProps {
  log: AuditLog;
  users: User[];
  onClose: () => void;
}

function AuditDetailView({ log, users, onClose }: AuditDetailViewProps) {
  const user = users.find(u => u.id === log.userId);

  const formatJson = (data: Record<string, unknown> | undefined) => {
    if (!data) return '—';
    return JSON.stringify(data, null, 2);
  };

  const fields: { label: string; value: React.ReactNode }[] = [
    { label: 'ID do registro', value: <span className="break-all font-mono text-sm">{log.id}</span> },
    { label: 'Data/Hora', value: new Date(log.createdAt).toLocaleString('pt-BR') },
    { label: 'Ação', value: getActionBadge(log.action) },
    { label: 'Entidade', value: getEntityBadge(log.entityType) },
    { label: 'ID da entidade', value: <span className="break-all font-mono text-sm">{log.entityId}</span> },
    { label: 'Usuário', value: user?.name || log.userId },
    { label: 'IP', value: log.ipAddress || '—' },
    { label: 'User agent', value: <span className="break-all text-xs text-text-muted">{log.userAgent || '—'}</span> },
  ];

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {fields.map(field => (
          <div key={field.label}>
            <dt className="text-sm font-medium text-text-secondary">{field.label}</dt>
            <dd className="mt-1 text-text-primary">{field.value}</dd>
          </div>
        ))}
      </dl>

      {log.reason && (
        <div>
          <p className="mb-2 text-sm font-medium text-text-secondary">Motivo</p>
          <p className="text-sm text-text-secondary">{log.reason}</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <p className="mb-2 text-sm font-medium text-text-secondary">Dados anteriores</p>
          <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-primary p-4 text-xs text-text-secondary">{formatJson(log.oldData)}</pre>
        </div>
        <div className="min-w-0">
          <p className="mb-2 text-sm font-medium text-text-secondary">Dados novos</p>
          <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-primary p-4 text-xs text-text-secondary">{formatJson(log.newData)}</pre>
        </div>
      </div>

      <div className="flex justify-end border-t border-border pt-4">
        <Button variant="primary" onClick={onClose}>
          Fechar
        </Button>
      </div>
    </div>
  );
}
