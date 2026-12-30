// The name of a model in Ollama, the same one everywhere: in the lists, below the chat and in the messages.
// It is the full name of its maker, see names.js. A name in opencode.json always counts more, for OpenCode too.
import { config } from "../config.js"
import { readJson, SETTINGS } from "../home.js"
import { packingOf } from "../ollama.js"
import { entryOf, LLAMA, placeOf } from "../setup/place.js"
import { fromOf, originOf } from "./files.js"
import { apart, joined, whose, written } from "./names.js"

// `file`: its checksum, if it is known here. It tells who packed it, but it never changes the name, because not every place knows it.
export function titleOf(id, { packing = packingOf(id), file } = {}) {
  const name = readJson(SETTINGS, {}).providers?.ollama?.models?.[id]?.name
  const title = { ...written(id, { from: fromOf(id), packing, by: whose(originOf(id, file)) }), ...switched(id) }
  return !name || name === id ? title : { ...title, name, own: true }
}
// llama.cpp: the id is the name of the block in its settings file, normally the name of the file: "Qwen3.5-4B-Q4_K_M"
const PACKED = /[-_.]((?:UD-)?(?:I?Q\d\w*|BF16|F16|F32))$/i
const parts = (id) => {
  const found = PACKED.exec(id)
  return found ? { name: id.slice(0, found.index), packing: found[1] } : { name: id }
}
const inLlama = (id) => {
  const { name } = entryOf(id)
  return name && name !== id ? name : joined(parts(id))
}
// Somebody switched this model between llama.cpp and Ollama, see runs.js. It is the same file, so it keeps its name.
const switched = (id) => {
  const [both] = Object.entries(config().runs ?? {}).find(([, { ollama }]) => ollama === id) ?? []
  return both && parts(both)
}
export const nameOf = (id) => (placeOf(id) === LLAMA ? inLlama(id) : joined(titleOf(id)))

// The names of many models, { id: title }. `facts(id)`: what Ollama says about each, see facts.js.
export function titles(ids, facts) {
  const all = apart(ids.map((id) => titleOf(id, facts(id))))
  return Object.fromEntries(ids.map((id, i) => [id, all[i]]))
}
