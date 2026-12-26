import { expect, test } from 'vitest'
import { applyOp, isPermanentFailure, type Item, type Tables } from '../../src/ops'

const item = (id: string, list_id = 'l1'): Item => ({
  id,
  list_id,
  name: id,
  quantity: '',
  checked: false,
  image_path: null,
  created_at: '',
  updated_at: '',
})
const tables: Tables = {
  lists: [
    { id: 'l1', name: 'a', created_at: '' },
    { id: 'l2', name: 'b', created_at: '' },
  ],
  items: [item('i1'), item('i2', 'l2')],
}

test('inserting a row the snapshot already has does not duplicate it', () => {
  expect(applyOp(tables, { table: 'items', kind: 'insert', row: item('i1') }).items).toHaveLength(2)
  expect(applyOp(tables, { table: 'items', kind: 'insert', row: item('i3') }).items).toHaveLength(3)
})

test('update changes only its row and leaves the input untouched', () => {
  const next = applyOp(tables, { table: 'items', kind: 'update', id: 'i1', values: { checked: true } })
  expect(next.items.map((i) => i.checked)).toEqual([true, false])
  expect(tables.items[0].checked).toBe(false)
})

test('deleting a list deletes its items', () => {
  const next = applyOp(tables, { table: 'lists', kind: 'delete', id: 'l1' })
  expect(next.lists.map((l) => l.id)).toEqual(['l2'])
  expect(next.items.map((i) => i.id)).toEqual(['i2'])
})

test('only refusals of the edit itself are permanent', () => {
  expect([400, 403, 409].map(isPermanentFailure)).toEqual([true, true, true])
  expect([0, 401, 408, 429, 500, 503].some(isPermanentFailure)).toBe(false)
})
