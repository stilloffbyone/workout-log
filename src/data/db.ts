import { DEFAULT_SPREADSHEET_ID } from '../domain/config.ts';
import { DEFAULT_WARMUPS } from '../domain/warmup.ts';
import {
  BASIS_ID,
  META_ID,
  SESSIONS_ID,
  SETTINGS_ID,
  WARMUPS_ID,
  type CoachEntry,
  type Draft,
  type LoggedSet,
  type Meta,
  type PlanRow,
  type ProgramBasis,
  type Settings,
  type WarmupTable,
} from '../domain/types.ts';

const DB_NAME = 'workout-log';
const DB_VERSION = 1;

export interface LoadedData {
  settings: Settings;
  meta: Meta;
  basis: ProgramBasis | null;
  warmups: WarmupTable;
  plan: PlanRow[];
  coach: CoachEntry[];
  remoteSets: LoggedSet[];
  drafts: Draft[];
  knownSessionIds: string[];
}

export interface WorkoutDb {
  load(): Promise<LoadedData>;
  saveSettings(settings: Settings): Promise<void>;
  saveMeta(meta: Meta): Promise<void>;
  putDraft(draft: Draft): Promise<void>;
  deleteDraft(id: string): Promise<void>;
  savePlan(rows: PlanRow[]): Promise<void>;
  saveCoach(rows: CoachEntry[]): Promise<void>;
  saveSnapshot(input: {
    basis: ProgramBasis;
    warmups: WarmupTable;
    plan: PlanRow[];
    coach: CoachEntry[];
    remoteSets: LoggedSet[];
    knownSessionIds: string[];
  }): Promise<void>;
  close(): void;
}

export function defaultSettings(): Settings {
  return {
    id: SETTINGS_ID,
    theme: 'system',
    barWeight: 45,
    rounding: 2.5,
    spreadsheetId: DEFAULT_SPREADSHEET_ID,
    clientId: '',
    previewSessionId: null,
  };
}

export function createDatabase(): WorkoutDb {
  let connection: Promise<IDBDatabase> | null = null;

  function open(): Promise<IDBDatabase> {
    if (!connection) {
      connection = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => upgrade(request.result);
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            connection = null;
          };
          resolve(db);
        };
        request.onerror = () => {
          connection = null;
          reject(request.error ?? new Error('Could not open the local database.'));
        };
      });
    }
    return connection;
  }

  async function load(): Promise<LoadedData> {
    const db = await open();
    await seedIfEmpty(db);
    const [settings, meta, basisRecord, warmupRecord, sessionRecord, plan, coach, remoteSets, drafts] = await Promise.all([
      getOne<Settings>(db, 'kv', SETTINGS_ID),
      getOne<Meta>(db, 'kv', META_ID),
      getOne<ProgramBasis & { id: string }>(db, 'kv', BASIS_ID),
      getOne<WarmupTable & { id: string }>(db, 'kv', WARMUPS_ID),
      getOne<{ id: string; ids: string[] }>(db, 'kv', SESSIONS_ID),
      getAll<PlanRow>(db, 'plan'),
      getAll<CoachEntry>(db, 'coach'),
      getAll<LoggedSet>(db, 'remoteSets'),
      getAll<Draft>(db, 'drafts'),
    ]);
    if (!settings || !meta) throw new Error('The local database did not finish setting up.');
    return {
      settings,
      meta,
      basis: basisRecord?.summary ? stripId(basisRecord) : null,
      warmups: warmupRecord ? stripId(warmupRecord) : DEFAULT_WARMUPS,
      plan,
      coach,
      remoteSets,
      drafts,
      knownSessionIds: sessionRecord?.ids ?? [],
    };
  }

  return {
    load,
    saveSettings(settings) {
      return putKv({ ...settings, id: SETTINGS_ID });
    },
    saveMeta(meta) {
      return putKv({ ...meta, id: META_ID });
    },
    putDraft(draft) {
      return mutate(['drafts'], (tx) => {
        tx.objectStore('drafts').put(draft);
      });
    },
    deleteDraft(id) {
      return mutate(['drafts'], (tx) => {
        tx.objectStore('drafts').delete(id);
      });
    },
    savePlan(rows) {
      return mutate(['plan'], (tx) => replaceAll(tx.objectStore('plan'), rows));
    },
    saveCoach(rows) {
      return mutate(['coach'], (tx) => replaceAll(tx.objectStore('coach'), rows));
    },
    saveSnapshot(input) {
      return mutate(['kv', 'plan', 'coach', 'remoteSets'], (tx) => {
        tx.objectStore('kv').put({ id: BASIS_ID, ...input.basis });
        tx.objectStore('kv').put({ id: WARMUPS_ID, ...input.warmups });
        tx.objectStore('kv').put({ id: SESSIONS_ID, ids: input.knownSessionIds });
        replaceAll(tx.objectStore('plan'), input.plan);
        replaceAll(tx.objectStore('coach'), input.coach);
        replaceAll(tx.objectStore('remoteSets'), input.remoteSets);
      });
    },
    close() {
      void connection?.then((db) => db.close());
      connection = null;
    },
  };

  function putKv(value: { id: string }): Promise<void> {
    return mutate(['kv'], (tx) => {
      tx.objectStore('kv').put(value);
    });
  }

  async function mutate(stores: string[], write: (tx: IDBTransaction) => void): Promise<void> {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(stores, 'readwrite');
      write(tx);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Could not save.'));
      tx.onabort = () => reject(tx.error ?? new Error('Save was aborted.'));
    });
  }
}

function upgrade(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'id' });
  if (!db.objectStoreNames.contains('plan')) db.createObjectStore('plan', { keyPath: 'rowNumber' });
  if (!db.objectStoreNames.contains('coach')) db.createObjectStore('coach', { keyPath: 'rowNumber' });
  if (!db.objectStoreNames.contains('remoteSets')) db.createObjectStore('remoteSets', { keyPath: 'id' });
  if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' });
}

function seedIfEmpty(db: IDBDatabase): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['kv'], 'readwrite');
    const store = tx.objectStore('kv');
    const request = store.get(SETTINGS_ID);
    request.onsuccess = () => {
      if (request.result) return;
      const now = new Date().toISOString();
      store.put(defaultSettings());
      const meta: Meta = {
        id: META_ID,
        installedAt: now,
        lastSyncAt: null,
        token: null,
        tokenExpiresAt: null,
        finishedSessionIds: [],
      };
      store.put(meta);
      store.put({ id: WARMUPS_ID, ...DEFAULT_WARMUPS });
      store.put({ id: SESSIONS_ID, ids: [] });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not set up the log.'));
    tx.onabort = () => reject(tx.error ?? new Error('Could not set up the log.'));
  });
}

function stripId<T extends { id: string }>(record: T): Omit<T, 'id'> {
  const copy: Record<string, unknown> = { ...record };
  delete copy.id;
  return copy as Omit<T, 'id'>;
}

function replaceAll(store: IDBObjectStore, rows: unknown[]): void {
  store.clear();
  for (const row of rows) store.put(row);
}

function getAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, 'readonly').objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error ?? new Error('Could not read the log.'));
  });
}

function getOne<T>(db: IDBDatabase, store: string, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, 'readonly').objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error ?? new Error('Could not read the log.'));
  });
}
