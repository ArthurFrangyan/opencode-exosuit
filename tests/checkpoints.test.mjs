// The lines for a model in llama.cpp, and its name. The numbers of the levels come from src/engines, here they are made up.
import assert from "node:assert/strict"
import path from "node:path"
import test from "node:test"
import { home } from "./fake.mjs"

home()
const { llamaLines } = await import("../src/models/checkpoints.js")
const { titleOf } = await import("../src/models/llama.js")
const { moved, pages, sketch, stepsOf } = await import("../src/models/pages.js")
const { right } = await import("../src/models/right.js")

const MB = 1024 ** 2
const at = (each) => (context, checkpoints) => ({ ram: checkpoints * each, save: (context / 1024) * 17 * MB + checkpoints * each })
const plan = (counts, each = 50 * MB) => ({ at: at(each), levels: (context) => Object.entries(counts).map(([key, checkpoints]) => ({ key, checkpoints, step: 8192, ...at(each)(context, checkpoints) })) })
const QWEN = { most: 262144, measured: true, plan: plan({ least: 3, less: 7, balanced: 10, more: 14 }) }
const START = { context: 32, level: "balanced", mapping: false, note: "", thinking: "none", cap: 2000, temperature: 0.7, output: 4096, steps: true, text: true, files: true, tried: {} }
const kit = (f, name = "Qwen") => pages({ row: { name, id: "qwen", value: { providerID: "llama", modelID: "Qwen3.5-4B-Q4_K_M" }, f: { has: ["tools"] } }, id: "direct", mark: "direct", known: sketch({ thinks: true, now: "none" }), all: { steps: true, text: true, files: true, thinking: 2000 }, parts: { guards: true, functions: true }, mine: llamaLines(f) })
const all = (values, f = QWEN) => kit(f)("more", values)
const line = (name, values, f) => all(values, f).find((l) => l.name?.trim() === name)
const shown = (name, values) => line(name, values).show(line(name, values).get(values))

test("a level goes from the least RAM to the most, and brings its numbers", () => {
  const level = line("Checkpoints", START)
  assert.deepEqual(level.steps, ["least", "less", "balanced", "more"])
  const more = level.set(START, moved(level, START, 1))
  assert.deepEqual([shown("Checkpoints", more), shown("Number", more)], ["More RAM", "14"])
  assert.equal(moved(level, more, 1), "more", "nothing behind the last one")
  const less = level.set(START, moved(level, START, -1))
  assert.deepEqual([shown("Checkpoints", less), shown("Number", less), shown("Step", less), line("RAM", less).fixed], ["Save RAM", "7", "8,192", "up to 350 MB"])
  assert.match(level.notes("less", less).join(" "), /answer with 4 or more tool steps\. Chats up to 894 MB get a copy on the disk/)
})
test("a number of your own turns it into Own, and a level brings the others back", () => {
  const own = line("Number", START).set(START, 12)
  assert.deepEqual([shown("Checkpoints", own), shown("Number", own), shown("Step", own), line("RAM", own).fixed], ["Own", "12", "8,192", "up to 600 MB"])
  assert.deepEqual(line("Checkpoints", own).steps, ["least", "less", "balanced", "more", "own"])
  const back = line("Checkpoints", own).set(own, "balanced")
  assert.equal(shown("Number", back), "10")
  assert.equal(shown("Number", line("Checkpoints", back).set(back, "own")), "12", "and yours are still there")
  assert.equal(shown("Step", line("Step", back).set(back, 5000)), "5,000")
  assert.equal(shown("Number", line("Step", back).set(back, 5000)), "10", "the other number is the one that was seen")
})
test("typed numbers have to make sense", () => {
  assert.deepEqual(line("Number", START).read("12"), { value: 12 })
  assert.ok(line("Number", START).read("0").wrong && line("Step", START).read("12").wrong)
  assert.ok(stepsOf(line("Number", START), { ...START, level: "own", checkpoints: 11, step: 8192 }).includes(11), "a number between two steps is a step too")
})
test("one level: nothing to change there. No checkpoints: it says so, and no line is missing", () => {
  assert.equal(line("Checkpoints", START, { plan: plan({ balanced: 10 }, 10 * MB) }).steps, undefined)
  const names = (lines) => lines.map((l) => l.name).filter(Boolean)
  for (const [f, text] of [[{ plan: plan({}) }, "not needed"], [{}, "not known"]]) {
    assert.deepEqual(names(all(START, f)), names(all(START)))
    assert.equal(line("Checkpoints", START, f).fixed, text)
  }
})
test("a long name moves nothing below it", () => {
  const rows = (name) => {
    const lines = right({ row: { name, value: {}, model: { at: "local", can: [], written: {} } }, page: "more", items: kit(QWEN, name)("more", START), say: "", at: "level", first: START, now: START }, { width: 49, height: 26 })
    return lines.findIndex((l) => l.text.includes("Checkpoints"))
  }
  assert.equal(rows("Ministral-3-3B-Instruct-2512-BF16-3MPER0RR-abliterated"), rows("Qwen3.5-4B"))
})
test("the page of a model in llama.cpp is the one of Ollama, only the lines of the program are different", () => {
  const names = (page) => kit(QWEN)(page, START).map((l) => l.name?.trim()).filter(Boolean)
  assert.deepEqual(names("main"), ["Thinking", "Temperature", "Context", "Memory", "When full", "Guards", "Note", "More ..."], "the memory stands where a model of Ollama has its speed, so nothing moves")
  assert.deepEqual(names("more"), ["Longest answer", "Functions", "Single guards", "Checkpoints", "RAM", "Number", "Step", "Memory mapping", "Numbers ...", "What works ..."])
  assert.ok(kit(QWEN)("main", START).find((l) => l.key === "more").of.includes("checkpoints"), "a change behind it is marked there")
})
test("a full chat is shortened, or it grows to a size that is larger than the context", () => {
  const full = (values, f = QWEN) => kit(f)("main", values).find((l) => l.name === "When full")
  assert.deepEqual([full(START).get(START), full(START).show(0), full(START).steps.slice(0, 3)], [0, "shorten", [0, 48, 64]])
  const more = full(START).set(START, 48)
  assert.equal(full(more).show(full(more).get(more)), "grow to 48k")
  assert.equal(full({ ...more, context: 64 }).get({ ...more, context: 64 }), 0, "the context has this size already")
  assert.deepEqual(full(START, { ...QWEN, most: 32768 }).steps, [0], "the model cannot do more")
})
test("the largest context stands behind the line, and when full it can grow up to it", () => {
  const line = llamaLines({ ...QWEN, context: 32768 }).context
  assert.deepEqual([line.after, line.steps.at(-1)], ["of 256k", 256])
  assert.equal(llamaLines({ ...QWEN, most: undefined }).context.after, "", "nobody knows it: then nothing stands there")
  const full = (values) => kit(QWEN)("main", values).find((l) => l.name === "When full")
  assert.match(full(START).notes(0).join(" "), /It can grow up to 256k\.$/)
  assert.match(full({ ...START, context: 256 }).notes(0).join(" "), /as large as this model can do\.$/)
})
test("the memory line says what the whole model takes, and the context which size fits right now", () => {
  const GB = 1024 ** 3
  // Like Qwen 3.5 4B: 3.1 GB of files, 0.9 GB for 32k, 1.7 GB for the rest. 4.2 GB of the card can be used
  const world = ({ ram = 3, all = 15.9, used = true, rest = 1.7 } = {}) => () => ({
    model: 3.1 * GB, free: (4.2 + ram) * GB, total: (4.2 + all) * GB,
    at: (tokens, { level } = {}) => {
      const chat = (0.9 + ((tokens / 1024 - 32) * 5.7) / 224) * GB
      const memory = 3.1 * GB + chat + (level === "least" ? rest - 0.4 : rest) * GB
      return { memory, chat, missing: used ? Math.max(0, memory - (4.2 + ram) * GB) : undefined, never: memory - 4.2 * GB > all * GB }
    },
  })
  const see = (room, more = {}) => {
    const v = { ...START, ...more }
    const { context, memory } = llamaLines({ ...QWEN, context: 32768 }, room)
    const line = memory(v)
    return { line: line.fixed ?? line.texts(), parts: line.notes?.().join(" "), context: context.notes(v.context, v).join(" ") }
  }
  const small = see(world())
  assert.deepEqual(small.line, ["5.7 GB  of 7.2 GB free", "5.7 GB"])
  assert.equal(small.parts, "Model 3.1 GB, context 0.9 GB, the rest 1.7 GB. The graphics card is filled first, then RAM.")
  assert.equal(small.context, "Up to 64k fits right now. How much it can keep in mind.")
  const large = see(world(), { context: 256 })
  assert.deepEqual(large.line, ["11.4 GB  4.2 GB of RAM missing right now", "11.4 GB  4.2 GB of RAM missing", "11.4 GB"], "shorter words with less room")
  assert.equal(large.context, "Up to 64k fits right now. Closing other programs makes room for more.")
  assert.equal(see(world({ ram: 9 }), { context: 256 }).context, "All sizes fit right now. How much it can keep in mind.")
  assert.match(see(world({ ram: 0.5 })).context, /^No size fits right now\. Closing/)
  assert.equal(see(world({ all: 7 }), { context: 256 }).context, "Too much for this PC, also with everything closed. Up to 64k fits right now.", "closing programs would not be enough")
  const first = see(world({ used: false }), { context: 256 })
  assert.deepEqual([first.line, first.context], [["about 11.4 GB  only 7.2 GB free", "about 11.4 GB"], "The memory is an estimate until the first use. How much it can keep in mind."], "the sentence that matters is the first one, because the second one can be cut")
  assert.deepEqual(see(world({ used: false })).line[0], "about 5.7 GB  of 7.2 GB free")
  assert.deepEqual(see(world(), { runs: "ollama", context: 256 }), { line: "not known", parts: undefined, context: "How much it can keep in mind. " }, "of Ollama nobody knows it, so nothing about llama.cpp is said")
  assert.equal(see(world(), { level: "least" }).line[0], "5.3 GB  of 7.2 GB free", "a level that is not saved yet counts too")
  assert.deepEqual(see(() => undefined), { line: "not known", parts: undefined, context: "How much it can keep in mind. llama.cpp has to load the model again after a change." })
  // Rounded one by one, the parts would sometimes not be the sum in the line
  const [sum, ...parts] = (({ line, parts }) => [line[0], parts].join(" ").match(/\d+\.\d(?= GB)/g).map(Number))(see(world({ rest: 1.64 }), { context: 48 })).toSpliced(1, 1)
  assert.equal(parts.reduce((all, n) => all + n * 10, 0).toFixed(0), (sum * 10).toFixed(0))
})
test("memory mapping is there for every model, and changes nothing else", () => {
  for (const f of [QWEN, { plan: plan({}) }, {}]) {
    const mapping = line("Memory mapping", START, f)
    assert.deepEqual([mapping.show(mapping.get(START)), moved(mapping, START, 1), moved(mapping, START, -1)], ["off", true, false])
    const on = mapping.set(START, true)
    assert.deepEqual(on, { ...START, mapping: true })
    assert.ok(!line("Checkpoints", START).of.includes("mapping"), "the checkpoints are not marked as changed")
    assert.match(mapping.notes(false).join(" "), /^Fast\. /)
    assert.match(mapping.notes(true).join(" "), /slower.*Windows can take the RAM back/)
  }
  assert.ok(kit(QWEN)("main", START).find((l) => l.key === "more").of.includes("mapping"), "a change behind it is marked there")
})
test("nobody measured this model: then no number of tool steps is said", () => {
  const level = line("Checkpoints", START, { ...QWEN, measured: false })
  assert.doesNotMatch(level.notes("balanced", START).join(" "), /\d+ or more/)
})
test("a small window shows the level together with its numbers", () => {
  const seen = (at, height) => {
    const row = { name: "Qwen", value: {}, model: { at: "local", can: [], written: {} } }
    return right({ row, page: "more", items: all(START), say: "", at, first: START, now: START, alone: true }, { width: 50, height }).map((l) => l.text)
  }
  for (const height of [10, 12, 14, 16, 30])
    for (const at of ["level", "checkpoints", "step"]) for (const name of ["Checkpoints", "RAM", "Number", "Step"]) assert.ok(seen(at, height).some((text) => text.includes(name)), `${name}, height ${height}, at ${at}`)
})
test("the name comes from the file, who packed it only from a folder that says it", () => {
  const file = (...parts) => path.join("models", ...parts)
  assert.deepEqual(titleOf({ id: "a", file: file("somebody", "Model-4B-it-GGUF", "Model-4B-it-UD-Q4_K_XL.gguf"), quant: "UD-Q4_K_XL" }), { name: "Model-4B-it", packing: "UD-Q4_K_XL", by: "somebody" })
  assert.deepEqual(titleOf({ id: "a", file: file("my", "folder", "Model.Q4_K_M.gguf"), quant: "Q4_K_M" }), { name: "Model", packing: "Q4_K_M", by: "" })
  assert.equal(titleOf({ id: "a", file: file("x.gguf"), name: "My model" }).name, "My model")
})
