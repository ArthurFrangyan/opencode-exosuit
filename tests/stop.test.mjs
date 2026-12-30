import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import http from "node:http"
import path from "node:path"
import test from "node:test"
import { home, project } from "./fake.mjs"
import { start } from "./whole.mjs"

const folder = home()
project(folder, { "home/exosuit.json": JSON.stringify({ parts: { controller: true } }) })
const { ask } = await import("../src/controller/line.js")
const { flows } = await import("../src/controller/flows.js")
const { act } = await import("../src/notices/source.js")
const { kept, workflows } = await import("../src/workflow/list.js")
const { default: plugin } = await import("../src/workflow/index.js")
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const until = async (what, is) => { for (let i = 0; i < 90; i++, await sleep(50)) { const now = await what(); if (is(now)) return now } assert.fail(`it stayed at ${JSON.stringify(await what())}`) }

// ComfyUI: runs one job after the other and never gets done. A running one stops a moment after it was told.
const queue = []
const told = []
const row = (page, made = Date.now()) => [0, `p${queue.length + told.length}-${made}`, {}, { create_time: made, ...(page && { extra_pnginfo: {} }) }, []]
const server = http.createServer((q, a) => {
  let text = ""
  q.on("data", (d) => (text += d)).on("end", () => {
    const body = text && JSON.parse(text)
    if (q.url === "/prompt") queue.push(row())
    if (q.url === "/queue" && body) { told.push(["delete", body.delete.length]); for (const id of body.delete) queue.splice(queue.findIndex((j) => j[1] === id), 1) }
    if (q.url === "/interrupt") { told.push(["interrupt", body.prompt_id === queue[0][1]]); setTimeout(() => queue.shift(), 300) }
    a.end(JSON.stringify(q.url === "/queue" ? { queue_running: queue.slice(0, 1), queue_pending: queue.slice(1) } : { devices: [{ type: "cpu" }] }))
  })
})
await new Promise((done) => server.listen(0, "127.0.0.1", done))
const w = await start(folder)
const end = await plugin.setup(w.ctx)
const here = () => ask("here", { address: `http://127.0.0.1:${server.address().port}`, started: false, run: 1 })
let count = 0
const call = (name, signal = new AbortController().signal) => w.tools.workflow.execute({ name }, { sessionID: "s", agent: "manual", messageID: "m", id: `c${++count}`, signal })
const workflow = (name, needs, code) => project(folder, { [`home/workflows/${name}/workflow.md`]: `run: "${process.execPath}" make.mjs\nneeds: ${needs}`, [`home/workflows/${name}/make.mjs`]: code })
const place = (name, file) => path.join(folder, "home", "workflows", name, file)
const running = (name) => until(() => ask("flows"), (l) => l?.some((f) => f.name === name && f.state === "works" && f.done === 1)).then((l) => l.find((f) => f.name === name))
// One file is finished, three jobs are in ComfyUI, and then nothing more happens
const HANGS = `import { writeFileSync } from "node:fs"
import path from "node:path"
writeFileSync("one.png", ""); console.log(path.resolve("one.png"))
if (process.env.COMFYUI_URL) for (let i = 0; i < 3; i++) await fetch(process.env.COMFYUI_URL + "/prompt", { method: "POST", body: "{}" })
setInterval(() => writeFileSync("alive.txt", String(Date.now())), 50)`

test("Stop it: the program ends, its jobs leave ComfyUI, those of the person stay, and the AI hears what is finished", async () => {
  await here()
  queue.push(row(true, Date.now() - 5000))
  workflow("pictures", "comfyui", HANGS)
  const result = call("pictures")
  const flow = await running("pictures")
  await until(() => queue.length, (n) => n === 4)
  queue.push(row(true)) // from the page, while the workflow runs
  queue.shift() // the first one of the person is done, and one of the workflow runs
  assert.deepEqual([flow.files, flow.esc], [1, false])
  await act(flow, "stop")
  const { content } = await result
  assert.match(content, /^pictures was stopped by the user after \d+ s\. It is not finished, and it is not tried again by itself\.\nFinished before that: .*one\.png$/)
  assert.deepEqual(told.splice(0), [["delete", 2], ["interrupt", true]], "the running one is told only once")
  assert.equal(queue.length, 1)
  assert.ok(queue[0][3].extra_pnginfo)
  assert.ok(existsSync(place("pictures", "one.png")))
  assert.deepEqual([await ask("flows"), kept(workflows().find((x) => x.name === "pictures")).runs], [[], []], "a stopped run says nothing about the usual time")
  queue.length = 0
})

test("a script that waits for the graphics card has not started, so nothing of it starts", async () => {
  workflow("script", "card", HANGS)
  await until(() => w.comfy("want", "p"), (yes) => yes)
  const result = call("script")
  const [flow] = await until(() => ask("flows"), (l) => l?.length)
  assert.deepEqual([flow.state, flow.ran], ["waits", undefined])
  await act(flow, "stop")
  assert.match((await result).content, /^script was stopped by the user after 0 s\. [^\n]*$/)
  assert.equal(existsSync(place("script", "one.png")), false)
  await w.comfy("done", "p")
})

test("two workflows use ComfyUI: nobody knows whose job it is, so none is taken away", async () => {
  await here()
  workflow("other", "comfyui", HANGS)
  const esc = new AbortController()
  const other = call("other", esc.signal)
  await running("other")
  const result = call("pictures")
  const flow = await running("pictures")
  await until(() => queue.length, (n) => n === 6)
  await act(flow, "stop")
  assert.match((await result).content, /\nComfyUI may still work on a job of it\.\n/)
  assert.deepEqual([told, queue.length], [[], 6])
  esc.abort()
  await assert.rejects(other, /Stopped by the user/)
})

test("after esc a workflow with ComfyUI goes on, and can still be stopped", async () => {
  const [flow] = await until(() => ask("flows"), ([one]) => one.esc)
  assert.equal(flow.name, "other")
  await act(flow, "stop")
  await until(() => ask("flows"), (l) => !l.length)
  assert.equal(queue.length, 0)
  end()
  await w.end()
  server.closeAllConnections()
  server.close()
})

test("waiting for its turn does not count as running", () => {
  let time = 1000
  let job
  const f = flows(() => job, () => time)
  const about = { name: "flow", chat: "c", needs: "comfyui", moved: 0, began: 1000 }
  const after = (ms) => ((time += ms), f.hear("1", about))
  f.hear("1", about)
  assert.equal(after(5000).ran, 5)
  job = { word: "waits", made: 1500, moved: 0 }
  after(1000)
  assert.deepEqual([after(9000).state, f.list()[0].ran], ["waits", 5])
  job = { word: "loads", made: 1500, moved: 0 }
  assert.equal(after(2000).ran, 7)
  Object.assign(about, { done: 1, total: 4 })
  assert.equal(after(3000).counted, 10)
  assert.deepEqual([after(4000).ran, f.list()[0].counted], [14, 10], "the next one is not finished yet")
  about.done = 2
  assert.equal(after(6000).counted, 20)
  f.stop("1")
  assert.equal(after(1000).state, "stops")
  f.stop("gone")
})
