<template>
  <section class="card export">
    <h2>Экспорт FIT</h2>
    <p v-if="problem" role="alert">{{ problem }}</p>
    <template v-else>
      <p aria-live="polite">
        Итоговая дистанция: <strong>{{ formatDistance(total) }} км</strong
        ><br />
        Контрольная дистанция: {{ formatDistance(reference) }} км<br />
        Расхождение: {{ difference }} м
      </p>
      <p v-if="!correction" class="text-secondary">
        Без правок этапов сохраняется исходная дистанция сессии.
      </p>
      <p v-if="correction?.normalized.length" class="notice">
        Для согласования с дистанцией скорость будет нормализована и на этапах
        без ручных правок (номера строк:
        {{ correction.normalized.join(', ') }}). Их дистанции сохранятся.
      </p>
    </template>
    <label
      ><input v-model="move" type="checkbox" /> Изменить время начала
      тренировки</label
    >
    <label v-if="move"
      >Новое начало (UTC)
      <input v-model="date" type="datetime-local" step="1" required />
    </label>
    <p v-if="move" class="text-secondary">
      Временные метки сдвинутся на одинаковый интервал. Garmin Connect может
      распознать файл как дубликат.
    </p>
    <p v-if="error" role="alert">{{ error }}</p>
    <button class="button" :disabled="Boolean(problem)" @click="download">
      Скачать исправленный FIT
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Correction, ExportSource } from '@/types/fitExport'
import { exportFit } from '@/services/fitExport'
import { ensure, timeOf } from '@/utils/activityCorrection'
import { formatDistance, missingValue } from '@/utils/formatters'
import { cm } from '@/utils/activityTotals'

const props = defineProps<{
  source: ExportSource
  correction?: Correction
  problem?: string
}>()
const session = props.source.messages.sessionMesgs?.[0]
const reference = session?.totalDistance
const total = computed(() =>
  props.correction ? cm(props.correction.total) / 100 : reference,
)
const difference = computed(() => {
  if (total.value === undefined || reference === undefined) return missingValue
  return ((cm(total.value) - cm(reference)) / 100).toLocaleString('ru-RU', {
    signDisplay: 'exceptZero',
    maximumFractionDigits: 2,
  })
})
const move = ref(false)
const date = ref(
  session?.startTime instanceof Date
    ? session.startTime.toISOString().slice(0, 19)
    : '',
)
const error = ref('')
watch([date, move, () => props.correction, () => props.problem], () => {
  error.value = ''
})

function shift() {
  if (!move.value) return 0
  const next = Date.parse(date.value + 'Z') / 1000
  ensure(
    Number.isSafeInteger(next),
    'Укажите дату и время с точностью до секунды.',
  )
  return next - timeOf(session?.startTime)
}

function download() {
  error.value = ''
  try {
    const buffer = exportFit(props.source, props.correction, shift())
    const url = URL.createObjectURL(
      new Blob([buffer], { type: 'application/octet-stream' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = props.source.name.replace(/\.fit$/i, '') + '_corrected.fit'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : 'Не удалось проверить FIT-файл.'
  }
}
</script>

<style scoped lang="scss">
.export {
  display: grid;
  justify-items: start;
  gap: $space-lg;
  padding: $space-xl;
  margin: $space-xl 0;

  h2,
  p {
    margin: 0;
  }
  input {
    accent-color: $color-primary;
    max-width: 100%;
  }
  .notice,
  [role='alert'] {
    color: $color-primary-hover;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
}
</style>
