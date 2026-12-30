// What the window of /shutdown says. It must never be easy to end something by accident, and never say more than is known.
import assert from "node:assert/strict"
import test from "node:test"
import { choices, line, result, says } from "../src/shutdown/words.js"

const IDLE = [{ id: "opencode", windows: 2, working: 0 }, { id: "llama", model: "Qwen3.5-4B", working: 0 }, { id: "comfyui", working: 0 }]
const ids = (list, width = 56) => choices(list, width).map((c) => c.id)

test("each program says what it does, and what is not known is not guessed", () => {
  assert.deepEqual(IDLE.map((p) => says(p)[0]), ["2 windows", "Qwen3.5-4B · not working", "open · not working"])
  assert.equal(says({ id: "opencode", windows: 1, working: 1 })[0], "1 window · 1 is answering")
  assert.equal(says({ id: "opencode", windows: 3, working: 2 })[0], "3 windows · 2 are answering")
  assert.equal(says({ id: "comfyui", working: 3 })[0], "working · 2 waiting")
  assert.equal(says({ id: "comfyui" })[0], "not known, it does not answer")
  assert.deepEqual([says({ id: "llama", working: 0 })[0], says({ id: "llama", working: 0, loading: true })[0], says({ id: "ollama", model: "A", working: 0, loading: true })[0]], ["no model loaded", "loads a model", "A · loading"])
  assert.equal(says(IDLE[0], "closing")[0], "closing …")
})
test("it begins on Go back, and asks more carefully when something is working", () => {
  assert.deepEqual(ids(IDLE), ["back", "now"])
  assert.deepEqual(ids([...IDLE.slice(1), { id: "opencode", windows: 1, working: 1 }]), ["back", "wait", "now"])
  assert.deepEqual(ids([{ id: "llama", working: 0, loading: true }]), ["back", "wait", "now"], "a model that is loaded is work too")
  assert.deepEqual(ids([{ id: "comfyui" }]), ["back", "wait", "now"], "it does not answer, so it may be working")
  assert.deepEqual(ids([{ id: "comfyui", working: 1, gone: true }]), ["back", "now"])
  assert.ok(choices([{ id: "comfyui", working: 1 }], 56).every((c) => /Your chats are kept\.$/.test(c.note)))
})
test("everything fits into every window, and no name is cut", () => {
  const long = [{ id: "llama", model: "Ministral-3-3B-Instruct-2512-BF16-3MPER0RR-abliterated", working: 1 }, { id: "comfyui", working: 12 }, { id: "comfyui" }, { id: "opencode", windows: 12, working: 11 }]
  for (let width = 40; width <= 56; width++) {
    for (const p of long) assert.ok(line(p, width).length <= width && !line(p, width).includes("…"), `${width}: ${line(p, width)}`)
    for (const c of choices(long, width)) assert.ok(c.text.length <= width - 2, c.text)
  }
})
test("the last words say what is still open, and why", () => {
  const all = [{ id: "llama", closed: true }, { id: "comfyui", closed: false, why: "you opened it yourself" }, { id: "opencode", windows: 2, closed: true }]
  assert.equal(result(all), "Ended:       llama.cpp, 2 OpenCode windows\nStill open:  ComfyUI, because you opened it yourself")
  assert.equal(result(all.filter((p) => p.closed)), "Ended:       llama.cpp, 2 OpenCode windows")
  assert.equal(result([{ id: "ollama", closed: false }]), "Still open:  Ollama")
})
