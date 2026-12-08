type Entry<T> = { at: number; value: T };

const store = new Map<string, Entry<unknown>>();

export async function cached<T>(key: string, ttlMs: number, fresh: boolean, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key) as Entry<T> | undefined;
  if (!fresh && hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = await fn();
  store.set(key, { at: Date.now(), value });
  return value;
}

export const CACHE_TTL_MS = 10_000;
