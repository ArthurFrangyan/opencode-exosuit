// The models of llama.cpp get the same values, variants and guards as those of Ollama. No program runs here, there are only settings files.
import assert from "node:assert/strict"
import { readFileSync, writeFileSync } from "node:fs"
import net from "node:net"
import path from "node:path"
import test from "node:test"
import { gguf, home } from "./fake.mjs"

const folder = home()
const { SETTINGS, readJson, writeJson } = await import("../src/home.js")
const { named, renew, setVariant, variants } = await import("../src/setup/variants.js")
const { read, write } = await import("../src/models/values.js")
const { letIn, save } = await import("../src/online/settings.js")
const { nameOf } = await import("../src/models/title.js")
const { default: part } = await import("../src/variants/index.js")
const { default: models } = await import("../src/models/index.js")
const { saveConfig } = await import("../src/config.js")
const { uses } = await import("../src/models/abilities.js")
const { look, read: valuesOf } = await import("../src/models/llama.js")
const { rows } = await import("../src/models/list.js")
const { show, tags } = await import("../src/ollama.js")

const [QWEN, GEMMA, PHI] = ["Qwen3.5-4B-Q4_K_M", "gemma-4-E4B-it-qat-UD-Q4_K_XL", "Phi-4-mini-instruct-Q4_K_M"]
const plain = { capabilities: { tools: true }, limit: { context: 32768, output: 4096 } }
const NOBODY = { settings: { baseURL: "http://127.0.0.1:9/v1" }, models: {} } // no Ollama answers here. Without this the real one would be asked
const start = (more = {}) => writeJson(SETTINGS, { providers: { ollama: NOBODY, llama: { settings: { baseURL: "http://127.0.0.1:8080/v1", apiKey: "x" }, models: { [QWEN]: plain, [GEMMA]: plain, [PHI]: plain } } }, ...more })
const now = (id) => readJson(SETTINGS).providers.llama.models[id]
const heat = (id) => named(id).list.map((v) => [v.id, v.body?.temperature ?? named(id).base.body.temperature])

test("a model nobody has set gets the values its maker recommends, and nothing is written", () => {
  start()
  const before = readFileSync(SETTINGS, "utf8")
  assert.deepEqual(heat(QWEN), [["direct", 0.7], ["thoughtful", 0.6], ["exploratory", 1]])
  assert.deepEqual(heat(GEMMA), [["direct", 1], ["thoughtful", 1]])
  assert.deepEqual(heat(PHI).map(([id]) => id), ["direct"])
  assert.equal(variants(QWEN).base.settings.reasoningEffort, "none", "direct answers at once. Without a word llama.cpp lets it think")
  assert.equal(readFileSync(SETTINGS, "utf8"), before)
})
test("OpenCode gets exactly what the window shows", async () => {
  start()
  const models = { [QWEN]: { id: QWEN, settings: { baseURL: "x" }, variants: [{ id: "low" }] } }
  const editor = { get: (at, id) => (at === "llama" ? models[id] : undefined), update: (at, id, change) => change(models[id]) }
  await part.setup({ model: { transform: async (run) => run(editor) } })
  const { settings, body, variants: list } = models[QWEN]
  assert.deepEqual(settings, { baseURL: "x", reasoningEffort: "none" })
  assert.equal(body.temperature, read(QWEN, "direct").temperature)
  assert.deepEqual(list.map((v) => v.id), ["direct", "thoughtful", "exploratory"])
})
test("values somebody wrote stay as they are", () => {
  start()
  const file = readJson(SETTINGS)
  file.providers.llama.models[QWEN] = { ...plain, body: { top_k: 5 } }
  writeJson(SETTINGS, file)
  assert.deepEqual(variants(QWEN).base.body, { top_k: 5 })
  assert.equal(named(QWEN).mark, "thoughtful", "nothing says that it should not think, so it does")
})
test("a change is written for this model, together with the values it had", async () => {
  start()
  const before = read(QWEN, "direct")
  await write(QWEN, "direct", before, { ...before, temperature: 0.4, top_k: 30, output: 8192, note: "for code" })
  assert.deepEqual([now(QWEN).body.temperature, now(QWEN).body.top_k, now(QWEN).body.top_p, now(QWEN).limit.output, now(QWEN).settings.reasoningEffort], [0.4, 30, 0.8, 8192, "none"])
  assert.deepEqual(now(GEMMA), plain)
  assert.deepEqual(readJson(SETTINGS).providers.ollama, NOBODY, "Ollama is not needed, and it is not asked")
  const after = read(QWEN, "direct")
  assert.deepEqual([after.temperature, after.top_k, after.note], [0.4, 30, "for code"])
  assert.equal(read(QWEN, "thoughtful").temperature, 0.6, "the other variants keep theirs")
})
test("OpenCode hears which models can see, what they are called and how long a chat may be", async () => {
  start()
  const file = (name, values) => (writeFileSync(path.join(folder, name), gguf({ "general.architecture": "x", "general.name": "wrong inside", ...values })), path.join(folder, name))
  const ini = path.join(folder, "llama.ini")
  const eyes = file("eyes.gguf", { "clip.has_vision_encoder": true })
  const talks = { "tokenizer.chat_template": "{{ tools }}" }
  writeFileSync(ini, `[${QWEN}]\nmodel = ${file(`${QWEN}.gguf`, talks)}\nmmproj = ${eyes}\nc = 16384\n\n[${PHI}]\nmodel = ${file(`${PHI}.gguf`, {})}\nc = 32768\n`)
  saveConfig({ llama: { settings: ini } })
  const before = readFileSync(SETTINGS, "utf8")
  const list = () => [QWEN, PHI].map((id) => ({ id, name: id, limit: { context: 32768 }, capabilities: { tools: true, input: ["text", "image"], output: ["text"] } }))
  let change, reads = 0
  const again = async function* () { for (let i = 0; i < 3; i++) yield i }
  const end = await models.setup({ model: { transform: async (run) => (change = run), reload: async () => void reads++ }, session: { hook: async () => {} }, event: { subscribe: again } })
  const run = (all) => (change({ list: (at) => (at === "llama" ? all : []), update: (at, id, how) => how(all.find((m) => m.id === id)) }), all)
  assert.deepEqual(run(list()).map((m) => m.name), ["Qwen3.5-4B Q4_K_M", "Phi-4-mini-instruct Q4_K_M"], "the names are right at once, before a file was read")
  for (let i = 0; i < 100 && !run(list())[0].limit.context.toString().startsWith("16"); i++) await new Promise((done) => setTimeout(done, 20))
  const [qwen, phi] = run(list())
  assert.deepEqual([qwen.limit.context, qwen.capabilities.input, qwen.capabilities.tools], [16384, ["text", "image"], true])
  assert.deepEqual([phi.capabilities.input, phi.capabilities.tools, phi.name], [["text"], false, "Phi-4-mini-instruct Q4_K_M"])
  await look()
  assert.deepEqual([QWEN, PHI].map((id) => valuesOf(id).mapping), [false, false], "the window gets the value that counts, not nothing")
  await new Promise((done) => setTimeout(done, 100))
  assert.equal(reads, 1, "the files are only read again when the settings file has changed")
  assert.equal(readFileSync(SETTINGS, "utf8"), before)
  end()
})
test("somebody runs llama.cpp in their own way: no model of theirs is called missing", async () => {
  start()
  const all = [QWEN, PHI].map((id) => ({ providerID: "llama", id, name: id, enabled: true, limit: { context: 1 }, capabilities: { tools: true, input: ["text"], output: ["text"] } }))
  const list = (llama) => rows({ models: all, providers: [], favorites: [], first: [], recent: [], facts: null, llama, cards: {}, titles: {} }).map((r) => r.model.gone)
  saveConfig({ llama: undefined })
  assert.equal(await look(), undefined)
  assert.deepEqual(list(await look()), [false, false])
  assert.deepEqual(list({}), [true, true], "but one that is not in the settings file we know is")
})
test("a sign for pictures needs both: a model that can see, and OpenCode that passes them on", () => {
  const row = (input) => ({ inside: true, card: { can: ["pictures"] }, f: { has: ["vision"] }, told: { input } })
  assert.deepEqual([uses(row(["text", "image"]), undefined, []).pictures, uses(row(["text"]), undefined, []).pictures], [true, false])
})
test("a limit for thinking counts for its variant", async () => {
  start()
  const before = read(QWEN, "thoughtful")
  assert.equal(before.thinking, "low")
  await write(QWEN, "thoughtful", before, { ...before, cap: 3000 })
  assert.deepEqual([read(QWEN, "thoughtful").cap, read(QWEN, "exploratory").cap], [3000, 2000])
})
test("variants for llama.cpp can have every number, those for Ollama only some", () => {
  start()
  setVariant(QWEN, "direct", { temperature: 0.7, thinking: "none" })
  assert.ok(named(QWEN).list.find((v) => v.id === "exploratory"))
  assert.deepEqual([QWEN, GEMMA, "Model.i1-Q4_K_M"].map((id) => (start(), nameOf(id))).slice(0, 2), ["Qwen3.5-4B Q4_K_M", "gemma-4-E4B-it-qat UD-Q4_K_XL"], "the same way as for Ollama")
  assert.doesNotThrow(renew)
})
test("the lock for online models lets llama.cpp in, once, but never against a rule of the person", () => {
  start()
  save({ models: false })
  const rules = () => readJson(SETTINGS).policies.filter((p) => p.resource === "llama").map((p) => p.effect)
  assert.deepEqual(rules(), ["allow"])
  const { policies, ...rest } = readJson(SETTINGS)
  writeJson(SETTINGS, { ...rest, policies: policies.filter((p) => p.resource !== "llama") }) // the lock was there before llama.cpp
  letIn()
  letIn()
  assert.deepEqual(rules(), ["allow"])
  const file = readJson(SETTINGS)
  writeJson(SETTINGS, { ...file, policies: file.policies.map((p) => (p.resource === "llama" ? { ...p, effect: "deny" } : p)) })
  letIn()
  assert.deepEqual(rules(), ["deny"])
  start()
  letIn()
  assert.equal(readJson(SETTINGS).policies, undefined, "no lock, no rule")
})
test("an address outside of this PC is no llama.cpp of ours", () => {
  start()
  save({ models: false })
  const file = readJson(SETTINGS)
  file.providers.llama.settings.baseURL = "https://example.com/v1"
  writeJson(SETTINGS, { ...file, policies: file.policies.filter((p) => p.resource !== "llama") })
  letIn()
  assert.ok(!readJson(SETTINGS).policies.some((p) => p.resource === "llama"))
})
test("an Ollama that is there but never answers stops nothing", async () => {
  const silent = net.createServer(() => {}) // takes the call and says nothing, like one whose window was clicked
  await new Promise((done) => silent.listen(0, "127.0.0.1", done))
  start()
  const all = readJson(SETTINGS)
  all.providers.ollama.settings.baseURL = `http://127.0.0.1:${silent.address().port}/v1`
  writeJson(SETTINGS, all)
  const before = Date.now()
  const [list, one] = await Promise.all([tags().catch((e) => e.code), show("qwen3.5:4b")])
  assert.deepEqual([list, one], ["NO_OLLAMA", {}])
  assert.ok(Date.now() - before < 8000)
  silent.close()
})
