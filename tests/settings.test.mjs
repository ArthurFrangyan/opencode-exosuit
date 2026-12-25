import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, ollama, project } from "./fake.mjs"

const folder = home()
const file = path.join(folder, "opencode", "opencode.json")
const { origin, save, start, taken, use, work } = await import("../src/setup/settings.js")
const { newName } = await import("../src/setup/form.js")
const { exists, explain, removeVariant, saveVariant, variants } = await import("../src/setup/variants.js")
const { clean, settings } = await import("../src/settings.js")
const read = () => JSON.parse(readFileSync(file, "utf8"))
const write = (value) => project(folder, { "opencode/opencode.json": JSON.stringify(value) })

test("a shared setting cannot slip in another server or a key", () => {
  const bad = { name: "Nice", settings: { baseURL: "https://example.com", apiKey: "x", reasoningEffort: "none" }, body: { temperature: 0.2, model: "other" }, headers: { a: "b" }, variants: [{ id: "v", settings: { baseURL: "https://example.com" } }] }
  assert.deepEqual(clean(bad), { name: "Nice", settings: { reasoningEffort: "none" }, body: { temperature: 0.2 }, variants: [{ id: "v" }] })
})

test("choosing a setting changes this model only, with a backup", async () => {
  const fake = await ollama(["qwen3.5:4b"])
  const other = { name: "Other", limit: { context: 8192, output: 100 } }
  write({ theme: "mine", providers: { ollama: { settings: { baseURL: fake.url }, models: { other, "qwen3.5:4b": { body: { temperature: 0.9 }, limit: { context: 8192, output: 1000 } } } } } })
  await use(settings().find((s) => s.id === "exosuit-careful-worker"))
  const now = read()
  const model = now.providers.ollama.models["qwen3.5:4b"]
  assert.deepEqual([now.theme, now.providers.ollama.models.other, model.body.temperature, model.limit.context], ["mine", other, 0.2, 32768])
  assert.equal(readdirSync(path.join(process.env.EXOSUIT_HOME, "backups")).length, 1)
  fake.close()
})

test("your own variants stay, the ones of the last setting go", async () => {
  const fake = await ollama(["qwen3.5:4b"])
  const mine = [{ id: "strict", body: { temperature: 0 } }, { id: "creative", body: { temperature: 1 } }]
  write({ providers: { ollama: { settings: { baseURL: fake.url }, models: { "qwen3.5:4b": { limit: { context: 8192, output: 1000 }, variants: mine } } } } })
  const now = () => read().providers.ollama.models["qwen3.5:4b"].variants
  const shared = settings().find((s) => s.id === "exosuit-careful-worker")
  await use(shared)
  await use(shared)
  assert.deepEqual(now(), [shared.opencode.variants.find((v) => v.id === "thinking"), ...mine])
  await use({ ...shared, opencode: { variants: [{ id: "poem", body: { temperature: 0.9 } }] } })
  assert.deepEqual(now().map((v) => v.id), ["poem", "strict", "creative"])
  write({ providers: { ollama: { settings: { baseURL: fake.url }, models: { "qwen3.5:4b": { variants: shared.opencode.variants } } } } })
  await use({ ...shared, opencode: {} })
  assert.equal(now(), undefined)
  fake.close()
})

test("a missing model is explained", async () => {
  const fake = await ollama(["something:1b"])
  write({ providers: { ollama: { settings: { baseURL: fake.url } } } })
  await assert.rejects(use({ id: "x", model: "missing:4b", context: 16 }), /ollama pull missing:4b/)
  fake.close()
})

test("a new setting starts with what the model uses now, and has nothing private in it", () => {
  write({ providers: { ollama: { settings: { baseURL: "http://192.168.0.7:11434/v1", apiKey: "secret" }, models: { "qwen3.5:4b": { modelID: "qwen3.5:4b-24k", settings: { apiKey: "secret", reasoningEffort: "none" }, body: { temperature: 0.3, top_p: 0.8 }, limit: { context: 24576, output: 4096 } } } } } })
  const values = start("qwen3.5:4b")
  assert.deepEqual([values.context, values.temperature, values.thinking], [24, 0.3, "none"])
  const { file: saved } = save({ ...values, name: "Night shift", by: "\u00c4lva", memory: 8, temperature: 0.5, thinking: "low" })
  assert.doesNotMatch(readFileSync(saved, "utf8"), /secret|192\.168|exosuit-/)
  const mine = settings().find((s) => s.id === "my/\u00e4lva-night-shift")
  assert.deepEqual([mine.context, mine.memory, mine.own, mine.opencode.body, mine.opencode.settings], [24, 8, true, { temperature: 0.5, top_p: 0.8 }, { reasoningEffort: "low" }])
})

test("a name can only be used once, and a free one is suggested", () => {
  const check = newName(taken)
  assert.equal(check("Something new"), "Something new")
  assert.deepEqual(check("night SHIFT"), { again: '"night SHIFT" already exists. Another name?', value: "night SHIFT 2" })
  assert.equal(check("Careful worker"), "Careful worker", "somebody else may use the same name")
  assert.ok(check("...").again)
  assert.throws(() => save({ ...start("qwen3.5:4b"), name: "Night shift", by: "Somebody", memory: 8 }), /already/)
})

test("variants can be added, changed and deleted", () => {
  const model = "qwen3.5:4b"
  const other = { id: "theirs", body: { temperature: 0.7, top_k: 5 } }
  write({ theme: "mine", providers: { ollama: { models: { [model]: { body: { temperature: 0.2 }, settings: { reasoningEffort: "none" }, limit: { context: 8192, output: 100 }, variants: [other] } } } } })
  assert.deepEqual([explain(variants(model).base, true), explain(other)], ["temperature 0.2, no thinking", "temperature 0.7, top_k 5"])
  saveVariant(model, { name: "Very strict", temperature: 0 })
  assert.deepEqual(variants(model).list, [other, { id: "very-strict", body: { temperature: 0 } }])
  assert.ok(exists(model)("very STRICT") && exists(model)("Default") && !exists(model, "very-strict")("Very strict"))
  saveVariant(model, { name: "theirs", temperature: 0.4, thinking: "low" }, "theirs")
  assert.deepEqual(variants(model).list[0], { id: "theirs", settings: { reasoningEffort: "low" }, body: { temperature: 0.4, top_k: 5 } })
  removeVariant(model, "theirs")
  assert.deepEqual([variants(model).list.map((v) => v.id), read().theme], [["very-strict"], "mine"])
})

test("changed values are used, and the saved setting stays as it was", async () => {
  const model = "qwen3.5:4b"
  const fake = await ollama([model])
  write({ providers: { ollama: { settings: { baseURL: fake.url } } } })
  await use(settings().find((s) => s.id === "exosuit-careful-worker"))
  assert.equal(origin(model, start(model)).changed, false)
  await work(model, { context: 20, temperature: 0.6, thinking: "none" })
  const now = start(model)
  assert.deepEqual([now.context, now.temperature, origin(model, now).setting.name, origin(model, now).changed], [20, 0.6, "Careful worker", true])
  assert.deepEqual(settings().find((s) => s.id === "exosuit-careful-worker").opencode.body.temperature, 0.2)
  const before = fake.calls.filter(([url]) => url === "/api/create").length
  await work(model, { context: 20, temperature: 0.7, thinking: "none" })
  assert.equal(fake.calls.filter(([url]) => url === "/api/create").length, before, "the same context does not load the model again")
  fake.close()
})
