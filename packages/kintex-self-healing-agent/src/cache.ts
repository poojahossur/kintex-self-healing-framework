interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  cachedAt: number;
}

export class ResponseCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private ttlMs: number;

  constructor(ttlMs = 60000) {
    this.ttlMs = ttlMs;
  }

  public updateTtl(ttlMs: number): void {
    this.ttlMs = Math.max(1000, ttlMs);
  }

  public set<T>(key: string, value: T, customTtlMs?: number): void {
    const ttl = customTtlMs ?? this.ttlMs;
    this.store.set(key, {
      value,
      cachedAt: Date.now(),
      expiresAt: Date.now() + ttl,
    });
  }

  public get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  public hasValid(key: string): boolean {
    return this.get(key) !== null;
  }

  public invalidate(keyPrefix?: string): void {
    if (!keyPrefix) {
      this.store.clear();
      return;
    }
    for (const key of this.store.keys()) {
      if (key.startsWith(keyPrefix)) {
        this.store.delete(key);
      }
    }
  }
}
