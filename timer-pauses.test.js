import assert from 'node:assert/strict'
import test from 'node:test'
import { runnerImport } from 'vite'

const {
  module: { correctActivity },
} = await runnerImport('./src/utils/activityCorrection.ts')

function workout(speeds, stop, explicit = false) {
  const time = (s) => new Date(1700000000000 + s * 1000)
  const records = [0, 5, ...speeds].map((speed, i) => ({
    speed,
    timestamp: time(i + Number(i > stop && !explicit)),
    distance: 0,
  }))
  const elapsed = explicit ? 17 : 18
  const messages = {
    recordMesgs: records,
    sessionMesgs: [
      {
        startTime: time(0),
        totalTimerTime: elapsed - 1,
        totalElapsedTime: elapsed,
      },
    ],
    eventMesgs: ['start', 'stop', 'start', 'stopAll'].map((eventType, i) => ({
      event: 'timer',
      eventType,
      timestamp: time([0, stop, stop + 1, elapsed][i]),
    })),
  }
  const intervals = [
    {
      startTime: time(0),
      endTime: time(1),
      durationSeconds: 1,
      distanceMeters: 5,
    },
    {
      startTime: time(2),
      endTime: time(elapsed),
      durationSeconds: elapsed - 2,
      distanceMeters: 16,
      speed: 16 / (elapsed - 2),
      splitType: 'intervalRecovery',
      isModified: true,
    },
  ]
  return {
    records,
    intervals,
    run: () => correctActivity(messages, intervals).samples.slice(2),
  }
}

const body = [1, 1.1, 0.9, 1, 1.1, 0.9, 1, 1.1, 0.9, 1, 1.1, 0.9]
for (const [name, edge, stop, explicit] of [
  ['пауза между записями', [5, 1, 1, 1], 2, false],
  ['запись во время паузы', [5, 0, 1, 1], 2, true],
  ['пауза на границе первой четверти', [5, 5, 5, 5], 5, false],
]) {
  test('Снижение скорости не подтверждает пик до паузы — ' + name, () => {
    const samples = workout([...edge, ...body], stop, explicit).run()
    assert.equal(samples[0].speed, 5 * samples[4].speed)
    assert.equal(samples.at(-1).distance, 21)
  })
}

test('Прирост дистанции через паузу не доказывает движение при нулевой скорости', () => {
  const { records, run } = workout([1, 0, 1, 1, ...body], 2)
  records[3].distance = 1
  assert.equal(run()[1].speed, 0)
  records[3].cadence = 55
  assert.equal(run()[1].speed, 1)
})

test('Серии нулей по разные стороны паузы независимы', () => {
  const { records, intervals, run } = workout(
    [0, 0, 0, 1, 0, 0, 0, 1, ...body.slice(4)],
    5,
  )
  intervals[1].constantSpeed = true
  for (const index of [3, 4, 7, 8]) records[index].cadence = 55
  const samples = run()
  assert.equal(samples[0].speed, 0)
  assert.equal(samples[4].speed, 0)
  assert.equal(samples[1].speed, 1)
})

test('Запись во время паузы не служит базой для прироста дистанции', () => {
  const { records, run } = workout([1, 0, 0, 1, ...body], 2, true)
  records[4].distance = 1
  assert.equal(run()[2].speed, 0)
})
