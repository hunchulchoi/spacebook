/** Time-window dedupe: keys repeat-suppressed for `windowMs`. */
export class Dedupe {
  private seen = new Map<string, number>();

  constructor(private windowMs: number) {}

  /** true = first (or expired) occurrence → allow; false = duplicate */
  check(key: string, nowMs = Date.now()): boolean {
    // prune expired keys so long sessions don't grow the map forever
    for (const [k, t] of this.seen) {
      if (nowMs - t >= this.windowMs) this.seen.delete(k);
    }
    const last = this.seen.get(key);
    if (last !== undefined && nowMs - last < this.windowMs) return false;
    this.seen.set(key, nowMs);
    return true;
  }

  get size(): number {
    return this.seen.size;
  }
}
