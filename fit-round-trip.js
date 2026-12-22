import { readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { Decoder, Encoder, Profile, Stream } from '@garmin/fitsdk'

const native = {
  expandSubFields: false,
  expandComponents: false,
  mergeHeartRates: false,
  convertTypesToStrings: false,
  convertDateTimesToDates: false,
}

function decode(bytes, options = {}) {
  const decoder = new Decoder(Stream.fromBuffer(bytes))
  if (!decoder.checkIntegrity()) throw new Error('Invalid FIT header or CRC')
  const events = []
  const definitions = {}
  const baseTypes = {}
  const result = decoder.read({
    includeUnknownData: true,
    ...options,
    mesgListener: (id, fields) => events.push({ id, fields }),
    mesgDefinitionListener({ globalMessageNumber, fieldDefinitions }) {
      for (const { fieldDefinitionNumber, baseType } of fieldDefinitions) {
        const key = globalMessageNumber + '.' + fieldDefinitionNumber
        baseTypes[key] ??= new Set()
        baseTypes[key].add(baseType)
      }
    },
    fieldDescriptionListener(key, developer, description) {
      definitions[key] = { developer, description }
    },
  })
  if (result.errors.length)
    throw new AggregateError(result.errors, 'FIT decode failed')
  return { events, definitions, baseTypes, profile: result.profileVersion }
}

function encode(bytes) {
  const encoder = new Encoder()
  // Register developer descriptions in stream order before the corresponding values.
  const decoder = new Decoder(Stream.fromBuffer(bytes))
  const { errors } = decoder.read({
    ...native,
    includeUnknownData: true,
    fieldDescriptionListener: (...args) => encoder.addDeveloperField(...args),
    mesgListener(id, fields) {
      if (Profile.messages[id]) encoder.onMesg(id, fields)
    },
  })
  if (errors.length) throw new AggregateError(errors, 'FIT encode failed')
  return Buffer.from(encoder.close())
}

function count(target, key) {
  target[key] = (target[key] ?? 0) + 1
}

function summary({ events, profile, definitions }) {
  const counts = {}
  let developerValues = 0
  for (const { id, fields } of events) {
    count(counts, id)
    developerValues += Object.keys(fields.developerFields ?? {}).length
  }
  return {
    profile,
    messages: events.length,
    counts,
    developerDescriptions: Object.keys(definitions).length,
    developerValues,
  }
}

function differences(before, after) {
  const missing = {},
    added = {},
    changed = {}
  let equal = 0
  before.forEach(({ id, fields }, index) => {
    const copy = after[index].fields
    for (const key of new Set([...Object.keys(fields), ...Object.keys(copy)])) {
      const label = Profile.messages[id].name + '.' + key
      if (!Object.hasOwn(copy, key)) count(missing, label)
      else if (!Object.hasOwn(fields, key)) count(added, label)
      else if (!isDeepStrictEqual(fields[key], copy[key])) count(changed, label)
      else equal++
    }
  })
  return { equal, missing, added, changed }
}

function compare(before, after) {
  const supported = before.events.filter(({ id }) => Profile.messages[id])
  const ids = (events) => events.map(({ id }) => id)
  const sameOrder = isDeepStrictEqual(ids(supported), ids(after.events))
  return {
    sameOrder,
    changedBaseTypes: Object.keys(after.baseTypes).filter(
      (key) => !isDeepStrictEqual(before.baseTypes[key], after.baseTypes[key]),
    ),
    sameDeveloperDescriptions: isDeepStrictEqual(
      before.definitions,
      after.definitions,
    ),
    fields: sameOrder ? differences(supported, after.events) : null,
  }
}

function roundTrip(source, destination) {
  const bytes = readFileSync(source)
  const before = decode(bytes)
  const encoded = encode(bytes)
  decode(encoded)
  writeFileSync(destination, encoded, { flag: 'wx' })
  const saved = readFileSync(destination)
  const after = decode(saved)
  const raw = { ...native, applyScaleAndOffset: false }
  const skipped = {}
  for (const { id } of before.events) {
    if (!Profile.messages[id]) count(skipped, id)
  }
  return {
    source: summary(before),
    copy: summary(after),
    skipped,
    decoded: compare(before, after),
    raw: compare(decode(bytes, raw), decode(saved, raw)),
  }
}

const [input, output] = process.argv.slice(2)
if (!input || !output)
  throw new Error('Usage: node fit-round-trip.js input.fit output.fit')
console.log(JSON.stringify(roundTrip(input, output), null, 2))
