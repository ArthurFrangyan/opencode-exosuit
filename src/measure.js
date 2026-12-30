// Measures how fast a model reads and writes at each context size, and how much memory it needs.
// The result has the same form as "speed" in the files in settings/, so /exosuit can put it into a setting you share.
import os from "node:os"
import { readJson, writeJson } from "./home.js"
import { post, quick } from "./ollama.js"
import { card, MINE } from "./settings.js"

export const SIZES = [16, 24, 32, 48, 64]
const ENGINE = "Ollama" // a number only counts for the program that ran the model
// The day here, not the one in Greenwich.
export const today = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-")
const round = (n, digits = 0) => Number(n.toFixed(digits))

// New text every time, otherwise Ollama remembers it and the reading looks much too fast.
const text = () => `Test ${Math.random()}.\n` + Array.from({ length: 330 }, (_, i) => `Shelf ${i} holds ${(i * 7) % 90} blue boxes and ${(i * 13) % 80} red boxes, counted by the night team.`).join("\n") + "\n\nWrite a long story about these shelves."

async function get(base, path) {
  const answer = await quick(path, { base })
  if (!answer) throw new Error("Ollama is not running")
  return answer
}

// `more`: the sizes that were measured before stay, with their own day. `signal`: stops it, then nothing is written.
export async function measure(base, id, { sizes = SIZES, more = false, tell = () => {}, signal } = {}) {
  const found = {}
  const { version } = await get(base, "/api/version")
  const file = (await get(base, "/api/tags").catch(() => ({}))).models?.find((x) => x.name === id)?.size ?? 0
  for (const k of sizes) {
    tell(`Measuring ${id} with ${k}k ...`)
    const options = { num_ctx: k * 1024, num_predict: 150, temperature: 0 }
    const question = { model: id, stream: false, think: false, options, messages: [{ role: "user", content: text() }] }
    const r = await post(base, "/api/chat", question, signal).catch((error) => {
      if (k === sizes[0] || signal?.aborted) throw error
    })
    if (!r) break // too big for this PC. The smaller sizes still count
    const m = (await get(base, "/api/ps")).models.find((x) => x.name === id || x.model === id)
    const one = { read: round((r.prompt_eval_count / r.prompt_eval_duration) * 1e9), write: round((r.eval_count / r.eval_duration) * 1e9), day: today(), engine: ENGINE }
    // For Gemma 4, Ollama 0.40 says 0.4 GB for a model of 6 GB. A number that cannot be true is not written down.
    found[k] = m && m.size > file * 0.6 ? { total: round(m.size / 1e9, 1), over: round((m.size - m.size_vram) / 1e9, 1), ...one } : one
    if (one.write < Math.max(...Object.values(found).map((s) => s.write)) / 2) break // bigger sizes are only slower
  }
  if (signal?.aborted) throw new Error("stopped")
  const { functions, ...before } = readJson(MINE, {})
  const old = Object.fromEntries(Object.entries(before.models?.[id] ?? {}).map(([k, one]) => [k, { day: before.dates?.[id], ...one }]))
  const { name, memory } = card()
  // Only facts about the hardware. No user name, no path, nothing about your files.
  const result = { card: name, memory, system: `${{ win32: "Windows", darwin: "macOS", linux: "Linux" }[process.platform] ?? process.platform}, ${Math.round(os.totalmem() / 1024 ** 3)} GB RAM`, ollama: version, dates: { ...before.dates, [id]: today() }, models: { ...before.models, [id]: more ? { ...old, ...found } : found }, ...(functions && { functions }) }
  writeJson(MINE, result)
  return found
}
