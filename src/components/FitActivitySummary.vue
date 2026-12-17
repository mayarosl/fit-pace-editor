<template>
  <div class="activity-summary">
    <div class="activity-summary__card card">
      <span class="activity-summary__label text-secondary">Дистанция</span>
      <span class="activity-summary__value text-highlight">
        {{ session.totalDistance }}
      </span>
    </div>

    <div class="activity-summary__card card">
      <span class="activity-summary__label text-secondary">Длительность</span>
      <span class="activity-summary__value text-highlight">
        {{ session.totalTimerTime }}
      </span>
    </div>

    <div class="activity-summary__card card">
      <span class="activity-summary__label text-secondary"
        >Средняя скорость</span
      >
      <span class="activity-summary__value text-highlight">
        {{ session.enhancedAvgSpeed }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { decodeFit } from '../services/fitDecoder'

type Session = NonNullable<
  ReturnType<typeof decodeFit>['messages']['sessionMesgs']
>[number]

defineProps<{
  session: Session
}>()
</script>

<style scoped lang="scss">
.activity-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $space-lg;
  margin: $space-xl 0;

  &__card {
    display: flex;
    flex-direction: column;
    gap: $space-sm;
    padding: $space-xl;
  }

  &__label {
    font-size: $font-size-sm;
  }

  &__value {
    font-variant-numeric: tabular-nums;
  }
}

@media (max-width: $breakpoint-mobile) {
  .activity-summary {
    grid-template-columns: 1fr;
  }
}
</style>
