// Choosing a folder by typing: which ones fit what stands in the field.
import { existsSync } from "node:fs"
import { readdir, stat } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { wrap } from "../models/details.js"

const WINDOWS = process.platform === "win32"
const ENDS = WINDOWS ? /[\\/]$/ : /\/$/
const HIDDEN = /^(\.|\$|System Volume Information$|Recovery$)/i
const by = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })

// The way Windows copies a path has quotation marks, and ~ is the folder of the person
export const tidy = (text) => text.trim().replace(/^"(.*?)"?$/, "$1").replace(/^~(?=$|[\\/])/, os.homedir())
export const whole = (text) => path.isAbsolute(text) && (!WINDOWS || /^([a-z]:[\\/]|[\\/]{2})/i.test(text))
// Goes into a folder: its name with the sign behind it, so that what is in it comes
export const into = (folder) => (ENDS.test(folder) ? folder : folder + path.sep)

async function foldersIn(folder) {
  const list = await readdir(folder, { withFileTypes: true }).catch(() => []) // some may not be read
  const good = await Promise.all(list.map(async (one) => one.isDirectory() || (one.isSymbolicLink() && (await stat(path.join(folder, one.name)).then((s) => s.isDirectory(), () => false)))))
  return list.filter((_, i) => good[i]).map((one) => one.name).toSorted(by.compare)
}

// [{ folder, tag }]. shortcuts: they stand there as long as nothing was typed. fresh: a new folder may be chosen too, it always comes last so nobody makes one by accident
export async function fitting(text, { shortcuts = [], fresh = false } = {}) {
  const wanted = tidy(text)
  if (!wanted) return shortcuts
  if (!whole(wanted)) return []
  const inner = ENDS.test(wanted)
  const above = inner ? wanted : path.dirname(wanted)
  const begin = inner ? "" : path.basename(wanted).toLowerCase()
  const names = (await foldersIn(above)).filter((name) => name.toLowerCase().startsWith(begin) && (begin || !HIDDEN.test(name)))
  const list = names.map((name) => ({ folder: path.join(above, name) }))
  const own = path.normalize(inner && path.dirname(wanted) !== path.normalize(wanted) ? wanted.replace(ENDS, "") : wanted)
  if (inner && existsSync(own)) list.unshift({ folder: own, tag: "this folder" })
  if (fresh && !existsSync(own) && existsSync(path.dirname(own))) list.push({ folder: own, tag: "new" })
  return list
}

// The first folder on the way there that does not exist, undefined if all of them do. From the top: a PC in the network that is off is only asked once
export async function missing(folder) {
  const { root } = path.parse(path.normalize(folder))
  let now = root
  for (const part of ["", ...path.normalize(folder).slice(root.length).split(path.sep).filter(Boolean)]) {
    now = path.join(now, part)
    if (!(await stat(now).then((s) => s.isDirectory(), () => false))) return now
  }
}

// The whole path in as many lines as it needs, always broken behind a sign between two folders
export function folded(folder, width) {
  const lines = [""]
  for (const part of folder.split(/(?<=[\\/])/)) {
    if (lines.at(-1) && lines.at(-1).length + part.length > width) lines.push("")
    lines[lines.length - 1] += part
  }
  return lines
}

// The folder that all of these are in, "" if they are on different drives
export function above(folders) {
  const parts = folders.map((folder) => path.normalize(folder).split(path.sep))
  const same = parts[0]?.findIndex((part, i) => parts.some((other) => other[i] !== part)) ?? 0
  return same < 0 ? path.normalize(folders[0]) : parts[0].slice(0, same).join(path.sep) + (same === 1 ? path.sep : "")
}

// A sentence with a path in it, so short that it needs no more than `most` lines: then only the end of the path stands there
const PATH = WINDOWS ? /([a-z]:\\|\\\\)(?:(?!\. |\.$).)*/i : /\/(?:(?!\. |\.$).)*/
const LEAST = 12 // so much of the path always stays
export function brief(text, width, most = 2) {
  const [long] = text.match(PATH) ?? []
  const fits = (said) => wrap(said, width).length <= most && said.split(" ").every((word) => word.length <= width)
  if (!long || fits(text)) return text
  for (let room = Math.min(long.length, width); room > LEAST; room--) {
    const said = text.replace(long, () => tail(long, room))
    if (fits(said)) return said
  }
  return text.replace(long, () => tail(long, LEAST))
}

// A long path keeps its end, because there stands what it is about
export function tail(folder, width) {
  if (folder.length <= width) return folder
  const parts = folder.split(path.sep)
  while (parts.length > 1 && parts.join(path.sep).length + 2 > width) parts.shift()
  const end = `…${path.sep}${parts.join(path.sep)}`
  return end.length <= width ? end : `…${end.slice(1 - width)}`
}
