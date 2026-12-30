// How everything is right now, for the pages of /exosuit. Nothing is started here, and nothing is loaded.
import { existsSync, readdirSync, readFileSync, statfsSync } from "node:fs"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { config } from "../config.js"
import { ask as askCard } from "../controller/line.js"
import { connected } from "../engines/comfyui-connect.js"
import { llama } from "../engines/llama.js"
import { ollama } from "../engines/ollama.js"
import { files, programs } from "../folders/places.js"
import { sizeOf } from "../folders/move.js"
import { on } from "../history/state.js"
import { FOLDER, HOME, homeNow, NOTEBOOK } from "../home.js"
import { place } from "../models/download.js"
import { look as aboutOllama } from "../models/facts.js"
import { look } from "../models/llama.js"
import { nameOf } from "../models/title.js"
import { modes, title } from "../modes/list.js"
import { LOCAL } from "../setup/place.js"
import { plan } from "../setup/settings.js"
import { labelOf } from "../setup/variant-row.js"
import { running } from "../shutdown/programs.js"
import { FOLDER as WORKFLOWS, kept, workflows } from "../workflow/list.js"
import { work } from "./lines.js"

export const CHATS = path.join(HOME, "chats")
export { NOTEBOOK, WORKFLOWS }
const LONG = 700 // milliseconds. The page does not wait longer to find out if something is missing

const inside = (folder) => {
  try {
    return readdirSync(folder, { withFileTypes: true }).filter((one) => one.isDirectory()).length
  } catch {
    return 0 // not there yet
  }
}
const facts = () => {
  try {
    return readFileSync(NOTEBOOK, "utf8").split("\n").filter((line) => /^\s*[-*] \S/.test(line)).length
  } catch {
    return 0
  }
}
const free = (folder) => {
  try {
    const { bavail, bsize } = statfsSync(folder)
    return bavail * bsize
  } catch {} // the drive is not there right now
}

// What stands in files, at once
export function quick(context) {
  const { parts } = config()
  const now = context.ui.model.current()
  const how = connected()
  return {
    parts,
    model: now && { name: LOCAL.includes(now.providerID) ? nameOf(now.modelID) : now.modelID, variant: now.variant && labelOf(now.variant) },
    modes: parts.modes ? modes().filter((m) => !m.hidden).map((m) => title(m.id)) : [],
    notes: { long: parts["session-notes"], earlier: parts.history ? on() : undefined, facts: facts(), chats: inside(CHATS) },
    jobs: work(workflows(), kept, Boolean(how && !how.gone)),
    own: { ...files(), free: free(existsSync(homeNow()) ? homeNow() : path.dirname(homeNow())), fixed: Boolean(process.env.EXOSUIT_HOME) },
  }
}

// Which of the programs run, and with which model
export async function runs() {
  const uses = programs()
  const ask = async (used, engine) => {
    if (!used) return
    const now = await engine.state().catch(() => undefined)
    return { on: Boolean(now), model: now?.model, name: now?.model && nameOf(now.model) }
  }
  const [one, two, all, card] = await Promise.all([
    ask(uses.llama, llama),
    ask(uses.ollama, ollama),
    config().parts.controller ? running().catch(() => []) : [],
    config().parts.controller ? askCard("state").catch(() => undefined) : undefined,
  ])
  const program = config().llama?.program
  return { llama: one && { ...one, folder: program && path.dirname(program) }, ollama: two, comfy: { on: Boolean(card?.comfyui || all.some((p) => p.id === "comfyui")) }, card }
}

// The models on this PC: how many, how large, and where
export async function models() {
  const uses = programs()
  const ofLlama = async () => {
    const all = [...new Map(Object.values((await look().catch(() => undefined)) ?? {}).filter((f) => f.file && !f.missing).map((f) => [f.file, f])).values()]
    const folders = [...new Set(all.map((f) => path.dirname(path.normalize(f.file))))]
    return { count: all.length, bytes: all.reduce((sum, f) => sum + (f.bytes ?? 0) + (f.eyes ?? 0), 0), folders, free: folders[0] && free(folders[0]) }
  }
  const ofOllama = async () => {
    try {
      const { folder, free } = await place()
      if (!folder) return { away: true }
      const known = await aboutOllama()
      const sizes = Object.values(known).filter((f) => f?.sizeOf).length // only another context of the same model
      return { count: Object.keys(known).length - sizes, bytes: sizeOf(path.join(folder, "blobs")), folder: path.normalize(folder), free }
    } catch {
      return { off: true }
    }
  }
  const [one, two] = await Promise.all([uses.llama && ofLlama(), uses.ollama && ofOllama()])
  return { llama: one, ollama: two }
}

// How many things are not set up. If Ollama does not answer nobody knows it, then only the very first time counts
export const missing = () =>
  Promise.race([plan().then(({ changes }) => changes.length), new Promise((_, late) => setTimeout(() => late(new Error("late")), LONG))]).catch(() => (existsSync(path.join(FOLDER, "agents", "manual.md")) ? 0 : 1))

// Which of the ways to open ComfyUI is the chosen one
export const wayAt = ({ starts }, how) => Math.max(0, starts.findIndex((s) => isDeepStrictEqual(s.command, how.command)))
