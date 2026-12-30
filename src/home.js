// All paths in one place. Nobody has to edit a path anywhere else.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { edited, parse } from "./jsonc.js"

// This package.
export const PACKAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
// OpenCode's settings.
export const FOLDER = process.env.OPENCODE_CONFIG_DIR || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "opencode")
// Where OpenCode keeps what was used last. Only read, never written.
export const STATE = path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state"), "opencode")
// OpenCode reads both names. The one with the c only counts for us if there is no other one.
const names = ["opencode.json", "opencode.jsonc"].map((name) => path.join(FOLDER, name))
export const SETTINGS = process.env.OPENCODE_CONFIG || (names.find((file) => existsSync(file)) ?? names[0])

export function readJson(file, otherwise) {
  try {
    return parse(readFileSync(file, "utf8"))
  } catch (error) {
    if (error.code === "ENOENT" && otherwise !== undefined) return otherwise
    if (error.code === "ENOENT") throw new Error(`There is no file ${file}`)
    throw new Error(`${path.basename(file)} could not be read.${error.line ? ` Something is wrong in line ${error.line}, or just before it.` : ""}`)
  }
}

// The comments of a person stay. A file without any is written anew.
function said(file, value) {
  const text = existsSync(file) ? readFileSync(file, "utf8") : "{}"
  try {
    JSON.parse(text.replace(/^\uFEFF/, ""))
  } catch {
    return edited(text, value)
  }
  return `${JSON.stringify(value, null, 2)}\n`
}

// First a new file, then the exchange: the old one is never half overwritten.
export function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(`${file}.new`, said(file, value))
  renameSync(`${file}.new`, file)
}

// The usual place of our files is beside the chats of OpenCode, so they come along when somebody keeps OpenCode somewhere else. Its uninstall leaves this folder alone.
export const USUAL = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "opencode", "exosuit")
const FIRST = path.join(os.homedir(), ".opencode-exosuit") // the usual place of the first versions. Who has it keeps it

// Another place, for example on a second drive. /exosuit writes it, see folders/move.js. In opencode.json:
//   "plugins": [{ "package": "...opencode-exosuit", "options": { "home": "D:/brain" } }]
export const isOurs = (entry) => /opencode-exosuit/.test(entry?.package ?? entry) // OpenCode itself only writes the name, without the braces
export function homeNow() {
  let chosen
  try {
    chosen = readJson(SETTINGS, {}).plugins?.find(isOurs)?.options?.home
  } catch {} // a broken file must not stop OpenCode
  return path.normalize(process.env.EXOSUIT_HOME || chosen || (existsSync(FIRST) && !existsSync(USUAL) ? FIRST : USUAL))
}

// Our own files: config, notes of the chats, notebook, measurements. It stays the same until OpenCode is opened again.
export const HOME = homeNow()
export const NOTEBOOK = path.join(HOME, "INDEX.md")

// A copy of OpenCode's settings, made before every change.
export function backup() {
  if (!existsSync(SETTINGS)) return
  const file = path.join(HOME, "backups", `opencode_${new Date().toISOString().replace(/[:.]/g, "-")}.json`)
  mkdirSync(path.dirname(file), { recursive: true })
  copyFileSync(SETTINGS, file)
  return file
}
