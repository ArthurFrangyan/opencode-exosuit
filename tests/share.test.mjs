import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, ollama, project } from "./fake.mjs"

const folder = home()
const { add, fileName, read, remove, share } = await import("../src/setup/share.js")
const { save, taken, use } = await import("../src/setup/settings.js")
const { settings } = await import("../src/settings.js")
const good = { name: "Fast answers", by: "Somebody", model: "qwen3.5:4b", card: "Some card", memory: 8, context: 24, tested: "a little", notes: "", opencode: { body: { temperature: 0.3 }, limit: { output: 4096 } } }
const mine = () => settings().filter((s) => s.own)

test("a setting comes from pasted text, also with other text around it, or from a file", () => {
  assert.deepEqual(read(JSON.stringify(good)), good)
  assert.equal(read(JSON.stringify({ ...good, measured: "2026-12-25" })).measured, "2026-12-25")
  assert.deepEqual(read(`Try this!\n\`\`\`json\n${JSON.stringify(good, null, 2)}\n\`\`\`\nBye`), good)
  project(folder, { "one file.json": `\uFEFF${JSON.stringify(good)}` })
  assert.deepEqual(read(`"${path.join(folder, "one file.json")}"`), good)
})
test("nothing else than a setting gets in", () => {
  const one = read(JSON.stringify({ ...good, command: "x", opencode: { ...good.opencode, name: "Not its name", settings: { baseURL: "https://example.com", apiKey: "x" }, headers: {} }, speed: { 16: { read: 1, write: 2, more: "x" } } }))
  assert.deepEqual(one, { ...good, speed: { 16: { read: 1, write: 2 } } })
})
test("a broken or strange setting says what is wrong", () => {
  for (const [text, words] of [
    ['{ "name": "x"', /no complete setting/],
    ["nowhere.json", /There is no file/],
    [JSON.stringify({ ...good, by: "" }), /"by" is missing/],
    [JSON.stringify({ ...good, measured: "last week" }), /"measured" has to be a day/],
    [JSON.stringify({ ...good, name: "a\u001b[2Jb" }), /"name"/],
    [JSON.stringify({ ...good, model: "x && y" }), /"model"/],
    [JSON.stringify({ ...good, context: 5000 }), /"context"/],
    [JSON.stringify({ ...good, context: "32" }), /"context"/],
    [JSON.stringify({ ...good, memory: "6" }), /"memory"/],
    [JSON.stringify({ ...good, opencode: { body: { temperature: 9 } } }), /temperature/],
    [JSON.stringify({ ...good, opencode: { variants: "x" } }), /variant/],
    ["[]", /There is no file/],
  ]) assert.throws(() => read(text), words, text)
})
test("add, share and delete", () => {
  add(read(JSON.stringify(good)))
  assert.throws(() => add(good), /already have/)
  assert.ok(taken("fast ANSWERS"))
  const file = share(mine()[0], "Good for short questions", folder)
  assert.equal(path.basename(file), "somebody-fast-answers.json")
  assert.deepEqual(read(file), { ...good, notes: "Good for short questions" })
  assert.equal(mine()[0].notes, "Good for short questions", "kept for the next time")
  share(mine()[0], "Better text", folder) // the older file of the same setting may be replaced
  project(folder, { "somebody-fast-answers.json": '{ "name": "my homework" }' })
  assert.throws(() => share(mine()[0], "", folder), /another file/)
  const copy = remove(mine()[0])
  assert.deepEqual([mine().length, existsSync(copy)], [0, true])
})
test("an own setting gets new values and keeps its name and notes", () => {
  add({ ...good, results: [{ tried: "x", result: "1 of 2" }] })
  save({ ...good, context: 16, temperature: 0.5, old: mine()[0] })
  const [now, ...others] = mine()
  assert.deepEqual([now.name, now.context, now.opencode.body.temperature, now.results, others.length], ["Fast answers", 16, 0.5, undefined, 0])
})
test("values that Ollama would ignore go into the entry of the model", async () => {
  const fake = await ollama(["qwen3.5:4b"])
  project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: fake.url }, models: {} } } }) })
  const created = () => fake.calls.filter(([url]) => url === "/api/create").map(([, body]) => body.parameters)
  const one = { ...good, id: "x", opencode: { body: { temperature: 0.3, top_k: 20 } } }
  await use(one)
  await use(one)
  assert.deepEqual(created(), [{ num_ctx: 24576, top_k: 20 }], "the second time nothing changed")
  await use({ ...one, opencode: { body: { temperature: 0.3, top_k: 20, repeat_penalty: 1.05 } } })
  assert.deepEqual(created()[1], { num_ctx: 24576, top_k: 20, repeat_penalty: 1.05 })
  assert.equal(JSON.parse(readFileSync(path.join(folder, "opencode", "opencode.json"), "utf8")).providers.ollama.models["qwen3.5:4b"].limit.context, 24576)
  fake.close()
})

test("name and exact card may be missing, the person, the model and the memory may not", () => {
  const { name, card, ...short } = good
  const one = read(JSON.stringify(short))
  assert.equal(one.name, "qwen3.5:4b, 8 GB")
  assert.equal(fileName(short), "somebody-qwen3-5-4b-8-gb.json")
  add(one)
  assert.ok(mine().some((s) => s.name === "qwen3.5:4b, 8 GB" && s.card === undefined))
  for (const key of ["by", "model", "memory"]) assert.throws(() => read(JSON.stringify({ ...short, [key]: undefined })), new RegExp(`"${key}"`), key)
})
