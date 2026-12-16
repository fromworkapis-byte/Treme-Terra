// ===== FIRESTORE SYNC (cloud source of truth) =====
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type { Table, Transaction } from 'dexie';
import { firebaseConfigured, firestore } from '../lib/firebase';
import type { CloudSyncQueueEntry, GremioDatabase } from './index';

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
let status: SyncStatus = { state: 'connecting', message: 'Aguardando configuração do banco compartilhado.' };
let unsubscribes: Unsubscribe[] = [];
let drainTimer: number | undefined;
let isDraining = false;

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

function registerTableHooks(db: GremioDatabase, table: SyncTable): void {
  const localTable = db.table(table.local) as Table<CloudRow, string>;

  const recordChange = (transaction: Transaction, change: CloudSyncQueueEntry): void => {
    if (db.isRemoteWrite(table.local, change.key)) return;
    let changes = transactionChanges.get(transaction);
    if (!changes) { changes = new Map<string, CloudSyncQueueEntry>(); transactionChanges.set(transaction, changes); }
    changes.set(change.id, change);
    if (queuedTransactions.has(transaction)) return;
    queuedTransactions.add(transaction);
    transaction.on('complete', () => {
      const entries = Array.from(changes?.values() || []);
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
  SYNC_TABLES.forEach(table => registerTableHooks(db, table));
  window.addEventListener('online', () => void drainPendingChanges(db));
}

async function writeChanges(changes: CloudSyncQueueEntry[]): Promise<void> {
  if (!firestore) throw new Error('Firebase não está configurado.');
  const deletes = changes.filter(change => change.action === 'delete');
  const upserts = changes.filter(change => change.action === 'upsert');

  for (const table of [...SYNC_TABLES].reverse()) {
    for (const change of deletes.filter(change => change.localTable === table.local)) {
      await deleteDoc(doc(firestore, table.remote, change.key));
    }
  }

  for (const table of SYNC_TABLES) {
    const rows = upserts
      .filter(change => change.localTable === table.local && change.row)
      .filter(change => shouldSyncRow(table, change.row!));
    for (const change of rows) {
      const row = toDatabaseRow(change.row!);
      await setDoc(doc(firestore, table.remote, change.key), row, { merge: false });
    }
  }
}

async function drainPendingChanges(db: GremioDatabase): Promise<void> {
  if (!firestore || isDraining) return;
  isDraining = true;
  window.clearTimeout(drainTimer);
  try {
    while (true) {
      const batch = await db.cloudSyncQueue.toArray();
      if (!batch.length) break;
      setStatus({ state: 'syncing', message: 'Salvando alterações no banco compartilhado…' });
      await writeChanges(batch);
      for (const queued of batch) {
        const current = await db.cloudSyncQueue.get(queued.id);
        if (current?.revision === queued.revision) await db.cloudSyncQueue.delete(queued.id);
      }
    }
    setStatus({ state: 'connected', message: 'Banco compartilhado conectado.' });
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
  const snap = await getDocs(collection(firestore, table.remote));
  return snap.docs.map(d => ({ ...(d.data() as CloudRow), [table.key]: d.id })).filter(row => shouldSyncRow(table, row));
}

async function readCloudSnapshot(): Promise<Map<string, CloudRow[]>> {
  const results = await Promise.all(SYNC_TABLES.map(async table => [table.local, await readCloudTable(table)] as const));
  return new Map(results);
}

export async function initializeCloudData(db: GremioDatabase): Promise<void> {
  if (!firebaseConfigured || !firestore) throw new Error('Configure o Firebase (VITE_FIREBASE_* no ambiente).');
  setStatus({ state: 'connecting', message: 'Conectando ao banco compartilhado…' });
  const cloudSnapshot = await readCloudSnapshot();
  const hasCloudData = Array.from(cloudSnapshot.values()).some(rows => rows.length > 0);

  const queuedChanges = await db.cloudSyncQueue.toArray();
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

    // Envia s? o que falta na nuvem ou o que ? mais novo localmente (evita estourar cota).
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
      })));
    }
  }
}

function startRealtime(db: GremioDatabase): Promise<void> {
  if (!firestore) return Promise.reject(new Error('Firebase não está configurado.'));
  if (unsubscribes.length) return Promise.resolve();

  return new Promise((resolve) => {
    const readyTables = new Set<string>();
    let resolved = false;
    for (const table of SYNC_TABLES) {
      const unsub = onSnapshot(collection(firestore, table.remote), async (snapshot) => {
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
  // Não reenviar todos os registros a cada abertura: isso estoura a cota do Firestore.
  // A carga inicial/mesclagem fica em initializeCloudData; aqui só drenamos pendências locais.
  await drainPendingChanges(db);
}

export async function replaceCloudDataWithLocal(db: GremioDatabase): Promise<void> {
  if (!firestore) throw new Error('Firebase não está configurado.');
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
      await deleteDoc(doc(firestore, table.remote, key));
    }
  }

  for (let index = 0; index < SYNC_TABLES.length; index++) {
    const table = SYNC_TABLES[index];
    const rows = localSnapshots[index].filter(row => shouldSyncRow(table, row));
    for (const row of rows) {
      const key = getRowKey(table, row);
      await setDoc(doc(firestore, table.remote, key), toDatabaseRow(row), { merge: false });
    }
  }
  await drainPendingChanges(db);
}

