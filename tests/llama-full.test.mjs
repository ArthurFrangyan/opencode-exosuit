import assert from "node:assert/strict"
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, project } from "./fake.mjs"

const folder = home()
const K = 1024
const HOME = path.join(folder, "home")
project(folder, { "opencode/opencode.json": JSON.stringify({ compaction: { buffer: 6000 } }), "home/exosuit.json": "{}", "llama.ini": "" })
const { choose, full, look } = await import("../src/engines/llama-full.js")

// llama.cpp with one model that can do 128k. It counts what the question says about itself.
function llama({ usual = 32 * K, ram = true } = {}) {
  const e = { log: [], now: usual, usual, ram }
  e.engine = {
    mine: (url) => url.startsWith("http://llama/"),
    settings: () => path.join(folder, "llama.ini"),
    bounds: async () => ({ qwen: { context: e.usual, most: 128 * K, memory: (context) => 1e9 + context * 1000 } }),
    size: async () => e.now,
    resize: async (model, context, { question, anyway } = {}) => {
      e.log.push(`${question ? "load" : "set"} ${context / K}k`)
      e.seen = look()
      if (question && !e.ram && !anyway) return false
      e.now = context
      return true
    },
    count: async (question) => (e.log.push("count"), JSON.parse(question).tokens),
  }
  return e
}
// A window of OpenCode. ask() gives back "sent" or what OpenCode gets to read instead.
async function opencode(e) {
  const model = { id: "qwen", limit: { context: e.usual } }
  const hooks = {}
  const working = new Set()
  // OpenCode applies all changes in the order they came in. The one with its own settings file comes after the start of all plugins
  const changes = new Set()
  const apply = () => changes.forEach((how) => how({ list: () => [{ id: "qwen" }], update: (_, id, one) => one(model) }))
  const transform = async (how) => (changes.add(how), apply(), { dispose: async () => (changes.delete(how), apply()) })
  const ctx = { model: { transform, reload: async () => apply(), list: async () => ({ data: [{ ...model, providerID: "llama" }] }) }, session: { hook: async (name, run) => void (hooks[name] = run) } }
  const part = await full(e.engine)(ctx, { provider: "llama", working })
  await transform(() => (model.limit.context = e.usual))
  return {
    model, working, part,
    async ask(chat, tokens, kind = "primary") {
      await hooks.prompt({ sessionID: chat })
      const event = { sessionID: chat, kind, model: { providerID: "llama", id: "qwen" }, request: new Request("http://llama/v1/chat/completions", { method: "POST", body: JSON.stringify({ tokens, max_tokens: 4096 }) }) }
      await hooks["http.request"](event)
      if (event.response) return (await event.response.json()).error.message
      part.event({ type: "session.execution.started", data: { sessionID: chat } })
      part.event({ type: "session.step.ended", data: { sessionID: chat, tokens: { input: 100, output: 50, reasoning: 0, cache: { read: tokens - 100, write: 0 } } } })
      part.event({ type: "session.step.ended", data: { sessionID: chat, tokens: { input: 80, output: 6 } } }) // a step that sees only a part of the chat
      return "sent"
    },
    shortened: (chat) => part.event({ type: "session.compaction.ended", data: { sessionID: chat, tokens: { input: 1 } } }),
  }
}
let time = 1
const setting = (grow) => (writeFileSync(path.join(HOME, "exosuit.json"), JSON.stringify({ grow, time: time++ })), new Promise((done) => setTimeout(done, 20)))
const fresh = async (grow) => (writeFileSync(path.join(HOME, "llama-chats.json"), "{}"), writeFileSync(path.join(HOME, "llama-choices.json"), "{}"), setting(grow))

test("nobody chose anything: OpenCode shortens as always, nothing is counted or loaded", async () => {
  await fresh()
  const e = llama()
  const o = await opencode(e)
  assert.equal(await o.ask("a", 5000), "sent")
  assert.deepEqual(look(), [], "far from full")
  assert.equal(await o.ask("a", 26000), "sent")
  assert.equal(o.model.limit.context, 32 * K)
  assert.deepEqual(e.log, [])
  assert.deepEqual(look(), [{ id: "a/32768", chat: "a", model: "qwen", state: "near", used: 26050, size: 32 * K, next: 48 * K, now: undefined, then: undefined, will: "shorten", limit: undefined, more: 16 * K * 1000, missing: undefined }], "what it takes more is known at once, what is missing only when llama.cpp was asked")
  o.part.end()
})

test("the setting: OpenCode gets the largest size, the model only when a question does not fit, one step after the other", async () => {
  await fresh({ qwen: 64 * K })
  const e = llama()
  const o = await opencode(e)
  assert.equal(await o.ask("a", 28600), "sent")
  assert.equal(o.model.limit.context, 64 * K, "nothing is shortened up to there")
  assert.deepEqual(e.log, ["count"], "it fits with its answer")
  assert.equal(look()[0].will, "grow")
  assert.equal(await o.ask("a", 28700), "sent")
  assert.deepEqual(e.log.splice(0), ["count", "count", "load 48k"])
  assert.deepEqual([e.seen[0].state, e.seen[0].next, look()], ["grows", 48 * K, []], "the card says that it loads")
  assert.equal(await o.ask("a", 48000), "sent")
  assert.equal(e.now, 64 * K)
  assert.equal(look()[0]?.next, 96 * K)
  assert.equal(look()[0]?.will, "shorten", "the setting ends here")
  choose(look()[0].id, "grow")
  assert.equal(await o.ask("a", 62000), "sent")
  assert.deepEqual([e.now, look()], [96 * K, []], "more than the setting allows, because somebody chose it")
  assert.equal(await o.ask("a", 76000), "sent")
  assert.deepEqual([look()[0].limit, look()[0].will], [64 * K, "shorten"], "and after that the setting counts again")
  o.shortened("a")
  assert.equal(await o.ask("a", 9000), "sent")
  assert.equal(e.now, 32 * K, "after shortening the usual size is enough")
  e.log.length = 0
  assert.equal(await o.ask("a", 50000), "sent")
  assert.deepEqual(e.log, ["count", "load 64k"], "a long text takes two steps at once")
  o.part.end()
})

test("a choice counts for this chat and this size only, and OpenCode knows it before the next question", async () => {
  await fresh()
  const e = llama()
  const o = await opencode(e)
  await o.ask("a", 26000)
  choose(look()[0].id, "grow")
  assert.equal(look()[0].will, "grow")
  await new Promise((done) => setTimeout(done, 1200))
  assert.equal(o.model.limit.context, 48 * K, "within a second, nobody has to write something")
  assert.equal(await o.ask("a", 30000), "sent")
  assert.equal(e.now, 48 * K)
  assert.equal(await o.ask("a", 38000), "sent")
  assert.equal(look()[0].will, "shorten", "for the next step it is asked again")
  assert.equal(await o.ask("b", 5000), "sent")
  assert.deepEqual([e.now, o.model.limit.context], [32 * K, 32 * K], "another chat writes as fast as always")
  o.working.add("a")
  assert.equal(await o.ask("a", 38000), "sent")
  assert.equal(await o.ask("b", 5000), "sent")
  assert.equal(e.now, 48 * K, "but nothing is taken from a chat that works")
  assert.equal(o.model.limit.context, 48 * K, "and the other one may use the room as long as it is there")
  choose("a/49152", "grow")
  await new Promise((done) => setTimeout(done, 1200))
  assert.equal(o.model.limit.context, 64 * K)
  assert.match(await o.ask("b", 46000), /exceeds the available context size \(49152 tokens\)/, "but it does not make the model load again, nobody chose that for it")
  choose("a/49152", "now")
  assert.equal(look()[0].state, "shortens", "OpenCode finishes its step first")
  o.shortened("a")
  assert.deepEqual(look(), [], "at once, not only after the next answer")
  assert.throws(() => choose("a/32768", "anything"))
  o.part.end()
})

test("without enough RAM it is shortened. A question that is still too long is not refused forever", async () => {
  await fresh({ qwen: 48 * K })
  const e = llama({ ram: false })
  const o = await opencode(e)
  assert.match(await o.ask("a", 30000), /exceeds the available context size \(32768 tokens\)/)
  assert.deepEqual(e.log, ["count", "load 48k"])
  assert.equal(e.now, 32 * K)
  o.shortened("a")
  assert.equal(await o.ask("a", 9000), "sent")
  assert.match(await o.ask("a", 40000), /exceeds/)
  o.shortened("a")
  assert.equal(await o.ask("a", 40000), "sent", "llama.cpp says no itself")
  await o.ask("a", 27000)
  writeFileSync(path.join(HOME, "llama-needs.json"), JSON.stringify({ qwen: { sizes: { [32 * K]: 1e9, [48 * K]: 5e14 } } }))
  assert.equal(look()[0].limit, 48 * K)
  assert.equal(look()[0].more, 16 * K * 1000, "RAM and VRAM together, not what llama.cpp said about RAM")
  assert.ok(look()[0].missing > 4e14 && look()[0].missing < 5e14, "what is free now helps")
  assert.equal(look()[0].will, "shorten", "the setting alone does not take RAM that is missing")
  choose("a/32768", "grow")
  assert.equal(look()[0].will, "grow")
  assert.equal(await o.ask("a", 30000), "sent")
  assert.equal(e.now, 48 * K, "somebody was told what is missing and wants it anyway")
  o.part.end()
  await fresh({ qwen: 64 * K })
  const more = llama({ ram: false })
  const p = await opencode(more)
  await p.ask("a", 27000)
  choose("a/32768", "grow")
  assert.equal(await p.ask("a", 30000), "sent")
  assert.equal(more.now, 48 * K)
  assert.match(await p.ask("a", 46000), /exceeds the available context size \(49152 tokens\)/, "nobody was told what is missing for 64k")
  assert.equal(more.now, 48 * K)
  p.part.end()
})

test("titles are left alone, and after a restart a chat gets its size again", async () => {
  await fresh({ qwen: 48 * K })
  const e = llama()
  const o = await opencode(e)
  await o.ask("a", 30000)
  assert.equal(await o.ask("a", 40000, "title"), "sent")
  o.part.end()
  const again = llama()
  const p = await opencode(again)
  assert.equal(p.model.limit.context, 32 * K, "OpenCode's own settings came later")
  await new Promise((done) => setTimeout(done, 1200))
  assert.equal(p.model.limit.context, 48 * K, "corrected without a message")
  assert.equal(await p.ask("a", 31000), "sent")
  assert.deepEqual(again.log, ["load 48k"], "at once, not first with the usual size")
  assert.equal(JSON.parse(readFileSync(path.join(HOME, "llama-chats.json"), "utf8")).a.grown, 48 * K)
  await p.ask("a", 38000)
  assert.equal(look()[0].limit, 48 * K)
  again.usual = 64 * K // somebody took a larger one in /models
  await setting({ qwen: 48 * K })
  assert.equal(await p.ask("a", 31000), "sent")
  assert.equal(again.now, 64 * K)
  await p.ask("a", 50000)
  assert.equal(look()[0].limit, undefined, "smaller than the usual size, so it is no limit")
  p.part.end()
})
