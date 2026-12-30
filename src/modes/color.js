// Colors for people: which color (0 to 360), how strong and how bright (0 to 1), and back to the code. Without any screen.
const parts = (code) => [1, 3, 5].map((i) => Number.parseInt(code.slice(i, i + 2), 16) / 255)

export function toSliders(code) {
  const [r, g, b] = parts(code)
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)]
  const [bright, range] = [(most + least) / 2, most - least]
  if (!range) return { color: 0, strong: 0, bright }
  const color = most === r ? ((g - b) / range + 6) % 6 : most === g ? (b - r) / range + 2 : (r - g) / range + 4
  return { color: color * 60, strong: range / (1 - Math.abs(2 * bright - 1)), bright }
}

export function toCode({ color, strong, bright }) {
  const one = (n) => {
    const k = (n + color / 30) % 12
    return Math.round((bright - strong * Math.min(bright, 1 - bright) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255)
  }
  return `#${[one(0), one(8), one(4)].map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase()}`
}

const light = (code) => {
  const [r, g, b] = parts(code).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
// 1 is no difference at all, 21 is black on white. Words need about 3.
export const contrast = (one, two) => (Math.max(light(one), light(two)) + 0.05) / (Math.min(light(one), light(two)) + 0.05)

// The three sliders. `ends` are the values at the left and right end. Very dark and very bright is left out, nobody could read it.
// Red is left out too: on this screen it means an error. Whoever wants it can type its code.
export const SLIDERS = [
  { key: "color", name: "Color", ends: [22, 335] },
  { key: "strong", name: "Strength", ends: [0, 1] },
  { key: "bright", name: "Brightness", ends: [0.2, 0.9] },
]
export const CELLS = 36
export const valueAt = ({ ends: [from, to] }, cell) => from + ((to - from) * cell) / (CELLS - 1)
export const cellOf = ({ ends: [from, to] }, value) => Math.max(0, Math.min(CELLS - 1, Math.round(((value - from) / (to - from)) * (CELLS - 1))))
