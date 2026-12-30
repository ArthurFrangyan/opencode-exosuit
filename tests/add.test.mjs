import assert from "node:assert/strict"
import { test } from "node:test"
import { beforeLines, busyLines, enough, findLines, sizeLines, whatLines } from "../src/models/add-view.js"
import { licenceName, locate } from "../src/models/download.js"
import { pickSizes, search, weightOf } from "../src/models/search.js"

test("names, commands and links all lead to the same place", () => {
  for (const text of ["qwen3.5:4b", " ollama run qwen3.5:4b ", "ollama pull qwen3.5:4b", "https://ollama.com/library/qwen3.5:4b", "registry.ollama.ai/library/qwen3.5:4b"]) assert.equal(locate(text).id, "qwen3.5:4b", text)
  for (const text of ["hf.co/some/Model-4B-GGUF", "https://huggingface.co/some/Model-4B-GGUF/", "https://huggingface.co/some/Model-4B-GGUF/tree/main", "https://huggingface.co/some/Model-4B-GGUF?library=ollama"]) assert.equal(locate(text).id, "hf.co/some/Model-4B-GGUF:latest", text)
  assert.equal(locate("phi4-mini").id, "phi4-mini:latest")
  assert.equal(locate("somebody/model:7b").repo, "somebody/model")
})

test("nothing else is asked for", () => {
  for (const text of ["", "two words", "https://example.com/a/b", "hf.co/only-one", "../../secret", "a/../b", "hf.co/a/b/c", "model; rm", "a:b:c"]) assert.equal(locate(text), undefined, text)
})

test("licences are called by their name", () => {
  assert.equal(licenceName("\n   Apache License\n   Version 2.0, January 2004"), "Apache 2.0")
  assert.equal(licenceName("Somebody.\nCopyright (c) Somebody.\n\nMIT License"), "MIT")
  assert.equal(licenceName("\nOwn Terms of Use\nmore"), "Own Terms of Use")
})

const list = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, name: `Some Model With A Rather Long Name ${i}`, page: `huggingface.co/somebody/A-Rather-Long-Name-${i}-GGUF`, downloads: 1234 * i, is: ["all", "part", "big", undefined][i % 4], about: "Good with code and files." }))
const one = { name: "Some Model", page: "huggingface.co/somebody/A-Rather-Long-Name-GGUF", bytes: 3.3e9, licence: "MIT", folder: "/data/some/rather/long/folder/for/ollama/models", free: 50e9, is: "all", memory: 6, about: "Good with code." }

test("every page fits, and the marked line is always there", () => {
  for (const width of [27, 34, 44, 56]) for (const height of [8, 12, 26]) {
    const space = { width, height }
    const fits = (lines, what) => assert.ok(lines.length <= height && lines.every((l) => l.text.length <= width), `${what} ${width}x${height}`)
    for (const at of ["local", "online"]) fits(whatLines({ at, services: at === "local" }, space), at)
    let below
    for (const { id } of list) {
      const lines = findLines({ list, at: id, state: "found", memory: 6 }, space)
      fits(lines, id)
      assert.ok(lines.some((l) => l.key === id), `${id} ${width}x${height}`)
      const place = lines.findIndex((l) => l.text === "")
      assert.equal(below ??= place, place, "the explanation keeps its place, whatever is marked")
    }
    for (const state of ["tried", "searching", "found", "huggingface.co does not answer."]) fits(findLines({ list: [], state }, space), state)
    const sizes = { name: "Some Model", page: one.page, list: [{ id: "Q3_K_M", bytes: 2e9, is: "all" }, { id: "Q4_K_M", bytes: 3e9, is: "all" }], mark: "Q4_K_M", at: "Q4_K_M", memory: 6 }
    for (const more of [{}, { list: undefined }, { error: "It does not show its files." }]) fits(sizeLines({ ...sizes, ...more }, space), "sizes")
    for (const more of [{ percent: 34 }, { percent: 0 }, { failed: "the line was cut" }]) fits(busyLines({ name: "Some Model", ...more }, space), "busy")
    for (const more of [{}, { bytes: undefined }, { error: "There is no such model." }, { free: 4e9 }, { elsewhere: true, free: undefined }]) fits(beforeLines({ ...one, ...more }, space), "before")
    const long = "Long-Model-3-3B-Instruct-2512-BF16-MOREWORDS-reasoning Q4_K_M"
    for (const lines of [beforeLines({ ...one, name: long }, space), busyLines({ name: long, percent: 5 }, space), sizeLines({ ...sizes, name: long }, space)]) {
      fits(lines, "a long name")
      assert.ok(lines.filter((l) => l.tone === "strong").map((l) => l.text.trim()).join("").replaceAll(" ", "").includes(long.replace(" ", "")), "a long name is there completely")
    }
  }
})

test("how big a model is can be seen in its name", () => {
  const billions = (name) => Math.round((weightOf(name) ?? 0) / 0.65e9)
  assert.deepEqual(["Qwen3.5-4B-GGUF", "gemma-4-E4B-it", "Qwen4-35B-A3B", "mixtral-8x7B-v1", "phi-4-GGUF"].map(billions), [4, 8, 35, 56, 0])
})

test("of all files only the usual sizes are offered, and nothing Ollama cannot load", () => {
  const file = (path, size) => ({ type: "file", path, size })
  const { list, mark } = pickSizes([file("README.md", 1), file("A-4B.Q8_0.gguf", 45), file("A-4B.Q4_K_M.gguf", 27), file("A-4B.Q4_K_S.gguf", 25), file("A-4B.Q2_K.gguf", 18), file("mmproj-A-Q8_0.gguf", 9), file("sub/A-4B.Q6_K.gguf", 35), file("A-4B-Q5_K_M-00001-of-00002.gguf", 15)])
  assert.deepEqual(list.map((s) => s.id), ["Q4_K_M", "Q8_0"])
  assert.equal(mark, "Q4_K_M")
  assert.equal(pickSizes([file("A-UD-Q4_K_XL.gguf", 43)]).mark, "UD-Q4_K_XL") // the only one there is
  assert.deepEqual(pickSizes([file("model.gguf", 5)]).list, [])
})

test("a full drive is never filled up", () => {
  assert.ok(enough({ bytes: 3e9, free: 6e9 }))
  assert.ok(!enough({ bytes: 3e9, free: 4e9 }))
  assert.ok(enough({ bytes: 3e9 })) // nobody knows
})
test("there are more models than these, also when some of them need a permission and are left out", async (t) => {
  const real = globalThis.fetch
  t.after(() => (globalThis.fetch = real))
  const answers = (many, gated) => (globalThis.fetch = async () => Response.json(Array.from({ length: many }, (_, i) => ({ id: `somebody/Model-${i}`, downloads: 1, gated: i < gated && "auto" }))))
  answers(50, 2)
  assert.deepEqual(await search("model").then(({ list, more }) => [list.length, more]), [48, true])
  answers(12, 2)
  assert.deepEqual(await search("model").then(({ list, more }) => [list.length, more]), [10, false])
})
