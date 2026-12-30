import assert from 'node:assert/strict'
import test from 'node:test'
import { runnerImport } from 'vite'
import { fixture, read } from './fit-export.fixture.js'

const {
  module: { preview, exportFit },
} = await runnerImport('./src/services/fitExport.ts')
const {
  module: { getWorkoutIntervals, applyDistanceOverrides, parseDistanceInput },
} = await runnerImport('./src/utils/intervals.ts')
const {
  module: { getPaceSeries },
} = await runnerImport('./src/utils/paceChart.ts')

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

function withAuxiliary(empty = {}, numSplits = 4) {
  return fixture({
    auxiliary(encoder, start) {
      const splitType = 'rwdRun'
      const active = {
        splitType,
        totalDistance: 5,
        totalTimerTime: 2,
        avgSpeed: 2.5,
        maxSpeed: 3,
      }
      const idle = { splitType, totalTimerTime: 0 }
      encoder.onMesg(312, { ...active, startTime: start, endTime: start + 2 })
      // Общая точка принадлежит следующему этапу.
      encoder.onMesg(312, {
        ...idle,
        startTime: start + 3,
        endTime: start + 3,
        ...empty,
      })
      encoder.onMesg(312, {
        ...active,
        startTime: start + 3,
        endTime: start + 4,
        totalDistance: 2,
        totalTimerTime: 1,
        avgSpeed: 2,
        maxSpeed: 2,
      })
      encoder.onMesg(312, { ...idle, startTime: start + 5, endTime: start + 5 })
      encoder.onMesg(313, {
        splitType,
        numSplits,
        totalTimerTime: 3,
        totalDistance: 7,
        avgSpeed: 2.333,
        maxSpeed: 3,
        maxDistance: 5,
      })
    },
  })
}

test('Пустые rwd внутри и после тренировки сохраняются и входят в numSplits', () => {
  const source = withAuxiliary()
  const saved = read(exportFit(source, edit(source, 14)))
  const splits = saved.splitMesgs
  for (const index of [1, 3])
    assert.deepEqual(splits[index], source.messages.splitMesgs[index])
  assert.deepEqual(
    splits.map((row) => row.totalDistance),
    [10, undefined, 4, undefined, 14],
  )
  const [summary] = saved.splitSummaryMesgs
  assert.equal(summary.numSplits, 4)
  assert.equal(summary.totalDistance, 14)
  assert.equal(summary.avgSpeed, 4.667)
  assert.equal(summary.maxSpeed, 6)
  assert.equal(summary.maxDistance, 10)
})

test('Пустой диапазон с временем или заполненными полями блокирует экспорт', () => {
  for (const fields of [
    { totalTimerTime: 1 },
    { totalDistance: 0 },
    { avgSpeed: 0 },
    { maxSpeed: 0 },
  ]) {
    const source = withAuxiliary(fields)
    assert.throws(
      () => exportFit(source, edit(source, 14)),
      /Этап без записей скорости/,
    )
  }
})

test('Сводка с числом только непустых этапов отклоняется', () => {
  const source = withAuxiliary({}, 2)
  assert.throws(() => exportFit(source, edit(source, 14)), /Количество этапов/)
})

test('Автокруг после порога дистанции требует подтверждения записями', () => {
  const source = fixture()
  const { messages } = source
  const [lap] = messages.lapMesgs
  const first = {
    ...lap,
    lapTrigger: 'distance',
    totalDistance: 5,
    totalElapsedTime: 1.9,
    totalTimerTime: 1.9,
  }
  const second = {
    ...lap,
    startTime: messages.recordMesgs[3].timestamp,
    totalElapsedTime: 2.1,
    totalTimerTime: 1.1,
  }
  messages.lapMesgs = [first, second]
  const correction = edit(source, 14)
  return runnerImport('./src/utils/activityTotals.ts').then(
    ({ module: { getTotals } }) => {
      assert.equal(getTotals(messages, correction).lap.length, 2)
      first.totalDistance = 6
      assert.throws(() => getTotals(messages, correction), /Границы кругов/)
      first.totalDistance = 5
      first.lapTrigger = 'manual'
      assert.throws(() => getTotals(messages, correction), /Границы кругов/)
    },
  )
})

function withEmptySummary(fields = {}) {
  return fixture({
    auxiliary(encoder, start) {
      encoder.onMesg(312, {
        splitType: 'rwdRun',
        startTime: start,
        endTime: start + 4,
        totalTimerTime: 3,
        totalDistance: 7,
        avgSpeed: 2.333,
      })
      for (const time of [start + 5, start + 6]) {
        encoder.onMesg(312, {
          splitType: 'rwdWalk',
          startTime: time,
          endTime: time,
          totalTimerTime: 0,
        })
      }
      encoder.onMesg(313, {
        splitType: 'rwdWalk',
        numSplits: 2,
        totalTimerTime: 0,
        ...fields,
      })
    },
  })
}

test('Сводка только из пустых rwd сохраняется без пересчёта', () => {
  for (const fields of [{}, { totalDistance: 0, maxDistance: 0 }]) {
    const source = withEmptySummary(fields)
    const saved = read(exportFit(source, edit(source, 14)))
    assert.deepEqual(
      saved.splitSummaryMesgs[0],
      source.messages.splitSummaryMesgs[0],
    )
    assert.equal(saved.splitSummaryMesgs[1].totalDistance, 14)
    assert.equal(saved.splitMesgs[0].totalDistance, 14)
  }
})

test('Пустая сводка требует точного numSplits и согласованных показателей', () => {
  const wrongCount = withEmptySummary({ numSplits: 1 })
  assert.throws(
    () => exportFit(wrongCount, edit(wrongCount, 14)),
    /Количество этапов/,
  )
  for (const field of [
    'totalTimerTime',
    'totalDistance',
    'maxDistance',
    'avgSpeed',
    'maxSpeed',
  ]) {
    const source = withEmptySummary({ [field]: 1 })
    assert.throws(() => exportFit(source, edit(source, 14)), /пустой сводки/)
  }
})

test('Лучший темп совпадает с максимумом сессии после округления FIT', async () => {
  const { module } = await runnerImport('./src/utils/formatters.ts')
  const source = fixture()
  const records = source.messages.recordMesgs
  const correction = edit(source, 1.167)
  const { originalBest, correctedBest } = getPaceSeries(records, correction)
  const saved = read(exportFit(source, correction))
  assert.equal(originalBest, '05:33')
  assert.equal(
    correctedBest,
    module.formatPace(saved.sessionMesgs[0].enhancedMaxSpeed),
  )
  assert.equal(correctedBest, getPaceSeries(saved.recordMesgs).originalBest)
  assert.equal(getPaceSeries(records).correctedBest, module.missingValue)
  assert.equal(getPaceSeries(records, edit(source, 0)).correctedBest, '—')
  assert.equal(
    getPaceSeries([{ speed: 0 }, {}, { speed: Infinity }]).originalBest,
    '—',
  )
})

test('Ошибка пересчёта оставляет только исходную серию и исходный лучший темп', () => {
  const { messages } = fixture()
  const rows = getWorkoutIntervals(messages.splitMesgs)
  messages.sessionMesgs[0].totalTimerTime = 0
  const result = preview(messages, applyDistanceOverrides(rows, { 0: 14 }))
  assert.ok(result.error)
  const chart = getPaceSeries(messages.recordMesgs, result.correction)
  assert.equal(chart.originalBest, '05:33')
  assert.equal(chart.original.length, messages.recordMesgs.length)
  assert.equal(chart.correctedBest, '—')
  assert.deepEqual(chart.corrected, [])
})
