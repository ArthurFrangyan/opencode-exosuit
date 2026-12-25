// What the slider shows for each size. The numbers come from the profile of the graphics card.
import { numbers, recommend } from "../profiles.js"

const OWN = 3700 // tokens OpenCode needs for its own rules and tools
const FREE = 6000 // tokens OpenCode keeps free ("compaction.buffer" in opencode.json)
const UNKNOWN = [16, 24, 32, 48, 64] // below 16k there is almost no room left for the task itself
const CAREFUL = 16

export const steps = (id) => Object.keys(numbers(id)?.sizes ?? {}).map(Number).sort((a, b) => a - b).concat(numbers(id) ? [] : UNKNOWN)
export const best = (id) => (numbers(id) ? recommend(numbers(id).sizes) : CAREFUL)

export function why(id) {
  const from = numbers(id)
  if (!from) return "This model was not measured on your graphics card yet, so this is only the careful choice. /exosuit can measure it."
  const k = best(id)
  const next = Object.keys(from.sizes).map(Number).sort((a, b) => a - b).find((x) => x > k)
  const text = next ? `It is the biggest size that keeps the speed. ${next}k writes ${from.sizes[next].write} instead of ${from.sizes[k].write} tokens a second.` : "Every measured size keeps the speed, and this is the biggest one."
  const source = { measured: "", chosen: ` Numbers from: ${from.card}.`, "same card": " Measured by someone with the same card.", "same memory": ` Measured on another card with the same memory (${from.card}). /exosuit can measure yours.` }
  return text + source[from.how]
}

export function facts(id, k) {
  const lines = [`Room for your task: about ${Math.round((k * 1024 - OWN - FREE) / 1000)},000 tokens`]
  const m = numbers(id)?.sizes[k]
  if (!m) return lines
  if (m.total) lines.push(m.over ? `Memory: ${m.total.toFixed(1)} GB, ${m.over.toFixed(1)} GB too much for the graphics card` : `Memory: ${m.total.toFixed(1)} GB, fits on the graphics card`)
  lines.push(`Writes ${m.write} tokens a second`, `Rereads a full chat in ${Math.round((k * 1024 - FREE) / m.read)} seconds`)
  return lines
}
