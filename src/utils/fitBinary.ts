import {
  CrcCalculator,
  Decoder,
  Profile,
  Stream,
  type MesgDefinition,
} from '@garmin/fitsdk'
import { ensure } from './activityCorrection'

export interface BinaryMessage {
  id: number
  index: number
  start: number
  definition: MesgDefinition
  values: Record<string, unknown>
}

function validateHeader(buffer: ArrayBuffer) {
  const view = new DataView(buffer)
  ensure(buffer.byteLength >= 14, 'Слишком короткий FIT-файл.')
  const header = view.getUint8(0)
  // Garmin JS Encoder 21.223.0 writes 0x02 directly.
  const protocol = view.getUint8(1)
  ensure(
    [12, 14].includes(header) &&
      (protocol === 0x02 || [1, 2].includes(protocol >> 4)),
    'Неподдерживаемый заголовок FIT.',
  )
  ensure(
    header + view.getUint32(4, true) + 2 === buffer.byteLength,
    'Неверный размер или составной FIT-файл.',
  )
  ensure(
    new Decoder(Stream.fromArrayBuffer(buffer)).checkIntegrity(),
    'Ошибка контрольной суммы FIT.',
  )
  return header
}

function checkDefinition(d: MesgDefinition) {
  ensure(d.architecture <= 1 && !d.reserved, 'Неизвестный порядок байтов FIT.')
  ensure(!(d.recordHeader & 0x10), 'Недопустимый заголовок определения FIT.')
  const fields = new Set<number>()
  for (const field of d.fieldDefinitions) {
    ensure(
      field.size && !fields.has(field.fieldDefinitionNumber),
      'Повторное или пустое поле FIT.',
    )
    fields.add(field.fieldDefinitionNumber)
  }
}

export function scan(buffer: ArrayBuffer) {
  let position = validateHeader(buffer)
  const bytes = new Uint8Array(buffer)
  const stream = Stream.fromArrayBuffer(buffer)
  const definitions = new Map<number, MesgDefinition>()
  const counts = new Map<number, number>()
  const rows: BinaryMessage[] = []
  const { errors } = new Decoder(stream).read({
    includeUnknownData: true,
    expandComponents: false,
    expandSubFields: false,
    mergeHeartRates: false,
    applyScaleAndOffset: false,
    convertTypesToStrings: false,
    convertDateTimesToDates: false,
    mesgDefinitionListener(d) {
      checkDefinition(d)
      definitions.set(d.localMesgNum, d)
      position = stream.position
    },
    mesgListener(id, fields) {
      const header = bytes[position]
      const definition = definitions.get(header)
      ensure(
        definition?.globalMessageNumber === id,
        'Некорректная ссылка на определение FIT.',
      )
      const start = position + 1
      position = start + definition.messageSize + definition.developerDataSize
      ensure(position === stream.position, 'Неверные границы сообщения FIT.')
      const index = counts.get(id) ?? 0
      rows.push({
        id,
        index,
        start,
        definition,
        values: fields as Record<string, unknown>,
      })
      counts.set(id, index + 1)
    },
  })
  ensure(
    !errors.length,
    'Неподдерживаемая структура FIT или сжатые временные метки.',
  )
  ensure(position === bytes.length - 2, 'Не удалось полностью прочитать FIT.')
  return rows
}

type Patch = { offset: number; size: number; little: boolean; value: number }
function checkValue(
  field: MesgDefinition['fieldDefinitions'][number],
  value: number,
  key: string,
) {
  const { size, baseType } = field
  ensure(
    (baseType === 4 && size === 2) || (baseType === 6 && size === 4),
    'Неподдерживаемый формат поля ' + key,
  )
  ensure(Number.isSafeInteger(value), 'Нечисловое значение ' + key)
  ensure(
    value >= 0 && value < 2 ** (8 * size) - 1,
    'Выход за диапазон поля ' + key,
  )
}

function checkType(
  row: BinaryMessage,
  field: MesgDefinition['fieldDefinitions'][number],
  key: string,
) {
  const expected =
    Profile.messages[row.id]?.fields[field.fieldDefinitionNumber]?.baseType ??
    'uint32'
  ensure(
    expected === (field.size === 2 ? 'uint16' : 'uint32'),
    'Размер поля не совпадает с профилем: ' + key,
  )
}

export function planFields(row: BinaryMessage, updates: Map<string, number>) {
  const patches: Patch[] = []
  let offset = row.start
  const profile = Profile.messages[row.id]
  for (const field of row.definition.fieldDefinitions) {
    const number = field.fieldDefinitionNumber
    const key = profile?.fields[number]?.name ?? String(number)
    const value = updates.get(key)
    if (value !== undefined) {
      checkType(row, field, key)
      checkValue(field, value, key)
      const { size } = field
      patches.push({ offset, size, little: row.definition.endianness, value })
      row.values[key] = value
      updates.delete(key)
    }
    offset += field.size
  }
  ensure(!updates.size, 'Не найдено физическое поле FIT.')
  return patches
}

function checkResult(expected: BinaryMessage[], copy: ArrayBuffer) {
  const actual = scan(copy)
  ensure(actual.length === expected.length, 'Изменилось количество сообщений.')
  actual.forEach((row, i) => {
    const ref = expected[i]
    ensure(
      row.start === ref.start && row.id === ref.id,
      'Нарушен порядок сообщений.',
    )
    for (const [key, value] of Object.entries(ref.values)) {
      if (typeof value === 'number')
        ensure(
          Object.is(row.values[key], value),
          'Расхождение FIT: ' + row.id + '.' + key,
        )
    }
  })
}

export function writeCopy(
  source: ArrayBuffer,
  rows: BinaryMessage[],
  patches: Patch[],
) {
  const copy = source.slice(0)
  const bytes = new Uint8Array(copy)
  const view = new DataView(copy)
  const mask = new Uint8Array(bytes.length)
  for (const { offset, size, little, value } of patches) {
    if (size === 2) view.setUint16(offset, value, little)
    else view.setUint32(offset, value, little)
    mask.fill(1, offset, offset + size)
  }
  const end = bytes.length - 2
  if (patches.length) {
    view.setUint16(end, CrcCalculator.calculateCRC(bytes, 0, end), true)
    mask.fill(1, end)
  }
  const original = new Uint8Array(source)
  ensure(
    bytes.every((v, i) => mask[i] || original[i] === v),
    'Изменены посторонние байты FIT.',
  )
  checkResult(rows, copy)
  return copy
}
