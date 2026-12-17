<template>
  <input
      type="file"
      accept=".fit"
      @change="handleFileChange"
  />
</template>

<script setup lang="ts">
import { decodeFit } from '../services/fitDecoder'

const emit = defineEmits<{
  decoded: [result: ReturnType<typeof decodeFit>]
}>()

const handleFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (!file) return

  const buffer = await file.arrayBuffer()
  const result = decodeFit(buffer)

  emit('decoded', result)
}
</script>
