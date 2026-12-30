// What the slider shows for each size. The numbers come from your own measurement or from a setting made on the same card.
import { gb } from "../cards/fit.js"
import { numbers, recommend } from "../settings.js"

const OWN = 3700 // tokens OpenCode needs for its own rules and tools
const FREE = 6000 // tokens OpenCode keeps free ("compaction.buffer" in opencode.json)
const CAREFUL = 16

export const best = (id, here) => (numbers(id, here) ? recommend(numbers(id, here).sizes) : CAREFUL)

export function why(id, here) {
  const from = numbers(id, here)
  if (!from) return "This model was not measured on your graphics card yet, so this is only the careful choice. /exosuit can measure it."
  const k = best(id, here)
  const next = Object.keys(from.sizes).map(Number).sort((a, b) => a - b).find((x) => x > k)
  const text = next ? `It is the biggest size that keeps the speed. ${next}k writes ${from.sizes[next].write} instead of ${from.sizes[k].write} tokens a second.` : Object.keys(from.sizes).length === 1 ? "Only this size was measured." : "Every measured size keeps the speed, and this is the biggest one."
  const source = { measured: "", chosen: ` Numbers from: ${from.card}.`, "same card": " Measured by someone with the same card.", "same memory": ` Measured on another card with the same memory (${from.card}). /exosuit can measure yours.` }
  return text + source[from.how]
}

// For a size nobody has measured: what the sizes next to it do.
function near(sizes, k) {
  if (!sizes) return "Not measured on your card. If it gets slow, take a smaller one."
  const all = Object.keys(sizes).map(Number).sort((a, b) => a - b)
  const [under, over] = [all.findLast((x) => x < k), all.find((x) => x > k)]
  const speed = (x) => `${x}k writes ${sizes[x].write}`
  if (!over) return `Not measured. ${speed(under)} tokens a second, this will be slower.`
  return `Not measured. ${[under, over].filter(Boolean).map(speed).join(", ")} tokens a second.`
}

export function facts(id, k) {
  const lines = [`Room for your task: about ${Math.round((k * 1024 - OWN - FREE) / 1000)},000 tokens`]
  const sizes = numbers(id)?.sizes
  const m = sizes?.[k]
  if (!m) return [...lines, near(sizes, k)]
  if (m.total) lines.push(m.over ? `Memory: ${gb(m.total)}, ${gb(m.over)} too much for the graphics card` : `Memory: ${gb(m.total)}, fits on the graphics card`)
  lines.push(`Writes ${m.write} tokens a second`, `Rereads a full chat in ${Math.round((k * 1024 - FREE) / m.read)} seconds`)
  return lines
}
