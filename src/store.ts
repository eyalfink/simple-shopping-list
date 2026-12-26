import type { RealtimeChannel, User } from '@supabase/supabase-js'
import { computed, reactive, ref } from 'vue'
import { applyOp, isPermanentFailure, type Item, type Op, type Tables } from './ops'
import { AUTH_STORAGE_KEY, supabase } from './supabase'
import type { Product } from './suggest'

export interface Member {
  user_id: string
  email: string | null
}

interface Household {
  id: string
  name: string
  members: Member[]
}

interface Cached {
  household: Household | null
  snapshot: Tables
  products: Product[]
  outbox: Op[]
}

const RETRY_MS = 10_000
const BOUGHT_SHOWN = 100

const empty = (): Cached => ({
  household: null,
  snapshot: { lists: [], items: [] },
  products: [],
  outbox: [],
})

const data = reactive<Cached>(empty())

export const user = ref<User | null>(null)
export const authReady = ref(false)
/** False until we know whether the user has a household. */
export const loaded = ref(false)
export const online = ref(navigator.onLine)
export const toast = ref('')

export const household = computed(() => data.household)
export const products = computed(() => data.products)
export const pendingCount = computed(() => data.outbox.length)
const view = computed(() => data.outbox.reduce(applyOp, data.snapshot))
export const lists = computed(() => view.value.lists)
export const items = computed(() => view.value.items)

let toastTimer: ReturnType<typeof setTimeout> | undefined
export function notify(message: string) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 4000)
}

// Local copy, one per user ----------------------------------------------------

const cacheKey = (userId: string) => `shopping:${userId}`

function persist() {
  if (!user.value) return
  try {
    localStorage.setItem(cacheKey(user.value.id), JSON.stringify(data))
  } catch {
    // Storage full or blocked: the app still works, only without the offline copy.
  }
}

function restore(userId: string) {
  let cached: Cached | null = null
  try {
    cached = JSON.parse(localStorage.getItem(cacheKey(userId)) ?? 'null')
  } catch {
    // Unreadable copy: start from the server.
  }
  Object.assign(data, empty(), cached)
  loaded.value = Boolean(cached?.household)
}

// Sync ------------------------------------------------------------------------

function send(op: Op) {
  const table = supabase.from(op.table)
  if (op.kind === 'insert') {
    const row: object = op.table === 'lists' ? { ...op.row, household_id: data.household?.id } : op.row
    // A retry after a lost response must not fail on the row it already created.
    return table.upsert(row, { ignoreDuplicates: true })
  }
  if (op.kind === 'update') return table.update(op.values).eq('id', op.id)
  return table.delete().eq('id', op.id)
}

async function flush(userId: string) {
  while (data.outbox.length) {
    const op = data.outbox[0]
    const { error, status } = await send(op)
    if (user.value?.id !== userId) return
    if (error && !isPermanentFailure(status)) throw error
    if (error) {
      console.error('Edit refused by the server', op, error)
      notify('השינוי לא נשמר')
    } else {
      data.snapshot = applyOp(data.snapshot, op)
    }
    data.outbox.shift()
    persist()
  }
}

async function pull(userId: string) {
  const activeItems = supabase.from('items').select('*').eq('checked', false).order('created_at')
  const boughtItems = supabase
    .from('items')
    .select('*')
    .eq('checked', true)
    .order('updated_at', { ascending: false })
    .limit(BOUGHT_SHOWN)
  const [homes, members, listRows, active, bought, history] = await Promise.all([
    supabase.from('households').select('id, name').maybeSingle().throwOnError(),
    supabase.from('household_members').select('user_id, email').order('joined_at').throwOnError(),
    supabase.from('lists').select('id, name, created_at').order('created_at').throwOnError(),
    activeItems.throwOnError(),
    boughtItems.throwOnError(),
    supabase
      .from('product_history')
      .select('name, use_count')
      .order('last_used_at', { ascending: false })
      .limit(1000)
      .throwOnError(),
  ])
  if (user.value?.id !== userId) return
  data.household = homes.data ? { ...homes.data, members: members.data } : null
  // An item checked between the two item queries can show up in both.
  const byId = new Map([...active.data, ...bought.data].map((i) => [i.id, i as Item]))
  data.snapshot = { lists: listRows.data, items: [...byId.values()] }
  data.products = history.data
  loaded.value = true
  persist()
}

let syncing: Promise<void> | null = null
let syncAgain = false
let retryTimer: ReturnType<typeof setTimeout> | undefined

/** Sends queued edits, then refreshes the snapshot. One run at a time, so a refresh never undoes an edit. */
export function sync(): Promise<void> {
  syncAgain = true
  syncing ??= run().finally(() => (syncing = null))
  return syncing
}

async function run() {
  clearTimeout(retryTimer)
  while (syncAgain && user.value) {
    syncAgain = false
    const userId = user.value.id
    try {
      await flush(userId)
      await pull(userId)
      online.value = true
    } catch (error) {
      console.warn('Sync failed, will retry', error)
      online.value = false
      retryTimer = setTimeout(sync, RETRY_MS)
      return
    }
  }
}

export function enqueue(op: Op) {
  data.outbox.push(op)
  persist()
  void sync()
}

let channel: RealtimeChannel | null = null
let changeTimer: ReturnType<typeof setTimeout> | undefined

function onRemoteChange() {
  clearTimeout(changeTimer)
  changeTimer = setTimeout(sync, 100)
}

function subscribe() {
  const all = { event: '*', schema: 'public' } as const
  channel = supabase
    .channel('household')
    .on('postgres_changes', { ...all, table: 'lists' }, onRemoteChange)
    .on('postgres_changes', { ...all, table: 'items' }, onRemoteChange)
    .on('postgres_changes', { ...all, table: 'household_members' }, onRemoteChange)
    // Catches up on whatever happened while disconnected.
    .subscribe((status) => status === 'SUBSCRIBED' && onRemoteChange())
}

function setUser(next: User | null) {
  authReady.value = true
  if (next?.id === user.value?.id) return
  if (channel) void supabase.removeChannel(channel)
  channel = null
  user.value = next
  if (next) {
    restore(next.id)
    subscribe()
    void sync()
  } else {
    Object.assign(data, empty())
    loaded.value = false
  }
}

/** The user of the stored session, which only a real sign-out erases. */
function storedUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) ?? 'null')?.user ?? null
  } catch {
    return null
  }
}

export function start() {
  // Show the cached lists at once. Offline with an expired token, the auth
  // library reports nothing until it manages to refresh.
  const stored = storedUser()
  if (stored) setUser(stored)
  supabase.auth.onAuthStateChange((event, session) => {
    const next = session?.user ?? (event === 'INITIAL_SESSION' ? storedUser() : null)
    // Supabase warns against calling it from inside this callback, hence the timeout.
    setTimeout(() => setUser(next))
  })
  window.addEventListener('online', () => void sync())
  window.addEventListener('offline', () => (online.value = false))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void sync()
  })
}

export async function signOut() {
  const id = user.value?.id
  await supabase.auth.signOut({ scope: 'local' })
  if (id) localStorage.removeItem(cacheKey(id))
}

// Edits -----------------------------------------------------------------------

export function addList(name: string): string {
  const id = crypto.randomUUID()
  enqueue({ table: 'lists', kind: 'insert', row: { id, name, created_at: new Date().toISOString() } })
  return id
}

export function addItem(listId: string, name: string, quantity: string) {
  const now = new Date().toISOString()
  enqueue({
    table: 'items',
    kind: 'insert',
    row: {
      id: crypto.randomUUID(),
      list_id: listId,
      name,
      quantity,
      checked: false,
      image_path: null,
      created_at: now,
      updated_at: now,
    },
  })
}

export function updateItem(id: string, values: Partial<Pick<Item, 'name' | 'quantity' | 'checked' | 'image_path'>>) {
  enqueue({ table: 'items', kind: 'update', id, values })
}

export function deleteItem(item: Item) {
  enqueue({ table: 'items', kind: 'delete', id: item.id })
  if (item.image_path) void removeImage(item.image_path)
}

// Images ----------------------------------------------------------------------

const MAX_SIDE = 1600
const images = supabase.storage.from('item-images')

async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encode failed'))), 'image/jpeg', 0.82),
  )
}

/** Fails at once instead of waiting for a token refresh that needs the network. */
function requireNetwork() {
  if (!navigator.onLine) throw new Error('offline')
}

export async function uploadImage(file: File): Promise<string> {
  requireNetwork()
  const path = `${data.household!.id}/${crypto.randomUUID()}.jpg`
  const { error } = await images.upload(path, await toJpeg(file), { contentType: 'image/jpeg' })
  if (error) throw error
  return path
}

export async function imageUrl(path: string): Promise<string> {
  requireNetwork()
  const { data: signed, error } = await images.createSignedUrl(path, 3600)
  if (error) throw error
  return signed.signedUrl
}

/** Best effort: a file left behind is only wasted space. */
export async function removeImage(path: string) {
  const { error } = await images.remove([path])
  if (error) console.warn('Image not removed', error)
}
