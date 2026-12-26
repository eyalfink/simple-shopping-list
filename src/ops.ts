// Edits are queued as operations and replayed in order, so the app keeps
// working offline. What the user sees is the last server snapshot with the
// queued operations applied on top.

export interface List {
  id: string
  name: string
  created_at: string
}

export interface Item {
  id: string
  list_id: string
  name: string
  quantity: string
  checked: boolean
  image_path: string | null
  created_at: string
  updated_at: string
}

export interface Tables {
  lists: List[]
  items: Item[]
}

type Change<T extends keyof Tables> =
  | { table: T; kind: 'insert'; row: Tables[T][number] }
  | { table: T; kind: 'update'; id: string; values: Partial<Tables[T][number]> }
  | { table: T; kind: 'delete'; id: string }

export type Op = Change<'lists'> | Change<'items'>

export function applyOp(tables: Tables, op: Op): Tables {
  let rows: { id: string }[] = tables[op.table]
  if (op.kind === 'insert') {
    if (!rows.some((r) => r.id === op.row.id)) rows = [...rows, op.row]
  } else if (op.kind === 'update') {
    rows = rows.map((r) => (r.id === op.id ? { ...r, ...op.values } : r))
  } else {
    rows = rows.filter((r) => r.id !== op.id)
  }
  const next = { ...tables, [op.table]: rows } as Tables
  if (op.table === 'lists' && op.kind === 'delete') {
    next.items = next.items.filter((i) => i.list_id !== op.id)
  }
  return next
}

/** The server refused the edit itself, so sending it again cannot succeed. */
export function isPermanentFailure(status: number): boolean {
  return status >= 400 && status < 500 && ![401, 408, 429].includes(status)
}
