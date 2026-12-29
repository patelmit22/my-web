export interface CacheStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface Cached<T> {
  value: T;
  savedAt: number;
  fresh: boolean;
}

const memory = new Map<string, string>();

function browserStore(): CacheStore | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const probe = '__swr_probe__';
    sessionStorage.setItem(probe, '1');
    sessionStorage.removeItem(probe);
    return {
      get: key => sessionStorage.getItem(key),
      set: (key, value) => { sessionStorage.setItem(key, value); }
    };
  } catch {
    return null;
  }
}

const fallback: CacheStore = {
  get: key => memory.get(key) ?? null,
  set: (key, value) => { memory.set(key, value); }
};

let store: CacheStore = browserStore() || fallback;

export function setCacheStore(next: CacheStore): void {
  store = next;
}

export function readCache<T>(key: string, ttlMs: number, now = Date.now()): Cached<T> | null {
  try {
    const raw = store.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { value?: T; savedAt?: number };
    if (!parsed || typeof parsed.savedAt !== 'number' || !('value' in parsed)) return null;
    return { value: parsed.value as T, savedAt: parsed.savedAt, fresh: now - parsed.savedAt < ttlMs };
  } catch {
    return null;
  }
}

export function writeCache<T>(key: string, value: T, now = Date.now()): void {
  try {
    store.set(key, JSON.stringify({ value, savedAt: now }));
  } catch {
    /* A full sessionStorage should not block the screen. */
  }
}
