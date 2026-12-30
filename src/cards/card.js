// What a card says, and what it has to change so that it works with this model on this PC.
import { levelName } from "../ollama.js"
import { clean } from "../settings.js"
import { given } from "./functions.js"

// A name nobody has to type: "Qwen 3.5 4B, 6 GB". No values in it, they may change later.
export function madeName({ model, label, memory }, taken = () => false) {
  const name = [label || model.replace(/:latest$/, ""), memory && `${memory} GB`].filter(Boolean).join(", ")
  let n = 1
  while (taken(n > 1 ? `${name} (${n})` : name)) n++
  return n > 1 ? `${name} (${n})` : name
}

// Two cards of the same person may not have the same name, but two people may.
export const same = (a, b) => a.context === b.context && a.temperature === b.temperature && a.thinking === b.thinking && JSON.stringify(a.functions ?? {}) === JSON.stringify(b.functions ?? {})
export const valuesOf = (setting) => ({ context: setting.context, temperature: setting.opencode?.body?.temperature, thinking: setting.opencode?.settings?.reasoningEffort, functions: given(setting.functions, setting.opencode) })

// Values this model cannot have. Nothing is changed in the file of the card.
export function adapt(setting, { most, levels, info }) {
  const known = Object.keys(info ?? {}).length > 0 // without an answer from Ollama nothing can be judged
  const notes = new Set()
  if (!known) return { setting, notes: [] }
  const thinking = (one) => {
    const level = one.settings?.reasoningEffort
    if (level === undefined || levels.some((l) => l.value === level)) return one
    if (!levels.length) {
      if (level !== "none") notes.add("This model cannot think first, so that is left out.")
      return clean({ ...one, settings: undefined })
    }
    const on = levels.find((l) => l.title === "on") // it only knows on and off
    if (!on) notes.add(`This model does not know the thinking level "${level}", so its own is used.`)
    return clean({ ...one, settings: on && { reasoningEffort: on.value } })
  }
  const context = most ? Math.min(setting.context, most) : setting.context
  if (context !== setting.context) notes.add(`This model can only do ${most}k, not ${setting.context}k.`)
  const { variants, ...opencode } = setting.opencode ?? {}
  // A variant that only switched the thinking on has nothing left to do.
  const left = variants?.map((v) => ({ id: v.id, ...thinking(v) })).filter((v, i) => Object.keys(v).length > 1 || Object.keys(variants[i]).length === 1)
  return { setting: { ...setting, context, opencode: clean({ ...thinking(opencode), ...(left && { variants: left }) }) }, notes: [...notes] }
}

// The lines that show a card before it is used: [name, value, what the model uses now]
export function rows(setting, now, { levels, temperature, thinking }) {
  const card = valuesOf(setting)
  const show = { context: (v) => `${v}k`, temperature: (v) => (v === undefined ? (temperature === undefined ? "the model's own" : `${temperature}, from the maker`) : String(v)), thinking: (v) => (v === undefined && thinking !== undefined ? `${levelName(levels, thinking)}, from the maker` : levelName(levels, v)) }
  const all = [["Context", "context"], ["Temperature", "temperature"], ...(levels.length ? [["Thinking", "thinking"]] : [])]
  return all.map(([name, key]) => [name, show[key](card[key]), now && now[key] !== card[key] ? `now ${show[key](now[key])}` : ""])
}

// The four variants come with the first use of a model. They are only named, /exosuit explains them.
export const announce = (news) => (news.length ? ` New variants: ${news.join(", ")}. /exosuit, Variants explains them.` : "")

export const madeBy = (setting, me) => (setting.own && (!setting.by || setting.by === me) ? "you" : setting.by)
