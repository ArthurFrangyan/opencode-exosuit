import assert from "node:assert/strict"
import { mkdirSync, readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, project } from "./fake.mjs"

const folder = project(home(), { "opencode/opencode.json": '{ "theme": "mine", "experimental": { "other": 1 } }' })
process.env.HISTORY_CHATS = folder
const { search } = await import("../src/history/search.js")
const { on, save } = await import("../src/history/state.js")
const now = () => JSON.parse(readFileSync(path.join(folder, "opencode", "opencode.json"), "utf8"))

test("off at the start, and the switch touches nothing else", () => {
  assert.equal(on(), false)
  save(true)
  assert.equal(on(), true)
  assert.deepEqual(now(), { theme: "mine", experimental: { other: 1, sqlite_fts: true } })
  save(false)
  assert.deepEqual(now(), { theme: "mine", experimental: { other: 1 } })
})

test("an answer the user stopped is marked when it is found in an earlier chat", async () => {
  const { DatabaseSync } = await import("node:sqlite")
  mkdirSync(path.join(folder, "opencode"), { recursive: true })
  const db = new DatabaseSync(path.join(folder, "opencode", "opencode.db")) // only the parts of OpenCode's chat file that the search reads
  db.exec(`create table session_v2 (id, title, directory, time_created);
    create table session_message (id, session_id, type, seq, data);
    create table session_part (message_id, session_id, type, ordinal, data);
    create virtual table session_search using fts5(a, b, c, d);
    create table session_search_document (id integer primary key, source_id, session_id)`)
  db.prepare("insert into session_v2 values (?, ?, ?, ?)").run("old", "Boat", folder, Date.now())
  const aborted = { error: { type: "aborted", message: "Step interrupted" } }
  const said = [["user", "How is the boat built", {}], ["assistant", "First you cut the pl", aborted], ["user", "Which wood for the boat", {}], ["assistant", "Oak is best.", {}]]
  said.forEach(([type, text, more], i) => {
    db.prepare("insert into session_message values (?, 'old', ?, ?, ?)").run(`m${i}`, type, i, JSON.stringify(type === "user" ? { text } : { content: [{ type: "text", text }], ...more }))
    db.prepare("insert into session_search (rowid, a, b, c, d) values (?, ?, '', '', '')").run(i + 1, text)
    db.prepare("insert into session_search_document values (?, ?, 'old')").run(i + 1, `m${i}`)
  })
  db.close()
  const found = await search("boat built?", { directory: folder, sessionID: "new" })
  assert.match(found, /you: First you cut the pl \(stopped\)\n/)
  assert.match(found, /you: Oak is best\.(\n|$)/m)
})
