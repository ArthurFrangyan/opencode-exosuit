// What a model and its variants were like before somebody changed them. The settings of OpenCode only hold the result, so the original would be lost.
// Kept in exosuit.json, and only what was really changed:
//   originals   { [model]: { model: { context: 32 }, variants: { direct: { temperature: 0.7 } } } }   null: nothing was set
import { isDeepStrictEqual } from "node:util"
import { config, saveConfig } from "../config.js"

export const OF_VARIANT = ["thinking", "cap", "temperature"]
export const NEVER = ["note", "tried", "runs"] // the person's own words, and where it runs. There is no original for them
const same = (a, b) => isDeepStrictEqual(a ?? null, b ?? null)
const all = () => config().originals ?? {}
const filled = (one) => Object.keys(one ?? {}).length > 0

function put(model, { model: whole = {}, variants = {} }) {
  const { [model]: _, ...others } = all()
  const kept = Object.fromEntries(Object.entries(variants).filter(([, one]) => filled(one)))
  const now = { ...(filled(whole) && { model: whole }), ...(filled(kept) && { variants: kept }) }
  const originals = filled(now) ? { ...others, [model]: now } : others
  saveConfig({ originals: filled(originals) ? originals : undefined })
}

// The first values of what is different today. What is not in it was never changed.
export function originalOf(model, variant) {
  const { model: whole, variants } = all()[model] ?? {}
  return Object.fromEntries(Object.entries({ ...whole, ...variants?.[variant] }).map(([key, value]) => [key, value ?? undefined]))
}

// before, now: all values of the model with this variant, see values.js. Somebody who sets a value back by hand has the original again
export function noteOriginal(model, variant, before, now) {
  const old = all()[model] ?? {}
  const next = { model: { ...old.model }, variants: { ...old.variants, [variant]: { ...old.variants?.[variant] } } }
  let changed = false
  for (const key of Object.keys(now)) {
    if (NEVER.includes(key) || same(before[key], now[key])) continue
    const place = OF_VARIANT.includes(key) ? next.variants[variant] : next.model
    const first = key in place ? place[key] : (before[key] ?? null)
    changed = true
    if (same(first, now[key])) delete place[key]
    else place[key] = first
  }
  if (changed) put(model, next)
}

// The variant is the original again, or it is gone. Without a variant: everything about the model
export function forgetOriginal(model, variant) {
  const old = all()[model]
  if (!old) return
  if (variant === undefined) return put(model, {})
  const { [variant]: _, ...variants } = old.variants ?? {}
  put(model, { ...old, variants })
}

// The same model in another program, see runs.js
export const followOriginal = (from, to) => (all()[from] || all()[to]) && put(to, all()[from] ?? {})
