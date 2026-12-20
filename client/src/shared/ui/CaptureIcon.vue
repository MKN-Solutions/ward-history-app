<script setup lang="ts">
// The photo camera and the video camera, drawn as lines in the text's colour: the photo / video switch's icons.
defineProps<{ kind: 'photo' | 'video' }>();
</script>

<template>
  <svg class="capture-icon" viewBox="0 0 24 24" aria-hidden="true">
    <template v-if="kind === 'photo'">
      <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.2" />
    </template>
    <template v-else>
      <rect x="3" y="7" width="12" height="10" rx="2" />
      <path d="M15 10.5 21 7v10l-6-3.5z" />
    </template>
  </svg>
</template>

<style scoped>
.capture-icon {
  width: 1.2em;
  height: 1.2em;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linejoin: round;
  vertical-align: -0.22em;
}
</style>
