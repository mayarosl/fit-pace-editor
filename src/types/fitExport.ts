import type { FitMessages } from '@garmin/fitsdk'

export interface Sample {
  time: number
  seconds: number
  paused: boolean
  movement?: boolean
  speed: number
  distance: number
}

export interface Correction {
  samples: Sample[]
  normalized: number[]
  total: number
}

export interface Metrics {
  distance: number
  average: number
  maximum: number
  longest?: number
}

export interface ActivityTotals {
  session: Metrics[]
  lap: Metrics[]
  split: (Metrics | null)[]
  splitSummary: (Metrics | null)[]
}

export interface ExportSource {
  buffer: ArrayBuffer
  messages: FitMessages
  name: string
}
