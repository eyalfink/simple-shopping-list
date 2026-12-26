<script setup lang="ts">
// Supabase Auth sends the user here when an AI agent asks to connect.
import { ref } from 'vue'
import { user } from '../store'
import { supabase } from '../supabase'

const props = defineProps<{ authorizationId: string }>()

const client = ref<{ name: string; redirect: string } | null>(null)
const failed = ref(false)
const busy = ref(false)

async function load() {
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(props.authorizationId)
  if (error || !data) failed.value = true
  else if ('redirect_url' in data) location.assign(data.redirect_url)
  else client.value = { name: data.client.name, redirect: new URL(data.redirect_uri).host }
}

async function decide(approve: boolean) {
  busy.value = true
  const { oauth } = supabase.auth
  const { data, error } = approve
    ? await oauth.approveAuthorization(props.authorizationId, { skipBrowserRedirect: true })
    : await oauth.denyAuthorization(props.authorizationId, { skipBrowserRedirect: true })
  if (error || !data) failed.value = true
  else location.assign(data.redirect_url)
}

void load()
</script>

<template>
  <main class="panel">
    <template v-if="failed">
      <h1>החיבור לא הושלם</h1>
      <p class="error" role="alert">הבקשה פגה או שאינה תקינה. צריך להתחיל את החיבור מחדש מהאפליקציה שממנה הגעת.</p>
    </template>
    <template v-else-if="client">
      <h1>לחבר את <bdi>{{ client.name }}</bdi>?</h1>
      <p>
        החיבור ייתן גישה מלאה לחשבון <bdi>{{ user?.email }}</bdi>: קריאה, הוספה, עריכה ומחיקה בכל הרשימות של הבית.
      </p>
      <p>אחרי האישור תהיה חזרה אל <bdi>{{ client.redirect }}</bdi>. אם לא ביקשת את החיבור, עדיף לבטל.</p>
      <button class="primary" :disabled="busy" @click="decide(true)">אישור החיבור</button>
      <button class="secondary" :disabled="busy" @click="decide(false)">ביטול</button>
    </template>
    <p v-else>טוען…</p>
  </main>
</template>
