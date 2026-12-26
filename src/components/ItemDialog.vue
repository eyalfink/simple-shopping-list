<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { Item } from '../ops'
import { deleteItem, notify, removeImage, updateItem, uploadImage } from '../store'

const props = defineProps<{ item: Item }>()
const emit = defineEmits<{ close: []; viewImage: [path: string] }>()

const dialog = ref<HTMLDialogElement>()
const name = ref(props.item.name)
const quantity = ref(props.item.quantity)
const imagePath = ref(props.item.image_path)
const uploading = ref(false)

onMounted(() => dialog.value!.showModal())

function save() {
  const values = { name: name.value.trim(), quantity: quantity.value.trim() }
  if (values.name !== props.item.name || values.quantity !== props.item.quantity) updateItem(props.item.id, values)
  emit('close')
}

function setImage(path: string | null) {
  const previous = imagePath.value
  imagePath.value = path
  updateItem(props.item.id, { image_path: path })
  if (previous) void removeImage(previous)
}

async function pick(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  uploading.value = true
  try {
    setImage(await uploadImage(file))
  } catch {
    notify('התמונה לא עלתה. צריך חיבור לרשת וקובץ תמונה רגיל.')
  } finally {
    uploading.value = false
    input.value = ''
  }
}

function remove() {
  deleteItem({ ...props.item, image_path: imagePath.value })
  emit('close')
}

function view() {
  emit('viewImage', imagePath.value!)
  emit('close')
}
</script>

<template>
  <dialog ref="dialog" aria-label="עריכת פריט" @close="emit('close')">
    <form @submit.prevent="save">
      <label>שם המוצר <input v-model="name" maxlength="200" required pattern=".*\S.*" /></label>
      <label>כמות <input v-model="quantity" maxlength="50" placeholder="למשל: 2 או חצי קילו" /></label>
      <div class="row">
        <label class="secondary file">
          {{ uploading ? 'מעלה…' : imagePath ? 'החלפת תמונה' : 'הוספת תמונה' }}
          <input type="file" accept="image/*" :disabled="uploading" @change="pick" />
        </label>
        <template v-if="imagePath">
          <button type="button" class="link" @click="view">הצגה</button>
          <button type="button" class="link danger" @click="setImage(null)">הסרת התמונה</button>
        </template>
      </div>
      <div class="row">
        <button class="primary" :disabled="uploading">שמירה</button>
        <button type="button" class="secondary" @click="emit('close')">ביטול</button>
        <button type="button" class="link danger end" @click="remove">מחיקת הפריט</button>
      </div>
    </form>
  </dialog>
</template>
