/**
 * Sabit boyutlu, GC üretmeyen nesne havuzu (ring allocator).
 * Her karede `new` veya `splice()` kullanmadan slotları yeniden kullanır.
 */
export class SlotPool<T extends { active: boolean }> {
  readonly items: readonly T[];
  private cursor = 0;

  constructor(capacity: number, factory: (index: number) => T) {
    const safeCap = Math.max(1, Math.trunc(capacity));
    const arr: T[] = new Array<T>(safeCap);
    for (let i = 0; i < safeCap; i++) {
      const item = factory(i);
      item.active = false;
      arr[i] = item;
    }
    this.items = arr;
  }

  get capacity(): number {
    return this.items.length;
  }

  acquire(maxActive?: number): T {
    const limit = maxActive ? Math.max(1, Math.min(this.items.length, maxActive)) : this.items.length;
    for (let i = 0; i < limit; i++) {
      const idx = (this.cursor + i) % limit;
      const item = this.items[idx]!;
      if (!item.active) {
        this.cursor = (idx + 1) % limit;
        item.active = true;
        return item;
      }
    }
    // Kapasite doluysa en eski slotu üzerine yaz (zero-GC wrap)
    const idx = this.cursor % limit;
    const item = this.items[idx]!;
    this.cursor = (idx + 1) % limit;
    item.active = true;
    return item;
  }

  countActive(): number {
    let n = 0;
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i]!.active) n += 1;
    }
    return n;
  }

  clear(onRelease?: (item: T) => void): void {
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i]!;
      if (item.active && onRelease) onRelease(item);
      item.active = false;
    }
    this.cursor = 0;
  }
}
