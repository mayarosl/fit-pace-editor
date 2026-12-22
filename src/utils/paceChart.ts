import type { FitMessages } from '@garmin/fitsdk'
import type { Correction } from '@/types/fitExport'
import { timeOf } from './activityCorrection'

export type Records = NonNullable<FitMessages['recordMesgs']>
type Point = [number, number | null]

function pace(speed?: number) {
  if (speed === undefined || speed <= 0 || !Number.isFinite(speed)) return null
  return 1000 / speed
}

export function getPaceSeries(records: Records, correction?: Correction) {
  const original: Point[] = []
  const corrected: Point[] = []
  let start: number | undefined
  records.forEach((row, i) => {
    if (!(row.timestamp instanceof Date) && typeof row.timestamp !== 'number')
      return
    const time = timeOf(row.timestamp)
    start ??= time
    const speed = row.enhancedSpeed ?? row.speed
    const value = correction
      ? Math.round(correction.samples[i].speed * 1000) / 1000
      : speed
    original.push([time - start, pace(speed)])
    corrected.push([time - start, pace(value)])
  })
  return { original, corrected }
}
