type Measurement = number | null | undefined

export const missingValue = '—'

const decimal = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
})

function isValid(value: Measurement): value is number {
  if (typeof value !== 'number') return false
  if (!Number.isFinite(value)) return false

  return value >= 0
}

function padTimeUnit(value: number): string {
  return String(value).padStart(2, '0')
}

function minutesAndSeconds(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const remainingSeconds = totalSeconds % 60

  return `${padTimeUnit(minutes)}:${padTimeUnit(remainingSeconds)}`
}

export function formatDistance(meters: Measurement): string {
  return isValid(meters) ? decimal.format(meters / 1000) : missingValue
}

export function formatDuration(seconds: Measurement): string {
  if (!isValid(seconds)) return missingValue

  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const remainingSeconds = total % 3600
  const formattedMinutesAndSeconds = minutesAndSeconds(remainingSeconds)
  return hours
    ? `${padTimeUnit(hours)}:${formattedMinutesAndSeconds}`
    : formattedMinutesAndSeconds
}

export function formatSpeed(metersPerSecond: Measurement): string {
  if (!isValid(metersPerSecond)) return missingValue

  const speed = metersPerSecond * 3.6
  return Number.isFinite(speed) ? decimal.format(speed) : missingValue
}

export function formatPace(metersPerSecond: Measurement): string {
  if (!isValid(metersPerSecond) || metersPerSecond === 0) return missingValue

  const seconds = Math.round(1000 / metersPerSecond)
  return Number.isSafeInteger(seconds)
    ? minutesAndSeconds(seconds)
    : missingValue
}
