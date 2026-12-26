import { expect, test } from 'vitest'
import { suggest } from '../../src/suggest'
import { matchName } from '../../supabase/functions/mcp/match'

test('suggestions rank prefix, then word start, then popularity', () => {
  const products = [
    { name: 'שוקו חלב', use_count: 50 },
    { name: 'חלב', use_count: 1 },
    { name: 'חלבה', use_count: 5 },
    { name: 'לחם', use_count: 9 },
  ]
  expect(suggest(products, 'חל')).toEqual(['חלבה', 'חלב', 'שוקו חלב'])
  expect(suggest(products, 'חלב')).toEqual(['חלבה', 'שוקו חלב'])
  expect(suggest(products, ' ')).toEqual([])
})

test('an exact name wins over names that contain it', () => {
  const rows = [{ name: 'חלב' }, { name: 'חלב סויה' }, { name: 'Bread' }]
  expect(matchName(rows, ' חלב ')).toEqual([{ name: 'חלב' }])
  expect(matchName(rows, 'סויה')).toEqual([{ name: 'חלב סויה' }])
  expect(matchName(rows, 'BREAD')).toHaveLength(1)
  expect(matchName(rows, 'ביצים')).toEqual([])
})
