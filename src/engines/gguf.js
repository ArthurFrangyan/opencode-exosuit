// The beginning of a GGUF file: what its makers wrote into it. The model itself is not read.
import { open, stat } from "node:fs/promises"

const FIRST = 1024 ** 2 // bytes. A picture part needs less, a model with its list of tokens some more
const MOST = 512 * 1024 ** 2
const LONG = 1000 // longer lists (tokens) are of no use here
const NUMBER = { 0: [1, "readUInt8"], 1: [1, "readInt8"], 2: [2, "readUInt16LE"], 3: [2, "readInt16LE"], 4: [4, "readUInt32LE"], 5: [4, "readInt32LE"], 6: [4, "readFloatLE"], 7: [1, "readUInt8"], 10: [8, "readBigUInt64LE"], 11: [8, "readBigInt64LE"], 12: [8, "readDoubleLE"] }
const [BOOL, TEXT, LIST] = [7, 8, 9]
const SHORT = new Error("more to read")

// { values, params }: all values by name, and how many numbers the model has. SHORT if the file goes on.
export function parse(data) {
  let at = 0
  const skip = (bytes) => {
    if (at + bytes > data.length) throw SHORT
    return (at += bytes) - bytes
  }
  const number = (type) => Number(data[NUMBER[type][1]](skip(NUMBER[type][0])))
  const text = () => {
    const length = number(10)
    const from = skip(length)
    return () => data.toString("utf8", from, from + length)
  }
  const value = (type) => {
    if (type === TEXT) return text()()
    if (type === BOOL) return Boolean(number(type))
    if (type !== LIST) return number(type)
    const [inside, count] = [number(4), number(10)]
    if (count <= LONG) return Array.from({ length: count }, () => value(inside))
    if (inside === TEXT) for (let i = 0; i < count; i++) text()
    else skip(NUMBER[inside][0] * count)
  }
  if (data.toString("latin1", skip(4), 4) !== "GGUF") throw new Error("This is no GGUF file.")
  number(4)
  const [tensors, names] = [number(10), number(10)]
  const values = {}
  for (let i = 0; i < names; i++) values[text()()] = value(number(4))
  let params = 0
  for (let i = 0; i < tensors; i++) {
    text()
    params += Array.from({ length: number(4) }, () => number(10)).reduce((a, b) => a * b, 1)
    skip(12) // its type and place
  }
  return { values, params }
}

const known = new Map()
export async function head(file) {
  const { size, mtimeMs } = await stat(file)
  const key = `${file}|${size}|${mtimeMs}`
  if (!known.has(key)) known.set(key, read(file, size).then((h) => ({ ...h, bytes: size })))
  return known.get(key).catch((error) => {
    known.delete(key)
    throw error
  })
}
async function read(file, size) {
  const f = await open(file)
  try {
    for (let length = FIRST; ; length *= 4) {
      const { buffer, bytesRead } = await f.read(Buffer.alloc(Math.min(length, size)), 0, Math.min(length, size), 0)
      try {
        return parse(buffer.subarray(0, bytesRead))
      } catch (error) {
        if (error !== SHORT || length >= Math.min(size, MOST)) throw error === SHORT ? new Error("This GGUF file is not complete.") : error
      }
    }
  } finally {
    await f.close()
  }
}
