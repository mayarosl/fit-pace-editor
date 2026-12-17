import { readFileSync } from 'node:fs'
import { Decoder, Stream } from '@garmin/fitsdk'

const filePath = process.argv[2]

if (!filePath) {
    console.error('Please provide a path to a FIT file')
    process.exit(1)
}

const buffer = readFileSync(filePath)
const stream = Stream.fromBuffer(buffer)
const decoder = new Decoder(stream)

const { messages, errors } = decoder.read()

if (errors.length > 0) {
    console.error('FIT decoding failed:', errors)
    process.exit(1)
}

console.log('FIT file decoded successfully')
