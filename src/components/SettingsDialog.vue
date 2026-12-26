<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { household, notify, pendingCount, signOut, sync, user, type Member } from '../store'
import { supabase } from '../supabase'

const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value!.showModal())

const mcpUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/mcp`
const inviteLink = ref('')

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify('הקישור הועתק')
  } catch {
    notify('לא הצלחנו להעתיק. אפשר לסמן את הקישור ולהעתיק ידנית.')
  }
}

async function invite() {
  const { data, error } = await supabase.rpc('create_invite')
  if (error) return notify('לא הצלחנו ליצור הזמנה. כדאי לנסות שוב.')
  inviteLink.value = `${location.origin}${import.meta.env.BASE_URL}?join=${data}`
}

async function remove(member: Member) {
  const self = member.user_id === user.value?.id
  const last = household.value!.members.length === 1
  const question = !self
    ? `להסיר את ${member.email} מהבית?`
    : last
      ? 'אין עוד חברים בבית, ולכן העזיבה תמחק את כל הרשימות. לעזוב ולמחוק?'
      : 'לעזוב את הבית? הרשימות יישארו אצל שאר החברים.'
  if (!confirm(question)) return
  const { error } = await supabase.rpc('remove_member', { member_id: member.user_id })
  if (error) return notify('הפעולה נכשלה. כדאי לנסות שוב.')
  if (self) emit('close')
  await sync()
}

function leaveAccount() {
  if (pendingCount.value && !confirm('יש שינויים שעוד לא נשלחו, והם יימחקו. לצאת בכל זאת?')) return
  void signOut()
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="settings-title" @close="emit('close')">
    <h2 id="settings-title">{{ household?.name }}</h2>

    <section>
      <h3>חברי הבית</h3>
      <ul class="members">
        <li v-for="m in household?.members" :key="m.user_id">
          <bdi>{{ m.email }}</bdi>
          <button class="link danger" @click="remove(m)">{{ m.user_id === user?.id ? 'עזיבה' : 'הסרה' }}</button>
        </li>
      </ul>
      <template v-if="inviteLink">
        <p>הקישור תקף לשבוע. כל מי שיפתח אותו יוכל להצטרף.</p>
        <div class="copy">
          <input :value="inviteLink" aria-label="קישור הזמנה" readonly dir="ltr" />
          <button class="secondary" @click="copy(inviteLink)">העתקה</button>
        </div>
      </template>
      <button v-else class="secondary" @click="invite">יצירת קישור הזמנה</button>
    </section>

    <section>
      <h3>חיבור עוזר קולי</h3>
      <p>ב-Claude או בעוזר אחר שתומך ב-MCP, מוסיפים מחבר (connector) עם הכתובת הזו:</p>
      <div class="copy">
        <input :value="mcpUrl" aria-label="כתובת MCP" readonly dir="ltr" />
        <button class="secondary" @click="copy(mcpUrl)">העתקה</button>
      </div>
    </section>

    <div class="row">
      <button class="primary" @click="emit('close')">סגירה</button>
      <button class="link end" @click="leaveAccount">יציאה מהחשבון</button>
    </div>
  </dialog>
</template>
