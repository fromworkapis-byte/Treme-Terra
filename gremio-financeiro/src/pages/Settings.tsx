// ===== SETTINGS PAGE =====
import * as React from 'react';
import { useState } from 'react';
import { Download, Upload, Trash2, Shield, Database, Building, Palette, Globe, Plus, Edit, AlertCircle, QrCode, CheckCircle2 } from 'lucide-react';
import { Button, Input, Card, CardContent, CardHeader, CardTitle, CardDescription, Switch, Tabs, TabsList, TabsTrigger, TabsContent, Modal, Badge, Table, TableHeader, TableBody, TableHead, TableRow, TableCell, ScrollArea } from '../components/ui';
import { PageHeader } from '../components/layout';
import { db, exportBackup, importBackup, formatBRL } from '../db';
import { getGroup, isGroupId } from '../lib/groups';
import { useParams } from 'react-router-dom';
import { useAccounts, useDeleteAccount } from '../hooks/useFinancialData';
import { useCategories, useDeleteCategory } from '../hooks/useFinancialData';
import { useMembers, useDeleteMember } from '../hooks/useFinancialData';
import { AccountForm, CategoryForm, MemberForm, BillingSettingsForm } from '../components/forms';
import type { Account, Category, Member } from '../types';
import { militaryRankLabel } from '../types';

type FormType = 'account' | 'category' | 'member';

const TYPE_TITLES: Record<FormType, { singular: string; edit: string; create: string }> = {
  account: { singular: 'Conta', edit: 'Editar conta', create: 'Nova conta' },
  category: { singular: 'Categoria', edit: 'Editar categoria', create: 'Nova categoria' },
  member: { singular: 'Integrante', edit: 'Editar integrante', create: 'Novo integrante' },
};

export function Settings() {
  const [activeTab, setActiveTab] = useState<string>('general');
  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState<Account | Category | Member | null>(null);
  const [formType, setFormType] = useState<FormType>('account');
  const [deletingItem, setDeletingItem] = useState<{ type: FormType; id: string; name: string } | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [generalMessage, setGeneralMessage] = useState('');
  const [savingGeneral, setSavingGeneral] = useState(false);
  const params = useParams();
  const group = getGroup(isGroupId(params.groupId) ? params.groupId : 'cabos_soldados');
  const [generalSettings, setGeneralSettings] = useState({
    unitName: group.unitName,
    unitShortName: group.unitShortName,
  });

  React.useEffect(() => {
    Promise.all([db.settings.get('unitName'), db.settings.get('unitShortName')]).then(([name, shortName]) => {
      setGeneralSettings({
        unitName: typeof name?.value === 'string' ? name.value : group.unitName,
        unitShortName: typeof shortName?.value === 'string' ? shortName.value : group.unitShortName,
      });
    }).catch(() => {});
  }, [group]);

  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: members } = useMembers();
  const deleteAccount = useDeleteAccount();
  const deleteCategory = useDeleteCategory();
  const deleteMember = useDeleteMember();

  const handleOpenCreate = (type: FormType) => {
    setFormType(type);
    setEditingItem(null);
    setShowForm(true);
  };

  const handleOpenEdit = (item: Account | Category | Member, type: FormType) => {
    setFormType(type);
    setEditingItem(item);
    setShowForm(true);
  };

  const handleOpenDelete = (item: { type: FormType; id: string; name: string }) => {
    setDeleteError('');
    setDeletingItem(item);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingItem(null);
  };

  const handleCloseDelete = () => {
    setDeletingItem(null);
    setDeleteError('');
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setDeleteError('');
    try {
      switch (deletingItem.type) {
        case 'account':
          await deleteAccount.mutateAsync(deletingItem.id);
          break;
        case 'category':
          await deleteCategory.mutateAsync(deletingItem.id);
          break;
        case 'member':
          await deleteMember.mutateAsync(deletingItem.id);
          break;
      }
      handleCloseDelete();
    } catch {
      setDeleteError('Não foi possível excluir. Verifique se há lançamentos vinculados e tente novamente.');
    }
  };

  const handleFormSuccess = () => {
    handleCloseForm();
  };

  const handleSaveGeneral = async () => {
    setGeneralMessage('');
    setSavingGeneral(true);
    try {
      const now = new Date().toISOString();
      await Promise.all([
        db.settings.put({ key: 'unitName', value: generalSettings.unitName as unknown as Record<string, unknown>, description: 'Nome da unidade', updatedAt: now }),
        db.settings.put({ key: 'unitShortName', value: generalSettings.unitShortName as unknown as Record<string, unknown>, description: 'Nome abreviado', updatedAt: now }),
      ]);
      setGeneralMessage('Configurações gerais salvas.');
    } catch {
      setGeneralMessage('Não foi possível salvar. Tente novamente.');
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleExportBackup = async () => {
    const data = await exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gremio-backup-${group.id}-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreError('');
    setConfirmRestore(false);
    if (e.target.files?.[0]) {
      setRestoreFile(e.target.files[0]);
    } else {
      setRestoreFile(null);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreFile) return;
    setRestoreError('');
    setRestoring(true);
    try {
      const text = await restoreFile.text();
      const data = JSON.parse(text);
      await importBackup(data);
      window.location.reload();
    } catch {
      setRestoreError('Arquivo inválido. Selecione um backup JSON gerado por este sistema.');
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sistema"
        title="Configurações"
        description="Configure categorias, cobrança, backup e preferências"
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2 gap-1 md:grid-cols-6">
          <TabsTrigger value="general"><Globe className="h-4 w-4" aria-hidden="true" /> Geral</TabsTrigger>
          <TabsTrigger value="accounts"><Building className="h-4 w-4" aria-hidden="true" /> Contas</TabsTrigger>
          <TabsTrigger value="categories"><Palette className="h-4 w-4" aria-hidden="true" /> Categorias</TabsTrigger>
          <TabsTrigger value="billing"><QrCode className="h-4 w-4" aria-hidden="true" /> Cobrança</TabsTrigger>
          <TabsTrigger value="members"><Shield className="h-4 w-4" aria-hidden="true" /> Efetivo</TabsTrigger>
          <TabsTrigger value="backup"><Database className="h-4 w-4" aria-hidden="true" /> Backup</TabsTrigger>
        </TabsList>

        {/* Geral */}
        <TabsContent value="general">
          <Card>
            <CardHeader>
              <CardTitle>Configurações gerais</CardTitle>
              <CardDescription>Informações básicas da unidade</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Input
                  label="Nome da unidade"
                  value={generalSettings.unitName}
                  onChange={event => setGeneralSettings(current => ({ ...current, unitName: event.target.value }))}
                />
                <Input
                  label="Nome abreviado"
                  value={generalSettings.unitShortName}
                  onChange={event => setGeneralSettings(current => ({ ...current, unitShortName: event.target.value }))}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-3">
                <div className="rounded-lg border border-border bg-surface-2/40 p-3.5">
                  <p className="font-medium text-text-primary">Moeda</p>
                  <p className="mt-0.5 text-text-secondary">Real brasileiro (BRL)</p>
                </div>
                <div className="rounded-lg border border-border bg-surface-2/40 p-3.5">
                  <p className="font-medium text-text-primary">Formato de data</p>
                  <p className="mt-0.5 text-text-secondary">DD/MM/AAAA</p>
                </div>
                <div className="rounded-lg border border-border bg-surface-2/40 p-3.5">
                  <p className="font-medium text-text-primary">Idioma</p>
                  <p className="mt-0.5 text-text-secondary">Português (Brasil)</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
                <div>
                  <p className="font-medium text-text-primary">Modo escuro</p>
                  <p className="text-sm text-text-muted">Sempre ativado neste sistema, para leitura confortável no quartel à noite.</p>
                </div>
                <Switch checked disabled aria-label="Modo escuro sempre ativado" />
              </div>

              {generalMessage && (
                <p className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2.5 text-sm text-success" role="status">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {generalMessage}
                </p>
              )}

              <div className="flex justify-end border-t border-border pt-4">
                <Button variant="primary" onClick={handleSaveGeneral} loading={savingGeneral}>
                  Salvar configurações gerais
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Contas */}
        <TabsContent value="accounts">
          <SettingsSectionHeader
            title="Contas financeiras"
            description="Gerencie caixas, bancos e chaves PIX"
            actionLabel="Nova conta"
            onAction={() => handleOpenCreate('account')}
          />
          <Card>
            <CardContent className="p-0 sm:p-0">
              <ScrollArea className="max-h-[480px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Conta</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Saldo</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="sticky right-0 z-10 w-24 bg-surface-1 text-right shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(accounts?.length || 0) === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-8 text-center text-text-muted">
                          Nenhuma conta cadastrada.
                        </TableCell>
                      </TableRow>
                    ) : (
                      accounts?.map(account => (
                        <TableRow key={account.id}>
                          <TableCell className="font-medium text-text-primary">{account.name}</TableCell>
                          <TableCell><Badge variant="info">{account.type === 'CASH' ? 'Caixa' : account.type === 'BANK' ? 'Banco' : account.type === 'PIX' ? 'PIX' : 'Outras'}</Badge></TableCell>
                          <TableCell className="font-mono font-medium text-text-primary">{formatBRL(account.balance)}</TableCell>
                          <TableCell>{account.isActive ? <Badge variant="success">Ativa</Badge> : <Badge variant="gray">Inativa</Badge>}</TableCell>
                          <TableCell className="sticky right-0 z-10 bg-surface-1 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="icon" onClick={() => handleOpenEdit(account, 'account')} aria-label={`Editar ${account.name}`} title="Editar"><Edit className="h-4 w-4" aria-hidden="true" /></Button>
                              <Button variant="ghost" size="icon" onClick={() => handleOpenDelete({ type: 'account', id: account.id, name: account.name })} aria-label={`Excluir ${account.name}`} title="Excluir" className="text-danger hover:text-danger"><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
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
        </TabsContent>

        {/* Categorias */}
        <TabsContent value="categories">
          <SettingsSectionHeader
            title="Categorias"
            description="Gerencie categorias de entradas e despesas"
            actionLabel="Nova categoria"
            onAction={() => handleOpenCreate('category')}
          />
          <Card>
            <CardContent className="p-0 sm:p-0">
              <ScrollArea className="max-h-[480px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Cor</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="sticky right-0 z-10 w-24 bg-surface-1 text-right shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(categories?.length || 0) === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-8 text-center text-text-muted">
                          Nenhuma categoria cadastrada.
                        </TableCell>
                      </TableRow>
                    ) : (
                      categories?.map(category => (
                        <TableRow key={category.id}>
                          <TableCell className="font-medium text-text-primary">{category.name}</TableCell>
                          <TableCell>{category.type === 'INCOME' ? <Badge variant="success">Entrada</Badge> : <Badge variant="danger">Despesa</Badge>}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div className="h-6 w-6 shrink-0 rounded-md border border-border" style={{ backgroundColor: category.color || '#64748b' }} aria-hidden="true" />
                              <span className="font-mono text-xs text-text-muted">{category.color || '—'}</span>
                            </div>
                          </TableCell>
                          <TableCell>{category.isActive ? <Badge variant="success">Ativa</Badge> : <Badge variant="gray">Inativa</Badge>}</TableCell>
                          <TableCell className="sticky right-0 z-10 bg-surface-1 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="icon" onClick={() => handleOpenEdit(category, 'category')} aria-label={`Editar ${category.name}`} title="Editar"><Edit className="h-4 w-4" aria-hidden="true" /></Button>
                              <Button variant="ghost" size="icon" onClick={() => handleOpenDelete({ type: 'category', id: category.id, name: category.name })} aria-label={`Excluir ${category.name}`} title="Excluir" className="text-danger hover:text-danger"><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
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
        </TabsContent>

        {/* Cobrança */}
        <TabsContent value="billing">
          <BillingSettingsForm />
        </TabsContent>

        {/* Efetivo */}
        <TabsContent value="members">
          <SettingsSectionHeader
            title="Efetivo"
            description="Gerencie integrantes e suas contribuições"
            actionLabel="Novo integrante"
            onAction={() => handleOpenCreate('member')}
          />
          <Card>
            <CardContent className="p-0 sm:p-0">
              <ScrollArea className="max-h-[480px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Posto/Grad</TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead>Antiguidade</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="sticky right-0 z-10 w-24 bg-surface-1 text-right shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(members?.length || 0) === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-8 text-center text-text-muted">
                          Nenhum integrante cadastrado.
                        </TableCell>
                      </TableRow>
                    ) : (
                      members?.map(member => (
                        <TableRow key={member.id}>
                          <TableCell><Badge variant="info">{militaryRankLabel(member.rank)}</Badge></TableCell>
                          <TableCell className="font-medium text-text-primary">{member.name}</TableCell>
                          <TableCell className="font-mono text-text-secondary">#{member.ordem}</TableCell>
                          <TableCell>{member.status === 'ACTIVE' ? <Badge variant="success">Ativo</Badge> : <Badge variant="gray">Inativo</Badge>}</TableCell>
                          <TableCell className="sticky right-0 z-10 bg-surface-1 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.8)]">
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="icon" onClick={() => handleOpenEdit(member, 'member')} aria-label={`Editar ${member.name}`} title="Editar"><Edit className="h-4 w-4" aria-hidden="true" /></Button>
                              <Button variant="ghost" size="icon" onClick={() => handleOpenDelete({ type: 'member', id: member.id, name: `${militaryRankLabel(member.rank)} ${member.name}` })} aria-label={`Excluir ${member.name}`} title="Excluir" className="text-danger hover:text-danger"><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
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
        </TabsContent>

        {/* Backup */}
        <TabsContent value="backup">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Download className="h-5 w-5 text-info" aria-hidden="true" /> Exportar backup
                </CardTitle>
                <CardDescription>Baixe uma cópia completa de todos os dados do sistema</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border border-border bg-surface-2/40 p-4">
                  <p className="mb-2 text-sm font-medium text-text-secondary">O backup inclui:</p>
                  <ul className="list-inside list-disc space-y-1 text-sm text-text-muted">
                    <li>Integrantes do efetivo</li>
                    <li>Contas financeiras e saldos</li>
                    <li>Categorias de entradas e despesas</li>
                    <li>Todas as entradas, despesas e transferências</li>
                    <li>Pagamentos de contribuições</li>
                    <li>Logs de auditoria completos</li>
                    <li>Configurações do sistema</li>
                  </ul>
                </div>
                <Button variant="primary" onClick={handleExportBackup} className="w-full">
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Gerar e baixar backup
                </Button>
                <p className="text-center text-xs text-text-muted">
                  Arquivo JSON com todos os dados · {new Date().toLocaleDateString('pt-BR')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Upload className="h-5 w-5 text-warning" aria-hidden="true" /> Restaurar backup
                </CardTitle>
                <CardDescription>Importe um arquivo de backup gerado anteriormente</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border border-danger/25 bg-danger/10 p-4">
                  <p className="mb-2 flex items-center gap-2 font-medium text-danger-light">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> Atenção
                  </p>
                  <ul className="list-inside list-disc space-y-1 text-sm text-text-secondary">
                    <li>Esta ação <strong>substituirá todos os dados atuais</strong></li>
                    <li>Faça um backup antes de restaurar</li>
                    <li>O sistema será recarregado após a restauração</li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <label htmlFor="restore-file" className="block text-sm font-medium text-text-secondary">
                    Arquivo de backup (.json)
                  </label>
                  <input
                    id="restore-file"
                    type="file"
                    accept=".json,application/json"
                    onChange={handleRestoreFileChange}
                    className="w-full rounded-lg border border-border bg-primary px-3.5 py-2.5 text-sm text-text-primary file:mr-3 file:rounded-md file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-text-primary focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  {restoreFile && (
                    <p className="truncate text-xs text-text-muted" title={restoreFile.name}>
                      Selecionado: {restoreFile.name}
                    </p>
                  )}
                </div>

                {restoreError && (
                  <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger-light" role="alert">
                    {restoreError}
                  </p>
                )}

                {!confirmRestore ? (
                  <Button variant="danger" onClick={() => setConfirmRestore(true)} disabled={!restoreFile} className="w-full">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    Restaurar backup selecionado
                  </Button>
                ) : (
                  <div className="space-y-3 rounded-lg border border-danger/30 bg-danger/10 p-4" role="alert">
                    <p className="text-sm leading-relaxed text-text-secondary">
                      Confirmar? <strong className="text-text-primary">Todos os dados atuais serão substituídos</strong> pelo arquivo{' '}
                      <strong className="text-text-primary">{restoreFile?.name}</strong>.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="danger" onClick={handleConfirmRestore} loading={restoring}>
                        Sim, restaurar e substituir tudo
                      </Button>
                      <Button variant="outline" onClick={() => setConfirmRestore(false)} disabled={restoring}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* Formulários */}
      <Modal
        open={showForm}
        onOpenChange={setShowForm}
        title={editingItem ? TYPE_TITLES[formType].edit : TYPE_TITLES[formType].create}
        size="lg"
      >
        {formType === 'account' && (
          <AccountForm
            initialData={editingItem as Account | undefined}
            onSuccess={handleFormSuccess}
            onCancel={handleCloseForm}
          />
        )}
        {formType === 'category' && (
          <CategoryForm
            initialData={editingItem as Category | undefined}
            onSuccess={handleFormSuccess}
            onCancel={handleCloseForm}
          />
        )}
        {formType === 'member' && (
          <MemberForm
            initialData={editingItem as Member | undefined}
            onSuccess={handleFormSuccess}
            onCancel={handleCloseForm}
          />
        )}
      </Modal>

      {/* Excluir */}
      <Modal
        open={!!deletingItem}
        onOpenChange={handleCloseDelete}
        title="Excluir?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-text-secondary">
            Tem certeza que deseja excluir <strong className="text-text-primary">{deletingItem?.name}</strong>?
          </p>
          <p className="text-sm text-text-muted">Esta ação será registrada na auditoria.</p>
          {deleteError && (
            <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger-light" role="alert">
              {deleteError}
            </p>
          )}
          <div className="flex justify-end gap-3 border-t border-border pt-4">
            <Button variant="outline" onClick={handleCloseDelete}>Cancelar</Button>
            <Button
              variant="danger"
              onClick={handleConfirmDelete}
              loading={deleteAccount.isPending || deleteCategory.isPending || deleteMember.isPending}
            >
              Excluir
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function SettingsSectionHeader({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-lg font-bold text-text-primary">{title}</h2>
        <p className="text-sm text-text-secondary">{description}</p>
      </div>
      <Button variant="primary" size="sm" onClick={onAction}>
        <Plus className="h-4 w-4" aria-hidden="true" /> {actionLabel}
      </Button>
    </div>
  );
}




