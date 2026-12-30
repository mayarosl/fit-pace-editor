import { Profile, type FitMessages } from '@garmin/fitsdk'
import type {
  ActivityTotals,
  Correction,
  Metrics,
  ExportSource,
} from '../types/fitExport'
import type { EditableInterval } from '../types/intervals'
import { correctActivity, ensure, timeOf } from '../utils/activityCorrection'
import { getTotals, cm } from '../utils/activityTotals'
import {
  planFields,
  scan,
  writeCopy,
  type BinaryMessage,
} from '../utils/fitBinary'
import { shiftTimes } from '../utils/fitTimestamps'
import { decodeFit } from './fitDecoder'

export function preview(messages: FitMessages, intervals: EditableInterval[]) {
  if (!intervals.some((row) => row.isModified)) return {}
  try {
    return { correction: correctActivity(messages, intervals) }
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : 'Не удалось пересчитать тренировку.',
    }
  }
}

function speedFields(row: BinaryMessage, names: string[], speed: number) {
  const changes = new Map<string, number>()
  for (const name of names) {
    if (row.values[name] !== undefined)
      changes.set(name, Math.round(speed * 1000))
  }
  return changes
}

function summaryFields(row: BinaryMessage, metric: Metrics | null) {
  if (metric === null) return new Map<string, number>()
  const changes = speedFields(
    row,
    ['avgSpeed', 'enhancedAvgSpeed'],
    metric.average,
  )
  ensure(changes.size, 'Нет поля средней скорости: ' + row.id)
  for (const [key, value] of speedFields(
    row,
    ['maxSpeed', 'enhancedMaxSpeed'],
    metric.maximum,
  ))
    changes.set(key, value)
  ensure(
    row.values.totalDistance !== undefined,
    'Отсутствует итоговая дистанция.',
  )
  changes.set('totalDistance', cm(metric.distance))
  if (metric.longest !== undefined && row.values.maxDistance !== undefined)
    changes.set('maxDistance', cm(metric.longest))
  return changes
}

function metricsFor(
  row: BinaryMessage,
  correction: Correction,
  totals: ActivityTotals,
) {
  const name = Profile.messages[row.id]?.name
  if (name === 'record') {
    ensure(
      row.values.compressedSpeedDistance === undefined,
      'Упакованные скорость и дистанция не поддерживаются.',
    )
    const sample = correction.samples[row.index]
    const changes = speedFields(row, ['speed', 'enhancedSpeed'], sample.speed)
    ensure(
      changes.size && row.values.distance !== undefined,
      'Нет полей скорости или дистанции записи.',
    )
    changes.set('distance', cm(sample.distance))
    return changes
  }
  if (Object.hasOwn(totals, name))
    return summaryFields(row, totals[name as keyof ActivityTotals][row.index])
  return new Map<string, number>()
}

function near(actual: number | undefined, expected: number, tolerance: number) {
  ensure(
    actual !== undefined && Math.abs(actual - expected) <= tolerance + 1e-8,
    'Не совпадают показатели после записи FIT.',
  )
}

type Summary = {
  totalDistance?: number
  avgSpeed?: number
  enhancedAvgSpeed?: number
  maxSpeed?: number
  enhancedMaxSpeed?: number
  maxDistance?: number
}

function checkSummary(saved: Summary, expected: Metrics) {
  near(saved.totalDistance, expected.distance, 0.005)
  near(saved.enhancedAvgSpeed ?? saved.avgSpeed, expected.average, 0.0005)
  const maximum = saved.enhancedMaxSpeed ?? saved.maxSpeed
  if (maximum !== undefined) near(maximum, expected.maximum, 0.0005)
  if (saved.maxDistance !== undefined && expected.longest !== undefined)
    near(saved.maxDistance, expected.longest, 0.005)
}

function checkRecords(messages: FitMessages, correction: Correction) {
  const records = messages.recordMesgs ?? []
  ensure(
    records.length === correction.samples.length,
    'Изменилось число записей.',
  )
  let previous = 0,
    integral = 0,
    seconds = 0
  records.forEach((record, i) => {
    const sample = correction.samples[i]
    const speed = record.enhancedSpeed ?? record.speed
    near(speed, sample.speed, 0.0005)
    near(record.distance, sample.distance, 0.005)
    ensure(
      record.distance !== undefined && record.distance >= previous,
      'Дистанция убывает.',
    )
    previous = record.distance
    integral += speed! * sample.seconds
    seconds += sample.seconds
  })
  near(previous, correction.total, 0.005)
  near(integral, previous, seconds * 0.0005 + 0.005)
}

function checkTotals(
  messages: FitMessages,
  totals: ActivityTotals,
  correction: Correction,
) {
  checkRecords(messages, correction)
  const groups = [
    [messages.sessionMesgs, totals.session],
    [messages.lapMesgs, totals.lap],
    [messages.splitMesgs, totals.split],
    [messages.splitSummaryMesgs, totals.splitSummary],
  ] as const
  for (const [saved, expected] of groups) {
    ensure(
      (saved?.length ?? 0) === expected.length,
      'Изменилось число итоговых сообщений.',
    )
    saved?.forEach((row, i) => {
      const metric = expected[i]
      if (metric !== null) checkSummary(row, metric)
    })
  }
  checkSums(messages, correction.total)
}

function checkSums(messages: FitMessages, total: number) {
  const laps = messages.lapMesgs
  if (laps?.length)
    near(
      laps.reduce((s, r) => s + r.totalDistance!, 0),
      total,
      0.005,
    )
  const intervals = messages.splitMesgs!.filter((r) =>
    String(r.splitType).startsWith('interval'),
  )
  near(
    intervals.reduce((s, r) => s + r.totalDistance!, 0),
    total,
    0.005,
  )
}

export function exportFit(
  source: ExportSource,
  correction: Correction | undefined,
  delta = 0,
) {
  ensure(Number.isSafeInteger(delta), 'Некорректный сдвиг времени.')
  const { buffer, messages } = source
  const rows = scan(buffer)
  validateSource(messages)
  const totals = correction ? getTotals(messages, correction) : undefined
  const patches = rows.flatMap((row) => {
    const updates =
      correction && totals
        ? metricsFor(row, correction, totals)
        : new Map<string, number>()
    if (delta) shiftTimes(row, delta, updates)
    return planFields(row, updates)
  })
  const copy = writeCopy(buffer, rows, patches)
  const saved = verifyCopy(copy, messages, delta)
  if (totals && correction) checkTotals(saved, totals, correction)
  return copy
}

function validateSource(messages: FitMessages) {
  ensure(
    messages.fileIdMesgs?.[0]?.type === 'activity',
    'Ожидается FIT-файл активности.',
  )
  ensure(messages.sessionMesgs?.length === 1, 'Поддерживается одна сессия.')
}

function verifyCopy(copy: ArrayBuffer, messages: FitMessages, delta: number) {
  const saved = decodeFit(copy)
  ensure(!saved.errors.length, 'Повторное декодирование завершилось с ошибкой.')
  if (delta)
    near(
      timeOf(saved.messages.sessionMesgs?.[0]?.startTime),
      timeOf(messages.sessionMesgs?.[0]?.startTime) + delta,
      0,
    )
  return saved.messages
}
