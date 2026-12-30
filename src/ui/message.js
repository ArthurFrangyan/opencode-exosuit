// Messages. OpenCode draws its own ones behind every window, so nobody would see them there. While one of our windows is open the message stands
// inside of it, always on the same line above the keys. Otherwise it is OpenCode's message at the upper right.
import { createSignal } from "solid-js"

const SHORT = 8000 // milliseconds
const MOVE = 1000 // so long a message moves along, if a window opens or closes right after it
const [message, set] = createSignal()
let windows = 0
let last // { context, text, variant, duration, at, out }. out: OpenCode shows it
let timer

export { message }
const SIGNS = { success: "✓ ", warning: "! ", error: "! ", info: "" }
export const written = () => (message() ? `${SIGNS[message().variant] ?? ""}${message().text}` : "")
const fresh = () => last && Date.now() - last.at < MOVE
function out() {
  const { context, text, variant, duration } = last
  last.out = true
  context.ui.toast.show({ message: text, variant, duration })
}

export function opened() {
  windows++
  if (last?.out && !fresh()) set() // it was seen already
}
export function closed() {
  windows--
  // One window often follows the other. Only if none came, the message has to go outside.
  setTimeout(() => !windows && fresh() && !last.out && out(), 50)
}

// What it said is not true any more, because somebody went on.
export const hush = () => (clearTimeout(timer), (last = undefined), set())

export function tell(context, text, variant = "success", duration = SHORT) {
  clearTimeout(timer)
  last = { context, text, variant, duration, at: Date.now() }
  set(last)
  timer = setTimeout(() => set(), duration)
  if (!windows) out()
}
