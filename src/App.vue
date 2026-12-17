<template>
  <main class="app">
  <h1>FIT Pace Editor</h1>
  <p>Редактор темпа беговых тренировок</p>

    <FitFileUpload
        v-if="!fitData"
        @decoded="handleDecoded"
    />

    <template v-else>
      <button class="button" @click="fitData = null">
        Выбрать другой файл
      </button>

      <FitActivitySummary
          v-if="fitData.messages.sessionMesgs?.[0]"
          :session="fitData.messages.sessionMesgs[0]"
      />

      <FitDataViewer :data="fitData.messages" />
    </template>
</main>
</template>

<script setup lang="ts">
import { shallowRef } from 'vue'
import FitFileUpload from './components/FitFileUpload.vue'
import FitDataViewer from './components/FitDataViewer.vue'
import FitActivitySummary from './components/FitActivitySummary.vue'
import { decodeFit } from './services/fitDecoder'

const fitData = shallowRef<ReturnType<typeof decodeFit> | null>(null)

const handleDecoded = (result: ReturnType<typeof decodeFit>) => {
  fitData.value = result
}
</script>

<style scoped lang="scss">
@use './styles/variables' as *;

.app {
  max-width: $container-width;
  margin: 0 auto;
  padding: 40px 24px;
}

h1 {
  margin: 0;
  font-size: 32px;
  font-weight: 700;
  color: $color-primary;
}

p {
  margin: 8px 0 32px;
  color: $color-text-secondary;
}
</style>
