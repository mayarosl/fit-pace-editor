<template>
  <details
      v-for="(messages, name) in data"
      :key="name"
  >
    <summary>
      {{ name }} — {{ messages?.length ?? 0 }}
    </summary>

    <details
        v-for="(message, index) in messages"
        :key="index"
    >
      <summary>Message {{ index }}</summary>

      <pre>{{ message }}</pre>
    </details>
  </details>
</template>

<script setup lang="ts">
import type { decodeFit } from '../services/fitDecoder'

defineProps<{
  data: ReturnType<typeof decodeFit>['messages']
}>()
</script>

<style scoped>
details > details {
  margin-left: 24px;
}

summary {
  cursor: pointer;
  padding: 4px 0;
}
</style>
