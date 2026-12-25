// One readable file per chat, in the order things happened. Under each message of the user:
//   the message, word for word    (History, written by this program)
//   what the AI wants to keep     (Notes, written by the AI)
//   the files that were changed   (History, written by this program)
//   the to-do list of a big task  (written by the AI, ticked off by this program)
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { HOME } from "../home.js"
import { split } from "./text.js"

const FOLDER = process.env.SESSION_NOTES_DIR || path.join(HOME, "chats")
export const SPLIT = 25000 // a message longer than this is handed over in parts
const PART = 3000 // letters in one part
const chats = new Map()

const fileOf = (id) => path.join(FOLDER, id.replace(/[^\w-]/g, "_") + ".md")
export const list = (items) => items.map((x) => `- ${x}\n`).join("")
const unlist = (text = "") => text.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2))

export const newTurn = (id, text) => ({ id, text, notes: [], files: [], parts: text.length > SPLIT ? split(text, PART) : [], marked: 0, plan: undefined })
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

// Reads the chat from its file.
export async function read(id, chat = empty()) {
  // An older chat that is opened again may be shortened already, so searching it stays possible.
  const blocks = (await readFile(fileOf(id), "utf8").catch(() => "")).split(/^<!-- message (\S+) -->$/m)
  for (let i = 1; i < blocks.length; i += 2) {
    const [body, todo] = blocks[i + 1].split(/^<!-- to-do, (?=\d+ parts read(?:, stopped)? -->$)/m)
    const [text, rest = ""] = body.split("\n<!-- notes -->\n")
    const [notes, files] = rest.split("\n<!-- files -->\n")
    const turn = { ...newTurn(blocks[i], text.trim()), notes: unlist(notes), files: unlist(files) }
    if (todo) {
      const [points, rules] = todo.split("\nRules:\n")
      turn.marked = Number.parseInt(todo)
      turn.plan = {
        stopped: /^\d+ parts read, stopped/.test(todo),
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
  chat.shortened = chat.turns.length > 0
  return chat
}

const point = (p) => `[${p.done ? "x" : " "}] ${p.part ? `(part ${p.part}) ` : ""}${p.text}`

export function save(id, chat) {
  const block = (t) =>
    `<!-- message ${t.id} -->\n${t.text}\n\n<!-- notes -->\nNotes by the AI:\n${list(t.notes)}\n<!-- files -->\nFiles changed:\n${list(t.files)}` +
    (t.plan ? `\n<!-- to-do, ${t.marked} parts read${t.plan.stopped ? ", stopped" : ""} -->\nTo-do list:\n${list(t.plan.points.map(point))}\nRules:\n${list(t.plan.rules)}` : "")
  const text = `# One chat\n\n${chat.turns.map(block).join("\n")}`
  chat.saving = chat.saving.then(() => mkdir(FOLDER, { recursive: true })).then(() => writeFile(fileOf(id), text)).catch(() => {})
  return chat.saving
}
