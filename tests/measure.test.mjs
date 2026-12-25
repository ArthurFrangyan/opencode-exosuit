import assert from "node:assert/strict"
import test from "node:test"
import { home, ollama } from "./fake.mjs"

home()
const { measure } = await import("../src/measure.js")
const { measured } = await import("../src/settings.js")

const machine = (most) => (url, body) => {
  if (url === "/api/version") return { version: "1.0" }
  if (url === "/api/ps") return { models: [{ name: "a:4b", size: 3e9, size_vram: 3e9 }] }
  if (url === "/api/chat") return body.options.num_ctx > most * 1024 ? 500 : { prompt_eval_count: 1000, prompt_eval_duration: 1e9, eval_count: 50, eval_duration: 1e9 }
}

test("sizes that worked are kept when a bigger one fails", async () => {
  const fake = await ollama([], machine(24))
  await measure(fake.url, "a:4b")
  assert.deepEqual(Object.keys(measured("a:4b")), ["16", "24"])
  fake.close()
})
test("if nothing works, it says why", async () => {
  const fake = await ollama([], machine(0))
  await assert.rejects(measure(fake.url, "b:4b"), /Ollama said/)
  fake.close()
})
