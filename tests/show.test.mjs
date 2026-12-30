// A small AI likes to open the same picture again and again. The program has to stop that.
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import test from "node:test"
import { home, opencode, project } from "./fake.mjs"

const folder = project(home(), { "work/boat.png": "x", "work/mill.png": "x" })
process.env.SHOW_LOG = `${folder}/shown.txt` // only writes down what would be opened
const { default: plugin } = await import("../src/show/index.js")
const { ctx, tools, run } = opencode(`${folder}/work`)
await plugin.setup(ctx)

const show = async (path, sessionID = "a") => (await tools.show.execute({ path }, { sessionID })).content
const opened = () => (existsSync(process.env.SHOW_LOG) ? readFileSync(process.env.SHOW_LOG, "utf8").trim().split("\n").length : 0)
const left = async (sessionID = "a") => Object.keys((await run("session.context", { sessionID, messages: [], tools: { show: 1, read: 1 } })).tools)

test("says that the job is done", async () => assert.match(await show("boat.png"), /This is done/))
test("opens the same file only once per message", async () => {
  assert.match(await show("boat.png"), /already open/)
  assert.equal(opened(), 1)
  assert.deepEqual(await left(), ["show", "read"]) // one repeat is harmless
})
test("another file still opens", async () => { await show("mill.png"); assert.equal(opened(), 2) })
test("a second repeat ends the tools for this answer, only in this chat", async () => {
  await show("mill.png")
  assert.deepEqual(await left(), [])
  assert.deepEqual(await left("b"), ["show", "read"])
})
test("the next message may open it again", async () => {
  await run("session.prompt", { sessionID: "a", messageID: "2", prompt: { text: "again" } })
  assert.deepEqual(await left(), ["show", "read"])
  await show("boat.png")
  assert.equal(opened(), 3)
})
