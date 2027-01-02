import assert from "node:assert/strict"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import http from "node:http"
import path from "node:path"
import test from "node:test"
import { home, project, freePort } from "./fake.mjs"
import { start } from "./whole.mjs"

const folder = home()
const { turn } = await import("../src/controller/turn.js")
const { memory } = await import("../src/controller/memory.js")
const { engines } = await import("../src/engines/index.js")
const second = { on: false, learned: 0 } // another program for text models
engines.second = { mine: (url) => String(url).startsWith("http://second/"), free: async () => void (second.on = false), ready: async () => await second.start?.(), learn: async () => { second.learned++; throw new Error("no log") } }
const CARD = path.join(process.env.EXOSUIT_HOME, "card.json")
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const whole = (before) => start(folder, before)

// Two programs without a card. `log` shows what happened to them.
function cards(more = {}) {
  let time = 0
  const log = []
  const program = (name) => ({ free: async () => void log.push(`${name} off`), ...more[name] })
  const t = turn({ ai: program("ai"), pictures: program("pictures") }, () => time)
  return { ...t, log, later: (ms) => (time += ms) }
}

test("chats share the card, pictures wait for the end of the answer, and later questions wait for the pictures", async () => {
  const c = cards()
  assert.equal(await c.want("ai", "a"), true)
  assert.equal(await c.want("ai", "b"), true, "a second chat")
  assert.equal(await c.want("pictures", "p"), false, "the answers are not cut off")
  assert.equal(await c.want("ai", "c"), false, "who comes later waits, otherwise the pictures would never get their turn")
  c.done("a")
  assert.equal(await c.want("pictures", "p"), false, "one answer is still written")
  c.done("b")
  c.log.length = 0
  assert.equal(await c.want("pictures", "p"), true)
  assert.deepEqual(c.log, ["ai off"], "first the text model leaves the card")
  assert.equal(await c.want("ai", "c"), false)
  c.done("p")
  assert.equal(await c.want("ai", "c"), true)
  assert.deepEqual(c.log, ["ai off", "pictures off"])
})

test("between two pictures of a script the card stays, but not forever", async () => {
  const c = cards({ pictures: { stays: 3000 } })
  await c.want("pictures", "p1")
  assert.equal(await c.want("ai", "a"), false)
  c.done("p1")
  c.later(1000)
  assert.equal(await c.want("ai", "a"), false)
  assert.equal(await c.want("pictures", "p2"), true, "the next picture of the script")
  c.done("p2")
  c.later(3000)
  assert.equal(await c.want("ai", "a"), true)
})

test("who is gone blocks nobody: a closed OpenCode, a crashed ComfyUI, an order that was taken back", async () => {
  let busy = true
  const c = cards({ pictures: { busy: async () => busy } })
  await c.want("ai", "a")
  await c.want("pictures", "p")
  c.later(11000)
  assert.equal(await c.want("pictures", "p"), true, "a gave no sign of life")
  c.later(60000)
  assert.equal(await c.want("ai", "b"), false, "a picture may take long")
  busy = false
  for (let i = 0; i < 3; i++) await c.want("ai", "b", c.later(2000)), await sleep(1)
  assert.equal(await c.want("ai", "b"), true, "ComfyUI has nothing to do and never said so")
  await c.want("pictures", "q")
  c.done("q")
  assert.equal(await c.want("ai", "d"), true, "nobody waits any more")
})

test("a program that takes only one order at a time", async () => {
  const c = cards({ pictures: { single: true } })
  assert.equal(await c.want("pictures", "p1"), true)
  assert.equal(await c.want("pictures", "p2"), false)
  assert.equal(await c.want("pictures", "p1"), true, "a sign of life")
  c.done("p1")
  assert.equal(await c.want("pictures", "p2"), true)
})

test("a program that cannot free the card does not stop everything", async () => {
  const c = cards({ ai: { free: async () => { throw new Error("it hangs") } } })
  assert.equal(await c.want("pictures", "p"), true)
})

// An imitated ComfyUI and a PC with 16 GB. `s.free` is what Windows says.
function pc(more = {}) {
  const s = { time: 0, free: 8, after: "automatic", keep: 2, log: [] }
  const comfyui = { started: true, full: true, ended: 0, leave: false, open: () => true, needed: () => false, busy: async () => false, free: async () => { s.log.push("emptied"); comfyui.full = false; s.free += 4 }, ...more }
  const m = memory(comfyui, () => s, () => s.free * 1024 ** 3, () => s.time)
  s.look = async (soon) => { s.time += 5000; m.sign(); await m.look(soon); return comfyui.leave }
  return Object.assign(s, { comfyui, m })
}

test("enough memory: ComfyUI stays open. Too little: it is emptied first, and closed only if that was not enough", async () => {
  const s = pc()
  for (let i = 0; i < 100; i++) assert.equal(await s.look(), false)
  s.free = 1.5
  assert.equal(await s.look(), false)
  assert.deepEqual(s.log, [], "it may be short for a second only")
  assert.equal(await s.look(), false)
  assert.deepEqual(s.log, ["emptied"])
  assert.equal(await s.look(), false, "5.5 GB are free now")
  s.free = 1.3
  await s.look()
  assert.equal(await s.look(), true, "nothing left to empty")
  s.free = 3
  assert.equal(await s.look(), false, "it did not close yet, and there is enough again")
})

test("before the text model is loaded one look is enough", async () => {
  const s = pc({ full: false })
  s.free = 1.5
  assert.equal(await s.look(true), true)
})

test("a question waits for memory: ComfyUI gives its own back, although there seems to be enough", async () => {
  const s = pc()
  s.free = 9
  assert.equal(await s.look(), false)
  s.m.sign()
  await s.m.look(false, true)
  assert.deepEqual([s.log, s.comfyui.leave], [["emptied"], false])
  await s.m.look(false, true)
  assert.equal(s.comfyui.leave, true)
  await s.m.look()
  assert.equal(s.comfyui.leave, false, "nobody waits any more")
})

test("ComfyUI that works, or that the user opened, is never closed", async () => {
  const works = pc({ busy: async () => true })
  works.free = 0.2
  for (let i = 0; i < 5; i++) assert.equal(await works.look(), false)
  assert.deepEqual(works.log, [])
  const hangs = pc({ busy: async () => { throw new Error("no answer") } })
  hangs.free = 0.2
  for (let i = 0; i < 5; i++) assert.equal(await hangs.look(), false)
  const between = pc({ needed: () => true }) // a workflow that orders the next picture in a moment
  between.free = 0.2
  for (let i = 0; i < 5; i++) assert.equal(await between.look(), false)
  assert.deepEqual(between.log, [])
  const users = pc({ started: false })
  users.free = -4
  for (let i = 0; i < 5; i++) assert.equal(await users.look(), false)
  assert.deepEqual(users.log, ["emptied"])
  users.time += 1e7
  await users.m.look()
  assert.equal(users.comfyui.leave, false, "also not when OpenCode is closed")
})

test("OpenCode is closed, or the chosen minutes are over: ComfyUI closes", async () => {
  const s = pc()
  await s.look()
  s.time += 59000
  await s.m.look()
  assert.equal(s.comfyui.leave, false)
  s.time += 2000
  await s.m.look()
  assert.equal(s.comfyui.leave, true, "a minute without a window")
  const minutes = pc()
  minutes.after = 1
  for (let i = 0; i < 11; i++) assert.equal(await minutes.look(), false)
  assert.equal(await minutes.look(), true)
  const open = pc()
  open.after = "open"
  open.free = -9
  for (let i = 0; i < 20; i++) assert.equal(await open.look(), false)
  assert.deepEqual(open.log, ["emptied"])
})

test("the answer is written to its end and stays the same, then Ollama is unloaded, and the next question waits", async () => {
  const w = await whole()
  await w.run("session.context", w.event)
  const { write, response } = await w.answer()
  write.enqueue(new TextEncoder().encode("Hello "))
  assert.equal(await w.comfy("want", "p"), false)
  assert.deepEqual(w.models(), ["qwen3.5:4b"], "still loaded while it writes")
  write.enqueue(new TextEncoder().encode("world"))
  write.close()
  assert.equal(await response.text(), "Hello world")
  while (!(await w.comfy("want", "p"))) await sleep(20)
  assert.deepEqual(w.models(), [])
  let through = false
  const next = w.run("session.context", w.event).then(() => (through = true))
  await sleep(300)
  assert.equal(through, false, "the question waits")
  await w.run("session.context", { ...w.event, sessionID: "online", model: { providerID: "far", id: "x" } }) // an online model does not wait
  await w.run("session.compaction", { ...w.event, sessionID: "ours", result: { summary: "" } }) // shortened by our program, no model is asked
  await w.comfy("done", "p")
  await next
  await w.end()
  assert.equal(existsSync(CARD), false, "nobody listens any more")
})

test("esc ends an answer, and also a question that is still waiting", async () => {
  const w = await whole()
  await w.run("session.context", w.event)
  const { response } = await w.answer()
  await response.body.cancel() // OpenCode does this on esc
  while (!(await w.comfy("want", "p"))) await sleep(20)
  const waits = w.run("session.context", w.event)
  await sleep(50)
  w.send({ type: "session.execution.interrupted", data: { sessionID: "s" } })
  await waits
  await w.comfy("done", "p")
  await sleep(3100) // the time the card stays with ComfyUI
  assert.equal(await w.comfy("want", "p2"), true, "the stopped question does not take the card")
  await w.comfy("done", "p2")
  await w.end()
})

test("two programs for text models take turns too, also when a chat changes its model", async () => {
  const w = await whole()
  await w.run("session.context", w.event)
  const { write, response } = await w.answer()
  let through = false
  const other = w.run("session.context", { ...w.event, sessionID: "t", model: { providerID: "mine", id: "x" } }).then(() => (through = true))
  await sleep(300)
  assert.deepEqual([through, w.models()], [false, ["qwen3.5:4b"]], "it waits for the answer from Ollama")
  write.close()
  await response.text()
  await other
  second.on = true
  assert.deepEqual(w.models(), [], "Ollama left the card")
  await w.run("session.context", { ...w.event, sessionID: "t" }) // the same chat, now with a model of Ollama
  assert.equal(second.on, false)
  await w.end()
})

test("a program for text models is started with the first question. If that fails, the user hears why and the card is free", async () => {
  const w = await whole()
  const event = { ...w.event, sessionID: "u", model: { providerID: "mine", id: "x" } }
  second.start = async () => { throw new Error("It is not set up yet.") }
  await assert.rejects(w.run("session.context", event), /not set up/)
  await w.run("session.context", w.event) // Ollama gets the card at once
  w.send({ type: "session.execution.interrupted", data: { sessionID: "s" } })
  let up
  second.start = () => new Promise((done) => (up = done))
  let through = false
  const waits = w.run("session.context", event).then(() => (through = true))
  while (!up) await sleep(20)
  await sleep(300)
  assert.equal(through, false, "it is still starting")
  assert.equal(await w.comfy("want", "p"), false, "and keeps the card meanwhile")
  await w.comfy("done", "p")
  up()
  await waits
  delete second.start
  const request = { ...event, request: { url: "http://second/v1/chat/completions" } }
  await w.run("session.http.request", request)
  const { response } = await w.run("session.http.response", { ...request, response: new Response("Hello") })
  assert.equal(second.learned, 0)
  assert.equal(await response.text(), "Hello")
  await sleep(20)
  assert.equal(second.learned, 1, "it hears that the answer has ended, and its error disturbs nobody")
  await w.end()
})

test("a port that `fetch` refuses is not used", async () => {
  const { listen } = http.Server.prototype
  const free = (port) => new Promise((done) => { const one = http.createServer().on("error", () => done(false)).listen(port, "127.0.0.1", () => one.close(() => done(true))) })
  const ports = [] // Windows may give one of these. It keeps some for itself, others every time
  for (const port of [6000, 6566, 6666, 6697, 10080]) if (await free(port)) ports.push(port)
  assert.ok(ports.length)
  http.Server.prototype.listen = function (port, ...more) {
    return listen.call(this, more[0] === "127.0.0.1" && port === 0 && this.listenerCount("request") && ports.length && card ? ports.shift() : port, ...more)
  }
  let card = false
  try {
    const api = await whole(() => (card = true))
    const { port } = JSON.parse(readFileSync(CARD, "utf8"))
    assert.equal(await fetch(`http://127.0.0.1:${port}/`).then((a) => a.status), 403)
    await api.end()
  } finally {
    http.Server.prototype.listen = listen
  }
})

test("only a program that knows the key is answered", async () => {
  const w = await whole()
  const { port } = JSON.parse(readFileSync(CARD, "utf8"))
  assert.equal((await fetch(`http://127.0.0.1:${port}/card/want`, { method: "POST", body: "{}" })).status, 403)
  await w.end()
})

test("a copy of our folder does not ask the OpenCode of the first one", async () => {
  const w = await whole()
  const { ask } = await import("../src/controller/line.js")
  const card = JSON.parse(readFileSync(CARD, "utf8"))
  assert.equal(path.relative(card.home, process.env.EXOSUIT_HOME), "")
  assert.ok(await ask("state"))
  writeFileSync(CARD, JSON.stringify({ ...card, home: path.join(folder, "first") }))
  assert.equal(await ask("state"), undefined)
  writeFileSync(CARD, JSON.stringify({ ...card, home: undefined }))
  assert.ok(await ask("state"), "one of an older version")
  writeFileSync(CARD, JSON.stringify(card))
  await w.end()
})

test("ComfyUI is opened the way the user does it, without the browser", async () => {
  const w = await whole()
  const { withComfyUI } = await import("../src/controller/index.js")
  await assert.rejects(withComfyUI(() => assert.fail("ComfyUI is not open")), /not connected to OpenCode yet.*only the user can change that/)
  // Stands in for ComfyUI: writes down how it was opened and says that it is there.
  project(folder, { "comfy/main.mjs": `
    import { readFileSync, writeFileSync } from "node:fs"
    const { EXOSUIT_HOME: home, EXOSUIT_STARTED, MINE, OPENCODE_X } = process.env
    writeFileSync("opened.json", JSON.stringify({ options: process.argv.slice(2), EXOSUIT_STARTED, MINE, OPENCODE_X }))
    const { port, key } = JSON.parse(readFileSync(home + "/card.json", "utf8"))
    const say = async () => (await fetch("http://127.0.0.1:" + port + "/card/here", { method: "POST", headers: { "x-exosuit": key }, body: JSON.stringify({ address: "http://127.0.0.1:9", started: true, run: process.pid }) })).json()
    while (!(await say()).close) await new Promise((done) => setTimeout(done, 100)) // stays open until it is told to close. One that ends at once counts as closed
  `, "comfy/custom_nodes/exosuit/__init__.py": "# opencode-exosuit, an older one" })
  const place = path.join(folder, "comfy")
  const port = String(await freePort())
  writeFileSync(path.join(process.env.EXOSUIT_HOME, "comfyui.json"), JSON.stringify({ command: [process.execPath, "main.mjs", "--lowvram", "--port", port], folder: place, env: { MINE: "1" }, nodes: path.join(place, "custom_nodes") }))
  process.env.OPENCODE_X = "not for ComfyUI"
  const run = ({ COMFYUI_URL }) => COMFYUI_URL
  assert.deepEqual(await Promise.all([withComfyUI(run), withComfyUI(run)]), ["http://127.0.0.1:9", "http://127.0.0.1:9"])
  delete process.env.OPENCODE_X
  assert.deepEqual(JSON.parse(readFileSync(path.join(place, "opened.json"), "utf8")), { options: ["--lowvram", "--port", port, "--disable-auto-launch"], EXOSUIT_STARTED: "1", MINE: "1" })
  assert.equal(readFileSync(path.join(place, "custom_nodes", "exosuit", "home.txt"), "utf8"), process.env.EXOSUIT_HOME, "our file in it was renewed first")
  const { comfyui } = await import("../src/engines/comfyui.js")
  assert.deepEqual(await comfyui.close(), { closed: true }, "it ends when it is told to")
  await w.end()
})

test("connected ComfyUI is explained to the AI and woken for shell commands that use it, but not for read-only searches", async () => {
  const w = await whole()
  const { comfyui } = await import("../src/engines/comfyui.js")
  const place = path.join(folder, "comfy")
  const port = String(await freePort())
  writeFileSync(path.join(process.env.EXOSUIT_HOME, "comfyui.json"), JSON.stringify({ command: [process.execPath, "main.mjs", "--port", port], folder: place, env: {}, nodes: path.join(place, "custom_nodes") }))
  const system = []
  await w.run("session.context", { ...w.event, sessionID: "online", model: { providerID: "far", id: "x" }, system })
  await w.run("session.context", { ...w.event, sessionID: "online", model: { providerID: "far", id: "x" }, system })
  assert.equal(system.length, 1, "added once")
  assert.match(system[0].text, new RegExp(`ComfyUI is connected at http://127\\.0\\.0\\.1:${port}`))
  assert.doesNotMatch(system[0].text, /GUIDE\.md/)
  assert.match(system[0].text, /object_info/)
  assert.match(system[0].text, /workflow\.md/)
  const { PACKAGE } = await import("../src/home.js")
  assert.equal(existsSync(path.join(PACKAGE, "extras", "comfyui", "GUIDE.md")), false, "no hardcoded domain guide inside controller")

  await assert.rejects(w.run("tool.execute.before", { id: "wf1", sessionID: "online", tool: "webfetch", input: { url: `http://127.0.0.1:${port}/object_info` } }), /Do not use webfetch for ComfyUI/)
  await assert.rejects(w.run("tool.execute.before", { id: "st1", sessionID: "online", tool: "shell", input: { command: `python main.py --port ${port}` } }), /Do not start ComfyUI yourself/)
  await assert.rejects(w.run("tool.execute.before", { id: "st2", sessionID: "online", tool: "shell", input: { command: "python -m comfyui.main --listen 127.0.0.1" } }), /Do not start ComfyUI yourself/)

  // Manual escape-hatch endpoints: freeOne, resetTurn, comfyManual stop (even for user-opened ComfyUI)
  const { ask } = await import("../src/controller/line.js")
  assert.equal(await w.comfy("want", "stuck"), true)
  const heldState = await ask("state")
  assert.equal(heldState.has, "comfyui")
  const cleared = await ask("resetTurn")
  assert.equal(cleared.has, undefined, "resetTurn clears a stuck turn lock")
  assert.equal(cleared.orders, 0)
  await ask("freeOne", { id: "ollama" })
  await ask("here", { address: `http://127.0.0.1:${port}`, started: false, run: 1 })
  const stopped = await ask("comfyManual", { action: "stop" })
  assert.equal(stopped.closed, true, "manual stop closes ComfyUI even when user opened it")

  project(folder, { "run_comfy.py": `import urllib.request\nurllib.request.urlopen("http://127.0.0.1:${port}/prompt")\n` })
  await w.run("tool.execute.before", { id: "s1", sessionID: "online", tool: "shell", input: { command: `rg 127.0.0.1:${port} .` } })
  assert.equal(comfyui.needed(), false, "a read-only search does not wake ComfyUI")
  await w.run("tool.execute.after", { id: "s1", sessionID: "online", tool: "shell" })

  await w.run("tool.execute.before", { id: "s2", sessionID: "online", tool: "shell", input: { command: "python run_comfy.py" } })
  assert.equal(comfyui.needed(), true, "a script calling ComfyUI holds a ComfyUI lease")
  await w.run("tool.execute.after", { id: "s2", sessionID: "online", tool: "shell" })
  assert.equal(comfyui.needed(), false, "released when shell finishes")

  await w.run("tool.execute.before", { id: "s3", sessionID: "online", tool: "shell", input: { command: "curl $COMFYUI_URL/object_info" } })
  assert.equal(comfyui.needed(), true, "direct COMFYUI_URL command also wakes ComfyUI")
  w.send({ type: "session.execution.interrupted", data: { sessionID: "online" } })
  await sleep(30)
  assert.equal(comfyui.needed(), false, "interrupted session releases shell ComfyUI lease")
  await w.end()
})

test("a script with its own model has the card alone, only its own pictures come through, and esc ends the waiting", async () => {
  const w = await whole()
  const { withCard } = await import("../src/controller/index.js")
  await w.run("session.context", w.event)
  const { write, response } = await w.answer()
  let end
  const first = withCard(() => new Promise((done) => (end = done)))
  await sleep(300)
  assert.equal(end, undefined, "it waits for the end of the answer")
  write.close()
  await response.text()
  while (!end) await sleep(20)
  assert.deepEqual(w.models(), [])
  let through = false
  const next = w.run("session.context", w.event).then(() => (through = true))
  const stop = new AbortController()
  const second = withCard(() => assert.fail("it was stopped"), stop.signal)
  await sleep(300)
  assert.equal(through, false)
  assert.equal(await w.comfy("want", "p"), true, "otherwise the script would wait for its picture forever")
  await w.comfy("done", "p")
  stop.abort()
  await assert.rejects(second)
  end("the result")
  assert.equal(await first, "the result")
  await next
  w.send({ type: "session.execution.interrupted", data: { sessionID: "s" } }) // otherwise it keeps the card until its request comes
  await assert.rejects(withCard(async () => { throw new Error("broken") }), /broken/)
  await w.run("session.context", { ...w.event, sessionID: "after" })
  await w.end()
})
