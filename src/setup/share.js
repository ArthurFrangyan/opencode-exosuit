// Sharing: add a setting from somebody else, write an own one where it is easy to find, delete an own one.
import { existsSync, mkdirSync, readFileSync, renameSync, statSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual } from "node:util"
import { HOME, readJson, writeJson } from "../home.js"
import { OWN, problems, tidy, usual } from "../settings.js"
import { short } from "./form.js"

const MOST = 100_000 // letters. A setting has about 2,000
export const fileName = (s) => `${short(s.by)}-${short(s.name ?? usual(s))}.json`

// Takes the text of a setting, also with other text around it, or the place of the file.
function content(given) {
  if (given.includes("{")) return given.slice(given.indexOf("{"), given.lastIndexOf("}") + 1)
  const plain = given.replace(/^["']|["']$/g, "") // a file that is dragged into the window comes with quotes
  const file = plain.startsWith("file:") ? fileURLToPath(plain) : path.resolve(os.homedir(), plain.replace(/^~[\\/]/, ""))
  if (!existsSync(file) || !statSync(file).isFile()) throw new Error(`There is no file ${file}`)
  if (statSync(file).size > MOST) throw new Error("This file is too big for a setting.")
  return readFileSync(file, "utf8").replace(/^\uFEFF/, "")
}

// Gives back only what belongs into a setting. Everything else in the text is left out.
export function read(given) {
  let one
  const text = content(given.trim())
  try {
    one = JSON.parse(text)
  } catch {
    throw new Error("This is no complete setting. Please copy all of it, from the first { to the last }.")
  }
  const wrong = problems(one)
  if (wrong.length) throw new Error(`This setting cannot be used: ${wrong.join(", ")}.`)
  return { name: usual(one), ...tidy(one) }
}

export function add(setting) {
  const file = path.join(OWN, fileName(setting))
  if (existsSync(file)) throw new Error(`You already have a setting called "${setting.name}".`)
  writeJson(file, setting)
  return `my/${path.basename(file, ".json")}`
}

export const place = (setting) => path.join(OWN, `${setting.id.slice("my/".length)}.json`)

// Writes the file into the Downloads folder. The notes are kept for the next time.
export function share(setting, notes, folder = [path.join(os.homedir(), "Downloads"), os.homedir()].find(existsSync)) {
  const one = tidy({ ...setting, notes })
  const wrong = problems(one)
  if (wrong.length) throw new Error(`This setting cannot be shared yet: ${wrong.join(", ")}.`)
  const file = path.join(folder, fileName(one))
  if (existsSync(file)) {
    let old
    try {
      old = readJson(file)
    } catch {}
    if (!isDeepStrictEqual([old?.name, old?.by], [one.name, one.by])) throw new Error(`There is another file already: ${file}`)
  }
  writeJson(place(setting), one)
  writeJson(file, one)
  return file
}

// Moves the file to the backups, so a mistake can be undone.
export function remove(setting) {
  const file = path.join(HOME, "backups", `${path.basename(place(setting), ".json")}_${new Date().toISOString().replace(/[:.]/g, "-")}.json`)
  mkdirSync(path.dirname(file), { recursive: true })
  renameSync(place(setting), file)
  return file
}
