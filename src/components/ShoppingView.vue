<script setup lang="ts">
import { computed, ref } from 'vue'
import { addItem, addList, enqueue, imageUrl, items, lists, notify, online, pendingCount, products, updateItem } from '../store'
import type { Item } from '../ops'
import { suggest } from '../suggest'
import { listen, voiceSupported } from '../voice'
import ItemDialog from './ItemDialog.vue'
import SettingsDialog from './SettingsDialog.vue'

const LAST_LIST = 'shopping-last-list'
const chosenId = ref(localStorage.getItem(LAST_LIST))
const list = computed(() => lists.value.find((l) => l.id === chosenId.value) ?? lists.value[0])

function choose(id: string) {
  chosenId.value = id
  localStorage.setItem(LAST_LIST, id)
}

const ofList = computed(() => items.value.filter((i) => i.list_id === list.value?.id))
const active = computed(() =>
  ofList.value.filter((i) => !i.checked).sort((a, b) => a.created_at.localeCompare(b.created_at)),
)
const bought = computed(() =>
  ofList.value.filter((i) => i.checked).sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
)

function toggle(item: Item) {
  updateItem(item.id, { checked: !item.checked })
}

// Adding ------------------------------------------------------------------------

const name = ref('')
const quantity = ref('')
const nameInput = ref<HTMLInputElement>()
const inputFocused = ref(false)
const suggestions = computed(() => (inputFocused.value ? suggest(products.value, name.value) : []))

function add(productName = name.value) {
  const trimmed = productName.trim()
  if (!trimmed || !list.value) return
  addItem(list.value.id, trimmed, quantity.value.trim())
  name.value = ''
  quantity.value = ''
  nameInput.value?.focus()
}

const listening = ref(false)
async function dictate() {
  listening.value = true
  try {
    name.value = await listen()
  } catch {
    notify('לא הצלחנו לשמוע. צריך לאשר גישה למיקרופון ולנסות שוב.')
  } finally {
    listening.value = false
  }
}

// Lists -------------------------------------------------------------------------

function newList() {
  const value = prompt('שם הרשימה החדשה')?.trim().slice(0, 80)
  if (value) choose(addList(value))
}

function renameList() {
  const value = prompt('שם חדש לרשימה', list.value.name)?.trim().slice(0, 80)
  if (value) enqueue({ table: 'lists', kind: 'update', id: list.value.id, values: { name: value } })
}

function deleteList() {
  if (confirm(`למחוק את "${list.value.name}" עם כל הפריטים וההיסטוריה שלה?`)) {
    enqueue({ table: 'lists', kind: 'delete', id: list.value.id })
  }
}

// Dialogs -----------------------------------------------------------------------

const editing = ref<Item | null>(null)
const showSettings = ref(false)
const fullImage = ref('')

async function openImage(path: string) {
  try {
    fullImage.value = await imageUrl(path)
  } catch {
    notify('אי אפשר להציג את התמונה בלי חיבור לרשת.')
  }
}
</script>

<template>
  <header class="bar">
    <nav aria-label="רשימות">
      <button
        v-for="l in lists"
        :key="l.id"
        class="tab"
        :aria-current="l.id === list?.id ? 'page' : undefined"
        @click="choose(l.id)"
      >
        {{ l.name }}
      </button>
      <button class="tab" aria-label="רשימה חדשה" @click="newList">+</button>
    </nav>
    <button class="tab" @click="showSettings = true">הגדרות</button>
  </header>

  <main class="shopping">
    <p v-if="!online" class="offline" role="status">
      אין חיבור. אפשר להמשיך לעבוד, השינויים יישלחו כשהחיבור יחזור<template v-if="pendingCount">
        ({{ pendingCount }} ממתינים)</template
      >.
    </p>

    <template v-if="list">
      <div class="title">
        <h1>{{ list.name }}</h1>
        <button class="link" @click="renameList">שינוי שם</button>
        <button class="link danger" @click="deleteList">מחיקה</button>
      </div>

      <form class="add" autocomplete="off" @submit.prevent="add()">
        <div class="name-field">
          <input
            ref="nameInput"
            v-model="name"
            aria-label="מוצר להוספה"
            :placeholder="listening ? 'מקשיב…' : 'מה צריך לקנות?'"
            maxlength="200"
            enterkeyhint="done"
            @focus="inputFocused = true"
            @blur="inputFocused = false"
          />
          <ul v-if="suggestions.length" class="suggestions" aria-label="הצעות">
            <li v-for="s in suggestions" :key="s">
              <!-- mousedown is stopped so the input keeps focus and the list stays until the click -->
              <button type="button" @mousedown.prevent @click="add(s)">{{ s }}</button>
            </li>
          </ul>
        </div>
        <input v-model="quantity" class="quantity" aria-label="כמות" placeholder="כמות" maxlength="50" />
        <button v-if="voiceSupported" type="button" class="secondary" :disabled="listening" @click="dictate">
          הקלטה
        </button>
        <button class="primary">הוספה</button>
      </form>

      <ul v-if="active.length" class="items" data-testid="active">
        <li v-for="item in active" :key="item.id">
          <input type="checkbox" :aria-label="`${item.name} נקנה`" :checked="false" @change="toggle(item)" />
          <button class="name" @click="editing = item">{{ item.name }}</button>
          <button v-if="item.image_path" class="image" :aria-label="`תמונה של ${item.name}`" @click="openImage(item.image_path)">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4" />
              <circle cx="15.5" cy="9" r="1.2" />
            </svg>
          </button>
          <span v-if="item.quantity" class="tag">{{ item.quantity }}</span>
        </li>
      </ul>
      <p v-else class="empty">הרשימה ריקה. מוסיפים מוצר למעלה והוא יופיע כאן אצל כולם.</p>

      <details v-if="bought.length" class="bought">
        <summary>כבר נקנו ({{ bought.length }})</summary>
        <ul class="items" data-testid="bought">
          <li v-for="item in bought" :key="item.id">
            <input type="checkbox" :aria-label="`החזרת ${item.name} לרשימה`" checked @change="toggle(item)" />
            <button class="name" @click="editing = item">{{ item.name }}</button>
            <span v-if="item.quantity" class="tag">{{ item.quantity }}</span>
          </li>
        </ul>
      </details>
    </template>

    <div v-else class="empty">
      <p>אין עדיין רשימות.</p>
      <button class="primary" @click="newList">רשימה חדשה</button>
    </div>
  </main>

  <ItemDialog v-if="editing" :key="editing.id" :item="editing" @close="editing = null" @view-image="openImage" />
  <SettingsDialog v-if="showSettings" @close="showSettings = false" />
  <button v-if="fullImage" class="lightbox" aria-label="סגירת התמונה" @click="fullImage = ''">
    <img :src="fullImage" alt="" />
  </button>
</template>
