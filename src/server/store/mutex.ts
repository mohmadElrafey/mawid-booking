/** Runs work one at a time per key. Keys are taken in sorted order, so two holders cannot block each other. */
export class KeyedMutex {
  private readonly tails = new Map<string, Promise<void>>()

  async run<T>(keys: string[], work: () => Promise<T>): Promise<T> {
    const releases: (() => void)[] = []
    for (const key of [...new Set(keys)].sort()) releases.push(await this.acquire(key))
    try {
      return await work()
    } finally {
      for (const release of releases.reverse()) release()
    }
  }

  private async acquire(key: string): Promise<() => void> {
    const previous = this.tails.get(key) ?? Promise.resolve()
    let open = () => {}
    const tail = new Promise<void>((resolve) => {
      open = resolve
    })
    this.tails.set(key, tail)
    await previous
    return () => {
      if (this.tails.get(key) === tail) this.tails.delete(key)
      open()
    }
  }
}
