<template>
  <section class="card intervals">
    <h2>Интервалы тренировки</h2>
    <p class="text-secondary">
      Введите дистанцию или скорость дорожки. Очистите поле, чтобы вернуть
      исходные данные этапа.
    </p>
    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Этап</th>
            <th>Время</th>
            <th>Исходная<br />дистанция, км</th>
            <th>Исходный<br />темп, мин/км</th>
            <th class="intervals-table__editable">
              Фактическая<br />дистанция, км
            </th>
            <th class="intervals-table__editable">Скорость,<br />км/ч</th>
            <th>Новый<br />темп, мин/км</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(interval, index) in intervals" :key="interval.id">
            <td>{{ intervalLabels[interval.splitType] ?? 'Другой этап' }}</td>
            <td>{{ formatDuration(interval.durationSeconds) }}</td>
            <td>{{ formatDistance(interval.originalDistanceMeters) }}</td>
            <td>{{ formatPace(interval.originalSpeed) }}</td>
            <td
              v-for="field in fields"
              :key="field.unit"
              class="data-table__editable"
            >
              <input
                type="text"
                inputmode="decimal"
                :aria-label="`${field.label}, этап ${index + 1}`"
                :disabled="field.unit === 'km/h' && !interval.durationSeconds"
                :aria-invalid="hasError(interval.id, field.unit)"
                :aria-describedby="
                  hasError(interval.id, field.unit)
                    ? 'error-' + interval.id
                    : undefined
                "
                :class="{ modified: interval.isModified }"
                :placeholder="
                  field.unit === 'km'
                    ? formatDistance(interval.originalDistanceMeters)
                    : formatSpeed(interval.originalSpeed)
                "
                :value="inputValue(interval, field.unit)"
                @input="onInput(interval, field.unit, $event)"
              />
              <div
                v-if="hasError(interval.id, field.unit)"
                :id="'error-' + interval.id"
                class="error"
                role="alert"
              >
                Введите число ≥ 0.<br />
                В расчёте: {{ formatDistance(interval.distanceMeters) }} км
              </div>
              <div
                v-else-if="field.unit === 'km/h' && !interval.durationSeconds"
                class="text-secondary"
              >
                Нет длительности
              </div>
            </td>
            <td :class="{ modified: interval.isModified }">
              {{ formatPace(interval.speed) }}
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th colspan="2" scope="row">Итого, км</th>
            <td>{{ formatDistance(originalTotalDistance) }}</td>
            <td></td>
            <td>{{ formatDistance(totalDistance) }}</td>
            <td></td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>
    <p aria-live="polite">
      Дистанция сессии: <strong>{{ formatDistance(sessionDistance) }} км</strong
      ><br />
      Расхождение (этапы − сессия): <strong>{{ differenceLabel }} км</strong>
    </p>
    <button
      class="button"
      :disabled="!Object.keys(drafts).length"
      @click="reset"
    >
      Сбросить изменения
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { intervalLabels } from '@/constants/intervals'
import type { EditableInterval } from '@/types/intervals'
import {
  formatDistance,
  formatDuration,
  formatPace,
  formatSpeed,
  missingValue,
} from '@/utils/formatters'
import {
  calculateDifference,
  parseDistanceInput,
  sameDistance,
  type InputUnit,
} from '@/utils/intervals'

const props = defineProps<{
  intervals: EditableInterval[]
  originalTotalDistance: number | undefined
  totalDistance: number | undefined
  sessionDistance: number | undefined
}>()

const emit = defineEmits<{
  updateDistance: [id: number, meters: number | undefined, unit?: InputUnit]
  resetChanges: []
  invalid: [value: boolean]
}>()

const fields = [
  { unit: 'km', label: 'Фактическая дистанция, км' },
  { unit: 'km/h', label: 'Скорость, км/ч' },
] as const

interface Draft {
  unit: InputUnit
  value: string
  invalid: boolean
}

const drafts = ref<Partial<Record<number, Draft>>>({})

watch(
  () => Object.values(drafts.value).some((draft) => draft?.invalid),
  (value) => emit('invalid', value),
)

function hasError(id: number, unit: InputUnit) {
  const draft = drafts.value[id]
  return draft?.unit === unit && draft.invalid
}

function inputValue(interval: EditableInterval, unit: InputUnit) {
  const draft = drafts.value[interval.id]
  if (draft?.unit === unit) return draft.value
  if (!interval.isModified) return ''
  if (unit === 'km') return formatDistance(interval.distanceMeters)
  return interval.speed === undefined ? '' : formatSpeed(interval.speed)
}

const differenceLabel = computed(() => {
  const difference = calculateDifference(
    props.totalDistance,
    props.sessionDistance,
  )
  if (difference === undefined) return missingValue
  const distance = formatDistance(Math.abs(difference))
  if (distance === formatDistance(0)) return distance
  return (difference > 0 ? '+' : '−') + distance
})

function onInput(interval: EditableInterval, unit: InputUnit, event: Event) {
  const { value } = event.target as HTMLInputElement
  const { id } = interval
  if (!value) {
    delete drafts.value[id]
    emit('updateDistance', id, undefined)
    return
  }

  const meters = parseDistanceInput(value, unit, interval.durationSeconds)
  drafts.value[id] = { unit, value, invalid: meters === undefined }
  if (meters === undefined) return
  emit(
    'updateDistance',
    id,
    sameDistance(meters, interval.originalDistanceMeters) ? undefined : meters,
    unit,
  )
}

function reset() {
  drafts.value = {}
  emit('resetChanges')
}
</script>

<style scoped lang="scss">
.intervals {
  margin: $space-xl 0;
  padding: $space-lg;

  h2 {
    margin: 0;
  }

  input {
    width: 9ch;
    padding: $space-sm;
    border: 1px solid $color-border;
    border-radius: $radius-sm;
    text-align: right;
    color: $color-text;
    font-variant-numeric: tabular-nums;

    &:focus-visible {
      outline: 2px solid $color-primary;
    }

    &[aria-invalid='true'] {
      border-color: $color-primary-hover;
    }
  }

  .modified,
  tfoot {
    color: $color-primary-hover;
    font-weight: $font-weight-bold;
  }

  .error {
    margin-top: $space-xs;
    font-size: $font-size-xs;
    color: $color-primary-hover;
  }

  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
}

//.intervals-table__editable {
//  background-color: rgba($color-primary, 0.05);
//}
</style>
