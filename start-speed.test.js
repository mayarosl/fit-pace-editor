import assert from 'node:assert/strict'
import test from 'node:test'
import { Encoder } from '@garmin/fitsdk'
import { runnerImport } from 'vite'
import { read } from './fit-export.fixture.js'

const {
  module: { preview, exportFit },
} = await runnerImport('./src/services/fitExport.ts')
const {
  module: { getPaceSeries },
} = await runnerImport('./src/utils/paceChart.ts')

function activity(first) {
  const start = 1100000000
  const encoder = new Encoder()
  encoder.onMesg(0, { type: 'activity', manufacturer: 1, timeCreated: start })
  const common = {
    startTime: start,
    timestamp: start + 8,
    totalElapsedTime: 8,
    totalTimerTime: 8,
    totalDistance: 7.1,
  }
  const speeds = [first, 0.7, 0.9, 1.1, 1, 0.9, 1.1, 0.7, 0.7]
  let distance = 0
  speeds.forEach((enhancedSpeed, i) => {
    if (i) distance += enhancedSpeed
    encoder.onMesg(20, { timestamp: start + i, enhancedSpeed, distance })
  })
  const maxSpeed = Math.max(...speeds)
  const split = {
    ...common,
    splitType: 'intervalActive',
    avgSpeed: 0.888,
    maxSpeed,
  }
  encoder.onMesg(312, { ...split, endTime: common.timestamp })
  encoder.onMesg(313, {
    ...split,
    numSplits: 1,
    maxDistance: common.totalDistance,
  })
  for (const id of [19, 18])
    encoder.onMesg(id, {
      ...common,
      enhancedAvgSpeed: 0.888,
      enhancedMaxSpeed: maxSpeed,
    })
  const { buffer } = Uint8Array.from(encoder.close())
  return { buffer, messages: read(buffer) }
}

function interval(startTime, endTime) {
  return {
    startTime,
    endTime,
    splitType: 'intervalActive',
    durationSeconds: 8,
    distanceMeters: 8,
    speed: 1,
    constantSpeed: true,
    isModified: true,
  }
}

function correct(first) {
  const source = activity(first)
  const { startTime, endTime } = source.messages.splitMesgs[0]
  const { correction } = preview(source.messages, [
    interval(startTime, endTime),
  ])
  const saved = read(exportFit(source, correction))
  const chart = getPaceSeries(source.messages.recordMesgs, correction)
  return { saved, chart, samples: correction.samples }
}

for (const [stage, first] of [
  ['до', 9],
  ['после', 1.35],
]) {
  test(
    'Стартовый выброс ' +
      stage +
      ' нормализации исправляется без изменения дистанции',
    () => {
      const { saved, chart, samples } = correct(first)
      const baseline = correct(0)
      assert.equal(samples[0].seconds, 0)
      assert.equal(samples[0].speed, 1)
      assert.equal(samples[0].distance, 0)
      assert.deepEqual(samples.slice(1), baseline.samples.slice(1))
      assert.equal(saved.recordMesgs[0].enhancedSpeed, 1)
      assert.equal(saved.recordMesgs.at(-1).distance, 8)
      const maximum = Math.max(
        ...saved.recordMesgs.slice(1).map((r) => r.enhancedSpeed),
      )
      assert.equal(saved.sessionMesgs[0].enhancedMaxSpeed, maximum)
      assert.equal(saved.lapMesgs[0].enhancedMaxSpeed, maximum)
      assert.equal(saved.splitMesgs[0].maxSpeed, maximum)
      assert.equal(saved.splitSummaryMesgs[0].maxSpeed, maximum)
      assert.equal(chart.correctedBest, baseline.chart.correctedBest)
    },
  )
}

test('Допустимая стартовая скорость масштабируется и может остаться максимумом', () => {
  const { samples, saved } = correct(1.2)
  assert.equal(samples[0].speed, 1.2 * samples[4].speed)
  assert.equal(
    saved.sessionMesgs[0].enhancedMaxSpeed,
    saved.recordMesgs[0].enhancedSpeed,
  )
  assert.equal(correct(0).samples[0].speed, 0)
})

test('Граничные пики обоих этапов исправляются, скорость на паузе остаётся нулевой', () => {
  const time = (i) => new Date(1700000000000 + i * 1000)
  const speeds = [
    9, 1, 0.9, 1.1, 1, 0.9, 1.1, 1, 9, 9, 1, 9, 1.1, 0.9, 1, 1.1, 1, 9,
  ]
  const messages = {
    sessionMesgs: [
      { startTime: time(0), totalTimerTime: 16, totalElapsedTime: 17 },
    ],
    eventMesgs: ['start', 'stop', 'start', 'stopAll'].map((eventType, i) => ({
      event: 'timer',
      eventType,
      timestamp: time([0, 10, 11, 17][i]),
    })),
    recordMesgs: speeds.map((speed, i) => ({ speed, timestamp: time(i) })),
  }
  const rows = [interval(time(0), time(9)), interval(time(9), time(17))]
  const { samples } = preview(messages, rows).correction
  for (const index of [0, 8, 9, 17]) assert.equal(samples[index].speed, 1)
  assert.equal(samples[11].speed, 0)
  assert.equal(samples[11].distance, samples[10].distance)
  assert.equal(samples[8].distance, 8)
  assert.equal(samples[17].distance, 16)
})
