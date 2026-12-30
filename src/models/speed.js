// The line "Speed" of /models: how fast the model writes on this PC with the context that is chosen. Enter measures it, and again at any time.
// Nobody judges here if the moment was a good one. The person sees the day and decides.
import { today } from "../measure.js"
import { measuredOn, numbers } from "../settings.js"

const OTHERS = { "same card": "the same card", "same memory": "a card with the same memory" }

// What is known about a model: { sizes: { [k]: { write, day } }, by }. by: the card, if the numbers are not from this PC
export function speeds(id) {
  const all = numbers(id)
  if (!all || all.how === "chosen") return { sizes: {} }
  return { sizes: Object.fromEntries(Object.entries(all.sizes).map(([k, { write }]) => [k, { write, day: measuredOn(all, k) }])), by: OTHERS[all.how] }
}

// The value in the line, the longest first: the first one that fits is shown.
//   run   what is measured: { k, seconds }, and afterwards { k, was, done }
export function speedTexts({ sizes, by }, run, k) {
  const mine = run?.k === k ? run : undefined
  if (mine && !mine.done) return [`measuring … ${mine.seconds} s`]
  const one = sizes[k]
  if (!one) return ["not measured yet"]
  const speed = `${one.write} tokens/s`
  const when = by ? "by others" : one.day === today() ? "today" : one.day
  const long = when ? `${speed} · ${when}` : speed
  return [...(mine?.was ? [`${long}  was ${mine.was}`] : []), long, speed]
}

export function speedNotes({ sizes, by }, run, k) {
  const mine = run?.k === k ? run : undefined
  if (mine && !mine.done) return ["Please do not use the AI until it is done."]
  if (mine) return ["Was the moment bad? Enter measures again. The newest number counts."]
  const near = Object.keys(sizes).map(Number).toSorted((a, b) => Math.abs(a - k) - Math.abs(b - k) || a - b)[0]
  const known = sizes[k] ? (by ? `Measured by somebody with ${by}.` : `How fast it writes with ${k}k.`) : near ? `With ${near}k it writes ${sizes[near].write} tokens a second.` : `How fast it writes with ${k}k.`
  return [known, "Measuring takes 20 seconds or more and uses the graphics card."]
}
