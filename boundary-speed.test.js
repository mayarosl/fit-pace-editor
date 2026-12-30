import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { runnerImport } from 'vite'
import { Encoder } from '@garmin/fitsdk'
import { read } from './fit-export.fixture.js'

const {
  module: { preview, exportFit },
} = await runnerImport('./src/services/fitExport.ts')
const {
  module: { getWorkoutIntervals, applyDistanceOverrides, parseDistanceInput },
} = await runnerImport('./src/utils/intervals.ts')

function source(speeds, previous) {
  const start = 1100000000
  const encoder = new Encoder()
  encoder.onMesg(0, { type: 'activity', manufacturer: 1, timeCreated: start })
  let distance = 0
  const values = [0, previous, ...speeds]
  values.forEach((enhancedSpeed, i) => {
    distance += enhancedSpeed
    encoder.onMesg(20, { timestamp: start + i, enhancedSpeed, distance })
  })
  const totalTimerTime = values.length - 1
  const timestamp = start + totalTimerTime
  const types = ['intervalActive', 'intervalRecovery']
  types.forEach((splitType, i) => {
    const startTime = i ? start + 2 : start
    const endTime = i ? timestamp : start + 1
    const totalTimerTime = i ? speeds.length : 1
    const totalDistance = i ? distance - previous : previous
    const fields = {
      timestamp: endTime,
      startTime,
      totalTimerTime,
      totalDistance,
      splitType,
      avgSpeed: totalDistance / totalTimerTime,
      maxSpeed: 5,
    }
    encoder.onMesg(312, { ...fields, endTime })
    encoder.onMesg(313, { ...fields, numSplits: 1, maxDistance: totalDistance })
  })
  const common = {
    timestamp,
    startTime: start,
    totalTimerTime,
    totalElapsedTime: totalTimerTime,
    totalDistance: distance,
    enhancedMaxSpeed: 5,
    enhancedAvgSpeed: distance / totalTimerTime,
  }
  encoder.onMesg(19, common)
  encoder.onMesg(18, common)
  const { buffer } = Uint8Array.from(encoder.close())
  return { buffer, messages: read(buffer) }
}

function correct(speeds, previous = 5) {
  const original = source(speeds, previous)
  const { messages } = original
  const before = structuredClone(messages)
  const intervals = applyDistanceOverrides(
    getWorkoutIntervals(messages.splitMesgs),
    { 0: 2, 1: 16 },
  )
  const { correction, error } = preview(messages, intervals)
  assert.equal(error, undefined)
  const saved = read(exportFit(original, correction))
  assert.deepEqual(messages, before)
  assert.deepEqual(
    saved.splitMesgs.map((s) => s.totalDistance),
    [2, 16],
  )
  const samples = correction.samples.slice(2)
  assert.ok(
    Math.abs(samples.reduce((n, s) => n + s.speed * s.seconds, 0) - 16) < 1e-10,
  )
  return { saved, speeds: samples.map((s) => s.speed) }
}

const body = [1, 1.1, 0.9, 1, 1.1, 0.9, 1, 1.1, 0.9, 1, 1.1, 0.9]
test('MAD устраняет перенос пика на восстановление и обновляет максимумы FIT', () => {
  const { saved, speeds } = correct([5, 5.1, 1, 1, ...body])
  assert.equal(speeds[0], 1)
  assert.equal(speeds[1], 1)
  assert.equal(speeds[5], 1.1)
  assert.equal(speeds[6], 0.9)
  assert.equal(
    Math.max(...saved.recordMesgs.slice(2).map((s) => s.enhancedSpeed)),
    1.1,
  )
  assert.equal(saved.splitMesgs[1].maxSpeed, 1.1)
  assert.equal(saved.splitSummaryMesgs[1].maxSpeed, 1.1)
  assert.equal(saved.lapMesgs[0].enhancedMaxSpeed, 2)
  assert.equal(saved.sessionMesgs[0].enhancedMaxSpeed, 2)
})

test('Остановка, ускорение и замедление внутри этапа сохраняются', () => {
  const raw = [5, 5.1, 1, 1, ...body]
  raw.splice(7, 4, 0, 2, 4, 2)
  const { speeds } = correct(raw)
  assert.equal(speeds[7], 0)
  assert.equal(speeds[9], 2 * speeds[8])
  assert.equal(speeds[9], 2 * speeds[10])
})

for (const [name, raw] of [
  ['нулевой MAD', [5, 5.1, ...Array(14).fill(1)]],
  ['постепенное замедление', [5, 4, 3, 1, ...body]],
  ['остановка на границе', [0, 5, 5, 1, ...body]],
  ['отдельное ускорение', [1, 3, 4, 1, ...body]],
]) {
  test('Масштабирование без замены точек — ' + name, () => {
    const { speeds } = correct(raw)
    const k = 16 / raw.reduce((sum, v) => sum + v, 0)
    speeds.forEach((v, i) => assert.ok(Math.abs(v - raw[i] * k) < 1e-10))
  })
}

test('После медленного начала заменяется только верхний выброс', () => {
  const { speeds } = correct([0.4, 0.5, 4, 1, ...body], 0.4)
  assert.equal(speeds[2], 1)
  assert.equal(speeds[0], 0.4 * speeds[3])
  assert.equal(speeds[1], 0.5 * speeds[3])
})

test('Пауза таймера на стыке исключает перенос скорости', () => {
  const { messages } = source([5, 5.1, 1, 1, ...body], 5)
  const session = messages.sessionMesgs[0]
  const stamp = (i) => messages.recordMesgs[i].timestamp
  messages.eventMesgs = ['start', 'stop', 'start', 'stopAll'].map(
    (eventType, i) => ({
      event: 'timer',
      eventType,
      timestamp: stamp([0, 1, 2, 17][i]),
    }),
  )
  session.totalTimerTime--
  messages.splitMesgs[1].totalTimerTime--
  const rows = applyDistanceOverrides(
    getWorkoutIntervals(messages.splitMesgs),
    { 1: 16 },
  )
  const { correction } = preview(messages, rows)
  const { samples } = correction
  assert.equal(samples[2].speed, 0)
  assert.equal(samples[2].distance, samples[1].distance)
  assert.equal(samples[3].speed, 5.1 * samples[4].speed)
})

test('Краткое попадание в диапазон MAD не заканчивает переход', () => {
  const { speeds } = correct([5, 1, 5, 1, ...body])
  assert.deepEqual(speeds.slice(0, 4), [1, 1, 1, 1])
})

test('После нормализации обнаруживается остаточный пик перед потерей сигнала', () => {
  // Центральная половина задаёт медиану 1 и MAD 0,1. Отсчёт 1,35
  // вписывается в исходный диапазон, но после масштабирования выходит за него.
  const raw = [
    5, 5, 1.35, 0, 0.9, 1, 1.1, 0.9, 1, 1.1, 0.9, 1, 0.7, 0.7, 0.7, 0.7,
  ]
  const original = source(raw, 5)
  original.messages.recordMesgs[5].cadence = 50
  const rows = applyDistanceOverrides(
    getWorkoutIntervals(original.messages.splitMesgs),
    { 1: 16 },
  )
  rows[1] = { ...rows[1], constantSpeed: true }
  const { correction } = preview(original.messages, rows)
  const saved = read(exportFit(original, correction))
  const values = saved.recordMesgs.slice(2).map((r) => r.enhancedSpeed)
  assert.deepEqual(values.slice(0, 4), [1, 1, 1, 1])
  assert.ok(values[6] > values[5])
  assert.equal(saved.splitMesgs[1].totalDistance, 16)
  assert.equal(saved.splitMesgs[1].maxSpeed, Math.max(...values))
})

test('Таймер и ввод скорости не подтверждают движение при нулевых показаниях', () => {
  const { messages } = source([5, 5, 0, 0, ...body], 5)
  const rows = applyDistanceOverrides(
    getWorkoutIntervals(messages.splitMesgs),
    { 1: 16 },
  )
  rows[1] = { ...rows[1], constantSpeed: true }
  const { correction } = preview(messages, rows)
  assert.equal(correction.samples[4].speed, 0)
  assert.equal(correction.samples[5].speed, 0)
})

test('Каденс позволяет восстановить нули при MAD = 0, сохраняя паузу', () => {
  const { messages } = source([0, 0, ...Array(14).fill(1)], 5)
  messages.recordMesgs[2].cadence = 50
  messages.recordMesgs[3].cadence = 50
  const stamp = (i) => messages.recordMesgs[i].timestamp
  messages.eventMesgs = ['start', 'stop', 'start', 'stopAll'].map(
    (eventType, i) => ({
      event: 'timer',
      eventType,
      timestamp: stamp([0, 1, 2, 17][i]),
    }),
  )
  messages.sessionMesgs[0].totalTimerTime--
  messages.splitMesgs[1].totalTimerTime--
  const rows = applyDistanceOverrides(
    getWorkoutIntervals(messages.splitMesgs),
    { 1: 15 },
  )
  rows[1] = { ...rows[1], constantSpeed: true }
  const { correction } = preview(messages, rows)
  assert.equal(correction.samples[2].speed, 0)
  assert.equal(correction.samples[3].speed, 1)
  assert.equal(correction.samples.at(-1).distance, 20)
})

test('Повторные потери каденса на дорожке восстанавливаются, полная остановка сохраняется', () => {
  const { messages } = source(
    [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1],
    5,
  )
  const records = messages.recordMesgs.slice(2)
  for (const i of [2, 3, 6, 7]) records[i].cadence = 52
  const rows = applyDistanceOverrides(
    getWorkoutIntervals(messages.splitMesgs),
    { 1: 16 },
  )
  const byDistance = preview(messages, rows).correction.samples.slice(2)
  assert.equal(byDistance[1].speed, 0)
  assert.equal(byDistance[2].speed, 1)
  rows[1] = { ...rows[1], constantSpeed: true }
  const samples = preview(messages, rows).correction.samples.slice(2)
  assert.deepEqual(
    samples.slice(1, 4).map((s) => s.speed),
    [1, 1, 1],
  )
  assert.deepEqual(
    samples.slice(5, 8).map((s) => s.speed),
    [1, 1, 1],
  )
  assert.deepEqual(
    samples.slice(9, 12).map((s) => s.speed),
    [0, 0, 0],
  )
  assert.equal(samples.at(-1).distance, 21)
  assert.ok(
    Math.abs(samples.reduce((sum, s) => sum + s.seconds * s.speed, 0) - 16) <
      1e-10,
  )
})

test('Прирост дистанции подтверждает движение без каденса только в текущей записи', () => {
  const { messages } = source([1, 0, 0, 1, ...body], 5)
  messages.recordMesgs[3].distance += 0.5
  messages.recordMesgs[4].distance += 0.5
  const rows = applyDistanceOverrides(
    getWorkoutIntervals(messages.splitMesgs),
    { 1: 16 },
  )
  const { samples } = preview(messages, rows).correction
  assert.equal(samples[3].speed, 1)
  assert.equal(samples[4].speed, 0)
})

const activity = 'fit-files/25402654757_ACTIVITY.fit'
test(
  'Локальный FIT сохраняет лучший темп 05:41 и устраняет выброс в 20:45',
  { skip: !existsSync(activity) },
  async () => {
    const {
      module: { useIntervalEditor },
    } = await runnerImport('./src/composables/useIntervalEditor.ts', {
      resolve: { alias: { '@': process.cwd() + '/src' } },
    })
    const {
      module: { getPaceSeries },
    } = await runnerImport('./src/utils/paceChart.ts')
    const { buffer } = Uint8Array.from(readFileSync(activity))
    const messages = read(buffer)
    const editor = useIntervalEditor({ value: messages.splitMesgs })
    for (const row of editor.editedIntervals.value) {
      const speed = { intervalActive: '10', intervalRecovery: '4' }[
        row.splitType
      ]
      if (speed)
        editor.updateDistance(
          row.id,
          parseDistanceInput(speed, 'km/h', row.durationSeconds),
          'km/h',
        )
      else editor.updateDistance(row.id, 1000, 'km')
    }
    const rows = editor.editedIntervals.value
    const { correction } = preview(messages, rows)
    const saved = read(exportFit({ buffer, messages }, correction))
    const chart = getPaceSeries(messages.recordMesgs, correction)
    assert.equal(chart.correctedBest, '05:41')
    assert.equal(saved.recordMesgs[1245].enhancedSpeed, 1.111)
    assert.equal(saved.sessionMesgs[0].enhancedMaxSpeed, 2.936)
    assert.equal(saved.sessionMesgs[0].totalDistance, 5166.67)
    for (const row of rows)
      assert.ok(
        Math.abs(saved.splitMesgs[row.id].totalDistance - row.distanceMeters) <
          0.01,
      )
    editor.resetChanges()
    assert.equal(
      preview(messages, editor.editedIntervals.value).correction,
      undefined,
    )
  },
)

test('Одинаковые 12 км/ч на 60 и 90 секундах дают общую выборку MAD', async () => {
  const {
    module: { speedProfiles },
  } = await runnerImport('./src/utils/boundarySpeed.ts')
  const rows = [60, 90, 90].map((durationSeconds, id) => ({
    durationSeconds,
    id,
    splitType: 'intervalActive',
  }))
  const intervals = applyDistanceOverrides(rows, {
    0: parseDistanceInput('12', 'km/h', 60),
    1: parseDistanceInput('12', 'km/h', 90),
    2: parseDistanceInput('12.0001', 'km/h', 90),
  })
  const segments = [3, 4, 5].map((speed) =>
    Array.from({ length: 4 }, (_, time) => ({ speed, time, seconds: 1 })),
  )
  const [first, second, other] = speedProfiles(intervals, segments)
  assert.equal(first.range?.center, 3.5)
  assert.equal(second.range, first.range)
  assert.equal(other.range, undefined)
})

test('Пауза между записями отделяет ускорение от перехода до и после нормализации', () => {
  const { messages } = source([5, 1, 5, 1, ...body], 5)
  const records = messages.recordMesgs
  const start = records[0].timestamp.getTime()
  for (const record of records.slice(4))
    record.timestamp = new Date(record.timestamp.getTime() + 1000)
  messages.eventMesgs = ['start', 'stop', 'start', 'stopAll'].map(
    (eventType, i) => ({
      event: 'timer',
      eventType,
      timestamp: new Date(start + [0, 3000, 4000, 18000][i]),
    }),
  )
  messages.sessionMesgs[0].totalElapsedTime = 18
  messages.splitMesgs[1].endTime = records.at(-1).timestamp
  const rows = applyDistanceOverrides(
    getWorkoutIntervals(messages.splitMesgs),
    { 1: 16 },
  )
  const { samples } = preview(messages, rows).correction
  assert.equal(samples[2].speed, 1)
  assert.equal(samples[4].seconds, 1)
  assert.equal(samples[4].speed, 5 * samples[5].speed)
  assert.equal(samples.at(-1).distance, 21)
})

test('После устойчивого возврата в диапазон MAD самостоятельное ускорение сохраняется', () => {
  const raw = [5, 1, 1, 1, 4, 1, ...body, ...body.slice(0, 6)]
  const { speeds, saved } = correct(raw)
  assert.equal(speeds[0], 16 / raw.length)
  assert.equal(speeds[4], 4 * speeds[5])
  const peak = Math.round(speeds[4] * 1000) / 1000
  assert.equal(saved.splitMesgs[1].maxSpeed, peak)
})
