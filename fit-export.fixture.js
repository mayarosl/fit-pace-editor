import assert from 'node:assert/strict'
import { Decoder, Encoder, Stream } from '@garmin/fitsdk'

export function read(buffer) {
  const decoder = new Decoder(Stream.fromArrayBuffer(buffer))
  assert(decoder.checkIntegrity())
  const { messages, errors } = decoder.read({ includeUnknownData: true })
  assert.deepEqual(errors, [])
  return messages
}

export function fixture({ clockTime, splitDistance = 7, auxiliary } = {}) {
  const start = 1100000000
  const encoder = new Encoder()
  encoder.onMesg(0, { type: 'activity', manufacturer: 1, timeCreated: start })
  if (clockTime !== undefined) encoder.onMesg(2, { clockTime })
  encoder.onMesg(21, { timestamp: start, event: 'timer', eventType: 'start' })
  encoder.onMesg(21, {
    timestamp: start + 2,
    event: 'timer',
    eventType: 'stop',
  })
  encoder.onMesg(21, {
    timestamp: start + 3,
    event: 'timer',
    eventType: 'start',
  })
  encoder.onMesg(21, {
    timestamp: start + 4,
    event: 'timer',
    eventType: 'stopAll',
  })
  const speeds = [0, 2, 3, 0, 2]
  speeds.forEach((enhancedSpeed, i) =>
    encoder.onMesg(20, {
      timestamp: start + i,
      distance: [0, 2, 5, 5, 7][i],
      enhancedSpeed,
      heartRate: 120 + i,
    }),
  )
  if (auxiliary) auxiliary(encoder, start)
  const common = {
    timestamp: start + 4,
    startTime: start,
    totalTimerTime: 3,
    totalElapsedTime: 4,
    totalDistance: 7,
  }
  encoder.onMesg(312, {
    ...common,
    totalDistance: splitDistance,
    splitType: 'intervalActive',
    avgSpeed: 2.333,
    maxSpeed: 3,
    endTime: start + 4,
  })
  encoder.onMesg(313, {
    timestamp: start + 4,
    startTime: start,
    splitType: 'intervalActive',
    totalTimerTime: 3,
    totalDistance: 7,
    avgSpeed: 2.333,
    numSplits: 1,
    maxDistance: 7,
    maxSpeed: 3,
  })
  encoder.onMesg(19, {
    ...common,
    enhancedAvgSpeed: 2.333,
    enhancedMaxSpeed: 3,
  })
  encoder.onMesg(18, {
    ...common,
    enhancedAvgSpeed: 2.333,
    enhancedMaxSpeed: 3,
  })
  encoder.onMesg(34, {
    timestamp: start + 4,
    localTimestamp: start + 10804,
    totalTimerTime: 3,
    numSessions: 1,
  })
  const { buffer } = Uint8Array.from(encoder.close())
  return { buffer, messages: read(buffer) }
}
