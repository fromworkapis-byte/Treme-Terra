// ===== DEXIE DATABASE (INDEXEDDB) =====
import Dexie, { type EntityTable } from 'dexie';
import type {
  User,
  Member,
  Account,
  Category,
  Entry,
  Expense,
  Transfer,
  MemberPayment,
  Attachment,
  AuditLog,
  Setting,
  UserRole,
  MilitaryRank,
  AccountType,
  CategoryType,
  PaymentMethod,
  EntityType,
  AuditAction,
} from '../types';
import { CURRENT_USER } from '../lib/currentUser';
import type { BillingSettings } from '../lib/billing';
import {
  configureCloudSync,
  initializeCloudData,
  registerCloudSyncHooks,
  startCloudSync,
  stopCloudSync,
} from './cloudSync';
import type { GroupId } from '../lib/groups';
import { getGroup } from '../lib/groups';

export interface CloudSyncQueueEntry {
  id: string;
  localTable: string;
  remoteTable: string;
  action: 'upsert' | 'delete';
  key: string;
  row?: Record<string, unknown>;
  revision: string;
  groupId?: GroupId;
}

// ===== DATABASE CLASS =====
export class GremioDatabase extends Dexie {
  users!: EntityTable<User, 'id'>;
  members!: EntityTable<Member, 'id'>;
  accounts!: EntityTable<Account, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  entries!: EntityTable<Entry, 'id'>;
  expenses!: EntityTable<Expense, 'id'>;
  transfers!: EntityTable<Transfer, 'id'>;
  memberPayments!: EntityTable<MemberPayment, 'id'>;
  attachments!: EntityTable<Attachment, 'id'>;
  auditLogs!: EntityTable<AuditLog, 'id'>;
  settings!: EntityTable<Setting, 'key'>;
  cloudSyncQueue!: EntityTable<CloudSyncQueueEntry, 'id'>;
  updateAccountBalance!: (accountId: string) => Promise<void>;
  updateAllAccountBalances!: () => Promise<void>;
  recalculateAccountBalance!: (accountId: string) => Promise<number>;
  private readonly remoteWriteKeys = new Set<string>();
  readonly groupId: GroupId;

  constructor(groupId: GroupId, databaseName?: string) {
    super(databaseName || `GremioFinanceiroDB_${groupId}`);
    this.groupId = groupId;
    this.version(1).stores({
      users: 'id, email, role, isActive',
      members: 'id, rank, name, ordem, status, joinedAt',
      accounts: 'id, name, type, isActive',
      categories: 'id, name, type, isActive',
      entries: 'id, date, accountId, categoryId, createdById, amount',
      expenses: 'id, date, accountId, categoryId, createdById, amount',
      transfers: 'id, date, fromAccountId, toAccountId, createdById, amount',
      memberPayments: 'id, memberId, date, referenceMonth, recordedById',
      attachments: 'id, entityType, entityId, uploadedById',
      auditLogs: 'id, entityType, entityId, action, userId, createdAt',
      settings: 'key',
    });
    // Keep the sync-era schema upgradeable, then remove only its pending-change queue.
    this.version(2).stores({
      users: 'id, email, role, isActive',
      members: 'id, rank, name, ordem, status, joinedAt',
      accounts: 'id, name, type, isActive',
      categories: 'id, name, type, isActive',
      entries: 'id, date, accountId, categoryId, createdById, amount',
      expenses: 'id, date, accountId, categoryId, createdById, amount',
      transfers: 'id, date, fromAccountId, toAccountId, createdById, amount',
      memberPayments: 'id, memberId, date, referenceMonth, recordedById',
      attachments: 'id, entityType, entityId, uploadedById',
      auditLogs: 'id, entityType, entityId, action, userId, createdAt',
      settings: 'key',
      cloudSyncQueue: 'id, localTable, action, key',
    });
    this.version(3).stores({
      users: 'id, email, role, isActive',
      members: 'id, rank, name, ordem, status, joinedAt',
      accounts: 'id, name, type, isActive',
      categories: 'id, name, type, isActive',
      entries: 'id, date, accountId, categoryId, createdById, amount',
      expenses: 'id, date, accountId, categoryId, createdById, amount',
      transfers: 'id, date, fromAccountId, toAccountId, createdById, amount',
      memberPayments: 'id, memberId, date, referenceMonth, recordedById',
      attachments: 'id, entityType, entityId, uploadedById',
      auditLogs: 'id, entityType, entityId, action, userId, createdAt',
      settings: 'key',
      cloudSyncQueue: null,
    });
    this.version(4).stores({
      users: 'id, email, role, isActive',
      members: 'id, rank, name, ordem, status, joinedAt',
      accounts: 'id, name, type, isActive',
      categories: 'id, name, type, isActive',
      entries: 'id, date, accountId, categoryId, createdById, amount',
      expenses: 'id, date, accountId, categoryId, createdById, amount',
      transfers: 'id, date, fromAccountId, toAccountId, createdById, amount',
      memberPayments: 'id, memberId, date, referenceMonth, recordedById',
      attachments: 'id, entityType, entityId, uploadedById',
      auditLogs: 'id, entityType, entityId, action, userId, createdAt',
      settings: 'key',
      cloudSyncQueue: 'id, localTable, action, key',
    });

    // Helper to convert to plain object for audit log
    const toPlain = (obj: Record<string, unknown>): Record<string, unknown> => JSON.parse(JSON.stringify(obj));

    // Hooks para auditoria automática
    this.entries.hook('creating', (primKey, obj, trans) => {
      this.auditLog('ENTRY', obj.id, 'CREATE', undefined, toPlain(obj), trans);
    });
    this.entries.hook('updating', (modifications, primKey, obj, trans) => {
      this.auditLog('ENTRY', primKey as string, 'UPDATE', toPlain(obj), toPlain({ ...obj, ...modifications }), trans);
    });
    this.entries.hook('deleting', (primKey, obj, trans) => {
      this.auditLog('ENTRY', primKey as string, 'DELETE', toPlain(obj), undefined, trans);
    });

    this.expenses.hook('creating', (primKey, obj, trans) => {
      this.auditLog('EXPENSE', obj.id, 'CREATE', undefined, toPlain(obj), trans);
    });
    this.expenses.hook('updating', (modifications, primKey, obj, trans) => {
      this.auditLog('EXPENSE', primKey as string, 'UPDATE', toPlain(obj), toPlain({ ...obj, ...modifications }), trans);
    });
    this.expenses.hook('deleting', (primKey, obj, trans) => {
      this.auditLog('EXPENSE', primKey as string, 'DELETE', toPlain(obj), undefined, trans);
    });

    this.transfers.hook('creating', (primKey, obj, trans) => {
      this.auditLog('TRANSFER', obj.id, 'CREATE', undefined, toPlain(obj), trans);
    });
    this.transfers.hook('updating', (modifications, primKey, obj, trans) => {
      this.auditLog('TRANSFER', primKey as string, 'UPDATE', toPlain(obj), toPlain({ ...obj, ...modifications }), trans);
    });
    this.transfers.hook('deleting', (primKey, obj, trans) => {
      this.auditLog('TRANSFER', primKey as string, 'DELETE', toPlain(obj), undefined, trans);
    });

    this.members.hook('creating', (primKey, obj, trans) => {
      this.auditLog('MEMBER', obj.id, 'CREATE', undefined, toPlain(obj), trans);
    });
    this.members.hook('updating', (modifications, primKey, obj, trans) => {
      this.auditLog('MEMBER', primKey as string, 'UPDATE', toPlain(obj), toPlain({ ...obj, ...modifications }), trans);
    });
    this.members.hook('deleting', (primKey, obj, trans) => {
      this.auditLog('MEMBER', primKey as string, 'DELETE', toPlain(obj), undefined, trans);
    });

    this.memberPayments.hook('creating', (primKey, obj, trans) => {
      this.auditLog('MEMBER_PAYMENT', obj.id, 'CREATE', undefined, toPlain(obj), trans);
    });
    this.memberPayments.hook('updating', (modifications, primKey, obj, trans) => {
      this.auditLog('MEMBER_PAYMENT', primKey as string, 'UPDATE', toPlain(obj), toPlain({ ...obj, ...modifications }), trans);
    });
    this.memberPayments.hook('deleting', (primKey, obj, trans) => {
      this.auditLog('MEMBER_PAYMENT', primKey as string, 'DELETE', toPlain(obj), undefined, trans);
    });

    this.accounts.hook('creating', (primKey, obj, trans) => {
      this.auditLog('ACCOUNT', obj.id, 'CREATE', undefined, toPlain(obj), trans);
    });
    this.accounts.hook('updating', (modifications, primKey, obj, trans) => {
      this.auditLog('ACCOUNT', primKey as string, 'UPDATE', toPlain(obj), toPlain({ ...obj, ...modifications }), trans);
    });
    this.accounts.hook('deleting', (primKey, obj, trans) => {
      this.auditLog('ACCOUNT', primKey as string, 'DELETE', toPlain(obj), undefined, trans);
    });

    this.categories.hook('creating', (primKey, obj, trans) => {
      this.auditLog('CATEGORY', obj.id, 'CREATE', undefined, toPlain(obj), trans);
    });
    this.categories.hook('updating', (modifications, primKey, obj, trans) => {
      this.auditLog('CATEGORY', primKey as string, 'UPDATE', toPlain(obj), toPlain({ ...obj, ...modifications }), trans);
    });
    this.categories.hook('deleting', (primKey, obj, trans) => {
      this.auditLog('CATEGORY', primKey as string, 'DELETE', toPlain(obj), undefined, trans);
    });

    this.users.hook('creating', (primKey, obj, trans) => {
      this.auditLog('USER', obj.id, 'CREATE', undefined, toPlain(obj), trans);
    });
    this.users.hook('updating', (modifications, primKey, obj, trans) => {
      this.auditLog('USER', primKey as string, 'UPDATE', toPlain(obj), toPlain({ ...obj, ...modifications }), trans);
    });
  }

  private auditLog(
    entityType: AuditLog['entityType'],
    entityId: string,
    action: AuditAction,
    oldData: Record<string, unknown> | undefined,
    newData: Record<string, unknown> | undefined,
    trans: any
  ) {
    const tableByEntity: Partial<Record<AuditLog['entityType'], string>> = {
      ENTRY: 'entries',
      EXPENSE: 'expenses',
      TRANSFER: 'transfers',
      MEMBER: 'members',
      MEMBER_PAYMENT: 'memberPayments',
      ACCOUNT: 'accounts',
      CATEGORY: 'categories',
      USER: 'users',
    };
    const localTable = tableByEntity[entityType];
    if (localTable && this.isRemoteWrite(localTable, entityId)) return;

    const toPlainObject = (obj: Record<string, unknown> | undefined): Record<string, unknown> | undefined => {
      if (!obj) return undefined;
      return JSON.parse(JSON.stringify(obj));
    };
    const log: AuditLog = {
      id: crypto.randomUUID(),
      entityType,
      entityId,
      action,
      userId: this.getCurrentUserId(),
      oldData: toPlainObject(oldData),
      newData: toPlainObject(newData),
      reason: action === 'DELETE' ? 'Exclusão manual' : undefined,
      ipAddress: 'local',
      userAgent: navigator.userAgent,
      createdAt: new Date().toISOString(),
    };
    trans.table('auditLogs').add(log);
  }

  private getCurrentUserId(): string {
    return CURRENT_USER.id;
  }

  isRemoteWrite(tableName: string, recordId: string): boolean {
    return this.remoteWriteKeys.has(`${tableName}:${recordId}`);
  }

  async applyRemoteWrite<T>(tableName: string, recordId: string, write: () => Promise<T>): Promise<T> {
    const key = `${tableName}:${recordId}`;
    this.remoteWriteKeys.add(key);
    try {
      return await write();
    } finally {
      this.remoteWriteKeys.delete(key);
    }
  }
}

let activeDb: GremioDatabase | null = null;
let activeGroupId: GroupId | null = null;
let activationPromise: Promise<GremioDatabase> | null = null;

function getActiveDb(): GremioDatabase {
  if (!activeDb) throw new Error('Nenhum grêmio selecionado.');
  return activeDb;
}

export function getActiveGroupId(): GroupId | null { return activeGroupId; }
export function getDb(): GremioDatabase { return getActiveDb(); }

export const db: GremioDatabase = new Proxy({} as GremioDatabase, {
  get(_target, prop) {
    const value = (getActiveDb() as unknown as Record<PropertyKey, unknown>)[prop];
    return typeof value === 'function' ? (value as Function).bind(getActiveDb()) : value;
  },
});

// hooks registered per DB instance in constructor/activate

async function migrateLegacyLocalDbIfNeeded(groupId: GroupId, next: GremioDatabase): Promise<void> {
  if (groupId !== 'cabos_soldados') return;
  const hasLocalData = (await next.settings.count()) > 0 || (await next.members.count()) > 0 || (await next.accounts.count()) > 0;
  if (hasLocalData) return;
  const legacyNames = await Dexie.getDatabaseNames();
  if (!legacyNames.includes('GremioFinanceiroDB')) return;
  const legacy = new GremioDatabase('cabos_soldados', 'GremioFinanceiroDB');
  await legacy.open();
  try {
    const tables = ['users','members','accounts','categories','entries','expenses','transfers','memberPayments','attachments','auditLogs','settings'] as const;
    const rows = await Promise.all(tables.map(t => legacy.table(t).toArray()));
    const hasLegacy = rows.some(r => r.length > 0);
    if (!hasLegacy) return;
    await next.transaction('rw', next.tables, async () => {
      for (let i=0;i<tables.length;i++) {
        const table = next.table(tables[i]);
        await table.clear();
        if (rows[i].length) await table.bulkPut(rows[i]);
      }
    });
  } finally {
    legacy.close();
  }
}

export async function activateGroup(groupId: GroupId): Promise<GremioDatabase> {
  if (activeDb && activeGroupId === groupId) return activeDb;
  if (activationPromise && activeGroupId === groupId) return activationPromise;
  activationPromise = (async () => {
    stopCloudSync();
    if (activeDb && activeGroupId !== groupId) activeDb.close();
    const next = new GremioDatabase(groupId);
    next.updateAccountBalance = updateAccountBalance;
    next.updateAllAccountBalances = updateAllAccountBalances;
    next.recalculateAccountBalance = recalculateAccountBalance;
    registerCloudSyncHooks(next);
    await next.open();
    await migrateLegacyLocalDbIfNeeded(groupId, next);
    activeDb = next;
    activeGroupId = groupId;
    await configureCloudSync(groupId, next);
    return next;
  })();
  try { return await activationPromise; } finally { activationPromise = null; }
}

export async function deactivateGroup(): Promise<void> {
  stopCloudSync();
  if (activeDb) activeDb.close();
  activeDb = null;
  activeGroupId = null;
}

export async function initializeLocalDatabase(groupId: GroupId): Promise<void> {
  await activateGroup(groupId);
  await seedDatabase(groupId);
  if (groupId === 'cabos_soldados') {
    try { await migrateMemberPaymentEntries(); } catch (error) { console.error('Erro na migração de mensalidades:', error); }
    await ensureBalanceRepair();
    try { await repairOrphanedMovements(); } catch (error) { console.error('Erro ao reparar movimentações órfãs:', error); }
    try { await removeDuplicateMemberCopies(); } catch (error) { console.error('Erro ao remover cópias duplicadas do efetivo:', error); }
  }
}

// Cópias do efetivo importadas em 26/11/2026 sem pagamento nem comprovante.
// Os documentos que possuíam pagamentos/anexos foram mantidos com os mesmos IDs.
const DUPLICATE_MEMBER_COPY_IDS = [
  'aafc33ca-4b54-4d41-b0cb-8e3b0bad1097',
  'e64a9df2-6de6-4ea9-b06c-8af0cb0a1d36',
  '34fcfd75-cc57-4750-adff-1004135e8236',
  '0a2e7adb-9fa0-46e2-ab03-230fc06b3897',
  'deae7f82-17c3-46fc-88e4-6d992ea1329e',
  '9310ca28-7686-46a8-96f4-5e93f48fcb7e',
  '54c5692d-ccf8-49ab-98b3-c4521554a1aa',
  'd5e7805e-ede7-4a41-8dec-5638326aec99',
  'c77c330f-bcb5-406c-a892-66d48794b720',
  '76f4cbb0-13b3-4b44-9293-1d3ff090cb49',
  'd320860c-2306-4817-b9fe-7dbafd08d697',
  'f9ca6d6e-721c-467c-aaf9-e95e3ce82c75',
  '0f63cfc1-87ee-49d2-aa43-730d6e38afe6',
  '5e3703ad-d0b5-4e2a-a97f-090bf3339934',
  '7787ace4-e2e9-4948-a9a4-fd7c3ab9c348',
  '288bc096-c07f-4507-b86f-fcdff733c71f',
  '6bb26c9b-79db-4f4a-b097-da75ccc924ea',
  'de11d05a-0d2d-4a43-9276-60eb4ce896a6',
  '4d472079-8f84-4e38-80d5-b7127e54c306',
  '2f2c409a-fafe-4906-a680-65ee2ece86b6',
];

export async function removeDuplicateMemberCopies(): Promise<number> {
  const instance = getActiveDb();
  if (getActiveGroupId() !== 'cabos_soldados') return 0;
  const [payments, attachments, existing] = await Promise.all([
    instance.memberPayments.toArray(),
    instance.attachments.toArray(),
    instance.members.bulkGet(DUPLICATE_MEMBER_COPY_IDS),
  ]);
  const paymentIds = new Set(payments.map(p => p.id));
  let removed = 0;
  for (const entry of existing) {
    const id = entry?.id;
    if (!id) continue;
    const hasPayments = payments.some(p => p.memberId === id);
    const hasAttachment = attachments.some(a =>
      (String(a.entityType) === 'MEMBER' && a.entityId === id)
      || (a.entityType === 'MEMBER_PAYMENT' && paymentIds.has(a.entityId) && payments.some(p => p.id === a.entityId && p.memberId === id)),
    );
    if (hasPayments || hasAttachment) continue;
    await instance.applyRemoteWrite('members', id, () => instance.members.delete(id));
    removed++;
  }
  if (removed) {
    await instance.cloudSyncQueue.bulkDelete(DUPLICATE_MEMBER_COPY_IDS.map(id => `members:${id}`));
  }
  return removed;
}

export async function ensureBalanceRepair(): Promise<void> {
  if (getActiveGroupId() !== 'cabos_soldados') return;
  await applyBalanceRepair2026_12().catch((error) => { console.error('Erro ao aplicar correção de saldo:', error); });
}

export async function startSharedSync(groupId: GroupId): Promise<void> {
  const instance = await activateGroup(groupId);
  try {
    const timeout = new Promise<never>((_, reject) => {
      window.setTimeout(() => { reject(new Error('Tempo esgotado ao conectar no Firebase. Verifique se o Firestore Database foi criado e se as regras foram publicadas.')); }, 15000);
    });
    await Promise.race([
      (async () => {
        await initializeCloudData(instance);
        await startCloudSync(instance);
        await ensureBalanceRepair();
      })(),
      timeout,
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro ao conectar ao banco compartilhado.';
    const { getCloudSyncStatus, reportCloudSyncError } = await import('./cloudSync');
    if (getCloudSyncStatus().state !== 'error') reportCloudSyncError(`Falha ao conectar: ${message}`);
    console.error('Erro ao sincronizar com Firebase:', error);
  }
}

export async function initializeSharedDatabase(groupId: GroupId): Promise<void> {
  await initializeLocalDatabase(groupId);
  await startSharedSync(groupId);
}
// Helper functions are attached to each activated DB instance.

// ===== ANEXOS (COMPROVANTES) =====

export interface NewAttachmentInput {
  fileName: string;
  filePath: string;
  mimeType: string;
  fileSize: number;
  entityType: EntityType;
  entityId: string;
  uploadedById?: string;
}

export async function addAttachment(input: NewAttachmentInput): Promise<Attachment> {
  const attachment: Attachment = {
    ...input,
    id: crypto.randomUUID(),
    uploadedById: input.uploadedById || 'system',
    createdAt: new Date().toISOString(),
  };
  await db.attachments.add(attachment);
  return attachment;
}

export async function getAttachments(entityType: EntityType, entityId: string): Promise<Attachment[]> {
  return db.attachments
    .where('entityId')
    .equals(entityId)
    .and(attachment => attachment.entityType === entityType)
    .toArray();
}

export async function deleteAttachment(id: string): Promise<void> {
  await db.attachments.delete(id);
}

// ===== PAGAMENTOS DE INTEGRANTES =====

export interface RecordMemberPaymentInput {
  memberId: string;
  monthYear: string;
  amount: number;
  date: string;
  notes?: string;
  recordedById?: string;
}

type DuesDestination = { accountId: string; categoryId: string; paymentMethod: PaymentMethod };

/** Conta/categoria onde a mensalidade paga entra no caixa. */
async function resolveDuesDestination(billing: Partial<BillingSettings>): Promise<DuesDestination> {
  const [accounts, categories] = await Promise.all([
    db.accounts.toArray(),
    db.categories.toArray(),
  ]);

  const activeAccounts = accounts.filter(account => account.isActive);
  const account = activeAccounts.find(item => item.id === billing.incomeAccountId)
    || activeAccounts.find(item => item.type === 'PIX')
    || activeAccounts.find(item => item.type === 'CASH')
    || activeAccounts[0];

  const incomeCategories = categories.filter(category => category.type === 'INCOME' && category.isActive);
  const category = incomeCategories.find(item => item.id === billing.incomeCategoryId)
    || incomeCategories.find(item => item.name.trim().toLowerCase() === 'mensalidades')
    || incomeCategories[0];

  if (!account || !category) {
    throw new Error('Configure uma conta e uma categoria de entrada em Configurações → Cobrança.');
  }

  return {
    accountId: account.id,
    categoryId: category.id,
    paymentMethod: billing.incomePaymentMethod || 'PIX',
  };
}

async function findEntryForPayment(paymentId: string): Promise<Entry | undefined> {
  return db.entries
    .filter(entry => (entry.notes || '').includes(`memberPaymentId:${paymentId}`))
    .first();
}

/** Cria ou atualiza a entrada no caixa correspondente ao pagamento do efetivo. */
async function syncMemberPaymentEntry(
  payment: MemberPayment,
  destination: DuesDestination,
  linkedEntryId?: string,
): Promise<void> {
  const [entry, member] = await Promise.all([
    linkedEntryId ? db.entries.get(linkedEntryId) : undefined,
    db.members.get(payment.memberId),
  ]);
  const existing = entry || await findEntryForPayment(payment.id);
  const now = new Date().toISOString();
  const entryData = {
    date: payment.date,
    description: `Mensalidade ${formatMonthYear(payment.referenceMonth)} - ${member?.name || 'Integrante'}`,
    amount: payment.amount,
    paymentMethod: destination.paymentMethod,
    accountId: destination.accountId,
    categoryId: destination.categoryId,
    createdById: payment.recordedById || CURRENT_USER.id,
    notes: `Pagamento do efetivo (${payment.referenceMonth}) · memberPaymentId:${payment.id}`,
    updatedAt: now,
  };

  if (existing) {
    await db.entries.update(existing.id, entryData);
    if (payment.entryId !== existing.id) {
      await db.memberPayments.update(payment.id, { entryId: existing.id });
    }
    return;
  }

  const id = crypto.randomUUID();
  await db.entries.add({ ...entryData, id, createdAt: now });
  await db.memberPayments.update(payment.id, { entryId: id });
}

/**
 * Cria ou atualiza pagamentos garantindo no máximo um registro por
 * (integrante, mês). Cada pagamento gera uma entrada no caixa.
 */
export async function recordMemberPayments(input: Omit<RecordMemberPaymentInput, 'memberId'> & {
  memberIds: string[];
}): Promise<string[]> {
  const memberIds = Array.from(new Set(input.memberIds));
  if (memberIds.length === 0) return [];

  const now = new Date().toISOString();
  const recordedById = input.recordedById || 'admin-001';

  const billingRow = await db.settings.get('billing');
  const billing = (billingRow?.value || {}) as Partial<BillingSettings>;
  const destination = await resolveDuesDestination(billing);

  const ids = await db.transaction(
    'rw',
    db.memberPayments, db.entries, db.members,
    async () => {
      const existing = await db.memberPayments
        .where('referenceMonth')
        .equals(input.monthYear)
        .toArray();
      const byMember = new Map(existing.map(payment => [payment.memberId, payment]));
      const result: string[] = [];

      for (const memberId of memberIds) {
        const current = byMember.get(memberId);

        if (current) {
          const updated: MemberPayment = {
            ...current,
            amount: input.amount,
            date: input.date,
            notes: input.notes,
            updatedAt: now,
          };
          await db.memberPayments.update(current.id, {
            amount: input.amount,
            date: input.date,
            notes: input.notes,
            updatedAt: now,
          });
          await syncMemberPaymentEntry(updated, destination, current.entryId);
          byMember.set(memberId, updated);
          result.push(current.id);
          continue;
        }

        const id = crypto.randomUUID();
        const created: MemberPayment = {
          id,
          memberId,
          referenceMonth: input.monthYear,
          date: input.date,
          amount: input.amount,
          notes: input.notes,
          recordedById,
          createdAt: now,
          updatedAt: now,
        };
        await db.memberPayments.add(created);
        byMember.set(memberId, created);
        await syncMemberPaymentEntry(created, destination);
        result.push(id);
      }

      return result;
    },
  );

  await updateAllAccountBalances();
  return ids;
}

export async function recordMemberPayment(input: RecordMemberPaymentInput): Promise<string> {
  const [id] = await recordMemberPayments({
    ...input,
    memberIds: [input.memberId],
  });
  return id;
}

/** Estorna o pagamento do efetivo e remove a entrada gerada por ele. */
export async function deleteMemberPaymentRecord(id: string): Promise<void> {
  const payment = await db.memberPayments.get(id);
  if (!payment) return;

  await db.transaction('rw', db.memberPayments, db.entries, async () => {
    await db.memberPayments.delete(id);
    const linked = payment.entryId
      ? await db.entries.get(payment.entryId)
      : await findEntryForPayment(id);
    if (linked) await db.entries.delete(linked.id);
  });

  await updateAllAccountBalances();
}

/** Cria entradas para pagamentos antigos que ainda não viraram lançamento. */
export async function migrateMemberPaymentEntries(_db?: GremioDatabase): Promise<void> {
  if ((await db.memberPayments.count()) === 0) return;
  const flag = await db.settings.get('duesEntriesMigrated');
  if ((flag?.value as { done?: boolean } | undefined)?.done) {
    await dedupeMemberPaymentEntries();
    return;
  }

  const billingRow = await db.settings.get('billing');
  const billing = (billingRow?.value || {}) as Partial<BillingSettings>;
  const destination = await resolveDuesDestination(billing);

  await db.transaction('rw', db.memberPayments, db.entries, db.members, async () => {
    const payments = await db.memberPayments.toArray();
    for (const payment of payments) {
      await syncMemberPaymentEntry(payment, destination, payment.entryId);
    }
  });

  await db.settings.put({
    key: 'duesEntriesMigrated',
    value: { done: true },
    description: 'Entradas das mensalidades do efetivo migradas',
    updatedAt: new Date().toISOString(),
  });
  await dedupeMemberPaymentEntries();
  await updateAllAccountBalances();
}

/**
 * Remove lançamentos duplicados gerados automaticamente para a mesma mensalidade.
 * Mantém o lançamento vinculado ao pagamento (entryId) ou o mais recente.
 */
/**
 * Movimentações antigas podiam ficar presas a uma conta que não existe mais
 * (ex.: "acc-pix" removida). Elas somavam/subtraíam no cálculo, mas não apareciam
 * em lugar nenhum. Reatribui para a conta correta (pela configuração de cobrança
 * ou pela única conta ativa).
 */
async function applyBalanceRepair2026_12(_db?: GremioDatabase): Promise<void> {
  const accounts = await db.accounts.toArray();
  const now = new Date().toISOString();
  let nubankPix =
    accounts.find(account => account.id === '996f0fe0-503d-4afa-9dbf-762e133d100f')
    || accounts.find(account => account.isActive && account.type === 'PIX' && account.name.toLowerCase().includes('nubank'))
    || accounts.find(account => account.type === 'PIX' && account.name.toLowerCase().includes('nubank'));

  const allEntries = await db.entries.toArray();
  const hasOrphanAccPix = allEntries.some(entry => entry.accountId === 'acc-pix');
  const expenses = await db.expenses.toArray();
  const hasKnownPixMovement =
    allEntries.some(e => e.accountId === '996f0fe0-503d-4afa-9dbf-762e133d100f')
    || expenses.some(e => e.accountId === '996f0fe0-503d-4afa-9dbf-762e133d100f')
    || hasOrphanAccPix;

  if (!nubankPix && hasKnownPixMovement) {
    const recreated: Account = {
      id: '996f0fe0-503d-4afa-9dbf-762e133d100f',
      name: 'Nubank',
      type: 'PIX',
      initialBalance: 5215,
      balance: 0,
      isActive: true,
      description: 'Conta Nubank (PIX)',
      createdAt: now,
      updatedAt: now,
    };
    await db.accounts.put(recreated);
    nubankPix = recreated;
  }

  if (!nubankPix) return;

  // IDs das mensalidades de nov/2026 que vieram da conta PIX antiga (acc-pix).
  // Novembro já está incluído no saldo inicial de R$ 52,15, então não podem somar de novo.
  const NOV_ACC_PIX_ENTRY_IDS = new Set([
    '98a01851-df2d-4f20-89c5-00ec5a87b7d8',
    '87bd983e-6a27-42cc-aebc-b3ad294592ee',
    '6b8bd06e-ccf1-4a0b-847f-e45b0231a905',
    '33667f39-6f51-4bd5-8998-3822fa29f2f0',
  ]);

  const orphanNovEntries = allEntries.filter(
    entry =>
      (entry.accountId === 'acc-pix' && entry.date.startsWith('2026-11-'))
      || NOV_ACC_PIX_ENTRY_IDS.has(entry.id),
  );
  const orphanDecEntries = allEntries.filter(
    entry => entry.accountId === 'acc-pix' && entry.date.startsWith('2026-12-') && !NOV_ACC_PIX_ENTRY_IDS.has(entry.id),
  );
  const orphanOtherEntries = allEntries.filter(
    entry =>
      entry.accountId === 'acc-pix'
      && !entry.date.startsWith('2026-11-')
      && !entry.date.startsWith('2026-12-')
      && !NOV_ACC_PIX_ENTRY_IDS.has(entry.id),
  );

  const accBank = accounts.find(a => a.id === 'acc-bank');
  const hasNovLeak = orphanNovEntries.length > 0;
  const knownBrokenInitial = [36000, 8000, 5000, 0].includes(nubankPix.initialBalance ?? -1);
  const isTargetPix = nubankPix.id === '996f0fe0-503d-4afa-9dbf-762e133d100f'
    || (nubankPix.type === 'PIX' && nubankPix.name.toLowerCase().includes('nubank'));
  const looksBroken =
    hasOrphanAccPix
    || hasNovLeak
    || !nubankPix.isActive
    || (isTargetPix && knownBrokenInitial)
    || (nubankPix.id === '996f0fe0-503d-4afa-9dbf-762e133d100f' && (!accBank || !accBank.isActive || (accBank.initialBalance ?? 0) !== 0));

  if (!looksBroken) return;

  const accBankRow = await db.accounts.get('acc-bank');
  const accBankHasMovements = accBankRow ? await hasAccountMovements('acc-bank') : false;

  await db.transaction('rw', db.accounts, db.entries, db.memberPayments, db.settings, async () => {
    // Garante que a conta real aparece e tem o saldo inicial informado (R$ 52,15; novembro já incluso).
    await db.accounts.update(nubankPix!.id, { isActive: true, initialBalance: 5215, updatedAt: now });

    // Mantém a conta bancária visível, mas sem valor duplicado.
    if (accBankRow) {
      await db.accounts.update('acc-bank', {
        isActive: true,
        initialBalance: accBankHasMovements ? (accBankRow.initialBalance ?? 0) : 0,
        balance: accBankHasMovements ? (accBankRow.balance ?? 0) : 0,
        updatedAt: now,
      });
    } else {
      await db.accounts.put({
        id: 'acc-bank',
        name: 'Nubank (conta)',
        type: 'BANK',
        initialBalance: 0,
        balance: 0,
        isActive: true,
        description: 'Conta corrente do grêmio',
        createdAt: now,
        updatedAt: now,
      });
    }

    // Mensalidades de novembro já estão dentro do saldo inicial informado.
    for (const entry of orphanNovEntries) {
      await db.entries.delete(entry.id);
      const payment = await db.memberPayments.filter(p => p.entryId === entry.id).first();
      if (payment) await db.memberPayments.update(payment.id, { entryId: undefined, updatedAt: now });
    }

    // Mensalidades de dezembro (e outras) presas na conta PIX antiga vão para a conta real.
    for (const entry of [...orphanDecEntries, ...orphanOtherEntries]) {
      await db.entries.update(entry.id, { accountId: nubankPix!.id, updatedAt: now });
    }

    await db.settings.put({ key: 'balanceRepair2026_12_v5', value: { done: true }, description: 'Ajuste de saldo inicial (dez/2026)', updatedAt: now });
  });

  await updateAllAccountBalances();
}

async function hasAccountMovements(accountId: string): Promise<boolean> {
  const [entry, expense, transferOut, transferIn] = await Promise.all([
    db.entries.where('accountId').equals(accountId).first(),
    db.expenses.where('accountId').equals(accountId).first(),
    db.transfers.where('fromAccountId').equals(accountId).first(),
    db.transfers.where('toAccountId').equals(accountId).first(),
  ]);
  return Boolean(entry || expense || transferOut || transferIn);
}

export async function repairOrphanedMovements(_db?: GremioDatabase): Promise<number> {
  const [accounts, entries, expenses, transfers] = await Promise.all([
    db.accounts.toArray(),
    db.entries.toArray(),
    db.expenses.toArray(),
    db.transfers.toArray(),
  ]);

  const activeIds = new Set(accounts.filter(account => account.isActive).map(account => account.id));
  const orphanEntries = entries.filter(entry => !activeIds.has(entry.accountId));
  const orphanExpenses = expenses.filter(expense => !activeIds.has(expense.accountId));
  const orphanTransfers = transfers.filter(
    transfer => !activeIds.has(transfer.fromAccountId) || !activeIds.has(transfer.toAccountId),
  );

  if (!orphanEntries.length && !orphanExpenses.length && !orphanTransfers.length) return 0;

  const billingRow = await db.settings.get('billing');
  const billing = (billingRow?.value || {}) as Partial<BillingSettings>;
  const destination = await resolveDuesDestination(billing).catch(() => null);
  const fallbackAccountId = destination?.accountId || accounts.find(account => account.isActive)?.id;
  if (!fallbackAccountId) return 0;

  const now = new Date().toISOString();
  await db.transaction('rw', db.entries, db.expenses, db.transfers, async () => {
    for (const entry of orphanEntries) {
      await db.entries.update(entry.id, { accountId: fallbackAccountId, updatedAt: now });
    }
    for (const expense of orphanExpenses) {
      await db.expenses.update(expense.id, { accountId: fallbackAccountId, updatedAt: now });
    }
    for (const transfer of orphanTransfers) {
      const patch: Partial<Transfer> = { updatedAt: now };
      if (!activeIds.has(transfer.fromAccountId)) patch.fromAccountId = fallbackAccountId;
      if (!activeIds.has(transfer.toAccountId)) patch.toAccountId = fallbackAccountId;
      if (patch.fromAccountId !== patch.toAccountId) {
        await db.transfers.update(transfer.id, patch);
      }
    }
  });

  await updateAllAccountBalances();
  return orphanEntries.length + orphanExpenses.length + orphanTransfers.length;
}

export async function dedupeMemberPaymentEntries(_db?: GremioDatabase): Promise<number> {
  const [payments, entries] = await Promise.all([
    db.memberPayments.toArray(),
    db.entries.toArray(),
  ]);
  const entriesById = new Map(entries.map(entry => [entry.id, entry]));
  const toDelete: string[] = [];

  for (const payment of payments) {
    const matches = entries.filter(entry => (entry.notes || '').includes(`memberPaymentId:${payment.id}`));
    if (matches.length <= 1) continue;

    const preferred = (payment.entryId && entriesById.get(payment.entryId))
      || [...matches].sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt))[0];

    for (const entry of matches) {
      if (entry.id !== preferred.id) toDelete.push(entry.id);
    }

    if (payment.entryId !== preferred.id) {
      await db.memberPayments.update(payment.id, { entryId: preferred.id, updatedAt: new Date().toISOString() });
    }
  }

  if (toDelete.length === 0) return 0;
  await db.entries.bulkDelete(toDelete);
  await updateAllAccountBalances();
  return toDelete.length;
}

// ===== SEED DATA =====
export async function seedDatabase(groupId: GroupId = getActiveGroupId() || 'cabos_soldados') {
  const group = getGroup(groupId);
  const userCount = await db.users.count();
  if (userCount > 0) {
    // Migração leve: contas antigas sem initialBalance.
    const accounts = await db.accounts.toArray();
    const legacy = accounts.filter(a => (a as any).initialBalance === undefined);
    if (legacy.length) {
      await db.accounts.bulkPut(legacy.map(a => ({
        ...a,
        initialBalance: 0,
        updatedAt: new Date().toISOString(),
      })));
      await updateAllAccountBalances();
    }
    return;
  }

  // Cabos e Soldados: dados vêm da migração/sync da nuvem (ou migração do IndexedDB legado).
  // Não semear defaults para evitar sobrescrever configurações migradas.
  if (groupId === 'cabos_soldados') return;

  const now = new Date().toISOString();
  await db.users.add({
    id: `admin-${groupId}`,
    email: `admin@${groupId}.local`,
    passwordHash: 'local-no-auth',
    name: `Administrador - ${group.name}`,
    role: 'ADMIN',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });

  await db.accounts.bulkAdd([
    { id: 'acc-cash', name: 'Caixa Físico', type: 'CASH', initialBalance: 0, balance: 0, isActive: true, description: 'Dinheiro em espécie na tesouraria', createdAt: now, updatedAt: now },
    { id: 'acc-bank', name: 'Conta Bancária', type: 'BANK', initialBalance: 0, balance: 0, isActive: true, description: 'Conta corrente do grêmio', createdAt: now, updatedAt: now },
    { id: 'acc-pix', name: 'PIX', type: 'PIX', initialBalance: 0, balance: 0, isActive: true, description: 'Chave PIX do grêmio', createdAt: now, updatedAt: now },
  ]);

  const incomeCategories = [
    { name: 'Mensalidades', color: '#3b82f6' },
    { name: 'Contribuições', color: '#10b981' },
    { name: 'Doações', color: '#8b5cf6' },
    { name: 'Eventos', color: '#f97316' },
    { name: 'Festas', color: '#ec4899' },
    { name: 'Vendas', color: '#22c55e' },
    { name: 'Outros Recebimentos', color: '#64748b' },
  ];
  await db.categories.bulkAdd(incomeCategories.map((c, i) => ({
    id: `cat-inc-${i + 1}`, name: c.name, type: 'INCOME' as CategoryType, color: c.color, isActive: true, createdAt: now, updatedAt: now,
  })));

  const expenseCategories = [
    { name: 'Alimentação', color: '#ef4444' },
    { name: 'Eventos', color: '#f97316' },
    { name: 'Festas', color: '#ec4899' },
    { name: 'Materiais', color: '#22c55e' },
    { name: 'Manutenção', color: '#eab308' },
    { name: 'Equipamentos', color: '#8b5cf6' },
    { name: 'Serviços', color: '#3b82f6' },
    { name: 'Transporte', color: '#06b6d4' },
    { name: 'Outros Gastos', color: '#64748b' },
  ];
  await db.categories.bulkAdd(expenseCategories.map((c, i) => ({
    id: `cat-exp-${i + 1}`, name: c.name, type: 'EXPENSE' as CategoryType, color: c.color, isActive: true, createdAt: now, updatedAt: now,
  })));

  await db.settings.bulkAdd([
    { key: 'unitName', value: group.unitName, description: 'Nome da unidade', updatedAt: now },
    { key: 'unitShortName', value: group.unitShortName, description: 'Nome abreviado', updatedAt: now },
    { key: 'currency', value: 'BRL', description: 'Moeda', updatedAt: now },
    { key: 'dateFormat', value: 'DD/MM/YYYY', description: 'Formato de data', updatedAt: now },
  ]);

  console.log(`✅ Banco de dados populado (${group.name})`);
}
// ===== HELPERS DE CÁLCULO =====

export async function recalculateAccountBalance(accountId: string): Promise<number> {
  const account = await db.accounts.get(accountId);
  if (!account) return 0;

  const [entries, expenses, transfers] = await Promise.all([
    db.entries.where('accountId').equals(accountId).toArray(),
    db.expenses.where('accountId').equals(accountId).toArray(),
    db.transfers.where('fromAccountId').equals(accountId).or('toAccountId').equals(accountId).toArray(),
  ]);

  return summarizeAccounts([account], entries, expenses, transfers).get(accountId)?.balance ?? 0;
}

export async function updateAccountBalance(accountId: string): Promise<void> {
  const balance = await recalculateAccountBalance(accountId);
  await db.accounts.update(accountId, { balance, updatedAt: new Date().toISOString() });
}

export async function updateAllAccountBalances(): Promise<void> {
  const accounts = await db.accounts.toArray();
  await Promise.all(accounts.map(a => updateAccountBalance(a.id)));
}

export interface AccountSummary {
  initialBalance: number;
  income: number;
  expense: number;
  transferIn: number;
  transferOut: number;
  balance: number;
}

/**
 * Calcula o saldo de cada conta a partir do saldo inicial e das movimentações.
 * É a única fonte da verdade usada pelas telas, então o saldo exibido sempre
 * bate com: inicial + entradas − despesas + transferências recebidas − enviadas.
 *
 * Movimentações com data futura (ex.: compra no crédito com débito no próximo mês)
 * ficam registradas, mas só entram no saldo a partir da data delas.
 */
export function summarizeAccounts(
  accounts: Account[],
  entries: Array<Pick<Entry, 'accountId' | 'amount' | 'date'>>,
  expenses: Array<Pick<Expense, 'accountId' | 'amount' | 'date'>>,
  transfers: Array<Pick<Transfer, 'fromAccountId' | 'toAccountId' | 'amount' | 'date'>>,
): Map<string, AccountSummary> {
  const today = new Date().toISOString().slice(0, 10);
  const summaries = new Map<string, AccountSummary>();
  for (const account of accounts) {
    const initialBalance = account.initialBalance ?? 0;
    summaries.set(account.id, {
      initialBalance,
      income: 0,
      expense: 0,
      transferIn: 0,
      transferOut: 0,
      balance: initialBalance,
    });
  }

  for (const entry of entries) {
    if (entry.date > today) continue;
    const summary = summaries.get(entry.accountId);
    if (!summary) continue;
    summary.income += entry.amount;
    summary.balance += entry.amount;
  }

  for (const expense of expenses) {
    if (expense.date > today) continue;
    const summary = summaries.get(expense.accountId);
    if (!summary) continue;
    summary.expense += expense.amount;
    summary.balance -= expense.amount;
  }

  for (const transfer of transfers) {
    if (transfer.date > today) continue;
    const outgoing = summaries.get(transfer.fromAccountId);
    if (outgoing) {
      outgoing.transferOut += transfer.amount;
      outgoing.balance -= transfer.amount;
    }
    const incoming = summaries.get(transfer.toAccountId);
    if (incoming) {
      incoming.transferIn += transfer.amount;
      incoming.balance += transfer.amount;
    }
  }

  return summaries;
}

// ===== FORMATAÇÃO =====

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value / 100);
}

export function parseBRL(value: string): number {
  // Remove R$, espaços, pontos de milhar, substitui vírgula por ponto
  const cleaned = value.replace(/[R$\s.]/g, '').replace(',', '.');
  const num = parseFloat(cleaned);
  return Math.round(num * 100); // Retorna centavos
}

export function formatDateBR(dateStr: string): string {
  // dateStr: YYYY-MM-DD
  const [year, month, day] = dateStr.split('-');
  return `${day}/${month}/${year}`;
}

export function parseDateBR(dateStr: string): string {
  // DD/MM/YYYY -> YYYY-MM-DD
  const [day, month, year] = dateStr.split('/');
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

export function formatMonthYear(monthYear: string): string {
  // YYYY-MM -> MM/YYYY
  const [year, month] = monthYear.split('-');
  return `${month}/${year}`;
}

export function getCurrentMonthYear(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getPreviousMonthYear(monthYear: string): string {
  const [year, month] = monthYear.split('-').map(Number);
  const date = new Date(year, month - 2, 1); // month-2 porque getMonth é 0-indexed
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function getNextMonthYear(monthYear: string): string {
  const [year, month] = monthYear.split('-').map(Number);
  const date = new Date(year, month, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

// ===== EXPORTAÇÃO/IMPORTAÇÃO BACKUP =====

export interface BackupData {
  version: number;
  timestamp: string;
  users: User[];
  members: Member[];
  accounts: Account[];
  categories: Category[];
  entries: Entry[];
  expenses: Expense[];
  transfers: Transfer[];
  memberPayments: MemberPayment[];
  attachments: Attachment[];
  auditLogs: AuditLog[];
  settings: Setting[];
}

export async function exportBackup(): Promise<BackupData> {
  const [users, members, accounts, categories, entries, expenses, transfers, memberPayments, attachments, auditLogs, settings] = await Promise.all([
    db.users.toArray(),
    db.members.toArray(),
    db.accounts.toArray(),
    db.categories.toArray(),
    db.entries.toArray(),
    db.expenses.toArray(),
    db.transfers.toArray(),
    db.memberPayments.toArray(),
    db.attachments.toArray(),
    db.auditLogs.toArray(),
    db.settings.toArray(),
  ]);

  return {
    version: 1,
    timestamp: new Date().toISOString(),
    users,
    members,
    accounts,
    categories,
    entries,
    expenses,
    transfers,
    memberPayments,
    attachments,
    auditLogs,
    settings,
  };
}

export async function importBackup(data: BackupData): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    // Limpar tabelas (exceto admin user)
    await Promise.all([
      db.members.clear(),
      db.accounts.clear(),
      db.categories.clear(),
      db.entries.clear(),
      db.expenses.clear(),
      db.transfers.clear(),
      db.memberPayments.clear(),
      db.attachments.clear(),
      db.auditLogs.clear(),
      db.settings.clear(),
    ]);

    // Restaurar dados
    await Promise.all([
      db.members.bulkAdd(data.members),
      db.accounts.bulkAdd(data.accounts),
      db.categories.bulkAdd(data.categories),
      db.entries.bulkAdd(data.entries),
      db.expenses.bulkAdd(data.expenses),
      db.transfers.bulkAdd(data.transfers),
      db.memberPayments.bulkAdd(data.memberPayments),
      db.attachments.bulkAdd(data.attachments),
      db.auditLogs.bulkAdd(data.auditLogs),
      db.settings.bulkAdd(data.settings),
    ]);
  });
}














