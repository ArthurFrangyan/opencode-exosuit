import assert from "node:assert/strict"
import { copyFileSync, linkSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { gguf, home, ollama, project } from "./fake.mjs"

const folder = home()
const file = (name) => path.join(folder, name)
const text = gguf({ "general.architecture": "qwen35", "qwen35.context_length": 262144, "general.name": "Qwen" })
// As on a real PC: one file with two names, and one that is only the same inside
writeFileSync(file("Good-4B-Q4_K_M.gguf"), text)
linkSync(file("Good-4B-Q4_K_M.gguf"), file("sha256-aaa"))
writeFileSync(file("Alone-3B-Q4_K_M.gguf"), text)
copyFileSync(file("Alone-3B-Q4_K_M.gguf"), file("sha256-bbb"))
const shows = { "good:4b": "sha256-aaa", "good:4b-48k": "sha256-aaa", "alone:3b": "sha256-bbb", "other:7b": "sha256-ccc" }
const sizes = {}
const fake = await ollama(Object.keys(shows), (url, body) => {
  if (url === "/api/create") return void (sizes[body.model] = body.parameters.num_ctx)
  if (url !== "/api/show") return
  const k = sizes[body.model]
  return { modelfile: `# a line\nFROM ${file(shows[body.model] ?? "sha256-aaa")}\nTEMPLATE x`, parameters: body.model === "good:4b-48k" ? "num_ctx 49152" : "", capabilities: ["completion", "tools", "thinking"], model_info: { "qwen35.context_length": 262144 }, ...(k && { serving_context_length: k }) }
})
const INI = file("llama.ini")
writeFileSync(INI, ["Good-4B-Q4_K_M", "Alone-3B-Q4_K_M"].map((id) => `[${id}]\nmodel = ${file(`${id}.gguf`)}\nc = 32768\n`).join("\n"))
const mine = { limit: { context: 32768, output: 5000 }, body: { temperature: 0.7, top_k: 20 }, settings: { reasoningEffort: "none" }, variants: [{ id: "thoughtful", settings: { reasoningEffort: "low" } }, { id: "my own", body: { temperature: 1 } }] }
const START = { policies: [{ action: "provider.use", resource: "*", effect: "deny" }, { action: "provider.use", resource: "llama", effect: "allow" }], providers: { llama: { settings: { baseURL: "http://127.0.0.1:1/v1", apiKey: "x" }, models: { "Good-4B-Q4_K_M": mine, "Alone-3B-Q4_K_M": { limit: mine.limit } } } } }
const begin = () => project(folder, { "opencode/opencode.json": JSON.stringify(START), "home/exosuit.json": JSON.stringify({ llama: { program: file("nobody.exe"), settings: INI } }) })
begin()

// An Ollama that is only used for this one model has no address in the settings yet, so the usual one is asked
const real = globalThis.fetch
globalThis.fetch = (url, options) => real(String(url).replace("http://127.0.0.1:11434", fake.url.slice(0, -3)), options)

const { homeOf, pairsOf, run, running, runsLine, twinOf } = await import("../src/models/runs.js")
const { look } = await import("../src/models/facts.js")
const { look: lookLlama } = await import("../src/models/llama.js")
const { rows } = await import("../src/models/list.js")
const { keepNote } = await import("../src/models/values.js")
const { nameOf } = await import("../src/models/title.js")
const { noteOf } = await import("../src/models/files.js")
const { saveFor, settings: guards } = await import("../src/guards/settings.js")
const read = (name) => JSON.parse(readFileSync(file(name), "utf8"))
const [L, O] = [{ providerID: "llama", modelID: "Good-4B-Q4_K_M" }, { providerID: "ollama", modelID: "good:4b" }]

test("a pair is one file with two names, not a copy and not a size of another model", async () => {
  const pairs = pairsOf(await lookLlama(), await look())
  assert.deepEqual(pairs, { "Good-4B-Q4_K_M": "good:4b" })
  assert.deepEqual(pairsOf(await lookLlama(), undefined), {}, "as long as Ollama does not answer nobody knows")
  assert.deepEqual([twinOf(pairs, L), twinOf(pairs, O)], [O, L])
  assert.equal(twinOf(pairs, { providerID: "llama", modelID: "Alone-3B-Q4_K_M" }), undefined)
  assert.equal(twinOf(pairs, { providerID: "openai", modelID: "good:4b" }), undefined)
  assert.deepEqual([homeOf(pairs, {}, O), homeOf(pairs, {}, L), homeOf(pairs, { [L.modelID]: "ollama" }, L), homeOf(pairs, {}, undefined)], [L, L, O, undefined])
})

test("the list shows it once, in the group of its program", () => {
  const models = [["llama", L.modelID], ["llama", "Alone-3B-Q4_K_M"], ["ollama", "good:4b"], ["ollama", "alone:3b"]].map(([providerID, id]) => ({ providerID, id, name: id }))
  const list = (more) => rows({ models, providers: [], favorites: [O], recent: [], facts: {}, pairs: { [L.modelID]: "good:4b" }, ...more }).map((r) => `${r.group}: ${r.value.modelID}${r.star ? " *" : ""}`)
  assert.deepEqual(list(), ["llama.cpp: Good-4B-Q4_K_M *", "llama.cpp: Alone-3B-Q4_K_M", "Ollama: alone:3b"])
  assert.deepEqual(list({ on: { [L.modelID]: "ollama" } }), ["llama.cpp: Alone-3B-Q4_K_M", "Ollama: good:4b *", "Ollama: alone:3b"])
  assert.deepEqual(list({ recent: [O, L] }).slice(0, 2), ["Recent: Good-4B-Q4_K_M *", "llama.cpp: Alone-3B-Q4_K_M"], "both were used, it is one model")
  const early = rows({ models: models.slice(0, 2), providers: [], favorites: [], recent: [], pairs: { [L.modelID]: "good:4b" }, on: { [L.modelID]: "ollama" } })
  assert.equal(early[1].value.modelID, L.modelID, "OpenCode does not know the other one yet: it does not disappear")
})

test("the line says why there is nothing to choose", () => {
  const says = (change) => runsLine({ value: L, twin: undefined, awake: true, ...change }).notes("llama")[0]
  assert.equal(says({}), "Ollama does not have this model.")
  assert.match(says({ awake: false }), /^Ollama is not running/)
  assert.equal(says({ value: O }), "llama.cpp does not have this model.")
  assert.equal(runsLine({ value: L, twin: undefined }).steps, undefined)
})

test("to Ollama and back: the settings go along, and nothing else of Ollama appears", async () => {
  begin()
  const pairs = pairsOf(await lookLlama(), await look())
  keepNote(L.modelID, "for stories")
  saveFor(L.modelID, "thoughtful", { thinking: 3000, steps: false })
  await run(pairs, L, "ollama")
  const { providers, policies } = read("opencode/opencode.json")
  const there = providers.ollama.models["good:4b"]
  assert.deepEqual([there.body, there.settings, there.variants, there.limit, there.modelID], [mine.body, mine.settings, mine.variants, mine.limit, "good:4b-32k"])
  assert.deepEqual([nameOf("good:4b"), nameOf(L.modelID), nameOf("alone:3b")], ["Good-4B Q4_K_M", "Good-4B Q4_K_M", "alone:3b"], "the same name in both")
  assert.deepEqual(["alone:3b", "other:7b", "good:4b-48k", "good:4b-32k"].map((id) => providers.ollama.models[id]?.disabled), [true, true, true, true])
  assert.equal(providers.ollama.name, "Ollama")
  assert.deepEqual(policies.at(-1), { action: "provider.use", resource: "ollama", effect: "allow" }, "the lock for online services lets it in")
  assert.deepEqual(running(), { [L.modelID]: "ollama" })
  assert.equal(noteOf("good:4b"), "for stories")
  assert.deepEqual([guards("good:4b", "thoughtful").thinking, guards("good:4b").steps], [3000, false])
  assert.deepEqual(pairsOf(await lookLlama(), undefined), { [L.modelID]: "good:4b" }, "Ollama is off now, but the pair is known")

  const now = read("opencode/opencode.json")
  Object.assign(now.providers.ollama.models["good:4b"], { body: { temperature: 0.3, keep_alive: -1 }, limit: { context: 65536, output: 4096 } })
  writeFileSync(file("opencode/opencode.json"), JSON.stringify(now))
  await run(pairs, O, "llama")
  const back = read("opencode/opencode.json").providers.llama.models[L.modelID]
  assert.deepEqual([back.body, back.limit, back.modelID], [{ temperature: 0.3 }, { context: 65536, output: 4096 }, undefined], "how long it stays loaded belongs to Ollama")
  assert.match(readFileSync(INI, "utf8"), /Good-4B-Q4_K_M\.gguf\nc = 65536/)
  assert.deepEqual(running(), { [L.modelID]: "llama" })
})

test("if Ollama does not take it, the model goes on running where it was", async () => {
  begin()
  const pairs = { [L.modelID]: "good:4b" }
  globalThis.fetch = async (url, options) => (String(url).includes("/api/create") ? new Response("no", { status: 500 }) : real(String(url).replace("http://127.0.0.1:11434", fake.url.slice(0, -3)), options))
  await assert.rejects(run(pairs, L, "ollama"), /Ollama said: no/)
  assert.deepEqual(homeOf(pairs, running(), L), L)
  fake.close()
})
