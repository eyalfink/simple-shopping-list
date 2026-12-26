// Runs against the local stack: `npx supabase start` first.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { beforeAll, expect, test } from 'vitest'

const status = JSON.parse(
  execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
)
const url: string = status.API_URL
const key: string = status.PUBLISHABLE_KEY

async function newUser() {
  const client = createClient(url, key, { auth: { persistSession: false } })
  const { data, error } = await client.auth.signUp({ email: `${randomUUID()}@example.com`, password: 'secret-pass-1' })
  if (error) throw error
  return { client, id: data.user!.id }
}

async function newHousehold(client: SupabaseClient, listName = 'בית') {
  const household = await client.rpc('create_household', { household_name: 'home', list_name: listName }).throwOnError()
  const list = await client.from('lists').select('id').single().throwOnError()
  return { householdId: household.data as string, listId: list.data!.id as string }
}

type User = Awaited<ReturnType<typeof newUser>>
let alice: User, bob: User, eve: User
let home: { householdId: string; listId: string }
let eveHome: typeof home

beforeAll(async () => {
  ;[alice, bob, eve] = await Promise.all([newUser(), newUser(), newUser()])
  home = await newHousehold(alice.client)
  eveHome = await newHousehold(eve.client)
  const { data: token } = await alice.client.rpc('create_invite').throwOnError()
  await bob.client.rpc('accept_invite', { invite_token: token }).throwOnError()
})

test('household members share items; outsiders see and change nothing', async () => {
  const id = randomUUID()
  await alice.client.from('items').insert({ id, list_id: home.listId, name: 'חלב' }).throwOnError()

  const seen = await bob.client.from('items').select('name').eq('id', id).throwOnError()
  expect(seen.data).toEqual([{ name: 'חלב' }])

  for (const table of ['households', 'household_members', 'lists', 'items', 'product_history']) {
    const { data } = await eve.client.from(table).select('*').throwOnError()
    expect(JSON.stringify(data)).not.toContain(home.householdId)
    expect(JSON.stringify(data)).not.toContain(home.listId)
  }
  const update = await eve.client.from('items').update({ name: 'x' }).eq('id', id).select()
  expect(update.data).toEqual([])
  const insert = await eve.client.from('items').insert({ list_id: home.listId, name: 'x' })
  expect(insert.error?.code).toBe('42501')
  const move = await eve.client.from('lists').update({ household_id: home.householdId }).eq('id', eveHome.listId)
  expect(move.error?.code).toBe('42501')
})

test('membership cannot be written directly, and invites cannot be read', async () => {
  const join = await eve.client.from('household_members').insert({ user_id: eve.id, household_id: home.householdId })
  expect(join.error?.code).toBe('42501')
  expect((await eve.client.from('household_invites').select('*')).error?.code).toBe('42501')
  const bad = await eve.client.rpc('accept_invite', { invite_token: randomUUID() })
  expect(bad.error?.message).toBe('invalid_invite')
})

test('visitors who are not signed in get nothing', async () => {
  const anon = createClient(url, key)
  expect((await anon.from('items').select('*')).error).toBeTruthy()
  expect((await anon.rpc('create_household', { household_name: 'x', list_name: 'x' })).error).toBeTruthy()
})

test('product history counts additions', async () => {
  const name = `product ${randomUUID()}`
  for (let i = 0; i < 2; i++) {
    await alice.client.from('items').insert({ list_id: home.listId, name: ` ${name} ` }).throwOnError()
  }
  const { data } = await bob.client.from('product_history').select('use_count').eq('name', name).throwOnError()
  expect(data).toEqual([{ use_count: 2 }])
})

test('a removed member loses access, open invites die, and the last one out deletes the household', async () => {
  const [owner, guest] = await Promise.all([newUser(), newUser()])
  const { listId } = await newHousehold(owner.client)
  const { data: token } = await owner.client.rpc('create_invite').throwOnError()
  await guest.client.rpc('accept_invite', { invite_token: token }).throwOnError()

  await eve.client.rpc('remove_member', { member_id: guest.id }).throwOnError()
  expect((await guest.client.from('lists').select('id')).data).toHaveLength(1)

  await owner.client.rpc('remove_member', { member_id: guest.id }).throwOnError()
  expect((await guest.client.from('lists').select('id')).data).toEqual([])
  expect((await guest.client.rpc('accept_invite', { invite_token: token })).error?.message).toBe('invalid_invite')

  await owner.client.rpc('remove_member', { member_id: owner.id }).throwOnError()
  const admin = createClient(url, status.SECRET_KEY)
  expect((await admin.from('lists').select('id').eq('id', listId)).data ?? []).toEqual([])
})

test('images are private to the household', async () => {
  const path = `${home.householdId}/${randomUUID()}.jpg`
  const file = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' })
  const bucket = (user: User) => user.client.storage.from('item-images')
  expect((await bucket(alice).upload(path, file)).error).toBeNull()
  expect((await bucket(bob).createSignedUrl(path, 60)).data?.signedUrl).toBeTruthy()
  expect((await bucket(eve).createSignedUrl(path, 60)).error).toBeTruthy()
  expect((await bucket(eve).upload(`${home.householdId}/x.jpg`, file)).error).toBeTruthy()
  await bucket(eve).remove([path])
  expect((await bucket(bob).download(path)).error).toBeNull()
  await bucket(alice).remove([path])
})

// MCP -----------------------------------------------------------------------------

const mcpUrl = `${url}/functions/v1/mcp`

function mcp(body: object, token?: string) {
  return fetch(mcpUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }),
  })
}

async function callTool(token: string, name: string, args: object) {
  const response = await mcp({ method: 'tools/call', params: { name, arguments: args } }, token)
  const body = await response.text()
  const message = JSON.parse(body.startsWith('{') ? body : body.match(/^data: (.*)$/m)![1])
  return JSON.parse(message.result.content[0].text)
}

/** What an agent does when a user connects it: discover, register, get consent, exchange the code. */
async function connectAgent(user: User): Promise<string> {
  const challenge = (await mcp({ method: 'tools/list' })).headers.get('www-authenticate')!
  const resource = await (await fetch(challenge.match(/resource_metadata="([^"]+)"/)![1])).json()
  const meta = await (await fetch(`${resource.authorization_servers[0]}/.well-known/openid-configuration`)).json()

  const redirect_uri = 'http://localhost:9999/callback'
  const registered = await (
    await fetch(meta.registration_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'Test agent', redirect_uris: [redirect_uri], token_endpoint_auth_method: 'none' }),
    })
  ).json()

  const verifier = randomBytes(32).toString('base64url')
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: registered.client_id,
    redirect_uri,
    state: 's',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    resource: resource.resource,
  })
  const authorize = await fetch(`${meta.authorization_endpoint}?${query}`, { redirect: 'manual' })
  const consent = new URL(authorize.headers.get('location')!)
  expect(consent.pathname).toBe('/oauth/consent')

  const id = consent.searchParams.get('authorization_id')!
  const details = await user.client.auth.oauth.getAuthorizationDetails(id)
  expect(details.data).toMatchObject({ client: { name: 'Test agent' }, redirect_uri })
  const approved = await user.client.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
  const code = new URL(approved.data!.redirect_url).searchParams.get('code')!

  const token = await (
    await fetch(meta.token_endpoint, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri,
        client_id: registered.client_id,
        code_verifier: verifier,
      }),
    })
  ).json()
  return token.access_token
}

test('an agent connects through OAuth and edits only its user\'s lists', async () => {
  expect((await mcp({ method: 'tools/list' })).status).toBe(401)

  const owner = await newUser()
  const { listId } = await newHousehold(owner.client, 'סופר')
  const token = await connectAgent(owner)

  expect(await callTool(token, 'get_lists', {})).toEqual({ lists: ['סופר'] })
  expect(
    await callTool(token, 'add_items', { items: [{ name: 'חלב', quantity: '2' }, { name: 'חלב סויה' }, { name: 'לחם' }] }),
  ).toMatchObject({ added: ['חלב', 'חלב סויה', 'לחם'], already_on_list: [] })
  expect(await callTool(token, 'add_items', { items: [{ name: 'חלב', quantity: '3' }] })).toMatchObject({
    added: [],
    already_on_list: ['חלב'],
  })
  expect(await callTool(token, 'mark_items_bought', { names: ['לחם', 'גבינה'] })).toMatchObject({
    bought: ['לחם'],
    not_found: ['גבינה'],
  })
  expect(await callTool(token, 'remove_items', { names: ['סויה'] })).toMatchObject({ removed: ['חלב סויה'] })
  expect(await callTool(token, 'get_items', {})).toEqual({ list: 'סופר', items: [{ name: 'חלב', quantity: '3' }] })

  const stored = await owner.client.from('items').select('name, checked').eq('list_id', listId).order('name')
  expect(stored.data).toEqual([
    { name: 'חלב', checked: false },
    { name: 'לחם', checked: true },
  ])

  await owner.client.from('lists').insert({ household_id: (await owner.client.from('households').select('id').single()).data!.id, name: 'טמבור' }).throwOnError()
  expect((await callTool(token, 'get_items', {})).error).toContain('טמבור')
  expect(await callTool(token, 'get_items', { list: 'טמבור' })).toEqual({ list: 'טמבור', items: [] })
}, 60_000)
