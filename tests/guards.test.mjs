import assert from "node:assert/strict"
import test from "node:test"
import { home, opencode, project } from "./fake.mjs"

const folder = home()
const { default: plugin } = await import("../src/guards/index.js")
const { repeating } = await import("../src/guards/repeats.js")
const { NORMAL, save, settings } = await import("../src/guards/settings.js")

async function chat() {
  const { ctx, run } = opencode(folder)
  await plugin.setup(ctx)
  const step = (command) => run("tool.execute.before", { sessionID: "a", tool: "shell", input: { command } })
  await run("session.prompt", { sessionID: "a" })
  return { run, step }
}

test("the same step: a hint at the 3rd time, no tools after the 5th, all back with the next message", async () => {
  const { run, step } = await chat()
  await step("dir")
  await step("dir")
  await assert.rejects(step("dir"), /3rd time/)
  await assert.rejects(step("dir"))
  await assert.rejects(step("dir"))
  const tools = async () => Object.keys((await run("session.context", { sessionID: "a", tools: { shell: 1 }, system: [], messages: [] })).tools)
  assert.deepEqual(await tools(), [])
  await run("session.prompt", { sessionID: "a" })
  assert.deepEqual(await tools(), ["shell"])
  await step("dir")
})

test("different steps are never stopped", async () => {
  const { step } = await chat()
  for (let i = 0; i < 12; i++) await step(`dir folder${i}`)
})

test("text in a circle is found, lists and tables are not", () => {
  const line = "The river is wide and the boat is slow, so we wait for the morning. "
  assert.ok(repeating(`A start. ${line.repeat(12)}`))
  assert.ok(!repeating(Array.from({ length: 60 }, (_, i) => `| ${i} | name ${i * 7} | open |`).join("\n")))
})

test("the menu keeps its values in one file, wrong ones are ignored", () => {
  assert.deepEqual(settings(), NORMAL)
  save({ thinking: 1000 })
  assert.deepEqual(settings(), { ...NORMAL, thinking: 1000 })
  save({ thinking: 77 })
  assert.equal(settings().thinking, NORMAL.thinking)
})

test("a file that fills the chat again and again is stopped, although the chat is shortened each time", async () => {
  const { ctx, run } = opencode(folder)
  await plugin.setup(ctx)
  await run("session.prompt", { sessionID: "b" })
  const read = (path, offset) => run("tool.execute.before", { sessionID: "b", tool: "read", input: { path, offset } })
  const shorten = () => run("session.compaction", { sessionID: "b" })
  for (let i = 0; i < 2; i++) await read("log.txt").then(shorten)
  await assert.rejects(read("log.txt"), /in parts/)
  await assert.rejects(read("log.txt"), /in parts/)
  await read("log.txt", 100)
})

test("reading again after a shortening is fine when something else came in between", async () => {
  const { ctx, run } = opencode(folder)
  await plugin.setup(ctx)
  await run("session.prompt", { sessionID: "c" })
  for (let i = 0; i < 8; i++) {
    await run("tool.execute.before", { sessionID: "c", tool: "read", input: { path: "plan.md" } })
    await run("tool.execute.before", { sessionID: "c", tool: "read", input: { path: `part${i}.md` } })
    await run("session.compaction", { sessionID: "c" })
  }
})

test("a round of several steps is stopped as well, also when only the limit is different", async () => {
  const { ctx, run } = opencode(folder)
  await plugin.setup(ctx)
  const { writeFileSync } = await import("node:fs")
  const { join } = await import("node:path")
  project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: "http://127.0.0.1:11434/v1" }, models: { "qwen3.5:4b": { limit: { context: 16384 } } } } } }) })
  const lines = Array.from({ length: 600 }, (_, i) => `${i + 1}. entry: ${"the rain is falling on the harbour ".repeat(2)}`)
  writeFileSync(join(folder, "diary.txt"), lines.join("\n") + "\n")
  await run("session.prompt", { sessionID: "r" })
  await run("session.context", { sessionID: "r", model: { providerID: "ollama", id: "qwen3.5:4b" }, tools: {}, system: [], messages: [] })
  const read = async (offset, limit) => {
    const event = { sessionID: "r", tool: "read", id: "x", input: { path: "diary.txt", offset, ...(limit && { limit }) } }
    await run("tool.execute.before", event)
    const text = ["Read file diary.txt", ...lines.slice(offset - 1).map((line, i) => `${offset + i}: ${line}`)].join("\n")
    return (await run("tool.execute.after", { ...event, status: "completed", result: { content: [{ type: "text", text }] } })).result.content[0].text
  }
  const shorten = () => run("session.compaction", { sessionID: "r" })
  const [, next] = /offset: (\d+)/.exec(await read(1)).map(Number)
  await read(next, 2000)
  await shorten()
  await read(1, 5000)
  await read(next, 1000)
  await shorten()
  await assert.rejects(read(1, 200 + next), /too long and starts again/)
  await read(1, 20) // a small part is something new
  await read(500)
})

test("a long file is cut to a quarter of the context, and says what is missing", async () => {
  const { cut } = await import("../src/guards/room.js")
  const { writeFileSync } = await import("node:fs")
  const { join } = await import("node:path")
  const lines = Array.from({ length: 1200 }, (_, i) => `the clock says ${i}, all is quiet`)
  const page = (from, to = 1200) => ["Read file log.txt", ...lines.slice(from - 1, to).map((line, i) => `${from + i}: ${line}`)].join("\n")
  const file = join(folder, "log.txt")
  writeFileSync(file, lines.join("\r\n") + "\r\n")

  const short = cut(page(1), 16, file)
  assert.ok(short.text.length < 16 * 1024 * 0.25 * 2.5 + 250)
  const [, last, from, to, all, next, end] = /\n(\d+): [^\n]*\n\[This is only a part: lines (\d+)-(\d+) of (\d+)\. Continue reading with offset: (\d+)\. The end of the file starts at offset: (\d+)\. /.exec(short.text).map(Number)
  assert.deepEqual([from, to, all, next, short.next], [1, last, 1200, last + 1, last + 1])
  assert.equal(cut(page(end), 16, file).text, page(end), "from there to the end it is one page")
  assert.ok(end < 1200 - (1200 - end) * 0.5 && end > next)

  assert.match(cut(page(end - 50), 16, file).text, /of 1200\. Continue reading with offset: \d+\. To find/, "the next page is the last one")
  assert.match(cut(`${page(1, 20)}\n[Output truncated. Continue reading with offset: 21]`, 16, file).text, /\n20: [^\n]*\n\[This is only a part: lines 1-20 of 1200\. /, "also when OpenCode or the AI made it short")
  assert.match(cut(page(1), 16, join(folder, "not-there.txt")).text, /\[Output truncated\. Continue reading with offset: \d+\. /)
  assert.equal(cut(page(1), 256, file).text, page(1))
  assert.equal(cut(`1: ${"x".repeat(90000)}`, 16).text.length, 90003)
})

test("after an edit the AI hears where it landed", async () => {
  const { places } = await import("../src/guards/places.js")
  const edit = (file, before, oldString, newString, replaceAll = false) => places(file, before, replaceAll ? before.replaceAll(oldString, newString) : before.replace(oldString, newString), { oldString, newString, replaceAll })
  const json = '{\r\n  "music": {\r\n    "volume": 40,\r\n    "on": true\r\n  },\r\n  "sound": {\r\n    "volume": 40,\r\n    "on": true\r\n  }\r\n}\r\n'
  assert.equal(edit("set.json", json, '"volume": 40', '"volume": 70', true), 'This changed 2 places:\nline 3, under `"music": {`: `"volume": 70,`\nline 7, under `"sound": {`: `"volume": 70,`\nIf the user meant only one of them, change the others back now.')
  const people = "# People\n\n## Ann\n\n- Job: cook\n  - since May\n\n## Ben\n\n- Job: sailor\n"
  assert.equal(edit("people.md", people, "- Job: sailor", "- Job: painter"), "Changed line 10, under `## Ben`: `- Job: painter`")
  assert.equal(edit("people.md", people, "## Ben\n\n- Job: sailor", "## Ben\n\n- Job: painter\n- Age: 40"), "Changed line 10, under `## Ben`: `- Job: painter`", "lines around it do not count")
  assert.equal(edit("people.md", people, "## Ann", "## Anna"), "Changed line 3: `## Anna`")
  assert.equal(edit("a.py", "def one():\n    x = 1\n\n    return x\n", "return x", "return x + 1"), "Changed line 4, under `def one():`: `return x + 1`")
  assert.match(edit("a.js", "gate()\n".repeat(9), "gate()", "open()\nwait()", true), /changed 9 places:\nline 1: `open\(\)`\nline 3: [^]*line 11: `open\(\)`\nand 3 more\n/)
  assert.equal(edit("people.md", people, "- Job: cook\n", ""), "Changed line 5, under `## Ann`: `- since May`")
  // Not certain: then it says nothing.
  assert.equal(places("a.md", "a b", "c  b", { oldString: "a", newString: "c " + "x" }), undefined)
  assert.equal(places("a.md", "a a", "c a", { oldString: "a", newString: "c" }), undefined)
  assert.equal(places("a.md", "“a”", "c", { oldString: '"a"', newString: "c" }), undefined)
})

test("line breaks written as two signs are repaired, everything that may be meant stays", async () => {
  const { breaks, repaired } = await import("../src/guards/breaks.js")
  assert.equal(breaks("}\\nexport function double(n) { return n * 2 }"), "}\nexport function double(n) { return n * 2 }")
  assert.equal(breaks(',\\n  "language": "en"\\n}'), ',\n  "language": "en"\n}')
  assert.equal(breaks("It's open.\\nDon't wait."), "It's open.\nDon't wait.")
  assert.equal(breaks('say("a\\nb")\\nstop()'), 'say("a\\nb")\nstop()')
  for (const same of ['print("a\\nb")', "text.split(/\\n/)", "C:\\new\\names", "one\ntwo \\n", "it is `open\\n"]) assert.equal(breaks(same), same)
  const { mkdtempSync, writeFileSync } = await import("node:fs")
  const { join } = await import("node:path")
  const { tmpdir } = await import("node:os")
  const here = mkdtempSync(join(tmpdir(), "exosuit-"))
  writeFileSync(join(here, "a.js"), "}\n")
  writeFileSync(join(here, "b.txt"), "a line ends with \\n here\n")
  const input = (path) => ({ path, oldString: "}", newString: "}\\nend" })
  assert.equal(repaired("edit", input("a.js"), here).newString, "}\nend")
  assert.equal(repaired("edit", input("b.txt"), here).newString, "}\\nend")
  assert.equal(repaired("write", { path: "new.txt", content: "oil\\nrope" }, here).content, "oil\nrope")
  assert.deepEqual(repaired("shell", { command: "echo a\\nb" }, here), { command: "echo a\\nb" })
})

test("a broken JSON file is found with its line, a good one never", async () => {
  const { broken } = await import("../src/guards/broken.js")
  const at = (text) => broken("a.json", text)
  assert.deepEqual(at('{\n  "player": "Orla"\n,"language": "en",\n}'), { line: 3, why: "there must be no comma before }" })
  assert.deepEqual(at('{\n  "a": 1\n  "b": 2\n}'), { line: 3, why: "a comma or } is missing" })
  assert.equal(at('{ "a": 1 }`').why, "there is something after the end")
  assert.equal(at("{ 'a': 1 }").line, 1)
  assert.equal(at('{ "a": [1, 2 }').why, "a comma or ] is missing")
  assert.equal(at("").line, 1)
  for (const good of ['{ "a": [1, -2.5e3, true, null, "x\\n\\u00e4"], "b": {} }', "[]", '"text"', "\uFEFF{}", "7"]) assert.equal(at(good), undefined)
  // Whatever JSON.parse does not take, the line is found too.
  for (const bad of ["{", "[1,]", '{"a"}', "01", "1.", "nul", '{"a":1,,}', '"a\nb"', "[1 2]", "{,}", "tru e", '{"a":}']) assert.ok(at(bad)?.line, bad)
  assert.equal(broken("a.txt", "{"), undefined)
})

test("the AI hears about a file it broke, until it is repaired. Files that were broken before are left alone", async () => {
  const { ctx, run } = opencode(folder)
  await plugin.setup(ctx)
  const { readFileSync, writeFileSync } = await import("node:fs")
  const { join } = await import("node:path")
  const local = { providerID: "ollama", id: "qwen3.5:4b" }
  project(folder, { "opencode/opencode.json": JSON.stringify({ providers: { ollama: { settings: { baseURL: "http://127.0.0.1:11434/v1" }, models: { "qwen3.5:4b": { limit: { context: 16384 } } } } } }) })
  let n = 0
  const change = async (sessionID, path, text) => {
    const event = { sessionID, tool: "write", id: `c${n++}`, input: { path, content: text } }
    await run("tool.execute.before", { ...event })
    writeFileSync(join(folder, path), text)
    return (await run("tool.execute.after", { ...event, status: "completed", result: { content: [{ type: "text", text: "Wrote file" }] } })).result.content.map((c) => c.text).join("\n")
  }
  await run("session.context", { sessionID: "f", model: local, tools: {}, system: [], messages: [] })
  assert.equal(await change("f", "set.json", '{ "a": 1 }'), "Wrote file")
  assert.match(await change("f", "set.json", '{\n "a": 1,\n}'), /set\.json is broken now\. Line 2: there must be no comma before \}\.\n1: \{\n2:  "a": 1,\n3: \}\nRepair/)
  assert.match(await change("f", "set.json", '{ "a": 1 '), /broken now/) // still broken
  assert.equal(await change("f", "set.json", '{ "a": 2 }'), "Wrote file")
  writeFileSync(join(folder, "tsconfig.json"), '{\n // a comment\n "a": 1\n}')
  assert.equal(await change("f", "tsconfig.json", '{\n // a comment\n "a": 2\n}'), "Wrote file")
  assert.equal(await change("online", "set.json", "{"), "Wrote file") // only local models are watched
  save({ files: false })
  await change("f", "set.json", "{}")
  assert.equal(await change("f", "set.json", "{"), "Wrote file")
  save({ files: true })
  assert.equal(readFileSync(join(folder, "set.json"), "utf8"), "{")
})

test("the title of a chat is asked for without thinking, everything else stays as it was", async () => {
  const { run } = await chat()
  const ask = async (kind, body, url = "http://127.0.0.1:11434/v1/chat/completions") => {
    const text = JSON.stringify(body)
    const request = new Request(url, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer local", "content-length": String(text.length) }, body: text })
    const event = await run("session.http.request", { sessionID: "t", kind, request })
    return { same: event.request === request, headers: event.request.headers, method: event.request.method, body: await event.request.json() }
  }
  const body = { model: "qwen3.5:4b", stream: true, messages: [{ role: "user", content: "Größe" }] }
  const title = await ask("title", { ...body, reasoning_effort: "low" })
  assert.deepEqual(title.body, { ...body, reasoning_effort: "none" })
  assert.equal(title.method, "POST")
  assert.equal(title.headers.get("authorization"), "Bearer local")
  assert.equal(title.headers.get("content-length"), null) // the new question is longer, the old number would cut it
  assert.equal((await ask("title", body)).body.reasoning_effort, "none") // without a word about it, many models think
  assert.deepEqual((await ask("title", { ...body, reasoning: { effort: "high" } })).body, { ...body, reasoning_effort: "none" })
  assert.deepEqual((await ask("title", { model: "a", input: "b", reasoning: { effort: "low" } }, "http://localhost:11434/v1/responses")).body, { model: "a", input: "b", reasoning: { effort: "none" } })
  assert.ok((await ask("primary", { ...body, reasoning_effort: "low" })).same)
  assert.ok((await ask("title", { ...body, reasoning_effort: "low" }, "https://example.com/v1/chat/completions")).same)
})

test("a title question that cannot be read is sent as it is", async () => {
  const { run } = await chat()
  const request = new Request("http://127.0.0.1:11434/v1/chat/completions", { method: "POST", body: "not json" })
  assert.equal((await run("session.http.request", { sessionID: "t", kind: "title", request })).request, request)
  assert.equal(await request.text(), "not json")
})
