import { Profile } from '@garmin/fitsdk'
import type { BinaryMessage } from './fitBinary'
import { ensure } from './activityCorrection'

const absolute = new Set([
  'fileId.timeCreated',
  'activity.localTimestamp',
  'timestampCorrelation.systemTimestamp',
  'timestampCorrelation.localTimestamp',
  'event.startTimestamp',
  'session.startTime',
  'lap.startTime',
  'split.startTime',
  'split.endTime',
  'splitSummary.startTime',
])

function presentFieldName(
  row: BinaryMessage,
  num: number,
  invalidValue: number,
) {
  const profile = Profile.messages[row.id]
  const field = profile?.fields[num]
  const name = field ? field.name : String(num)
  const value = row.values[name]
  if (value === undefined || value === invalidValue) return
  return name
}

function isActivityDate(id: number, num: number, name: string) {
  // №253 зарезервирован протоколом FIT для timestamp, в том числе у неизвестных сообщений.
  if (num === Profile.CommonFields.Timestamp) return true
  const profile = Profile.messages[id]
  const field = profile?.fields[num]
  if (!field) return false
  const key = profile.name + '.' + name
  if (absolute.has(key)) return true
  checkOtherDate(field.type, key)
  return false
}

function shifted(value: unknown, delta: number) {
  ensure(
    typeof value === 'number' &&
      value >= 0x10000000 &&
      value + delta >= 0x10000000,
    'Относительная или недопустимая дата FIT.',
  )
  return value + delta
}

export function shiftTimes(
  row: BinaryMessage,
  delta: number,
  updates: Map<string, number>,
) {
  for (const field of row.definition.fieldDefinitions) {
    const num = field.fieldDefinitionNumber
    const name = presentFieldName(row, num, field.invalidValue)
    if (!name || !isActivityDate(row.id, num, name)) continue
    ensure(
      field.baseType === 6 && field.size === 4,
      'Неизвестный тип временной метки.',
    )
    updates.set(name, shifted(row.values[name], delta))
  }
}

function checkOtherDate(type: string | undefined, key: string) {
  // Creation of the referenced workout is independent of the activity.
  if (key === 'trainingFile.timeCreated') return
  ensure(
    type !== 'dateTime' && type !== 'localDateTime',
    'Неизвестное назначение времени: ' + key,
  )
}
