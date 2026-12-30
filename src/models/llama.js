// The models of llama.cpp for /models: what their files say, and the values that can be set. llama.cpp is never started here.
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { config, saveConfig } from "../config.js"
import { models as engine } from "../engines/llama.js"
import { backup, readJson, SETTINGS, writeJson } from "../home.js"
import { refusesLess } from "./facts.js"
import { entryOf, LLAMA } from "../setup/place.js"

export { LLAMA }
export const OWN = "own" // the level of somebody who chose the numbers themselves. Only then `checkpoints` and `step` are there
const K = 1024

// Who offers the file, but only if its folder says so for sure: "somebody/Model-GGUF/model.gguf", as on the page it comes from.
function packer(file) {
  const [owner, folder] = path.dirname(file).split(/[\\/]/).slice(-2)
  return /-GGUF$/i.test(folder) || owner === "ollama.com" ? owner : ""
}
// { name, packing, by }: for the columns of the list. The name inside a file is often wrong, so the name of the file counts. `name`: the person gave it this one in opencode.json
export function titleOf({ id, file, name, quant = "" }) {
  if (name && name !== id) return { name, packing: quant, by: packer(file), own: true }
  const all = path.basename(file, ".gguf")
  return { name: quant && all.endsWith(quant) ? all.slice(0, -quant.length).replace(/[-_.]$/, "") : all, packing: quant, by: packer(file) }
}

const abilities = ({ tools, pictures, sound, thinks }) => ["completion", tools && "tools", pictures && "vision", sound && "audio", thinks && "thinking"].filter(Boolean)
// After how many tool steps a chat is read again was measured with Qwen 3.5 only. For another model nothing is said about it.
const MEASURED = /qwen3\.5/i

// The same shape as facts.js has it for Ollama, and what belongs to checkpoints.
async function one(f) {
  if (f.missing) return f
  const { level, checkpoints, step, mapping } = await engine.settings(f.id)
  const { name, ...facts } = f // inside the file, often wrong
  return { ...facts, name: entryOf(f.id)?.name, packing: f.quant, has: abilities(f), permissive: refusesLess(`${f.id} ${name ?? ""}`), plan: await engine.plan(f.id), measured: MEASURED.test(path.basename(f.file)), mapping, level, ...(level === OWN && { checkpoints, step }) }
}

// Undefined if we do not know the settings file of llama.cpp: somebody runs it in their own way. Then nothing can be said about its models, also not that one is missing.
let known = {}
export async function look() {
  if (!config().llama?.settings) return void (known = {})
  const all = {}
  for (const f of await engine.facts()) all[f.id] = await one(f)
  return (known = all)
}

export function read(id) {
  const { context, level, checkpoints, step, mapping } = known[id] ?? {}
  return { context: context && context / K, grow: (config().grow?.[id] ?? 0) / K, level, checkpoints, step, mapping }
}

// OpenCode has to know the size too, otherwise it shortens a chat too early or too late.
function tell(id, context) {
  const all = readJson(SETTINGS)
  const model = all.providers[LLAMA].models?.[id]
  if (!model) return
  backup()
  model.limit = { ...model.limit, context }
  writeJson(SETTINGS, all)
}

export const memory = engine.memory // (id), see checkpoints.js

// Writes what llama.cpp itself has to know, if it is different from `before`. Everything else stands in OpenCode's settings, see values.js. An answer that is just written does not matter: it goes on with the old values.
export async function write(id, before, now) {
  const differs = (...keys) => keys.some((key) => !isDeepStrictEqual(before[key], now[key]))
  const context = now.context * K
  if (differs("grow")) saveConfig({ grow: { ...config().grow, [id]: now.grow ? now.grow * K : undefined } })
  const { level, checkpoints, step } = now
  const numbers = level === OWN ? differs("level", "checkpoints", "step") && { checkpoints, step } : differs("level") && { level }
  if (differs("context", "mapping") || numbers) {
    await engine.change({ [id]: { ...(differs("context") && { context }), ...(differs("mapping") && { mapping: now.mapping }), ...numbers } })
    if (differs("context")) tell(id, context)
    known[id] = await one((await engine.facts()).find((f) => f.id === id))
  }
}
