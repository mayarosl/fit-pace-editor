import { speedProfiles, speedFactors, type Profile } from './boundarySpeed'
import { Utils, type FitMessages } from '@garmin/fitsdk'
import type { EditableInterval } from '@/types/intervals'
import type { Correction, Sample } from '@/types/fitExport'

export function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

export function timeOf(value: unknown) {
  if (typeof value === 'number')
    return Utils.convertDateTimeToDate(value).getTime() / 1000
  ensure(
    value instanceof Date && Number.isFinite(value.getTime()),
    'Отсутствует временная метка FIT.',
  )
  return value.getTime() / 1000
}

export function positive(value?: number) {
  ensure(
    value !== undefined && value > 0 && Number.isFinite(value),
    'Некорректная длительность этапа.',
  )
  return value
}

function nonnegative(value?: number) {
  ensure(
    value !== undefined && value >= 0 && Number.isFinite(value),
    'Недопустимая дистанция или скорость.',
  )
  return value
}

function timerWindows(messages: FitMessages) {
  const session = messages.sessionMesgs?.[0]
  const start = timeOf(session?.startTime)
  const duration = positive(session?.totalTimerTime)
  const end = start + positive(session?.totalElapsedTime)
  const windows = activeWindows(messages, start, end)
  const sum = windows.reduce((s, [a, b]) => s + b - a, 0)
  ensure(
    Math.abs(sum - duration) <= 1 && Math.abs(windows.at(-1)![1] - end) <= 1,
    'Таймер не согласован с сессией.',
  )
  return { windows, duration, start, end }
}

function timerPair(
  a: NonNullable<FitMessages['eventMesgs']>[number],
  b: NonNullable<FitMessages['eventMesgs']>[number],
) {
  ensure(
    a.eventType === 'start' &&
      ['stop', 'stopAll', 'stopDisable', 'stopDisableAll'].includes(
        String(b?.eventType),
      ),
    'Не удалось определить паузы таймера.',
  )
  return [timeOf(a.timestamp), timeOf(b.timestamp)] as const
}

function activeWindows(messages: FitMessages, start: number, end: number) {
  const events = (messages.eventMesgs ?? []).filter((e) => e.event === 'timer')
  const windows: [number, number][] = []
  if (!events.length) windows.push([start, end])
  let previous = start
  for (let i = 0; i < events.length; i += 2) {
    const [from, to] = timerPair(events[i], events[i + 1])
    ensure(from >= previous && to > from, 'Пересечение периодов таймера.')
    windows.push([from, to])
    previous = to
  }
  return windows
}

/** Каденс и прирост дистанции служат признаками движения при нулевой скорости. */
function hasMovement(
  record: NonNullable<FitMessages['recordMesgs']>[number],
  previousDistance: number | undefined,
  uninterrupted: boolean,
) {
  return (
    (record.cadence ?? 0) > 0 ||
    (uninterrupted && (record.distance ?? 0) > (previousDistance ?? Infinity))
  )
}

function recordSpeed(record: NonNullable<FitMessages['recordMesgs']>[number]) {
  return nonnegative(record.enhancedSpeed ?? record.speed)
}

function buildSamples(messages: FitMessages) {
  const { windows, duration, start, end } = timerWindows(messages)
  const records = messages.recordMesgs ?? []
  ensure(records.length > 1, 'Недостаточно записей скорости.')
  let previousDistance: number | undefined
  let previous = start,
    elapsed = 0,
    windowIndex = 0
  const samples = records.map((record, index) => {
    const time = timeOf(record.timestamp)
    ensure(
      index === 0 ? time >= previous : time > previous,
      'Нарушен порядок времени записей.',
    )
    let seconds = 0
    while (windowIndex < windows.length) {
      const [a, b] = windows[windowIndex]
      seconds += Math.max(0, Math.min(time, b) - Math.max(previous, a))
      if (b > time) break
      windowIndex++
    }
    const speed = recordSpeed(record)
    const paused = index > 0 && seconds === 0
    const movement = hasMovement(
      record,
      previousDistance,
      seconds === time - previous,
    )
    previousDistance = paused ? undefined : record.distance
    elapsed += seconds
    previous = time
    return {
      time,
      seconds,
      speed,
      distance: 0,
      paused,
      movement,
    }
  })
  ensure(
    Math.abs(previous - end) <= 1 && Math.abs(elapsed - duration) <= 1,
    'Записи не покрывают время тренировки.',
  )
  return { samples, duration }
}

type Bounds = Partial<Pick<EditableInterval, 'startTime' | 'endTime'>>
export function ranges<T extends Bounds>(
  rows: T[],
  samples: Sample[],
  allowEmpty: (row: T) => boolean = () => false,
) {
  function inRange(index: number, end: number, following: number) {
    return (
      index < samples.length &&
      samples[index].time <= end &&
      samples[index].time < following
    )
  }

  let next = 0
  return rows.map((row, i) => {
    const start = timeOf(row.startTime),
      end = timeOf(row.endTime)
    const following =
      i + 1 < rows.length ? timeOf(rows[i + 1].startTime) : Infinity
    ensure(start <= end && end <= following, 'Пересекающиеся границы этапов.')
    const first = next
    ensure(
      first === samples.length || samples[first].time >= start,
      'Запись между этапами или вне их границ.',
    )
    while (inRange(next, end, following)) next++
    if (first === next) ensure(allowEmpty(row), 'Этап без записей скорости.')
    return { first, next }
  })
}

function alignTimer(segment: Sample[], active: number) {
  // До одной секунды на каждую границу и 1 мс на дискретность таймера.
  const measured = segment.reduce((sum, r) => sum + r.seconds, 0)
  ensure(
    Math.abs(active - measured) <= 2.001,
    'Время записей не согласовано с границами этапа.',
  )
  const factor = positive(active) / positive(measured)
  for (const r of segment) r.seconds *= factor
}

function correctSegment(
  segment: Sample[],
  target: number,
  { base, profile }: { base: number; profile: Profile },
) {
  const { moving, replacement, factor, spikes } = speedFactors(
    segment,
    profile,
    target,
  )
  ensure(
    !target || moving > 0,
    'Нельзя распределить дистанцию при нулевой скорости.',
  )
  let distance = base
  let normalized = false
  for (const sample of segment) {
    const scaled = sample.paused ? 0 : sample.speed * factor
    const speed = spikes.has(sample) ? replacement : scaled
    if (Math.abs(speed - sample.speed) > 1e-10) normalized = true
    sample.speed = speed
    distance += speed * sample.seconds
    sample.distance = Math.min(distance, base + target)
  }
  segment[segment.length - 1].distance = base + target
  return { target, normalized }
}

export function correctActivity(
  messages: FitMessages,
  intervals: EditableInterval[],
): Correction {
  ensure(
    messages.sessionMesgs?.length === 1,
    'Поддерживаются файлы с одной сессией.',
  )
  const { samples, duration } = buildSamples(messages)
  const normalized: number[] = []
  const bounds = ranges(intervals, samples)
  ensure(
    bounds.at(-1)?.next === samples.length,
    'Этапы не покрывают все записи.',
  )
  // Границы записаны в целых секундах, таймер этапа точнее.
  // Согласуем время с кругами, сохраняя паузы и относительные веса отсчётов.
  const segments = bounds.map(({ first, next }) => samples.slice(first, next))
  const profiles = speedProfiles(intervals, segments)
  let total = 0
  let elapsed = 0
  segments.forEach((segment, i) => {
    const interval = intervals[i]
    const seconds = positive(interval.durationSeconds)
    const active = i === intervals.length - 1 ? duration - elapsed : seconds
    ensure(
      Math.abs(active - seconds) <= 1,
      'Сумма длительностей этапов не совпадает с сессией.',
    )
    alignTimer(segment, active)
    elapsed += active
    const { target, normalized: changed } = correctSegment(
      segment,
      nonnegative(interval.distanceMeters),
      { base: total, profile: profiles[i] },
    )
    if (!interval.isModified && changed) normalized.push(i + 1)
    total += target
  })
  return { samples, normalized, total }
}
