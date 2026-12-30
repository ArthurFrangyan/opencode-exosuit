// What /models knows about the variants of a model. The words of its line are in variant-row.js.
import { card } from "../models/files.js"
import { adviceFor, named } from "./variants.js"

export const NEW = "+"

// Everything about the variants of a local model. `thinks`: if the model can think at all, undefined if nobody knows. `about`: the file about it
export function choicesOf(model, thinks, about = card(model)) {
  const { base, list, mark } = named(model)
  const effort = (v) => v.settings?.reasoningEffort ?? base.settings?.reasoningEffort
  const levels = new Set(list.map(effort).filter((e) => e && e !== "none"))
  return {
    mark,
    own: true, // new ones can be made
    list: list.map((v) => {
      const temperature = v.body?.temperature ?? base.body?.temperature
      const e = effort(v)
      const note = adviceFor(model, v.id) === temperature ? about?.variants?.[v.id]?.note : undefined // it is only true for these values
      const freer = Math.sign(temperature - base.body?.temperature) || 0 // than the default: 1, less: -1
      return { id: v.id, note, first: v.id === mark, freer, temperature, thinking: e === undefined ? undefined : e === "none" ? "off" : levels.size > 1 ? e : "on" }
    }),
    thinks: thinks ?? list.some((v) => effort(v) !== undefined),
  }
}

// What a variant is like, compared with the default. No number of ours decides that: 0.7 is normal for one model and free for another.
export function like({ first, freer = 0, temperature, thinking }) {
  const slow = thinking && thinking !== "off"
  if (first) return slow ? "The default: thinks first, so it is slower." : "The default: answers right away."
  if (freer > 0 && temperature > 1) return "Very free: answers can stop making sense."
  if (freer > 0) return slow ? "Thinks first, so it is slower, and is freer than the default." : "Freer than the default: for stories and ideas."
  if (freer < 0) return slow ? "Thinks first, so it is slower, and is more exact than the default." : "More exact than the default: its answers vary less."
  return slow ? "Thinks first: for hard questions, slower." : "Answers right away."
}

export const keysOf = ({ list, own }) => [...list.map((v) => v.id), ...(own ? [NEW] : [])]
