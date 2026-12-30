import assert from "node:assert/strict"
import http from "node:http"
import os from "node:os"
import test from "node:test"
import { home } from "./fake.mjs"
import { start } from "./whole.mjs"

const folder = home()
const { asks } = await import("../src/controller/asks.js")
const { engines } = await import("../src/engines/index.js")
const { comfyui } = await import("../src/engines/comfyui.js")
const { ask } = await import("../src/controller/line.js")
const { take } = await import("../src/notices/source.js")
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const until = async (what, is) => { for (let i = 0; i < 80; i++, await sleep(50)) { const now = await what(); if (is(now)) return now } assert.fail(`it stayed at ${JSON.stringify(await what())}`) }
const list = () => ask("waits", { window: "w" })
const GB = 1024 ** 3

// Another program for text models. It needs 8 GB, 4 of them fit on the card.
const pc = { free: 3 * GB, loaded: [], loads: [] }
os.freemem = () => pc.free
engines.second = {
  mine: (url) => String(url).startsWith("http://second/"),
  free: async () => {},
  loaded: async () => pc.loaded,
  room: async (id) => (pc.loaded.includes(id) ? undefined : { need: 8 * GB, vram: 4 * GB, ram: pc.free, missing: Math.max(0, 4 * GB - pc.free) }),
  // A model that is loading counts as loaded. Two may wait for it, and it leaves when the last one is gone
  load: (id, { signal }) => new Promise((done, fail) => {
    pc.loaded = [id]
    const one = { done }
    pc.loads.push(one)
    signal.addEventListener("abort", () => {
      pc.loads.splice(pc.loads.indexOf(one), 1)
      if (!pc.loads.length) setTimeout(() => (pc.loaded = []), 300)
      fail(new Error("ended"))
    })
  }),
}
const big = { sessionID: "s", model: { providerID: "mine", id: "big" } }
const reset = () => Object.assign(pc, { free: 3 * GB, loaded: [], loads: [] })

test("one card for all that waits in a chat, only when it really waits, and one window opens its options", () => {
  let time = 0
  const a = asks(() => time)
  const about = (kind, more) => ({ chat: "c", kind, model: "m", ...more })
  a.hear("1", about("title"))
  a.hear("2", about("primary"))
  assert.deepEqual(a.list("w"), [], "changing hands takes a moment")
  time = 2000
  assert.deepEqual(a.list("w").map((q) => [q.order, q.id, q.kind]), [["2", "1", "primary"]])
  a.hear("9", { chat: "e", kind: "title", model: "m", short: { need: 2, vram: 1 } })
  assert.equal(a.list("w").length, 1, "nobody waits for a title")
  a.end("9")
  a.end("1")
  assert.deepEqual(a.list("w").map((q) => q.id), ["1"], "still the same card, so its options do not open again")
  a.hear("1", about("title"))
  assert.equal(a.list("w").length, 1)
  assert.equal(a.short(), false, "a late word of an order that has ended does not count")
  assert.equal(a.take("1", "w"), true)
  assert.equal(a.take("1", "x"), false)
  assert.equal(a.take("1", "w"), true)
  time = 8000
  a.hear("2", about("primary"))
  assert.equal(a.take("1", "x"), true, "the first window was closed")
  a.hear("3", { chat: "d", kind: "primary", model: "m", short: { need: 2, vram: 1 } })
  assert.deepEqual([a.short(), a.list("w").length], [true, 2], "missing memory is said at once")
  a.choose("3", "start")
  assert.equal(a.hear("3", about("primary")), "start")
  assert.equal(a.hear("3", about("primary")), undefined, "only once")
  time = 30000
  assert.deepEqual(a.list("w"), [], "its OpenCode was closed")
})

test("memory is missing: the question waits, others may use the card, and it starts by itself when there is enough", async () => {
  reset()
  const w = await start(folder)
  let through = false
  const question = w.run("session.context", { ...big, kind: "primary" }).then(() => (through = true))
  const [q] = await until(list, (l) => l?.length)
  assert.deepEqual({ ...q, id: 0 }, { id: 0, chat: "s", model: "big", state: "waits", why: "memory", before: 0, need: 8 * GB, vram: 4 * GB, ram: 3 * GB, canClose: false, closing: false, jobs: 0 })
  assert.equal(await take(q), true)
  await until(() => w.comfy("want", "p"), (yes) => yes)
  await w.comfy("done", "p")
  assert.equal(through, false)
  pc.free = 5 * GB
  await until(() => through, (yes) => yes)
  await question
  assert.deepEqual([await list(), pc.loads], [[], []], "the question itself loads the model")
  await w.end()
})

test("start now loads the model first, so it can go back in line. One answer counts for the title too", async () => {
  reset()
  const w = await start(folder)
  const done = []
  const all = ["title", "primary"].map((kind) => w.run(kind === "title" ? "session.title" : "session.context", { ...big, kind }).then(() => done.push(kind)))
  const [q] = await until(list, (l) => l?.length)
  await until(() => list(), () => true)
  await sleep(600)
  await ask("choose", { id: q.id, what: "start" })
  await until(list, ([one]) => one?.state === "loads" && one.id === q.id)
  await until(() => pc.loads.length, (n) => n === 2)
  await ask("choose", { id: q.id, what: "back" })
  await until(list, ([one]) => one?.state === "waits" && one.why === "memory" && one.id === q.id)
  await sleep(1000)
  assert.deepEqual([pc.loads, pc.loaded, done, (await list()).map((one) => one.why)], [[], [], [], ["memory"]], "both wait again, no question went out")
  await sleep(600)
  await ask("choose", { id: q.id, what: "start" })
  await until(() => pc.loads.length, (n) => n === 2)
  pc.loads.forEach((l) => l.done())
  await Promise.all(all)
  assert.deepEqual(await list(), [])
  await w.end()
})

test("esc ends the question for the title too, without a title", async () => {
  reset()
  const w = await start(folder)
  const title = w.run("session.title", { ...big, kind: "title" })
  const question = w.run("session.context", { ...big, kind: "primary" })
  await until(list, (l) => l?.length)
  w.send({ type: "session.execution.interrupted", data: { sessionID: "s" } })
  await question
  assert.equal((await title).result, "", "nothing is asked, so no model is loaded")
  await sleep(600)
  assert.deepEqual([await list(), pc.loads], [[], []])
  await w.end()
})

test("somebody else has loaded the model meanwhile: the question goes on", async () => {
  reset()
  const w = await start(folder)
  const question = w.run("session.context", { ...big, kind: "primary" })
  await until(list, (l) => l?.length)
  pc.loaded.push("big")
  await question
  await w.end()
})

test("ComfyUI works: the card says so, for a helper in the chat that called it, and ComfyUI closes when the person wants it", async () => {
  reset()
  pc.free = 9 * GB
  const w = await start(folder)
  w.ctx.session.get = async ({ sessionID }) => ({ parentID: { helper: "chat" }[sessionID] })
  const jobs = { queue_running: [1], queue_pending: [1, 1] }
  const server = http.createServer((q, a) => a.end(JSON.stringify(q.url === "/queue" ? jobs : { devices: [{ type: "cpu" }] })))
  await new Promise((done) => server.listen(0, "127.0.0.1", done))
  const here = (run = 1) => ask("here", { address: `http://127.0.0.1:${server.address().port}`, started: false, run })
  await here()
  await until(() => w.comfy("want", "p"), (yes) => yes)
  await ask("need", { order: "flow" })
  const question = w.run("session.context", { ...big, sessionID: "helper", kind: "primary" })
  const [q] = await until(list, (l) => l?.length)
  assert.deepEqual([q.chat, q.why, q.before, q.canClose, q.closing, q.jobs], ["chat", "comfyui", 0, true, false, 3])
  await ask("choose", { id: q.id, what: "close later" })
  assert.deepEqual([(await list())[0].closing, (await here()).close], [true, false], "a workflow still needs it")
  comfyui.over("flow")
  assert.equal((await here()).close, "asked")
  await ask("choose", { id: q.id, what: "keep" })
  assert.deepEqual([(await list())[0].closing, (await here()).close], [false, false])
  await ask("choose", { id: q.id, what: "close" })
  assert.deepEqual([(await list())[0].canClose, (await here()).close], [false, "now"])
  assert.equal((await here(2)).close, false, "it was opened again")
  w.send({ type: "session.execution.interrupted", data: { sessionID: "helper" } })
  await question
  assert.deepEqual(await list(), [])
  await w.comfy("done", "p")
  await w.end()
  server.closeAllConnections()
  server.close()
})

test("another model still writes a long answer: nobody is interrupted, the question waits for it", async () => {
  reset()
  pc.free = 9 * GB
  const w = await start(folder)
  let writes = true
  const { room } = engines.second
  Object.assign(engines.second, { busy: async () => writes, room: async (id) => { await sleep(20); if (writes) throw new Error("still writing"); return room(id) } })
  let through = false
  const question = w.run("session.context", { ...big, kind: "primary" }).then(() => (through = true))
  await sleep(300)
  assert.equal(through, false)
  writes = false
  await question
  delete engines.second.busy
  engines.second.room = room
  await w.end()
})

test("a full PC is slow to find out how much memory is needed: no word about another chat that is not there", async () => {
  reset()
  pc.free = 9 * GB
  const w = await start(folder)
  let [slow, busy] = [true, false]
  const { room } = engines.second
  Object.assign(engines.second, { busy: async () => busy, room: async (id) => { while (slow) await sleep(20); return room(id) } })
  const question = w.run("session.context", { ...big, kind: "primary" })
  await sleep(8000) // after 5 s it looks for the reason, and what is over within 2 s is not shown
  assert.deepEqual(await list(), [])
  busy = true
  await until(list, ([one]) => one?.why === "chat")
  slow = false
  await question
  delete engines.second.busy
  engines.second.room = room
  await w.end()
})

test("a workflow says how far it is while it runs, in the chat that called it", async () => {
  const w = await start(folder)
  w.ctx.session.get = async ({ sessionID }) => ({ parentID: { child: "chat" }[sessionID] })
  const { follow } = await import("../src/controller/index.js")
  let now = { moved: Date.now(), told: false }
  const run = await follow(w.ctx, { sessionID: "child", name: "ten-pictures", needs: "nothing", usual: 40 }, () => now)
  const flows = () => ask("flows")
  assert.deepEqual((await flows()).map((f) => [f.chat, f.name, f.state, f.usual, f.told]), [["chat", "ten-pictures", "waits", 40, false]])
  now = { began: Date.now(), done: 3, total: 10, moved: Date.now() - 2000, told: true }
  now.began -= 5000
  const [f] = await until(flows, ([one]) => one.state === "works")
  assert.deepEqual([f.done, f.total, f.told, f.quiet <= 2], [3, 10, true, true], "quiet counts from the end of the waiting")
  const end = await run.end()
  assert.deepEqual([end.told, end.quiet <= 3, await flows()], [true, true, []])
  await w.end()
})
