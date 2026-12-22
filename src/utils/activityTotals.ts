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
  const totals: Metrics[] = []
  for (const ids of groups.values()) {
    const ordered = ids.map((i) => rows[i])
    const bounds = ranges(ordered, samples)
    ensure(bounds.at(-1)?.next === samples.length, 'Неполная группа этапов.')
    let previous = 0
    bounds.forEach(({ first, next }, i) => {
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

function summaries(messages: FitMessages, totals: Metrics[]) {
  const splits = messages.splitMesgs ?? []
  return (messages.splitSummaryMesgs ?? []).map((summary) => {
    const group = totals.filter(
      (_, i) => splits[i].splitType === summary.splitType,
    )
    ensure(
      group.length && group.length === summary.numSplits,
      'Количество этапов не совпадает со сводкой.',
    )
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

function lapTotals(messages: FitMessages, samples: Sample[]) {
  const laps = messages.lapMesgs ?? []
  const session = messages.sessionMesgs![0]
  let elapsed = 0,
    active = 0,
    index = 0,
    previous = 0,
    sampleStart = 0
  return laps.map((lap, i) => {
    ensure(
      Math.abs(timeOf(lap.startTime) - timeOf(session.startTime) - elapsed) <=
        1,
      'Границы кругов не согласованы.',
    )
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
