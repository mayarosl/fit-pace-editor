<template>
  <button class="button" @click="emit('selectFile')">
    Выбрать другой файл
  </button>

  <FitActivitySummary
    v-if="fitData.messages.sessionMesgs?.[0]"
    :session="fitData.messages.sessionMesgs[0]"
  />

  <FitPaceChart
    v-if="fitData.messages.recordMesgs?.length"
    :records="fitData.messages.recordMesgs"
    :correction="previewResult.correction"
  />

  <FitIntervalsTable
    v-if="editedIntervals.length"
    :intervals="editedIntervals"
    :original-total-distance="originalTotalDistance"
    :total-distance="totalDistance"
    :session-distance="fitData.messages.sessionMesgs?.[0]?.totalDistance"
    @update-distance="updateDistance"
    @reset-changes="resetChanges"
    @invalid="invalidInput = $event"
  />

  <FitExport
    :source="fitData"
    :correction="previewResult.correction"
    :problem="invalidInput ? 'Исправьте ввод в таблице.' : previewResult.error"
  />

  <button
    class="button"
    :aria-expanded="showRawData"
    @click="showRawData = !showRawData"
  >
    {{ showRawData ? 'Скрыть исходные данные' : 'Исходные данные FIT' }}
  </button>

  <FitDataViewer v-if="showRawData" :data="fitData.messages" />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useIntervalEditor } from '@/composables/useIntervalEditor'
import { preview } from '@/services/fitExport'
import type { ExportSource } from '@/types/fitExport'
import FitActivitySummary from './FitActivitySummary.vue'
import FitPaceChart from './FitPaceChart.vue'
import FitIntervalsTable from './FitIntervalsTable.vue'
import FitExport from './FitExport.vue'
import FitDataViewer from './FitDataViewer.vue'

const { fitData } = defineProps<{ fitData: ExportSource }>()
const emit = defineEmits<{ selectFile: [] }>()

const showRawData = ref(false)
const invalidInput = ref(false)
const splits = computed(() => fitData.messages.splitMesgs ?? [])
const {
  editedIntervals,
  originalTotalDistance,
  totalDistance,
  updateDistance,
  resetChanges,
} = useIntervalEditor(splits)

const previewResult = computed(() =>
  preview(fitData.messages, editedIntervals.value),
)
</script>
