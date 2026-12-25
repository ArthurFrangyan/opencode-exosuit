// What we ask Ollama. All questions go to the address in opencode.json, normally this PC.
import http from "node:http"
import https from "node:https"
import { readJson, SETTINGS } from "./home.js"

export const OLLAMA = { name: "Ollama (this PC)", package: "@ai-sdk/openai-compatible", settings: { baseURL: "http://127.0.0.1:11434/v1", apiKey: "local" } }
export const address = () => readJson(SETTINGS, {}).providers?.ollama?.settings?.baseURL ?? OLLAMA.settings.baseURL

export async function installed() {
  const answer = await fetch(new URL("/api/tags", address())).catch(() => undefined)
  if (!answer?.ok) throw new Error("Ollama is not running. Start it and try again.")
  return (await answer.json()).models.map((m) => m.name)
}

// What a model can do: its longest context (in thousands of tokens), its thinking levels, its own temperature.
// Everything can be missing, for example with an older Ollama.
export async function about(model) {
  const answer = await fetch(new URL("/api/show", address()), { method: "POST", body: JSON.stringify({ model }) }).catch(() => undefined)
  const info = answer?.ok ? await answer.json().catch(() => ({})) : {}
  const [, longest] = Object.entries(info.model_info ?? {}).find(([key]) => /^[^.]+\.context_length$/.test(key)) ?? []
  const own = /^temperature\s+([\d.]+)/m.exec(info.parameters ?? "")?.[1]
  return { most: longest ? Math.floor(longest / 1024) : undefined, levels: levels(info), temperature: own ? Number(own) : undefined }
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

// A question that may take long. `fetch` gives up after five minutes without an answer, too early for a slow PC.
export const post = (base, where, body) =>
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
    request.on("error", () => fail(new Error("Ollama is not running, or it stopped."))).end(JSON.stringify(body))
  })
