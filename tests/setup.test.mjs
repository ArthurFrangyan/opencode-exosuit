import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, ollama, project } from "./fake.mjs"

const folder = home()
const file = path.join(folder, "opencode", "opencode.json")
const { apply, plan } = await import("../src/setup/settings.js")
const { recommend } = await import("../src/settings.js")
const read = () => JSON.parse(readFileSync(file, "utf8"))

test("the setup never overwrites what someone chose", async () => {
  const fake = await ollama(["qwen3.5:4b", "somebody-elses:7b"])
  const mine = JSON.stringify({ theme: "mine", compaction: { auto: false }, permissions: [{ action: "*", resource: "*", effect: "ask" }], providers: { ollama: { settings: { baseURL: fake.url }, models: { "qwen3.5:4b": { body: { temperature: 0.9 }, limit: { context: 8192, output: 1000 } } } } } })
  project(folder, { "opencode/opencode.json": mine })

  const wanted = await plan()
  assert.equal(readFileSync(file, "utf8"), mine, "planning changes nothing")
  const backup = await apply(wanted)
  assert.equal(readFileSync(backup, "utf8"), mine, "the backup is the old file")

  const now = read()
  const model = now.providers.ollama.models["qwen3.5:4b"]
  assert.deepEqual([now.theme, now.compaction.auto, now.permissions[0].effect, model.body.temperature, model.limit.context], ["mine", false, "ask", 0.9, 8192])
  assert.deepEqual((await plan()).changes, [], "a second time there is nothing left to do")
  fake.close()
})

test("short names from earlier go, names of the person stay", async () => {
  const fake = await ollama(["qwen3.5:4b", "phi4-mini:latest"])
  const limit = { context: 16384, output: 4096 }
  project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: fake.url }, models: { "qwen3.5:4b": { name: "Qwen 3.5 4B", limit }, "phi4-mini:latest": { name: "My small one", limit }, "gemma4-qat:e4b": { name: "Gemma 4 E4B QAT", limit } } } } }) })
  const wanted = await plan()
  assert.match(wanted.changes.join("\n"), /Full names of the models, no longer short ones such as "Qwen 3\.5 4B"/)
  await apply(wanted)
  assert.deepEqual(Object.values(read().providers.ollama.models).map((m) => m.name), [undefined, "My small one", undefined])
  assert.deepEqual((await plan()).changes, [])
  fake.close()
})

test("a new model gets tested settings and its own context size", async () => {
  const fake = await ollama(["qwen3.5:4b"])
  project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: fake.url } } } }) })
  await apply(await plan())
  assert.equal(read().providers.ollama.models["qwen3.5:4b"].body.temperature, 0.7)
  assert.ok(fake.calls.some(([url, body]) => url === "/api/create" && body.from === "qwen3.5:4b"))
  fake.close()
})

test("the biggest size that keeps the speed is recommended", () => {
  assert.equal(recommend({ 16: { write: 54 }, 32: { write: 53 }, 48: { write: 28 } }), 32)
  assert.equal(recommend({ 16: { write: 50 }, 24: { write: 36 } }), 16)
})

test("a setup that stops in the middle can be finished later", async () => {
  let broken = true
  const fake = await ollama(["qwen3.5:4b"], (url) => (url === "/api/create" && broken ? 500 : undefined))
  project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: fake.url } } } }) })
  await assert.rejects(async () => apply(await plan()), /Ollama said/)
  assert.deepEqual(read().providers.ollama.models, {})
  broken = false
  await apply(await plan())
  assert.match(read().providers.ollama.models["qwen3.5:4b"].modelID, /^qwen3\.5:4b-\d+k$/)
  fake.close()
})

test("new chats start with the local model, not with an online one", async () => {
  const fake = await ollama(["phi4-mini:latest", "gemma4:e4b", "qwen3.5:4b"])
  const start = async (more) => {
    project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: fake.url } } }, ...more }) })
    const wanted = await plan()
    await apply(wanted)
    return [read().model, wanted]
  }
  const [model, { changes }] = await start()
  assert.equal(model, "ollama/qwen3.5:4b", "the fastest one that fits and may use functions")
  assert.ok(changes.some((c) => /on this PC, not with an online model/.test(c)))
  const [own, { kept }] = await start({ model: "somebody/else" })
  assert.equal(own, "somebody/else")
  assert.ok(kept.includes("The model for new chats"))
  const [none] = await start({ policies: [{ action: "provider.use", resource: "*", effect: "deny" }, { action: "provider.use", resource: "ollama", effect: "allow" }] })
  assert.equal(none, undefined, "online models are off, so OpenCode may start with the last used one")
  fake.close()
})

test("only llama.cpp: Ollama does not come back, and it does not have to run", async () => {
  const mine = { providers: { llama: { settings: { baseURL: "http://127.0.0.1:1/v1", apiKey: "x" }, models: { "Qwen3.5-4B-Q4_K_M": { limit: { context: 32768, output: 4096 } } } } } }
  project(folder, { "opencode/opencode.json": JSON.stringify(mine) })
  const wanted = await plan()
  assert.deepEqual([wanted.settings.providers, wanted.sizes], [mine.providers, []])
  assert.doesNotMatch(wanted.changes.join("\n"), /Ollama/)
  await apply(wanted)
  assert.deepEqual(read().providers, mine.providers)
  assert.deepEqual((await plan()).changes, [])
})
