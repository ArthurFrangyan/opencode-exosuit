// The settings of the guards, kept in one small file, so the menus and the program see the same values.
// /guards sets them for all models. In /models one model can have other values, and the cap even one of its variants. Only what is different is written down:
//   { steps, text, files, thinking, models: { "qwen3.5:4b": { steps: false, thinking: { creative: 3000 } } } }
import path from "node:path"
import { HOME, readJson, writeJson } from "../home.js"

const FILE = path.join(HOME, "guards.json")
export const NORMAL = { steps: true, text: true, files: true, thinking: 2000 } // thinking: tokens, 0 means no cap
export const CAPS = [500, 1000, 2000, 3000, 0]
export const SWITCHES = ["steps", "text", "files"]

const read = () => {
  try {
    return readJson(FILE, {})
  } catch {
    return {}
  }
}
const switches = (from, than) => Object.fromEntries(SWITCHES.map((key) => [key, typeof from?.[key] === "boolean" ? from[key] : than[key]]))
const cap = (value, than) => (CAPS.includes(value) ? value : than)

// The cap of one variant. "thoughtful" had other names before, and a cap somebody chose then still counts.
const kept = (caps, variant) => caps?.[variant] ?? (variant === "thoughtful" ? (caps?.thinking ?? caps?.work) : undefined)

// Without a model: what counts for all of them.
export function settings(model, variant) {
  const saved = read()
  const all = { ...switches(saved, NORMAL), thinking: cap(saved.thinking, NORMAL.thinking) }
  const own = model === undefined ? undefined : saved.models?.[model]
  return own ? { ...switches(own, all), thinking: cap(kept(own.thinking, variant), all.thinking) } : all
}

export const save = (change) => writeJson(FILE, { ...read(), ...settings(), ...change })

// The values of one model. What is the same as for all models goes, so it follows when /guards is changed.
export function saveFor(model, variant, { thinking, ...change }) {
  const saved = read()
  const all = settings()
  const { [model]: before = {}, ...others } = saved.models ?? {}
  const caps = { ...before.thinking, ...(thinking !== undefined && { [variant]: thinking }) }
  if (caps[variant] === all.thinking) {
    delete caps[variant]
    if (kept(caps, variant) !== undefined) caps[variant] = all.thinking // otherwise the one with the earlier name would count again
  }
  const own = Object.fromEntries(SWITCHES.map((key) => [key, change[key] ?? before[key]]).filter(([key, value]) => typeof value === "boolean" && value !== all[key]))
  if (Object.keys(caps).length) own.thinking = caps
  const models = Object.keys(own).length ? { ...others, [model]: own } : others
  writeJson(FILE, { ...saved, models: Object.keys(models).length ? models : undefined })
}

// The same model under another name gets the same values.
export function follow(from, to) {
  const saved = read()
  const { [to]: before, ...others } = saved.models ?? {}
  const own = saved.models?.[from]
  if (!own && !before) return
  const models = own ? { ...others, [to]: own } : others
  writeJson(FILE, { ...saved, models: Object.keys(models).length ? models : undefined })
}

// The models with values of their own, so nobody forgets them.
export const different = () => Object.keys(read().models ?? {})
