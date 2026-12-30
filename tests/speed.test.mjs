// The line "Speed" of /models, and measuring one size: the person decides when, and can do it again.
import assert from "node:assert/strict"
import test from "node:test"
import { home, ollama, project } from "./fake.mjs"

const folder = home()
const { readJson } = await import("../src/home.js")
const { measure, today } = await import("../src/measure.js")
const { MINE, numbers } = await import("../src/settings.js")
const { pages } = await import("../src/models/pages.js")
const { speedNotes, speeds, speedTexts } = await import("../src/models/speed.js")
const { written } = await import("../src/models/right.js")

const DAY = "2026-12-25"
const sizes = { 32: { total: 3.5, over: 0, read: 1410, write: 54 }, 48: { total: 4.5, over: 1, read: 1244, write: 28 } }
const mine = (more) => project(folder, { "home/my-card.json": JSON.stringify({ models: { "a:4b": sizes }, ...more }) })
const ANSWER = { prompt_eval_count: 1000, prompt_eval_duration: 1e9, eval_count: 31, eval_duration: 1e9 }
const machine = (answer = () => ANSWER) => ollama([], (url, body) => (url === "/api/version" ? { version: "1.0" } : url === "/api/ps" ? { models: [{ name: "a:4b", size: 4.5e9, size_vram: 3.5e9 }] } : url === "/api/chat" ? answer(body) : undefined))

test("the line says what was measured with this context, and when", () => {
  mine({ dates: { "a:4b": DAY } })
  const known = speeds("a:4b")
  assert.deepEqual([32, 48, 40].map((k) => speedTexts(known, undefined, k)[0]), [`54 tokens/s · ${DAY}`, `28 tokens/s · ${DAY}`, "not measured yet"])
  assert.match(speedNotes(known, undefined, 40).join(" "), /^With 32k it writes 54 tokens a second\. Measuring takes/)
  assert.equal(speedTexts(speeds("never:1b"), undefined, 32)[0], "not measured yet")
  mine()
  assert.equal(speedTexts(speeds("a:4b"), undefined, 48)[0], "28 tokens/s", "an earlier version did not write the day down, so none is made up")
})
test("while it is measured, afterwards, and for another context", () => {
  mine({ dates: { "a:4b": DAY } })
  const known = speeds("a:4b")
  assert.deepEqual(speedTexts(known, { k: 48, seconds: 12 }, 48), ["measuring … 12 s"])
  assert.equal(speedTexts(known, { k: 48, seconds: 12 }, 32)[0], `54 tokens/s · ${DAY}`)
  assert.equal(speedTexts({ sizes: { 48: { write: 31, day: today() } } }, { k: 48, was: 28, done: true }, 48)[0], "31 tokens/s · today  was 28")
  assert.match(speedNotes(known, { k: 48, was: 28, done: true }, 48)[0], /Enter measures again/)
})
test("only this size is measured again, the others keep their number and their day", async () => {
  mine({ dates: { "a:4b": DAY } })
  const fake = await machine()
  await measure(fake.url, "a:4b", { sizes: [48], more: true })
  const asked = fake.calls.filter(([url]) => url === "/api/chat")
  assert.deepEqual([asked.length, asked[0][1].options.num_ctx], [1, 48 * 1024])
  assert.deepEqual(speeds("a:4b").sizes, { 32: { write: 54, day: DAY }, 48: { write: 31, day: today() } })
  assert.equal(readJson(MINE).models["a:4b"][48].engine, "Ollama", "with another program the model has another speed")
  await measure(fake.url, "a:4b", { sizes: [48], more: true })
  assert.equal(speeds("a:4b").sizes[32].day, DAY, "also the next time")
  fake.close()
})
test("numbers without a day do not get the one of a new measurement", async () => {
  mine()
  const fake = await machine()
  await measure(fake.url, "a:4b", { sizes: [48], more: true })
  assert.deepEqual([speeds("a:4b").sizes[32].day, speeds("a:4b").sizes[48].day], [undefined, today()])
  fake.close()
})
test("stopped: nothing is written, and Ollama is not asked any more", async () => {
  mine({ dates: { "a:4b": DAY } })
  const ended = new AbortController()
  const fake = await machine(() => (ended.abort(), ANSWER))
  await assert.rejects(measure(fake.url, "a:4b", { sizes: [48], more: true, signal: ended.signal }), /stopped/)
  assert.deepEqual(numbers("a:4b").sizes, sizes)
  fake.close()
})
test("the line follows the context, and the longest text that fits is shown", () => {
  mine({ dates: { "a:4b": DAY } })
  const row = { name: "A", value: { providerID: "ollama", modelID: "a:4b" }, ollama: true, f: { has: [] } }
  const known = speeds("a:4b")
  const guards = { steps: true, text: true, files: true, thinking: 2000 }
  const lines = pages({ row, id: "direct", mark: "direct", known: { levels: [] }, here: {}, all: guards, parts: { guards: true, functions: true }, speed: { known: () => known, run: () => undefined } })("main", { context: 48, ...guards })
  const keys = lines.filter((l) => l.key).map((l) => l.key)
  assert.equal(keys.indexOf("speed"), keys.indexOf("context") + 1)
  const line = lines.find((l) => l.key === "speed")
  assert.equal(line.does, "Measure")
  const seen = (context, width, at) => written(line, { at, before: { context: 48 }, now: { context }, width }, 14).text.trimEnd()
  assert.equal(seen(48, 47), `  Speed           28 tokens/s · ${DAY}`)
  assert.equal(seen(32, 47, "speed"), `┃ Speed           54 tokens/s · ${DAY}`)
  assert.equal(seen(48, 34), "  Speed           28 tokens/s", "with little room the day goes, the number is never cut")
  for (let width = 30; width < 60; width++) assert.ok(written(line, { at: "speed", before: {}, now: { context: 48 }, width }, 14).text.length <= width)
})
