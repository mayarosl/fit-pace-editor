<template>
  <div class="activity-summary">
    <div class="activity-summary__card">
      <span class="activity-summary__label">Дистанция</span>
      <span class="activity-summary__value">
        {{ session.totalDistance }}
      </span>
    </div>

    <div class="activity-summary__card">
      <span class="activity-summary__label">Длительность</span>
      <span class="activity-summary__value">
        {{ session.totalTimerTime }}
      </span>
    </div>

    <div class="activity-summary__card">
      <span class="activity-summary__label">Средняя скорость</span>
      <span class="activity-summary__value">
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
@use '../styles/variables' as *;

.activity-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin: 24px 0;

  &__card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 24px;
    background: $color-surface;
    border: 1px solid $color-border;
    border-radius: $radius-lg;
  }

  &__label {
    font-size: 0.875rem;
    color: $color-text-secondary;
  }

  &__value {
    font-size: 2rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: $color-primary;
  }
}

@media (max-width: 600px) {
  .activity-summary {
    grid-template-columns: 1fr;
  }
}
</style>
