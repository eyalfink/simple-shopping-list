export function normalize(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** Rows whose name equals the query or, failing that, contains it. */
export function matchName<T extends { name: string }>(rows: T[], query: string): T[] {
  const wanted = normalize(query)
  if (!wanted) return []
  const exact = rows.filter((row) => normalize(row.name) === wanted)
  return exact.length ? exact : rows.filter((row) => normalize(row.name).includes(wanted))
}
