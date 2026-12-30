import type {
  DistanceOverrides,
  EditableInterval,
  Splits,
  WorkoutInterval,
} from '@/types/intervals'

/**
 * Возвращает числовой показатель, если он конечный
 * и неотрицательный. Иначе возвращает undefined.
 */
function measurement(value?: number): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
    return value
}

/**
 * Извлекает этапы тренировки из исходных FIT-сообщений,
 * проверяет числовые показатели и преобразует данные
 * в доменную модель приложения.
 *
 * Сохраняет индекс сообщения в исходном массиве
 * для последующего сопоставления интервалов.
 */
export function getWorkoutIntervals(splits: Splits): WorkoutInterval[] {
  return splits.flatMap((split, id) => {
    const { splitType, startTime, endTime } = split
    if (typeof splitType !== 'string' || !splitType.startsWith('interval'))
      return []
    return [
      {
        id,
        splitType,
        startTime,
        endTime,
        durationSeconds: measurement(split.totalTimerTime),
        originalDistanceMeters: measurement(split.totalDistance),
        originalSpeed: measurement(split.avgSpeed),
      },
    ]
  })
}

export type InputUnit = 'km' | 'km/h'

/**
 * Преобразует введённую пользователем дистанцию
 * или скорость в дистанцию в метрах.
 *
 * Поддерживает точку и запятую в качестве
 * десятичного разделителя.
 *
 * При вводе скорости учитывает длительность интервала.
 * Для некорректных значений возвращает undefined.
 */
export function parseDistanceInput(
  input: string,
  unit: InputUnit = 'km',
  seconds?: number,
): number | undefined {
  const value = input.trim()

  if (!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)) return undefined

  const amount = Number(value.replace(',', '.'))

  if (unit === 'km') return measurement(amount * 1000)

  if (seconds === undefined || seconds <= 0) return undefined

  return measurement((amount / 3.6) * seconds)
}

/**
 * Рассчитывает среднюю скорость интервала в м/с
 * на основании дистанции в метрах и длительности
 * в секундах.
 */
function calculateSpeed(meters: number, seconds?: number): number | undefined {
  if (!seconds) return undefined
  return measurement(meters / seconds)
}

/** Относительный допуск для погрешности перевода единиц и обратного пересчёта. */
export function sameMeasurement(a: number, b: number) {
  return (
    Math.abs(a - b) <= 4 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b))
  )
}

// Даже на максимальной дистанции FIT допуск намного меньше шага 0,01 м.
export function sameDistance(meters: number, original: number | undefined) {
  return original !== undefined && sameMeasurement(meters, original)
}

/**
 * Формирует исправленные интервалы на основании
 * исходных данных и изменений пользователя.
 * Пересчитывает среднюю скорость изменённых интервалов,
 * не мутируя исходные данные.
 */
export function applyDistanceOverrides(
  intervals: WorkoutInterval[],
  overrides: DistanceOverrides,
): EditableInterval[] {
  return intervals.map((interval) => {
    const distance = overrides[interval.id]

    const isModified =
      distance !== undefined &&
      !sameDistance(distance, interval.originalDistanceMeters)

    return {
      ...interval,
      isModified,
      distanceMeters: isModified ? distance : interval.originalDistanceMeters,
      speed: isModified
        ? calculateSpeed(distance, interval.durationSeconds)
        : interval.originalSpeed,
    }
  })
}

/**
 * Рассчитывает суммарную дистанцию этапов в метрах.
 * Если дистанция хотя бы одного этапа неизвестна,
 * возвращает undefined.
 */
export function calculateTotalDistance(distances: (number | undefined)[]) {
  let total = 0
  for (const distance of distances) {
    if (distance === undefined) return undefined
    total += distance
  }
  return measurement(total)
}

/**
 * Рассчитывает знаковое расхождение между
 * суммарной и контрольной дистанциями в метрах.
 */
export function calculateDifference(total?: number, reference?: number) {
  const control = measurement(reference)
  if (total === undefined || control === undefined) return undefined
  return total - control
}
