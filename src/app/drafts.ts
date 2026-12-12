import type { ViewMode } from '../editor/source';

export interface Draft {
  id: string;
  owner: string;
  name: string;
  path: string | null;
  text: string;
  mode: ViewMode;
  updated: number;
}

export const sessionId = 'inkdown-' + crypto.randomUUID();

// Reserve a session while this window lives. Other windows must not offer
// recovery for a document that is still being edited.
if (navigator.locks) {
  void navigator.locks.request(sessionId, () => new Promise<void>(() => {}));
}

let pending: Promise<IDBDatabase> | undefined;
function database() {
  return pending ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('inkdown-local', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('drafts', mode);
    const request = run(tx.objectStore('drafts'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

export const writeDraft = (draft: Draft) => transaction('readwrite', store => store.put(draft));
export const removeDraft = (id: string) => transaction('readwrite', store => store.delete(id));

export async function availableDrafts(): Promise<Draft[]> {
  const rows = await transaction<Draft[]>('readonly', store => store.getAll());
  const locks = await navigator.locks?.query();
  const live = new Set(locks?.held?.map(lock => lock.name));
  return rows
    .filter(row => row.owner !== sessionId && !live.has(row.owner))
    .sort((a, b) => a.updated - b.updated);
}
