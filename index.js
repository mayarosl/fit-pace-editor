import { readFileSync } from 'node:fs'
import { Decoder, Stream } from '@garmin/fitsdk'

const buffer = readFileSync('./fit-files/25402654757_ACTIVITY.fit')
const stream = Stream.fromBuffer(buffer)
const decoder = new Decoder(stream)

const { messages, errors } = decoder.read()
