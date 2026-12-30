<template>
  <section class="card chart">
    <h2>Темп тренировки, мин/км</h2>

    <dl class="best-pace">
      <div v-for="metric in bestPaces" :key="metric.label">
        <dt class="text-secondary">{{ metric.label }}</dt>
        <dd>
          <span class="text-highlight">{{ metric.value }}</span>
          <span v-if="metric.value !== missingValue" class="text-secondary"
            >мин/км</span
          >
        </dd>
      </div>
    </dl>

    <VChart class="pace-chart" :option="option" autoresize />
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { LineChart } from 'echarts/charts'
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components'
import type { EChartsOption } from 'echarts'
import VChart from 'vue-echarts'

import type { Correction } from '@/types/fitExport'
import { getPaceSeries, type Records } from '@/utils/paceChart'
import { formatDuration, formatPace, missingValue } from '@/utils/formatters'

use([
  CanvasRenderer,
  LineChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
])

const { records, correction } = defineProps<{
  records: Records
  correction: Correction | undefined
}>()

const series = computed(() => getPaceSeries(records, correction))

const bestPaces = computed(() => [
  { label: 'Исходный лучший темп', value: series.value.originalBest },
  { label: 'Исправленный лучший темп', value: series.value.correctedBest },
])

function tooltipTime(seconds: unknown) {
  const time = formatDuration(typeof seconds === 'number' ? seconds : null)
  if (time === missingValue) return missingValue
  return `${time} ${time.length > 5 ? 'ч:мин:с' : 'мин:с'}`
}

function tooltipPace(secondsPerKm: unknown) {
  if (typeof secondsPerKm !== 'number' || secondsPerKm <= 0) return missingValue
  const pace = formatPace(1000 / secondsPerKm)
  return pace === missingValue ? missingValue : `${pace} мин/км`
}

const option = computed<EChartsOption>(() => ({
  animation: false,
  legend: {
    top: 0,
    data: correction ? ['Исходный', 'Исправленный'] : ['Исходный'],
  },
  grid: { top: 48 },
  tooltip: {
    trigger: 'axis',
    formatter(params) {
      const points = Array.isArray(params) ? params : [params]
      const first = points[0]?.value
      const time = tooltipTime(Array.isArray(first) ? first[0] : null)
      const lines = points.map(({ marker, seriesName, value }) => {
        const pace = tooltipPace(Array.isArray(value) ? value[1] : null)
        return `${marker ?? ''}${seriesName}: ${pace}`
      })
      return [`Время: ${time}`, ...lines].join('<br />')
    },
  },
  xAxis: {
    type: 'value',
    axisLabel: {
      formatter: formatDuration,
    },
  },
  yAxis: {
    type: 'value',
    inverse: true,
    axisLabel: {
      formatter: formatDuration,
    },
  },
  series: [
    {
      type: 'line',
      name: 'Исходный',
      data: series.value.original,
      showSymbol: false,
      color: '#737d8c',
    },
    {
      type: 'line',
      name: 'Исправленный',
      data: series.value.corrected,
      showSymbol: false,
      color: '#db2777',
      areaStyle: {
        origin: 'end',
        opacity: 1,
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            {
              offset: 0,
              color: 'rgba(219, 39, 119, 0.65)',
            },
            {
              offset: 1,
              color: 'rgba(219, 39, 119, 0.05)',
            },
          ],
        },
      },
    },
  ],
}))
</script>

<style scoped lang="scss">
.chart {
  margin: $space-xl 0;
  padding: $space-lg;

  h2 {
    margin: 0;
  }
}

.best-pace {
  display: flex;
  flex-wrap: wrap;
  gap: $space-lg $space-xl;
  margin: $space-lg 0;
  font-size: $font-size-sm;

  dd {
    display: flex;
    align-items: baseline;
    gap: $space-sm;
    margin: $space-sm 0 0;
    font-variant-numeric: tabular-nums;
  }
}

.pace-chart {
  height: 320px;
}
</style>
