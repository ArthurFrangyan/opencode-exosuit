// Does a model fit on the graphics card with this context? Three answers: completely, partly (then it is slower, but it works), too big.
// A measurement counts more than the calculation. A calculated answer says "should" and "about".
import os from "node:os"
import { numbers } from "../settings.js"
import { pc } from "./facts.js"

const GB = 1e9
const GIB = 1024 ** 3 / GB // a card with "6 GB" has 6.4 of the GB that Ollama counts in
const OTHERS = 2 // GB on the card for Windows, the browser and other programs. On our PC about 4 of 6 GB were free
const SYSTEM = 4 // GB of the normal memory that the system itself needs
const EXTRA = 0.3 // GB for calculating
const BYTES = 2 // for each number the model keeps in mind. Ollama can press them together, but it does not say if it does

// How much each token takes. Newer models only remember all of the text in some of their layers.
function perToken(info) {
  const kind = info["general.architecture"]
  const get = (name) => info[`${kind}.${name}`]
  const layers = get("block_count")
  const heads = get("attention.head_count_kv") ?? get("attention.head_count")
  const width = get("embedding_length") / get("attention.head_count")
  if (!layers || !heads) return
  const pattern = get("attention.recurrent_layers") ?? get("attention.sliding_window_pattern") // true: this layer only knows the last words
  const own = layers - (get("attention.shared_kv_layers") ?? 0)
  const long = Array.from({ length: own }, (_, i) => i).filter((i) => !(Array.isArray(pattern) && pattern[i % pattern.length]))
  const numbersIn = (i) => (Array.isArray(heads) ? heads[i] : heads) * ((get("attention.key_length") ?? width) + (get("attention.value_length") ?? width))
  const sum = long.reduce((all, i) => all + numbersIn(i), 0)
  return Number.isFinite(sum) ? sum * BYTES : undefined
}

// The model without its part for pictures. That one is only loaded when there is a picture.
export const weight = ({ size, pictures }) => size && (size - (pictures?.["general.parameter_count"] ?? 0) * 2) / GB

export function need(facts, k) {
  const each = perToken(facts.info ?? {})
  const own = weight(facts)
  return own && each !== undefined ? own + (each * k * 1024) / GB + EXTRA : undefined
}

// How sure a measured number is, see numbers() in settings.js
export const SEEN = { measured: "measured here", "same card": "measured on the same card", "same memory": "measured on another card with the same memory" }

// What was measured. For Gemma 4, Ollama 0.40 says that it needs less memory than its file is big. Such a number is left out.
function measured(model, facts, k, here) {
  const from = numbers(model, here)
  if (!from || from.how === "chosen") return
  const least = (weight(facts) ?? 0) * 0.8
  const all = Object.entries(from.sizes).map(([size, s]) => ({ k: Number(size), ...s })).filter((s) => s.total && s.total >= least)
  const fits = all.filter((s) => !s.over && s.k >= k).sort((a, b) => a.k - b.k)[0]
  const part = all.filter((s) => s.over && s.k <= k).sort((a, b) => b.k - a.k)[0]
  const found = fits ?? part
  return found && { is: fits ? "all" : "part", ...(found.k === k && { total: found.total, over: found.over }), from: SEEN[from.how] }
}

// is: "all", "part", "big", "no card". Undefined: the card is not known
export function fit(model, facts, k, here = pc(), normal = os.totalmem() / GB) {
  const known = here.memory && !here.elsewhere && measured(model, facts, k, here)
  if (known) return known
  const total = need(facts, k)
  if (!total) return {}
  const from = "calculated"
  if (here.memory === undefined) return { total, from }
  const rest = here.elsewhere ? Infinity : normal - SYSTEM // nobody knows the normal memory of another PC
  if (here.memory === 0) return { is: total > rest ? "big" : "no card", total, room: rest, from }
  const room = here.memory * GIB - (here.shared ? 0 : OTHERS)
  if (total <= room) return { is: "all", total, from }
  if (here.shared || total > room + rest) return { is: "big", total, room: here.shared ? room : room + rest, from }
  return { is: "part", total, over: total - room, from }
}

// Before a model is on the PC only the size of its file is known. SOME is for what it keeps in mind.
const SOME = 1
export function guess(bytes, here = pc(), normal = os.totalmem() / GB) {
  if (here.memory === undefined) return
  const total = bytes / GB + SOME
  const rest = here.elsewhere ? Infinity : normal - SYSTEM
  if (here.memory === 0) return total > rest ? "big" : "no card"
  const room = here.memory * GIB - (here.shared ? 0 : OTHERS)
  return total <= room ? "all" : here.shared || total > room + rest ? "big" : "part"
}

export const gb = (n) => (n >= 10 ? `${Math.round(n)} GB` : n < 1 ? `${Math.round(n * 1000)} MB` : `${n.toFixed(1)} GB`)
export function fitText({ is, total, over, room, from }, here = pc()) {
  const guess = from === "calculated"
  const about = guess ? "about " : ""
  if (is === "all") return `${guess ? "Should fit" : "Fits"} completely${total ? `: ${about}${gb(total)} of ${here.memory} GB` : ""}`
  if (is === "part") return `${guess ? "Should fit" : "Fits"} partly, slower${over ? `: ${about}${gb(over)} goes into normal memory` : ""}`
  if (is === "big") return `Too big: it needs ${about}${gb(total)}, this PC has ${about}${gb(Math.max(0, room))} for it`
  if (is === "no card") return `Runs without a graphics card, slower: ${about}${gb(total)} of normal memory`
  return total ? `Needs about ${gb(total)}. ${here.elsewhere ? "The graphics card of the other PC" : "Your graphics card"} is not known` : ""
}

// The biggest context that fits completely. Not more than MOST: Ollama asks for 64k with OpenCode, and with very long texts small models get worse.
const LEAST = 16, MOST = 64
export function roomFor(model, facts, steps, here = pc()) {
  return steps.filter((k) => k >= LEAST && k <= MOST && fit(model, facts, k, here).is === "all").at(-1)
}
