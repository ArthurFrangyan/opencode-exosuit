// The user's choices, in one small file: ~/.opencode-exosuit/exosuit.json. The menu /exosuit changes the same file.
//   profile   "auto", or the name of a file in profiles/ without ".json", or "my-card" for your own measurement
//   parts     true or false for each part
import path from "node:path"
import { HOME, readJson, writeJson } from "./home.js"

const FILE = path.join(HOME, "exosuit.json")
export const PARTS = {
  "session-notes": "Memory for long chats",
  "look-first": "Searches before it answers",
  permissions: "Menu /permissions",
  show: "Opens files for you",
  "context-size": "Menu /context",
  online: "Menu /online",
}

export function config() {
  let saved = {}
  try {
    saved = readJson(FILE, {})
  } catch {} // a broken file must not stop OpenCode
  return { profile: saved.profile ?? "auto", parts: { ...Object.fromEntries(Object.keys(PARTS).map((name) => [name, true])), ...saved.parts } }
}

export const saveConfig = (change) => writeJson(FILE, { ...config(), ...change })
