// A variant of a model in a few words: its name, and one sentence about it.
import { cut } from "../models/list.js"
import { like, NEW } from "./variant-view.js"

const LONGEST = 24
export const labelOf = (id) => (id === NEW ? "+ New" : cut(id, LONGEST))

// The names services use for how much a model thinks.
const EFFORT = { none: "Does not think, so it answers at once.", minimal: "Thinks very little.", low: "Thinks a little.", medium: "Thinks for a while.", high: "Thinks a lot: better with hard questions, but slower.", xhigh: "Thinks very long: for the hardest questions.", max: "Thinks as long as it can: for the hardest questions." }

//   by   the service, for a model that is not on this PC
export function saying(choice, id, by) {
  if (!choice) return "This model has only one way to answer."
  if (id === NEW) return "Your own values, for example for stories or for hard questions."
  return `${meant(choice, id, by)}${id === choice.used ? " In use now." : ""}`
}
function meant(choice, id, by) {
  if (!choice.own) return id === "default" ? `The values of ${by}.` : (EFFORT[id] ?? `One of the choices of ${by}.`)
  const one = choice.list.find((v) => v.id === id) ?? {}
  return one.note ?? like(one)
}
