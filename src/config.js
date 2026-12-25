// The user's choices, in one small file: ~/.opencode-exosuit/exosuit.json. The menu /exosuit changes the same file.
//   setting     the setting you chose last
//   favorites   settings you marked with ctrl+f
//   name        your name or nickname, for settings you make
//   memory      GB of your graphics card, only needed if it is not recognized
//   before      what /online switched off, so it can come back
//   parts       true or false for each part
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
  return { ...saved, favorites: Array.isArray(saved.favorites) ? saved.favorites : [], parts: { ...Object.fromEntries(Object.keys(PARTS).map((name) => [name, true])), ...saved.parts } }
}

export const saveConfig = (change) => writeJson(FILE, { ...config(), ...change })
