// The chats llama.cpp saves on the disk, so that a long chat need not be read again. It writes them itself, one file each time.
// Its settings file says where they are and how much room they get. It looks at the folder again before it reads or writes, so files may be deleted while it runs.
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"

const CHAT = /^[0-9a-f]{16}-[0-9a-f]{32}\.cache$/ // the first part belongs to the model, see make_name() in llama.cpp
const FORMAT = [0x48434143, 2] // the only form of these files we know
const value = (text, name) => new RegExp(`^${name}[ \\t]*=[ \\t]*(.+?)[ \\t]*$`, "m").exec(text)?.[1]

// { folder, limit, files }: limit in GB, undefined for no limit. files: { file, size, used }, the one unused for the longest time first.
export async function saved(settings) {
  const text = await readFile(settings, "utf8")
  const folder = value(text, "cache-disk")
  const limit = Number(value(text, "cache-disk-max-size") ?? 0)
  const names = folder ? await readdir(folder).catch(() => []) : []
  const files = []
  for (const name of names.filter((n) => CHAT.test(n))) {
    const file = path.join(folder, name)
    const s = await stat(file).catch(() => undefined) // llama.cpp may delete one meanwhile
    if (s) files.push({ file, size: s.size, used: s.mtimeMs })
  }
  return { folder, limit: limit > 0 ? limit / 1024 : undefined, files: files.sort((a, b) => a.used - b.used) }
}

// On Windows a file that is being read cannot be deleted, a moment later it can.
const remove = (file) => rm(file, { force: true, maxRetries: 10, retryDelay: 200 })

// llama.cpp loads no model if the folder is missing.
export async function makeFolder(settings) {
  const { folder } = await saved(settings)
  if (folder) await mkdir(folder, { recursive: true })
}

export async function removeAll(settings) {
  for (const { file } of (await saved(settings)).files) await remove(file)
}

export async function setLimit(settings, gb) {
  const text = await readFile(settings, "utf8")
  const line = `cache-disk-max-size = ${Math.round(gb * 1024)}`
  if (!value(text, "cache-disk")) throw new Error("llama.cpp does not save chats yet.")
  await writeFile(`${settings}.new`, value(text, "cache-disk-max-size") ? text.replace(/^cache-disk-max-size[ \t]*=.*$/m, () => line) : text.replace(/^cache-disk[ \t]*=.*$/m, (first) => `${first}\n${line}`))
  await rename(`${settings}.new`, settings)
}

// llama.cpp keeps the limit by itself, but only when it saves the next chat. After a smaller limit the room shall be free at once.
export async function shrink(settings) {
  const { files, limit = Infinity } = await saved(settings)
  for (const { file } of over(files, limit)) await remove(file)
}

// The files that have to go for a limit in GB, the one unused for the longest time first.
export function over(files, limit) {
  let more = files.reduce((sum, f) => sum + f.size, 0) - limit * 1024 ** 3
  return files.filter(({ size }) => more > 0 && ((more -= size), true))
}

// What a file was made from: its tokens, and where the last question ended. Undefined for a form we do not know.
async function head({ file, size }) {
  const f = await open(file)
  try {
    const at = async (place, length) => (await f.read(Buffer.alloc(length), 0, length, place)).buffer
    const h = await at(0, 56)
    if (FORMAT.some((n, i) => h.readUInt32LE(i * 4) !== n)) return
    const [, looks, listed, main, draft] = [0, 1, 2, 3, 4].map((i) => Number(h.readBigUInt64LE(8 + i * 8)))
    const list = await at(56, listed)
    if (list.readInt32LE(0) !== -1) return
    const tokens = new Int32Array(list.buffer.slice(list.byteOffset + 12, list.byteOffset + 12 + list.readUInt32LE(8) * 4))
    let question
    for (let place = 56 + listed + main + draft, i = 0; i < looks && place < size; i++) {
      const look = await at(place, 40)
      question = Number(look.readBigInt64LE(0))
      place += 40 + [16, 24, 32].reduce((sum, n) => sum + Number(look.readBigUInt64LE(n)), 0)
    }
    return { tokens, question }
  } finally {
    await f.close()
  }
}

// Each time a model leaves the card its chat is saved again, and the older file mostly stays: the end of an answer looks a little different later.
// A file is out of date if a newer one has everything up to its last question. Some models (Ministral, Phi) have no such mark, theirs stay.
export async function removeOld(settings) {
  const { files } = await saved(settings)
  const heads = []
  for (const f of files) heads.push(await head(f).catch(() => undefined))
  const model = (f) => path.basename(f.file).slice(0, 16)
  const old = files.filter((f, i) => {
    const { tokens, question } = heads[i] ?? {}
    return question && files.some((g, j) => j > i && model(g) === model(f) && heads[j]?.tokens.length >= question && tokens.subarray(0, question).every((t, n) => t === heads[j].tokens[n]))
  })
  for (const { file } of old) await remove(file)
  return old.length
}
