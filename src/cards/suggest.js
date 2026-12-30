// What a new card starts with. The best source that exists wins, and the window says which one it was:
//   measured here     with "Measure my card" or "check" on this PC
//   tested            somebody has a card with results for this model
//   maker's advice    its maker recommends it, see models/
//   maker's example   its maker uses it in the examples
//   suggested         what we begin with: without thinking, if the model can do that
//   from the maker    it is written in the model itself, Ollama reads it
//   calculated        from the size of the model and of the graphics card
//   careful guess     nothing is known
import { why } from "../context-size/sizes.js"
import { numbers, rank, recommend, settings } from "../settings.js"
import { first, FROM } from "../setup/variants.js"
import { contextSteps } from "../values/scale.js"
import { pc } from "./facts.js"
import { roomFor } from "./fit.js"

const CAREFUL = 16 // thousands of tokens

function context(model, facts, here) {
  const steps = contextSteps(facts.most)
  const last = steps.at(-1)
  const k = roomFor(model, facts, steps, here)
  const from = here.elsewhere ? undefined : numbers(model, here)
  if (from && from.how !== "chosen") {
    const best = Math.min(recommend(from.sizes), last)
    const more = k > best && best === Math.max(...Object.keys(from.sizes).map(Number)) // only small sizes were measured, and all were fast
    if (!more) return { value: best, from: from.how === "measured" ? "measured here" : "tested", why: why(model, here) }
  }
  if (k) return { value: k, from: "calculated", why: `The biggest one that should fit completely${k === 64 ? ", up to 64k" : ""}. "t" measures it.` }
  return { value: Math.min(CAREFUL, last), from: "careful guess", why: "Nobody measured this model on such a card yet, so this is only the careful choice." }
}

// The values of a card count as tested if it has results. How a model answers does not depend on the graphics card, so any card will do.
const proven = (model, value) =>
  settings().filter((s) => s.model === model && s.results?.length && value(s) !== undefined).sort((a, b) => rank(a) - rank(b))[0]

const ADVICE = { maker: "maker's advice", example: "maker's example" }
//   said   the file tells where this value comes from. It only does that for the temperature
function pick(model, value, own, levels, said) {
  const card = proven(model, value)
  if (card) return { value: value(card), from: "tested", why: `From "${card.name}"${card.by ? ` by ${card.by}` : ""}, with results.` }
  const { from, ...start } = first(model, levels)
  const known = value({ opencode: start })
  if (known !== undefined) return { value: known, from: (said && ADVICE[from]) ?? "suggested", why: said ? (FROM[from] ?? "It stands in the file about this model.") : known === "none" ? "The default answers right away." : "It always thinks first." }
  if (own !== undefined) return { value: own, from: "from the maker", why: "Its maker wrote this into the model." }
  return { value: undefined, from: "the model's own", why: undefined }
}

export function suggest(model, facts, here = pc()) {
  const levels = facts.tools === undefined ? undefined : facts.levels // undefined: Ollama did not say anything
  return {
    context: context(model, facts, here),
    temperature: pick(model, (s) => s.opencode?.body?.temperature, facts.temperature, levels, true),
    ...(facts.levels.length && { thinking: pick(model, (s) => s.opencode?.settings?.reasoningEffort, facts.thinking, levels) }),
  }
}

// The word behind a value. `now` is what the model uses at the moment, `card` a card that is just being changed.
export function source(key, value, { [key]: best }, facts, now, card) {
  if (value === undefined) return facts[key] === undefined ? "the model's own" : "from the maker"
  if (value === best?.value) return best.from
  if (card && value === card[key]) return "from the card"
  return value === now[key] ? "in use now" : "your choice"
}
