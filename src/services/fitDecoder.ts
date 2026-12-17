import { Decoder, Stream } from '@garmin/fitsdk'

export const decodeFit = (buffer: ArrayBuffer) => {
    const stream = Stream.fromArrayBuffer(buffer)
    const decoder = new Decoder(stream)

    return decoder.read()
}
