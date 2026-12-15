/** Creates a value the first time it is needed and returns the same one from then on. */
export function once<T>(create: () => T): () => T {
  let value: T | undefined
  return () => (value ??= create())
}
