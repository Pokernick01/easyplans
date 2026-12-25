/** The value all items share, or null when they differ. */
export function shared<T, V>(items: T[], get: (item: T) => V): V | null {
  const first = get(items[0]);
  return items.every((item) => get(item) === first) ? first : null;
}
