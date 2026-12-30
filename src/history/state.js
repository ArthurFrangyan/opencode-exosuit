// The switch /history is OpenCode's own setting for its index of all chats ("experimental": { "sqlite_fts": true } in opencode.json).
// OpenCode notices the change by itself and builds the index. So there is only one place that says on or off.
import { readJson, SETTINGS, writeJson } from "../home.js"

export function on() {
  try {
    return readJson(SETTINGS).experimental?.sqlite_fts === true
  } catch {
    return false
  }
}

export function save(value) {
  const settings = readJson(SETTINGS, {})
  const { sqlite_fts, ...others } = settings.experimental ?? {}
  if (value) settings.experimental = { ...others, sqlite_fts: true }
  else if (Object.keys(others).length) settings.experimental = others
  else delete settings.experimental
  writeJson(SETTINGS, settings)
}
