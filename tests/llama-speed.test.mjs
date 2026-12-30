import assert from "node:assert/strict"
import { appendFileSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, project } from "./fake.mjs"

const folder = home()
const { answersOf, begin, learn, read } = await import("../src/engines/llama-speed.js")
const { power } = await import("../src/power.js")
const LOG = path.join(folder, "llama.log")

const load = (name, context, port = 7576) => `0.01.220 I srv          load: spawning server instance with name=${name} on port ${port}\n[ ${port}] 0.03.129 I srv    load_model: initializing, n_slots = 1, n_ctx_slot = ${context}, kv_unified = 'false'\n`
const timing = (tokens, write) => `[ 7576] 0.06.428 I slot print_timing: id  0 | task 0 | prompt eval time =    2318.38 ms /  3288 tokens (    0.71 ms per token,  1418.23 tokens per second)\n[ 7576] 0.06.428 I slot print_timing: id  0 | task 0 |        eval time =     901.87 ms /    ${tokens} tokens (   17.68 ms per token,    ${write} tokens per second)\n[ 7576] 0.06.428 I slot print_timing: id  0 | task 0 |       total time =    3220.24 ms /  3340 tokens\n`
const release = (chat) => `[ 7576] 0.06.428 I slot      release: id  0 | task 0 | stop processing: n_tokens = ${chat}, truncated = 0\n`
const short = (id) => answersOf(id).map(({ context, chat, write }) => [context, chat, write])

test("the speed of every answer comes out of the log, but not that of very short ones", () => {
  const { answers, end } = read(load("a", 32768) + timing(52, 56.55) + release(3339) + timing(5, 95.1) + release(3400) + load("b", 16384, 7593) + timing(300, 30.5) + release(900))
  assert.deepEqual(answers, [{ model: "a", context: 32768, chat: 3339, write: 56.55 }, { model: "b", context: 16384, chat: 900, write: 30.5 }])
  assert.ok(end)
})

test("each answer counts once, also when OpenCode was closed in between or the log was only half written", async () => {
  writeFileSync(LOG, load("größe", 32768) + timing(52, 56.55) + release(3339) + timing(80, 50))
  await learn(LOG, 0)
  await learn(LOG, 0)
  assert.deepEqual(short("größe"), [[32768, 3339, 56.55]], "the second answer is not finished")
  appendFileSync(LOG, release(9000))
  await Promise.all([learn(LOG, 0), learn(LOG, 0)])
  assert.deepEqual(short("größe"), [[32768, 3339, 56.55], [32768, 9000, 50]])
  begin() // a new log
  writeFileSync(LOG, load("größe", 16384) + timing(60, 61) + release(100))
  await learn(LOG, 0)
  assert.deepEqual(short("größe").at(-1), [16384, 100, 61])
  assert.equal(short("größe").length, 3, "the old ones stay")
  const [one] = answersOf("größe")
  assert.match(one.day, /^\d{4}-\d\d-\d\d$/)
  if (process.platform === "win32") assert.ok([undefined, "plugged", "battery"].includes(one.power))
})

test("the answer has ended before its speed is in the log", async () => {
  begin()
  writeFileSync(LOG, load("late", 32768))
  const learned = learn(LOG)
  setTimeout(() => appendFileSync(LOG, timing(70, 44) + release(20000)), 300)
  await learned
  assert.deepEqual(short("late"), [[32768, 20000, 44]])
})

test("only the last ones are kept, for each context by itself", async () => {
  begin()
  writeFileSync(LOG, load("many", 32768) + Array.from({ length: 60 }, (_, i) => timing(50, 10 + i) + release(1000 + i)).join("") + load("many", 16384) + timing(50, 99) + release(5))
  await learn(LOG, 0)
  const all = short("many")
  assert.equal(all.length, 41)
  assert.deepEqual([all[0], all.at(-1)], [[32768, 1020, 30], [16384, 5, 99]])
})

test("without a log nothing happens, and nothing private is kept", async () => {
  await learn(path.join(folder, "none.log"), 0)
  assert.deepEqual(answersOf("nobody"), [])
  assert.doesNotMatch(readFileSync(path.join(process.env.EXOSUIT_HOME, "llama-speed.json"), "utf8"), /task|print_timing/)
})

test("plugged in or on battery, and nothing where the system does not say it", async () => {
  const pc = (name, parts) => {
    project(folder, Object.fromEntries(Object.entries(parts).flatMap(([part, files]) => Object.entries(files).map(([file, text]) => [`${name}/${part}/${file}`, `${text}\n`]))))
    return power("linux", path.join(folder, name))
  }
  const mouse = { type: "Battery", scope: "Device", status: "Discharging" }
  assert.equal(await pc("away", { AC: { type: "Mains", online: 0 }, BAT0: { type: "Battery", status: "Discharging" } }), "battery")
  assert.equal(await pc("desk", { AC: { type: "Mains", online: 1 }, BAT0: { type: "Battery", status: "Not charging" }, mouse }), "plugged")
  assert.equal(await pc("tower", { mouse }), undefined, "the battery of a mouse is not that of the PC")
  assert.equal(await power("linux", path.join(folder, "nothing")), undefined)
  assert.equal(await power("freebsd"), undefined)
})
