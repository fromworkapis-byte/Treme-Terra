import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Table, Transaction } from 'dexie';
import { supabase, supabaseConfigured } from '../lib/supabase';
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
type SyncStatus = { state: 'connecting' | 'connected' | 'syncing' | 'error'; message: string };
type CloudRow = Record<string, unknown>;

const listeners = new Set<(status: SyncStatus) => void>();
const dataListeners = new Set<() => void>();
const queuedTransactions = new WeakSet<Transaction>();
const transactionChanges = new WeakMap<Transaction, Map<string, CloudSyncQueueEntry>>();
let status: SyncStatus = {
  state: 'connecting',
  message: 'Aguardando configuração do banco compartilhado.',
};
let channel: RealtimeChannel | null = null;
let drainTimer: number | undefined;
let isDraining = false;

function setStatus(next: SyncStatus): void {
  status = next;
  listeners.forEach(listener => listener(next));
}

export function getCloudSyncStatus(): SyncStatus {
  return status;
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

function publishDataChanged(): void {
  dataListeners.forEach(listener => listener());
}

function toSnakeCase(value: string): string {
  return value.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
}

function toCamelCase(value: string): string {
  return value.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function toDatabaseRow(row: CloudRow): CloudRow {
  return Object.fromEntries(
    Object.entries(row)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [toSnakeCase(key), value]),
  );
}

function shouldSyncRow(table: SyncTable, row: CloudRow): boolean {
  return table.local !== 'auditLogs' || row.entityType !== 'USER';
}

function toLocalRow(row: CloudRow): CloudRow {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [toCamelCase(key), value]),
  );
}

function getRowKey(table: SyncTable, row: CloudRow): string {
  const key = row[table.key];
  if (typeof key !== 'string' || !key) {
    throw new Error(`Registro inválido em ${table.remote}: chave "${table.key}" ausente.`);
  }
  return key;
}

function getRowTimestamp(row: CloudRow): string {
  const updatedAt = row.updatedAt;
  const createdAt = row.createdAt;
  return typeof updatedAt === 'string'
    ? updatedAt
    : typeof createdAt === 'string'
      ? createdAt
      : '';
}

function chooseNewest(localRow: CloudRow, cloudRow: CloudRow): CloudRow {
  return getRowTimestamp(localRow) > getRowTimestamp(cloudRow) ? localRow : cloudRow;
}

function registerTableHooks(db: GremioDatabase, table: SyncTable): void {
  const localTable = db.table(table.local) as Table<CloudRow, string>;

  const recordChange = (transaction: Transaction, change: CloudSyncQueueEntry): void => {
    if (db.isRemoteWrite(table.local, change.key)) return;

    let changes = transactionChanges.get(transaction);
    if (!changes) {
      changes = new Map<string, CloudSyncQueueEntry>();
      transactionChanges.set(transaction, changes);
    }

    changes.set(change.id, change);
    if (queuedTransactions.has(transaction)) return;

    queuedTransactions.add(transaction);
    transaction.on('complete', () => {
      const entries = Array.from(changes?.values() || []);
      void db.cloudSyncQueue.bulkPut(entries).then(() => drainPendingChanges(db)).catch(error => {
        const message = error instanceof Error ? error.message : 'Erro ao guardar a fila de sincronização.';
        setStatus({ state: 'error', message });
      });
    });
  };

  const queueChange = (
    action: CloudSyncQueueEntry['action'],
    key: string,
    row?: Record<string, unknown>,
  ): CloudSyncQueueEntry => ({
    id: `${table.local}:${key}`,
    localTable: table.local,
    remoteTable: table.remote,
    action,
    key,
    row,
    revision: crypto.randomUUID(),
  });

  localTable.hook('creating', (primaryKey, row, transaction) => {
    const record = row as CloudRow;
    const key = getRowKey(table, record);
    recordChange(transaction, queueChange('upsert', key, record));
  });

  localTable.hook('updating', (modifications, primaryKey, row, transaction) => {
    const record = { ...(row as CloudRow), ...(modifications as CloudRow) };
    const key = getRowKey(table, record);
    recordChange(transaction, queueChange('upsert', key, record));
  });

  localTable.hook('deleting', (primaryKey, row, transaction) => {
    const record = row as CloudRow;
    const key = getRowKey(table, record);
    recordChange(transaction, queueChange('delete', key));
  });
}

export function registerCloudSyncHooks(db: GremioDatabase): void {
  SYNC_TABLES.forEach(table => registerTableHooks(db, table));
  window.addEventListener('online', () => void drainPendingChanges(db));
}

async function writeChanges(changes: CloudSyncQueueEntry[]): Promise<void> {
  if (!supabase) throw new Error('Supabase não está configurado.');

  const deletes = changes.filter(change => change.action === 'delete');
  const upserts = changes.filter(change => change.action === 'upsert');

  for (const table of [...SYNC_TABLES].reverse()) {
    const tableDeletes = deletes.filter(change => change.localTable === table.local);
    for (const change of tableDeletes) {
      const { error } = await supabase.from(table.remote).delete().eq(table.key, change.key);
      if (error) throw error;
    }
  }

  for (const table of SYNC_TABLES) {
    const rows = upserts
      .filter(change => change.localTable === table.local && change.row)
      .filter(change => shouldSyncRow(table, change.row!))
      .map(change => toDatabaseRow(change.row!));
    if (!rows.length) continue;

    await upsertRows(table.remote, rows);
  }
}

async function upsertRows(tableName: string, rows: CloudRow[]): Promise<void> {
  if (!supabase) throw new Error('Supabase não está configurado.');
  const batchSize = tableName === 'attachments' ? 1 : 100;
  for (let index = 0; index < rows.length; index += batchSize) {
    const { error } = await supabase
      .from(tableName)
      .upsert(rows.slice(index, index + batchSize));
    if (error) throw error;
  }
}

async function drainPendingChanges(db: GremioDatabase): Promise<void> {
  if (!supabase || isDraining) return;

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
        if (current?.revision === queued.revision) {
          await db.cloudSyncQueue.delete(queued.id);
        }
      }
    }
    setStatus({ state: 'connected', message: 'Banco compartilhado conectado.' });
  } catch (error) {
    console.error('Erro de sincronização Supabase:', error);
    const message =
      error instanceof Error
        ? error.message
        : error && typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string'
          ? (error as { message: string }).message
          : 'Erro inesperado ao sincronizar.';
    setStatus({ state: 'error', message: `Falha ao sincronizar: ${message}` });
    drainTimer = window.setTimeout(() => void drainPendingChanges(db), 5000);
  } finally {
    isDraining = false;
  }
}

async function readCloudTable(table: SyncTable): Promise<CloudRow[]> {
  if (!supabase) throw new Error('Supabase não está configurado.');

  const rows: CloudRow[] = [];
  const pageSize = 1000;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase
      .from(table.remote)
      .select('*')
      .order(table.key)
      .range(start, start + pageSize - 1);
    if (error) throw error;
    const page = data || [];
    rows.push(...page.map(row => toLocalRow(row as CloudRow)));
    if (page.length < pageSize) break;
  }
  return rows.filter(row => shouldSyncRow(table, row));
}

async function readCloudSnapshot(): Promise<Map<string, CloudRow[]>> {
  const results = await Promise.all(SYNC_TABLES.map(async table => [
    table.local,
    await readCloudTable(table),
  ] as const));
  return new Map(results);
}

export async function initializeCloudData(db: GremioDatabase): Promise<void> {
  if (!supabaseConfigured || !supabase) {
    throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY na Vercel.');
  }

  setStatus({ state: 'connecting', message: 'Conectando ao banco compartilhado…' });
  const cloudSnapshot = await readCloudSnapshot();
  const hasCloudData = Array.from(cloudSnapshot.values()).some(rows => rows.length > 0);

  if (hasCloudData) {
    const queuedChanges = await db.cloudSyncQueue.toArray();
    const pendingDeletes = new Set(
      queuedChanges
        .filter(change => change.action === 'delete')
        .map(change => `${change.localTable}:${change.key}`),
    );

    for (const table of SYNC_TABLES) {
      const localRows = await db.table(table.local).toArray() as CloudRow[];
      const safeLocalRows = localRows.filter(row => shouldSyncRow(table, row));
      const cloudRows = cloudSnapshot.get(table.local) || [];
      const merged = new Map<string, CloudRow>();

      safeLocalRows.forEach(row => merged.set(getRowKey(table, row), row));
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

      if (rows.length) {
        await upsertRows(table.remote, rows.map(toDatabaseRow));
      }
    }
  }
}

function startRealtime(db: GremioDatabase): Promise<void> {
  if (!supabase) return Promise.reject(new Error('Supabase não está configurado.'));
  if (channel) return Promise.resolve();

  let subscription = supabase.channel('gremio-shared-data');
  for (const table of SYNC_TABLES) {
    subscription = subscription.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: table.remote },
      async payload => {
        const oldRow = toLocalRow((payload.old || {}) as CloudRow);
        const newRow = toLocalRow((payload.new || {}) as CloudRow);
        const row = payload.eventType === 'DELETE' ? oldRow : newRow;
        if (!shouldSyncRow(table, row)) return;
        const key = row[table.key];
        if (typeof key !== 'string' || !key) return;

        try {
          await db.applyRemoteWrite(table.local, key, async () => {
            if (payload.eventType === 'DELETE') {
              await db.table(table.local).delete(key);
            } else {
              await db.table(table.local).put(row);
            }
          });
          publishDataChanged();
        } catch (error) {
          console.error('Erro realtime Supabase:', error);
          const message =
            error instanceof Error
              ? error.message
              : error && typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string'
                ? (error as { message: string }).message
                : 'Erro ao atualizar dados locais.';
          setStatus({ state: 'error', message: `Falha ao receber atualização: ${message}` });
        }
      },
    );
  }

  return new Promise((resolve, reject) => {
    channel = subscription.subscribe(channelStatus => {
      if (channelStatus === 'SUBSCRIBED') {
        setStatus({ state: 'connected', message: 'Banco compartilhado conectado.' });
        void drainPendingChanges(db);
        resolve();
      } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') {
        setStatus({ state: 'error', message: 'Conexão em tempo real perdida. Tentando reconectar…' });
        channel = null;
        reject(new Error('Supabase não conseguiu iniciar a sincronização em tempo real.'));
      }
    });
  });
}

export async function startCloudSync(db: GremioDatabase): Promise<void> {
  if (!supabase) throw new Error('Supabase não está configurado.');
  await startRealtime(db);
  for (const table of SYNC_TABLES) {
    const rows = (await db.table(table.local).toArray() as CloudRow[])
      .filter(row => shouldSyncRow(table, row));
    if (!rows.length) continue;
    await upsertRows(table.remote, rows.map(toDatabaseRow));
  }
  await drainPendingChanges(db);
}

export async function replaceCloudDataWithLocal(db: GremioDatabase): Promise<void> {
  if (!supabase) throw new Error('Supabase não está configurado.');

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
      const { error } = await supabase.from(table.remote).delete().eq(table.key, key);
      if (error) throw error;
    }
  }

  for (let index = 0; index < SYNC_TABLES.length; index++) {
    const table = SYNC_TABLES[index];
    const rows = localSnapshots[index].filter(row => shouldSyncRow(table, row));
    if (!rows.length) continue;
    await upsertRows(table.remote, rows.map(toDatabaseRow));
  }
  await drainPendingChanges(db);
}
