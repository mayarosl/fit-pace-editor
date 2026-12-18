<template>
  <div class="activity-summary">
    <div
      v-for="metric in metrics"
      :key="metric.label"
      class="activity-summary__card card"
    >
      <span class="activity-summary__label text-secondary">{{
        metric.label
      }}</span>
      <div class="activity-summary__reading">
        <span class="activity-summary__value text-highlight">{{
          metric.value
        }}</span>
        <span
          v-if="metric.unit && metric.value !== missingValue"
          class="activity-summary__unit text-secondary"
          >{{ metric.unit }}</span
        >
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  formatDistance,
  formatDuration,
  formatSpeed,
  formatPace,
  missingValue,
} from '@/utils/formatters'
import type { decodeFit } from '../services/fitDecoder'

type Session = NonNullable<
  ReturnType<typeof decodeFit>['messages']['sessionMesgs']
>[number]

const props = defineProps<{
  session: Session
}>()

const metrics = computed(() => {
  const { totalDistance, totalTimerTime, enhancedAvgSpeed } = props.session
  return [
    { label: 'Дистанция', value: formatDistance(totalDistance), unit: 'км' },
    { label: 'Длительность', value: formatDuration(totalTimerTime) },
    {
      label: 'Средняя скорость',
      value: formatSpeed(enhancedAvgSpeed),
      unit: 'км/ч',
    },
    {
      label: 'Средний темп',
      value: formatPace(enhancedAvgSpeed),
      unit: 'мин/км',
    },
  ]
})
</script>

<style scoped lang="scss">
.activity-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: $space-lg;
  margin: $space-xl 0;

  &__card {
    display: flex;
    flex-direction: column;
    gap: $space-sm;
    padding: $space-xl;
  }

  &__label,
  &__unit {
    font-size: $font-size-sm;
  }

  &__reading {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: $space-sm;
  }

  &__value {
    font-variant-numeric: tabular-nums;
  }
}

@media (max-width: $breakpoint-tablet) {
  .activity-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: $breakpoint-mobile) {
  .activity-summary {
    grid-template-columns: 1fr;
  }
}
</style>
