<script setup lang="ts">
import { ref } from 'vue'
import { notify, signOut, sync } from '../store'
import { supabase } from '../supabase'

const props = defineProps<{ invite: string | null }>()
const emit = defineEmits<{ inviteDone: [] }>()

const name = ref('')
const message = ref('')
const busy = ref(false)

async function run(action: PromiseLike<{ error: { message: string; code?: string } | null }>) {
  busy.value = true
  message.value = ''
  const { error } = await action
  if (!error) await sync()
  busy.value = false
  return error
}

async function create() {
  const error = await run(supabase.rpc('create_household', { household_name: name.value, list_name: 'קניות לבית' }))
  if (error) message.value = 'לא הצלחנו ליצור את הבית. כדאי לנסות שוב.'
}

async function join() {
  const error = await run(supabase.rpc('accept_invite', { invite_token: props.invite }))
  if (!error) {
    notify('הצטרפת לבית')
    emit('inviteDone')
  } else if (error.message === 'already_in_household') {
    message.value = 'החשבון כבר שייך לבית אחר. כדי להצטרף צריך קודם לעזוב אותו דרך ההגדרות.'
  } else if (error.message === 'invalid_invite' || error.code === '22P02') {
    message.value = 'ההזמנה פגה או בוטלה. אפשר לבקש קישור חדש.'
  } else {
    message.value = 'ההצטרפות נכשלה. כדאי לנסות שוב.'
  }
}
</script>

<template>
  <main class="panel">
    <template v-if="invite">
      <h1>הצטרפות לבית</h1>
      <p>אחרי ההצטרפות כל הרשימות של הבית יהיו משותפות גם לך.</p>
      <p v-if="message" class="error" role="alert">{{ message }}</p>
      <button class="primary" :disabled="busy" @click="join">הצטרפות</button>
      <button class="link" @click="emit('inviteDone')">המשך בלי להצטרף</button>
    </template>
    <template v-else>
      <h1>איך קוראים לבית?</h1>
      <p>כל מי שיוזמן לבית יראה ויערוך את אותן רשימות. כדי להצטרף לבית קיים צריך לפתוח את קישור ההזמנה שלו.</p>
      <form @submit.prevent="create">
        <label>שם הבית <input v-model.trim="name" maxlength="80" placeholder="למשל: הבית שלנו" required /></label>
        <p v-if="message" class="error" role="alert">{{ message }}</p>
        <button class="primary" :disabled="busy">יצירת הבית</button>
      </form>
      <button class="link" @click="signOut">יציאה מהחשבון</button>
    </template>
  </main>
</template>
