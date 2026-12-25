// Reads and changes the context size of a model in opencode.json. OpenCode notices the change by itself, no restart needed.
// Ollama only knows a context size per model entry, so each size gets its own small entry, for example "qwen3.5:4b-48k".
// Such an entry points to the same model file and takes no extra disk space.
import { readJson, SETTINGS, writeJson } from "../home.js"

const PROVIDER = "ollama"
const load = () => readJson(SETTINGS)

// Name and size (in thousands of tokens) of a model, or undefined if this is no local model.
export function look(providerID, id) {
  const model = providerID === PROVIDER ? load().providers?.[PROVIDER]?.models?.[id] : undefined
  return model?.limit?.context ? { name: model.name ?? id, now: Math.round(model.limit.context / 1024) } : undefined
}

// Ollama ignores these three when OpenCode sends them with a question. In the entry of the model they work.
export const extras = (model) => Object.fromEntries(["top_k", "min_p", "repeat_penalty"].filter((key) => typeof model?.body?.[key] === "number").map((key) => [key, model.body[key]]))

export async function setSize(id, k) {
  const { settings: here, models } = load().providers[PROVIDER]
  const url = new URL("/api/create", here.baseURL)
  const entry = `${id}-${k}k`
  const answer = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: entry, from: id, parameters: { num_ctx: k * 1024, ...extras(models?.[id]) }, stream: false }),
  }).catch(() => undefined)
  if (!answer) throw new Error("Ollama is not running")
  if (!answer.ok) throw new Error(`Ollama said: ${(await answer.text()).slice(0, 200)}`)
  const settings = load() // read again, it may have changed in the meantime
  const model = settings.providers[PROVIDER].models[id]
  model.modelID = entry
  model.limit = { ...model.limit, context: k * 1024 }
  // OpenCode lists every Ollama entry by itself. The extra entry would only be a confusing double in the model list.
  settings.providers[PROVIDER].models[entry] = { disabled: true }
  writeJson(SETTINGS, settings)
}
