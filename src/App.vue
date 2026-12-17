<template>
  <h1>FIT Pace Editor</h1>
  <p>Редактор темпа беговых тренировок</p>

  <FitFileUpload @decoded="handleDecoded" />

  <div v-if="fitData">
    <FitDataViewer
        v-if="fitData"
        :data="fitData.messages"
    />
  </div>

</template>

<script setup lang="ts">
import { shallowRef } from 'vue'
import FitFileUpload from './components/FitFileUpload.vue'
import FitDataViewer from './components/FitDataViewer.vue'
import { decodeFit } from './services/fitDecoder'

const fitData = shallowRef<ReturnType<typeof decodeFit> | null>(null)

const handleDecoded = (result: ReturnType<typeof decodeFit>) => {
  fitData.value = result
}
</script>
