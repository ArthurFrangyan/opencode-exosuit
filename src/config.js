// The user's choices, in one small file: ~/.opencode-exosuit/exosuit.json. The menu /exosuit changes the same file.
//   setting     the setting you chose last
//   favorites   settings you marked with ctrl+f
//   name        your name or nickname, for settings you make
//   memory      GB of your graphics card, only needed if it is not recognized
//   before      what /online switched off, so it can come back
//   modes       the order of the modes on Shift+Tab
//   functions   which built-in functions each model gets to see, see cards/kept.js
//   grow        { [model]: tokens }: a full chat may get this much room before it is shortened. Models that are not here: it is shortened
//   runs        { [name in llama.cpp]: { on, ollama } }: which program runs a model that both have, see models/runs.js
//   originals   { [model]: { model, variants } }: the first values of what somebody changed, see models/originals.js
//   comfyui     { start: open it when needed, after: "automatic", "open" or minutes, keep: GB of normal memory that stay free }
//   parts       true or false for each part
import path from "node:path"
import { HOME, readJson, writeJson } from "./home.js"

const FILE = path.join(HOME, "exosuit.json")
export const PARTS = {
  "session-notes": "Memory for long chats",
  "look-first": "Searches before it answers",
  modes: "Modes on Shift+Tab",
  models: "The list of models, with facts",
  variants: "A name for every variant",
  functions: "Built-in functions for each model",
  guards: "Menu /guards",
  history: "Menu /history",
  show: "Opens files for you",
  "context-size": "Menu /context",
  online: "Menu /online",
  controller: "ComfyUI and AI take turns",
  workflow: "Runs your workflows",
}
const OFF = ["controller"] // only useful together with ComfyUI

export function config() {
  let saved = {}
  try {
    saved = readJson(FILE, {})
  } catch {} // a broken file must not stop OpenCode
  return { ...saved, favorites: Array.isArray(saved.favorites) ? saved.favorites : [], parts: { ...Object.fromEntries(Object.keys(PARTS).map((name) => [name, !OFF.includes(name)])), ...saved.parts } }
}

export const saveConfig = (change) => writeJson(FILE, { ...config(), ...change })
