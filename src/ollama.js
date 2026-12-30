// What we ask Ollama. All questions go to the address in opencode.json, normally this PC.
import http from "node:http"
import https from "node:https"
import { readJson, SETTINGS } from "./home.js"
import { PLACE } from "./models/where.js"

export const OLLAMA = { name: PLACE.local, package: "@ai-sdk/openai-compatible", settings: { baseURL: "http://127.0.0.1:11434/v1", apiKey: "local" } }
export const address = () => readJson(SETTINGS, {}).providers?.ollama?.settings?.baseURL ?? OLLAMA.settings.baseURL

// A short question. Undefined if nobody answers. Ollama can also be there and stay silent, for example when somebody
// clicked into its window: Windows then stops it until a key is pressed. Nothing here may wait for that.
export async function quick(where, { body, base = address(), wait = 5000 } = {}) {
  try {
    const answer = await fetch(new URL(where, base), { signal: AbortSignal.timeout(wait), ...(body && { method: "POST", body: JSON.stringify(body) }) })
    return answer.ok ? await answer.json() : undefined
  } catch {
    return undefined
  }
}

// How each model is packed ("Q4_K_M"), from the last answer. Undefined as long as nobody asked.
const packings = new Map()
export const packingOf = (id) => packings.get(id) ?? packings.get(`${id}:latest`)

// All models in Ollama, each with its size and abilities.
export async function tags() {
  const answer = await quick("/api/tags")
  if (!answer) throw Object.assign(new Error("Ollama is not running. Start it and try again."), { code: "NO_OLLAMA" }) // cards/no-answer.tsx helps then
  const { models } = answer
  for (const m of models) packings.set(m.name, m.details?.quantization_level)
  return models
}
export const installed = async () => (await tags()).map((m) => m.name)

// Everything Ollama knows about one model. Empty if it does not answer.
export const show = async (model) => (await quick("/api/show", { body: { model } })) ?? {}

// What a model can do: its longest context (in thousands of tokens), its thinking levels, its own temperature.
// Everything can be missing, for example with an older Ollama.
export async function about(model) {
  const info = await show(model)
  const [, longest] = Object.entries(info.model_info ?? {}).find(([key]) => /^[^.]+\.context_length$/.test(key)) ?? []
  const own = /^temperature\s+([\d.]+)/m.exec(info.parameters ?? "")?.[1]
  return { most: longest ? Math.floor(longest / 1024) : undefined, levels: levels(info), temperature: own ? Number(own) : undefined, info }
}

// Some models only know on and off, others have names such as low, medium and high.
function levels(info) {
  const values = info.thinking?.values ?? (info.capabilities?.includes("thinking") ? [false, true] : [])
  if (!values.some(Boolean)) return []
  return values.map((v) => (v === false ? { title: "off", value: "none" } : v === true ? { title: "on", value: "low" } : { title: v, value: v }))
}

export function levelName(levels, value) {
  if (value === undefined) return "the model's own"
  return levels.find((l) => l.value === value)?.title ?? (value === "none" ? "off" : levels.some((l) => l.title === "on") ? "on" : value)
}

// A question that may take long. `fetch` gives up after five minutes without an answer, too early for a slow PC. `signal`: ends it, and Ollama stops too.
export const post = (base, where, body, signal) =>
  new Promise((done, fail) => {
    const url = new URL(where, base)
    const request = (url.protocol === "https:" ? https : http).request(url, { method: "POST", headers: { "Content-Type": "application/json" } }, (answer) => {
      let text = ""
      answer.setEncoding("utf8").on("data", (part) => (text += part)).on("error", fail)
      answer.on("end", () => {
        if (answer.statusCode === 200) return done(JSON.parse(text))
        fail(Object.assign(new Error(`Ollama said: ${text.slice(0, 200)}`), { status: answer.statusCode }))
      })
    })
    signal?.addEventListener("abort", () => (request.destroy(), fail(new Error("stopped"))), { once: true })
    request.on("error", () => fail(new Error("Ollama is not running, or it stopped."))).end(JSON.stringify(body))
  })
