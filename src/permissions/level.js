// The permission level, kept in one small text file, so the menu and the program see the same value.
//   ask    asks before everything
//   read   looking at the project is free, everything else follows the rules in opencode.json
//   all    asks nothing
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { HOME } from "../home.js"

const FILE = process.env.PERMISSION_LEVEL_FILE || path.join(HOME, "permission-level.txt")
export const LEVELS = ["ask", "read", "all"]

export function level() {
  try {
    const value = readFileSync(FILE, "utf8").trim()
    return LEVELS.includes(value) ? value : "read"
  } catch {
    return "read"
  }
}

export function setLevel(value) {
  mkdirSync(path.dirname(FILE), { recursive: true })
  writeFileSync(FILE, `${value}\n`)
}
