import assert from 'node:assert/strict'
import test from 'node:test'
import { Decoder, Encoder, Stream } from '@garmin/fitsdk'
import { runnerImport } from 'vite'

const {
  module: { preview, exportFit },
} = await runnerImport('./src/services/fitExport.ts')
const {
  module: { getWorkoutIntervals, applyDistanceOverrides, parseDistanceInput },
} = await runnerImport('./src/utils/intervals.ts')
const {
  module: { getPaceSeries },
} = await runnerImport('./src/utils/paceChart.ts')

function read(buffer) {
  const decoder = new Decoder(Stream.fromArrayBuffer(buffer))
  assert(decoder.checkIntegrity())
  const { messages, errors } = decoder.read({ includeUnknownData: true })
  assert.deepEqual(errors, [])
  return messages
}

function fixture({ clockTime, splitDistance = 7 } = {}) {
  const start = 1100000000
  const encoder = new Encoder()
  encoder.onMesg(0, { type: 'activity', manufacturer: 1, timeCreated: start })
  if (clockTime !== undefined) encoder.onMesg(2, { clockTime })
  encoder.onMesg(21, { timestamp: start, event: 'timer', eventType: 'start' })
  encoder.onMesg(21, {
    timestamp: start + 2,
    event: 'timer',
    eventType: 'stop',
  })
  encoder.onMesg(21, {
    timestamp: start + 3,
    event: 'timer',
    eventType: 'start',
  })
  encoder.onMesg(21, {
    timestamp: start + 4,
    event: 'timer',
    eventType: 'stopAll',
  })
  const speeds = [0, 2, 3, 0, 2]
  speeds.forEach((enhancedSpeed, i) =>
    encoder.onMesg(20, {
      timestamp: start + i,
      distance: [0, 2, 5, 5, 7][i],
      enhancedSpeed,
      heartRate: 120 + i,
    }),
  )
  const common = {
    timestamp: start + 4,
    startTime: start,
    totalTimerTime: 3,
    totalElapsedTime: 4,
    totalDistance: 7,
  }
  encoder.onMesg(312, {
    ...common,
    totalDistance: splitDistance,
    splitType: 'intervalActive',
    avgSpeed: 2.333,
    maxSpeed: 3,
    endTime: start + 4,
  })
  encoder.onMesg(313, {
    timestamp: start + 4,
    startTime: start,
    splitType: 'intervalActive',
    totalTimerTime: 3,
    totalDistance: 7,
    avgSpeed: 2.333,
    numSplits: 1,
    maxDistance: 7,
    maxSpeed: 3,
  })
  encoder.onMesg(19, {
    ...common,
    enhancedAvgSpeed: 2.333,
    enhancedMaxSpeed: 3,
  })
  encoder.onMesg(18, {
    ...common,
    enhancedAvgSpeed: 2.333,
    enhancedMaxSpeed: 3,
  })
  encoder.onMesg(34, {
    timestamp: start + 4,
    localTimestamp: start + 10804,
    totalTimerTime: 3,
    numSessions: 1,
  })
  const { buffer } = Uint8Array.from(encoder.close())
  return { buffer, messages: read(buffer) }
}

function edit(source, distance) {
  const rows = getWorkoutIntervals(source.messages.splitMesgs)
  const result = preview(
    source.messages,
    applyDistanceOverrides(rows, { [rows[0].id]: distance }),
  )
  assert.equal(result.error, undefined)
  return result.correction
}

test('Без изменений и после сброса байты сохраняются', () => {
  const source = fixture()
  const original = source.buffer.slice(0)
  exportFit(source, edit(source, 14))
  assert.deepEqual(exportFit(source, edit(source, 7)), original)
  assert.deepEqual(source.buffer, original)
})

test('Пауза, колебания скорости, график, пульс и время', () => {
  const source = fixture()
  const correction = edit(source, 14)
  const saved = read(exportFit(source, correction, 3600))
  const records = saved.recordMesgs
  assert.deepEqual(
    records.map((r) => r.distance),
    [0, 4, 10, 10, 14],
  )
  assert.deepEqual(
    records.map((r) => r.enhancedSpeed),
    [0, 4, 6, 0, 4],
  )
  assert.deepEqual(
    records.map((r) => r.heartRate),
    [120, 121, 122, 123, 124],
  )
  assert.deepEqual(
    getPaceSeries(source.messages.recordMesgs, correction).corrected,
    getPaceSeries(records).original,
  )
  for (const k of [
    'lapMesgs',
    'splitMesgs',
    'splitSummaryMesgs',
    'sessionMesgs',
  ]) {
    assert.equal(saved[k][0].totalDistance, 14)
    assert.equal(saved[k][0].totalTimerTime, 3)
    assert.equal(
      saved[k][0].timestamp - source.messages[k][0].timestamp,
      3600000,
    )
  }
  assert.equal(
    saved.activityMesgs[0].localTimestamp -
      source.messages.activityMesgs[0].localTimestamp,
    3600,
  )
})

test('Нулевая дистанция, переполнение, повреждённый файл', () => {
  const source = fixture()
  const saved = read(exportFit(source, edit(source, 0)))
  assert(
    saved.recordMesgs.every((r) => r.distance === 0 && r.enhancedSpeed === 0),
  )
  assert.throws(() => exportFit(source, edit(source, 1e10)), /диапазон/)
  assert.throws(() => exportFit(source, undefined, 1e10), /диапазон/)
  new Uint8Array(source.buffer)[30] ^= 1
  assert.throws(() => exportFit(source, undefined), /контрольной суммы/)
})

test('Сдвиг времени не меняет показатели, границы сдвигаются одинаково', () => {
  const source = fixture()
  const saved = read(exportFit(source, undefined, -3600))
  const original = source.messages
  for (const [i, r] of saved.recordMesgs.entries()) {
    const before = original.recordMesgs[i]
    assert.deepEqual(r, {
      ...before,
      timestamp: new Date(before.timestamp.getTime() - 3600000),
    })
  }
  for (const key of ['startTime', 'endTime', 'timestamp']) {
    assert.equal(
      saved.splitMesgs[0][key] - original.splitMesgs[0][key],
      -3600000,
    )
  }
})

test('Общая граница учитывается один раз, пересечение блокирует расчёт', () => {
  const { messages } = fixture()
  const [row] = getWorkoutIntervals(messages.splitMesgs)
  const boundary = messages.recordMesgs[2].timestamp
  const rows = [
    {
      ...row,
      endTime: boundary,
      durationSeconds: 1,
      distanceMeters: 2,
      isModified: true,
    },
    {
      ...row,
      id: 1,
      startTime: boundary,
      durationSeconds: 2,
      distanceMeters: 10,
      isModified: true,
    },
  ]
  const { correction } = preview(messages, rows)
  assert.deepEqual(
    correction.samples.map((r) => r.distance),
    [0, 2, 8, 8, 12],
  )
  rows[0].endTime = messages.recordMesgs[3].timestamp
  assert.match(preview(messages, rows).error, /границы/)
})

test('Повторный ввод 1,001 км сохраняет исходные 1001 м и байты FIT', () => {
  const source = fixture({ splitDistance: 1001 })
  const meters = parseDistanceInput('1,001')
  const rows = getWorkoutIntervals(source.messages.splitMesgs)
  const [row] = applyDistanceOverrides(rows, { [rows[0].id]: meters })
  assert.equal(row.isModified, false)
  assert.equal(row.distanceMeters, 1001)
  const correction = edit(source, meters)
  assert.equal(correction, undefined)
  assert.deepEqual(exportFit(source, correction), source.buffer)
  assert.ok(edit(source, parseDistanceInput('1,00101')))
})

test('Пустой clockTime не препятствует сдвигу времени FIT', () => {
  const source = fixture({ clockTime: 0xffffffff })
  const saved = read(exportFit(source, undefined, 60))
  assert.equal(saved.deviceSettingsMesgs[0].clockTime, undefined)
  assert.equal(
    saved.sessionMesgs[0].startTime - source.messages.sessionMesgs[0].startTime,
    60000,
  )
})

test('Заполненный clockTime по-прежнему блокирует сдвиг', () => {
  const source = fixture({ clockTime: 1100000000 })
  assert.throws(
    () => exportFit(source, undefined, 60),
    /Неизвестное назначение времени: deviceSettings\.clockTime/,
  )
})
