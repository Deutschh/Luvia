// Bounded circular history, acquisition never depends on React rendering.
export class CircularHistory<T> {
  private values: (T | undefined)[];
  private head = 0;
  size = 0;
  constructor(readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) throw new Error('Capacidade de histórico inválida.');
    this.values = Array(capacity);
  }
  push(value: T) {
    this.values[(this.head + this.size) % this.capacity] = value;
    if (this.size < this.capacity) this.size++;
    else this.head = (this.head + 1) % this.capacity;
  }
  snapshot(): readonly T[] {
    return Array.from({ length: this.size }, (_, i) => this.values[(this.head + i) % this.capacity]!);
  }
  clear() { this.values = Array(this.capacity); this.head = 0; this.size = 0; }
}
