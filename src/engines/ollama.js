// Ollama, for the controller. Each program that uses the graphics card has the same few commands here.
import { closed } from "./closed.js"
import { address } from "../ollama.js"

const LONGEST = 120000 // ms. An answer somebody else is getting from Ollama is written to its end first
const ENDS = 20000 // ms, the same for "End everything"
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const ask = (where, body) => fetch(new URL(where, address()), { signal: AbortSignal.timeout(5000), ...(body && { method: "POST", body: JSON.stringify(body) }) })

export const ollama = {
  // Does this address belong to Ollama?
  mine: (url) => {
    try {
      return new URL(url).origin === new URL(address()).origin
    } catch {
      return false
    }
  },
  // The models on the graphics card. Ollama that does not run has none. If it runs but does not answer, that is an error.
  async loaded() {
    try {
      return (await (await ask("/api/ps")).json()).models.filter((m) => m.size_vram > 0).map((m) => m.name)
    } catch (error) {
      if (closed(error)) return []
      throw error
    }
  },
  // For the window of /shutdown: { model, working }, see controller/index.js. Undefined if it does not run
  async state() {
    try {
      const { models } = await (await ask("/api/ps")).json()
      return { model: models[0]?.name, working: 0 } // it does not say whether it writes an answer. The controller knows those of our chats
    } catch (error) {
      if (!closed(error)) throw error
    }
  },
  // For "End everything". Ollama itself goes on: other programs use it too, and nobody can say who started it
  async close() {
    if (!(await ollama.state())) return { closed: true }
    await ollama.free(ENDS)
    return { closed: false, reason: "other programs may use it. Its model is unloaded" }
  },
  async free(longest = LONGEST) {
    const asked = new Set()
    for (const end = Date.now() + longest; Date.now() < end; await sleep(200)) {
      const models = await ollama.loaded().catch(() => undefined) // no answer counts as "still there"
      if (models && !models.length) return
      for (const model of models ?? []) if (!asked.has(model) && (await ask("/api/generate", { model, keep_alive: 0 }).catch(() => undefined))?.ok) asked.add(model)
    }
    throw new Error("Ollama did not take its model off the graphics card.")
  },
}
