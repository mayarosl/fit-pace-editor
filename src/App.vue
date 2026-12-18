<template>
  <main class="app">
    <h1>FIT Pace Editor</h1>
    <p class="text-secondary">Редактор темпа беговых тренировок</p>

    <FitFileUpload v-if="!fitData" @decoded="handleDecoded" />

    <template v-else>
      <button class="button" @click="fitData = null">
        Выбрать другой файл
      </button>

      <FitActivitySummary
        v-if="fitData.messages.sessionMesgs?.[0]"
        :session="fitData.messages.sessionMesgs[0]"
      />

      <button
        class="button"
        :aria-expanded="showRawData"
        @click="showRawData = !showRawData"
      >
        {{ showRawData ? 'Скрыть исходные данные' : 'Исходные данные FIT' }}
      </button>

      <FitDataViewer v-if="showRawData" :data="fitData.messages" />
    </template>
  </main>
</template>

<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import FitFileUpload from './components/FitFileUpload.vue'
import FitDataViewer from './components/FitDataViewer.vue'
import FitActivitySummary from './components/FitActivitySummary.vue'
import { decodeFit } from './services/fitDecoder'

const showRawData = ref(false)
const fitData = shallowRef<ReturnType<typeof decodeFit> | null>(null)

const handleDecoded = (result: ReturnType<typeof decodeFit>) => {
  showRawData.value = false
  fitData.value = result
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
