import { computed, ref, type ComputedRef } from 'vue'
import type { DistanceOverrides, Splits } from '@/types/intervals'
import {
  applyDistanceOverrides,
  calculateTotalDistance,
  getWorkoutIntervals,
  type InputUnit,
} from '@/utils/intervals'

export function useIntervalEditor(splits: ComputedRef<Splits>) {
  const overrides = ref<DistanceOverrides>({})
  const constant = ref(new Set<number>())
  const originalIntervals = computed(() => getWorkoutIntervals(splits.value))
  const editedIntervals = computed(() =>
    applyDistanceOverrides(originalIntervals.value, overrides.value).map(
      (row) => ({
        ...row,
        constantSpeed: constant.value.has(row.id),
      }),
    ),
  )
  const originalTotalDistance = computed(() =>
    calculateTotalDistance(
      originalIntervals.value.map((row) => row.originalDistanceMeters),
    ),
  )
  const totalDistance = computed(() =>
    calculateTotalDistance(
      editedIntervals.value.map((row) => row.distanceMeters),
    ),
  )

  function updateDistance(
    id: number,
    meters: number | undefined,
    unit?: InputUnit,
  ) {
    if (unit === 'km/h' && meters !== undefined) constant.value.add(id)
    else constant.value.delete(id)
    if (meters === undefined) delete overrides.value[id]
    else overrides.value[id] = meters
  }

  function resetChanges() {
    overrides.value = {}
    constant.value.clear()
  }

  return {
    editedIntervals,
    originalTotalDistance,
    totalDistance,
    updateDistance,
    resetChanges,
  }
}
