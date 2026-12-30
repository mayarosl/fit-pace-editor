import type { FitMessages } from '@garmin/fitsdk'
import type { Correction } from '@/types/fitExport'
import { formatPace, missingValue } from './formatters'
import { timeOf } from './activityCorrection'

export type Records = NonNullable<FitMessages['recordMesgs']>
type Point = [number, number | null]

function pace(speed?: number) {
  if (speed === undefined || speed <= 0 || !Number.isFinite(speed)) return null
  return 1000 / speed
}

function maximum(current: number, speed?: number) {
  return speed !== undefined && Number.isFinite(speed)
    ? Math.max(current, speed)
    : current
}

function correctedSpeed(correction: Correction | undefined, index: number) {
  if (correction)
    return Math.round(correction.samples[index].speed * 1000) / 1000
}

export function getPaceSeries(records: Records, correction?: Correction) {
  const original: Point[] = []
  const corrected: Point[] = []
  let originalMax = 0,
    correctedMax = 0
  let start: number | undefined
  records.forEach((row, i) => {
    const speed = row.enhancedSpeed ?? row.speed
    const value = correctedSpeed(correction, i)
    originalMax = maximum(originalMax, speed)
    correctedMax = maximum(correctedMax, value)
    if (!(row.timestamp instanceof Date) && typeof row.timestamp !== 'number')
      return
    const time = timeOf(row.timestamp)
    start ??= time
    original.push([time - start, pace(speed)])
    if (correction) corrected.push([time - start, pace(value)])
  })
  return {
    original,
    corrected,
    originalBest: formatPace(originalMax),
    correctedBest: correction ? formatPace(correctedMax) : missingValue,
  }
}
