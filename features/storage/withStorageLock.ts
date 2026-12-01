// Web Locks release automatically when a tab closes. Older browser engines
// serialize readwrite IndexedDB transactions across connections instead.
const pending = new Map<string, Promise<unknown>>();
let database: Promise<IDBDatabase> | undefined;

function lockDatabase(): Promise<IDBDatabase> {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("nova-local-mutation-locks", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("locks");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        resolve(db);
      };
    }).catch(error => { database = undefined; throw error; });
  }
  return database;
}

async function withDatabaseLock<T>(key: string, action: () => Promise<T>): Promise<T> {
  const db = await lockDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction("locks", "readwrite");
    const store = tx.objectStore("locks");
    let started = false;
    let finished = false;
    let result: T;
    tx.onabort = () => reject(tx.error ?? Error("Local storage lock interrupted."));
    tx.oncomplete = () => resolve(result);
    // The first read cannot run until earlier writers have finished. Keep the
    // transaction alive across awaits. No user data is stored in this database.
    function hold() {
      store.get(key).onsuccess = () => {
        if (finished) return;
        if (!started) {
          started = true;
          Promise.resolve().then(action).then(
            value => { result = value; finished = true; },
            error => { finished = true; reject(error); tx.abort(); },
          );
        }
        hold();
      };
    }
    hold();
  });
}

export async function withStorageLock<T>(key: string, action: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks) return await navigator.locks.request(key, action);
  if (typeof document !== "undefined") {
    if (typeof indexedDB === "undefined") return Promise.reject(Error("Cross-tab storage is unavailable."));
    return withDatabaseLock(key, action);
  }
  const run = Promise.resolve(pending.get(key)).catch(() => undefined).then(action);
  pending.set(key, run);
  const release = () => { if (pending.get(key) === run) pending.delete(key); };
  void run.then(release, release);
  return run;
}
