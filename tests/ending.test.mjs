// "End everything": nothing new begins, what works stops properly, and only what we started is closed.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import http from "node:http"
import test from "node:test"
import { home, project } from "./fake.mjs"
import { start } from "./whole.mjs"

const folder = home()
project(folder, { "home/exosuit.json": JSON.stringify({ parts: { controller: true } }) })
const { ending } = await import("../src/controller/ending.js")
const { ask } = await import("../src/controller/line.js")
const { atLast, end, running } = await import("../src/shutdown/programs.js")
const { window } = await import("../src/controller/tui.js")
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const of = (list, id) => list.find((p) => p.id === id)

test("who worked when it began may finish, nobody else begins, and a window that is gone ends nothing", () => {
  let now = 0
  const all = ending(() => now)
  all.server(1, { kind: "service", chats: ["a"] })
  assert.deepEqual([all.window("w1"), all.window("w2"), all.refuses("b")], [false, false, false])
  all.set("w1", "wait")
  assert.deepEqual([all.refuses("a"), all.refuses("b"), all.refuses()], [false, true, false])
  all.server(1, { kind: "service", chats: ["a", "b"] })
  all.set("w1", "wait")
  assert.equal(all.refuses("b"), true, "a chat that begins later does not count as one that worked")
  all.set("w1", "stop")
  assert.deepEqual([all.refuses("a"), all.refuses(), all.server(1, { kind: "service", chats: [] }), all.window("w2")], [true, true, "stop", false])
  all.set("w1", "close")
  assert.deepEqual([all.window("w1"), all.window("w2")], [false, true])
  all.left("w2")
  assert.deepEqual(all.state(), { windows: 1, chats: 0, servers: [{ pid: 1, kind: "service" }] })
  now = 10001
  assert.deepEqual([all.how(), all.refuses("b"), all.state().windows], [undefined, false, 0], "it was closed in the middle: everything goes on as before")
})

const w = await start(folder)
const stopped = []
w.ctx.session.interrupt = async ({ sessionID, resume }) => (stopped.push([sessionID, resume]), w.send({ type: "session.execution.interrupted", data: { sessionID } }))
const works = async (sessionID) => (w.send({ type: "session.execution.started", data: { sessionID } }), await sleep(60))

test("the list says what runs, and what does not run is not in it", async () => {
  await works("s")
  const list = await running()
  assert.deepEqual(of(list, "opencode"), { id: "opencode", windows: 1, working: 1 })
  assert.deepEqual(of(list, "ollama"), { id: "ollama", model: "qwen3.5:4b", working: 0 })
  assert.deepEqual([of(list, "comfyui"), of(list, "llama")], [undefined, undefined])
})

test("waiting: a new question is held back, and esc brings everything back", async () => {
  const stop = new AbortController()
  const ends = end({ wait: true, signal: stop.signal })
  await sleep(150)
  let through = false
  const question = w.run("session.context", { ...w.event, sessionID: "new" }).then(() => (through = true))
  await w.run("session.context", w.event) // the chat that works gets its next answer
  await sleep(400)
  assert.equal(through, false)
  stop.abort()
  await assert.rejects(ends, { name: "AbortError" })
  await question
  assert.deepEqual([through, stopped, w.models()], [true, [], ["qwen3.5:4b"]], "nothing was stopped, nothing was unloaded")
  w.send({ type: "session.execution.interrupted", data: { sessionID: "new" } })
})

test("now: the chat is stopped like with esc, the model leaves the card, and a ComfyUI of the person stays", async () => {
  const server = http.createServer((q, a) => a.end(JSON.stringify(q.url === "/queue" ? { queue_running: [], queue_pending: [] } : {})))
  await new Promise((done) => server.listen(0, "127.0.0.1", done))
  await ask("here", { address: `http://127.0.0.1:${server.address().port}`, started: false, run: process.pid })
  await works("s")
  const steps = []
  const results = await end({ tell: (id, step) => steps.push(`${id} ${step}`) })
  assert.deepEqual(stopped, [["s", false]])
  assert.deepEqual(w.models(), [])
  assert.deepEqual(of(results, "comfyui"), { id: "comfyui", closed: false, why: "you opened it yourself" })
  assert.deepEqual(of(results, "ollama"), { id: "ollama", closed: false, why: "other programs may use it. Its model is unloaded" })
  assert.deepEqual(of(results, "opencode"), { id: "opencode", windows: 1, closed: true })
  assert.deepEqual([steps[0], steps.filter((s) => s.startsWith("ollama"))], ["opencode closing", ["ollama closing", "ollama open"]])
  assert.equal((await ask("want", { program: "ollama", order: "x", about: { chat: "late", model: "m" } })).yours, false)
  await ask("ending", { window })
  server.close()
})

test("a ComfyUI that we opened is closed, and another window too", async () => {
  const comfy = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"])
  const server = http.createServer((q, a) => a.end(JSON.stringify({ queue_running: [], queue_pending: [] })))
  await new Promise((done) => server.listen(0, "127.0.0.1", done))
  const signs = setInterval(async () => {
    const said = await ask("here", { address: `http://127.0.0.1:${server.address().port}`, started: true, run: comfy.pid })
    if (said?.close === "now") comfy.kill(), clearInterval(signs)
  }, 100)
  let open = true
  const other = setInterval(async () => {
    if (!open || !(await ask("window", { id: "other" }))?.close) return
    open = false
    await ask("window", { id: "other", left: true })
  }, 100)
  await sleep(250)
  const results = await end({})
  clearInterval(other)
  assert.deepEqual([of(results, "comfyui"), of(results, "opencode"), open], [{ id: "comfyui", closed: true }, { id: "opencode", windows: 2, closed: true }, false])
  await ask("ending", { window })
  server.close()
})

test("what somebody started with `serve` is not ended by us", () => {
  assert.deepEqual(atLast([{ id: "opencode", closed: true }]), [{ id: "opencode", closed: true }], "in this test OpenCode is part of the window")
})
test("the end", () => w.end())
