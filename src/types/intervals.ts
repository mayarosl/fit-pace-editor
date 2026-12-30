import type { decodeFit } from '@/services/fitDecoder'

export type Splits = NonNullable<
  ReturnType<typeof decodeFit>['messages']['splitMesgs']
>

export interface WorkoutInterval {
  readonly id: number
  // TODO(#5): narrow splitType to IntervalType
  readonly splitType: string
  readonly startTime: Splits[number]['startTime']
  readonly endTime: Splits[number]['endTime']
  readonly durationSeconds: number | undefined
  readonly originalDistanceMeters: number | undefined
  readonly originalSpeed: number | undefined
}

export type DistanceOverrides = Partial<Record<number, number>>

export interface EditableInterval extends WorkoutInterval {
  readonly distanceMeters: number | undefined
  readonly speed: number | undefined
  readonly isModified: boolean
  readonly constantSpeed?: boolean
}
