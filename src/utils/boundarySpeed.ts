import { sameMeasurement } from './intervals'
import type { Sample } from '@/types/fitExport'
import type { EditableInterval } from '@/types/intervals'

/** Медиана непустой выборки без изменения порядка исходных записей. */
function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2
}

/** Выбирает представителя группы без округления исходной скорости. */
function groupSpeed(speeds: number[], speed: number) {
  const existing = speeds.find((value) => sameMeasurement(value, speed))
  if (existing !== undefined) return existing
  speeds.push(speed)
  return speed
}

/** Объединяем центральные половины повторов одного типа с одинаковой целью в м/с. */
export function speedProfiles(
  intervals: EditableInterval[],
  segments: Sample[][],
) {
  const groups = new Map<string, number[]>()
  const speeds: number[] = []
  const keys = intervals.map(({ splitType, speed, isModified }, i) => {
    if (
      !isModified ||
      !speed ||
      !['intervalActive', 'intervalRecovery'].includes(splitType)
    )
      return undefined
    const key = [
      splitType,
      groupSpeed(speeds, speed),
      Boolean(intervals[i].constantSpeed),
    ].join(':')
    const values = groups.get(key) ?? []
    groups.set(key, values)
    const segment = segments[i]
    const trim = Math.floor(segment.length / 4)
    const core = segment.slice(trim, segment.length - trim)
    for (const sample of core.filter((s) => s.seconds > 0 && s.speed > 0))
      values.push(sample.speed)
    return key
  })
  const ranges = new Map(
    Array.from(groups, ([key, values]) => [key, speedRange(values)] as const),
  )
  return keys.map((key, i) => {
    const range = key ? ranges.get(key) : undefined
    const segment = segments[i]
    const parts = timerParts(segment)
    return {
      range,
      ...initialMovement(parts[0], Math.floor(segment.length / 4), range),
      previous: previousSpeed(segments[i - 1]?.at(-1), segments[i][0]),
      interval: intervals[i],
      missing: new Set(
        parts.flatMap((part) =>
          missingSpeeds(part, intervals[i].constantSpeed),
        ),
      ),
    }
  })
}

/** До alignTimer разность временных меток и активного времени показывает паузу. */
function interrupted(previous: Sample, current: Sample) {
  return (
    previous.paused ||
    current.paused ||
    current.time - previous.time > current.seconds
  )
}

/** Разделяет соседние отсчёты для локального анализа, сохраняя общую цель этапа. */
function timerParts(segment: Sample[]) {
  const parts: Sample[][] = []
  let start = 0
  for (let i = 1; i < segment.length; i++) {
    if (!interrupted(segment[i - 1], segment[i])) continue
    parts.push(segment.slice(start, i))
    start = i
  }
  parts.push(segment.slice(start))
  return parts
}

function previousSpeed(previous: Sample | undefined, first: Sample) {
  if (previous && !interrupted(previous, first)) return previous.speed
}

export type Profile = ReturnType<typeof speedProfiles>[number]

/** Робастный диапазон скорости. При нулевом MAD нет оценки разброса. */
function speedRange(values: number[]) {
  if (values.length < 3) return
  const center = median(values)
  const mad = median(values.map((v) => Math.abs(v - center)))
  if (!mad) return
  // 1,4826 переводит MAD в оценку σ нормальной выборки. Порог из эксперимента.
  const tolerance = 2.5 * 1.4826 * mad
  return {
    low: center - tolerance,
    high: center + tolerance,
    tolerance,
    center,
  }
}

/** Для переменной скорости ищем только перенос режима с предыдущего этапа.
 * Один обычный отсчёт между пиками не завершает проверку перехода.
 */
function transition(segment: Sample[], profile: Profile) {
  const { range, previous } = profile
  if (
    !range ||
    !previous ||
    Math.abs(segment[0].speed - previous) > range.tolerance
  )
    return []
  const prefix = profile.transitionStart
  if (!prefix.length || inRange(prefix[0], range)) return []
  return transientPeaks(prefix, profile.next, range.high)
}

/** Подтверждать пик может только следующий отсчёт непрерывного движения. */
function initialMovement(
  part: Sample[],
  limit: number,
  range: ReturnType<typeof speedRange>,
) {
  const edge = part.slice(0, limit)
  // Два обычных отсчёта подряд завершают переход для обеих проверок MAD.
  const end = edge.findIndex((s, i) => {
    if (!s.seconds || !s.speed) return true
    return range && i > 0 && inRange(edge[i - 1], range) && inRange(s, range)
  })
  const transitionStart = end < 0 ? edge : edge.slice(0, end)
  const next = part[transitionStart.length]
  return {
    transitionStart,
    next: next?.speed && next.seconds ? next : undefined,
  }
}

/** Проверяет попадание в исходный диапазон MAD. */
function inRange(sample: Sample, range: NonNullable<Profile['range']>) {
  return sample.speed >= range.low && sample.speed <= range.high
}

/** Сохраняем плавное замедление и затяжной переход без возврата к обычной скорости. */
function transientPeaks(
  prefix: Sample[],
  next: Sample | undefined,
  high: number,
) {
  const peaks = prefix.filter((s) => s.speed > high)
  const last = prefix.lastIndexOf(peaks[peaks.length - 1])
  if (last === prefix.length - 1 && (!next || next.speed > high)) return []
  if (
    last > 0 &&
    prefix.slice(1, last + 1).every((s, i) => s.speed < prefix[i].speed)
  )
    return []
  return peaks
}

/** Длительность отсчёта учитывает только активную часть таймера. */
function activeZero(sample: Sample) {
  return sample.seconds > 0 && sample.speed === 0
}

/** Нулевые отсчёты группируем только внутри этапа и непрерывной работы таймера. */
function zeroRuns(segment: Sample[]) {
  const runs: Sample[][] = []
  let run: Sample[] = []
  for (const sample of segment) {
    if (!activeZero(sample)) {
      run = []
      continue
    }
    if (!run.length) runs.push(run)
    run.push(sample)
  }
  return runs
}

/** Проверяем последние два отсчёта, чтобы исключить остаточный каденс в начале остановки. */
function repeatedMotion(run: Sample[]) {
  return run.at(-1)?.movement && run.at(-2)?.movement
}

/** При постоянной скорости повторяющиеся провалы с признаками шагов
 * считаем потерей сигнала. В одиночных провалах доверяем только самим отсчётам.
 */
function missingSpeeds(segment: Sample[], constant?: boolean) {
  const runs = zeroRuns(segment)
  const repeated = constant && runs.filter(repeatedMotion).length > 1
  return runs.flatMap((run) =>
    repeated && repeatedMotion(run) ? run : run.filter((s) => s.movement),
  )
}

/** Стартовая скорость влияет на максимум даже при нулевой длительности отсчёта. */
function canCheckSpeed(sample: Sample) {
  return !sample.paused && sample.speed > 0
}

/** Для постоянной скорости проверяем весь этап, включая обе стороны диапазона MAD. */
function replacements(segment: Sample[], profile: Profile) {
  const { interval, range, missing } = profile
  if (!interval.isModified) return new Set<Sample>()
  const fixed = new Set(missing)
  if (!interval.constantSpeed)
    return new Set([...fixed, ...transition(segment, profile)])
  if (range) {
    for (const s of segment.filter(
      (s) => canCheckSpeed(s) && !inRange(s, range),
    ))
      fixed.add(s)
  }
  return fixed
}

/** Распределяет остаток дистанции между незаменёнными записями пропорционально скорости. */
function factors(
  segment: Sample[],
  fixed: Set<Sample>,
  { target, active }: { target: number; active: number },
) {
  let moving = 0,
    reserved = 0,
    integral = 0
  for (const s of segment) {
    if (s.seconds === 0) continue
    if (fixed.has(s)) {
      moving += s.seconds
      reserved += s.seconds
    } else if (s.speed > 0) {
      moving += s.seconds
      integral += s.seconds * s.speed
    }
  }
  // Вариант C резервирует заменённым отсчётам скорость дорожки.
  // Если все движущиеся точки заменены, вся дистанция приходится на них.
  return distribute({ moving, reserved, integral }, active, target)
}

/** Вычисляет скорость замен и множитель для оставшихся точек. */
function distribute(
  {
    moving,
    reserved,
    integral,
  }: { moving: number; reserved: number; integral: number },
  active: number,
  target: number,
) {
  const duration = integral ? active : moving
  const replacement = duration ? target / duration : 0
  const factor = integral ? (replacement * (duration - reserved)) / integral : 0
  return { replacement, factor, moving }
}

/** При вводе дистанции повторно проверяем только обнаруженный переход. */
function peakCandidates(
  segment: Sample[],
  profile: Profile,
  spikes: Set<Sample>,
) {
  if (profile.interval.constantSpeed) return segment
  return segment.some((s) => s.speed > 0 && spikes.has(s))
    ? profile.transitionStart
    : []
}

/** После нормализации переносим относительный разброс MAD на целевую скорость.
 * Каждая итерация исключает новые пики из масштабирования, сохраняя дистанцию.
 */
export function speedFactors(
  segment: Sample[],
  profile: Profile,
  target: number,
) {
  const spikes = replacements(segment, profile)
  const { range } = profile
  const goal = {
    target,
    active: segment.reduce((sum, s) => sum + s.seconds, 0),
  }
  let result = factors(segment, spikes, goal)
  const candidates = peakCandidates(segment, profile, spikes)
  if (range && result.moving && candidates.length) {
    const limit = ((target / result.moving) * range.high) / range.center
    while (addPeaks(candidates, spikes, { factor: result.factor, limit })) {
      result = factors(segment, spikes, goal)
    }
  }
  return { ...result, spikes }
}

/** Отмечает выбросы среди масштабированных положительных скоростей. */
function addPeaks(
  segment: Sample[],
  fixed: Set<Sample>,
  { factor, limit }: { factor: number; limit: number },
) {
  const before = fixed.size
  for (const sample of segment) {
    if (canCheckSpeed(sample) && sample.speed * factor > limit)
      fixed.add(sample)
  }
  return before !== fixed.size
}
