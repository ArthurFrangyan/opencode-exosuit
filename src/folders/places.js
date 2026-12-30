// Our own files, the programs that are used, and connecting ComfyUI. What a person reads about them stands in src/start/lines.js.
import { connect } from "../engines/comfyui-connect.js"
import { HOME, homeNow, readJson, SETTINGS } from "../home.js"
import { LLAMA, OLLAMA } from "../setup/place.js"
import { sizeOf } from "./move.js"

export const files = () => ({ folder: homeNow(), now: HOME, size: sizeOf(HOME) })

// Only the programs that stand in the settings. undefined: not used, {}: not known yet
export function programs() {
  const { providers = {} } = readJson(SETTINGS, {})
  return { llama: providers[LLAMA] && {}, ollama: providers[OLLAMA] && {} }
}

// Which way to open ComfyUI counts as long as nobody chose one: the way it is open now, otherwise with the graphics card. In a new ComfyUI all start files are equally old,
// and by accident it would be the one for the processor, which needs many times as long
export const usual = (starts) => starts.find((s) => s.now) ?? starts.find((s) => !s.options.includes("--cpu")) ?? starts[0]

// Connects it, and says what has to be done now
export function use(place, start = usual(place.starts)) {
  const { comfyui, opencode } = connect(place, start)
  const todo = comfyui && opencode ? "Close it once, then open OpenCode again." : comfyui ? "It is open right now: close it once." : opencode ? "Open OpenCode again, then it counts." : ""
  return `ComfyUI is connected. ${todo}`.trim() // how it is opened stands in the line below
}
