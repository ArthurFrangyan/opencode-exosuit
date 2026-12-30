// One folder per chat, named after the day and the first real question. The user can read everything in it:
//   chat.md    each message of the user, the AI's answer and the files it opened or changed  (written by this program)
//   notes.md   what the AI wants to keep. Only there when it wrote something
//   todo.md    the to-do list of a big task. Only there when there is one                    (ticked off by this program)
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { HOME } from "../home.js"
import { split } from "./text.js"

const FOLDER = process.env.SESSION_NOTES_DIR || path.join(HOME, "chats")
export const SPLIT = 25000 // a message longer than this is handed over in parts
const PART = 3000 // letters in one part
const ANSWER = 2000 // letters kept of one answer
const chats = new Map()

export const list = (items) => items.map((x) => `- ${x}\n`).join("")
const unlist = (text = "") => text.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2))

export const newTurn = (id, text) => ({ id, text, answer: "", stopped: false, from: [], notes: [], files: [], parts: text.length > SPLIT ? split(text, PART) : [], marked: 0, plan: undefined })
export const known = (id) => chats.has(id)

// What is only needed for the current step of the work. It starts empty again with a new point, after an undo and after a shortening.
export const fresh = () => ({ worked: 0, asked: 0, idle: 0, said: "", did: { opened: new Set(), changed: new Set(), other: new Set(), ever: new Set() }, unsaved: 0, refused: 0, refusedAt: -1, waiting: new Set(), read: [], shown: new Set(), opened: new Map(), separate: new Set() })

const empty = () => ({ turns: [], lost: [], shortened: false, step: 0, ...fresh(), saving: Promise.resolve() })

export async function load(id) {
  if (chats.has(id)) return chats.get(id)
  const chat = empty()
  chats.set(id, chat)
  return await read(id, chat)
}

// ---- The folder ----

const tail = (id) => id.replace(/[^A-Za-z0-9]/g, "").slice(-8)
const named = (turns) => {
  const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const first = turns.map((t) => words(t.text.slice(0, 300))).find((w) => w.length > 2) ?? [] // "Hi" is no good name
  return first.slice(0, 7).join("-").slice(0, 50).replace(/-$/, "") || "chat"
}
const find = async (id) => (await readdir(FOLDER).catch(() => [])).find((name) => name.endsWith(`_${tail(id)}`))

async function folder(id, turns, started = new Date()) {
  const now = await find(id)
  const day = now?.slice(0, 10) ?? new Date(started - started.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const right = `${day}_${named(turns)}_${tail(id)}`
  if (now && now !== right) await rename(path.join(FOLDER, now), path.join(FOLDER, right)).catch(() => {}) // the first real question came later
  const where = path.join(FOLDER, now ? ((await find(id)) ?? right) : right)
  await mkdir(where, { recursive: true })
  return where
}

// ---- Reading and writing ----

// The blocks of a file: message id -> its text.
const blocks = (text) => {
  const parts = text.split(/^<!-- message (\S+) -->$/m)
  return new Map(parts.slice(1).flatMap((id, i, all) => (i % 2 ? [] : [[id, all[i + 1].trim()]])))
}

// Reads the chat from its folder.
export async function read(id, chat = empty()) {
  const name = await find(id)
  if (!name) return chat
  const open = async (file) => blocks(await readFile(path.join(FOLDER, name, file), "utf8").catch(() => ""))
  const [said, notes, todos] = [await open("chat.md"), await open("notes.md"), await open("todo.md")]
  for (const [message, body] of said) {
    const [text, ...rest] = body.split(/^<!-- (answer|from|files) -->$/m)
    const part = (what) => rest[rest.indexOf(what) + 1] ?? ""
    const has = (what) => rest.indexOf(what) >= 0
    const [mark, stopped] = part("answer").trim().match(/^\*\*Answer( \(stopped\))?:\*\*\s*/) ?? [""]
    const turn = {
      ...newTurn(message, text.replace(/^\*\*You:\*\* /, "").trim()),
      answer: has("answer") ? part("answer").trim().slice(mark.length) : "",
      stopped: has("answer") && !!stopped,
      from: has("from") ? unlist(part("from")) : [],
      files: has("files") ? unlist(part("files")) : [],
      notes: unlist(notes.get(message)),
    }
    const todo = todos.get(message)
    if (todo) {
      const [, marked, stopped, body] = todo.match(/^<!-- to-do, (\d+) parts read(, stopped)? -->\n([\s\S]*)$/)
      const [points, rules] = body.split("\nRules:\n")
      turn.marked = Number(marked)
      turn.plan = {
        stopped: !!stopped,
        ready: !turn.parts.length || turn.marked >= turn.parts.length,
        rules: unlist(rules),
        points: unlist(points).map((line) => {
          const [, x, part, text] = line.match(/^\[(.)\] (?:\(part (\d+)\) )?(.*)$/)
          return { text, part: Number(part) || 0, done: x === "x" }
        }),
      }
    }
    chat.turns.push(turn)
  }
  chat.shortened = chat.turns.length > 0 // an older chat that is opened again may be shortened already, so searching it stays possible
  return chat
}

const point = (p) => `[${p.done ? "x" : " "}] ${p.part ? `(part ${p.part}) ` : ""}${p.text}`
const block = (t, text) => `<!-- message ${t.id} -->\n${text}`
const some = (mark, title, items) => (items.length ? `\n\n<!-- ${mark} -->\n${title}\n${list(items).trimEnd()}` : "")

const talk = (t) => block(t, `**You:** ${t.text}${t.answer || t.stopped ? `\n\n<!-- answer -->\n**Answer${t.stopped ? " (stopped)" : ""}:** ${t.answer.slice(0, ANSWER)}` : ""}${some("from", "Files opened:", t.from)}${some("files", "Files changed:", t.files)}`)
const noted = (t) => block(t, `**${t.text.replace(/\s+/g, " ").slice(0, 80)}**\n\n${list(t.notes).trimEnd()}`)
const task = (t) => block(t, `<!-- to-do, ${t.marked} parts read${t.plan.stopped ? ", stopped" : ""} -->\n${list(t.plan.points.map(point))}\nRules:\n${list(t.plan.rules)}`)

export function save(id, chat) {
  const { turns } = chat
  const files = [["chat.md", "The chat", turns, talk], ["notes.md", "Notes of the AI", turns.filter((t) => t.notes.length), noted], ["todo.md", "To-do list", turns.filter((t) => t.plan), task]]
  const texts = files.map(([name, title, some, text]) => [name, some.length, `# ${title}\n\n${some.map(text).join("\n\n")}\n`])
  chat.saving = chat.saving
    .then(async () => {
      if (!turns.length) return
      const where = await folder(id, turns, chat.started)
      const there = await readdir(where)
      for (const [name, filled, text] of texts) if (filled || there.includes(name)) await writeFile(path.join(where, name), text)
    })
    .catch(() => {})
  return chat.saving
}
