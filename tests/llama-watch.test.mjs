import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { existsSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import path from "node:path"
import { afterEach, test as run } from "node:test"
import { fileURLToPath } from "node:url"
import { freePort, home, project } from "./fake.mjs"

const folder = home()
const BASE = `http://127.0.0.1:${await freePort()}`
const file = (name) => path.join(folder, name)
const [STARTED, SAVED] = [file("home/llama.json"), file("saved.txt")]
const here = (name) => fileURLToPath(new URL(name, import.meta.url))
project(folder, {
  "llama.ini": "version = 1\n\n[small]\nc = 1\n",
  "opencode/opencode.json": JSON.stringify({ providers: { llama: { settings: { baseURL: `${BASE}/v1`, apiKey: "secret" } } } }),
  "home/exosuit.json": JSON.stringify({ llama: { program: [process.execPath, here("llama-server.mjs")], settings: file("llama.ini"), env: { SAVED } } }),
})
const { llama } = await import("../src/engines/llama.js")
const { here: says } = await import("../src/engines/llama-here.js")
const tell = (body) => fetch(`${BASE}/test`, { method: "POST", headers: { Authorization: "Bearer secret" }, body: JSON.stringify(body) })
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const on = () => fetch(`${BASE}/health`).then((a) => a.ok, () => false)
const saved = () => (existsSync(SAVED) ? readFileSync(SAVED, "utf8").trim().split(" ").length : 0)
const started = () => JSON.parse(readFileSync(STARTED, "utf8"))
async function until(what, longest = 8000) {
  for (const end = Date.now() + longest; Date.now() < end; await sleep(50)) if (await what()) return true
  return false
}
// A helper that looks every 50 ms, so nobody is there after 0.6 s. The one llama.cpp was started with looks every 5 s and has nothing to do here.
const quick = ({ pid, name } = started()[0]) => spawn(process.execPath, [here("../src/engines/llama-watch.js"), String(pid), name, "50"], { env: { ...process.env, BUN_BE_BUN: "1" }, stdio: "ignore" })
const ended = (child) => child.exitCode !== null

const test = (name, todo) => run(name, { timeout: 20000 }, todo) // Bun only waits 5 s
afterEach(async () => {
  await llama.close()
  rmSync(SAVED, { force: true })
})

test("nobody is there any more: the chat is saved, llama.cpp ends, and so does the helper", async () => {
  await llama.ready()
  await tell({ states: { small: "loaded" } })
  const helper = quick()
  assert.ok(await until(async () => !(await on()) && ended(helper)))
  assert.equal(saved(), 1)
  assert.equal(existsSync(STARTED), false)
})

test("one OpenCode is enough, and it may be another one than the one that started it", async () => {
  await llama.ready()
  await tell({ states: { small: "loaded" } })
  const helper = quick()
  const other = setInterval(() => utimesSync(STARTED, new Date(), new Date()), 200)
  await sleep(2000)
  clearInterval(other)
  assert.deepEqual([await on(), ended(helper), saved()], [true, false, 0])
  assert.ok(await until(async () => !(await on()) && ended(helper)), "now nobody is left")
})

test("an answer for somebody else is not cut off", async () => {
  await llama.ready()
  await tell({ states: { small: "loaded" }, busy: true })
  const helper = quick()
  await sleep(2000)
  assert.deepEqual([await on(), ended(helper)], [true, false])
  await tell({ busy: false })
  assert.ok(await until(async () => !(await on()) && ended(helper)))
})

test("OpenCode comes back while the chat is saved: llama.cpp goes on, and the helper too", async () => {
  await llama.ready()
  await tell({ states: { small: "loaded" }, slow: 1500 })
  const helper = quick()
  assert.ok(await until(() => saved() === 1))
  await llama.ready()
  await sleep(1700)
  assert.deepEqual([await on(), await llama.loaded(), ended(helper)], [true, [], false])
  assert.ok(await until(async () => !(await on()) && ended(helper)))
})

test("each start has one helper, and it goes quietly when llama.cpp was ended", async () => {
  await llama.ready()
  const [{ watch }, ...more] = started()
  assert.equal(more.length, 0)
  assert.equal(says.runs(watch), true)
  const helper = quick()
  assert.deepEqual(await llama.close(), { closed: true })
  assert.ok(await until(() => ended(helper) && !says.runs(watch)))
  assert.equal(await on(), false, "it starts nothing")
})

test("two OpenCodes wrote at the same moment and one entry is missing: the helper puts it back", async () => {
  await llama.ready()
  const [one] = started()
  writeFileSync(STARTED, "[]")
  assert.deepEqual(await llama.close(), { closed: false, reason: "You started it yourself." })
  const helper = quick(one)
  assert.ok(await until(async () => !(await on()) && ended(helper)))
})

test("one the user started has no helper, and stays", async () => {
  const theirs = spawn(process.execPath, [here("llama-server.mjs"), "--host", "127.0.0.1", "--port", new URL(BASE).port], { stdio: "ignore" })
  try {
    assert.ok(await until(on))
    await llama.ready()
    assert.equal(existsSync(STARTED), false)
    const gone = spawn(process.execPath, ["-e", ""])
    await until(() => ended(gone))
    const helper = quick({ pid: gone.pid, name: "node" }) // one that is left from before
    assert.ok(await until(() => ended(helper)))
    assert.equal(await on(), true)
  } finally {
    theirs.kill()
  }
})
