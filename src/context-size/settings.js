// Reads and changes the context size of a model in opencode.json. OpenCode notices the change by itself, no restart needed.
// Ollama only knows a context size per model entry, so each size gets its own small entry, for example "qwen3.5:4b-48k".
// Such an entry points to the same model file and takes no extra disk space.
import { readJson, SETTINGS, writeJson } from "../home.js"
import { nameOf } from "../models/title.js"
import { about, show } from "../ollama.js"
import { LOCAL } from "../setup/place.js"

const PROVIDER = "ollama"
const load = () => readJson(SETTINGS)

// Name and size (in thousands of tokens) of a model, or undefined if this is no local model.
export function look(providerID, id) {
  const model = LOCAL.includes(providerID) ? load().providers?.[providerID]?.models?.[id] : undefined
  return model?.limit?.context ? { name: nameOf(id), now: Math.round(model.limit.context / 1024), entry: model.modelID ?? id } : undefined
}

// Does Ollama really give it this size? Not if the small entry was deleted, or never made. An older Ollama does not say it, then it counts as right.
export async function ready(entry, k) {
  const { capabilities, serving_context_length: real } = await show(entry)
  return Boolean(capabilities) && (real === undefined || real >= k * 1024)
}

// Ollama ignores these three when OpenCode sends them with a question. In the entry of the model they work.
export const extras = (model) => Object.fromEntries(["top_k", "min_p", "repeat_penalty"].filter((key) => typeof model?.body?.[key] === "number").map((key) => [key, model.body[key]]))

// Gives the size that Ollama really uses. It cuts a bigger one down to what the model was made for, without a word,
// and then OpenCode would count on room that is not there, so old messages would disappear.
export async function setSize(id, wanted) {
  const { most } = await about(id)
  const k = Math.min(wanted, most ?? wanted)
  const { settings: here, models } = load().providers[PROVIDER]
  const url = new URL("/api/create", here.baseURL)
  const entry = `${id}-${k}k`
  const answer = await fetch(url, {
    signal: AbortSignal.timeout(60_000), // it only writes a small file, but never wait forever
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: entry, from: id, parameters: { num_ctx: k * 1024, ...extras(models?.[id]) }, stream: false }),
  }).catch(() => undefined)
  if (!answer) throw new Error("Ollama is not running")
  if (!answer.ok) throw new Error(`Ollama said: ${(await answer.text()).slice(0, 200)}`)
  const { serving_context_length: real } = await show(entry) // an older Ollama does not say it
  const size = real ? Math.min(k, Math.floor(real / 1024)) : k
  const settings = load() // read again, it may have changed in the meantime
  const model = settings.providers[PROVIDER].models[id]
  model.modelID = entry
  model.limit = { ...model.limit, context: size * 1024 }
  // OpenCode lists every Ollama entry by itself. The extra entry would only be a confusing double in the model list.
  settings.providers[PROVIDER].models[entry] = { disabled: true }
  writeJson(SETTINGS, settings)
  return size
}
