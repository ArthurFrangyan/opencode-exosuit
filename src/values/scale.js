// The numbers behind a slider. Steps are small at the beginning and grow, because 16k to 24k matters, and 200k to 208k does not.
export const LEAST = 12 // thousands of tokens. OpenCode needs almost 10k for itself
const CONTEXT = [12, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512, 768, 1024, 2048, 4096, 8192]
const TEMPERATURE = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.5, 2]

// Every step up to what the model can do. That end is always a step too, even if it is an odd number.
// Undefined: nobody knows the end, so all steps are there. A number of ours would look like a fact.
export function contextSteps(most = Infinity) {
  return most === Infinity ? CONTEXT : most <= LEAST ? [most] : [...CONTEXT.filter((k) => k < most), most]
}
export const temperatureSteps = () => TEMPERATURE

// The next step to the left or right. Also from a typed number that lies between two steps.
export function move(steps, value, by) {
  if (value === undefined) return steps[0]
  if (typeof value === "string") return steps[Math.max(0, Math.min(steps.length - 1, steps.indexOf(value) + by))]
  const next = by > 0 ? steps.find((s) => s > value) : steps.findLast((s) => s < value)
  return next ?? (by > 0 ? steps.at(-1) : steps[0])
}

// The bar as text. All steps have the same distance, so every key press can be seen.
export function bar(steps, value, width) {
  const last = steps.length - 1
  let at = 0
  if (value !== undefined && last > 0) {
    const after = steps.findIndex((s) => (typeof value === "string" ? s === value : s >= value))
    if (after < 0) at = last
    else if (steps[after] === value || after === 0) at = after
    else at = after - 1 + (value - steps[after - 1]) / (steps[after] - steps[after - 1])
  }
  const spot = last > 0 ? Math.round((at / last) * (width - 1)) : 0
  return value === undefined ? "─".repeat(width) : "━".repeat(spot) + "●" + "─".repeat(width - 1 - spot)
}

// Typed numbers. Gives { value } or { wrong: "why" }.
export function readContext(text, most = Infinity) {
  const typed = Number(text.toLowerCase().replace(/k$/, ""))
  if (!text || !Number.isFinite(typed)) return { wrong: "Please type a number, for example 32" }
  // 32 and 32k mean the same. 32768 can only be meant in tokens
  const k = typed > Math.min(most, CONTEXT.at(-1)) && typed >= 2000 && !/k$/i.test(text) ? Math.round(typed / 1024) : Math.round(typed)
  if (k > most) return { wrong: `This model can do ${most}k at most` }
  if (k < LEAST) return { wrong: `At least ${LEAST}k: OpenCode needs almost 10k for itself` }
  return { value: k }
}

// OpenCode does not pass on a typed comma, so 0,35 arrives as 035. Temperatures end at 2, so the dot always belongs after the first digit.
export const withDot = (text) => text.replace(/^(\d)(\d)/, "$1.$2")

export function readTemperature(text) {
  const typed = Number(text.replace(",", "."))
  if (!/\d/.test(text) || !Number.isFinite(typed)) return { wrong: "Please type a number, for example 0.3" }
  if (typed < 0 || typed > 2) return { wrong: "From 0 to 2" }
  return { value: Math.round(typed * 100) / 100 }
}

// What a temperature does, compared with the usual one of this model. Undefined: nobody knows the usual one.
export function feel(temperature, usual) {
  if (temperature === undefined) return "The model's own value is used"
  if (usual === undefined) return "Lower: answers vary less. Higher: they vary more"
  if (temperature === usual) return "The usual value"
  if (temperature < usual) return "Lower than usual: answers vary less"
  return temperature > 1 ? "Very high: answers can stop making sense" : "Higher than usual: answers vary more"
}
