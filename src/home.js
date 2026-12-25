// All paths in one place. Nobody has to edit a path anywhere else.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

// Our own files: config, notes of the chats, notebook, measurements.
export const HOME = process.env.EXOSUIT_HOME || path.join(os.homedir(), ".opencode-exosuit")
export const NOTEBOOK = path.join(HOME, "INDEX.md")
// This package.
export const PACKAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
// OpenCode's settings.
export const FOLDER = process.env.OPENCODE_CONFIG_DIR || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "opencode")
export const SETTINGS = process.env.OPENCODE_CONFIG || path.join(FOLDER, "opencode.json")

export function readJson(file, otherwise) {
  try {
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""))
  } catch (error) {
    if (error.code === "ENOENT" && otherwise !== undefined) return otherwise
    if (error.code === "ENOENT") throw new Error(`There is no file ${file}`)
    throw new Error(`${path.basename(file)} could not be read. Comments in it are not supported here.`)
  }
}

// First a new file, then the exchange: the old one is never half overwritten.
export function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(`${file}.new`, `${JSON.stringify(value, null, 2)}\n`)
  renameSync(`${file}.new`, file)
}

// A copy of OpenCode's settings, made before every change.
export function backup() {
  if (!existsSync(SETTINGS)) return
  const file = path.join(HOME, "backups", `opencode_${new Date().toISOString().replace(/[:.]/g, "-")}.json`)
  mkdirSync(path.dirname(file), { recursive: true })
  copyFileSync(SETTINGS, file)
  return file
}
