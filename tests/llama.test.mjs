import assert from "node:assert/strict"
import { existsSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { freePort, home, project } from "./fake.mjs"

const folder = home()
process.env.OPENCODE_TEST = "belongs to OpenCode"
const BASE = `http://127.0.0.1:${await freePort()}`
const CHATS = path.join(folder, "chats")
const INI = path.join(folder, "llama.ini")
project(folder, { "llama.ini": `version = 1\n\n[*]\nnp = 1\ncache-disk = ${CHATS}\ncache-disk-max-size = 102400\n\n[small]\nc = 1\n` })
const provider = (on) => project(folder, { "opencode/opencode.json": JSON.stringify({ providers: on ? { llama: { settings: { baseURL: `${BASE}/v1`, ...(on !== "open" && { apiKey: "secret" }) } } } : {} }) })
const program = [process.execPath, fileURLToPath(new URL("llama-server.mjs", import.meta.url))]
project(folder, { "home/exosuit.json": JSON.stringify({ llama: { program, settings: INI, env: { OWN: "yes" } } }) })
const { chats, llama } = await import("../src/engines/llama.js")
const { removeOld } = await import("../src/engines/llama-files.js")
const { closed } = await import("../src/engines/closed.js")
const tell = async (body) => await (await fetch(`${BASE}/test`, { method: "POST", headers: { Authorization: "Bearer secret" }, body: JSON.stringify(body) })).json()

// A file as llama.cpp writes it. `question`: how many tokens it had when the last question was read.
function chat(name, tokens, question, day, size = 0) {
  const list = Buffer.from(new Int32Array([-1, 1, tokens.length, ...tokens, 0]).buffer)
  const h = Buffer.alloc(56)
  h.writeUInt32LE(0x48434143, 0), h.writeUInt32LE(2, 4)
  ;[tokens.length, question ? 1 : 0, list.length, 3 + size, 0, question ? 45 : 0].forEach((n, i) => h.writeBigUInt64LE(BigInt(n), 8 + i * 8))
  const look = Buffer.alloc(question ? 45 : 0)
  if (question) look.writeBigInt64LE(BigInt(question), 0), look.writeBigUInt64LE(5n, 16)
  mkdirSync(CHATS, { recursive: true })
  const file = path.join(CHATS, `${name.padEnd(32, "0").replace(/^(.)/, "aaaaaaaaaaaaaaa$1-")}0.cache`)
  writeFileSync(file, Buffer.concat([h, list, Buffer.alloc(3 + size), look]))
  utimesSync(file, day, day)
}
const names = () => readdirSync(CHATS).filter((n) => n.endsWith(".cache")).map((n) => n.slice(15, 16) + n.slice(17, 19)).sort()

test("without llama.cpp in the settings nothing belongs to it and nothing happens", async () => {
  provider(false)
  assert.equal(llama.mine("http://127.0.0.1:11434/v1"), false)
  assert.equal(llama.mine(undefined), false)
  assert.deepEqual(await llama.loaded(), [])
  await llama.free()
  assert.deepEqual(await llama.close(), { closed: true })
})

test("a program that does not run is recognized in Node and in Bun, which OpenCode uses", () => {
  assert.ok(closed(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } })), "Node")
  assert.ok(closed(Object.assign(new TypeError("Unable to connect"), { code: "ECONNREFUSED" })), "Bun")
  assert.ok(!closed(new Error("something else")))
})

test("it starts with the first question only, waits for an answer in progress, and ends", async () => {
  provider(true)
  assert.equal(llama.mine(`${BASE}/v1/chat/completions`), true)
  assert.equal(llama.mine("broken"), false)
  assert.deepEqual(await llama.loaded(), [], "looking does not start it")
  assert.equal((await fetch(`${BASE}/health`).catch(() => undefined))?.ok, undefined)
  await Promise.all([llama.ready(), llama.ready()])
  assert.deepEqual(await llama.loaded(), [], "started, but no model on the card")
  assert.ok(existsSync(CHATS), "without this folder llama.cpp loads no model")
  const { env, own } = await tell({ states: { small: "loaded" }, busy: true })
  assert.deepEqual({ env, own }, { env: "", own: "yes" }, "OpenCode's own variables stay out")
  assert.equal(await llama.busy(), true)
  const off = llama.free()
  await new Promise((done) => setTimeout(done, 400))
  assert.deepEqual(await llama.loaded(), ["small"], "nobody's answer is cut off")
  await tell({ busy: false })
  await off
  assert.deepEqual(await llama.loaded(), [])
  await tell({ states: { big: "loading" } })
  assert.equal(await llama.busy(), true, "loading counts as working")
  await tell({ states: { big: "loaded" } })
  assert.deepEqual(await llama.close(), { closed: true })
  assert.equal((await fetch(`${BASE}/health`).catch(() => undefined))?.ok, undefined)
})

test("without a key it is not started, because every web page could use it", async () => {
  provider("open")
  await assert.rejects(llama.ready(), /apiKey/)
  provider(true)
})

test("ending it also works while it is starting, and when it does not answer any more", async () => {
  const answers = () => fetch(`${BASE}/health`).then((a) => a.ok, () => false)
  const up = llama.ready()
  assert.deepEqual(await llama.close(), { closed: true })
  await up
  assert.equal(await answers(), false, "it did not come up afterwards")
  await llama.ready()
  const [{ pid }] = JSON.parse(readFileSync(path.join(process.env.EXOSUIT_HOME, "llama.json")))
  await tell({ deaf: true })
  while (await answers());
  assert.ok(process.kill(pid, 0), "the program is still there")
  assert.deepEqual(await llama.close(), { closed: true })
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" })
})

test("one the user started stays open", async () => {
  await llama.ready()
  const file = path.join(process.env.EXOSUIT_HOME, "llama.json")
  const mine = readFileSync(file)
  writeFileSync(file, "[]")
  assert.deepEqual(await llama.close(), { closed: false, reason: "You started it yourself." })
  writeFileSync(file, mine)
  assert.deepEqual(await llama.close(), { closed: true })
})

test("older copies of the same chat go, everything else stays", async () => {
  chat("a1", [1, 2, 3, 4, 90, 91], 4, 1000) // question at 4, then the answer 90 91
  chat("a2", [1, 2, 3, 4, 80, 5, 6, 92], 7, 2000) // the same chat later, the old answer looks different
  chat("a3", [1, 2, 7, 8, 9, 93], 5, 3000) // another chat with the same beginning
  chat("a4", [1, 2, 3, 4, 80, 5, 6, 92], 0, 1500) // a model without the mark
  chat("b5", [1, 2, 3, 4, 90, 91, 5, 5], 7, 4000) // another model
  writeFileSync(path.join(CHATS, `${"a".repeat(15)}a-${"f".repeat(32)}.cache`), "something else")
  assert.equal(await removeOld(INI), 1)
  assert.deepEqual(names(), ["a20", "a30", "a40", "aff", "b50"])
})

test("the room: how much is used, a smaller limit counts at once, delete all", async () => {
  const MB = 1024 ** 2
  chat("c1", [1], 0, 100, 3 * MB)
  chat("c2", [2], 0, 200, 3 * MB)
  const before = await chats.state()
  assert.equal(before.limit, 100)
  assert.equal(before.count, 7)
  assert.ok(before.free > 0)
  assert.ok(before.used > 6 * MB && before.used < 7 * MB)
  assert.deepEqual(await chats.wouldGo(100), { count: 0, bytes: 0 })
  const go = await chats.wouldGo(4 / 1024)
  assert.ok(go.count === 1 && go.bytes > 3 * MB && go.bytes < 4 * MB, "said before anything is deleted")
  assert.equal((await chats.state()).count, 7)
  await chats.limit(4 / 1024)
  assert.match(readFileSync(INI, "utf8"), /^cache-disk-max-size = 4$/m)
  assert.match(readFileSync(INI, "utf8"), /\[small\]\nc = 1\n$/, "the rest of the file stays")
  assert.ok(!names().includes("c10") && names().includes("c20"), "the one unused for the longest time goes first")
  await chats.clear()
  assert.deepEqual(names(), [])
  assert.equal((await chats.state()).used, 0)
})

test("a model can be loaded before its question, and the loading can be ended", async () => {
  provider(true)
  await llama.ready()
  await Promise.all([llama.load("small"), llama.load("small")]) // the question and the one for the title
  assert.deepEqual(await llama.loaded(), ["small"])
  await llama.load("small") // nothing left to do
  await llama.free()
  const [one, two] = [new AbortController(), new AbortController()]
  const both = [one, two].map(({ signal }) => llama.load("small", { signal }))
  both.forEach((l) => l.catch(() => {}))
  await new Promise((done) => setTimeout(done, 250))
  one.abort()
  await assert.rejects(both[0], { name: "AbortError" })
  assert.deepEqual(await llama.loaded(), ["small"], "the other one still waits for it")
  two.abort()
  await assert.rejects(both[1], { name: "AbortError" })
  assert.deepEqual(await llama.loaded(), [])
  await tell({ states: { big: "loading" } })
  const late = llama.load("big", { signal: AbortSignal.timeout(300) })
  await assert.rejects(late, { name: "TimeoutError" })
  assert.deepEqual(await llama.loaded(), ["big"], "a question began it, so it goes on")
  await tell({ states: { big: "unloaded", broken: "unloaded" } })
  await assert.rejects(llama.load("broken"), /could not load/)
  await assert.rejects(llama.load("nobody"), /no model "nobody"/)
  assert.deepEqual(await llama.close(), { closed: true })
})
