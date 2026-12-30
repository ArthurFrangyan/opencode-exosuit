// What a model and its variants were like before somebody changed them, and how /models shows it.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { registerHooks } from "node:module"
import path from "node:path"
import test from "node:test"
import { home, project } from "./fake.mjs"

// OpenCode brings solid-js along, node does not have it. Without a screen every value is simply worked out again
const SOLID = "data:text/javascript," + encodeURIComponent("export const createMemo = (work) => work; export const createSignal = (value) => [() => value, (next) => (value = next)]")
registerHooks({ resolve: (name, from, next) => (name === "solid-js" ? { url: SOLID, shortCircuit: true } : next(name, from)) })

const folder = home()
const { config } = await import("../src/config.js")
const { saveFor, settings: guards } = await import("../src/guards/settings.js")
const { deleted, drafter } = await import("../src/models/draft.js")
const { followOriginal, forgetOriginal, originalOf } = await import("../src/models/originals.js")
const { read, write } = await import("../src/models/values.js")
const { variantValues } = await import("../src/setup/variants.js")
const { NEW } = await import("../src/setup/variant-view.js")

const M = "qwen3.5:4b"
const usual = () => ({ settings: { reasoningEffort: "none" }, body: { temperature: 0.7 }, limit: { context: 32768, output: 4096 }, variants: [{ id: "direct" }, { id: "creative", body: { temperature: 1 } }] })
const store = () => (forgetOriginal(M), project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: "http://127.0.0.1:1/v1" }, models: { [M]: usual() } } } }) }))
const names = () => JSON.parse(readFileSync(path.join(folder, "opencode", "opencode.json"), "utf8")).providers.ollama.models[M].variants.map((v) => v.id)
const save = async (id, more, name) => {
  const before = read(M, id)
  return write(M, id, before, { ...before, ...more }, name)
}

test("the first value is remembered, however often it is changed", async () => {
  store()
  await save("direct", { temperature: 0.9 })
  await save("direct", { temperature: 1.1, output: 6144, note: "mine" })
  assert.deepEqual(originalOf(M, "direct"), { temperature: 0.7, output: 4096 }, "a note has no original")
  assert.deepEqual(originalOf(M, "creative"), { output: 4096 }, "what belongs to the model counts for all of its variants")
  await save("direct", { temperature: 0.7 })
  assert.deepEqual(originalOf(M, "direct"), { output: 4096 }, "set back by hand is the original again")
  await save("creative", { output: 4096 })
  assert.equal(config().originals, undefined, "nothing changed, nothing kept")
})

test("a value that was not set before is not set in the original either", async () => {
  store()
  await save("direct", { top_p: 0.8 })
  assert.deepEqual(originalOf(M, "direct"), { top_p: undefined })
  assert.equal("top_p" in originalOf(M, "direct"), true)
})

test("saved as a new variant: it has the change, and the other one is the original again", async () => {
  store()
  await save("direct", { temperature: 1.1, cap: 500 })
  assert.equal(await save("direct", { temperature: 1.2 }, "My Stories"), "my-stories")
  assert.deepEqual([variantValues(M, "direct").temperature, variantValues(M, "my-stories").temperature, variantValues(M, "creative").temperature], [0.7, 1.2, 1])
  assert.deepEqual([guards(M, "my-stories").thinking, guards(M, "direct").thinking], [500, guards().thinking], "its limit goes along")
  assert.deepEqual([originalOf(M, "direct"), originalOf(M, "my-stories")], [{}, {}], "a new one is its own original")
  saveFor(M, "my-stories", { thinking: guards().thinking })
})

test("if a new variant can not be saved, the change of the other one is still there", async () => {
  store()
  await save("direct", { temperature: 1.1, cap: 500 })
  await assert.rejects(save("direct", { temperature: 0.7 }, "The same"), /same as "direct"/)
  assert.deepEqual([variantValues(M, "direct").temperature, guards(M, "direct").thinking, names()], [1.1, 500, ["direct", "creative"]])
  assert.deepEqual(originalOf(M, "direct"), { temperature: 0.7, cap: guards().thinking })
  saveFor(M, "direct", { thinking: guards().thinking })
})

test("a new variant does not get the limit of one that had its name", async () => {
  store()
  saveFor(M, "poems", { thinking: 500 })
  await save("direct", { temperature: 1.3 }, "poems")
  assert.equal(guards(M, "poems").thinking, guards().thinking)
})

test("the same model in the other program has the same originals", async () => {
  store()
  await save("direct", { temperature: 1.1 })
  followOriginal(M, "Qwen")
  assert.deepEqual(originalOf("Qwen", "direct"), { temperature: 0.7 })
  forgetOriginal(M)
  followOriginal(M, "Qwen")
  assert.equal(config().originals, undefined)
})

// The right side of /models, without a window
const row = { value: { providerID: "ollama", modelID: M } }
const LINES = [
  { key: "variant", name: "Variant" },
  { key: "thinking", of: ["thinking", "cap"], steps: ["none", 2000], get: (v) => v.thinking, set: (v, thinking, before, first) => ({ ...v, thinking, cap: thinking === first.thinking ? first.cap : 500 }), show: String },
  { key: "temperature", steps: [0.7, 0.9, 1.1], get: (v) => v.temperature, set: (v, temperature) => ({ ...v, temperature }), show: String },
  { key: "context", steps: [32, 48], get: (v) => v.context, set: (v, context) => ({ ...v, context }), show: String },
  { key: "note", writes: "note", get: (v) => v.note, set: (v, note) => ({ ...v, note }), show: String },
]
function side(chosen = "direct", start) {
  let at = chosen // a new one comes from the one it began with
  const draft = drafter({ start, row: () => row, chosen: () => at, taken: () => ["direct", "creative"], read: (_, id) => read(M, id === NEW ? chosen : id), origin: (_, id) => originalOf(M, id === NEW ? chosen : id), pages: () => () => LINES, learn: async () => {}, turn: () => {}, deeper: () => true })
  return { ...draft, choose: (id) => (at = id) }
}

test("one key shows the original and the own value again, saved or not", async () => {
  store()
  await save("direct", { temperature: 1.1 })
  const draft = side()
  draft.go("main", "temperature")
  assert.deepEqual([draft.turned(), draft.changed(), draft.own()], ["original", false, true], "changed on another day")
  draft.flip()
  assert.deepEqual([draft.now().temperature, draft.turned(), draft.own(), draft.changed()], [0.7, "mine", false, true])
  draft.flip()
  assert.deepEqual([draft.now().temperature, draft.turned(), draft.changed()], [1.1, "original", false])
  draft.go("main", "context")
  assert.equal(draft.turned(), undefined, "never changed: there is nothing to show")
  draft.write(48)
  assert.deepEqual([draft.turned(), draft.first().context], ["original", 32], "changed just now")
  draft.go("main", "note")
  draft.write("mine")
  assert.equal(draft.turned(), undefined)
})

test("thinking switched on, saved, and off again is the original, also without ctrl+r", async () => {
  store()
  const first = read(M, "direct")
  await save("direct", { thinking: "low", cap: 500 })
  const draft = side()
  draft.go("main", "thinking"), draft.write("none")
  assert.deepEqual(draft.now(), first)
  assert.deepEqual([draft.turned(), draft.own(), draft.changed()], [undefined, false, true], "it only has to be saved")
  await write(M, "direct", draft.before(), draft.now())
  assert.equal(config().originals, undefined, "nothing is left of the change")
})

test("only what is seen is saved, everything else goes on waiting", async () => {
  store()
  const draft = side()
  draft.go("main", "temperature"), draft.write(0.9)
  assert.deepEqual([draft.changed(), draft.varied(), draft.others()], [true, true, false])
  draft.choose("creative"), draft.write(1.1)
  assert.equal(draft.others(), true, "the other variant of the same model")
  const saved = []
  const { good, bad } = await draft.saveAll([row], () => "direct", (one, id, before, now) => (saved.push(id), write(M, id, before, now)), "creative")
  assert.deepEqual([saved, good.length, bad.length], [["creative"], 1, 0])
  assert.deepEqual([draft.changed(), draft.others()], [false, true])
  draft.choose("direct")
  assert.deepEqual([draft.now().temperature, draft.changed(), draft.others()], [0.9, true, false], "it still waits")
  draft.go("main", "context"), draft.write(48), draft.choose("creative")
  assert.deepEqual([draft.changed(), draft.varied()], [true, false], "the size belongs to the whole model")
})

test("on the line Variant it counts for everything of the variant, and for nothing else", async () => {
  store()
  const draft = side()
  draft.go("main", "temperature"), draft.write(0.9)
  draft.go("main", "context"), draft.write(48)
  draft.go("main", "variant"), draft.flip()
  assert.deepEqual([draft.now().temperature, draft.now().context], [0.7, 48])
  draft.flip()
  assert.deepEqual([draft.now().temperature, draft.now().context], [0.9, 48])
})

test("a new variant begins with what is seen, and has no original of its own", async () => {
  store()
  await save("direct", { context: 32, output: 6144, temperature: 0.9 })
  const draft = side()
  draft.go("main", "temperature"), draft.write(1.1)
  draft.copy("direct"), draft.choose(NEW)
  assert.deepEqual([draft.now().temperature, draft.first().temperature, draft.first().output, draft.own()], [1.1, 1.1, 4096, false])
  assert.equal(draft.turned(), undefined)
  draft.write(0.7)
  assert.deepEqual([draft.now().temperature, draft.first().temperature], [0.7, 0.7])
  draft.drop(row, NEW), draft.choose("direct")
  assert.equal(draft.now().temperature, 1.1, "the change of the other one is still there")
})

test("a new variant is saved together with everything else, also if no value was changed", async () => {
  store()
  const draft = side("creative")
  assert.equal(draft.waiting(), false)
  draft.copy("creative"), draft.choose(NEW), draft.setName("Poems")
  assert.deepEqual([draft.waiting(), draft.waits(row)], [true, true])
  const { good, bad } = await draft.saveAll([row], () => "creative", (_, id, before, now, name) => write(M, id === NEW ? "creative" : id, before, now, name))
  assert.deepEqual([good.length, bad, names(), draft.waiting()], [1, [], ["direct", "creative", "poems"], false])
  draft.copy("creative"), draft.drop(row, NEW)
  assert.equal(draft.waiting(), false, "given up again")
})

test("a change of a variant that is deleted does not wait any more, the others still do", () => {
  store()
  const draft = side("creative")
  draft.go("main", "temperature"), draft.write(1.3)
  draft.choose("direct"), draft.write(0.9)
  const left = deleted(draft.all(), row, "creative")
  assert.deepEqual(left["ollama/" + M].variants, { direct: { temperature: 0.9 } })
  assert.deepEqual(Object.keys(draft.all()["ollama/" + M].variants).sort(), ["creative", "direct"], "what was given in stays as it is")
  const again = side("direct", deleted(left, row, "direct"))
  assert.equal(again.waiting(), false, "nothing waits after the last one is gone")
  assert.deepEqual(deleted({}, row, "direct"), { ["ollama/" + M]: { variants: {} } }, "nothing was changed at all")
})

test("a model without a temperature gets back to having none, and a change can still become a variant of its own", async () => {
  const { [M]: one } = { [M]: usual() }
  delete one.body.temperature
  forgetOriginal(M)
  project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: "http://127.0.0.1:1/v1" }, models: { [M]: { ...one, variants: undefined } } } } }) })
  const body = () => JSON.parse(readFileSync(path.join(folder, "opencode", "opencode.json"), "utf8")).providers.ollama.models[M].body ?? {}
  await save("direct", { temperature: 0.9 })
  assert.equal(body().temperature, 0.9)
  await save("direct", { temperature: undefined })
  assert.deepEqual(["temperature" in body(), originalOf(M, "direct")], [false, {}], "the original again")
  await save("direct", { temperature: 0.9 })
  await save("direct", {}, "poems")
  assert.deepEqual(["temperature" in body(), variantValues(M, "poems").temperature, names().includes("poems")], [false, 0.9, true])
})
