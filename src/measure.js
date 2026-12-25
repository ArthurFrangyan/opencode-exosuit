// Measures how fast a model reads and writes at each context size, and how much memory it needs.
// The result has the same form as "speed" in the files in settings/, so /exosuit can put it into a setting you share.
import os from "node:os"
import { readJson, writeJson } from "./home.js"
import { card, MINE } from "./settings.js"

export const SIZES = [16, 24, 32, 48, 64]
const round = (n, digits = 0) => Number(n.toFixed(digits))

// New text every time, otherwise Ollama remembers it and the reading looks much too fast.
const text = () => `Test ${Math.random()}.\n` + Array.from({ length: 330 }, (_, i) => `Shelf ${i} holds ${(i * 7) % 90} blue boxes and ${(i * 13) % 80} red boxes, counted by the night team.`).join("\n") + "\n\nWrite a long story about these shelves."

async function call(base, path, body) {
  const answer = await fetch(new URL(path, base), body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => undefined)
  if (!answer) throw new Error("Ollama is not running")
  if (!answer.ok) throw new Error(`Ollama said: ${(await answer.text()).slice(0, 200)}`)
  return await answer.json()
}

export async function measure(base, id, { sizes = SIZES, tell = () => {} } = {}) {
  const found = {}
  for (const k of sizes) {
    tell(`Measuring ${id} with ${k}k ...`)
    const options = { num_ctx: k * 1024, num_predict: 150, temperature: 0 }
    const r = await call(base, "/api/chat", { model: id, stream: false, think: false, options, messages: [{ role: "user", content: text() }] })
    const m = (await call(base, "/api/ps")).models.find((x) => x.name === id || x.model === id)
    const one = { read: round((r.prompt_eval_count / r.prompt_eval_duration) * 1e9), write: round((r.eval_count / r.eval_duration) * 1e9) }
    found[k] = m ? { total: round(m.size / 1e9, 1), over: round((m.size - m.size_vram) / 1e9, 1), ...one } : one
    if (one.write < Math.max(...Object.values(found).map((s) => s.write)) / 2) break // bigger sizes are only slower
  }
  const { version } = await call(base, "/api/version")
  const before = readJson(MINE, {})
  const { name, memory } = card()
  // Only facts about the hardware. No user name, no path, nothing about your files.
  const result = { card: name, memory, system: `${{ win32: "Windows", darwin: "macOS", linux: "Linux" }[process.platform] ?? process.platform}, ${Math.round(os.totalmem() / 1024 ** 3)} GB RAM`, ollama: version, date: new Date().toISOString().slice(0, 10), models: { ...before.models, [id]: found } }
  writeJson(MINE, result)
  return found
}
