let dbPromise: Promise<IDBDatabase> | null = null;
function database() {
  return (dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("bodybeat", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("local");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}
export async function readLocal<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await database();
    return await new Promise<T>((resolve, reject) => {
      const r = db.transaction("local").objectStore("local").get(key);
      r.onsuccess = () => resolve(r.result ?? fallback);
      r.onerror = () => reject(r.error);
    });
  } catch {
    return fallback;
  }
}
export async function writeLocal(key: string, value: unknown) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("local", "readwrite");
    tx.objectStore("local").put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
