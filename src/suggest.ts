export interface Product {
  name: string
  use_count: number
}

/** Products matching the typed text: names that start with it, then words, then anywhere. */
export function suggest(products: Product[], query: string, limit = 6): string[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const rank = (name: string) => {
    const n = name.toLowerCase()
    if (n.startsWith(q)) return 0
    if (n.includes(' ' + q)) return 1
    return n.includes(q) ? 2 : 3
  }
  return products
    .map((p) => ({ ...p, rank: rank(p.name) }))
    .filter((p) => p.rank < 3 && p.name.toLowerCase() !== q)
    .sort((a, b) => a.rank - b.rank || b.use_count - a.use_count)
    .slice(0, limit)
    .map((p) => p.name)
}
