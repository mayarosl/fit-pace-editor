import type { FitMessages, SplitMesg } from '@garmin/fitsdk'
import type {
  ActivityTotals,
  Correction,
  Metrics,
  Sample,
} from '@/types/fitExport'
import { ensure, positive, ranges, timeOf } from './activityCorrection'

export const cm = (meters: number) => Math.round(meters * 100)

function metrics(
  distance: number,
  seconds: number | undefined,
  maximum: number,
): Metrics {
  return { distance, average: distance / positive(seconds), maximum }
}

function maxSpeed(rows: Sample[]) {
  return rows.reduce((max, s) => Math.max(max, s.speed), 0)
}

function isEmptyAuxiliary(row: SplitMesg) {
  return (
    String(row.splitType).startsWith('rwd') &&
    row.totalTimerTime === 0 &&
    row.totalDistance === undefined &&
    row.avgSpeed === undefined &&
    row.maxSpeed === undefined
  )
}

// Round shared boundaries once so adjacent totals telescope exactly.
function splitTotals(rows: SplitMesg[], samples: Sample[]) {
  const groups = new Map<string, number[]>()
  rows.forEach(({ splitType }, i) => {
    ensure(typeof splitType === 'string', 'Неизвестный тип этапа.')
    const group = ['interval', 'rwd'].find((prefix) =>
      splitType.startsWith(prefix),
    )
    ensure(group, 'Неподдерживаемая группа этапов: ' + splitType)
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group)!.push(i)
  })
  const totals: ActivityTotals['split'] = []
  for (const ids of groups.values()) {
    const ordered = ids.map((i) => rows[i])
    const bounds = ranges(ordered, samples, isEmptyAuxiliary)
    ensure(bounds.at(-1)?.next === samples.length, 'Неполная группа этапов.')
    let previous = 0
    bounds.forEach(({ first, next }, i) => {
      if (first === next) {
        // Сохраняем индекс сообщения для бинарной записи и подсчёта numSplits.
        totals[ids[i]] = null
        return
      }
      const end = cm(samples[next - 1].distance)
      totals[ids[i]] = metrics(
        (end - previous) / 100,
        ordered[i].totalTimerTime,
        maxSpeed(samples.slice(first, next)),
      )
      previous = end
    })
  }
  return totals
}

function summaries(messages: FitMessages, totals: ActivityTotals['split']) {
  const splits = messages.splitMesgs ?? []
  return (messages.splitSummaryMesgs ?? []).map((summary) => {
    const members = totals.filter(
      (_, i) => splits[i].splitType === summary.splitType,
    )
    ensure(
      members.length && members.length === summary.numSplits,
      'Количество этапов не совпадает со сводкой.',
    )
    const group = members.filter((row) => row !== null)
    if (group.length === 0) {
      // Только допустимые пустые rwd-этапы получают null в splitTotals.
      const { totalDistance, maxDistance, avgSpeed, maxSpeed } = summary
      ensure(
        summary.totalTimerTime === 0 &&
          [totalDistance, maxDistance, avgSpeed, maxSpeed].every(
            (value) => value === undefined || value === 0,
          ),
        'Несогласованные показатели пустой сводки.',
      )
      return null
    }
    const distance = group.reduce((sum, row) => sum + cm(row.distance), 0) / 100
    const maximum = group.reduce((max, row) => Math.max(max, row.maximum), 0)
    const longest = group.reduce((max, row) => Math.max(max, row.distance), 0)
    return { ...metrics(distance, summary.totalTimerTime, maximum), longest }
  })
}

function endOfLap(samples: Sample[], index: number, extra: number) {
  const base = samples[index - 1]?.distance ?? 0
  return cm(base + extra * (samples[index]?.speed ?? 0))
}

// После автокруга по дистанции следующий круг может начаться с записи
// сразу после пересечения порога. Проверяем это по исходным данным.
function confirmedAutoLap(messages: FitMessages, index: number, start: number) {
  const laps = messages.lapMesgs!
  if (laps[index - 1]?.lapTrigger !== 'distance') return false
  const target = laps
    .slice(0, index)
    .reduce((sum, lap) => sum + cm(lap.totalDistance ?? NaN), 0)
  const records = messages.recordMesgs!
  const crossing = records.findIndex((row) => cm(row.distance ?? NaN) >= target)
  if (crossing < 1 || crossing + 1 >= records.length) return false
  return (
    timeOf(records[crossing].timestamp) === start - 1 &&
    timeOf(records[crossing + 1].timestamp) === start
  )
}

function checkLapStart(messages: FitMessages, index: number, elapsed: number) {
  const start = timeOf(messages.lapMesgs![index].startTime)
  const difference =
    start - timeOf(messages.sessionMesgs![0].startTime) - elapsed
  if (Math.abs(difference) <= 1) return
  ensure(
    Math.abs(difference - 1) <= 1 && confirmedAutoLap(messages, index, start),
    'Границы кругов не согласованы.',
  )
}

function lapTotals(messages: FitMessages, samples: Sample[]) {
  const laps = messages.lapMesgs ?? []
  const session = messages.sessionMesgs![0]
  let elapsed = 0,
    active = 0,
    index = 0,
    previous = 0,
    sampleStart = 0
  return laps.map((lap, i) => {
    checkLapStart(messages, i, elapsed)
    elapsed += positive(lap.totalElapsedTime)
    active += positive(lap.totalTimerTime)
    if (i === laps.length - 1) {
      ensure(
        Math.abs(active - positive(session.totalTimerTime)) <= 0.01,
        'Сумма времени кругов не совпадает с сессией.',
      )
      active = positive(session.totalTimerTime)
    }
    const first = index
    while (
      index < samples.length &&
      sampleStart + samples[index].seconds <= active + 1e-8
    ) {
      sampleStart += samples[index++].seconds
    }
    const extra = Math.max(0, active - sampleStart)
    const end = endOfLap(samples, index, extra)
    const maximum = maxSpeed(samples.slice(first, index + Number(extra > 1e-8)))
    const result = metrics((end - previous) / 100, lap.totalTimerTime, maximum)
    previous = end
    return result
  })
}

export function getTotals(
  messages: FitMessages,
  { samples, total }: Correction,
): ActivityTotals {
  const split = splitTotals(messages.splitMesgs ?? [], samples)
  const session = metrics(
    cm(total) / 100,
    messages.sessionMesgs?.[0].totalTimerTime,
    maxSpeed(samples),
  )
  return {
    session: [session],
    lap: lapTotals(messages, samples),
    split,
    splitSummary: summaries(messages, split),
  }
}
