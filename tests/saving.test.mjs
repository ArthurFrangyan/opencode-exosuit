// Saving in /models while the model is at work, as it is with a real one: an answer of a slow model takes minutes.
import assert from "node:assert/strict"
import { readFileSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import { registerHooks } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { freePort, gguf, home, project } from "./fake.mjs"

// The same as in originals.test.mjs
const SOLID = "data:text/javascript," + encodeURIComponent("export const createMemo = (work) => work; export const createSignal = (value) => [() => value, (next) => (value = next)]")
registerHooks({ resolve: (name, from, next) => (name === "solid-js" ? { url: SOLID, shortCircuit: true } : next(name, from)) })

const folder = home()
const BASE = `http://127.0.0.1:${await freePort()}`
const INI = path.join(folder, "llama.ini")
const RUN = path.join(folder, "home", "llama-run.ini")
const M = "small" // the stand-in knows it, see llama-server.mjs
writeFileSync(path.join(folder, "small.gguf"), gguf({ "general.architecture": "other", "other.block_count": 4, "other.embedding_length": 64, "other.context_length": 262144, "other.attention.head_count": 4 }))
const LOW = { settings: { reasoningEffort: "low" } }
const entry = { settings: { reasoningEffort: "none" }, body: { temperature: 0.7, top_p: 0.8, top_k: 20 }, limit: { context: 32768, output: 4096 }, variants: [{ id: "direct" }, { id: "exploratory", ...LOW, body: { temperature: 1, top_p: 0.95 } }] }
const begin = () => {
  writeFileSync(INI, `version = 1\n\n[${M}]\nmodel = ${path.join(folder, "small.gguf")}\nc = 32768\n`)
  project(folder, {
    "opencode/opencode.json": JSON.stringify({ providers: { llama: { settings: { baseURL: `${BASE}/v1`, apiKey: "secret" }, models: { [M]: entry } } } }),
    "home/exosuit.json": JSON.stringify({ llama: { program: [process.execPath, fileURLToPath(new URL("llama-server.mjs", import.meta.url))], settings: INI } }),
  })
}
begin()
const { llama, models } = await import("../src/engines/llama.js")
const { along, drafter, unsaved } = await import("../src/models/draft.js")
const { look, read: readLlama } = await import("../src/models/llama.js")
const { save } = await import("../src/models/save.js")
const { read } = await import("../src/models/values.js")
const { variants } = await import("../src/setup/variants.js")
const { NEW } = await import("../src/setup/variant-view.js")

const tell = async (body) => await (await fetch(`${BASE}/test`, { method: "POST", headers: { Authorization: "Bearer secret" }, body: JSON.stringify(body) })).json()
const model = { providerID: "llama", modelID: M }
const values = async (variant) => (await look(), { runs: "llama", ...read(M, variant), ...readLlama(M) })
const written = () => JSON.parse(readFileSync(path.join(folder, "opencode", "opencode.json"), "utf8")).providers.llama.models[M]
const told = () => Number(/^c = (\d+)/m.exec(readFileSync(RUN, "utf8"))[1])

test("a new variant with a larger context is saved at once, although the model is writing a long answer. The next question has the new values", async () => {
  await llama.ready()
  const { reloads } = await tell({ states: { [M]: "loaded" }, busy: true })
  const before = await values("exploratory")
  const began = Date.now()
  assert.equal(await save(model, "exploratory", before, { ...before, temperature: 0.9, cap: 3000, context: 64 }, { name: "Temp" }), "temp")
  assert.ok(Date.now() - began < 2000, "it did not wait for the answer")
  assert.deepEqual([written().limit.context, written().variants.map((v) => v.id)], [65536, ["direct", "exploratory", "temp"]])
  assert.deepEqual([read(M, "temp").temperature, read(M, "temp").cap, readLlama(M).context], [0.9, 3000, 64], "and /models shows it")
  assert.deepEqual([told(), (await tell({})).reloads], [32768, reloads], "the answer that is just written is not cut off")

  let ready = false
  const next = llama.room(M).then(() => (ready = true)) // before the next question
  await new Promise((done) => setTimeout(done, 700))
  assert.equal(ready, false, "nobody is interrupted")
  await tell({ busy: false })
  await next
  assert.deepEqual([told(), (await tell({})).reloads], [65536, reloads + 1])
  await Promise.all([llama.room(M), llama.room(M)])
  assert.equal((await tell({})).reloads, reloads + 1, "only once")
  await llama.close()
})

test("a chat had more room than usual: a larger context that is saved counts for it too, and the model is loaded once", async (t) => {
  begin()
  t.mock.method(os, "freemem", () => 64 * 1024 ** 3)
  writeFileSync(path.join(folder, "home", "llama-chats.json"), JSON.stringify({ long: { model: M, used: 40000, grown: 65536 } }))
  await llama.ready()
  await llama.room(M, { chat: "long" })
  assert.equal(told(), 65536, "it got its room back")
  await tell({ states: { [M]: "loaded" }, busy: false })
  const { reloads } = await tell({})
  await models.change({ [M]: { context: 131072 } })
  await llama.room(M, { chat: "long" })
  assert.deepEqual([told(), (await tell({})).reloads], [131072, reloads + 1])
  await models.change({ [M]: { context: 32768 } })
  await llama.room(M, { chat: "long" })
  assert.equal(told(), 65536, "a smaller one does not take its room away")
  await llama.close()
  rmSync(path.join(folder, "home", "llama-chats.json"))
})

test("saved in the moment in which llama.cpp is told the values: the next question brings the new one along", async () => {
  begin()
  await llama.ready()
  for (let ms = 0; ms < 12; ms++) {
    writeFileSync(INI, readFileSync(INI, "utf8").replace(/^c = .*/m, `c = ${40000 + ms}`))
    const now = llama.room(M)
    await new Promise((done) => setTimeout(done, ms / 2))
    await models.change({ [M]: { context: 50000 + ms } })
    await now
    await llama.room(M)
    assert.equal(told(), 50000 + ms, `saved after ${ms / 2} ms`)
  }
  await llama.close()
})

test("a new variant is like the one it comes from in everything, not only in its temperature", async () => {
  begin()
  const before = await values("exploratory")
  await save(model, "exploratory", before, { ...before, temperature: 0.9 }, { name: "mine" })
  assert.deepEqual(variants(M).list.find((v) => v.id === "mine"), { id: "mine", ...LOW, body: { top_p: 0.95, temperature: 0.9 } })
  assert.deepEqual(variants(M).list.find((v) => v.id === "exploratory"), entry.variants[1], "that one stays as it was")
})

test("if a part of it is refused, nothing was changed", async () => {
  begin()
  const before = await values("direct")
  await assert.rejects(save(model, "direct", before, { ...before, context: 64 }, { name: "same" }), /This is the same as "direct"/)
  assert.deepEqual([written(), (await values("direct")).context], [entry, 32])
})

test("enter without saving: the change still waits the next time, esc has dropped it before", async () => {
  begin()
  const before = await values("direct")
  const row = { value: model }
  const window = (left) => drafter({ row: () => row, chosen: () => "direct", taken: () => [], read: () => before, origin: () => ({}), pages: () => () => [], learn: async () => {}, turn: () => {}, deeper: () => true, start: left.drafts })
  const other = { "ollama/a": { model: {}, variants: { direct: {} } }, "ollama/b": { model: {}, variants: { [NEW]: { temperature: 0.1 } } } }
  const changed = { "llama/small": { model: { context: 64 }, variants: { direct: { temperature: 0.2 } } }, ...other }
  const left = unsaved({ drafts: changed, picks: { "llama/small": "direct", "ollama/a": "direct", "ollama/b": NEW }, sources: { "ollama/b": "direct" } })
  assert.deepEqual(Object.keys(left.drafts), ["llama/small", "ollama/b"], "only what really waits")
  assert.deepEqual([left.picks, left.sources], [{ "ollama/b": NEW }, { "ollama/b": "direct" }], "the others open on the variant that is in use, as always")
  const again = window(left)
  assert.deepEqual([again.now().temperature, again.now().context, again.before().temperature], [0.2, 64, 0.7], "the change is seen, and it is known what is saved")
  assert.deepEqual([again.changed(), again.waits(row)], [true, true])
  const dropped = window(unsaved({}))
  assert.deepEqual([dropped.now().temperature, dropped.waiting()], [0.7, false])
})

test("a change waits for a model that was moved to the other program, and one for a model that is gone is not spoken about", async () => {
  begin()
  const waits = { drafts: { "ollama/hf.co/a/b:Q4": { model: { context: 64 } }, "ollama/gone": { model: { context: 64 } } }, picks: {}, sources: { "ollama/other": "direct" } }
  const left = along(waits, (value) => (value.modelID === "hf.co/a/b:Q4" ? model : value))
  assert.deepEqual([Object.keys(left.drafts), left.sources], [["llama/small", "ollama/gone"], { "ollama/other": "direct" }])
  const before = await values("direct")
  const row = { value: model }
  const window = (drafts) => drafter({ row: () => row, chosen: () => "direct", taken: () => [], read: () => before, origin: () => ({}), pages: () => () => [], learn: async () => {}, turn: () => {}, deeper: () => true, there: (id) => id === "llama/small", start: drafts })
  const here = window(left.drafts)
  assert.deepEqual([here.now().context, here.waiting(), here.others()], [64, true, false])
  assert.deepEqual([window({ "ollama/gone": left.drafts["ollama/gone"] }).waiting(), window({ "ollama/gone": left.drafts["ollama/gone"] }).others()], [false, false])
})
