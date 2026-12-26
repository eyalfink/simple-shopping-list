<script setup lang="ts">
import { ref } from 'vue'
import AuthView from './components/AuthView.vue'
import ConsentView from './components/ConsentView.vue'
import HouseholdSetup from './components/HouseholdSetup.vue'
import ShoppingView from './components/ShoppingView.vue'
import { authReady, household, loaded, online, start, toast, user } from './store'
import { isConfigured } from './supabase'

const params = new URLSearchParams(location.search)
const authorizationId = params.get('authorization_id')
const invite = ref(params.get('join'))

function finishInvite() {
  invite.value = null
  history.replaceState(null, '', location.pathname)
}

if (isConfigured) start()
</script>

<template>
  <main v-if="!isConfigured" class="panel">
    <h1>האפליקציה עוד לא מחוברת לשרת</h1>
    <p>חסרים הערכים <code dir="ltr">VITE_SUPABASE_URL</code> ו-<code dir="ltr">VITE_SUPABASE_PUBLISHABLE_KEY</code>.</p>
  </main>
  <main v-else-if="!authReady" class="panel" aria-busy="true"></main>
  <AuthView v-else-if="!user" :invited="!!invite" />
  <ConsentView v-else-if="authorizationId" :authorization-id="authorizationId" />
  <main v-else-if="!loaded" class="panel" aria-busy="true">
    <p>{{ online ? 'טוען…' : 'אין חיבור לשרת. מנסה שוב…' }}</p>
  </main>
  <HouseholdSetup v-else-if="!household || invite" :invite="invite" @invite-done="finishInvite" />
  <ShoppingView v-else />
  <div class="toast" role="status">
    <span v-if="toast">{{ toast }}</span>
  </div>
</template>
