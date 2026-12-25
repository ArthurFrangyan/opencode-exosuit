// The variants of a model: OpenCode's /variants switches between them, but shows only names.
// Here everyone can see what they do, and add, change or delete them.
import { readJson, SETTINGS } from "../home.js"
import { clean } from "../settings.js"
import { short } from "./form.js"
import { change } from "./settings.js"

// Two ready choices for a model that never had variants. Only starting values, nobody can promise that they fit every model.
export const STARTERS = [{ id: "strict", body: { temperature: 0.2 } }, { id: "creative", body: { temperature: 0.7 } }]
export const starters = (temperature) => STARTERS.filter((v) => v.body.temperature !== temperature)

const thinks = (one) => (one.settings?.reasoningEffort === undefined ? undefined : one.settings.reasoningEffort !== "none")

// Written from the real values, so it is always true, also for variants of other people.
export function explain(one, base) {
  const { temperature, ...others } = one.body ?? {}
  const text = []
  if (temperature !== undefined) text.push(`temperature ${temperature}`)
  if (base) text.push(...Object.entries(others).map(([key, value]) => `${key} ${value}`))
  if (thinks(one) !== undefined) text.push(thinks(one) ? "thinks first" : "no thinking")
  const same = base && Object.entries(one.body ?? {}).every(([k, v]) => base.body?.[k] === v) && (thinks(one) === undefined || one.settings.reasoningEffort === base.settings?.reasoningEffort)
  return (text.join(", ") || "the model's own values") + (same ? " (same as Default)" : "")
}

const entry = (model) => readJson(SETTINGS, {}).providers?.ollama?.models?.[model] ?? {}
export const variants = (model) => ({ base: entry(model), list: entry(model).variants ?? [] })
export const exists = (model) => (name) => short(name) === "default" || variants(model).list.some((v) => short(v.id) === short(name))

// Puts the values of the sliders into the settings of a model. What has no slider stays as it is.
export function fill(one, { temperature, thinking }) {
  return clean({
    ...one,
    body: { ...one.body, ...(temperature !== undefined && { temperature }) },
    settings: { ...one.settings, ...(thinking !== undefined && { reasoningEffort: thinking }) },
  })
}

// What the sliders of a variant start with: its own values, and where it has none, the ones of Default.
export function variantValues(model, id) {
  const { base, list } = variants(model)
  const own = list.find((v) => v.id === id)
  return { temperature: own?.body?.temperature ?? base.body?.temperature, thinking: own?.settings?.reasoningEffort ?? base.settings?.reasoningEffort }
}

// Only what is different from Default is written down. So a variant for thinking follows when Default gets another temperature.
export function saveVariant(model, id, { temperature, thinking }) {
  const { base, list } = variants(model)
  const before = list.find((v) => v.id === id)
  const body = { ...before?.body }
  delete body.temperature
  if (temperature !== base.body?.temperature) body.temperature = temperature
  const settings = thinking === base.settings?.reasoningEffort ? {} : { reasoningEffort: thinking }
  const one = { id, ...(Object.keys(settings).length && { settings }), ...(Object.keys(body).length && { body }) }
  if (Object.keys(one).length === 1) throw new Error("This is the same as Default. Change something first.")
  change(model, (m) => (m.variants = before ? m.variants.map((v) => (v.id === id ? one : v)) : [...(m.variants ?? []), one]))
}

export const removeVariant = (model, id) => change(model, (m) => (m.variants = m.variants.filter((v) => v.id !== id)))
