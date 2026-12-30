import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { home, opencode } from "./fake.mjs"

const folder = home()
const CHATS = path.join(process.env.EXOSUIT_HOME, "chats")
const chatFile = (id, name) => { const d = readdirSync(CHATS).find((x) => x.endsWith(`_${id}`)); return path.join(CHATS, d ?? "none", name) }
const saved = (id, name) => readFileSync(chatFile(id, name), "utf8")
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
  assert.match(saved("a", "notes.md"), /The paint is in the cellar\./)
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

test("a normal question may read as much as it needs, only a big task waits for a note", async () => {
  const { ctx, tools, run } = opencode(folder)
  await plugin.setup(ctx)
  const long = "x".repeat(12000)
  const open = async (sessionID, file, offset = 1) => (await run("tool.execute.after", { sessionID, tool: "read", status: "completed", input: { path: path.join(folder, file), offset }, result: { content: long } })).result.content
  await run("session.prompt", { sessionID: "n", messageID: "1", prompt: { text: "What are the jobs of Anton and Yuri?" } })
  for (const [file, offset] of [["people.js", 1], ["people.js", 108], ["town.js", 1], ["game.js", 1]]) assert.match(await open("n", file, offset), /^x{12000}/, `${file} from line ${offset}`)

  await run("session.prompt", { sessionID: "w", messageID: "1", prompt: { text: `Read all files and write a list. ${"Take care of every detail. ".repeat(100)}` } })
  await tools.plan.execute({ points: ["read the files", "write the list"] }, { sessionID: "w" })
  assert.match(await open("w", "people.js"), /^x{12000}/)
  assert.match(await open("w", "people.js", 108), /^x{12000}/, "the next page of the same file")
  assert.match(await open("w", "town.js"), /^Not opened yet/, "another file")
  await tools.note.execute({ text: "people.js: Anton is a sailor" }, { sessionID: "w" })
  assert.match(await open("w", "town.js"), /^x{12000}/, "after the note")
})

// A chat of four messages. Qwen writes no note, only answers.
const user = (id, text) => ({ id, role: "user", content: [{ type: "text", text }] })
const ai = (...content) => ({ role: "assistant", content })
const says = (text) => ({ type: "text", text }), reads = (file) => ({ type: "tool", name: "read", state: { input: { path: file } } })
const asked = [["m1", "Hi"], ["m2", "Which day is the summer party?"], ["m3", "Who brings the grill?"], ["m4", "Please write the invitation"]]
const messages = [user(...asked[0]), ai(says("Hello!")), user(...asked[1]), ai(says("Let me look."), reads("E:/x/party.md")), ai(says("The party is on Saturday, 14 June.")), user(...asked[2]), ai(says("Ida brings the grill.")), user(...asked[3]), ai(says("I start with the date."), reads("E:/x/old.md"))]
async function chat(id) {
  const all = opencode(folder)
  await plugin.setup(all.ctx)
  for (const [messageID, text] of asked) await all.run("session.prompt", { sessionID: id, messageID, prompt: { text } })
  return { ...all, summary: (await all.run("session.compaction", { sessionID: id, messages })).result.summary }
}

test("after shortening, questions come back with their answers and files", async () => {
  const { summary } = await chat("c")
  assert.match(summary, /User: Which day is the summer party\?\nYou: The party is on Saturday, 14 June\.\n\(from party\.md\)/)
  assert.match(summary, /User: Who brings the grill\?\nYou: Ida brings the grill\./)
  assert.doesNotMatch(summary, /Let me look/, "a text before a tool is no answer")
  assert.match(summary, /<message>\nPlease write the invitation\n<\/message>/)
})

test("recall finds what the AI answered", async () => {
  const { tools } = await chat("d")
  const found = (await tools.recall.execute({ words: "grill" }, { sessionID: "d" })).content
  assert.match(found, /Ida brings the grill\./)
  assert.doesNotMatch(found, /14 June/)
})

test("a chat is a folder: named after the first real question, without empty files", async () => {
  const { tools } = await chat("e")
  await tools.recall.execute({ words: "x" }, { sessionID: "e" }) // waits until everything is written
  assert.match(chatFile("e", ""), /\d{4}-\d\d-\d\d_which-day-is-the-summer-party_e/)
  assert.match(saved("e", "chat.md"), /\*\*You:\*\* Which day is the summer party\?\n\n<!-- answer -->\n\*\*Answer:\*\* The party is on Saturday, 14 June\.\n\n<!-- from -->\nFiles opened:\n- E:\/x\/party\.md/)
  assert.ok(!existsSync(chatFile("e", "notes.md")) && !existsSync(chatFile("e", "todo.md")))
})

test("an answer the user stopped is marked, in the folder and after shortening", async () => {
  const { ctx, tools, run } = opencode(folder)
  const saves = (error, ...content) => ({ type: "assistant", content, ...(error && { error: { type: "aborted", message: "Step interrupted" } }) }) // as OpenCode saves it
  const all = [{ id: "s1", type: "user", text: "How is the boat built?" }, saves(true, says("First you cut the pl")), { id: "s2", type: "user", text: "Which wood is best?" }, saves(false, says("Oak.")), { id: "s3", type: "user", text: "Look into the plan" }, saves(true, reads("E:/x/plan.md"))]
  let send
  ctx.session.context = async () => ({ data: all })
  ctx.event.subscribe = async function* () { yield await new Promise((done) => (send = done)) }
  await plugin.setup(ctx)
  for (const m of all) if (m.id) await run("session.prompt", { sessionID: "s", messageID: m.id, prompt: { text: m.text } })
  send({ type: "session.execution.interrupted", data: { sessionID: "s", reason: "user" } }) // esc: the notes hear of it at once
  await new Promise((done) => setTimeout(done, 50))
  await tools.recall.execute({ words: "x" }, { sessionID: "s" }) // waits until everything is written
  assert.match(saved("s", "chat.md"), /\*\*Answer \(stopped\):\*\* First you cut the pl\n/)
  assert.match(saved("s", "chat.md"), /\*\*Answer:\*\* Oak\./)
  const { read } = await import("../src/session-notes/chat.js")
  assert.deepEqual((await read("s")).turns.map((t) => [t.answer, t.stopped]), [["First you cut the pl", true], ["Oak.", false], ["", true]])
  // The messages for the AI do not carry the mark. It must not get lost there.
  await run("session.prompt", { sessionID: "s", messageID: "s4", prompt: { text: "Draw the boat now" } })
  const forAI = [user("s1", "How is the boat built?"), ai(says("First you cut the pl")), user("s2", "Which wood is best?"), ai(says("Oak.")), user("s3", "Look into the plan"), ai(reads("E:/x/plan.md")), user("s4", "Draw the boat now")]
  const { summary } = (await run("session.compaction", { sessionID: "s", messages: forAI })).result
  assert.match(summary, /You: First you cut the pl \(stopped\)/)
  assert.match(summary, /You: Oak\.\n/)
  assert.match(summary, /User: Look into the plan\nYou: \(stopped\)\n\(from plan\.md\)/)
})

test("a message that esc takes back is gone from the notes as well", async () => {
  const { ctx, tools, run } = opencode(folder)
  let send
  ctx.event.subscribe = async function* () { yield await new Promise((done) => (send = done)) }
  await plugin.setup(ctx)
  for (const [id, text] of [["t1", "Which wood is best?"], ["t2", "Draw the baot"]]) await run("session.prompt", { sessionID: "t", messageID: id, prompt: { text } })
  send({ type: "session.revert.committed", data: { sessionID: "t", to: "t2" } })
  await new Promise((done) => setTimeout(done, 50))
  await run("session.prompt", { sessionID: "t", messageID: "t3", prompt: { text: "Draw the boat" } })
  await tools.recall.execute({ words: "x" }, { sessionID: "t" }) // waits until everything is written
  assert.match(saved("t", "chat.md"), /Which wood is best\?[^]*Draw the boat/)
  assert.doesNotMatch(saved("t", "chat.md"), /baot/)
})

test("a chat with a to-do list is read back from its folder without a loss", async () => {
  const { read, save, newTurn, fresh } = await import("../src/session-notes/chat.js")
  const turn = { ...newTurn("m1", "Line one\n- a list\n\nLast line"), answer: "Two\n\nparagraphs", from: ["a.md"], files: ["b.md"], notes: ["n1", "n2"], plan: { ready: true, stopped: true, rules: ["be kind"], points: [{ text: "first", part: 0, done: true }, { text: "second", part: 2, done: false }] } }
  await save("f", { turns: [turn, newTurn("m2", "go")], saving: Promise.resolve(), ...fresh() })
  const back = (await read("f")).turns
  assert.deepEqual(back[0], turn)
  assert.deepEqual(back[1], newTurn("m2", "go"))
})

test("recall is not blocked by the question just asked, or by one nobody could answer", async () => {
  const { tools, run } = await chat("g")
  const { load, save } = await import("../src/session-notes/chat.js")
  const notes = await load("g")
  notes.turns.find((t) => t.id === "m4").answer = "I don't have information about that."
  notes.turns.find((t) => t.id === "m4").text = "Who brings the big grill?"
  await save("g", notes)
  await run("session.prompt", { sessionID: "g", messageID: "m5", prompt: { text: "Who brings the big grill then?" } })
  const found = (await tools.recall.execute({ words: "brings big grill" }, { sessionID: "g" })).content
  assert.match(found, /Ida brings the grill\./)
  assert.doesNotMatch(found, /big grill/)
})

test("after shortening, the program itself looks up what dropped out of the chat", async () => {
  const { run } = await chat("h")
  const { load } = await import("../src/session-notes/chat.js")
  const notes = await load("h")
  const ask = async (id, text) => {
    await run("session.prompt", { sessionID: "h", messageID: id, prompt: { text } })
    return JSON.stringify((await run("session.context", { sessionID: "h", messages: [user(id, text)], tools: {}, system: [] })).messages[0].content)
  }
  assert.doesNotMatch(await ask("m6", "Who brings the grill again?"), /earlier-in-this-chat/, "it is still visible in the shortened chat")
  notes.away = new Set(["m2", "m3"])
  const more = await ask("m7", "Who was bringing the grill?")
  assert.match(more, /earlier-in-this-chat.*Ida brings the grill\./)
  assert.doesNotMatch(more, /14 June/)
  assert.doesNotMatch(await ask("m8", "Thanks!"), /earlier-in-this-chat/)
})
