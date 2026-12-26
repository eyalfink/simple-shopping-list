// MCP server that lets an AI agent read and edit the shopping lists of the user
// who connected it. Every query runs with that user's token, so the database's
// row level security limits the agent to that user's household.
import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@^2.0.0'
import { pipeline } from 'npm:@supabase/middleware@1'
import { withOAuthProtectedResource, withSupabase } from 'npm:@supabase/server@1'
import { z } from 'npm:zod@^4.3.6'
import { matchName, normalize } from './match.ts'

type Row = { id: string; name: string }
type Item = Row & { quantity: string }
// deno-lint-ignore no-explicit-any
type Db = any

const listParam = z
  .string()
  .optional()
  .describe('List name. May be omitted when the household has only one list.')

function text(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value) }] }
}

/** Turns thrown errors into tool errors the agent can read out or act on. */
function tool<A>(run: (args: A) => Promise<unknown>) {
  return async (args: A) => {
    try {
      return text(await run(args))
    } catch (error) {
      return { ...text({ error: (error as Error).message }), isError: true }
    }
  }
}

async function rows<T>(query: PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data ?? []
}

const allLists = (db: Db) => rows<Row>(db.from('lists').select('id, name').order('created_at'))

async function findList(db: Db, name?: string): Promise<Row> {
  const lists = await allLists(db)
  const names = lists.map((l) => l.name).join(', ')
  if (!name) {
    if (lists.length === 1) return lists[0]
    throw new Error(lists.length ? `Which list? Available lists: ${names}` : 'There are no lists yet')
  }
  const found = matchName(lists, name)
  if (found.length === 1) return found[0]
  throw new Error(`${found.length ? 'More than one list matches' : 'No list named'} "${name}". Available lists: ${names}`)
}

const activeItems = (db: Db, listId: string) =>
  rows<Item>(
    db.from('items').select('id, name, quantity').eq('list_id', listId).eq('checked', false).order('created_at'),
  )

/** Resolves spoken names to active items; names that are missing or ambiguous are reported, not guessed. */
async function resolveItems(db: Db, listId: string, names: string[]) {
  const items = await activeItems(db, listId)
  const matched = new Map<string, Item>()
  const not_found: string[] = []
  const ambiguous: { name: string; candidates: string[] }[] = []
  for (const name of names) {
    const found = matchName(items, name)
    if (found.length === 0) not_found.push(name)
    // Entries that share one name are the same product added twice, so all of them match.
    else if (new Set(found.map((i) => normalize(i.name))).size === 1) found.forEach((i) => matched.set(i.id, i))
    else ambiguous.push({ name, candidates: found.map((i) => i.name) })
  }
  return { ids: [...matched.keys()], names: [...matched.values()].map((i) => i.name), not_found, ambiguous }
}

function createServer(db: Db) {
  const server = new McpServer({ name: 'shopping-list', version: '1.0.0' })

  server.registerTool(
    'get_lists',
    {
      description: "Get the names of the household's shopping lists.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    tool(async () => ({ lists: (await allLists(db)).map((l) => l.name) })),
  )

  server.registerTool(
    'get_items',
    {
      description: 'Read the items that still need to be bought from a shopping list.',
      inputSchema: z.object({ list: listParam }),
      annotations: { readOnlyHint: true },
    },
    tool(async ({ list }: { list?: string }) => {
      const target = await findList(db, list)
      const items = await activeItems(db, target.id)
      return { list: target.name, items: items.map(({ name, quantity }) => ({ name, quantity })) }
    }),
  )

  server.registerTool(
    'add_items',
    {
      description:
        'Add items to a shopping list. Pass one entry per product, in the language the user used. ' +
        'An item that is already on the list is not duplicated; its quantity is updated if one is given.',
      inputSchema: z.object({
        list: listParam,
        items: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(200),
              quantity: z.string().trim().max(50).optional().describe('Free text, such as "2" or "1 kg"'),
            }),
          )
          .min(1)
          .max(50),
      }),
      annotations: { destructiveHint: false },
    },
    tool(async ({ list, items }: { list?: string; items: { name: string; quantity?: string }[] }) => {
      const target = await findList(db, list)
      const existing = new Map((await activeItems(db, target.id)).map((i) => [normalize(i.name), i]))
      const fresh = new Map<string, { list_id: string; name: string; quantity: string }>()
      const already_on_list: string[] = []
      for (const { name, quantity } of items) {
        const key = normalize(name)
        const current = existing.get(key)
        if (current) {
          already_on_list.push(current.name)
          if (quantity) await rows(db.from('items').update({ quantity }).eq('id', current.id).select('id'))
        } else {
          fresh.set(key, { list_id: target.id, name, quantity: quantity ?? '' })
        }
      }
      if (fresh.size) await rows(db.from('items').insert([...fresh.values()]).select('id'))
      return { list: target.name, added: [...fresh.values()].map((i) => i.name), already_on_list }
    }),
  )

  const namesInput = z.object({ list: listParam, names: z.array(z.string().min(1)).min(1).max(50) })
  type NamesArgs = { list?: string; names: string[] }

  server.registerTool(
    'mark_items_bought',
    {
      description: 'Mark items as bought. They leave the active list and stay in its history.',
      inputSchema: namesInput,
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    tool(async ({ list, names }: NamesArgs) => {
      const target = await findList(db, list)
      const { ids, names: bought, ...unresolved } = await resolveItems(db, target.id, names)
      if (ids.length) await rows(db.from('items').update({ checked: true }).in('id', ids).select('id'))
      return { list: target.name, bought, ...unresolved }
    }),
  )

  server.registerTool(
    'remove_items',
    {
      description:
        'Delete items from a shopping list without buying them. Use mark_items_bought for items that were bought.',
      inputSchema: namesInput,
      annotations: { destructiveHint: true },
    },
    tool(async ({ list, names }: NamesArgs) => {
      const target = await findList(db, list)
      const { ids, names: removed, ...unresolved } = await resolveItems(db, target.id, names)
      if (ids.length) await rows(db.from('items').delete().in('id', ids).select('id'))
      return { list: target.name, removed, ...unresolved }
    }),
  )

  return server
}

Deno.serve(
  pipeline(
    [withOAuthProtectedResource(), withSupabase({ auth: 'user' })],
    (req: Request, { supabase }: { supabase: Db }) => createMcpHandler(() => createServer(supabase)).fetch(req),
  ),
)
