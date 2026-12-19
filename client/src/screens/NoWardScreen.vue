<script setup lang="ts">
// Opened without a ward link (and none saved): the app can't guess which ward it belongs to.
const iconUrl = `${import.meta.env.BASE_URL}icons/icon-192.png`;
</script>

<template>
  <main class="page">
    <div class="card center">
      <img :src="iconUrl" alt="" width="72" height="72" />
      <h2>Ward History</h2>
      <p>Share photos from ward activities for your ward's history.</p>
      <p class="muted">
        To get started, open the <b>ward link</b> your ward clerk sent you (by text, email or the ward newsletter).
      </p>
    </div>
  </main>
</template>
