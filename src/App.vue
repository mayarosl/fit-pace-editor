<template>
  <main class="app">
    <h1>FIT Pace Editor</h1>
    <p class="text-secondary">Редактор темпа беговых тренировок</p>

    <FitFileUpload v-if="!fitData" @decoded="handleDecoded" />
    <FitActivityEditor
      v-else
      :fit-data="fitData"
      @select-file="fitData = null"
    />
  </main>
</template>

<script setup lang="ts">
import { shallowRef } from 'vue'
import FitFileUpload from './components/FitFileUpload.vue'
import FitActivityEditor from './components/FitActivityEditor.vue'
import type { decodeFit } from './services/fitDecoder'
import type { ExportSource } from './types/fitExport'

const fitData = shallowRef<ExportSource | null>(null)

const handleDecoded = (
  result: ReturnType<typeof decodeFit>,
  buffer: ArrayBuffer,
  name: string,
) => {
  fitData.value = { messages: result.messages, buffer, name }
}
</script>

<style scoped lang="scss">
.app {
  max-width: $container-width;
  margin: 0 auto;
  padding: $space-3xl $space-xl;
}

p {
  margin: $space-sm 0 $space-2xl;
}
</style>
