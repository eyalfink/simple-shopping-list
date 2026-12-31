<script setup lang="ts">
import { ref } from 'vue'
import { supabase } from '../supabase'

defineProps<{ invited: boolean }>()

// The local stack has no Google credentials, so development signs in with a password.
const passwordLogin = import.meta.env.VITE_PASSWORD_LOGIN === 'true'
const privacyUrl = `${import.meta.env.BASE_URL}privacy.html`
const isNew = ref(false)
const email = ref('')
const password = ref('')
// Set when the user returns from Google without signing in.
const message = ref(/[?#&]error=/.test(location.search + location.hash) ? 'הכניסה עם Google לא הושלמה. אפשר לנסות שוב.' : '')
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
  busy.value = true
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.href },
  })
  if (error) {
    busy.value = false
    message.value = 'הכניסה עם Google נכשלה. כדאי לנסות שוב.'
  }
}
</script>

<template>
  <main class="panel">
    <h1>רשימת קניות</h1>
    <p v-if="invited">הוזמנת לרשימות משותפות. צריך להיכנס כדי להצטרף.</p>
    <p v-else>רשימה אחת לכל הבית, מתעדכנת אצל כולם.</p>
    <p v-if="message" class="error" role="alert">{{ message }}</p>
    <template v-if="passwordLogin">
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
        <button class="primary" :disabled="busy">{{ isNew ? 'פתיחת חשבון' : 'כניסה' }}</button>
      </form>
      <button type="button" class="link" @click="((isNew = !isNew), (message = ''))">
        {{ isNew ? 'כבר יש לי חשבון' : 'אין לי חשבון עדיין' }}
      </button>
    </template>
    <button v-else type="button" class="secondary google" :disabled="busy" @click="google">
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      כניסה עם Google
    </button>
    <!-- Google requires the home page to link to the privacy policy. -->
    <p><a :href="privacyUrl">מדיניות פרטיות</a></p>
  </main>
</template>
