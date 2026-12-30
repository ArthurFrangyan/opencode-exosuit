// The cards in the chat: what they say and which answers there are. How they look is only seen in OpenCode.
import assert from "node:assert/strict"
import test from "node:test"
import { full } from "../src/notices/full.js"
import { progress } from "../src/notices/progress.js"
import { room, sums } from "../src/notices/room.js"

const MB = 1024 ** 2, K = 1024
const WAITS = { id: "1", chat: "c", state: "waits", why: "memory", before: 0, need: 8154 * MB, vram: 4288 * MB, ram: 3017 * MB, canClose: true, jobs: 2 }
const NEAR = { id: "2", chat: "c", state: "near", used: 23 * K, size: 32 * K, next: 48 * K, now: 64, then: 35, will: "shorten" }
const did = []
const act = (what) => did.push(what)
const labels = (card) => card.asks.answers.map((a) => a.label)
const answer = (question, label) => question.answers.find((a) => a.label === label)

test("free and missing together are what is needed", () => {
  for (const ram of [3017 * MB, 3017.4 * MB, 0]) {
    const s = sums({ ...WAITS, ram, need: 8153.7 * MB, vram: 4287.6 * MB })
    assert.deepEqual([s.free + s.missing, s.vram + s.ram], [s.need, s.free])
  }
  assert.equal(sums({ ...WAITS, ram: 9000 * MB }).missing, 0)
})
test("memory is missing: the first answer changes nothing", () => {
  const card = room(WAITS, "Qwen", act)
  assert.equal(card.text[0], "Waiting: 849 MB of memory missing")
  assert.equal(card.itself, true)
  assert.deepEqual(labels(card), ["Wait in line", "Start now", "Close ComfyUI"])
  assert.equal(card.asks.answers[0].run, undefined)
  assert.deepEqual(labels(room({ ...WAITS, canClose: false }, "Qwen", act)), ["Wait in line", "Start now"])
})
test("ComfyUI: only what is lost for good is asked once more", () => {
  did.length = 0
  assert.equal(answer(room({ ...WAITS, jobs: 0 }, "Qwen", act).asks, "Close ComfyUI").run(), undefined)
  assert.deepEqual(did, ["close"])
  const again = answer(room(WAITS, "Qwen", act).asks, "Close ComfyUI").run()
  assert.deepEqual([did.length, again.answers[0].label], [1, "Close it when it is done"])
  again.answers.forEach((a) => a.run())
  assert.deepEqual(did.slice(1), ["close later", "close"])
  const later = room({ ...WAITS, closing: true, jobs: 1 }, "Qwen", act)
  assert.equal(later.text.at(-1), "ComfyUI closes when its 1 job is done.")
  assert.equal(labels(later).at(-1), "Keep ComfyUI open")
})
test("waiting for somebody else opens no question by itself", () => {
  const card = room({ ...WAITS, why: "chat", before: 2, canClose: false }, "Qwen", act)
  assert.deepEqual([card.text[0], card.itself, card.asks], ["Waiting: another chat is being answered, 2 before you", undefined, undefined])
  assert.match(room({ ...WAITS, why: "comfyui" }, "Qwen", act).text[0], /ComfyUI is working, you are next/)
  assert.match(room({ ...WAITS, why: "workflow" }, "Qwen", act).text[0], /a workflow is running, you are next/)
})
test("while it loads, tab goes back to the line", () => {
  did.length = 0
  const card = room({ ...WAITS, state: "loads" }, "Qwen", act)
  card.tab.run()
  assert.deepEqual([card.asks, did], [undefined, ["back"]])
})
test("a nearly full chat: only a few words, and they say what happens anyway", () => {
  const card = full(NEAR, "Qwen", act)
  assert.deepEqual([card.small, card.itself], ["shortens when full", undefined])
  assert.equal(card.tells, "This chat is nearly full. When it is full, it gets shortened. Press tab to change that.")
  assert.deepEqual(labels(card), ["Shorten when it is full", "Shorten now", "More room when it is full: 48k tokens"])
  const grows = full({ ...NEAR, will: "grow" }, "Qwen", act)
  assert.equal(grows.small, "grows to 48k when full")
  assert.match(grows.tells, /it gets more room: 48k tokens\. Press tab/)
  assert.deepEqual(labels(grows), ["More room when it is full: 48k tokens", "Shorten when it is full", "Shorten now"])
  assert.match(grows.text[1], /more room: 48k tokens/)
})
test("more room has a price, and more than the limit is possible", () => {
  const price = (change) => full({ ...NEAR, ...change }, "Qwen", act).asks.answers.find((a) => a.value === "grow").description
  assert.equal(price({}), "Slower: 35 instead of 64 tokens/s, and takes more memory")
  assert.equal(price({ then: undefined, more: 466 * MB }), "Slower, and takes about 466 MB more memory")
  assert.equal(price({ then: undefined, size: 64 * K, next: 96 * K, limit: 64 * K }), "Above your limit of 64k. Slower, and takes more memory")
  assert.doesNotMatch(price({ limit: 64 * K }), /limit/)
  // How much is missing changes all the time, so it stands in the card
  assert.equal(full({ ...NEAR, missing: 0 }, "Qwen", act).text.length, 2)
  assert.match(full({ ...NEAR, missing: 434 * MB }, "Qwen", act).text[2], /^For 48k, 434 MB of RAM are missing/)
  assert.doesNotMatch(price({ missing: 434 * MB }), /434/)
})
test("while it grows or is shortened there is nothing to choose", () => {
  const [grows, shortens] = ["grows", "shortens"].map((state) => full({ ...NEAR, state }, "Qwen", act))
  assert.match(grows.text[0], /Loading with more room: 48k/)
  assert.deepEqual([grows.small, shortens.small], [undefined, "is being shortened"])
  assert.deepEqual([grows.tells, shortens.tells], [undefined, undefined])
  for (const card of [grows, shortens]) assert.deepEqual([card.asks, card.itself, card.hints], [undefined, undefined, []])
})
test("the largest size of the model: it says so", () => {
  const card = full({ ...NEAR, size: 256 * K, next: undefined, will: "grow", missing: undefined }, "Qwen", act)
  assert.deepEqual(labels(card), ["Shorten when it is full", "Shorten now"])
  assert.equal(card.small, "shortens when full")
  assert.match(card.text[1], /shortened\. 256k is the most this model can do/)
})

const FLOW = { id: "f", chat: "c", name: "free-picture", state: "works", ran: 240, counted: 240, usual: 240, done: 2, total: 4, files: 2, told: true, quiet: 1, job: { word: "draws", part: 1, parts: 1, step: 10, steps: 20 } }
const seen = (change) => progress({ ...FLOW, ...change }, act).line.parts.join(" · ")

test("a workflow: how far it is, in one line", () => {
  assert.equal(seen({}), "2 of 4 done · drawing 50 % · about 4 min left")
  assert.equal(seen({ state: "waits", ran: undefined, done: 0 }), "waits for its turn")
  assert.equal(seen({ state: "waits" }), "2 of 4 done · waits for its turn")
  assert.equal(seen({ state: "stops", quiet: 400 }), "2 of 4 done · stopping")
  assert.equal(seen({ done: 0, job: { word: "loads" } }), "0 of 4 done · loading")
  assert.equal(seen({ done: 1 }), "1 of 4 done · drawing 50 %", "the time that is left is a guess before the second one")
  assert.equal(seen({ ran: 300 }), "2 of 4 done · drawing 50 % · about 3 min left", "it goes down while the third one is made")
  assert.equal(seen({ ran: 500 }), "2 of 4 done · drawing 50 %", "longer than the others: nobody knows")
  assert.equal(seen({ done: 3, total: undefined, job: undefined }), "3 done")
  assert.equal(seen({ done: 30, total: 100, job: undefined }), "30 % done · about 9 min left")
  assert.equal(seen({ job: { ...FLOW.job, parts: 2 } }), "2 of 4 done · drawing 50 %, part 1 of 2 · about 4 min left")
  assert.equal(seen({ done: 4, job: { word: "saves" } }), "4 of 4 done · saving")
  assert.equal(seen({ done: 0, total: 1, job: { word: "works", part: 1, parts: 1, step: 9, steps: 18 } }), "0 of 1 done · working 50 %")
  assert.equal(seen({ done: undefined, total: undefined, job: undefined, ran: 5 }), "running")
})
test("it does not go on: first only the line says so, then somebody can choose", () => {
  assert.equal(seen({ quiet: 130 }), "2 of 4 done · nothing new for 2 min")
  assert.equal(progress({ ...FLOW, quiet: 299 }, act).asks, undefined)
  did.length = 0
  const card = progress({ ...FLOW, quiet: 300 }, act)
  assert.match(card.tells, /^free-picture: nothing new for 5 min\. Press tab/)
  assert.equal(card.itself, undefined)
  assert.deepEqual(labels(card), ["Keep waiting", "Stop it"])
  assert.equal(card.asks.answers[0].run, undefined)
  assert.equal(card.asks.answers[1].description, "The 2 finished ones are kept")
  card.asks.answers[1].run()
  assert.deepEqual(did, ["stop"])
  assert.equal(progress({ ...FLOW, quiet: 300, files: 0 }, act).asks.answers[1].description, "What is not finished is lost", "it says 2, but no file is there")
  assert.equal(progress({ ...FLOW, quiet: 400 }, act).id, card.id)
  assert.notEqual(progress({ ...FLOW, quiet: 300, done: 3 }, act).id, card.id, "it went on and stands still again")
})
test("after esc it can be stopped at once, and nothing opens by itself", () => {
  did.length = 0
  const card = progress({ ...FLOW, esc: true }, act)
  assert.equal(card.line.parts.join(" · "), "2 of 4 done · drawing 50 % · about 4 min left", "the line stays as it was")
  assert.deepEqual([card.tells, card.itself, labels(card)], [undefined, undefined, ["Keep going", "Stop it"]])
  assert.equal(card.asks.answers[0].run, undefined)
  card.asks.answers[1].run()
  assert.deepEqual(did, ["stop"])
  assert.equal(progress({ ...FLOW, esc: true, done: 3 }, act).id, card.id, "the question stays open while it goes on")
  assert.deepEqual(labels(progress({ ...FLOW, esc: true, told: false, ran: 125 }, act)), ["Keep going", "Stop it"], "also if it does not say how far it is")
  assert.match(progress({ ...FLOW, esc: true, quiet: 300 }, act).tells, /nothing new for 5 min/, "when it stands still, that counts more")
  assert.equal(progress({ ...FLOW, esc: true, state: "stops" }, act).asks, undefined)
})
test("a question that waits for a workflow can stop it", () => {
  let stopped = 0
  const flow = { name: "free-picture", stop: () => void stopped++ }
  const waits = (change, flow) => room({ id: "q", chat: "c", state: "waits", before: 0, need: 1, vram: 1, ram: 1, ...change }, "Qwen", act, flow)
  for (const why of ["workflow", "comfyui"]) assert.deepEqual(labels(waits({ why }, flow)), ["Wait in line", "Stop free-picture"])
  assert.deepEqual(labels(waits({ why: "comfyui", canClose: true }, flow)), ["Wait in line", "Stop free-picture", "Close ComfyUI"])
  assert.equal(waits({ why: "chat" }, flow).asks, undefined, "it does not wait for the workflow")
  assert.equal(waits({ why: "workflow" }).asks, undefined)
  assert.ok(!labels(waits({ why: "memory" }, flow)).includes("Stop free-picture"))
  waits({ why: "workflow" }, flow).asks.answers[1].run()
  assert.equal(stopped, 1)
})
test("one that does not say how far it is: only its time counts", () => {
  const silent = { told: false, done: undefined, total: undefined, job: undefined, quiet: 900 }
  assert.equal(seen({ ...silent, ran: 125 }), "running for 2 min · usually 4 min")
  assert.equal(seen({ ...silent, ran: 20, usual: undefined, job: { word: "loads" } }), "loading", "a single picture says nothing before its first step")
  assert.equal(seen({ ...silent, ran: 125, job: { word: "loads" } }), "loading · running for 2 min · usually 4 min")
  assert.equal(seen({ ...silent, ran: 20, usual: undefined, job: { word: "works" } }), "running")
  const asks = (change) => Boolean(progress({ ...FLOW, ...silent, ...change }, act).asks)
  assert.deepEqual([asks({ ran: 470 }), asks({ ran: 480 })], [false, true], "twice as long as usual")
  assert.deepEqual([asks({ usual: 20, ran: 290 }), asks({ usual: 20, ran: 300 })], [false, true], "at least 5 minutes")
  assert.deepEqual([asks({ usual: undefined, ran: 890 }), asks({ usual: undefined, ran: 900 })], [false, true])
})
