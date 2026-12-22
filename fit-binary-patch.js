// node fit-binary-patch.js input.fit new-copy.fit
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { CrcCalculator, Decoder, Profile, Stream } from '@garmin/fitsdk'

const session = Profile.MesgNum.SESSION
const distance = Profile.messages[session].fields[9]

function checkFile(bytes) {
  assert([12, 14].includes(bytes[0]), 'Неподдерживаемый заголовок FIT')
  assert(bytes.length >= bytes[0] + 2, 'Обрезанный файл')
  assert([1, 2].includes(bytes[1] >> 4), 'Неподдерживаемая версия FIT')
  const end = bytes[0] + bytes.readUInt32LE(4)
  assert.equal(end + 2, bytes.length, 'Неверная длина или несколько FIT-файлов')
  assert.equal(
    CrcCalculator.calculateCRC(bytes, 0, end),
    bytes.readUInt16LE(end),
    'Ошибка CRC файла',
  )
  assert(
    new Decoder(Stream.fromBuffer(bytes)).checkIntegrity(),
    'Ошибка заголовка или CRC',
  )
  return end
}

function readFields(cursor, count, definition) {
  const fields = new Set()
  for (let i = 0; i < count; i++) {
    const [id, size, type] = cursor.take(3)
    assert(size && !fields.has(id), 'Пустое или повторное поле')
    fields.add(id)
    if (definition.id === session && id === distance.num) {
      assert(
        size === 4 && type === 0x86,
        'Ожидалось скалярное поле totalDistance типа uint32',
      )
      definition.relative = definition.size
    }
    definition.size += size
  }
}

function readDefinition(cursor, header) {
  const [reserved, architecture, low, high, count] = cursor.take(5)
  assert(reserved === 0 && architecture <= 1, 'Некорректное определение FIT')
  const little = architecture === 0
  const id = little ? low + high * 256 : high + low * 256
  const definition = { id, little, size: 0 }
  readFields(cursor, count, definition)
  if (header & 0x20) {
    const [extra] = cursor.take(1)
    // Developer fields follow all standard fields, including unknown ones.
    for (let i = 0; i < extra; i++) definition.size += cursor.take(3)[1]
  }
  return definition
}

function readRecord(cursor, definitions) {
  const [header] = cursor.take(1)
  assert(!(header & 0x80), 'Сжатые временные метки не поддерживаются')
  assert(!(header & 0x10), 'Зарезервированный бит заголовка')
  const local = header & 0x0f
  if (header & 0x40) {
    definitions.set(local, readDefinition(cursor, header))
    return
  }
  assert(!(header & 0x20), 'Некорректный заголовок данных')
  const definition = definitions.get(local)
  assert(definition, 'Нет определения локального сообщения')
  const start = cursor.position
  cursor.take(definition.size)
  return { ...definition, start }
}

function locate(bytes) {
  const end = checkFile(bytes)
  const cursor = {
    position: bytes[0],
    take(size) {
      const start = this.position
      this.position += size
      assert(this.position <= end, 'Запись выходит за границы данных FIT')
      return bytes.subarray(start, this.position)
    },
  }
  const definitions = new Map()
  const ids = []
  const sessions = []
  while (cursor.position < end) {
    const record = readRecord(cursor, definitions)
    if (!record) continue
    ids.push(record.id)
    if (record.id === session) sessions.push(record)
  }
  assert.equal(sessions.length, 1, 'Требуется ровно одна сессия')
  const [{ start, relative, little }] = sessions
  assert.notEqual(relative, undefined, 'В сессии отсутствует totalDistance')
  return { offset: start + relative, little, end, ids }
}

function patch(bytes, layout) {
  const copy = Buffer.from(bytes)
  const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength)
  const { offset, little, end } = layout
  const raw = view.getUint32(offset, little)
  assert.equal(distance.name, 'totalDistance')
  assert.equal(distance.scale, 100)
  assert.equal(distance.offset, 0)
  const next = raw + distance.scale
  assert(next < 0xffffffff, 'Невалидная дистанция или переполнение uint32')
  view.setUint32(offset, next, little)
  view.setUint16(end, CrcCalculator.calculateCRC(copy, 0, end), true)
  return { copy, before: raw, after: next }
}

function decode(bytes, raw) {
  const events = []
  const decoder = new Decoder(Stream.fromBuffer(bytes))
  const { errors } = decoder.read({
    includeUnknownData: true,
    expandComponents: !raw,
    expandSubFields: !raw,
    convertTypesToStrings: !raw,
    convertDateTimesToDates: !raw,
    applyScaleAndOffset: !raw,
    mergeHeartRates: !raw,
    mesgListener: (id, fields) => events.push({ id, fields }),
  })
  if (errors.length)
    throw new AggregateError(errors, 'Ошибка декодирования FIT')
  return events
}

function compareMessages(source, copy, { layout, before, after, raw }) {
  const original = decode(source, raw)
  const saved = decode(copy, raw)
  assert.deepEqual(
    original.map(({ id }) => id),
    layout.ids,
  )
  assert.equal(saved.length, original.length)
  const scale = raw ? 1 : distance.scale
  original.forEach(({ id, fields }, index) => {
    assert.equal(saved[index].id, id, 'Изменён порядок сообщений')
    if (id === session) assert.equal(fields.totalDistance, before / scale)
    const expected =
      id === session ? { ...fields, totalDistance: after / scale } : fields
    assert.deepEqual(
      saved[index].fields,
      expected,
      `Расхождение в сообщении №${index}, тип ${id}`,
    )
  })
}

function verify(source, copy, experiment) {
  const { layout } = experiment
  assert.equal(copy.length, source.length)
  assert.deepEqual(locate(copy), layout)
  const changes = []
  for (let i = 0; i < source.length; i++) {
    if (source[i] === copy[i]) continue
    assert(
      i >= layout.end || (i >= layout.offset && i < layout.offset + 4),
      `Лишнее изменение по смещению ${i}`,
    )
    changes.push(i)
  }
  for (const raw of [true, false])
    compareMessages(source, copy, { ...experiment, raw })
  return changes
}

function run(input, output) {
  assert(input && output, 'node fit-binary-patch.js input.fit new-copy.fit')
  const source = readFileSync(input)
  const layout = locate(source)
  const { copy, before, after } = patch(source, layout)
  const experiment = { layout, before, after }
  verify(source, copy, experiment)
  writeFileSync(output, copy, { flag: 'wx' })
  const saved = readFileSync(output)
  assert(source.equals(readFileSync(input)), 'Исходный файл изменился')
  const changes = verify(source, saved, experiment)
  console.log({
    bytes: saved.length,
    messages: layout.ids.length,
    types: new Set(layout.ids).size,
    offset: layout.offset,
    before: before / distance.scale,
    after: after / distance.scale,
    changes,
    crc: saved.readUInt16LE(layout.end).toString(16),
  })
}

run(process.argv[2], process.argv[3])
