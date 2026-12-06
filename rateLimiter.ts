export interface Clock {
  now(): number;
}

interface Bucket {
  tokens: number;
  updatedAt: number;
}

export class RateLimiter {
  private buckets = new Map<string, Bucket>();

  constructor(
    private capacity = 20,
    private refillPerSec = 5,
    private clock: Clock = { now: () => Date.now() },
    private maxBuckets = 10000
  ) {}

  private get idleTtlMs(): number {
    return this.refillPerSec > 0 ? (this.capacity / this.refillPerSec) * 1000 : Infinity;
  }

  private pruneExpired(now: number): void {
    const ttlMs = this.idleTtlMs;
    if (!Number.isFinite(ttlMs)) {
      return;
    }
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.updatedAt >= ttlMs) {
        this.buckets.delete(key);
      } else {
        break;
      }
    }
  }

  get trackedKeys(): number {
    this.pruneExpired(this.clock.now());
    return this.buckets.size;
  }

  allow(key: string): boolean {
    const now = this.clock.now();
    this.pruneExpired(now);

    let bucket = this.buckets.get(key);
    if (bucket) {
      this.buckets.delete(key);
      this.buckets.set(key, bucket);
    } else {
      while (this.buckets.size >= this.maxBuckets && this.maxBuckets > 0) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey === undefined) {
          break;
        }
        this.buckets.delete(oldestKey);
      }
      bucket = { tokens: this.capacity, updatedAt: now };
      if (this.maxBuckets > 0) {
        this.buckets.set(key, bucket);
      }
    }

    const elapsedSec = (now - bucket.updatedAt) / 1000;
    bucket.tokens = Math.min(this.capacity, bucket.tokens + elapsedSec * this.refillPerSec);
    bucket.updatedAt = now;
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return true;
    }
    return false;
  }
}
