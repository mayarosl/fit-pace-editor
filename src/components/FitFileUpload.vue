<template>
  <div class="card file-upload">
    <h2>Загрузите FIT-файл</h2>

    <label class="button file-upload__button">
      Выбрать файл

      <input type="file" accept=".fit" @change="handleFileChange" />
    </label>

    <p v-if="errorMessage" role="alert">
      {{ errorMessage }}
    </p>

    <span class="file-upload__hint text-secondary">
      Файл обрабатывается локально в браузере
    </span>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { decodeFit } from '../services/fitDecoder'

const emit = defineEmits<{
  decoded: [
    result: ReturnType<typeof decodeFit>,
    buffer: ArrayBuffer,
    name: string,
  ]
}>()

const errorMessage = ref('')

const handleFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (!file) return

  errorMessage.value = ''
  input.value = ''

  if (file.size === 0) {
    errorMessage.value = 'Файл пуст'
    return
  }

  try {
    const buffer = await file.arrayBuffer()
    const result = decodeFit(buffer)

    if (result.errors.length > 0) {
      errorMessage.value = 'Не удалось декодировать FIT-файл, выберите другой'
      return
    }

    emit('decoded', result, buffer, file.name)
  } catch {
    errorMessage.value = 'Не удалось обработать FIT-файл'
  }
}
</script>

<style scoped lang="scss">
.file-upload {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: $space-4xl $space-xl;
  border-style: dashed;
  border-color: $color-primary;
  text-align: center;

  h2 {
    margin: $space-sm 0 $space-xl;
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
    margin-top: $space-lg;
    font-size: $font-size-xs;
  }
}
</style>
