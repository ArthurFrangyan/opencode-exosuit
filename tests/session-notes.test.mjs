import assert from "node:assert/strict"
import { readFileSync, utimesSync, writeFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, opencode } from "./fake.mjs"

const folder = home()
const { default: plugin } = await import("../src/session-notes/index.js")
const { split } = await import("../src/session-notes/text.js")

test("a long text is cut without losing a letter", () => {
  const text = Array.from({ length: 400 }, (_, i) => (i % 25 ? `Line ${i} with some words.` : `\n## Part ${i}\n`)).join("\n")
  const parts = split(text, 3000)
  assert.ok(parts.length > 3)
  assert.equal(parts.join(""), text)
})

test("after shortening, the task and the notes come back word for word", async () => {
  const { ctx, tools, run } = opencode(folder)
  await plugin.setup(ctx)
  await run("session.prompt", { sessionID: "a", messageID: "1", prompt: { text: "Paint the north door green, not blue." } })
  await tools.note.execute({ text: "The paint is in the cellar." }, { sessionID: "a" })
  const { result } = await run("session.compaction", { sessionID: "a", messages: [] })
  assert.match(result.summary, /Paint the north door green, not blue\./)
  assert.match(result.summary, /The paint is in the cellar\./)
  assert.match(readFileSync(path.join(process.env.EXOSUIT_HOME, "chats", "a.md"), "utf8"), /The paint is in the cellar\./)
})

test("the same file is not opened again and again, but a changed one is", async () => {
  const file = path.join(folder, "log.txt")
  const { ctx, run } = opencode(folder)
  await plugin.setup(ctx)
  await run("session.prompt", { sessionID: "b", messageID: "1", prompt: { text: "Look at log.txt" } })
  const open = async () => (await run("tool.execute.after", { sessionID: "b", tool: "read", status: "completed", input: { path: file }, result: { content: "text" } })).result.content
  const change = (time) => (writeFileSync(file, `${time}`), utimesSync(file, time, time))
  change(1000)
  for (const expected of [/^text/, /^text/, /already opened this twice/]) assert.match(await open(), expected)
  change(2000)
  assert.match(await open(), /^text/, "the file is new")
  await open()
  assert.match(await open(), /already/)
  await run("session.prompt", { sessionID: "b", messageID: "2", prompt: { text: "Look again" } })
  assert.match(await open(), /^text/, "the user asked again")
})
