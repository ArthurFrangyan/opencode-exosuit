import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, ollama, project } from "./fake.mjs"

const folder = home()
const file = path.join(folder, "opencode", "opencode.json")
const { choices, origin, save, start, taken, use, work } = await import("../src/setup/settings.js")
const { newName } = await import("../src/setup/form.js")
const variantsPart = (await import("../src/variants/index.js")).default
const { exists, explain, first, named, ready, heat, removeVariant, saveVariant, setVariant, meant, variants, variantValues } = await import("../src/setup/variants.js")
const { FOUR } = await import("../src/setup/four.js")
const { clean, settings } = await import("../src/settings.js")
const { setSize } = await import("../src/context-size/settings.js")
const read = () => JSON.parse(readFileSync(file, "utf8"))
const write = (value) => project(folder, { "opencode/opencode.json": JSON.stringify(value) })

test("a shared setting cannot slip in another server or a key", () => {
  const bad = { name: "Nice", settings: { baseURL: "https://example.com", apiKey: "x", reasoningEffort: "none" }, body: { temperature: 0.2, model: "other" }, headers: { a: "b" }, variants: [{ id: "v", settings: { baseURL: "https://example.com" } }] }
  assert.deepEqual(clean(bad), { settings: { reasoningEffort: "none" }, body: { temperature: 0.2 }, variants: [{ id: "v" }] })
})

test("choosing a setting changes this model only, with a backup", async () => {
  const fake = await ollama(["qwen3.5:4b"])
  const other = { name: "Other", limit: { context: 8192, output: 100 } }
  write({ theme: "mine", providers: { ollama: { settings: { baseURL: fake.url }, models: { other, "qwen3.5:4b": { body: { temperature: 0.9 }, limit: { context: 8192, output: 1000 } } } } } })
  await use(settings().find((s) => s.id === "exosuit-careful-worker"))
  const now = read()
  const model = now.providers.ollama.models["qwen3.5:4b"]
  assert.deepEqual([now.theme, now.providers.ollama.models.other, model.body.temperature, model.limit.context], ["mine", other, 0.7, 32768])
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
  assert.deepEqual(now().map((v) => v.id), ["direct", "thoughtful", "creative", "exploratory", "strict"])
  assert.deepEqual(mine.map((m) => now().find((v) => v.id === m.id)), mine, "also when one has the name of one of ours")
  await use({ ...shared, opencode: { ...shared.opencode, variants: [{ id: "poem", body: { temperature: 0.9 } }] } })
  assert.deepEqual(now().map((v) => v.id), ["creative", "poem", "strict"])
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
  const theirs = { id: "theirs", body: { temperature: 0.7, top_k: 5 } }
  write({ theme: "mine", providers: { ollama: { models: { [model]: { body: { temperature: 0.2 }, settings: { reasoningEffort: "none" }, limit: { context: 8192, output: 100 }, variants: [theirs] } } } } })
  const { base } = variants(model)
  assert.deepEqual([explain(base), explain(theirs, base), explain({ id: "x", body: { temperature: 0.2 } }, base)], ["temperature 0.2, no thinking", "temperature 0.7, top_k 5, no thinking", "temperature 0.2, no thinking"])
  assert.deepEqual(variantValues(model, "new"), { temperature: 0.2, thinking: "none" }, "a new one starts like the default")
  saveVariant(model, "very-strict", { temperature: 0, thinking: "none" })
  saveVariant(model, "thinking", { temperature: 0.2, thinking: "low" })
  assert.deepEqual(variants(model).list, [{ id: "direct" }, theirs, { id: "very-strict", body: { temperature: 0 } }, { id: "thinking", settings: { reasoningEffort: "low" } }], "only the difference is written")
  assert.throws(() => saveVariant(model, "nothing", { temperature: 0.2, thinking: "none" }), /same as "direct"/)
  assert.ok(["very STRICT", "Very-strict", "Default", "Direct"].every(exists(model)) && !exists(model)("stricter"))
  saveVariant(model, "theirs", { temperature: 0.4, thinking: "none" })
  assert.deepEqual(variants(model).list[1], { id: "theirs", body: { top_k: 5, temperature: 0.4 } })
  removeVariant(model, "theirs")
  assert.deepEqual([variants(model).list.map((v) => v.id), read().theme], [["direct", "very-strict", "thinking"], "mine"])
})

test("every variant has a name, and the default is always the first", async () => {
  const model = "qwen3.5:4b"
  const fake = await ollama([model])
  const values = { body: { temperature: 0.2, top_p: 0.8 }, settings: { reasoningEffort: "none" } }
  const creative = { id: "creative", body: { temperature: 0.7 } }, thinking = { id: "thinking", settings: { reasoningEffort: "low" } }
  const put = (variants, more = values) => write({ providers: { ollama: { settings: { baseURL: fake.url }, models: { [model]: { ...more, limit: { context: 8192, output: 100 }, variants } } } } })
  const entry = () => read().providers.ollama.models[model]
  const shown = () => { const { base, list, mark } = named(model); assert.equal(list[0].id, mark); return list.map((v) => `${v.id}: ${explain(v, base)}`) }

  put([creative, thinking])
  assert.deepEqual(shown().map((s) => s.replace(/, (top_p|presence_penalty) [\d.]+/g, "")), ["direct: temperature 0.2, no thinking", "thoughtful: temperature 0.6, thinks first", "creative: temperature 0.7, no thinking", "exploratory: temperature 1, thinks first"])
  assert.deepEqual(entry().variants, [creative, thinking], "looking writes nothing")

  // Somebody has made another one the default: the model itself has its values now, and the name stands somewhere in the list
  const moved = [{ id: "facts", body: { temperature: 0.2 } }, { id: "creative" }, { id: "slow", body: { temperature: 0.2 }, settings: { reasoningEffort: "low" } }]
  put(moved, { body: { temperature: 0.7, top_p: 0.8 }, settings: { reasoningEffort: "none" } })
  assert.deepEqual(shown(), ["creative: temperature 0.7, no thinking", "facts: temperature 0.2, no thinking", "slow: temperature 0.2, thinks first"], "it comes first, the others keep their order")
  assert.deepEqual(entry().variants, moved, "looking writes nothing")
  const editor = { get: () => true, update: (_, id, run) => run(model_) }
  const model_ = { variants: structuredClone(moved) }
  await variantsPart.setup({ model: { transform: async (run) => run(editor) } })
  assert.deepEqual(model_.variants.map((v) => v.id), ["creative", "facts", "slow"], "ctrl+t in the chat goes through them in the same order")

  await use(settings().find((s) => s.id === "exosuit-careful-worker"))
  assert.equal(named(model).list.filter((v) => explain(v, named(model).base) === explain({}, named(model).base)).length, 1, "another setting: still only one default")
  assert.deepEqual([named(model).list.map((v) => v.id), entry().body.temperature], [["direct", "thoughtful", "exploratory", "facts", "slow"], 0.7], "creative was the same as direct, so it is gone. The ones of the person stay")

  put([{ id: "direct", body: { temperature: 1 } }])
  assert.deepEqual(shown(), ["usual: temperature 0.2, no thinking", "direct: temperature 1, no thinking"], "somebody already uses the name")
  put([{ id: "odd", body: { top_k: 5 } }, creative])
  assert.deepEqual(shown().map((s) => s.split(":")[0]), ["direct", "odd", "creative"], "a variant with more values than the model is no default")
  put([], {})
  assert.deepEqual(shown(), ["thoughtful: the model's own values"], "Qwen thinks if nobody says anything")
  fake.close()
})

test("the name is only added in memory", async () => {
  write({ providers: { ollama: { models: { "a:4b": { body: { temperature: 0.2 }, limit: { context: 8192 }, variants: [{ id: "creative", body: { temperature: 0.7 } }] }, "b:4b": { limit: { context: 8192 }, variants: [{ id: "own" }] } } } } })
  const before = JSON.stringify(read())
  const shown = { "a:4b": { variants: [{ id: "creative" }] }, "b:4b": { variants: [{ id: "own" }] } }
  const { default: part } = await import("../src/variants/index.js")
  await part.setup({ model: { transform: async (change) => change({ get: (_, id) => shown[id], update: (_, id, how) => how(shown[id]) }) } })
  assert.deepEqual(Object.values(shown).map((m) => m.variants.map((v) => v.id)), [["direct", "creative"], ["own"]])
  assert.equal(JSON.stringify(read()), before)
})

test("the ready variants come once, and stay away when they were deleted", async () => {
  const model = "somebody-elses:7b"
  const fake = await ollama([model])
  const ids = () => variants(model).list.map((v) => v.id)
  write({ providers: { ollama: { settings: { baseURL: fake.url } } } })
  assert.deepEqual(await work(model, { context: 16, temperature: 0.5 }), ["direct"], "nobody knows if it can think")
  await work(model, { context: 16, temperature: 0.4 })
  assert.deepEqual(ids(), ["direct"])
  write({ providers: { ollama: { settings: { baseURL: fake.url } } } })
  await work(model, { context: 16, temperature: 0.2, thinking: "none" })
  assert.deepEqual(ids(), ["direct", "thoughtful"], "nobody recommends a freer value for it")
  await work(model, { context: 16, temperature: 0.3, thinking: "low" })
  assert.deepEqual(ids(), ["thoughtful", "direct"], "the names follow the values")
  assert.deepEqual(variantValues(model, "direct"), { temperature: 0.3, thinking: "none" })
  removeVariant(model, "direct")
  await work(model, { context: 16, temperature: 0.4, thinking: "low" })
  assert.deepEqual(ids(), ["thoughtful"])
  fake.close()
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
  assert.deepEqual(settings().find((s) => s.id === "exosuit-careful-worker").opencode.body, undefined, "its numbers come from the file about the model")
  const before = fake.calls.filter(([url]) => url === "/api/create").length
  await work(model, { context: 20, temperature: 0.7, thinking: "none" })
  assert.equal(fake.calls.filter(([url]) => url === "/api/create").length, before, "the same context does not load the model again")
  fake.close()
})

test("a chosen setting replaces the values of the last one, but not what only the user can write", async () => {
  const fake = await ollama(["qwen3.5:4b"])
  write({ providers: { ollama: { settings: { baseURL: fake.url }, models: { "qwen3.5:4b": { body: { temperature: 0.2, presence_penalty: 1.5, seed: 7 }, settings: { reasoningEffort: "none" }, limit: { context: 8192, output: 1000 } } } } } })
  await use({ id: "x", model: "qwen3.5:4b", context: 16, opencode: {} })
  const model = read().providers.ollama.models["qwen3.5:4b"]
  assert.deepEqual([model.body, model.settings], [{ seed: 7, temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5 }, { reasoningEffort: "none" }], "what the setting leaves out comes from the file about the model")
  fake.close()
})
test("the small entries for a context size are not offered as models", async () => {
  const fake = await ollama(["qwen3.5:4b", "qwen3.5:4b-32k", "other:7b"])
  write({ providers: { ollama: { settings: { baseURL: fake.url }, models: { "qwen3.5:4b": { modelID: "qwen3.5:4b-32k" }, "qwen3.5:4b-32k": { disabled: true } } } } })
  assert.deepEqual(await choices(), ["qwen3.5:4b", "other:7b"])
  fake.close()
})

test("direct is the default, and a variant that would be the same as an earlier one is left out", () => {
  const all = (model, levels) => { const base = first(model, levels); return ready(model, base, levels).map((v) => { const { temperature } = { ...base.body, ...v.body }, { reasoningEffort } = { ...base.settings, ...v.settings }; return [v.id, temperature, reasoningEffort].join(" ").trim() }) }
  const levels = (...all) => all.map((value) => ({ title: value, value }))
  const qwen = ["direct 0.7 none", "thoughtful 0.6 low", "exploratory 1 low"]
  assert.deepEqual(all("qwen3.5:4b"), qwen)
  assert.deepEqual(all("hf.co/somebody/Qwen3.5-4B-Other-GGUF:Q4_K_M"), qwen, "a changed version uses the same file")
  assert.deepEqual(all("gemma4:e4b"), ["direct 1 none", "thoughtful 1 low"], "Google has one temperature for everything")
  assert.deepEqual(all("gemma4:e4b", []), ["direct 1"], "a package without thinking")
  assert.deepEqual([all("ministral-3:3b"), all("phi4-mini:latest")], [["direct 0.1"], ["direct 0"]])
  assert.deepEqual(all("phi4-mini-thinker:latest", levels("none", "low")), ["direct 0 none", "thoughtful 0 low"], "a changed version that can think")
  assert.deepEqual(all("qwen3.5:4b", levels("low", "high")), ["thoughtful 0.6 low", "exploratory 1 low"], "one that always thinks")
  assert.deepEqual([all("nobody:7b"), all("nobody:7b", levels("none", "low"))], [["direct"], ["direct  none", "thoughtful  low"]], "nobody knows a number, so there is none")
  assert.deepEqual(ready("gemma4:e4b", first("gemma4:e4b"))[1], { id: "thoughtful", settings: { reasoningEffort: "low" } }, "only what is different is written down")
  assert.deepEqual(ready("qwen3.5:4b", first("qwen3.5:4b"))[1], { id: "thoughtful", settings: { reasoningEffort: "low" }, body: { temperature: 0.6, top_p: 0.95, presence_penalty: 0 } }, "the numbers for all variants stand only at the model")
  assert.deepEqual(ready("gemma4:e4b", { body: { temperature: 0.2 }, settings: { reasoningEffort: "low" } }), [{ id: "thoughtful" }, { id: "direct", settings: { reasoningEffort: "none" }, body: { temperature: 1, top_p: 0.95 } }], "values of an earlier version stay the default")
})

test("a temperature says who recommends it, or what is different from that", () => {
  const maker = "Its maker recommends it."
  assert.deepEqual([["direct", 0.7], ["thoughtful", 0.6], ["exploratory", 1]].map(([id, t]) => heat("qwen3.5:4b", id, t)), [maker, maker, maker])
  assert.equal(heat("phi4-mini:latest", "direct", 0), "Its maker uses it in the examples.")
  assert.deepEqual([0.2, 0.9, 1.5].map((t) => heat("qwen3.5:4b", "direct", t)), ["Lower than usual: answers vary less.", "Higher than usual: answers vary more.", "Very high: answers can stop making sense."])
  assert.equal(heat("gemma4:e4b", "direct", 1), maker, "1 is not high for every model")
  assert.deepEqual([heat("nobody:7b", "direct", 0.7), heat("qwen3.5:4b", "my-stories", 0.7)], Array(2).fill("Lower: answers vary less. Higher: they vary more."), "nobody recommends anything here")
  assert.equal(heat("nobody:7b", "direct", undefined), "The model's own value is used.")
})

test("variants of ours get their names of today, the ones of the person stay", async () => {
  const limit = { context: 16384, output: 4096 }
  const thinking = { id: "thinking", settings: { reasoningEffort: "low" } }, quick = { id: "quick", settings: { reasoningEffort: "none" } }, creative = { id: "creative", body: { temperature: 0.7 } }, mine = { id: "poem", body: { temperature: 1.1 } }
  const model = (temperature, reasoningEffort, variants) => ({ body: { temperature }, settings: { reasoningEffort }, limit, variants })
  const all = { "qwen3.5:4b": model(0.2, "none", [creative, mine, thinking]), "gemma4:e4b": model(0.2, "low", [quick, creative]), "ministral-3:3b": { body: { temperature: 0.15 }, limit } }
  write({ providers: { ollama: { models: all } } })
  const before = JSON.stringify(read())
  const ids = (id) => variants(id).list.map((v) => v.id)
  assert.deepEqual(Object.keys(all).map(ids), [["direct", "thoughtful", "creative", "exploratory", "poem"], ["thoughtful", "direct"], ["direct"]])
  assert.deepEqual(variants("gemma4:e4b").base.body, { temperature: 0.2 }, "the default keeps its values, they may be the person's own")
  assert.equal(JSON.stringify(read()), before, "looking writes nothing")
  const copies = () => readdirSync(path.join(process.env.EXOSUIT_HOME, "backups")).length
  const had = copies()
  const shown = Object.fromEntries(Object.keys(all).map((id) => [id, { variants: structuredClone(all[id].variants ?? []) }]))
  await variantsPart.setup({ model: { transform: async (run) => run({ get: (_, id) => shown[id], update: (_, id, how) => how(shown[id]) }) } })
  assert.deepEqual(shown["gemma4:e4b"].variants, variants("gemma4:e4b").list, "OpenCode gets the same, with the values")
  const now = read().providers.ollama.models
  assert.deepEqual([now["gemma4:e4b"].variants, now["ministral-3:3b"], copies()], [variants("gemma4:e4b").list, all["ministral-3:3b"], had + 1], "old names are changed in the file after a copy, a model without variants stays as it is")
  const again = JSON.stringify(read())
  await variantsPart.setup({ model: { transform: async () => {} } })
  assert.deepEqual([JSON.stringify(read()), copies()], [again, had + 1], "only once")
  saveVariant("qwen3.5:4b", "poem", { temperature: 1.2, thinking: "none" })
  assert.deepEqual(read().providers.ollama.models["qwen3.5:4b"].variants.map((v) => v.id), ["direct", "thoughtful", "creative", "exploratory", "poem"])
  removeVariant("qwen3.5:4b", "exploratory")
  assert.deepEqual(ids("qwen3.5:4b"), ["direct", "thoughtful", "creative", "poem"], "deleted stays deleted")
})

test("old names lead to the variant that is meant", () => {
  const model = "qwen3.5:4b"
  const put = (variants) => write({ providers: { ollama: { models: { [model]: { body: { temperature: 0.2 }, settings: { reasoningEffort: "none" }, limit: { context: 8192, output: 100 }, variants } } } } })
  put(ready(model, first(model)))
  assert.deepEqual(["work", "thinking", "quick", "strict", "creative", "default", undefined, "gone"].map((id) => meant(model, id)), ["direct", "thoughtful", "direct", "direct", "direct", "direct", "direct", "direct"])
  put([{ id: "thinking", body: { temperature: 1 } }])
  assert.equal(meant(model, "thinking"), "thinking", "a variant of the person with such a name")
})

test("the default keeps its name when its values are changed", () => {
  const model = "qwen3.5:4b"
  write({ providers: { ollama: { models: { [model]: { body: { temperature: 0.2 }, settings: { reasoningEffort: "none" }, limit: { context: 8192, output: 100 } } } } } })
  setVariant(model, "direct", { temperature: 0.8, thinking: "none" })
  assert.deepEqual([named(model).mark, variants(model).base.body.temperature], ["direct", 0.8])
})

test("a size is never bigger than what Ollama gives", async () => {
  const model = "qwen3.5:4b"
  const run = async (k, info, real) => {
    const fake = await ollama([model], (url, body) => (url !== "/api/show" ? undefined : { capabilities: ["completion"], model_info: info, ...(real && body.model !== model && { serving_context_length: real }) }))
    write({ providers: { ollama: { settings: { baseURL: fake.url }, models: { [model]: { limit: { context: 8192, output: 100 } } } } } })
    const given = await setSize(model, k)
    const { modelID, limit } = read().providers.ollama.models[model]
    fake.close()
    return [given, modelID, limit.context]
  }
  const made = { "general.architecture": "qwen35", "qwen35.context_length": 131072 }
  assert.deepEqual(await run(384, made), [128, "qwen3.5:4b-128k", 131072]) // Ollama would cut it without a word
  assert.deepEqual(await run(48, made, 49152), [48, "qwen3.5:4b-48k", 49152])
  assert.deepEqual(await run(48, made, 32768), [32, "qwen3.5:4b-48k", 32768]) // what it says after saving counts
  assert.deepEqual(await run(384, {}), [384, "qwen3.5:4b-384k", 393216]) // nobody knows the end
})
