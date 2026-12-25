// ===== FIRESTORE SYNC (cloud source of truth) =====
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type { Table, Transaction } from 'dexie';
import { firebaseConfigured, firestore } from '../lib/firebase';
import type { CloudSyncQueueEntry, GremioDatabase } from './index';
import type { GroupId } from '../lib/groups';

const SYNC_TABLES = [
  { local: 'accounts', remote: 'accounts', key: 'id' },
  { local: 'categories', remote: 'categories', key: 'id' },
  { local: 'members', remote: 'members', key: 'id' },
  { local: 'entries', remote: 'entries', key: 'id' },
  { local: 'expenses', remote: 'expenses', key: 'id' },
  { local: 'transfers', remote: 'transfers', key: 'id' },
  { local: 'memberPayments', remote: 'member_payments', key: 'id' },
  { local: 'attachments', remote: 'attachments', key: 'id' },
  { local: 'auditLogs', remote: 'audit_logs', key: 'id' },
  { local: 'settings', remote: 'settings', key: 'key' },
] as const;

type SyncTable = typeof SYNC_TABLES[number];
export type CloudSyncStatus = { state: 'connecting' | 'connected' | 'syncing' | 'error'; message: string };
type SyncStatus = CloudSyncStatus;
type CloudRow = Record<string, unknown>;

const listeners = new Set<(status: SyncStatus) => void>();
const dataListeners = new Set<() => void>();
const queuedTransactions = new WeakSet<Transaction>();
const transactionChanges = new WeakMap<Transaction, Map<string, CloudSyncQueueEntry>>();
let status: SyncStatus = { state: 'connecting', message: 'Aguardando seleção do grêmio.' };
let unsubscribes: Unsubscribe[] = [];
let drainTimer: number | undefined;
let isDraining = false;
let activeGroupId: GroupId | null = null;
let activeDb: GremioDatabase | null = null;
let useLegacyTopLevel = false;
const hookedDbs = new WeakSet<object>();
let onlineHandlerRegistered = false;

function setStatus(next: SyncStatus): void {
  status = next;
  listeners.forEach(listener => listener(next));
}

export function getCloudSyncStatus(): SyncStatus { return status; }

export function reportCloudSyncError(message: string): void {
  setStatus({ state: 'error', message });
}

export function subscribeCloudSyncStatus(listener: (next: SyncStatus) => void): () => void {
  listeners.add(listener);
  listener(status);
  return () => listeners.delete(listener);
}

export function subscribeCloudDataChanges(listener: () => void): () => void {
  dataListeners.add(listener);
  return () => dataListeners.delete(listener);
}

function publishDataChanged(): void { dataListeners.forEach(listener => listener()); }

function toDatabaseRow(row: CloudRow): CloudRow {
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));
}

function shouldSyncRow(table: SyncTable, row: CloudRow): boolean {
  return table.local !== 'auditLogs' || row.entityType !== 'USER';
}

function getRowKey(table: SyncTable, row: CloudRow): string {
  const key = row[table.key];
  if (typeof key !== 'string' || !key) throw new Error(`Registro inválido em ${table.remote}: chave "${table.key}" ausente.`);
  return key;
}

function getRowTimestamp(row: CloudRow): string {
  const updatedAt = row.updatedAt;
  const createdAt = row.createdAt;
  return typeof updatedAt === 'string' ? updatedAt : typeof createdAt === 'string' ? createdAt : '';
}

function chooseNewest(localRow: CloudRow, cloudRow: CloudRow): CloudRow {
  return getRowTimestamp(localRow) > getRowTimestamp(cloudRow) ? localRow : cloudRow;
}

function requireGroup(): GroupId {
  if (!activeGroupId) throw new Error('Nenhum grêmio selecionado.');
  return activeGroupId;
}

function targetCollection(table: SyncTable) {
  if (!firestore) throw new Error('Firebase não está configurado.');
  if (useLegacyTopLevel) return collection(firestore, table.remote);
  return collection(firestore, 'groups', requireGroup(), table.remote);
}

function targetDoc(table: SyncTable, key: string) {
  if (!firestore) throw new Error('Firebase não está configurado.');
  if (useLegacyTopLevel) return doc(firestore, table.remote, key);
  return doc(firestore, 'groups', requireGroup(), table.remote, key);
}

function registerTableHooks(db: GremioDatabase, table: SyncTable): void {
  const localTable = db.table(table.local) as Table<CloudRow, string>;

  const recordChange = (transaction: Transaction, change: CloudSyncQueueEntry): void => {
    const groupId = activeGroupId;
    if (!groupId) return;
    if (db.isRemoteWrite(table.local, change.key)) return;
    const queued: CloudSyncQueueEntry = { ...change, groupId };
    let changes = transactionChanges.get(transaction);
    if (!changes) { changes = new Map<string, CloudSyncQueueEntry>(); transactionChanges.set(transaction, changes); }
    changes.set(change.id, queued);
    if (queuedTransactions.has(transaction)) return;
    queuedTransactions.add(transaction);
    transaction.on('complete', () => {
      const entries = Array.from(changes?.values() || []);
      if (!entries.length || !activeDb || activeDb !== db) return;
      void db.cloudSyncQueue.bulkPut(entries).then(() => drainPendingChanges(db)).catch(error => {
        setStatus({ state: 'error', message: error instanceof Error ? error.message : 'Erro ao guardar a fila de sincronização.' });
      });
    });
  };

  const queueChange = (action: CloudSyncQueueEntry['action'], key: string, row?: Record<string, unknown>): CloudSyncQueueEntry => ({
    id: `${table.local}:${key}`,
    localTable: table.local,
    remoteTable: table.remote,
    action,
    key,
    row,
    revision: crypto.randomUUID(),
  });

  localTable.hook('creating', (_pk, row, transaction) => {
    const record = row as CloudRow;
    recordChange(transaction, queueChange('upsert', getRowKey(table, record), record));
  });
  localTable.hook('updating', (modifications, _pk, row, transaction) => {
    const record = { ...(row as CloudRow), ...(modifications as CloudRow) };
    recordChange(transaction, queueChange('upsert', getRowKey(table, record), record));
  });
  localTable.hook('deleting', (_pk, row, transaction) => {
    const record = row as CloudRow;
    recordChange(transaction, queueChange('delete', getRowKey(table, record)));
  });
}

export function registerCloudSyncHooks(db: GremioDatabase): void {
  if (hookedDbs.has(db as object)) return;
  hookedDbs.add(db as object);
  SYNC_TABLES.forEach(table => registerTableHooks(db, table));
  if (!onlineHandlerRegistered) {
    onlineHandlerRegistered = true;
    window.addEventListener('online', () => { if (activeDb) void drainPendingChanges(activeDb); });
  }
}

export function stopCloudSync(): void {
  unsubscribes.forEach(unsub => unsub());
  unsubscribes = [];
  window.clearTimeout(drainTimer);
  isDraining = false;
  activeDb = null;
  activeGroupId = null;
  useLegacyTopLevel = false;
  setStatus({ state: 'connecting', message: 'Aguardando seleção do grêmio.' });
}

export async function configureCloudSync(groupId: GroupId, db: GremioDatabase): Promise<void> {
  stopCloudSync();
  activeGroupId = groupId;
  activeDb = db;
  // Cabos e Soldados permanece nas coleções de topo até a migração validada
  // (marcador migrated=true); evita gravar em groups/cabos_soldados antes da hora.
  useLegacyTopLevel = groupId === 'cabos_soldados';
  setStatus({ state: 'connecting', message: 'Conectando ao banco compartilhado.' });
}

async function writeChanges(changes: CloudSyncQueueEntry[]): Promise<void> {
  if (!firestore) throw new Error('Firebase não está configurado.');
  requireGroup();
  const deletes = changes.filter(change => change.action === 'delete');
  const upserts = changes.filter(change => change.action === 'upsert');

  for (const table of [...SYNC_TABLES].reverse()) {
    for (const change of deletes.filter(change => change.localTable === table.local)) {
      await deleteDoc(targetDoc(table, change.key));
    }
  }

  for (const table of SYNC_TABLES) {
    const rows = upserts
      .filter(change => change.localTable === table.local && change.row)
      .filter(change => shouldSyncRow(table, change.row!));
    for (const change of rows) {
      const row = toDatabaseRow(change.row!);
      await setDoc(targetDoc(table, change.key), row, { merge: false });
    }
  }
}

async function drainPendingChanges(db: GremioDatabase): Promise<void> {
  if (!firestore || isDraining || !activeGroupId || activeDb !== db) return;
  isDraining = true;
  window.clearTimeout(drainTimer);
  try {
    while (true) {
      if (!activeGroupId || activeDb !== db) break;
      const batch = (await db.cloudSyncQueue.toArray()).filter(change => !change.groupId || change.groupId === activeGroupId);
      if (!batch.length) {
        // remove stale items from other groups? keep them (they belong to other local DB contexts) but this DB is group-specific.
        const stale = (await db.cloudSyncQueue.toArray()).filter(change => change.groupId && change.groupId !== activeGroupId);
        if (stale.length) await db.cloudSyncQueue.bulkDelete(stale.map(c => c.id));
        break;
      }
      setStatus({ state: 'syncing', message: 'Salvando alterações no banco compartilhado.' });
      await writeChanges(batch);
      for (const queued of batch) {
        const current = await db.cloudSyncQueue.get(queued.id);
        if (current?.revision === queued.revision) await db.cloudSyncQueue.delete(queued.id);
      }
    }
    if (activeGroupId && activeDb === db) setStatus({ state: 'connected', message: 'Banco compartilhado conectado.' });
  } catch (error) {
    console.error('Erro de sincronização Firebase:', error);
    const message = error instanceof Error ? error.message : (error && typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string' ? (error as { message: string }).message : 'Erro inesperado ao sincronizar.');
    setStatus({ state: 'error', message: `Falha ao sincronizar: ${message}` });
    drainTimer = window.setTimeout(() => void drainPendingChanges(db), 5000);
  } finally {
    isDraining = false;
  }
}

async function readCloudTable(table: SyncTable): Promise<CloudRow[]> {
  if (!firestore) throw new Error('Firebase não está configurado.');
  const snap = await getDocs(targetCollection(table));
  return snap.docs.map(d => ({ ...(d.data() as CloudRow), [table.key]: d.id })).filter(row => shouldSyncRow(table, row));
}

async function readCloudSnapshot(): Promise<Map<string, CloudRow[]>> {
  const results = await Promise.all(SYNC_TABLES.map(async table => [table.local, await readCloudTable(table)] as const));
  return new Map(results);
}

async function resolveStorageMode(groupId: GroupId): Promise<void> {
  if (groupId !== 'cabos_soldados' || !firestore) {
    useLegacyTopLevel = false;
    return;
  }
  // Cabos e Soldados: usa coleções de topo até a migração para groups/cabos_soldados
  // ser concluída, validada e confirmada pelo marcador migrated=true no doc do grupo.
  const meta = await getDoc(doc(firestore, 'groups', groupId));
  useLegacyTopLevel = !(meta.exists() && meta.data().migrated === true);
}

export async function initializeCloudData(db: GremioDatabase): Promise<void> {
  if (!firebaseConfigured || !firestore) throw new Error('Configure o Firebase (VITE_FIREBASE_* no ambiente).');
  if (!activeGroupId || activeDb !== db) throw new Error('Sincronização não configurada para o grêmio ativo.');
  setStatus({ state: 'connecting', message: 'Conectando ao banco compartilhado.' });
  await resolveStorageMode(activeGroupId);
  const cloudSnapshot = await readCloudSnapshot();
  const queuedChanges = (await db.cloudSyncQueue.toArray()).filter(change => !change.groupId || change.groupId === activeGroupId);
  const pendingDeletes = new Set(queuedChanges.filter(change => change.action === 'delete').map(change => `${change.localTable}:${change.key}`));

  for (const table of SYNC_TABLES) {
    const localRows = (await db.table(table.local).toArray() as CloudRow[]).filter(row => shouldSyncRow(table, row));
    const cloudRows = cloudSnapshot.get(table.local) || [];
    const localByKey = new Map(localRows.map(row => [getRowKey(table, row), row] as const));
    const cloudByKey = new Map(cloudRows.map(row => [getRowKey(table, row), row] as const));
    const merged = new Map<string, CloudRow>();

    localRows.forEach(row => merged.set(getRowKey(table, row), row));
    cloudRows.forEach(row => {
      const key = getRowKey(table, row);
      if (pendingDeletes.has(`${table.local}:${key}`)) return;
      const localRow = merged.get(key);
      merged.set(key, localRow ? chooseNewest(localRow, row) : row);
    });

    const rows = Array.from(merged.values());
    for (const row of rows) {
      const key = getRowKey(table, row);
      await db.applyRemoteWrite(table.local, key, () => db.table(table.local).put(row));
    }

    const toUpload = rows.filter(row => {
      const key = getRowKey(table, row);
      const localRow = localByKey.get(key);
      const cloudRow = cloudByKey.get(key);
      if (!localRow) return false;
      if (!cloudRow) return true;
      return getRowTimestamp(localRow) > getRowTimestamp(cloudRow);
    });

    if (toUpload.length) {
      await writeChanges(toUpload.map(row => ({
        id: `${table.local}:${getRowKey(table, row)}`,
        localTable: table.local,
        remoteTable: table.remote,
        action: 'upsert' as const,
        key: getRowKey(table, row),
        row,
        revision: 'init',
        groupId: activeGroupId!,
      })));
    }
  }
}

function startRealtime(db: GremioDatabase): Promise<void> {
  if (!firestore) return Promise.reject(new Error('Firebase não está configurado.'));
  if (unsubscribes.length) return Promise.resolve();
  const groupId = requireGroup();

  return new Promise((resolve) => {
    const readyTables = new Set<string>();
    let resolved = false;
    for (const table of SYNC_TABLES) {
      const unsub = onSnapshot(targetCollection(table), async (snapshot) => {
        if (activeDb !== db || activeGroupId !== groupId) return;
        for (const change of snapshot.docChanges()) {
          const row = { ...(change.doc.data() as CloudRow), [table.key]: change.doc.id } as CloudRow;
          if (!shouldSyncRow(table, row) && change.type !== 'removed') continue;
          const key = change.doc.id;
          try {
            await db.applyRemoteWrite(table.local, key, async () => {
              if (change.type === 'removed') await db.table(table.local).delete(key);
              else await db.table(table.local).put(row);
            });
            publishDataChanged();
          } catch (error) {
            console.error('Erro realtime Firebase:', error);
            const message = error instanceof Error ? error.message : 'Erro ao atualizar dados locais.';
            setStatus({ state: 'error', message: `Falha ao receber atualização: ${message}` });
          }
        }
        readyTables.add(table.local);
        if (!resolved && readyTables.size >= SYNC_TABLES.length) {
          resolved = true;
          setStatus({ state: 'connected', message: 'Banco compartilhado conectado.' });
          void drainPendingChanges(db);
          resolve();
        }
      }, (error) => {
        console.error('Erro snapshot Firebase:', error);
        setStatus({ state: 'error', message: `Falha na conexão em tempo real: ${error.message}` });
      });
      unsubscribes.push(unsub);
    }
  });
}

export async function startCloudSync(db: GremioDatabase): Promise<void> {
  if (!firestore) throw new Error('Firebase não está configurado.');
  await startRealtime(db);
  await drainPendingChanges(db);
}

export async function replaceCloudDataWithLocal(db: GremioDatabase): Promise<void> {
  if (!firestore) throw new Error('Firebase não está configurado.');
  if (!activeGroupId || activeDb !== db) throw new Error('Sincronização não configurada para o grêmio ativo.');
  await db.cloudSyncQueue.clear();
  const [cloudSnapshot, ...localSnapshots] = await Promise.all([
    readCloudSnapshot(),
    ...SYNC_TABLES.map(table => db.table(table.local).toArray() as Promise<CloudRow[]>),
  ]);

  for (let index = SYNC_TABLES.length - 1; index >= 0; index--) {
    const table = SYNC_TABLES[index];
    const localRows = localSnapshots[index];
    const localKeys = new Set(localRows.map(row => getRowKey(table, row)));
    const remoteRows = cloudSnapshot.get(table.local) || [];
    for (const row of remoteRows) {
      const key = getRowKey(table, row);
      if (localKeys.has(key)) continue;
      await deleteDoc(targetDoc(table, key));
    }
  }

  for (let index = 0; index < SYNC_TABLES.length; index++) {
    const table = SYNC_TABLES[index];
    const rows = localSnapshots[index].filter(row => shouldSyncRow(table, row));
    for (const row of rows) {
      const key = getRowKey(table, row);
      await setDoc(targetDoc(table, key), toDatabaseRow(row), { merge: false });
    }
  }
  await drainPendingChanges(db);
}







