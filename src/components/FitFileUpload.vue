<template>
  <div class="file-upload">
    <h2>Загрузите FIT-файл</h2>

    <label class="button file-upload__button">
      Выбрать файл

      <input
          type="file"
          accept=".fit"
          @change="handleFileChange"
      />
    </label>

    <span class="file-upload__hint">
      Файл обрабатывается локально в браузере
    </span>
  </div>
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

<style scoped lang="scss">
@use '../styles/variables' as *;

.file-upload {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 48px 24px;
  background: $color-surface;
  border: 1px dashed $color-primary;
  border-radius: $radius-lg;
  text-align: center;

  h2 {
    margin: 0;
    margin: 8px 0 24px;
    font-size: 22px;
  }

  p {
    margin: 8px 0 24px;
    color: $color-text-secondary;
  }

  &__button {
    position: relative;

    input {
      position: absolute;
      inset: 0;
      width: 100%;
      opacity: 0;
      cursor: pointer;
    }
  }

  &__hint {
    margin-top: 16px;
    font-size: 13px;
    color: $color-text-secondary;
  }
}
</style>
