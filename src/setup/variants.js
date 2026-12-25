// The variants of a model: OpenCode's /variants switches between them, but shows only names.
// Here everyone can see what they do, and add, change or delete them.
import { readJson, SETTINGS } from "../home.js"
import { clean } from "../settings.js"
import { short } from "./form.js"
import { change } from "./settings.js"

export const thinks = (one) => (one?.settings?.reasoningEffort === undefined ? undefined : one.settings.reasoningEffort !== "none")

// Written from the real values, so it is always true, also for variants of other people.
export function explain(one, isDefault = false) {
  const { temperature, ...others } = one.body ?? {}
  const text = []
  if (temperature !== undefined) text.push(`temperature ${temperature}`)
  if (!isDefault) text.push(...Object.entries(others).map(([key, value]) => `${key} ${value}`))
  if (thinks(one) !== undefined) text.push(thinks(one) ? "thinks first" : "no thinking")
  return text.join(", ") || "the model's own values"
}

const entry = (model) => readJson(SETTINGS, {}).providers?.ollama?.models?.[model] ?? {}
export const variants = (model) => ({ base: entry(model), list: entry(model).variants ?? [] })
export const exists = (model, except) => (name) => short(name) === "default" || variants(model).list.some((v) => v.id !== except && short(v.id) === short(name))

// Puts the values of a form into the settings of a model or a variant. What is not in the form stays as it is.
export function fill(one, { temperature, thinking }) {
  return clean({
    ...one,
    body: { ...one.body, ...(temperature !== undefined && { temperature }) },
    settings: { ...one.settings, ...(thinking !== undefined && { reasoningEffort: thinking }) },
  })
}

export function saveVariant(model, { name, temperature, thinking }, old) {
  const before = variants(model).list.find((v) => v.id === old) ?? {}
  const { body, settings } = fill(before, { temperature, thinking })
  const one = { id: name === old ? old : short(name), ...(settings && { settings }), ...(body && { body }) }
  change(model, (m) => (m.variants = before.id ? m.variants.map((v) => (v.id === old ? one : v)) : [...(m.variants ?? []), one]))
  return one
}

export const removeVariant = (model, id) => change(model, (m) => (m.variants = m.variants.filter((v) => v.id !== id)))
