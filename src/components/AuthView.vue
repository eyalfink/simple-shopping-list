<script setup lang="ts">
import { ref } from 'vue'
import { supabase } from '../supabase'

defineProps<{ invited: boolean }>()

const googleLogin = import.meta.env.VITE_GOOGLE_LOGIN === 'true'
const isNew = ref(false)
const email = ref('')
const password = ref('')
const message = ref('')
const busy = ref(false)

const messages: Record<string, string> = {
  invalid_credentials: 'האימייל או הסיסמה שגויים.',
  user_already_exists: 'כבר יש חשבון עם האימייל הזה. אפשר להיכנס איתו.',
  weak_password: 'הסיסמה קצרה או קלה מדי. צריך לפחות 6 תווים.',
  email_address_invalid: 'כתובת האימייל לא תקינה.',
  over_request_rate_limit: 'יותר מדי ניסיונות. כדאי לנסות שוב בעוד כמה דקות.',
}

async function submit() {
  busy.value = true
  message.value = ''
  const credentials = { email: email.value.trim(), password: password.value }
  const { data, error } = isNew.value
    ? await supabase.auth.signUp(credentials)
    : await supabase.auth.signInWithPassword(credentials)
  busy.value = false
  if (error) message.value = messages[error.code ?? ''] ?? 'הכניסה נכשלה. כדאי לבדוק את החיבור ולנסות שוב.'
  else if (!data.session) message.value = 'שלחנו קישור לאישור החשבון. אחרי האישור אפשר להיכנס כאן.'
}

async function google() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.href },
  })
  if (error) message.value = 'הכניסה עם Google נכשלה.'
}
</script>

<template>
  <main class="panel">
    <h1>רשימת קניות</h1>
    <p v-if="invited">הוזמנת לרשימות משותפות. צריך להיכנס או לפתוח חשבון כדי להצטרף.</p>
    <p v-else>רשימה אחת לכל הבית, מתעדכנת אצל כולם.</p>
    <button v-if="googleLogin" type="button" class="secondary" @click="google">כניסה עם Google</button>
    <form @submit.prevent="submit">
      <label>אימייל <input v-model="email" type="email" autocomplete="email" dir="ltr" required /></label>
      <label>
        סיסמה
        <input
          v-model="password"
          type="password"
          :autocomplete="isNew ? 'new-password' : 'current-password'"
          minlength="6"
          dir="ltr"
          required
        />
      </label>
      <p v-if="message" class="error" role="alert">{{ message }}</p>
      <button class="primary" :disabled="busy">{{ isNew ? 'פתיחת חשבון' : 'כניסה' }}</button>
    </form>
    <button type="button" class="link" @click="((isNew = !isNew), (message = ''))">
      {{ isNew ? 'כבר יש לי חשבון' : 'אין לי חשבון עדיין' }}
    </button>
  </main>
</template>
