// What is known about a model without asking the person.
import { about, address, quick } from "../ollama.js"
import { card, checked, settings } from "../settings.js"
import { config } from "../config.js"
import { elsewhere } from "./hardware.js"

// The PC the models run on. `memory` is undefined if nobody knows it, and 0 if there is no graphics card.
export function pc() {
  if (elsewhere(address())) return { known: false, elsewhere: true, memory: config().memory }
  const here = card()
  return { ...here, memory: here.memory || config().memory }
}

const list = async () => (await quick("/api/tags"))?.models // the window works without it

export async function facts(model) {
  const [can, all] = await Promise.all([about(model), list()])
  const { info = {}, ...known } = can
  const start = info.thinking?.default
  return {
    ...known,
    info: info.model_info ?? {},
    pictures: info.projector_info ?? {},
    thinking: start === undefined ? undefined : start === false ? "none" : start === true ? "low" : start,
    tools: info.capabilities ? info.capabilities.includes("tools") : undefined,
    size: all?.find((m) => m.name === model)?.size,
  }
}

// Only models that can answer. One that only searches (an embedding model) cannot be used in a chat.
export async function usable(names) {
  const all = await list()
  return names.filter((name) => all?.find((m) => m.name === name)?.capabilities?.includes("completion") ?? true)
}

// Can the model use functions, for example open a file? That a model has them in its list does not mean that it works.
//   is     true, false, or "sometimes". Undefined: nobody knows
export function hands(model, { tools }) {
  if (tools === false) return { is: false, text: "Only for talking: it cannot use functions, so no files and no commands", from: "from the maker" }
  const here = checked(model)
  if (here) {
    const share = here.right / here.of
    if (share === 0) return { is: false, text: `Only for talking: it used no function in ${here.of} tries`, from: "measured here" }
    return { is: share >= 0.8 || "sometimes", text: `Uses functions${share >= 0.8 ? "" : " only sometimes"}: ${here.right} of ${here.of} tries right`, from: "measured here" }
  }
  const same = settings().filter((s) => s.model === model)
  const proven = same.filter((s) => s.results?.length && s.tested !== "only speed")
  const without = (s) => s.opencode?.capabilities?.tools === false
  if (proven.some(without)) return { is: false, text: "Only for talking: others saw that it uses no functions", from: "tested" }
  if (proven.length) return { is: true, text: "Uses functions, files and commands work", from: "tested" }
  if (same.some(without)) return { is: false, text: "Gets no functions in its shared setting. How well it would use them is not known" }
  if (tools) return { is: undefined, text: "Has functions. How well it uses them is not known" }
  return {}
}
