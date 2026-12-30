// A chat that is nearly full, and what can happen then. If nobody chooses, the setting "When full" of the model counts, up to its limit.
// Nobody has to do anything, so only a few words stand below the input line. They say what happens anyway. The rest is seen together with the options.
//   q   { id, chat, model, state, used, size, next, now, then, will, limit, more, missing }
//       state   "near", "grows" or "shortens"        used, size   tokens        next   the next larger size, undefined if the model can not do more
//       now, then   tokens per second with this size and with the next one, undefined if nobody measured it
//       will    "shorten" or "grow": what this person chose for this chat, or what the setting says
//       limit   the size in "When full", undefined if there is none. More than that is possible, but only for this chat and one step
//       more, missing   bytes of RAM: what the next size takes more, and what is missing for it right now. Undefined if nobody knows
//   act(what)   "shorten", "grow": when it is full. "now": shorten at once
import { say } from "../engines/llama-sizes.js"

const k = (tokens) => `${Math.round(tokens / 1024)}k`

// It stands in an open question, and that can not be changed any more. So only what stays the same
function price({ next, now, then, limit, more }) {
  const slower = now && then ? `Slower: ${Math.round(then)} instead of ${Math.round(now)} tokens/s` : "Slower"
  return `${next > limit ? `Above your limit of ${k(limit)}. ` : ""}${slower}, and takes ${more ? `about ${say(more)} ` : ""}more memory`
}

export function full(q, name, act) {
  if (q.state === "grows") return { id: `${q.id}/grows`, chat: q.chat, text: [`Loading with more room: ${k(q.next)} tokens`, "Your chat stays as it is."], hints: [] }
  // Somebody pressed it. A step that is running is not broken off
  if (q.state === "shortens") return { id: `${q.id}/shortens`, chat: q.chat, small: "is being shortened", text: [], hints: [] }
  const grows = q.will === "grow" && q.next
  const shorten = { value: "shorten", label: "Shorten when it is full", description: "The AI stays as fast as it is now", run: () => void act("shorten") }
  const now = { value: "now", label: "Shorten now", description: "Good if you have just finished a part", run: () => void act("now") }
  const grow = q.next && { value: "grow", label: `More room when it is full: ${k(q.next)} tokens`, description: price(q), run: () => void act("grow") }
  const text = [`This chat is nearly full: ${k(q.used)} of ${k(q.size)} tokens`]
  if (grows) text.push(`When it is full, it gets more room: ${k(q.next)} tokens.`)
  else text.push(`When it is full, it gets shortened.${q.next ? "" : ` ${k(q.size)} is the most this model can do.`}`)
  if (q.next && q.missing) text.push(`For ${k(q.next)}, ${say(q.missing)} of RAM are missing. Your other programs would have to give it up.`)
  return {
    id: `${q.id}/near`,
    chat: q.chat,
    small: grows ? `grows to ${k(q.next)} when full` : "shortens when full",
    tells: `This chat is nearly full. When it is full, it gets ${grows ? `more room: ${k(q.next)} tokens` : "shortened"}. Press tab to change that.`,
    text,
    hints: [],
    // First what happens anyway
    asks: { title: name, message: "What should happen?", answers: grows ? [grow, shorten, now] : [shorten, now, ...(grow ? [grow] : [])] },
  }
}
